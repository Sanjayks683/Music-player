/**
 * The same song in its own script. Many Indian songs are filed in Latin letters ("Munbe vaa"), which no translator can
 * read. Somebody has usually typed them properly as well: find that version and lay the two side by side, line by line.
 */
import { findLyrics, songFromHit, type LrcHit, type TrackInfo } from '../core/lyrics';
import { canRomanize, romanize } from '../core/romanize';
import { scriptOf } from '../core/text';
import type { Line, Script, Song } from '../core/types';

const FOLD: [RegExp, string][] = [[/zh/g, 'l'], [/ksh|x/g, 'ks'], [/[csj]h+|[jz]/g, 's'], [/[td]h*/g, 't'], [/ph|bh|[bf]/g, 'p'], [/[gk]h*|[qc]/g, 'k'], [/w/g, 'v'], [/ng|m/g, 'n'], [/[hy]/g, '']];
/** What all spellings of a word agree on, more or less: the consonants, with those that people mix up made one. "kaadhal", "Kadhal", "காதல்" → ktl. */
export function sound(text: string): string { let s = text.normalize('NFD').toLowerCase().replace(/[^a-z]+/g, ''); for (const [a, b] of FOLD) s = s.replace(a, b); return s.replace(/[aeiou]+/g, '').replace(/(.)\1+/g, '$1'); }
/** The same for a line in any script that has an alphabet; null if its words can't be spelled out. */
export function soundOf(l: Pick<Line, 'words'>): string | null {
  let out = '', lost = 0; for (const w of l.words) { const r = romanize(w.text, w.script); if (r === null) lost += w.text.length; else out += r + ' '; } const s = sound(out); return lost && s.length < lost * 2 ? null : s;
}
type Bag = Map<string, number>;
const bags = new Map<string, Bag>();
const bag = (s: string): Bag => { const had = bags.get(s); if (had) return had; if (bags.size > 4000) bags.clear(); const m: Bag = new Map(), t = ` ${s} `; bags.set(s, m); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
/** 0..1, how much of the sound two lines share. */
export function alike(a: string, b: string): number { if (!a || !b) return 0; if (a === b) return 1; const p = bag(a), q = bag(b); let hit = 0; for (const [g, k] of p) hit += Math.min(k, q.get(g) ?? 0); return (2 * hit) / (a.length + b.length + 2); }

export interface Aligned { /** for each line of the song, the words in its own script, or null */ text: (string | null)[]; /** share of lines that found a partner, by length */ share: number; /** how alike the pairs sound, 0..1 */ sure: number }

/**
 * Lays `other` beside `song`. Both the order and the sound of the lines have to agree; the time helps where a line comes
 * back often, once it is known how far the two recordings are apart. One line may stand beside two.
 */
export function align(song: Pick<Song, 'lines' | 'sync'>, other: Pick<Song, 'lines' | 'sync'>): Aligned {
  const A = song.lines, B = other.lines, n = A.length, m = B.length, a = A.map(l => soundOf(l) ?? ''), b = B.map(l => soundOf(l) ?? ''), out: (string | null)[] = A.map(() => null); if (!n || !m) return { text: out, share: 0, sure: 0 };
  const timed = [song, other].every(s => s.sync === 'word' || s.sync === 'line'), seen = new Map<string, number>(), like = (x: string, y: string) => { const k = x + '|' + y; let v = seen.get(k); if (v === undefined) seen.set(k, (v = alike(x, y))); return v; };
  // How far apart in time: the shift most of the clearly equal lines agree on.
  let shift = 0, known = false;
  if (timed) { const votes = new Map<number, number>(); for (let i = 0; i < n; i++) if (a[i].length > 5) for (let j = 0; j < m; j++) { const d = B[j].start - A[i].start; if (Math.abs(d) < 60 && like(a[i], b[j]) > 0.6) { const k = Math.round(d * 2); for (const x of [k - 1, k, k + 1]) votes.set(x, (votes.get(x) ?? 0) + (x === k ? 1 : 0.5)); } } const best = [...votes].sort((x, y) => y[1] - x[1])[0]; if (best && best[1] >= Math.min(5, n / 4)) { shift = best[0] / 2; known = true; } }
  const near = (i: number, j: number) => (known ? Math.exp(-Math.abs(B[j].start - A[i].start - shift) / 2) : 0), LEAST = 0.5;
  const pair = (x: string, y: string, i: number, j: number) => { const s = like(x, y); return s < LEAST ? (known && near(i, j) > 0.75 && s > 0.3 ? s * 0.8 : -1) : s + near(i, j) * 0.5; };
  // The best way through both lists: 1:1, 1:2, 2:1, or leave a line out.
  const W = m + 1, S = new Float64Array((n + 1) * W), M = new Uint8Array((n + 1) * W);
  for (let i = 1; i <= n; i++) M[i * W] = 1; for (let j = 1; j <= m; j++) M[j] = 2;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const at = i * W + j; let best = S[at - W], move = 1; const go = (v: number, k: number) => { if (v > best) { best = v; move = k; } }; go(S[at - 1], 2);
    if (!known || Math.abs(B[j - 1].start - A[i - 1].start - shift) < 12) {
      const one = pair(a[i - 1], b[j - 1], i - 1, j - 1); if (one > 0) go(S[at - W - 1] + one, 3);
      if (j > 1) { const v = pair(a[i - 1], b[j - 2] + b[j - 1], i - 1, j - 2); if (v > 0.55 && v > one && v > pair(a[i - 1], b[j - 2], i - 1, j - 2)) go(S[at - W - 2] + v, 4); } if (i > 1) { const v = pair(a[i - 2] + a[i - 1], b[j - 1], i - 2, j - 1); if (v > 0.55 && v > one && v > pair(a[i - 2], b[j - 1], i - 2, j - 1)) go(S[at - 2 * W - 1] + v * 1.4, 5); }
    }
    S[at] = best; M[at] = move;
  }
  let i = n, j = m, sum = 0, pairs = 0, met = 0, all = 0; const got = (x: number, y: string, s: number) => { out[x] = y; sum += s; pairs++; };
  while (i > 0 || j > 0) { const k = M[i * W + j]; if (k === 1) i--; else if (k === 2) j--; else if (k === 3) { i--; j--; got(i, B[j].text, like(a[i], b[j])); } else if (k === 4) { i--; j -= 2; got(i, `${B[j].text} ${B[j + 1].text}`, like(a[i], b[j] + b[j + 1])); } else { i -= 2; j--; const s = like(a[i] + a[i + 1], b[j]); got(i, B[j].text, s); got(i + 1, B[j].text, s); } }
  // A line that is sung again but was typed only once.
  const said = new Map<string, string>(); A.forEach((l, x) => { if (out[x]) said.set(a[x], out[x]!); }); A.forEach((l, x) => { out[x] ??= (a[x].length > 3 ? said.get(a[x]) : undefined) ?? null; const w = a[x].length + 1; all += w; if (out[x]) met += w; });
  return { text: out, share: all ? met / all : 0, sure: pairs ? sum / pairs : 0 };
}

/** The main script of a hit without counting stray English. */
export function scriptIn(h: Pick<LrcHit, 'plainLyrics' | 'syncedLyrics'>): Script | null { const t = (h.plainLyrics || h.syncedLyrics || '').replace(/\[[\d:.]+\]/g, ''); for (const [s, re] of SCRIPTS) if ((t.match(re)?.length ?? 0) > Math.max(12, t.length * 0.12)) return s; return null; }
const SCRIPTS: [Script, RegExp][] = [['tamil', /\p{Script=Tamil}/gu], ['telugu', /\p{Script=Telugu}/gu], ['malayalam', /\p{Script=Malayalam}/gu], ['kannada', /\p{Script=Kannada}/gu], ['devanagari', /\p{Script=Devanagari}/gu], ['bengali', /\p{Script=Bengali}/gu], ['gurmukhi', /\p{Script=Gurmukhi}/gu], ['gujarati', /\p{Script=Gujarati}/gu], ['hangul', /\p{Script=Hangul}/gu], ['kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ['cyrillic', /\p{Script=Cyrillic}/gu], ['greek', /\p{Script=Greek}/gu], ['arabic', /\p{Script=Arabic}/gu], ['han', /\p{Script=Han}/gu]];

export interface Twin { script: Script; text: (string | null)[]; hit: LrcHit; share: number; sure: number }
/** The same words, not only the same tune: film songs exist in Tamil, Telugu, Hindi and Malayalam with one melody. Real pairs score above 0.8, such cousins about 0.5. */
export const fits = (a: Aligned) => a.share >= 0.5 && a.sure >= 0.72;

/**
 * For scripts that can't be spelled out (Urdu, Japanese with kanji): lines that begin at the same moments. Says nothing
 * about the words, so only ask when the language is known to match.
 */
export function alignByTime(song: Pick<Song, 'lines' | 'sync'>, other: Pick<Song, 'lines' | 'sync'>): Aligned {
  const A = song.lines, B = other.lines, none = { text: A.map(() => null), share: 0, sure: 0 }; if (![song, other].every(s => s.sync === 'word' || s.sync === 'line') || !A.length || !B.length) return none;
  let best = none as Aligned, most = 0; const votes = new Map<number, number>(); for (const x of A) for (const y of B) { const d = Math.round((y.start - x.start) * 5); if (Math.abs(d) < 25) votes.set(d, (votes.get(d) ?? 0) + 1); }
  for (const [d] of [...votes].sort((x, y) => y[1] - x[1]).slice(0, 5)) {
    const text = A.map(() => null as string | null); let j = 0, n = 0; A.forEach((x, i) => { while (j < B.length && B[j].start - x.start - d / 5 < -0.35) j++; if (j < B.length && Math.abs(B[j].start - x.start - d / 5) <= 0.35) { text[i] = B[j++].text; n++; } }); if (n > most) { most = n; best = { text, share: n / A.length, sure: n / Math.max(A.length, B.length) }; }
  }
  return best;
}
/** Looks for the song in its own script. `prefer`: scripts the translator can read. null if there is none; throws if the lyrics service can't be reached. */
export async function findTwin(song: Song, t: TrackInfo, prefer: (s: Script) => boolean, byTime: (s: Script) => boolean = () => false, signal?: AbortSignal): Promise<Twin | null> {
  const own = (await findLyrics(t, 'native', signal)).map(x => ({ ...x, script: scriptIn(x.hit) })).filter(x => x.script && (canRomanize(x.script) || byTime(x.script))).slice(0, 24); let best: Twin | null = null, worth = 0, tried = 0; const texts = new Set<string>();
  for (const { hit, script } of own) {
    const id = (hit.plainLyrics ?? hit.syncedLyrics ?? '').replace(/\[[\d:.]+\]/g, '').replace(/\s+/g, ''); if (texts.has(id)) continue; texts.add(id); const s = songFromHit(hit, t); if (!s) continue; if (++tried > 8) break;
    // Comparing takes a moment: let a frame through each time.
    await new Promise(r => setTimeout(r)); signal?.throwIfAborted(); let a = align(song, s); if (!fits(a) && byTime(script!)) a = alignByTime(song, s); const v = value(a); if (fits(a) && v > worth) worth = v; else continue; best = { script: script!, hit, ...a, text: a.text.map((x, i) => (x && x !== song.lines[i].text ? x : null)) }; if (v > 0.9) break;
  }
  return best;
  /** Lines the translator can read count most: one entry has a verse in Gurmukhi that another has in Devanagari. */
  function value(a: Aligned) { return a.text.filter(x => x && prefer(scriptOf(x))).length / a.text.length + a.share * a.sure * 0.1 + 0.001; }
}
