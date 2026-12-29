/** Designs the sign for one line: how the words are set, which tubes go around them, and every piece of glass, wire and metal in it. */
import type { Env, Script } from '../../core/types';
import type { Word } from '../../core/types';
import { rng } from '../../core/anim';
import { fontCss } from '../../core/fonts';
import { iconFor, type Icon } from '../../core/icons';
import { layoutWords, shape } from '../../core/layout';
import type { Reading } from '../../core/meaning';
import { SEG, sparse, trackOf, type Bent } from './bend';
import { rowsOf, type Unit } from './phrase';

const WEIGHT = 300, REF = 100;
/** Ideographs fill their square and some scripts run wide, so they look bigger than Latin at the same size. */
const OPTICAL: Partial<Record<Script, number>> = { han: 0.86, kana: 0.84, hangul: 0.88, tamil: 0.86, malayalam: 0.86 };
const OUTLINE_ICON = new Set(['question', 'x']);

export interface Cell { w: Word | null; text: string; font: string; icon: Icon | null; em: number; /** left end of the baseline, px from the middle of the sign */ x: number; y: number; /** which of the two colours */ hue: 0 | 1; tint: string | null; /** first light number */ id: number; n: number; key: string }
export type DecoKind = 'frame' | 'under' | 'arrow' | 'bar' | 'spark' | 'ring' | 'chev';
export interface Deco { kind: DecoKind; x: number[]; y: number[]; hue: 0 | 1; id: number; /** 0..1 place in a chase */ at: number }
export interface Plan { cells: Cell[]; decos: Deco[]; w: number; h: number; /** middle of the ink */ rot: number; ids: number; em: number }
/** Lights one sign can hold: one per letter, icon and ornament. */
export const LIGHTS = 128;

const roundRect = (w: number, h: number, r: number, from: number) => { // clockwise from a point on the top edge, leaving a small gap where the ends of the tube meet
  const x: number[] = [], y: number[] = [], W = w / 2, H = h / 2, arc = (cx: number, cy: number, a: number) => { for (let i = 0; i <= 10; i++) { const q = a + (i / 10) * (Math.PI / 2); x.push(cx + Math.cos(q) * r); y.push(cy + Math.sin(q) * r); } }, gap = r * 0.34;
  x.push(from + gap); y.push(-H); arc(W - r, -H + r, -Math.PI / 2); arc(W - r, H - r, 0); arc(-W + r, H - r, Math.PI / 2); arc(-W + r, -H + r, Math.PI); x.push(from - gap); y.push(-H); return { x, y };
};
const curve = (f: (p: number) => [number, number], n = 40) => { const x: number[] = [], y: number[] = []; for (let i = 0; i <= n; i++) { const [a, b] = f(i / n); x.push(a); y.push(b); } return { x, y }; };
const bez = (p: number[][]) => curve(t => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [p[0][0] * a + p[1][0] * b + p[2][0] * c + p[3][0] * d, p[0][1] * a + p[1][1] * b + p[2][1] * c + p[3][1] * d]; });

export const unitSize = (env: Env) => Math.min(env.w, env.h * 1.5);
/** The room a sign may take, px. */
export function room(env: Env) { const tall = env.h > env.w, n = env.notch, side = n && tall && n.x < env.w / 2 ? n.x + n.w : 0, k = Math.min(1.1, Math.max(0.6, env.scale)); return { w: (env.w * (tall ? 0.86 : 0.84) - side * 2) * k, h: env.h * (tall ? 0.56 : 0.64) * k, y: env.h * (tall ? 0.44 : 0.43) }; }

export function planSign(env: Env, u: Unit, r: Reading, last: string): { plan: Plan; look: string } {
  const R = rng(u.seed), box = room(env), U = unitSize(env), words = u.words, n = words.length, tall = env.h > env.w, font = fontCss(env, REF, WEIGHT);
  const cue = (w: Word) => r.cues[w.gi], fw = new Map<Word, { s: ReturnType<typeof shape>; tr: number; o: number; ic: Icon | null }>(); let icons = 0;
  const lead = [...words].sort((a, b) => score(b) - score(a))[0];
  function score(w: Word) { const c = cue(w), len = [...w.text].length; return (c ? 1 + c.strength : 0) + Math.min(1, len / 7) + (len < 3 ? -1.2 : 0) + w.i * 0.01; }
  for (const w of words) { const s = shape(w.text, font, REF), c = cue(w); let ic = c && !c.negated ? iconFor(w) ?? (c.from === w.gi ? c.icon : null) : iconFor(w); if (ic && OUTLINE_ICON.has(ic.id)) ic = null; if (ic && (icons >= 2 || (icons >= 1 && w !== lead) || n > 7 || R() < 0.25)) ic = null; if (ic) icons++; fw.set(w, { s, tr: trackOf(w.script), o: OPTICAL[w.script] ?? 1, ic }); }
  const wide = (w: Word) => { const f = fw.get(w)!; return (f.s.w / REF + f.tr * (f.s.cl.length - 1)) * f.o + (f.ic ? 1.1 : 0); }, gapW = 0.32, ws = words.map(w => wide(w) + (w.space ? gapW : 0)), all = ws.reduce((a, b) => a + b, 0);

  type Row = { words: Word[]; k: number; hue: 0 | 1; bars?: boolean };
  const inkOf = (ro: Row) => { let a = 0.3, d = 0; for (const w of ro.words) { const f = fw.get(w)!; a = Math.max(a, (f.s.asc / REF) * f.o, f.ic ? 0.86 * f.o : 0); d = Math.max(d, (f.s.desc / REF) * f.o); } return [a * ro.k, d * ro.k]; };
  const rowW = (ro: Row) => ro.words.reduce((a, w, i) => a + wide(w) + (i < ro.words.length - 1 && w.space ? gapW : 0), 0) * ro.k;
  const lineGap = (a: Row, b: Row) => 0.3 * Math.max(0.55, (a.k + b.k) / 2);
  const size = (rows: Row[], pad: number, cap = 0.2) => { const W = Math.max(...rows.map(rowW)), H = rows.reduce((h, ro, i) => { const [a, d] = inkOf(ro); return h + a + d + (i ? lineGap(rows[i - 1], ro) : 0); }, 0), big = Math.max(...rows.map(x => x.k)); const k = Math.min(box.w / (W + pad * 2.2), box.h / (H + pad * 2), ((W < 2.6 ? 0.34 : W < 4 ? Math.max(cap, 0.26) : cap) * U * env.scale) / big, (box.w / (W + pad * 2.2)) ); return { k, W, H }; };
  const small = (rows: Row[], k: number) => Math.min(...rows.map(x => x.k)) * k;

  const plain = (pad: number): Row[] => { let best: Row[] = [], top = -1; for (let q = 1; q <= Math.min(5, n); q++) { const rows = rowsOf(words, ws, q).map((x, i): Row => ({ words: x, k: 1, hue: 0 })), k = size(rows, pad).k * (1 - q * 0.012); if (k > top) { top = k; best = rows; } } return best; };
  const stack = (pad: number): Row[] => { const q = Math.min(tall ? 5 : 4, Math.max(2, Math.round(n / (tall ? 1.6 : 2.1)))), rows = rowsOf(words, ws, q).map((x, i): Row => ({ words: x, k: 1, hue: (i % 2) as 0 | 1 })), W = rows.map(rowW), goal = Math.exp(W.reduce((a, x) => a + Math.log(x), 0) / W.length) * 1.12; rows.forEach((x, i) => (x.k = Math.min(1.5, Math.max(0.62, goal / W[i])))); return rows; };
  const hero = (): Row[] => { const i = words.indexOf(lead), rows: Row[] = [], pre = words.slice(0, i), post = words.slice(i + 1), hw = wide(lead); const part = (p: Word[]) => { if (!p.length) return; const pw = p.map(w => wide(w) + gapW), sum = pw.reduce((a, b) => a + b, 0), k = Math.min(0.52, Math.max(0.36, (hw * 1.05) / sum)), q = sum * k > Math.max(hw * 1.7, 5) ? 2 : 1; for (const x of rowsOf(p, pw, q)) rows.push({ words: x, k, hue: 1, bars: q === 1 && sum * k < hw * 0.62 }); }; part(pre); rows.push({ words: [lead], k: 1, hue: 0 }); part(post); return rows; };

  // Pick a design this line can carry, not the one just used.
  const floor = U * 0.043 * Math.min(1, env.scale), want: string[] = []; const solid = /\p{L}/u.test(lead?.text ?? '');
  if (n >= 3 && n <= 9 && solid && [...lead.text].length >= 3) want.push('hero', 'hero'); if (n >= 3) want.push('stack'); want.push('plain', 'plain'); if (n <= 5) want.push('frame'); if (n === 1 && all < 3) want.push('frame', 'frame'); if (n >= 2 && n <= 8) want.push('under', 'arrow');
  let look = 'plain', rows: Row[] = plain(0), fit = size(rows, 0); const flat = fit.k;
  for (let q = 0, i = Math.floor(R() * want.length); q < want.length; q++) { const l = want[(i + q) % want.length]; if (l === last && want.some(x => x !== last)) continue; const pad = l === 'frame' ? 0.62 : l === 'arrow' ? 0.62 : 0, rr = l === 'hero' ? hero() : l === 'stack' ? stack(0) : plain(pad), s = size(rr, pad, l === 'hero' ? 0.24 : 0.2); if (small(rr, s.k) < floor || (l !== 'hero' && small(rr, s.k) < flat * 0.55)) continue; look = l; rows = rr; fit = s; break; }
  if (look === 'plain' && rows.length > 1 && R() < 0.6) rows.forEach((x, i) => (x.hue = (i % 2) as 0 | 1));
  const k = fit.k, cells: Cell[] = [], decos: Deco[] = []; let y = -fit.H / 2, id = 0; const spans: { x0: number; x1: number; top: number; base: number; bot: number; row: Row }[] = [];
  rows.forEach((ro, ri) => {
    const [a, d] = inkOf(ro); y += ri ? lineGap(rows[ri - 1], ro) : 0; const base = y + a; y = base + d; const W = rowW(ro), em = ro.k * k;
    // Order across the row, right-to-left and mixed lines included, comes from the shared layout; only the widths are ours.
    const b = layoutWords(env, ro.words, REF, 1e9, { align: 'left', rtl: u.rtl, font: s => fontCss(env, s, WEIGHT) }), order = [...b.items].sort((p, q) => p.x - q.x); let x = -W / 2;
    order.forEach((it, i) => {
      const w = it.word, f = fw.get(w)!, ww = (f.s.w / REF + f.tr * (f.s.cl.length - 1)) * f.o * ro.k, iw = f.ic ? 1.1 * ro.k : 0, hue = (w === lead && look !== 'hero' && look !== 'stack' && n > 2 && rows.every(q => q.hue === rows[0].hue) ? 1 - ro.hue : ro.hue) as 0 | 1, tint = cue(w)?.negated ? null : cue(w)?.tint ?? null;
      const icX = u.rtl ? x + ww + 0.14 * ro.k : x + 0.07 * ro.k, tx = u.rtl ? x : x + iw, nl = Math.min(f.s.cl.length, Math.max(1, LIGHTS - 14 - id)); cells.push({ w, text: w.text, font, icon: null, em: em * f.o, x: tx * k, y: base * k, hue, tint, id, n: nl, key: `${w.text}` }); id += nl;
      if (f.ic && id < LIGHTS - 12) { cells.push({ w, text: '', font, icon: f.ic, em: em * f.o * 0.86, x: icX * k, y: (base + 0.08 * ro.k * f.o) * k, hue: (1 - hue) as 0 | 1, tint, id, n: 1, key: `#${f.ic.id}` }); id++; }
      const nx = order[i + 1]; x += ww + iw + (nx && (w.i < nx.word.i ? w : nx.word).space ? gapW * ro.k : 0);
    });
    spans.push({ x0: (-W / 2) * k, x1: (W / 2) * k, top: (base - a) * k, base: base * k, bot: (base + d) * k, row: ro });
  });
  const W = fit.W * k, H = fit.H * k, deco = (kind: DecoKind, p: { x: number[]; y: number[] }, hue: 0 | 1, at = 0) => { if (id < LIGHTS) decos.push({ kind, x: p.x, y: p.y, hue, id: id++, at }); }, dir = u.rtl ? -1 : 1;
  if (look === 'hero') for (const s of spans) if (s.row.bars) { const m = (s.top + s.base) / 2, x = W / 2 * 0.94, g = s.row.k * k * 0.55; if (x - (s.x1 + g) > s.row.k * k * 0.7) { deco('bar', { x: [s.x0 - g, -x], y: [m, m] }, 0, 0); deco('bar', { x: [s.x1 + g, x], y: [m, m] }, 0, 0); } }
  if (look === 'frame') { const p = 0.52 * k, w = W + p * 2.3, h = H + p * 1.9; deco('frame', roundRect(w, h, Math.min(h * 0.3, k * 0.55), (R() < 0.5 ? -1 : 1) * w * 0.28), 1); }
  if (look === 'under') { const s = spans[spans.length - 1], y0 = s.bot + 0.2 * k, w = (s.x1 - s.x0) / 2 + 0.1 * k, bow = Math.min(0.16 * k, w * 0.09); deco('under', bez([[-dir * w, y0 + bow * 0.7], [-dir * w * 0.3, y0 - bow * 0.8], [dir * w * 0.45, y0 - bow * 0.5], [dir * w * 1.02, y0 + bow * 0.1]]), 1); if (R() < 0.5) deco('under', bez([[-dir * w * 0.42, y0 + bow * 1.5], [0, y0 + bow * 0.5], [dir * w * 0.4, y0 + bow * 0.5], [dir * w * 0.72, y0 + bow]]), 1, 0.4); }
  if (look === 'arrow') { // a hook that leaves over the top and points back at the words
    const s = spans[Math.floor((spans.length - 1) / 2)], my = (s.top + s.bot) / 2, xr = dir > 0 ? s.x1 : s.x0, far = dir * (W / 2 + 0.95 * k), top = -H / 2 - 0.34 * k, tip = xr + dir * 0.24 * k, q = curve(p => { const a = [-dir * W * 0.32, top], b = [far - dir * 0.55 * k, top]; if (p < 0.4) { const z = p / 0.4; return [a[0] + (b[0] - a[0]) * z, a[1]]; } if (p < 0.9) { const z = (p - 0.4) / 0.5, e = -Math.PI / 2 + z * Math.PI, ry = (my - top) / 2; return [b[0] + dir * Math.cos(e) * 0.55 * k, top + ry + Math.sin(e) * ry]; } const z = (p - 0.9) / 0.1; return [b[0] + (tip - b[0]) * z, my]; }, 80);
    deco('arrow', q, 1); const h = 0.17 * k; deco('arrow', { x: [tip + dir * h * 1.2, tip, tip + dir * h * 1.2], y: [my - h, my, my + h] }, 1, 1);
  }
  if ((look === 'hero' || look === 'plain') && R() < 0.34 && n > 1) { const s = look === 'hero' ? spans.find(q => q.row.k === 1)! : spans[0], cx = dir > 0 ? s.x1 : s.x0, cy = s.top, up = spans[spans.indexOf(s) - 1], room = !up || dir * (dir > 0 ? up.x1 : up.x0) < dir * cx - 0.08 * k; /* not into a longer line above */ if (room && Math.abs(cx) + 0.6 * k < env.w / 2) for (let i = 0; i < 3; i++) { const a = -0.2 - i * 0.55, c = Math.cos(a) * dir, q = Math.sin(a), l0 = 0.16 * k, l1 = (0.32 + (i === 1 ? 0.08 : 0)) * k; deco('spark', { x: [cx + c * l0, cx + c * l1], y: [cy + q * l0, cy + q * l1] }, 1, i / 3); } }
  if (look === 'arrow') { const o = -dir * 0.4 * k; for (const c of cells) c.x += o; for (const d of decos) d.x = d.x.map(v => v + o); } // the hook sticks out on one side only
  const rot = look !== 'frame' && n <= 6 && R() < 0.4 ? (R() < 0.75 ? -1 : 1) * dir * (0.02 + R() * 0.03) : 0;
  const ext = look === 'frame' ? 0.6 * k : look === 'arrow' ? 0.5 * k : 0; return { plan: { cells, decos, w: W + ext * 2, h: H + ext * 2, rot, ids: id, em: k }, look };
}

/** The quiet sign for gaps, the start, the end, or when nothing plays: a picture from the song inside a ring. */
export function planMark(env: Env, u: Unit, icon: Icon): Plan {
  const box = room(env), S = Math.min(box.h * 0.82, box.w * 0.5) * Math.min(1.15, 0.8 + 0.2 * env.scale), e = S * 0.5, cells: Cell[] = [{ w: null, text: '', font: '', icon, em: e, x: -e / 2, y: e / 2, hue: 0, tint: null, id: 0, n: 1, key: `#${icon.id}` }], decos: Deco[] = []; let id = 1;
  const N = 16; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2 - Math.PI / 2, d = (Math.PI / N) * 0.62; const q = curve(p => [Math.cos(a + (p * 2 - 1) * d) * S * 0.5, Math.sin(a + (p * 2 - 1) * d) * S * 0.5], 5); decos.push({ kind: 'ring', x: q.x, y: q.y, hue: 1, id: id++, at: i / N }); }
  return { cells, decos, w: S, h: S, rot: 0, ids: id, em: S * 0.3 };
}

export const STRIDE = 12;
/** Glass, then metal and wire. Twelve numbers a piece: ends, thickness, light number, place along its run, colour, kind (0 glass, 1 clamp, 2 wire, 3 cap). */
export interface Parts { data: Float32Array; glass: number; wire: [number, number]; metal: [number, number] }
export function assemble(p: Plan, bent: Bent[], colour: (hue: 0 | 1, tint: string | null) => number[], env: Env): Parts {
  const out: number[] = [], metal: number[] = [], wire: number[] = [], thin = (em: number) => Math.pow(p.em / Math.max(1, em), 0.35), rOf: number[] = [];
  p.cells.forEach((c, ci) => {
    const b = bent[ci], r = b.r * c.em * thin(c.em) * (c.icon ? 0.86 : 1), rgb = colour(c.hue, c.tint); rOf.push(r);
    for (let i = 0; i < b.n; i++) { const o = i * SEG, s = b.segs; out.push(c.x + s[o] * c.em, c.y + s[o + 1] * c.em, c.x + s[o + 2] * c.em, c.y + s[o + 3] * c.em, r * s[o + 7], c.id + Math.min(c.n - 1, s[o + 4]), s[o + 5], s[o + 6], rgb[0], rgb[1], rgb[2], 0); }
    for (let i = 0; i < b.clips.length; i += 5) { const x = c.x + b.clips[i] * c.em, y = c.y + b.clips[i + 1] * c.em, dx = -b.clips[i + 3] * r * 1.55, dy = b.clips[i + 2] * r * 1.55; metal.push(x - dx, y - dy, x + dx, y + dy, r * 0.42, c.id + Math.min(c.n - 1, b.clips[i + 4]), 0, 1, rgb[0], rgb[1], rgb[2], 1); }
  });
  for (const d of p.decos) { const at = sparse(d.x, d.y, 0.3), r = 0.032 * p.em * (d.kind === 'ring' ? 0.8 : 1), rgb = colour(d.hue, null); let L = 0; const arc = [0]; for (let i = 1; i < at.length; i++) arc.push((L += Math.hypot(d.x[at[i]] - d.x[at[i - 1]], d.y[at[i]] - d.y[at[i - 1]]))); for (let i = 1; i < at.length; i++) out.push(d.x[at[i - 1]], d.y[at[i - 1]], d.x[at[i]], d.y[at[i]], r, d.id, arc[i - 1] / L, arc[i] / L, rgb[0], rgb[1], rgb[2], 0);
    if (L > p.em) for (let q = 0, c = Math.round(L / (p.em * 1.6)); q < c; q++) { const s = (L * (q + 0.5)) / c; let i = 1; while (i < arc.length - 1 && arc[i] < s) i++; const f = (s - arc[i - 1]) / (arc[i] - arc[i - 1] || 1), ax = d.x[at[i - 1]], ay = d.y[at[i - 1]], bx = d.x[at[i]], by = d.y[at[i]], m = Math.hypot(bx - ax, by - ay) || 1, dx = (-(by - ay) / m) * r * 1.9, dy = ((bx - ax) / m) * r * 1.9, x = ax + (bx - ax) * f, y = ay + (by - ay) * f; metal.push(x - dx, y - dy, x + dx, y + dy, r * 0.42, d.id, 0, 1, rgb[0], rgb[1], rgb[2], 1); } }
  // Wiring: black cable on the wall, sagging from word to word, and one that goes up out of sight to the supply.
  const cable = (x0: number, y0: number, x1: number, y1: number, sag: number, r: number) => { let px = x0, py = y0; const n = 12; for (let i = 1; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + sag * 4 * t * (1 - t); wire.push(px, py, x, y, r, 0, 0, 1, 0, 0, 0, 2); px = x; py = y; } }, wr = Math.max(0.8, p.em * 0.0095), ends: { x: number; y: number }[] = [];
  // Each word is fed at its two outer ends.
  p.cells.forEach((c, ci) => {
    const b = bent[ci], e = b.ends; if (!e.length || c.icon) return; const pick = (d: number) => { let q = 0, best = -Infinity; for (let i = 0; i < e.length; i += 5) { const v = e[i] * d + e[i + 1] * 0.45; if (v > best) { best = v; q = i; } } return q; }, l = pick(-1), r = pick(1), at = (i: number) => ({ x: c.x + e[i] * c.em, y: c.y + e[i + 1] * c.em }), R = rOf[ci];
    for (const i of l === r || (c.n > 1 && e[l + 4] === e[r + 4]) ? [r] : [l, r]) { const { x, y } = at(i); metal.push(x - e[i + 2] * R * 0.45, y - e[i + 3] * R * 0.45, x + e[i + 2] * R * 0.8, y + e[i + 3] * R * 0.8, R * 1.06, c.id, 0, 1, 0.05, 0.05, 0.06, 3); } ends.push(at(l), at(r));
  });
  for (let i = 1; i < ends.length - 1; i += 2) { const a = ends[i], b = ends[i + 1]; if (Math.abs(a.x - b.x) < p.em * 4 && Math.abs(a.y - b.y) < p.em * 0.9) cable(a.x, a.y, b.x, b.y, Math.min(p.em * 0.2, Math.abs(a.x - b.x) * 0.45 + 2), wr); }
  if (ends.length) { const top = ends.reduce((a, b) => (b.y < a.y ? b : a)), sx = top.x + (top.x > 0 ? 1 : -1) * p.em * 0.35, up = -env.h; cable(top.x, top.y, sx, -p.h / 2 - p.em * 0.55, p.em * 0.1, wr); wire.push(sx, -p.h / 2 - p.em * 0.55, sx, up, wr, 0, 0, 1, 0, 0, 0, 2); }
  const g = out.length / STRIDE, w = wire.length / STRIDE, m = metal.length / STRIDE; return { data: new Float32Array([...out, ...wire, ...metal]), glass: g, wire: [g, w], metal: [g + w, m] };
}
