/** One language's words and phrases, unpacked the first time a song needs them. */
import type { Act, World } from '../meaning';
import { family, fold, Matcher } from '../icons/match';
import { bare } from '../text';
import { FEELING, TINTS } from './acts';

export interface LangData {
  /** Rows of "head word word …". Head: an act (`fall`, `fall~` = weak link, `sun#gold` = tinted), `#red` a colour, `+`/`-` a good or bad word, `*` a lively one,
   *  `x` nothing to act out; `@night` after or instead of it hints at a world. Words: `word` takes the language's noun endings, `word!` only as
   *  written, `word~` a weak link, `stem-` takes verb endings, `+verb` writes out the regular English forms. */
  words: string;
  /** Rows of "head= pattern ; pattern". Tokens: `a|b` either, `a?` may be missing, `ab*` / `*ab` start or end, `<fall>` any word of that act,
   *  `_` anything, `/` what follows must be there but is not part of it. Extra heads: `yes` the words before cancel out ("can't stop / dancing"),
   *  `no` they say no to what follows, `cry-` the act held back. With `scan` each pattern is a regular expression over the whole line. */
  phrases?: string;
  /** Words that say no: "f3 don't" looks up to 3 words ahead, "b1 वेண்டாம்" one back, "e2 nicht" ahead first, then back. */
  no?: string;
  /** Words that start a new thought and so end the reach of a "no". */
  cut?: string;
  /** Words that compare: "f like" before the picture, "b போல" after it. */
  like?: string;
  /** Everyday words with nothing to show; they also tell languages of one script apart. */
  fn?: string;
  /** Matcher rules to borrow for noun endings, or our own. */
  nouns?: string | RegExp;
  /** Endings a `stem-` may carry; `most` is the longest ending in letters. */
  verbs?: RegExp;
  /** More endings, for stems of five letters and up. */
  loose?: RegExp;
  /** Whole words that carry their own "not". */
  not?: RegExp;
  /** Extra spelling folds, applied to lists and lyrics alike. */
  norm?: (s: string) => string;
  /** Endings also hang on the words of `no`. */
  joins?: boolean;
  /** Written without spaces: words are found inside the line, and `before` / `after` test the text around one for a "not". */
  scan?: boolean; before?: RegExp; after?: RegExp;
  /** What may follow a one-letter word inside a longer token. */
  tail?: RegExp;
}
export interface Hit { act: Act | null; s: number; /** -1..1 / 0..1 of its own, for words without an act */ v: number; e: number; tint?: string; world?: World; neg?: boolean }
export interface Pattern { head: string; act: Act | null; s: number; tint?: string; neg: boolean; toks: Tok[]; keep: number }
export interface Tok { lit?: Set<string>; pre?: string[]; suf?: string[]; acts?: Set<Act>; any?: boolean }

const LIVELY = 0.85;
/** A listed stem that stops on a bare consonant, so the ending starts with one: விழித்|தேன். */
const VIRAMA = /[\u0BCD\u0C4D\u0CCD\u0D4D]$/;
/** Spelling a word is looked up by. The same few hundred words come round again and again, so they are remembered. */
const keys = new Map<unknown, Map<string, string>>();
export function key(text: string, norm?: (s: string) => string): string {
  let m = keys.get(norm); if (!m) keys.set(norm, (m = new Map())); let k = m.get(text); if (k !== undefined) return k;
  if (norm) k = norm(key(text)); else { const b = bare(text); k = fold(b, family(b)); }
  if (m.size > 8000) m.clear(); m.set(text, k); return k;
}

/** "burn" → burns, burning, burnin, burned. */
function forms(b: string): string[] {
  const dbl = /^[^aeiou]*[aeiou][bdgmnprt]$/.test(b) ? b + b.at(-1) : b, e = /[^eoy]e$/.test(b), y = /[^aeiou]y$/.test(b), ing = (e ? b.slice(0, -1) : dbl) + 'in';
  return [b, y ? b.slice(0, -1) + 'ies' : /(?:[sxz]|ch|sh)$/.test(b) ? b + 'es' : b + 's', ing, ing + 'g', y ? b.slice(0, -1) + 'ied' : /e$/.test(b) ? b + 'd' : dbl + 'ed'];
}

/** Splits "head" into its parts. */
function headOf(h: string): Hit {
  const m = h.match(/^(#?[a-z]*|[-+*]?)([~!]?)(-?)(?:#([a-z]+))?(?:@([a-z]+))?$/); if (!m) throw new Error(`meaning: bad head "${h}"`);
  const [, name, mark, minus, tint, world] = m, plus = name === '+' || h === '+', bad = name === '-' || h === '-';
  const hit: Hit = { act: null, s: mark === '~' ? 0.42 : 0.72, v: plus ? 0.55 : bad ? -0.6 : name === '*' ? 0.2 : 0, e: name === '*' ? LIVELY : 0.5 };
  if (tint) hit.tint = TINTS[tint];
  if (world) hit.world = world as World;
  if (name[0] === '#') { hit.act = name === '#gold' ? 'gold' : 'colour'; hit.tint = TINTS[name.slice(1)]; if (!hit.tint) throw new Error(`meaning: no colour "${name}"`); }
  else if (/^[a-z]/.test(name) && !/^(?:x|yes|no)$/.test(name)) { hit.act = name as Act; if (minus) hit.neg = true; }
  const f = hit.act && FEELING.get(hit.act); if (f) [hit.v, hit.e] = f;
  return hit;
}

export class Lexicon {
  readonly d: LangData;
  private exact = new Map<string, Hit>();
  private stems = new Map<string, Hit>();
  /** Words that take no endings. */
  private only = new Set<string>();
  private most = 0;
  private matcher = new Matcher({});
  private rows: Hit[] = [];
  private seen = new Map<string, Hit | null>();
  private nounRe: RegExp | null;
  readonly fn = new Set<string>();
  readonly cut = new Set<string>();
  readonly likeF = new Set<string>(); readonly likeB = new Set<string>();
  /** word → [reach ahead, reach back] */
  readonly no = new Map<string, [number, number]>();
  readonly byWord = new Map<string, Pattern[]>(); readonly byAct = new Map<Act, Pattern[]>(); readonly loose: Pattern[] = [];
  /** For unspaced scripts: first letter → entries, longest first; and whole-line expressions. */
  readonly scan = new Map<string, [string, Hit][]>(); readonly res: { re: RegExp; hit: Hit; head: string }[] = [];

  constructor(d: LangData) {
    this.d = d; this.nounRe = d.nouns instanceof RegExp ? d.nouns : null;
    const nm = (w: string) => { const k = fold(w, family(w)); return d.norm ? d.norm(k) : k; }, set = (s: string | undefined, to: Set<string>) => { for (const w of s?.split(/\s+/) ?? []) if (w) to.add(nm(w)); };
    // Everyday words first: once accents are gone "saaye" (shade) must not swallow "se" (from).
    set(d.fn, this.fn); set(d.cut, this.cut); const x = headOf('x'); for (const w of this.fn) this.put(w, x);
    for (const row of d.words.split('\n')) {
      const ws = row.trim().split(/\s+/); if (!ws[0]) continue; const main = headOf(ws[0]), strong = this.rows.push(main) - 1; let weak: Hit | undefined;
      for (let i = 1; i < ws.length; i++) {
        let w = ws[i], n = strong, hit = main; if (w.endsWith('~') && w.length > 1) { w = w.slice(0, -1); hit = weak ??= { ...main, s: 0.42 }; n = this.rows.length; this.rows.push(hit); }
        if (w[0] === '+' && w.length > 1) for (const f of forms(w.slice(1))) this.put(f, hit);
        else if (w.endsWith('-') && w.length > 1) { const s = nm(w.slice(0, -1)); if (!this.stems.has(s)) this.stems.set(s, hit); this.most = Math.max(this.most, s.length); }
        else if (w.endsWith('!')) { const k = nm(w.slice(0, -1)); this.put(k, hit); this.only.add(k); }
        else { const k = nm(w); if (this.put(k, hit) && typeof d.nouns === 'string') this.matcher.add(k, n, d.nouns); this.most = Math.max(this.most, k.length); }
      }
    }
    for (const r of d.no?.split(';') ?? []) { const [c, ...ws] = r.trim().split(/\s+/), n = +c.slice(1); for (const w of ws) { this.no.set(nm(w), c[0] === 'f' ? [n, 0] : c[0] === 'b' ? [0, n] : [n, n]); this.put(nm(w), x); } }
    for (const r of d.like?.split(';') ?? []) { const [c, ...ws] = r.trim().split(/\s+/); for (const w of ws) { (c === 'f' ? this.likeF : this.likeB).add(nm(w)); this.put(nm(w), x); } }
    for (const row of d.phrases?.split('\n') ?? []) {
      const at = row.indexOf('='); if (at < 0) continue; const head = row.slice(0, at).trim(), hit = headOf(head); if (hit.act) hit.s = hit.s < 0.5 ? 0.5 : 0.85;
      for (const p of row.slice(at + 1).replace(/~/g, '').split(' ; ')) if (p.trim()) { if (d.scan) this.res.push({ re: new RegExp(p.trim(), 'gu'), hit, head: head.replace(/[~!#-].*$/, '') }); else this.pattern(p.trim(), hit, head.replace(/[~!#-].*$/, ''), nm); }
    }
    if (d.scan) { for (const [w, h] of this.exact) { const c = w[0], l = this.scan.get(c); if (l) l.push([w, h]); else this.scan.set(c, [[w, h]]); } for (const l of this.scan.values()) l.sort((a, b) => b[0].length - a[0].length); }
  }
  /** First row that names a word gives its act; later rows can still add a world to it. */
  private put(k: string, hit: Hit) { const o = this.exact.get(k); if (!o) { this.exact.set(k, hit); return true; } if (hit.world && !o.world) this.exact.set(k, { ...o, world: hit.world }); return false; }

  private pattern(p: string, hit: Hit, head: string, nm: (s: string) => string) {
    const parts = p.split(/\s+/), run = (i: number, toks: Tok[], keep: number): void => {
      if (i === parts.length) {
        if (!toks.length) return; const q: Pattern = { head, act: hit.act, s: hit.s, tint: hit.tint, neg: !!hit.neg, toks, keep: keep < 0 ? toks.length : keep }, f = toks[0];
        if (f.any || f.pre || f.suf) this.loose.push(q); else { for (const w of f.lit ?? []) { const l = this.byWord.get(w); if (l) l.push(q); else this.byWord.set(w, [q]); } for (const a of f.acts ?? []) { const l = this.byAct.get(a); if (l) l.push(q); else this.byAct.set(a, [q]); } }
        return;
      }
      let s = parts[i]; if (s === '/') return run(i + 1, toks, toks.length);
      if (s.endsWith('?')) { s = s.slice(0, -1); run(i + 1, toks, keep); }
      const t: Tok = {}; for (const a of s.split('|')) { if (a === '_') t.any = true; else if (a[0] === '<') (t.acts ??= new Set()).add(a.slice(1, -1) as Act); else if (a[0] === '*') (t.suf ??= []).push(a.slice(1)); else if (a.endsWith('*')) (t.pre ??= []).push(nm(a.slice(0, -1))); else (t.lit ??= new Set()).add(nm(a)); }
      run(i + 1, [...toks, t], keep);
    };
    run(0, [], -1);
  }

  /** What a word (already through `key`) means here, or null when this language does not know it. */
  find(k: string): Hit | null { let h = this.seen.get(k); if (h === undefined) { if (this.seen.size > 20000) this.seen.clear(); this.seen.set(k, (h = this.look(k))); } return h; }
  private look(k: string): Hit | null {
    let h = this.exact.get(k); if (h) return h;
    if (!k) return null;
    // Loooove, nooo, हाँऽऽ
    if (/(.)\1\1/u.test(k)) for (const s of [k.replace(/(.)\1{2,}/gu, '$1'), k.replace(/(.)\1{2,}/gu, '$1$1')]) { const g = this.look(s); if (g) return g; }
    const { verbs, loose, nouns, not } = this.d; let verb: Hit | null = null, vl = 0, nl = 0, tail = '', noun: Hit | null = null;
    for (let i = Math.min(k.length, this.most); i >= 2 && !(vl && nl); i--) {
      const a = k.slice(0, i), rest = k.slice(i);
      if (!vl && (h = this.stems.get(a)) && (verbs?.test(rest) || (i >= 5 && loose?.test(rest)) || (rest.length < 14 && VIRAMA.test(a)))) { verb = h; vl = i; tail = rest; }
      if (this.nounRe && rest && i >= 4 && !this.only.has(a) && (h = this.exact.get(a)) && this.nounRe.test(rest)) return vl > i ? verb : h;
      if (!nl && !this.only.has(a) && (noun = this.exact.get(a) ?? null)) nl = i;
    }
    // Whichever stem explains more of the word wins: படகில் is a boat, not a verb.
    if (typeof nouns === 'string') { const n = this.matcher.find(k); if (n >= 0 && (!verb || nl >= vl)) return nouns === 'ko' && not?.test(k) ? { ...this.rows[n], neg: true } : this.rows[n]; }
    if (verb && noun && nl > vl) return noun;
    if (verb) return tail && not?.test(k) ? { ...verb, neg: true } : verb;
    // city's, l'amour, beat'u
    const q = k.lastIndexOf("'"); if (q > 2 && k.length - q <= 5) { const g = this.look(k.slice(0, q)); if (g) return g; }
    if (/[-–—/~…,.]/.test(k)) for (const p of k.split(/[-–—/~…,.]+/u)) if (p.length > 1 && p !== k) { const g = this.look(p); if (g?.act) return g; }
    return null;
  }
}
