/** Lines → cues: looks words up, lets phrases overrule them, then works out what is being denied or compared. */
import type { Act, Cue, World } from '../meaning';
import type { Song, Word } from '../types';
import { ICONS, WORDS } from '../icons/data';
import { Matcher } from '../icons/match';
import { iconFor, type Icon } from '../icons';
import { bare } from '../text';
import { ACTS, FITS, PICTURE, TINTS } from './acts';
import { key, Lexicon, type Hit, type LangData, type Pattern } from './lexicon';
import { LANGS } from './words';

const lexes = new Map<string, Lexicon>();
export const lexicon = (code: string): Lexicon | null => { let l = lexes.get(code); if (!l && LANGS[code]) lexes.set(code, (l = new Lexicon(LANGS[code]))); return l ?? null; };

/** Languages that share a script and have to be told apart. */
const SHARE: Record<string, string[]> = {
  latin: [...Object.keys(LANGS).filter(k => k.endsWith('-latn') || /^(?:en|es|pt|fr|it|de|tr|id)$/.test(k)), 'nl', 'sv', 'da', 'nb', 'fi', 'pl', 'cs', 'fil', 'vi', 'sw'],
  devanagari: ['hi', 'mr'],
  arabic: ['ar', 'ur', 'fa'],
  cyrillic: ['ru', 'uk'],
  han: ['zh', 'ja'],
};
const ONLY: Record<string, string> = {
  bengali: 'bn', gurmukhi: 'pa', gujarati: 'gu', oriya: 'or',
  tamil: 'ta', telugu: 'te', kannada: 'kn', malayalam: 'ml', sinhala: 'si',
  hebrew: 'he', greek: 'el', hangul: 'ko', kana: 'ja',
  thai: 'th', lao: 'lo', khmer: 'km', myanmar: 'my',
};
/** Stopwords and distinctive letters for the extra languages present in the 47-language icon dictionary (without full grammar lexicons). */
const EXTRA_STOP: Record<string, string> = {
  fa: 'است هست که را من تو این بود شد نه با برای همه',
  uk: 'мене тебе себе що щоб це але чи',
  nl: 'niet een het van dat ik jij mijn zijn voor maar met door als ook naar',
  sv: 'inte och att jag det som för med till har är på om mig dig',
  da: 'ikke og jeg det som for med til har er på mig dig vi du',
  nb: 'ikke og jeg det som for med til har er på meg deg vi du',
  fi: 'ette että mutta niin kuin sinä minä olen olet tämä sitä vain kun myös',
  pl: 'nie się jest że jak dla ale czy tak mój moja tylko już kiedy',
  cs: 'jsem není že jako ale kdy tak být pro můj moje jen už',
  fil: 'ako ikaw siya tayo hindi nang ang mga kay para kung pero lang din',
  vi: 'không của và là tôi em anh mình với cho nhưng đã sẽ đang trong người',
  sw: 'mimi wewe yeye sisi hapa lakini kwa kama sana pia bila tena ndani',
};
const EXTRA_CHARS: Record<string, RegExp> = {
  fa: /ژ/,
  ur: /[ٹڈڑںےھۃ]/,
  uk: /[іїєґ]/i,
  vi: /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i,
  pl: /[ąęłńśźż]/i,
  cs: /[čďěňřšťůž]/i,
};
const TAG_ALIAS: Record<string, string> = { tl: 'fil', no: 'nb', nn: 'nb', ne: 'hi', in: 'id', iw: 'he', gr: 'el' };
/** Sung by everyone, so they say nothing about the language. */
const CRIES = /^(?:[aeiouy]+|(?:[aeiou]+h+)+|la+|na+|da+|h[aeiouy]+|w?oah?|a+y+|m+|ye+a+h?|yo+|uh|hm+|ba+by|ok(?:ay)?|x)$/;
const LANG_CODES = new Set(Object.keys(LANGS)), fnOf = new Map<string, Set<string>>();
const everyday = (code: string) => { let s = fnOf.get(code); if (!s) fnOf.set(code, (s = new Set((LANGS[code]?.fn ?? EXTRA_STOP[code] ?? '').split(/\s+/).filter(Boolean).map(w => key(w))))); return s; };
const plainKey = (t: string) => { const k = key(t); return /^[\x00-\x7f]*$/.test(k) || !/[a-z]/.test(k) ? k : k.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
const isEveryday = (code: string, t: string) => { const s = everyday(code), k = key(t); return s.has(k) || s.has(plainKey(t)); };

/** Which picture words to trust for each language group (covers all 47 built-in icon dictionaries). */
const PICTURES_OF: Record<string, string[]> = {
  en: ['en'], es: ['es'], pt: ['pt', 'es'], fr: ['fr'], it: ['it', 'es', 'pt', 'fr'], de: ['de'], tr: ['tr'], id: ['id'],
  nl: ['nl'], sv: ['sv'], da: ['da'], nb: ['nb'], fi: ['fi'], pl: ['pl'], cs: ['cs'], fil: ['fil'], vi: ['vi'], sw: ['sw'],
  'hi-latn': ['hi-latn'], 'ar-latn': ['ar-latn'], 'ko-latn': ['ko-latn'], 'ja-latn': ['ko-latn'],
  ar: ['ar'], ur: ['ur'], fa: ['fa'], hi: ['hi'], mr: ['mr', 'hi'], bn: ['bn'], pa: ['pa'], gu: ['gu'], or: ['or'],
  ta: ['ta'], te: ['te'], kn: ['kn'], ml: ['ml'], si: ['si'], he: ['he'], el: ['el'], ru: ['ru'], uk: ['uk'],
  th: ['th'], lo: ['lo'], km: ['km'], my: ['my'], ko: ['ko'], ja: ['ja'], zh: ['zh'],
};
const TABLE: Icon[] = ICONS.map(([id, d]) => ({ id, d })), byId = new Map(TABLE.map(i => [i.id, i])), pics = new Map<string, Matcher>(), picSeen = new Map<string, Icon | null>();
function picture(text: string, code: string): Icon | null {
  const groups = PICTURES_OF[code] ?? (code.endsWith('-latn') ? ['dra-latn'] : null); if (!groups) return iconFor(text);
  const id = code + ' ' + text, hit = picSeen.get(id); if (hit !== undefined) return hit;
  let m = pics.get(code); if (!m) pics.set(code, (m = new Matcher(Object.fromEntries(groups.filter(g => WORDS[g]).map(g => [g, WORDS[g]])))));
  const k = bare(text), n = k ? m.find(k) : -1, r = n >= 0 ? TABLE[n] : null; if (picSeen.size > 20000) picSeen.clear(); picSeen.set(id, r); return r;
}

/** Song language(s) per script, best first, from everyday words, distinctive letters, and the tag that came with the lyrics. */
export interface Tongue { /** share of each Latin-letter language in the song */ latin: Map<string, number>; pick: Record<string, string>; /** the song's own language typed in Latin letters: "Marana mass" in a Tamil song */ home?: string }
export function tongueOf(song: Pick<Song, 'words' | 'lang'>): Tongue {
  const latin = new Map<string, number>(), pick: Record<string, string> = {}, rawTag = (song.lang || '').toLowerCase().split(/[-_]/)[0], tag = TAG_ALIAS[rawTag] ?? rawTag, count: Record<string, Map<string, number>> = {}, times = new Map<string, [Word, number]>();
  let kana = 0;
  for (const w of song.words) { if (w.script === 'kana') kana++; const o = times.get(w.text); if (o) o[1]++; else times.set(w.text, [w, 1]); }
  for (const [w, n] of times.values()) {
    const set = SHARE[w.script]; if (!set || w.script === 'han' || (w.script === 'latin' && CRIES.test(key(w.text)))) continue; const m = (count[w.script] ??= new Map());
    const has = set.filter(c => isEveryday(c, w.text)); for (const c of has) m.set(c, (m.get(c) ?? 0) + (n ** 0.6 * (w.script === 'latin' && w.text.length < 3 ? 0.5 : 1)) / has.length ** 1.5); // a hook sung forty times is still one word
    for (const c of set) { const re = EXTRA_CHARS[c]; if (re?.test(w.text)) m.set(c, (m.get(c) ?? 0) + 1.8 * Math.min(3, n ** 0.5)); }
  }
  for (const s in count) {
    const m = count[s]; for (const c of SHARE[s]) if (tag && (c === tag || c === `${tag}-latn` || (c === 'hi-latn' && /^(?:pa|ur|gu|bn|mr|ne)$/.test(tag)))) m.set(c, (m.get(c) ?? 0) * 1.3 + 1.6);
    if (s === 'latin' && song.words.length > 20) m.set('en', (m.get('en') ?? 0) + 1); // a few stray words are most likely English
    const sum = [...m.values()].reduce((a, b) => a + b, 0) || 1, best = [...m].sort((a, b) => b[1] - a[1]);
    if (best[0]) pick[s] = best[0][0]; if (s === 'latin') for (const [c, n] of best) if (n / sum > 0.06 && (n >= 3 || c === best[0][0])) latin.set(c, n / sum);
  }
  pick.han = kana || tag === 'ja' ? 'ja' : 'zh'; pick.devanagari ??= tag === 'mr' ? 'mr' : 'hi'; pick.arabic ??= tag === 'fa' ? 'fa' : tag === 'ur' ? 'ur' : 'ar'; pick.cyrillic ??= tag === 'uk' ? 'uk' : 'ru';
  const seen = new Map<string, number>(); for (const [w, n] of times.values()) { const c = (ONLY[w.script] ?? pick[w.script]) + '-latn'; if (w.script !== 'latin' && LANG_CODES.has(c)) seen.set(c, (seen.get(c) ?? 0) + n); }
  return { latin, pick, home: [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] };
}
/** Languages to try for the Latin-letter words of one line. */
function latinFor(words: Word[], t: Tongue): string[] {
  const score = new Map<string, number>();
  for (const w of words) if (w.script === 'latin' && !CRIES.test(key(w.text))) for (const c of t.latin.keys()) if (isEveryday(c, w.text) || EXTRA_CHARS[c]?.test(w.text)) score.set(c, (score.get(c) ?? 0) + 1);
  for (const [c, p] of t.latin) score.set(c, (score.get(c) ?? 0) + p * 1.8);
  // Only a clear run of another tongue switches the line; English mixes in anywhere.
  const main = [...t.latin].sort((a, b) => b[1] - a[1])[0]?.[0]; for (const [c, p] of t.latin) if (c !== main && c !== 'en' && (p < 0.12 || (score.get(c) ?? 0) < (score.get(main!) ?? 0) + 1.5)) score.delete(c);
  const best = [...score].sort((a, b) => b[1] - a[1]).map(x => x[0]), out = best.slice(0, 1);
  if (!out.length) out.push('en'); if (out[0] !== 'en') out.push('en'); if (t.home && !out.includes(t.home)) out.push(t.home); return out;
}

export interface LineRead { cues: (Cue | null)[]; /** feeling of each word: [valence, energy], or null */ feel: ([number, number] | null)[]; worlds: World[] }
interface Tok { k: string; text: string; hit: Hit | null; icon: Icon | null; lex: Lexicon | null; code: string }
/** A "not" at word `at`, looking `f` words ahead and `b` back. */
interface Neg { at: number; f: number; b: number }

const STOPS = /[,;:.!?…—、。！？，；।|)]["'”’]*$/u, PLAIN: Hit = { act: null, s: 0, v: 0, e: 0.5 };
/** Acts that merely say when or how: a "not" on the verb does not reach them. */
const SIDE = new Set<Act>(['night', 'time', 'forever', 'echo', 'morning', 'around', 'home', 'clock', 'one', 'near', 'colour', 'soul']);
/** Feelings a "not" also takes away when they hang on the verb. */
const SORE = new Set<Act>(['lonely', 'pain', 'cry', 'fear', 'heartbreak', 'anger', 'crazy']);
const iconOf = (act: Act, own: Icon | null) => { const fit = FITS.get(act); return own && fit?.includes(own.id) ? own : fit ? byId.get(fit[0]) ?? null : null; };

function lookup(w: Word, codes: string[], alone: boolean): Tok {
  const text = w.text, ks = codes.map(c => key(text, LANGS[c]?.norm)), blank: Tok = { k: ks[0], text, hit: null, icon: null, lex: lexicon(codes[0]), code: codes[0] }; if (!ks[0]) return blank;
  // A short word in someone else's language is rarely English: "main", "hum", "sun" in Hindi.
  const least = codes[0].endsWith('-latn') ? 4 : 5, skip = (i: number) => i > 0 && codes[i] === 'en' && ks[i].length < least && !alone;
  for (let i = 0; i < codes.length; i++) { const lex = lexicon(codes[i]), hit = !skip(i) && lex?.find(ks[i]); if (hit) return { k: ks[i], text, hit, icon: hit.act ? picture(text, codes[i]) : null, lex, code: codes[i] }; }
  for (let i = 0; i < codes.length; i++) {
    const icon = skip(i) ? null : picture(text, codes[i]); if (!icon) continue; const p = PICTURE.get(icon.id), act = p?.act ?? null;
    return { k: ks[i], text, hit: { ...PLAIN, act, s: act ? (p!.weak ? 0.4 : 0.66) : 0, ...(act === 'gold' ? { tint: TINTS.gold } : null) }, icon, lex: lexicon(codes[i]) ?? blank.lex, code: codes[i] };
  }
  return blank;
}

function fits(p: Pattern, toks: Tok[], i: number): boolean {
  if (i + p.toks.length > toks.length) return false;
  for (let n = 0; n < p.toks.length; n++) {
    const t = p.toks[n], w = toks[i + n], k = w.k; if (!k) return false;
    if (t.any || t.lit?.has(k) || (t.acts && w.hit?.act && !w.hit.neg && t.acts.has(w.hit.act)) || t.pre?.some(x => k.startsWith(x)) || t.suf?.some(x => k.length > x.length + 1 && k.endsWith(x))) continue;
    return false;
  }
  return true;
}
function phraseAt(toks: Tok[], i: number): Pattern | null {
  const t = toks[i], lex = t.lex; if (!lex || !t.k) return null; let best: Pattern | null = null;
  const see = (l?: Pattern[]) => { if (l) for (const p of l) if ((!best || p.toks.length > best.toks.length) && fits(p, toks, i)) best = p; };
  see(lex.byWord.get(t.k)); if (t.hit?.act) see(lex.byAct.get(t.hit.act)); see(lex.loose); return best;
}

/** "இல்லையடி", "లేదయ్యా": the southern languages hang endings on their "not" as well. */
function notWord(lex: Lexicon, k: string): [number, number] | undefined { const d = lex.no.get(k); if (d || !lex.d.joins) return d; for (const [w, n] of lex.no) if (w.length >= 4 && k.length - w.length <= 5 && k.startsWith(w)) return n; return undefined; }

/** Reads one line. `words` are the line's words; cue word numbers are global. */
export function readLine(words: Word[], tongue: Tongue): LineRead {
  const n = words.length, cues: (Cue | null)[] = new Array(n).fill(null), feel: LineRead['feel'] = new Array(n).fill(null), worlds: World[] = [], latin = latinFor(words, tongue);
  const make = (hit: { act: Act | null; s: number; tint?: string; neg?: boolean }, a: number, b: number, icon: Icon | null): Cue => ({ act: hit.act!, family: ACTS[hit.act!], strength: hit.s, negated: !!hit.neg, from: words[a].gi, to: words[b].gi, icon: iconOf(hit.act!, icon), ...(hit.tint ? { tint: hit.tint } : null) });
  const engRun = (i: number) => [words[i - 1], words[i + 1]].some(w => w && w.script === 'latin' && isEveryday('en', w.text));
  const toks = words.map((w, i): Tok => {
    if (w.script === 'latin' || w.script === 'other') return lookup(w, latin, engRun(i));
    const code = ONLY[w.script] ?? tongue.pick[w.script]; if (code && LANGS[code]?.scan) return { k: '', text: w.text, hit: null, icon: null, lex: null, code };
    return lookup(w, code === 'mr' ? ['mr', 'hi'] : [code ?? '?'], false);
  });
  // Phrases first, longest wins; words they leave alone speak for themselves. A phrase with its own "no" ("without you") is `whole`.
  const negs: Neg[] = [], used = new Uint8Array(n), whole = new Set<Cue>(), cutAfter = (i: number) => STOPS.test(words[i].text) || (i + 1 < n && /^[([（「]/.test(words[i + 1].text));
  for (let i = 0; i < n;) {
    const p = phraseAt(toks, i); if (!p) { i++; continue; }
    const end = i + Math.max(1, p.keep) - 1; for (let j = i; j <= end; j++) used[j] = 1;
    if (p.act) { const c = make({ act: p.act, s: p.s, tint: p.tint, neg: p.neg }, i, end, toks[i].icon ?? toks[end].icon); for (let j = i; j <= end; j++) { cues[j] = c; if (toks[j].lex?.no.has(toks[j].k)) whole.add(c); } }
    else if (p.head === 'no') negs.push({ at: end, f: 4, b: 0 });
    i = end + 1;
  }
  toks.forEach((t, i) => {
    if (t.hit?.world) worlds.push(t.hit.world);
    if (used[i]) return;
    if (t.hit?.act) cues[i] = make(t.hit, i, i, t.icon); else if (t.hit && (t.hit.v || t.hit.e !== 0.5)) feel[i] = [t.hit.v, t.hit.e];
    const no = t.lex && notWord(t.lex, t.k); if (no) negs.push({ at: i, f: no[0], b: no[1] });
  });
  // "don't cry": the first thing said after a "not", within reach and within the thought.
  const deny = (i: number): boolean => { const c = cues[i]; if (c) { if (!whole.has(c)) c.negated = true; return true; } const f = feel[i]; if (f && f[0]) { feel[i] = [f[0] * -0.6, f[1] * 0.8]; return true; } return false; };
  for (const g of negs) {
    let done = false; const lex = toks[g.at].lex!;
    if (g.f && !cutAfter(g.at)) for (let j = g.at + 1, reach = g.f; j < n && reach > 0; j++, reach--) {
      if (lex.cut.has(toks[j].k) && !used[j] && j > g.at + 1) break;
      if (deny(j)) {
        done = true; const c = cues[j]; let e = c ? c.to - words[0].gi : j;
        // "no dark clouds", "don't leave me lonely": the not covers what hangs on it.
        if (c && !cutAfter(e)) for (let q = e + 1; q <= e + 2 && q < n; q++) { if (lex.cut.has(toks[q].k) || toks[q].k === 'to') break; const d = cues[q]; if (d) { if (SORE.has(d.act) || ((c.family === 'quality' || c.act === 'dark') && !SIDE.has(d.act))) d.negated = true; break; } if (cutAfter(q)) break; }
        break;
      }
      if (cutAfter(j)) break;
    }
    if (g.b && !done) for (let j = g.at - 1; j >= 0 && j >= g.at - g.b; j--) { if (cutAfter(j)) break; if (deny(j)) break; if (lex.cut.has(toks[j].k)) break; }
  }
  // "like the rain": still rain, only a little softer than the real thing.
  toks.forEach((t, i) => {
    if (!t.lex || used[i] || !t.k) return;
    if (t.lex.likeF.has(t.k)) for (let j = i + 1; j < n && j <= i + 3; j++) if (cues[j]) { cues[j]!.strength *= 0.82; break; }
    if (t.lex.likeB.has(t.k)) for (let j = i - 1; j >= 0 && j >= i - 2; j--) if (cues[j]) { cues[j]!.strength *= 0.82; break; }
  });
  if (words.some(w => ONLY[w.script] ? LANGS[ONLY[w.script]]?.scan : LANGS[tongue.pick[w.script]]?.scan)) scanLine(words, tongue, cues, feel, worlds, make);
  // "blue sky", "cielo azul": the colour rubs off on what it describes.
  for (let i = 0; i < n; i++) { const c = cues[i]; if (c?.act !== 'colour' || c.negated) continue; for (const j of [i + 1, i - 1]) { const d = cues[j]; if (d && d.act !== 'colour' && !d.tint && d.family !== 'motion' && d.family !== 'change') { d.tint = c.tint; break; } } }
  return { cues, feel, worlds };
}

type Make = (hit: { act: Act | null; s: number; tint?: string; neg?: boolean }, a: number, b: number, icon: Icon | null) => Cue;
/** Chinese, Japanese, Thai: find words inside the running text, checked against the word breaks we were given. */
function scanLine(words: Word[], tongue: Tongue, cues: (Cue | null)[], feel: LineRead['feel'], worlds: World[], make: Make) {
  const code = words.map(w => ONLY[w.script] ?? tongue.pick[w.script]).find(c => c && LANGS[c]?.scan)!, lex = lexicon(code)!, d: LangData = lex.d;
  let text = ''; const at: number[] = [], start = new Set<number>(), end = new Set<number>();
  words.forEach((w, i) => { const s = w.text.normalize('NFC').toLowerCase(), lead = s.match(/^[\p{P}\p{S}]*/u)![0].length, tail = s.match(/[\p{P}\p{S}]*$/u)![0].length; start.add(text.length + lead); for (let j = 0; j < s.length; j++) at.push(i); text += s; end.add(text.length - tail); if (w.space) { at.push(i); text += ' '; } });
  const busy = new Uint8Array(text.length), len = new Array(words.length).fill(0);
  const put = (hit: Hit, a: number, b: number, act: Act | null, s = hit.s, icon: Icon | null = null) => {
    busy.fill(1, a, b); if (hit.world) worlds.push(hit.world); const i = at[a], j = at[b - 1];
    const neg = hit.neg || !!d.before?.test(text.slice(Math.max(0, a - 6), a)) || !!d.after?.test(text.slice(b, b + 8));
    if (!act) { if (hit.v || hit.e !== 0.5) feel[i] = [neg ? hit.v * -0.6 : hit.v, hit.e]; return; }
    for (let q = i; q <= j; q++) if (cues[q] && len[q] >= b - a) return;
    const c = make({ act, s, tint: hit.tint, neg }, i, j, icon ?? iconFor(words[i].text)); for (let q = i; q <= j; q++) { const o = cues[q]; if (o) for (let z = 0; z < cues.length; z++) if (cues[z] === o) cues[z] = null; } for (let q = i; q <= j; q++) { cues[q] = c; len[q] = b - a; }
  };
  for (const { re, hit } of lex.res) for (const m of text.matchAll(re)) if (m[0] && !busy.slice(m.index, m.index + m[0].length).some(Boolean)) put(hit, m.index, m.index + m[0].length, hit.act);
  for (let i = 0; i < text.length; i++) {
    if (busy[i]) continue;
    for (const [w, hit] of lex.scan.get(text[i]) ?? []) {
      const e = i + w.length; if (!text.startsWith(w, i) || busy.slice(i, e).some(Boolean)) continue;
      if (w.length === 1) { if (!start.has(i)) continue; if (!end.has(e)) { const t = words[at[i]].text, rest = bare(t).slice(1); if (!d.tail?.test(rest)) continue; } }
      else if (!start.has(i) && (!end.has(e) || (code === 'th' && w.length < 4))) continue;
      put(hit, i, e, hit.act); i = e - 1; break;
    }
  }
  words.forEach((w, i) => {
    if (cues[i] || (w.script === 'latin')) return; const a = at.indexOf(i), b = at.lastIndexOf(i) + 1; if (busy.slice(a, b).some(Boolean)) return;
    const icon = iconFor(w.text), p = icon && PICTURE.get(icon.id); if (p?.act) put({ ...PLAIN, tint: p.act === 'gold' ? TINTS.gold : undefined }, a, text[b - 1] === ' ' ? b - 1 : b, p.act, p.weak ? 0.4 : 0.66, icon);
  });
}
