/** Finds the chorus from what comes back, then names what lies between. */
import type { Section } from '../meaning';
import type { Line, Song } from '../types';

const plain = (l: Line) => l.text.normalize('NFKC').toLowerCase().replace(/[([{（【].*?[)\]}）】]/gu, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
const pairs = (s: string) => { const m = new Set<string>(); for (let i = 0; i < s.length - 1; i++) m.add(s.slice(i, i + 2)); if (s.length === 1) m.add(s); return m; };

/** Gives lines that say (nearly) the same thing the same number. */
export function classes(lines: Line[]): number[] {
  const ids = new Map<string, number>(), reps: { id: number; len: number; p: Set<string> }[] = [], out: number[] = [];
  for (const l of lines) {
    const k = plain(l) || l.text; let id = ids.get(k);
    if (id === undefined) {
      const p = pairs(k); let best = 0.72;
      if (k.length >= 5) for (const r of reps.length > 250 ? reps.slice(-250) : reps) { if (r.len > k.length * 1.6 || k.length > r.len * 1.6) continue; let n = 0; for (const g of p) if (r.p.has(g)) n++; const d = (2 * n) / (p.size + r.p.size); if (d > best) { best = d; id = r.id; } }
      if (id === undefined) { id = reps.length; reps.push({ id, len: k.length, p }); } ids.set(k, id);
    }
    out.push(id);
  }
  return out;
}

interface Block { at: number[]; len: number; score: number }
/** Places where a run of lines [from, from+len) comes back; one line inside may differ. */
function occurrences(c: number[], from: number, len: number): number[] {
  const out: number[] = [], miss = len >= 4 ? 1 : 0;
  for (let i = 0; i + len <= c.length; i++) { let bad = c[i] === c[from] ? 0 : 9; for (let k = 1; k < len && bad <= miss; k++) if (c[i + k] !== c[from + k]) bad++; if (bad <= miss && c[i + len - 1] === c[from + len - 1]) { out.push(i); i += len - 1; } }
  return out;
}
function chorusOf(c: number[], title: Set<number>, gaps: boolean[]): Block | null {
  let best: Block | null = null; const n = c.length, count = new Map<number, number>(); for (const x of c) count.set(x, (count.get(x) ?? 0) + 1);
  for (let i = 0; i < n; i++) {
    if (count.get(c[i])! < 2 || (i && c.indexOf(c[i]) < i && c.indexOf(c[i - 1]) < i - 1)) continue;
    for (let len = 1; len <= 14 && i + len <= n; len++) {
      if (len > 1 && gaps[i + len - 1]) break; // a chorus does not run across a long instrumental
      if (count.get(c[i + len - 1])! < 2) continue;
      const at = occurrences(c, i, len); if (at.length < 2) { if (len > 2) break; continue; }
      // Repeats that follow each other at once are one chorus sung twice.
      let apart = 1; for (let k = 1; k < at.length; k++) if (at[k] > at[k - 1] + len + 1) apart++;
      const kinds = new Set(c.slice(i, i + len)).size, body = Math.min(kinds, 8) * (len > 10 ? 0.85 : 1), named = c.slice(i, i + len).some(x => title.has(x));
      if (apart < 2) continue; const score = body * (apart - 1 + 0.2 * (at.length - apart)) ** 0.7 * (named ? 1.45 : 1) * (len === 1 ? 0.55 : 1);
      if (score > (best?.score ?? 0)) best = { at, len, score };
    }
  }
  return best;
}

export function sectionsOf(song: Song, energy: number[]): Section[] {
  const L = song.lines, n = L.length; if (!n) return [];
  const make = (kind: Section['kind'], from: number, to: number): Section => ({ kind, from, to, start: L[from].start, end: L[to].end, nth: 0, energy: energy.slice(from, to + 1).reduce((a, b) => a + b, 0) / (to - from + 1) });
  if (song.sync === 'title' || n === 1) return [make('verse', 0, n - 1)];
  // Pauses only mean something where the times are real.
  const timed = song.sync !== 'none', wait = L.map((l, i) => (i ? l.start - L[i - 1].end : 0)), typical = [...L.keys()].slice(1).map(i => L[i].start - L[i - 1].start).sort((a, b) => a - b)[(n - 1) >> 1] || 3;
  const gaps = wait.map(w => timed && w > Math.max(5.5, typical * 1.3)), c = classes(L);
  const t = plain({ text: song.title.replace(/\s*[-–—(|[].*$/u, '') } as Line), title = new Set<number>(); if (t.length > 2) L.forEach((l, i) => { if (plain(l).includes(t)) title.add(c[i]); });
  const b = chorusOf(c, title, gaps), on = new Int16Array(n).fill(-1);
  if (b && (b.len > 1 || b.at.length > 2)) {
    b.at.forEach((s, k) => { for (let i = s; i < s + b.len; i++) on[i] = k; });
    // A shortened chorus still counts, and so does its last line sung once more.
    const set = new Set(c.slice(b.at[0], b.at[0] + b.len)); let k = b.at.length;
    for (let i = 0; i < n; i++) if (on[i] < 0 && set.has(c[i])) { let j = i; while (j + 1 < n && on[j + 1] < 0 && set.has(c[j + 1])) j++; const long = j - i + 1, joined = (i && on[i - 1] >= 0) || (j + 1 < n && on[j + 1] >= 0); if (joined || long >= Math.max(2, b.len * 0.5)) { const id = i && on[i - 1] >= 0 ? on[i - 1] : j + 1 < n && on[j + 1] >= 0 ? on[j + 1] : k++; for (let q = i; q <= j; q++) on[q] = id; } i = j; }
  }
  const out: Section[] = []; let i = 0;
  while (i < n) {
    const ch = on[i] >= 0; let j = i; while (j + 1 < n && on[j + 1] >= 0 === ch && !gaps[j + 1]) j++;
    out.push(make(ch ? 'chorus' : 'verse', i, j)); i = j + 1;
  }
  // A lone line beside a chorus is its tail or its pick-up, not a verse.
  for (let s = 0; s < out.length; s++) {
    const x = out[s], a = out[s - 1], b = out[s + 1]; if (x.kind !== 'verse' || x.from !== x.to || out.length < 3) continue;
    if (a?.kind === 'chorus' && !gaps[x.from]) out.splice(s - 1, 2, make('chorus', a.from, x.to)); else if (b?.kind === 'chorus' && !gaps[b.from]) out.splice(s, 2, make('chorus', x.from, b.to)); else continue; s--;
  }
  for (let s = 1; s < out.length; s++) if (out[s].kind === 'chorus' && out[s - 1].kind === 'chorus' && !gaps[out[s].from]) out.splice(--s, 2, make('chorus', out[s].from, out[s + 1].to));
  // Long stretches without a landmark break at their widest breath, about every eight lines.
  for (let s = 0; s < out.length; s++) {
    const x = out[s], len = x.to - x.from + 1; if (x.kind !== 'verse' || len < 13) continue;
    let cut = x.from + 8, w = -1; for (let q = x.from + 5; q <= Math.min(x.from + 11, x.to - 4); q++) { const v = (timed ? wait[q] : 0) + (q === x.from + 8 ? 0.2 : 0) - Math.abs(q - x.from - 8) * 0.02; if (v > w) { w = v; cut = q; } }
    out.splice(s, 1, make('verse', x.from, cut - 1), make('verse', cut, x.to));
  }
  const first = out.findIndex(x => x.kind === 'chorus'), last = out.findLastIndex(x => x.kind === 'chorus'), total = L[n - 1].end - L[0].start || 1;
  if (first >= 0) {
    const small = (x: Section) => x.to - x.from + 1 <= 2;
    if (first > 0 && out.length > 2 && small(out[0]) && (first > 1 || wait[out[0].to + 1] > typical * 0.8)) out[0].kind = 'intro';
    // Last calls after the last chorus, however far apart, are one ending.
    if (out.length - last > 2 && out.slice(last + 1).every(small)) out.splice(last + 1, out.length, make('outro', out[last + 1].from, n - 1));
    for (let s = last + 1; s < out.length; s++) if (s === out.length - 1 && (small(out[s]) || (out[s].start - L[0].start) / total > 0.8)) out[s].kind = 'outro';
    // The bridge: new words, late, on the way to the last chorus.
    if (out.filter(x => x.kind === 'chorus').length >= 3 || out.slice(0, last).filter(x => x.kind === 'chorus').length >= 2) for (let s = last - 1; s > first; s--) {
      const x = out[s]; if (x.kind !== 'verse') continue; const before = out.slice(0, s).filter(y => y.kind === 'chorus').length;
      const fresh = c.slice(x.from, x.to + 1).filter(v => c.indexOf(v) >= x.from).length / (x.to - x.from + 1);
      if (before >= 2 && fresh > 0.6 && (x.start - L[0].start) / total > 0.45) x.kind = 'bridge'; break;
    }
  }
  const nth: Record<string, number> = {}; for (const x of out) { x.nth = nth[x.kind] ?? 0; nth[x.kind] = x.nth + 1; if (x.kind === 'chorus') x.energy = Math.min(1, x.energy * 1.08 + 0.06); }
  return out;
}
