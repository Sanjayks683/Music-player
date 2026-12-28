import type { Colors } from './types';
export type RGB = [number, number, number];
export const hex = ([r, g, b]: RGB) => '#' + [r, g, b].map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
export function rgb(c: string): RGB { const h = c.replace('#', ''); const f = h.length === 3 ? [...h].map(x => x + x).join('') : h; const n = parseInt(f.slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export const rgba = (c: string, a: number) => { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})`; };
export const mix = (a: string, b: string, p: number) => { const x = rgb(a), y = rgb(b); return hex([0, 1, 2].map(i => x[i] + (y[i] - x[i]) * p) as RGB); };
export function toHsl([r, g, b]: RGB): RGB { r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); const h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s, l]; }
export function fromHsl([h, s, l]: RGB): RGB { h = ((h % 360) + 360) % 360; const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; }; return [f(0), f(8), f(4)]; }
/** WCAG-style luminance 0..1 */
export const lum = (c: string) => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** Black or white, whichever reads better on `c`. */
export const inkOn = (c: string) => (lum(c) > 0.36 ? '#101114' : '#ffffff');

export const DEFAULT_COLORS: Colors = { text: '#e2e5dd', accent: '#eeaea0', bright: '#fffff8', bg: '#07080b', rimA: '#3d5bff', rimB: '#ff4df0', swatches: ['#3d5bff', '#ff4df0', '#7a3cff'] };

/** Pull lyric, highlight and rim colours from cover pixels. Votes by hue, so smooth gradients count as one colour. */
export function paletteFrom(px: Uint8ClampedArray): Colors {
  const N = 36, w = new Float64Array(N), sr = new Float64Array(N), sg = new Float64Array(N), sb = new Float64Array(N); let chromaSum = 0, light = 0; const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2], M = Math.max(r, g, b), m = Math.min(r, g, b), c = (M - m) / 255; chromaSum += c; light += (M + m) / 510; if (c < 0.05) continue;
    const d = M - m, h = (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60, k = Math.floor(h / (360 / N)) % N;
    // Saturated and reasonably bright pixels speak louder than murky ones.
    const v = c ** 1.4 * (0.12 + Math.min(1, (M / 255) * 1.25)); w[k] += v; sr[k] += r * v; sg[k] += g * v; sb[k] += b * v;
  }
  const at = (a: Float64Array, k: number) => a[(k + N) % N], sm = Array.from(w, (_, k) => at(w, k - 1) * 0.6 + at(w, k) + at(w, k + 1) * 0.6);
  const peaks: { h: number; s: number; v: number; c: RGB }[] = [], used = new Array<boolean>(N).fill(false);
  while (peaks.length < 5) { let k = -1; for (let q = 0; q < N; q++) if (!used[q] && (k < 0 || sm[q] > sm[k])) k = q; if (k < 0 || sm[k] < sm.reduce((a, b) => Math.max(a, b), 0) * 0.07 || sm[k] <= 0) break; const W = at(w, k - 1) + at(w, k) + at(w, k + 1), avg = (a: Float64Array) => (at(a, k - 1) + at(a, k) + at(a, k + 1)) / (W || 1), c: RGB = [avg(sr), avg(sg), avg(sb)], [h, s] = toHsl(c); peaks.push({ h, s, v: sm[k], c }); for (let q = -2; q <= 2; q++) used[(k + q + N) % N] = true; }
  if (!peaks.length || chromaSum / n < 0.035) { const L = light / n; return { text: '#c9ccd1', accent: '#8d939d', bright: '#ffffff', bg: '#060708', rimA: '#dfe5f2', rimB: '#8fa0c4', swatches: [hex([L * 255, L * 255, L * 255]), '#8d939d', '#dfe5f2'] }; }
  const a = peaks[0], dist = (x: number, y: number) => { const d = Math.abs(x - y) % 360; return Math.min(d, 360 - d); }, b = peaks.find(p => dist(p.h, a.h) > 28) ?? { h: a.h + 38, s: a.s }, S = Math.min(0.66, Math.max(0.4, a.s));
  // Yellow and green look brighter than blue at the same lightness; even that out.
  const lift = (h: number) => (dist(h, 235) < 45 ? 0.06 : dist(h, 90) < 60 ? -0.05 : 0);
  return { text: hex(fromHsl([a.h, S * 0.64, 0.68 + lift(a.h) * 0.6])), accent: hex(fromHsl([a.h, S * 0.92, 0.51 + lift(a.h)])), bright: '#ffffff', bg: hex(fromHsl([a.h, 0.35, 0.035])), rimA: hex(fromHsl([a.h, Math.max(0.84, a.s), 0.57 + lift(a.h)])), rimB: hex(fromHsl([b.h, Math.max(0.84, b.s), 0.59 + lift(b.h)])), swatches: peaks.map(p => hex(p.c)) };
}
export function paletteOf(img: ImageBitmap): Colors { const c = new OffscreenCanvas(64, 64), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, 64, 64); return paletteFrom(x.getImageData(0, 0, 64, 64).data); }
