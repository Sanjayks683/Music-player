/** Spells Indian-script word lists in Latin letters, the way lyric sites do, and folds the many ways people type them. */
import type { LangData } from './lexicon';

/** The Indian scripts share one layout in Unicode, so one table serves them all (offset within the block). */
const V: Record<number, string> = { 0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0b: 'ri', 0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au', 0x0d: 'e' };
const M: Record<number, string> = { 0x3e: 'aa', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri', 0x45: 'e', 0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au', 0x57: 'au' };
const C: Record<number, string> = { 0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'n', 0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'n', 0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n', 0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm', 0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'zh', 0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h' };
const CHILLU: Record<string, string> = { 'ൺ': 'n', 'ൻ': 'n', 'ർ': 'r', 'ൽ': 'l', 'ൾ': 'l', 'ൿ': 'k' };

/** One word or pattern in Latin letters. Signs the lists use (- ! | * ? < >) pass through. */
export function spell(s: string, script: 'deva' | 'taml' | 'telu' | 'mlym' | 'knda'): string {
  if (!/[\u0900-\u0D7F]/.test(s)) return s;
  // Units of [consonant(s), vowel]; '' marks the inherent vowel, '-' none.
  const u: [string, string][] = [], ch = [...s.normalize('NFC')];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i], n = c.charCodeAt(0), o = n >= 0x900 && n < 0xd80 ? n & 0x7f : -1;
    if (CHILLU[c]) { u.push([CHILLU[c], '-']); continue; }
    if (o < 0) { u.push([c, '-']); continue; }
    if (o === 0x3c) continue;
    if (V[o]) u.push(['', V[o]]); else if (M[o]) { if (u.length) u[u.length - 1][1] = M[o]; }
    else if (o === 0x4d) { if (u.length) u[u.length - 1][1] = '-'; }
    else if (o === 1 || o === 2 || o === 0x70) u.push([script === 'deva' || (ch[i + 1] && !/[\u0C2A-\u0C2E\u0CAA-\u0CAE\u0D2A-\u0D2E]/.test(ch[i + 1])) ? 'n' : 'm', '-']);
    else if (C[o]) {
      let k = C[o]; const next = ch[i + 1] && ch[i + 1].charCodeAt(0) & 0x7f, twin = ch[i + 1] && next === 0x4d && ch[i + 2] === c;
      if (script === 'taml') { const p = u[u.length - 1]; if (k === 't' && o === 0x1f && !twin && !(p && p[0] === 't' && p[1] === '-')) k = 'd'; if (o === 0x24) k = 'th'; if (o === 0x31 && p?.[0] === 'r' && p[1] === '-') p[0] = 't'; }
      u.push([k, '']);
    }
  }
  // Hindi drops the unwritten "a" at the end of a word and between open syllables: sapanaa → sapnaa.
  if (script === 'deva') for (let i = u.length - 1; i >= 0; i--) { if (u[i][1] !== '' || !u[i][0]) continue; const letter = /[a-z]/.test(u[i][0]), last = !u[i + 1] || !/[a-z]/.test(u[i + 1][0] + u[i + 1][1]); if (!letter) continue; if (last && i > 0) u[i][1] = '-'; else if (i > 0 && u[i - 1][1] !== '-' && u[i + 1]?.[0] && u[i + 1][1] !== '-' ) u[i][1] = '-'; }
  return u.map(([c, v]) => c + (v === '-' ? '' : v || 'a')).join('');
}

const once = (s: string) => s.replace(/(.)\1+/g, '$1');
/** Hindi and its neighbours. A few long vowels must stay long: maar (hit) is not mar (die). */
const LONG = /^(?:maar|haar|thaam|raah|chaal|saal|jaal|baadal|baahar|kaam|baal|taal|haal|daal|naam|maan|paar|kaan|jaan|baat|raas|aage|kaat)/;
export const normHi = (s: string) => {
  if (!/^[a-z'-]/.test(s)) return s; const m = s.match(LONG);
  const f = (x: string) => once(x.replace(/([aeiou])y([ie])/g, '$1$2').replace(/aa+/g, 'a').replace(/ee+|ii+/g, 'i').replace(/oo+|uu+/g, 'u').replace(/chh/g, 'ch').replace(/ph/g, 'f').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ksh').replace(/ei|ai|ae/g, 'e').replace(/ou|au|ao(?=[a-z])/g, 'o').replace(/ck/g, 'k'));
  return m ? m[0] + f(s.slice(m[0].length)) : f(s);
};
/** Tamil: one letter stands for k/g, t/th/dh, p/b, s/ch/j. "zh" stays apart from "l" (mazhai rain, malai mountain), long "aad" from short (dance, hit). */
const KEEP = /^(?:aa(?=[dt])|paa(?=[dt])|vaa(?=z)|maa(?=[rl]))/;
export const normTa = (s: string) => {
  if (!/^[a-z'-]/.test(s)) return s; const m = s.match(KEEP)?.[0] ?? '';
  return m + once(s.slice(m.length).replace(/zh/g, 'z').replace(/ndr/g, 'nr').replace(/t+r/g, 'tr').replace(/th|dh/g, 't').replace(/ch|sh|j/g, 's').replace(/g/g, 'k').replace(/b/g, 'p').replace(/w/g, 'v').replace(/aa+/g, 'a').replace(/ee+|ii+/g, 'i').replace(/oo+|uu+/g, 'u').replace(/ae|ei/g, 'e').replace(m ? /^$/ : /^ye/, 'e'));
};
/** Telugu, Kannada, Malayalam. */
export const normTe = (s: string) => {
  if (!/^[a-z'-]/.test(s)) return s; const m = s.match(KEEP)?.[0] ?? '';
  return m + s.slice(m.length).replace(/z(?!h)/g, 'j').replace(/zh/g, 'z').replace(/thth|tth/g, 't').replace(/([tdkgbp])h/g, '$1').replace(/ch/g, 'c').replace(/sh/g, 's').replace(/w/g, 'v').replace(/aa+/g, 'a').replace(/ee+|ii+/g, 'i').replace(/oo+|uu+/g, 'u').replace(m ? /^$/ : /^ye/, 'e').replace(/nj|gn|ny/g, 'n').replace(/([^l])\1+/g, '$1');
};

/** The same language in Latin letters: `extra` rows come first, so they can settle words that look alike once the accents are gone. */
export function romanise(d: LangData, script: Parameters<typeof spell>[1], own: Pick<LangData, 'norm' | 'verbs' | 'loose' | 'nouns' | 'not'> & { words?: string; phrases?: string; no?: string; fn?: string; cut?: string; like?: string }): LangData {
  const sp = (t?: string) => (t ?? '').split(/([\s;=]+)/).map(x => x.split('|').map(y => spell(y, script)).join('|')).join('');
  // Stems as they look once an ending is on: chamak-tee but chamk-ee; idhayam but idhayath-il; kaatru but kaatr-il.
  const more = (w: string) => (w[0] === '#' ? w : script === 'deva' ? w + (/[aeiou][^aeiou]+a[^aeiou]-$/.test(w) ? ' ' + w.replace(/a([^aeiou])-$/, '$1-') : '') : w.length < 6 || w.endsWith('-') ? w : /am$/.test(w) ? `${w} ${script === 'taml' || script === 'mlym' ? w.slice(0, -1) + 'th' : w.slice(0, -1)}` : /[^aeiou]u$/.test(w) ? `${w} ${w.slice(0, -1)}` : w);
  const words = () => d.words.split('\n').map(r => { const [h, ...ws] = r.split(' '); return [h, ...ws.map(w => { const a = spell(w, script), t = a.match(/[~!]$/)?.[0] ?? ''; return more(t ? a.slice(0, -1) : a).split(' ').map(x => x + t).join(' '); })].join(' '); }).join('\n');
  return { get words() { return `${own.words ?? ''}\n${words()}`; }, get phrases() { return `${own.phrases ?? ''}\n${sp(d.phrases)}`; }, no: own.no ?? sp(d.no), cut: `${own.cut ?? ''} ${sp(d.cut)}`, like: own.like ?? sp(d.like), fn: `${own.fn ?? ''} ${sp(d.fn)}`, norm: own.norm, verbs: own.verbs, loose: own.loose, nouns: own.nouns, not: own.not, joins: d.joins };
}
