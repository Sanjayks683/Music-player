/** Small drawing helpers shared by the line-drawing scenes (Constellation, Branches, Web). */
import type { Env, Line, Script, Song, Word } from '../../core/types';
import { clamp, lerp, rng, smooth, spring } from '../../core/anim';
import { mix, rgba } from '../../core/color';
import { drawWord, type Ctx, type Shape } from '../../core/layout';

/** Scripts whose letters overlap where they join: translucent fills would show the seams. */
const JOINED = new Set<Script>(['devanagari', 'bengali', 'gurmukhi', 'arabic']);
/** `color` at strength `a`: translucent over art where that is safe, otherwise a solid blend with the page tint. */
export const ink = (color: string, a: number, s: Script, bg = '#000000') => (a >= 0.995 ? color : JOINED.has(s) ? mix(bg, color, a) : rgba(color, a));

const glows = new Map<string, OffscreenCanvas>();
/** Soft round light, cached per colour. Draw it with drawImage at any size. */
export function glow(color: string): OffscreenCanvas {
  let g = glows.get(color); if (g) return g;
  g = new OffscreenCanvas(128, 128); const c = g.getContext('2d')!, r = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, a] of [[0, 1], [0.08, 0.72], [0.2, 0.34], [0.4, 0.12], [0.7, 0.025], [1, 0]]) r.addColorStop(p, rgba(color, a));
  c.fillStyle = r; c.fillRect(0, 0, 128, 128); if (glows.size > 24) glows.clear(); glows.set(color, g); return g;
}
export const drawGlow = (c: Ctx, color: string, x: number, y: number, r: number, a: number) => { if (a <= 0.004 || r <= 0.5) return; const g = c.globalAlpha; c.globalAlpha = g * clamp(a); c.drawImage(glow(color), x - r, y - r, r * 2, r * 2); c.globalAlpha = g; };

/** Four-pointed star with straight edges. */
export function starPath(c: Ctx, x: number, y: number, r: number, rot = 0, waist = 0.335) {
  const k = r * waist, cs = Math.cos(rot), sn = Math.sin(rot), p = [0, -r, k, -k, r, 0, k, k, 0, r, -k, k, -r, 0, -k, -k];
  for (let i = 0; i < 16; i += 2) { const px = x + p[i] * cs - p[i + 1] * sn, py = y + p[i] * sn + p[i + 1] * cs; if (i) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath();
}

/** Out-of-focus copies of words, made ahead of time and kept for the few that are arriving. */
export class SoftWords {
  private m = new Map<string, { cv: OffscreenCanvas; pad: number; k: number }>();
  clear() { this.m.clear(); }
  get(s: Shape, color: string, blur: number, dpr: number) {
    const key = `${s.font}|${color}|${blur.toFixed(1)}|${s.text}`; let e = this.m.get(key); if (e) return e;
    const k = Math.min(1, dpr), pad = Math.ceil(blur * 2.6 + 2), w = Math.ceil((s.w + pad * 2) * k), h = Math.ceil((s.asc + s.desc + pad * 2) * k), cv = new OffscreenCanvas(Math.max(1, w), Math.max(1, h)), c = cv.getContext('2d')!;
    c.filter = `blur(${(blur * k).toFixed(2)}px)`; c.scale(k, k); c.fillStyle = color; drawWord(c, s, pad, pad + s.asc);
    e = { cv, pad, k }; if (this.m.size > 20) this.m.delete(this.m.keys().next().value!); this.m.set(key, e); return e;
  }
  /** Draw the soft copy with the word's left edge at x and baseline at y. */
  draw(c: Ctx, s: Shape, x: number, y: number, color: string, blur: number, dpr: number) { const e = this.get(s, color, blur, dpr); c.drawImage(e.cv, x - e.pad, y - s.asc - e.pad, e.cv.width / e.k, e.cv.height / e.k); }
}

/** Shared word arrival, `a` seconds after it is sung; `r` seconds after the next one took over (negative = still current). */
export function arrive(a: number, r: number, peak: number, still = false) {
  const s = still ? 1 : spring(a, 380, 25), back = r > 0 ? spring(r, 330, 29) : 0;
  return { alpha: smooth(a / 0.12), sharp: still ? 1 : smooth((a - 0.03) / 0.12), dy: still ? 0 : (1 - s) * 0.5, scale: lerp(lerp(0.8, 1, clamp(s, 0, 1.12)) * lerp(1, peak, clamp(a / 0.16)), 1, clamp(back, 0, 1.05)), hot: 1 - clamp(back) };
}
/** When a word stops being the current one. */
export const restAt = (l: Line, w: Word) => l.words[w.i + 1]?.start ?? Math.max(w.end + 0.15, l.end + 0.1);
/** When a finished line should start to leave: as the next one begins, or shortly into a long gap. */
export function leaveAt(song: Song, li: number) { const l = song.lines[li], n = song.lines[li + 1], linger = l.end + 2.4; if (!n) return linger; if (song.sync === 'title') return Math.max(l.end, n.start - 0.45); return n.start - l.end > 3.6 ? linger : Math.max(l.end, n.start - 0.3); }

/** Drifting specks that fill the page evenly without looking like a grid. */
export interface Speck { x: number; y: number; r: number; a: number; ph: number; sp: number; z: number }
export function specks(n: number, seed: number | string): Speck[] {
  const r = rng(seed), out: Speck[] = [];
  for (let i = 0; i < n; i++) { let best = { x: 0, y: 0 }, bd = -1; for (let k = 0; k < 7; k++) { const x = r(), y = r(); let d = 9; for (const p of out) d = Math.min(d, (p.x - x) ** 2 + (p.y - y) ** 2); if (d > bd) { bd = d; best = { x, y }; } } const b = r(); out.push({ ...best, r: 0.55 + 0.75 * r(), a: 0.35 + 0.65 * b, ph: r() * 6.283, sp: 0.5 + r() * 1.1, z: 0.3 + 0.7 * r() }); }
  return out;
}

export interface Box { x: number; y: number; w: number; h: number }
/** Area two boxes share, after growing one by `m`. */
export const overlap = (a: Box, b: Box, m = 0) => { const x = Math.min(a.x + a.w + m, b.x + b.w) - Math.max(a.x - m, b.x), y = Math.min(a.y + a.h + m, b.y + b.h) - Math.max(a.y - m, b.y); return x > 0 && y > 0 ? x * y : 0; };
/** Length of the segment that lies inside a box grown by `m`. */
export function segIn(b: Box, m: number, x0: number, y0: number, x1: number, y1: number) {
  const l = b.x - m, r = b.x + b.w + m, t = b.y - m, d = b.y + b.h + m; if ((x0 < l && x1 < l) || (x0 > r && x1 > r) || (y0 < t && y1 < t) || (y0 > d && y1 > d)) return 0;
  let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
  if (Math.abs(dx) > 1e-9) { const a = (l - x0) / dx, z = (r - x0) / dx; t0 = Math.max(t0, Math.min(a, z)); t1 = Math.min(t1, Math.max(a, z)); }
  if (Math.abs(dy) > 1e-9) { const a = (t - y0) / dy, z = (d - y0) / dy; t0 = Math.max(t0, Math.min(a, z)); t1 = Math.min(t1, Math.max(a, z)); }
  if (t0 >= t1) return 0;
  return (t1 - t0) * Math.hypot(dx, dy);
}
/** How far a box sticks out of the safe area. */
export const outside = (b: Box, l: number, t: number, r: number, bt: number) => Math.max(0, l - b.x) + Math.max(0, t - b.y) + Math.max(0, b.x + b.w - r) + Math.max(0, b.y + b.h - bt);
export const unit = (env: Env) => Math.min(env.w, env.h * 1.6);
