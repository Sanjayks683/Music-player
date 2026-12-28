import type { Script } from './types';

const RANGES: [Script, RegExp][] = [
  ['hangul', /\p{Script=Hangul}/u], ['kana', /[\p{Script=Hiragana}\p{Script=Katakana}ー]/u], ['han', /[\p{Script=Han}\p{Script=Bopomofo}]/u],
  ['arabic', /\p{Script=Arabic}/u], ['hebrew', /\p{Script=Hebrew}/u],
  ['devanagari', /\p{Script=Devanagari}/u], ['bengali', /\p{Script=Bengali}/u], ['gurmukhi', /\p{Script=Gurmukhi}/u],
  ['gujarati', /\p{Script=Gujarati}/u], ['oriya', /\p{Script=Oriya}/u], ['tamil', /\p{Script=Tamil}/u],
  ['telugu', /\p{Script=Telugu}/u], ['kannada', /\p{Script=Kannada}/u], ['malayalam', /\p{Script=Malayalam}/u],
  ['sinhala', /\p{Script=Sinhala}/u], ['thai', /\p{Script=Thai}/u], ['lao', /\p{Script=Lao}/u],
  ['khmer', /\p{Script=Khmer}/u], ['myanmar', /\p{Script=Myanmar}/u], ['ethiopic', /\p{Script=Ethiopic}/u],
  ['armenian', /\p{Script=Armenian}/u], ['georgian', /\p{Script=Georgian}/u],
  ['cyrillic', /\p{Script=Cyrillic}/u], ['greek', /\p{Script=Greek}/u], ['latin', /\p{Script=Latin}/u],
];

/** Dominant script of a string. Kana anywhere in Han text means Japanese and reports 'kana'. */
export function scriptOf(s: string): Script {
  const count = new Map<Script, number>();
  for (const ch of s) for (const [name, re] of RANGES) if (re.test(ch)) { count.set(name, (count.get(name) ?? 0) + 1); break; }
  if (count.has('kana') && (count.has('han') || count.size === 1)) return 'kana';
  let best: Script = 'other', n = 0;
  for (const [k, v] of count) if (v > n) { best = k; n = v; }
  return best;
}

export const isRtl = (s: Script) => s === 'arabic' || s === 'hebrew';
/** Letters connect: never draw them apart from each other. */
export const isCursive = (s: Script) => s === 'arabic';
/** Written without spaces between words. */
export const isUnspaced = (s: Script) => s === 'han' || s === 'kana' || s === 'thai' || s === 'lao' || s === 'khmer' || s === 'myanmar';
/** Has upper and lower case, so uppercasing changes the look. */
export const isCased = (s: Script) => s === 'latin' || s === 'cyrillic' || s === 'greek' || s === 'armenian';

/** Extra line height that tall scripts need, relative to Latin = 1. */
export function lineBoost(s: Script): number {
  switch (s) {
    case 'thai': case 'lao': case 'khmer': case 'myanmar': return 1.3;
    case 'telugu': case 'kannada': case 'malayalam': case 'sinhala': case 'oriya': return 1.22;
    case 'devanagari': case 'bengali': case 'gurmukhi': case 'gujarati': case 'tamil': return 1.18;
    case 'arabic': return 1.18;
    default: return 1;
  }
}

const VIRAMA = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0C4D\u0CCD\u0D4D\u0DCA\u17D2\u1039]\u200D?$/u;
const graphemer = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** User-perceived letters. Indic conjuncts (क्ष, స్త్ర) stay whole so splitting never breaks a glyph. */
export function clusters(s: string): string[] {
  const out: string[] = [];
  for (const { segment } of graphemer.segment(s)) {
    if (out.length && VIRAMA.test(out[out.length - 1])) out[out.length - 1] += segment;
    // Tamil க்ஷ and ஸ்ரீ are the two Tamil conjuncts.
    else if (out.length && ((out[out.length - 1] === '\u0B95\u0BCD' && segment.startsWith('\u0BB7')) || (/^[\u0BB8\u0BB6]\u0BCD$/.test(out[out.length - 1]) && segment.startsWith('\u0BB0')))) out[out.length - 1] += segment;
    else out.push(segment);
  }
  return out;
}

const PUNCT = /^[\p{P}\p{S}]+$/u;
const JOIN_PREV = /^[\p{Script=Hiragana}ー、。！？「」『』…・,.!?]+$/u;

const tags = new Map<string, string | undefined>();
/** Lyric files carry odd language tags ("z1", "jp"). Only a tag the browser accepts may reach Intl. */
export function safeLang(lang?: string): string | undefined {
  if (!lang) return undefined; if (tags.has(lang)) return tags.get(lang);
  let ok: string | undefined; try { ok = Intl.getCanonicalLocales(lang)[0]; if (ok && !Intl.Segmenter.supportedLocalesOf(ok).length) ok = undefined; } catch { ok = undefined; } tags.set(lang, ok); return ok;
}

/** Split a line into singable words for any language, remembering which ones a space follows. */
export function splitWords(line: string, lang?: string): { text: string; space: boolean }[] {
  const out: { text: string; space: boolean }[] = [];
  for (const chunk of line.trim().split(/\s+/u)) {
    if (!chunk) continue;
    const sc = scriptOf(chunk);
    if (!isUnspaced(sc) || clusters(chunk).length <= 2) { out.push({ text: chunk, space: true }); continue; }
    const loc = safeLang(lang) ?? ({ han: 'zh', kana: 'ja', thai: 'th', lao: 'lo', khmer: 'km', myanmar: 'my' } as Record<string, string>)[sc];
    const seg = new Intl.Segmenter(loc, { granularity: 'word' });
    const parts: string[] = [];
    for (const { segment } of seg.segment(chunk)) {
      const prev = parts[parts.length - 1];
      // Glue particles, endings and punctuation to what they follow, so words read naturally.
      if (prev !== undefined && (PUNCT.test(segment) && !/^[「『（(“"']/.test(segment)
        || (sc === 'kana' && JOIN_PREV.test(segment) && clusters(segment).length <= 3 && clusters(prev).length <= 4)
        || (PUNCT.test(prev) && prev.length <= 2 && /[「『（(“"']$/.test(prev)))) parts[parts.length - 1] += segment;
      else parts.push(segment);
    }
    // Single leftover characters join a short neighbour (Chinese measure words, Thai particles).
    for (let i = 1; i < parts.length; i++) if (clusters(parts[i]).length === 1 && clusters(parts[i - 1]).length === 1) { parts[i - 1] += parts[i]; parts.splice(i, 1); }
    parts.forEach((p, i) => out.push({ text: p, space: i === parts.length - 1 }));
  }
  // Free-standing punctuation ("-", "♪") belongs to the word before it.
  for (let i = out.length - 1; i > 0; i--) if (PUNCT.test(out[i].text)) { out[i - 1] = { text: out[i - 1].text + (out[i - 1].space ? ' ' : '') + out[i].text, space: out[i].space }; out.splice(i, 1); }
  return out;
}

/** Rough sung length of a word: vowels for alphabets, letters elsewhere. Used to share out line time. */
export function syllables(word: string): number {
  const sc = scriptOf(word);
  if (sc === 'latin' || sc === 'cyrillic' || sc === 'greek' || sc === 'other' || sc === 'armenian' || sc === 'georgian') {
    const v = word.normalize('NFD').toLowerCase().match(/[aeiouyœæаеёиоуыэюяіїєαεηιουωაეიოუաեէըիոօ]+/gu)?.length ?? 0;
    const silentE = sc === 'latin' && /[^aeiou]e$/i.test(word) && v > 1 ? 1 : 0;
    return Math.max(1, v - silentE);
  }
  const n = clusters(word).filter(c => !PUNCT.test(c)).length;
  if (sc === 'arabic' || sc === 'hebrew') return Math.max(1, n * 0.6);
  if (sc === 'tamil' || sc === 'malayalam') return Math.max(1, clusters(word).filter(c => !/\u0BCD$|\u0D4D$/.test(c) && !PUNCT.test(c)).length * 0.9);
  if (sc === 'thai' || sc === 'lao' || sc === 'khmer' || sc === 'myanmar') return Math.max(1, n * 0.55);
  return Math.max(1, n);
}

/** Uppercase only where a script has case, honouring Turkish/Greek rules by language. */
export const upper = (s: string, lang?: string) => { try { return s.toLocaleUpperCase(safeLang(lang)); } catch { return s.toUpperCase(); } };

/** Word stripped of punctuation and case, for lookups. */
export const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '').replace(/’/g, "'");
