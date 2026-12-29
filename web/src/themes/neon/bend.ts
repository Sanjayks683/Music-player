/** Bends glass: finds the centre line of every stroke of a word, in any script, and turns it into smooth runs of tube. */
import type { Script } from '../../core/types';
import { shape } from '../../core/layout';
import type { Icon } from '../../core/icons';
import { iconPath } from '../../core/icons';

/** Runs of tube in em, from the left end of the baseline, y down. Straight pieces, eight numbers each: x0 y0 x1 y1, letter, where along its run it starts and ends (0..1), thickness factor. */
export interface Bent { segs: Float32Array; n: number; /** total length, em */ len: number; /** ink box, em */ x0: number; x1: number; y0: number; y1: number; /** letters in reading order */ letters: number; /** x,y,dx,dy of places for a support, and of loose ends */ clips: number[]; ends: number[]; /** natural tube radius in em, thinner where strokes are crowded */ r: number }
export const SEG = 8;
/** Letters of these scripts hang together; a run is cut where one letter meets the next so that they can light one by one. */
const JOINED = new Set<Script>(['arabic', 'devanagari', 'bengali', 'gurmukhi']);
const SPACED = new Set<Script>(['latin', 'cyrillic', 'greek', 'hebrew', 'armenian', 'georgian', 'han', 'kana', 'hangul', 'other']);
/** Extra space between letters, em, so that the glow of one does not close the next. */
export const trackOf = (s: Script) => (SPACED.has(s) ? 0.035 : 0);

let sheet: OffscreenCanvasRenderingContext2D | null = null;
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, -1, -1, -1, 0, 1, 1, 1];
/** For each of the 256 neighbourhoods: may the middle go without breaking a stroke or shortening an end? */
const SIMPLE = (() => { const t = new Uint8Array(256); for (let m = 0; m < 256; m++) { const o = (k: number) => 1 - ((m >> (k & 7)) & 1); let c = 0, n = 0; for (let k = 0; k < 8; k++) n += (m >> k) & 1; for (let k = 0; k < 8; k += 2) c += o(k) - o(k) * o(k + 1) * o(k + 2); t[m] = c === 1 && n >= 2 ? 1 : 0; } return t; })();

/** Peel the strokes from all sides until only their centre lines are left. */
function* thin(m: Uint8Array, W: number, list: Int32Array, n: number): Generator<void, number> {
  const off = DX.map((x, k) => x + DY[k] * W), cand = new Int32Array(n), sides = [-W, W, -1, 1];
  const hood = (p: number) => { let b = 0; for (let k = 0; k < 8; k++) if (m[p + off[k]]) b |= 1 << k; return b; };
  for (let changed = 1, round = 0; changed && round < 200; round++) {
    changed = 0;
    for (const s of sides) { let c = 0; for (let i = 0; i < n; i++) { const p = list[i]; if (m[p] && !m[p + s]) cand[c++] = p; } for (let i = 0; i < c; i++) if (SIMPLE[hood(cand[i])]) { m[cand[i]] = 0; changed++; } }
    let k = 0; for (let i = 0; i < n; i++) if (m[list[i]]) list[k++] = list[i]; n = k; yield;
  }
  return n;
}

interface Run { p: number[]; loop: boolean; /** how many lines meet at each end */ a: number; b: number; /** places where two runs became one */ joins: number[] }
/** At a fork, the two runs that carry straight on are one tube; the third only touches it. */
function marry(runs: Run[], W: number, thick: number) {
  const forks = new Set<number>(); for (const r of runs) if (!r.loop) { if (r.a > 2) forks.add(r.p[0]); if (r.b > 2) forks.add(r.p[r.p.length - 1]); }
  for (const f of forks) {
    const at: { r: Run; head: boolean; x: number; y: number }[] = []; for (const r of runs) if (!r.loop && r.p.length > 2) for (const head of [true, false]) if (r.p[head ? 0 : r.p.length - 1] === f) { const n = r.p.length, q = Math.min(n - 1, Math.round(thick * 2.2)), z = Math.min(q >> 1, Math.round(thick * 0.6)), a = r.p[head ? z : n - 1 - z], b = r.p[head ? q : n - 1 - q], x = (b % W) - (a % W), y = Math.floor(b / W) - Math.floor(a / W), L = Math.hypot(x, y) || 1; if (n - 1 > thick * 0.7) at.push({ r, head, x: x / L, y: y / L }); }
    let best = -0.86, A = -1, B = -1; for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) if (at[i].r !== at[j].r) { const c = at[i].x * at[j].x + at[i].y * at[j].y; if (c < best) { best = c; A = i; B = j; } } if (A < 0) continue;
    const u = at[A], v = at[B], flip = (r: Run): Run => ({ p: [...r.p].reverse(), loop: false, a: r.b, b: r.a, joins: r.joins.map(j => r.p.length - 1 - j) }), l = u.head ? flip(u.r) : u.r, r = v.head ? v.r : flip(v.r), o = l.p.length - 1;
    runs.splice(runs.indexOf(u.r), 1); runs.splice(runs.indexOf(v.r), 1); runs.push({ p: [...l.p, ...r.p.slice(1)], loop: false, a: l.a, b: r.b, joins: [...l.joins, o, ...r.joins.map(j => j + o)] });
  }
}
/** Peeling pulls a straight stroke towards whatever branches off it; draw it straight again there. */
function mend(x: Float64Array, y: Float64Array, joins: number[], d: number) {
  const n = x.length; for (const j of joins) { const a = Math.max(0, j - d), b = Math.min(n - 1, j + d), s = b - a; if (s < 3) continue; const a0 = Math.max(0, a - 4), b1 = Math.min(n - 1, b + 4), ta = [(x[a] - x[a0]) / Math.max(1, a - a0), (y[a] - y[a0]) / Math.max(1, a - a0)], tb = [(x[b1] - x[b]) / Math.max(1, b1 - b), (y[b1] - y[b]) / Math.max(1, b1 - b)]; if (a === a0) ta[0] = (x[b] - x[a]) / s, ta[1] = (y[b] - y[a]) / s; if (b === b1) tb[0] = (x[b] - x[a]) / s, tb[1] = (y[b] - y[a]) / s;
    const X0 = x[a], X1 = x[b], Y0 = y[a], Y1 = y[b]; for (let i = a + 1; i < b; i++) { const t = (i - a) / s, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2; x[i] = X0 * h0 + ta[0] * s * h1 + X1 * h2 + tb[0] * s * h3; y[i] = Y0 * h0 + ta[1] * s * h1 + Y1 * h2 + tb[1] * s * h3; } }
}
/** Follow the one-pixel lines from fork to fork. */
function follow(m: Uint8Array, W: number, list: Int32Array, n: number) {
  const off = DX.map((x, k) => x + DY[k] * W), used = new Map<number, number>(), runs: Run[] = [];
  // A diagonal step counts only where no straight pair of steps does the same.
  const links = (p: number) => { let b = 0; for (let k = 0; k < 8; k += 2) if (m[p + off[k]]) b |= 1 << k; for (let k = 1; k < 8; k += 2) if (m[p + off[k]] && !((b >> (k - 1)) & 1) && !((b >> ((k + 1) & 7)) & 1)) b |= 1 << k; return b; };
  const count = (b: number) => { let c = 0; while (b) { b &= b - 1; c++; } return c; }, take = (p: number, k: number) => { used.set(p, (used.get(p) ?? 0) | (1 << k)); const q = p + off[k]; used.set(q, (used.get(q) ?? 0) | (1 << ((k + 4) & 7))); return q; };
  const walk = (p0: number, k: number) => { const path = [p0]; let p = take(p0, k), L = links(p); path.push(p); while (p !== p0 && count(L) === 2) { const left = L & ~(used.get(p) ?? 0); if (!left) break; p = take(p, 31 - Math.clz32(left & -left)); L = links(p); path.push(p); } return path; };
  const nodes: number[] = []; for (let i = 0; i < n; i++) if (count(links(list[i])) !== 2) nodes.push(list[i]);
  for (const p of nodes) { const L = links(p); if (!L) { runs.push({ p: [p], loop: false, a: 0, b: 0, joins: [] }); continue; } for (let k = 0; k < 8; k++) if ((L >> k) & 1 && !(((used.get(p) ?? 0) >> k) & 1)) { const q = walk(p, k); runs.push({ p: q, loop: q.length > 3 && q[0] === q[q.length - 1], a: count(L), b: count(links(q[q.length - 1])), joins: [] }); } }
  for (let i = 0; i < n; i++) { const p = list[i]; if (used.has(p)) continue; const L = links(p); if (count(L) !== 2) continue; for (let k = 0; k < 8; k++) if ((L >> k) & 1) { runs.push({ p: walk(p, k), loop: true, a: 2, b: 2, joins: [] }); break; } }
  return runs;
}

const KERNEL = [0.2, 0.18, 0.13, 0.076, 0.036, 0.013];
/** Even out the pixel steps and round the corners, as heat does. Ends stay put. */
function soften(x: Float64Array, y: Float64Array, loop: boolean, rounds: number) {
  const n = x.length; if (n < 3) return; const m = loop ? n - 1 : n, a = new Float64Array(n), b = new Float64Array(n);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n; i++) { let sx = 0, sy = 0, s = 0; for (let k = -5; k <= 5; k++) { let j = i + k, X: number, Y: number; if (loop) { j = ((j % m) + m) % m; X = x[j]; Y = y[j]; } else if (j < 0) { const q = Math.min(n - 1, -j); X = 2 * x[0] - x[q]; Y = 2 * y[0] - y[q]; } else if (j >= n) { const q = Math.max(0, 2 * n - 2 - j); X = 2 * x[n - 1] - x[q]; Y = 2 * y[n - 1] - y[q]; } else { X = x[j]; Y = y[j]; } const w = KERNEL[Math.abs(k)]; sx += X * w; sy += Y * w; s += w; } a[i] = sx / s; b[i] = sy / s; }
    x.set(a); y.set(b);
  }
}
/** Keep only the points that matter: straight strokes become one piece, bends a few. */
export function sparse(x: ArrayLike<number>, y: ArrayLike<number>, tol: number): number[] {
  const n = x.length, keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]]; const loop = n > 4 && Math.hypot(x[0] - x[n - 1], y[0] - y[n - 1]) < 1e-6; if (loop) { const h = n >> 1; keep[h] = 1; st.length = 0; st.push([0, h], [h, n - 1]); }
  while (st.length) { const [a, b] = st.pop()!, dx = x[b] - x[a], dy = y[b] - y[a], L = Math.hypot(dx, dy) || 1; let far = 0, at = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs((x[i] - x[a]) * dy - (y[i] - y[a]) * dx) / L; if (d > far) { far = d; at = i; } } if (far > tol) { keep[at] = 1; st.push([a, at], [at, b]); } }
  const out: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(i); return out;
}

interface Glyphs { W0: number; asc: number; desc: number; x0: number; x1: number; cells: { l: number; r: number }[]; joined: boolean; /** solid pictures become their own edge */ outline?: boolean; paint: (c: OffscreenCanvasRenderingContext2D, res: number) => void }
/** Yields now and then so the work can be spread over frames. */
function* bend(g: Glyphs, res: number, tol: number): Generator<void, Bent> {
  const pad = 4, w = g.x1 - g.x0, h = g.asc + g.desc, W = Math.max(12, Math.ceil(w * res) + pad * 2), H = Math.max(12, Math.ceil(h * res) + pad * 2), ox = pad - g.x0 * res, oy = pad + g.asc * res;
  const c = (sheet ??= new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true })!); c.canvas.width = W; c.canvas.height = H; c.setTransform(1, 0, 0, 1, ox, oy); c.fillStyle = c.strokeStyle = '#fff'; g.paint(c, res); const px = c.getImageData(0, 0, W, H).data; yield;
  const m = new Uint8Array(W * H), full = new Uint8Array(W * H); let n = 0; for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) if (px[i * 4 + 3] > 105) { m[i] = full[i] = 1; n++; }
  if (g.outline) { const e = Math.max(2, Math.round(res * 0.045)); n = 0; for (let i = 0; i < m.length; i++) if (full[i]) { let deep = true; for (let k = 0; k < 8 && deep; k++) { const q = i + DX[k] * e + DY[k] * e * W; deep = q >= 0 && q < full.length && full[q] === 1; } if (deep) m[i] = 0; else n++; } full.set(m); }
  const list = new Int32Array(n); { let k = 0; for (let i = 0; i < m.length; i++) if (m[i]) list[k++] = i; } const area = n; yield; n = yield* thin(m, W, list, n);
  const thick = area / Math.max(1, n); let runs = follow(m, W, list, n);
  // Little whiskers where a stroke was thick or had a serif: not part of the letter.
  let cutAny = false; for (const r of runs) if (!r.loop && r.p.length > 1 && r.p.length - 1 < thick * 0.8 && ((r.a === 1 && r.b > 2) || (r.b === 1 && r.a > 2))) { for (const p of r.a === 1 ? r.p.slice(0, -1) : r.p.slice(1)) m[p] = 0; cutAny = true; }
  if (cutAny) { let k = 0; for (let i = 0; i < n; i++) if (m[list[i]]) list[k++] = list[i]; n = k; runs = follow(m, W, list, n); } marry(runs, W, thick); yield;
  const segs: number[] = [], clips: number[] = [], ends: number[] = []; let len = 0; const nc = g.cells.length, big = w * h;
  const cellAt = (x: number) => { let best = 0, d = Infinity; for (let i = 0; i < nc; i++) { const q = g.cells[i], e = x < q.l ? q.l - x : x > q.r ? x - q.r : 0; if (e < d) { d = e; best = i; } } return best; };
  const inside = (x: number, y: number) => full[Math.round(y) * W + Math.round(x)] === 1, lens = runs.map(r => r.p.length), total = lens.reduce((a, b) => a + b, 0) / res;
  const rad = Math.min(0.0395, Math.max(0.018, 0.215 / Math.max(1, total / Math.max(0.05, big))));
  for (const r of runs) {
    const k = r.p.length, x = new Float64Array(k), y = new Float64Array(k); for (let i = 0; i < k; i++) { x[i] = r.p[i] % W; y[i] = Math.floor(r.p[i] / W); }
    if (k - 1 < thick * 0.9 && !r.loop && r.a < 2 && r.b < 2) { // a dot
      const cx = (x[0] + x[k - 1]) / 2, cy = (y[0] + y[k - 1]) / 2; let s = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let d = 0; while (d < 60 && inside(cx + dx * d, cy + dy * d)) d++; s += d; } const e = Math.max(rad * 1.12, Math.min(rad * 1.9, (s / 4 / res) * 0.95)), X = (cx - ox + 0.5) / res, Y = (cy - oy + 0.5) / res; segs.push(X - 0.001, Y, X + 0.001, Y, cellAt(X), 0, 1, e / rad); len += rad * 2; continue;
    }
    if (r.loop && k * 1 < thick * 2.2) { const X = (x.reduce((a, b) => a + b, 0) / k - ox + 0.5) / res, Y = (y.reduce((a, b) => a + b, 0) / k - oy + 0.5) / res; segs.push(X - 0.001, Y, X + 0.001, Y, cellAt(X), 0, 1, 1.4); continue; }
    soften(x, y, r.loop, 1); mend(x, y, r.joins, Math.round(thick * 1.25)); soften(x, y, r.loop, 2);
    // Peeling shortens loose ends by half a stroke: let them grow back to where the letter ends.
    const grow = (i: number, j: number) => { const dx = x[i] - x[j], dy = y[i] - y[j], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L; let d = 0; while (d < thick * 1.3 && inside(x[i] + ux * (d + 1), y[i] + uy * (d + 1))) d += 0.5; d = Math.max(0, d - rad * res * 0.8); x[i] += ux * d; y[i] += uy * d; };
    const back = Math.min(k - 1, Math.max(2, Math.round(thick * 0.9))); if (!r.loop) { if (r.a === 1) grow(0, back); if (r.b === 1) grow(k - 1, k - 1 - back); }
    for (let i = 0; i < k; i++) { x[i] = (x[i] - ox + 0.5) / res; y[i] = (y[i] - oy + 0.5) / res; }
    const at = sparse(x, y, tol), arc = [0]; for (let i = 1; i < at.length; i++) arc.push(arc[i - 1] + Math.hypot(x[at[i]] - x[at[i - 1]], y[at[i]] - y[at[i - 1]])); const L = arc[arc.length - 1] || 1e-3; len += L;
    let mx = 0; for (let i = 1; i < at.length; i++) mx += ((x[at[i]] + x[at[i - 1]]) / 2) * (arc[i] - arc[i - 1]); const home = cellAt(mx / L);
    for (let i = 1; i < at.length; i++) {
      const ax = x[at[i - 1]], ay = y[at[i - 1]], bx = x[at[i]], by = y[at[i]], s0 = arc[i - 1] / L, s1 = arc[i] / L;
      if (!g.joined || nc < 2) { segs.push(ax, ay, bx, by, home, s0, s1, 1); continue; }
      const cutAt = [0, 1]; if (Math.abs(bx - ax) > 1e-4) for (const q of g.cells) { const p = (q.l - ax) / (bx - ax); if (p > 0.02 && p < 0.98) cutAt.push(p); } cutAt.sort((p, q) => p - q);
      for (let q = 1; q < cutAt.length; q++) { const p0 = cutAt[q - 1], p1 = cutAt[q]; segs.push(ax + (bx - ax) * p0, ay + (by - ay) * p0, ax + (bx - ax) * p1, ay + (by - ay) * p1, cellAt(ax + (bx - ax) * (p0 + p1) * 0.5), s0 + (s1 - s0) * p0, s0 + (s1 - s0) * p1, 1); }
    }
    const spot = (s: number) => { let i = 1; while (i < arc.length - 1 && arc[i] < s) i++; const p = (s - arc[i - 1]) / (arc[i] - arc[i - 1] || 1), ax = x[at[i - 1]], ay = y[at[i - 1]], bx = x[at[i]], by = y[at[i]], q = Math.hypot(bx - ax, by - ay) || 1; return [ax + (bx - ax) * p, ay + (by - ay) * p, (bx - ax) / q, (by - ay) / q]; };
    if (L > 0.6) for (let i = 0, c = Math.max(1, Math.round(L / 1.25)); i < c; i++) clips.push(...spot((L * (i + (r.loop ? 0.27 : 0.5))) / c), home);
    if (!r.loop) { if (r.a === 1) ends.push(...spot(0), home); if (r.b === 1) { const e = spot(L); ends.push(e[0], e[1], -e[2], -e[3], home); } }
  }
  return { segs: new Float32Array(segs), n: segs.length / SEG, len, x0: g.x0, x1: g.x1, y0: -g.asc, y1: g.desc, letters: Math.max(1, nc), clips, ends, r: rad };
}

const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;
export interface Face { w: number; asc: number; desc: number; x0: number; x1: number }
/** `font` is a CSS font at 100 px; `tol` = how far, in em, the straight pieces may stray from the true curve. */
export function bendWord(text: string, font: string, tol: number): Generator<void, Bent> {
  const s = shape(text, font, 100), tr = trackOf(s.script), n = s.cl.length, cells = s.cl.map((q, i) => { const o = tr * (s.rtl ? n - 1 - i : i); return { l: q.x / 100 + o, r: (q.x + q.w) / 100 + o }; }), w = s.w / 100 + tr * Math.max(0, n - 1), emoji = EMOJI.test(text);
  const res = Math.min(s.script === 'han' || s.script === 'kana' || s.script === 'hangul' ? 120 : 100, 1900 / Math.max(1, w));
  return bend({ W0: w, asc: Math.max(0.1, s.asc / 100) + 0.05, desc: Math.max(0, s.desc / 100) + 0.05, x0: -0.14, x1: w + 0.14, cells, joined: JOINED.has(s.script), paint: (c, k) => {
    c.font = font; c.direction = s.rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.scale(k / 100, k / 100);
    // Spread letters one by one where they stand alone; keep joined scripts whole.
    if (tr) s.cl.forEach((q, i) => c.fillText(q.text, cells[i].l * 100, 0)); else c.fillText(text, 0, 0);
  }, outline: emoji }, res, tol);
}
/** An icon drawn in outline, in a box one em wide standing on the baseline. */
export function bendIcon(i: Icon, tol: number): Generator<void, Bent> {
  return bend({ W0: 1, asc: 1.04, desc: 0.04, x0: -0.04, x1: 1.04, cells: [{ l: 0, r: 1 }], joined: false, paint: (c, k) => { c.scale(k / 256, k / 256); c.translate(0, -256); c.lineWidth = 9; c.lineJoin = 'round'; c.stroke(iconPath(i)); } }, 150, tol);
}
