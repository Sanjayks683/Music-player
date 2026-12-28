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

/** Pull lyric, highlight and rim colours from cover pixels. */
export function paletteFrom(px: Uint8ClampedArray): Colors {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>(); let total = 0;
  for (let i = 0; i < px.length; i += 4) { const r = px[i], g = px[i + 1], b = px[i + 2], k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4); const e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }; e.n++; e.r += r; e.g += g; e.b += b; bins.set(k, e); total++; }
  const cs = [...bins.values()].map(e => { const c: RGB = [e.r / e.n, e.g / e.n, e.b / e.n]; return { c, h: toHsl(c), n: e.n / total }; });
  const vivid = (x: (typeof cs)[0]) => { const chroma = (Math.max(...x.c) - Math.min(...x.c)) / 255; return Math.sqrt(x.n) * (chroma * 1.7 + 0.04) * (x.h[2] < 0.12 ? 0.25 : 1); };
  const far = (a: RGB, b: RGB) => { const d = Math.abs(a[0] - b[0]) % 360; return Math.min(d, 360 - d); };
  const pick: typeof cs = []; for (const x of cs.sort((a, b) => vivid(b) - vivid(a))) { if (pick.every(p => far(p.h, x.h) > 24 || Math.abs(p.h[2] - x.h[2]) > 0.3)) pick.push(x); if (pick.length === 5) break; }
  const mono = !pick.length || pick[0].h[1] < 0.09 || Math.max(...pick[0].c) - Math.min(...pick[0].c) < 16;
  if (mono) return { text: '#c9ccd1', accent: '#8d939d', bright: '#ffffff', bg: '#060708', rimA: '#dfe5f2', rimB: '#8fa0c4', swatches: pick.length ? pick.map(p => hex(p.c)) : ['#8d939d'] };
  const [h, s] = pick[0].h, second = pick.find(p => far(p.h, pick[0].h) > 28 && p.h[1] > 0.12)?.h ?? [h + 38, s, 0.5];
  const S = Math.min(0.62, Math.max(0.38, s));
  return {
    text: hex(fromHsl([h, S * 0.62, 0.68])), accent: hex(fromHsl([h, S * 0.9, 0.51])), bright: '#ffffff', bg: hex(fromHsl([h, 0.35, 0.035])),
    rimA: hex(fromHsl([h, Math.max(0.82, s), 0.58])), rimB: hex(fromHsl([second[0], Math.max(0.82, second[1]), 0.6])), swatches: pick.map(p => hex(p.c)),
  };
}
export function paletteOf(img: ImageBitmap): Colors { const c = new OffscreenCanvas(64, 64), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, 64, 64); return paletteFrom(x.getImageData(0, 0, 64, 64).data); }
