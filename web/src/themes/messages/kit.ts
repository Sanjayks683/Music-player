/** Shared by the four phone-screen themes: lyric text with the word-by-word arrival, small drawing helpers. */
import type { Env, Line } from '../../core/types';
import { drawWord, layoutWords, shape, type Block, type Ctx } from '../../core/layout';
import { fontCss } from '../../core/fonts';
import { lineBoost } from '../../core/text';
import { clamp, prog, smooth, spring } from '../../core/anim';

/** Words show up this much before they are sung, so they are readable on the syllable. */
export const LEAD = 0.05;
/** How a word looks `t` seconds into the song. `boost` 0..1 is how enlarged it is; dy and blur are in font sizes. */
export interface Arrival { alpha: number; scale: number; dy: number; blur: number }
export function arrival(t: number, start: number, release: number, still: boolean, out: Arrival): Arrival | null {
  const a = t - start + LEAD; if (a <= 0) return null;
  if (still) { out.alpha = smooth(a / 0.18); out.scale = 1; out.dy = 0; out.blur = 0; return out; }
  const k = spring(a, 420, 25), hold = 0.6 + 0.4 * Math.exp(-Math.max(0, a - 0.16) / 0.45), big = hold * (1 - smooth((t - release) / 0.18));
  out.alpha = smooth(a / 0.11); out.scale = 0.8 + 0.2 * k + 0.15 * k * big; out.dy = 0.55 * (1 - k) - 0.075 * big * clamp(k); out.blur = 0.15 * (1 - prog(a, 0.01, 0.12)); return out;
}

export interface TextOpts { weight?: number; /** row pitch in font sizes */ pitch?: number; align?: 'start' | 'center'; font?: (size: number) => string }
/** One lyric line wrapped into a box. Direction follows the line; rows start at its reading side. */
export class LineText {
  readonly b: Block; readonly lh: number; readonly h: number; readonly w: number; readonly size: number; readonly settled: number;
  private rel: number[]; private vis: number[][] = []; private base: number; private a: Arrival = { alpha: 1, scale: 1, dy: 0, blur: 0 };
  private sx: Float32Array; private al: Float32Array; private dy: Float32Array; private bl: Float32Array; private ex: Float32Array; private at = NaN; private still = false; private live = false;
  constructor(private env: Env, readonly line: Line, size: number, maxW: number, private o: TextOpts = {}) {
    const f = (s: number) => o.font?.(s) ?? fontCss(env, s, o.weight ?? 420), big = Math.max(...line.words.map(w => shape(w.text, f(size), size).w)) * 1.15;
    if (big > maxW) size *= maxW / big;
    this.size = size; this.b = layoutWords(env, line.words, size, maxW - size * 0.1, { rtl: line.rtl, font: f, align: o.align === 'center' ? 'center' : undefined });
    let up = 0, dn = 0; for (const it of this.b.items) { up = Math.max(up, it.s.asc); dn = Math.max(dn, it.s.desc); }
    const latin = lineBoost(line.script) === 1 && !['han', 'kana', 'hangul'].includes(line.script);
    this.lh = Math.max(size * (o.pitch ?? 1.29) * lineBoost(line.script), latin ? 0 : (up + dn) * 1.06); this.h = this.lh * this.b.rows.length; this.w = this.b.w;
    this.base = this.lh / 2 + (latin ? size * 0.355 : clamp((up - dn) / 2, size * 0.24, size * 0.46));
    const ws = line.words, n = ws.length; this.rel = ws.map((w, i) => (i < n - 1 ? Math.min(ws[i + 1].start - LEAD * 0.5, w.end + 0.3) : w.end + 0.1)); this.settled = ws[n - 1].end + 0.55;
    this.b.rows.forEach(r => this.vis.push(Array.from({ length: r.to - r.from }, (_, k) => r.from + k).sort((x, y) => this.b.items[x].x - this.b.items[y].x)));
    this.sx = new Float32Array(n); this.al = new Float32Array(n); this.dy = new Float32Array(n); this.bl = new Float32Array(n); this.ex = new Float32Array(n);
  }
  /** Text width right now: grows a little while a word is enlarged. */
  widthAt(t: number) { this.pose(t); if (!this.live) return this.w; let W = 0; this.b.rows.forEach((r, ri) => { let e = 0; for (const k of this.vis[ri]) e += this.ex[k]; W = Math.max(W, r.w + e); }); return W; }
  private pose(t: number) {
    const still = this.env.reduceMotion; if (this.at === t && this.still === still) return; this.at = t; this.still = still; this.live = t < this.settled; if (!this.live) return;
    this.b.items.forEach((it, i) => { const p = arrival(t, it.word.start, this.rel[i], still, this.a); this.al[i] = p ? p.alpha : 0; this.sx[i] = p ? p.scale : 0; this.dy[i] = p ? p.dy : 0; this.bl[i] = p ? p.blur : 0; this.ex[i] = p ? Math.max(0, p.scale - 1) * it.s.w : 0; });
  }
  /** `W` = width of the box the text sits in (usually widthAt). x,y = its top left. */
  draw(c: Ctx, x: number, y: number, W: number, t: number, color: string) {
    this.pose(t); const { items } = this.b, rtl = this.line.rtl, mid = this.o.align === 'center'; c.fillStyle = color;
    const off = mid ? (W - this.w) / 2 : rtl ? W - this.w : 0;
    if (!this.live) { for (const it of items) drawWord(c, it.s, x + off + it.x, y + it.row * this.lh + this.base); return; }
    const ga = c.globalAlpha, dpr = this.env.dpr;
    this.b.rows.forEach((r, ri) => {
      const v = this.vis[ri]; let e = 0; if (rtl && !mid) { for (const k of v) e -= this.ex[k]; } else if (mid) { for (const k of v) e -= this.ex[k] / 2; }
      const by = y + ri * this.lh + this.base;
      for (const k of v) {
        const it = items[k]; if (this.al[k] > 0) {
          const wx = x + off + it.x + e, s = this.sx[k];
          if (this.al[k] >= 1 && Math.abs(s - 1) < 0.002 && this.bl[k] <= 0) { drawWord(c, it.s, wx, by + this.dy[k] * this.size); }
          else {
            c.save(); c.globalAlpha = ga * this.al[k]; const px = this.bl[k] * this.size * dpr; if (px > 0.4 && !this.env.preview) c.filter = `blur(${(Math.ceil(px * 2) / 2).toFixed(1)}px)`;
            const o = s < 1 ? (it.s.w * (1 - s)) / 2 : 0; c.translate(wx + o, by + this.dy[k] * this.size); c.scale(s, s); drawWord(c, it.s, 0, 0); c.restore();
          }
        }
        e += this.ex[k];
      }
    });
  }
}

/** Small offscreen canvas at the env's pixel ratio, with a context already scaled to CSS px. */
export function sprite(env: Env, w: number, h: number, draw: (c: OffscreenCanvasRenderingContext2D) => void, ratio = env.dpr) { const cv = new OffscreenCanvas(Math.max(1, Math.ceil(w * ratio)), Math.max(1, Math.ceil(h * ratio))), c = cv.getContext('2d')!; c.setTransform(ratio, 0, 0, ratio, 0, 0); draw(c); return cv; }
export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); }
/** Plain label with vertical centring on y. Returns its width. */
export function label(c: Ctx, env: Env, text: string, x: number, y: number, size: number, weight: number, color: string, align: 'left' | 'center' | 'right' = 'left', maxW = Infinity) {
  let s = shape(text, fontCss(env, size, weight), size); if (s.w > maxW) { size *= Math.max(0.72, maxW / s.w); s = shape(text, fontCss(env, size, weight), size); if (s.w > maxW) s = clip(text, env, size, weight, maxW); }
  c.fillStyle = color; drawWord(c, s, x - (align === 'center' ? s.w / 2 : align === 'right' ? s.w : 0), y + size * 0.355); return s.w;
}
function clip(text: string, env: Env, size: number, weight: number, maxW: number) { const g = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(x => x.segment); let lo = 1, hi = g.length; const f = fontCss(env, size, weight); while (lo < hi) { const m = (lo + hi + 1) >> 1; if (shape(g.slice(0, m).join('').trimEnd() + '…', f, size).w <= maxW) lo = m; else hi = m - 1; } return shape(g.slice(0, lo).join('').trimEnd() + '…', f, size); }

let tfmt: Intl.DateTimeFormat | null = null, dfmt: Intl.DateTimeFormat | null = null;
export const timeText = (d = new Date()) => (tfmt ??= new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })).format(d).replace(/\u202f/g, ' ');
export const dateText = (d = new Date()) => (dfmt ??= new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' })).format(d);
export const todayText = () => { const s = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(0, 'day'); return s.charAt(0).toUpperCase() + s.slice(1); };
