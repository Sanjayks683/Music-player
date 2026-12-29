/** Cuts a song into the pieces that are shown one at a time: a line, or a phrase of a long line, or a quiet mark in a gap. */
import type { Env, Song, Word } from '../../core/types';
import { rng } from '../../core/anim';
import { fontCss } from '../../core/fonts';
import { shape } from '../../core/layout';
import { read } from '../../core/meaning';

export interface Unit { i: number; line: number; /** empty for a mark */ words: Word[]; rtl: boolean; start: number; end: number; /** starts coming into view */ arrive: number; /** starts going, which is when the next one arrives */ leave: number; seed: number }
const STOP = /[,.;:!?…，。、！？；：،؟।]["'”’)）」』]*$/u;

/** Split words into `k` runs as equal as possible; ends of clauses and small pauses are the preferred places. */
function cut(words: Word[], w: number[], k: number): number[] {
  const n = words.length, sum = [0]; for (const x of w) sum.push(sum[sum.length - 1] + x); const goal = sum[n] / k, bonus = (i: number) => (i >= n ? 0 : (STOP.test(words[i - 1].text) ? 0.09 : 0) + Math.min(0.05, Math.max(0, words[i].start - words[i - 1].end) * 0.2)) * goal * goal * 2;
  const best = Array.from({ length: k + 1 }, () => new Float64Array(n + 1).fill(Infinity)), from = Array.from({ length: k + 1 }, () => new Int32Array(n + 1)); best[0][0] = 0;
  for (let q = 1; q <= k; q++) for (let j = q; j <= n; j++) for (let i = q - 1; i < j; i++) { const d = sum[j] - sum[i] - goal, c = best[q - 1][i] + d * d - bonus(j); if (c < best[q][j]) { best[q][j] = c; from[q][j] = i; } }
  const at = [n]; for (let q = k, j = n; q > 0; q--) at.unshift((j = from[q][j])); return at;
}

/** `most` = how much text one piece may hold, in em. `lead` = how early a piece comes into view. */
export function unitsOf(song: Song, env: Env, most: number, lead: number): Unit[] {
  const out: Unit[] = [], r = read(song), font = fontCss(env, 100, 500), title = song.sync === 'title';
  const add = (line: number, words: Word[], rtl: boolean, start: number, end: number) => out.push({ i: out.length, line, words, rtl, start, end, arrive: start, leave: Infinity, seed: Math.floor(rng(r.seed + out.length * 7919 + line)() * 2 ** 31) });
  if (song.lines.length && song.lines[0].start > 3 && !title) add(-1, [], false, -Infinity, song.lines[0].start - 0.9);
  song.lines.forEach((l, li) => {
    const w = l.words.map(x => shape(x.text, font, 100).w / 100 + (x.space ? 0.26 : 0)), W = w.reduce((a, b) => a + b, 0), k = Math.max(1, Math.min(l.words.length, Math.ceil(W / most - 0.12), Math.max(1, Math.floor((l.end - l.start) / 0.75)))), at = cut(l.words, w, k);
    for (let q = 0; q < k; q++) { const ws = l.words.slice(at[q], at[q + 1]); if (ws.length) add(li, ws, l.rtl, ws[0].start, Math.max(...ws.map(x => x.end))); }
    const next = song.lines[li + 1]; if (title) return; const free = (next ? next.start - 0.9 : Infinity) - (l.end + 1.3); if (free > 1.7) add(li, [], l.rtl, l.end + 1.3, next ? next.start - 0.9 : Infinity);
  });
  out.forEach((u, i) => { const p = out[i - 1]; if (!p) { u.arrive = -Infinity; return; } const sung = p.words.length ? p.words[p.words.length - 1].start : -Infinity;
    u.arrive = !u.words.length ? u.start : !p.words.length ? u.start - 0.9 : u.start - Math.max(0.05, Math.min(lead, (u.start - sung) * 0.42)); if (p.words.length && !title) u.arrive = Math.min(u.arrive, Math.max(p.end + 1.3, sung + 0.3)); p.leave = u.arrive; });
  return out;
}
/** Index of the latest piece that has begun to arrive. */
export function unitAt(us: Unit[], t: number) { let lo = 0, hi = us.length; while (lo < hi) { const m = (lo + hi) >> 1; if (us[m].arrive <= t) lo = m + 1; else hi = m; } return lo - 1; }
/** Break words into `k` rows of similar width. */
export const rowsOf = (words: Word[], w: number[], k: number) => { const at = cut(words, w, Math.min(k, words.length)); return at.slice(1).map((e, i) => words.slice(at[i], e)); };
