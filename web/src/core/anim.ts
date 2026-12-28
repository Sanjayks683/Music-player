/** Motion helpers. Prefer pure functions of song time, so seeking always lands on the right picture. */
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a || 1e-6));
export const smooth = (p: number) => { p = clamp(p); return p * p * (3 - 2 * p); };
export const outCubic = (p: number) => 1 - (1 - clamp(p)) ** 3;
export const outQuint = (p: number) => 1 - (1 - clamp(p)) ** 5;
export const outExpo = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-10 * clamp(p)));
export const inOutCubic = (p: number) => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2; };
export const outBack = (p: number, s = 1.70158) => { p = clamp(p) - 1; return p * p * ((s + 1) * p + s) + 1; };

/** Damped spring from 0 to 1, evaluated at `t` seconds after release. stiffness/damping as in Framer Motion (mass 1). */
export function spring(t: number, stiffness = 300, damping = 24, v0 = 0): number {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(stiffness), z = damping / (2 * w0);
  if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0 - v0) / wd) * Math.sin(wd * t)); }
  if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + (w0 - v0) * t);
  const r = w0 * Math.sqrt(z * z - 1), a = -z * w0 + r, b = -z * w0 - r, c2 = (a + v0) / (a - b), c1 = 1 - c2; return 1 - (c1 * Math.exp(a * t) + c2 * Math.exp(b * t));
}

/** Follows a moving target; call step() each frame, snap() after seeks. */
export class Spring {
  v = 0;
  constructor(public x = 0, public stiffness = 200, public damping = 28) {}
  step(target: number, dt: number) { let n = Math.max(1, Math.ceil(dt / 0.008)); const h = dt / n; while (n--) { this.v += (this.stiffness * (target - this.x) - this.damping * this.v) * h; this.x += this.v * h; } return this.x; }
  snap(x: number) { this.x = x; this.v = 0; return x; }
}
/** Frame-rate independent easing toward a target; `half` = seconds to cover half the distance. */
export const approach = (x: number, target: number, dt: number, half: number) => target + (x - target) * 2 ** (-dt / half);

/** Small seeded generator, so layouts are identical every time a line is shown. */
export function rng(seed: number | string) {
  let a = typeof seed === 'number' ? seed >>> 0 : [...seed].reduce((h, c) => Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0, 2166136261);
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const P = (() => { const r = rng(7), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } return new Uint8Array([...p, ...p]); })();
/** Smooth 2-D noise in -1..1. */
export function noise(x: number, y = 0): number {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (i: number, j: number, a: number, b: number) => { const h = P[P[(X + i) & 255] + ((Y + j) & 255)] & 7, s = h < 4 ? a : b, t = h < 4 ? b : a; return (h & 1 ? -s : s) + (h & 2 ? -t : t) * 0.5; };
  return lerp(lerp(g(0, 0, fx, fy), g(1, 0, fx - 1, fy), u), lerp(g(0, 1, fx, fy - 1), g(1, 1, fx - 1, fy - 1), u), v) * 0.9;
}
