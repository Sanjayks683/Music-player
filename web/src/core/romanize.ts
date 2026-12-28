/** How a word sounds, in everyday Latin letters ("காதல்" → "kaadhal"), for singing along. null where rules are not enough (Chinese, kanji, Thai, Arabic). */
import type { Script } from './types';

const CONS: Record<number, string> = { 0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng', 0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'ny', 0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n', 0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm', 0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'zh', 0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h' };
const VOW: Record<number, string> = { 0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0b: 'ri', 0x0d: 'e', 0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au' };
const SIGN: Record<number, string> = { 0x3e: 'aa', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri', 0x45: 'e', 0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au' };
const NUKTA: Record<number, string> = { 0x15: 'q', 0x16: 'kh', 0x17: 'g', 0x1c: 'z', 0x21: 'd', 0x22: 'dh', 0x2b: 'f', 0x2f: 'y', 0x32: 'l', 0x38: 'sh' };
const BASE: Partial<Record<Script, number>> = { devanagari: 0x900, bengali: 0x980, gurmukhi: 0xa00, gujarati: 0xa80, oriya: 0xb00, tamil: 0xb80, telugu: 0xc00, kannada: 0xc80, malayalam: 0xd00 };
const CHILLU: Record<string, string> = { 'ൺ': 'n', 'ൻ': 'n', 'ർ': 'r', 'ൽ': 'l', 'ൾ': 'l', 'ൿ': 'k' };
interface Syl { c: string; /** consonant offset, 0 for none */ o: number; v: string; /** the vowel is the unwritten "a" */ inh: boolean }

function indic(w: string, script: Script): string {
  const base = BASE[script]!, tamil = script === 'tamil', south = tamil || script === 'telugu' || script === 'kannada' || script === 'malayalam', out: Syl[] = []; let tail = '';
  const cs = [...w.normalize('NFC')];
  for (let i = 0; i < cs.length; i++) {
    const ch = cs[i], o = ch.codePointAt(0)! - base; if (CHILLU[ch]) { out.push({ c: CHILLU[ch], o: 0x28, v: '', inh: false }); continue; }
    if (o < 0 || o > 0x7f) { if (/[\p{L}\p{N}'-]/u.test(ch)) out.push({ c: ch, o: 0, v: '', inh: false }); continue; }
    if (CONS[o]) { let c = CONS[o]; if (cs[i + 1]?.codePointAt(0) === base + 0x3c) { c = NUKTA[o] ?? c; i++; } if (south && !tamil) c = o === 0x24 ? 'th' : c; out.push({ c, o, v: 'a', inh: true }); }
    else if (o >= 0x58 && o <= 0x5f && !south) out.push({ c: ['q', 'kh', 'g', 'z', 'd', 'dh', 'f', 'y'][o - 0x58], o: 0x21, v: 'a', inh: true });
    else if (VOW[o]) out.push({ c: '', o: 0, v: VOW[o], inh: false });
    else if (SIGN[o] && out.length) { const s = out[out.length - 1]; s.v = SIGN[o]; s.inh = false; }
    else if (o === 0x4d && out.length) { const s = out[out.length - 1]; s.v = ''; s.inh = false; }
    else if (o === 0x02 || o === 0x01 || (o === 0x70 && script === 'gurmukhi')) { const n = cs[i + 1] ? cs[i + 1].codePointAt(0)! - base : 0; out.push({ c: n >= 0x2a && n <= 0x2e ? 'm' : !n && south ? 'm' : 'n', o: 0x02, v: '', inh: false }); }
    else if (o === 0x71 && script === 'gurmukhi') { const n = cs[i + 1] ? cs[i + 1].codePointAt(0)! - base : 0; if (CONS[n]) out.push({ c: CONS[n][0], o: 0x02, v: '', inh: false }); }
    else if (o === 0x03) tail = 'h';
  }
  if (tamil) for (let i = 0; i < out.length; i++) {
    // Tamil writes k/g, s/j, t/d, th/dh, p/b with one letter each; the neighbours decide.
    const s = out[i], p = out[i - 1], n = out[i + 1], twin = (p && p.o === s.o && !p.v) || (n && n.o === s.o && !s.v), nasal = p && !p.v && [0x19, 0x1e, 0x23, 0x28, 0x29, 0x2e].includes(p.o), soft = nasal || (!!p && !!p.v && !!s.v);
    if (s.o === 0x15) s.c = twin ? 'k' : soft ? 'g' : 'k'; else if (s.o === 0x1a) s.c = twin ? (n?.o === s.o && !s.v ? '' : 'ch') : nasal ? 'j' : 's'; else if (s.o === 0x1f) s.c = twin ? 't' : soft ? 'd' : 't'; else if (s.o === 0x24) s.c = twin ? (n?.o === s.o && !s.v ? 't' : 'th') : soft ? 'dh' : 'th'; else if (s.o === 0x2a) s.c = twin ? 'p' : soft ? 'b' : 'p';
    else if (s.o === 0x31) s.c = twin ? (n?.o === s.o && !s.v ? 't' : 'r') : nasal ? 'dr' : 'r'; else if (s.o === 0x19 && n?.o === 0x15) { s.c = 'n'; } else if (s.o === 0x1e && n?.o === 0x1a) s.c = 'n';
  }
  if (!south) {
    // The unwritten "a" goes silent at the end of a word and between two spoken syllables: dhadakana → dhadkan.
    // After a pair it stays only where it is needed to say the pair: mitra, but ishq, dard, chaand.
    const last = out[out.length - 1], prev = out[out.length - 2]; if (prev && last.inh) last.v = prev.v !== '' || prev.o === 0x02 || (script !== 'bengali' && ![0x2f, 0x30, 0x35, 0x32, 0x28, 0x2e].includes(last.o)) ? '' : script === 'bengali' ? 'o' : 'a';
    for (let i = out.length - 2; i > 0; i--) { const s = out[i], p = out[i - 1], n = out[i + 1]; if (s.inh && s.v && p.v && n.c && n.v && n.o !== 0x02) s.v = ''; }
    if (script === 'bengali') for (const s of out) if (s.inh && s.v === 'a') s.v = 'o';
  }
  let r = out.map(s => s.c + s.v).join('') + tail;
  // Long vowels at the end are written short: meraa → mera, zindagee → zindagi.
  if (out.filter(s => s.v).length > 1) r = r.replace(/aa$/, 'a').replace(/ee$/, 'i').replace(/oo$/, 'u');
  return r.replace(/chch/g, 'cch').replace(/thth/g, 'tth').replace(/shsh/g, 'ssh').replace(/ksh?sh/g, 'ksh');
}

const LEAD = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'], MID = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const END = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
/** What a final consonant becomes when the next syllable starts with a vowel. */
const LINK = ['', 'g', 'kk', 'ks', 'n', 'nj', 'n', 'd', 'r', 'lg', 'lm', 'lb', 'ls', 'lt', 'lp', 'r', 'm', 'b', 'ps', 's', 'ss', 'ng', 'j', 'ch', 'k', 't', 'p', ''];
function hangul(w: string): string {
  let r = ''; const cs = [...w.normalize('NFC')], at = (ch?: string) => { const n = (ch?.codePointAt(0) ?? 0) - 0xac00; return n >= 0 && n < 11172 ? { l: Math.floor(n / 588), v: Math.floor((n % 588) / 28), t: n % 28 } : null; }; let carry = '';
  cs.forEach((ch, i) => { const s = at(ch), n = at(cs[i + 1]); if (!s) { r += /[\p{L}\p{N}'-]/u.test(ch) ? ch : ''; carry = ''; return; } let lead = carry || LEAD[s.l]; if (!carry && LEAD[s.l] === 'r' && r.endsWith('l')) lead = 'l'; carry = ''; let end = END[s.t];
    if (s.t && n) { if (n.l === 11 && s.t !== 21) { carry = LINK[s.t]; end = ''; if (s.t === 27) carry = ''; } else if (n.l === 2 || n.l === 6) end = ({ k: 'ng', t: 'n', p: 'm' } as Record<string, string>)[end] ?? end; else if (n.l === 5 && end === 'n') end = 'l'; }
    r += lead + MID[s.v] + end; });
  return r;
}
const KANA: Record<string, string> = Object.fromEntries('あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をo んn がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ゔvu ぁa ぃi ぅu ぇe ぉo'.split(' ').map(x => [x[0], x.slice(1)]));
function kana(w: string): string | null {
  if (/[\p{Script=Han}]/u.test(w)) return null; const s = [...w].map(c => { const n = c.codePointAt(0)!; return n >= 0x30a1 && n <= 0x30f6 ? String.fromCodePoint(n - 0x60) : c; }); let r = '', twice = false;
  for (let i = 0; i < s.length; i++) { const c = s[i], n = s[i + 1]; if (c === 'っ') { twice = true; continue; } if (c === 'ー') { r += r.slice(-1); continue; } let x = KANA[c] ?? (/[\p{L}\p{N}]/u.test(c) ? c : ''); if (n && 'ゃゅょ'.includes(n)) { x = x.slice(0, -1) + (/^(?:sh|ch|j)/.test(x) ? '' : 'y') + { ゃ: 'a', ゅ: 'u', ょ: 'o' }[n as 'ゃ']; i++; } else if (n && 'ぁぃぇぉ'.includes(n) && /^(?:f|v|t|d|sh|ch|j|ts)/.test(x)) { x = x.replace(/[aiueo]$/, '') + KANA[n]; i++; } if (twice && x) { x = (x.startsWith('ch') ? 't' : x[0]) + x; twice = false; } r += x; }
  return r;
}
const pairs = (s: string) => Object.fromEntries(s.split(' ').map(x => [x[0], x.slice(1)]));
const CYR: Record<string, string> = pairs('аa бb вv гg дd еe ёyo жzh зz иi йy кk лl мm нn оo пp рr сs тt уu фf хkh цts чch шsh щshch ъ ыy ь эe юyu яya іi їyi єye ґg ўw'), GRK: Record<string, string> = pairs('αa βv γg δd εe ζz ηi θth ιi κk λl μm νn ξx οo πp ρr σs ςs τt υy φf χch ψps ωo');

const seen = new Map<string, string | null>();
export function romanize(word: string, script: Script): string | null {
  const hit = seen.get(word); if (hit !== undefined) return hit; const w = word.replace(/[\u200b-\u200d\ufeff]/g, ''); let r: string | null = null;
  if (BASE[script]) r = indic(w, script); else if (script === 'hangul') r = hangul(w); else if (script === 'kana') r = kana(w);
  else if (script === 'cyrillic') r = [...w.toLowerCase()].map(c => CYR[c] ?? (/[\p{L}\p{N}'-]/u.test(c) ? c : '')).join(''); else if (script === 'greek') r = [...w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ου/g, 'u').replace(/μπ/g, 'b').replace(/ντ/g, 'd').replace(/[αε]ι/g, 'e').replace(/οι|ει/g, 'i')].map(c => GRK[c] ?? (/[\p{L}\p{N}'-]/u.test(c) ? c : '')).join('');
  else if (script === 'latin' || script === 'other') r = w; if (seen.size > 8000) seen.clear(); seen.set(word, r); return r;
}
/** Scripts that need help and can get it. */
export const canRomanize = (s: Script) => !!BASE[s] || s === 'hangul' || s === 'cyrillic' || s === 'greek' || s === 'kana';
