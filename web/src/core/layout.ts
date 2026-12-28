/** Canvas text measuring and drawing that stays correct in every script. */
import type { Env, Script, Word } from './types';
import { clusters, isCursive, isRtl, scriptOf } from './text';
import { fontCss } from './fonts';

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface Cluster { text: string; /** left edge inside the word */ x: number; w: number }
export interface Shape { text: string; font: string; size: number; w: number; /** ink above / below baseline */ asc: number; desc: number; cl: Cluster[]; script: Script; rtl: boolean; cursive: boolean }

let mctx: OffscreenCanvasRenderingContext2D | null = null;
export const measurer = () => (mctx ??= new OffscreenCanvas(8, 8).getContext('2d')!);
const cache = new Map<string, Shape>();

/** Measure one word: total width, ink height, and where each letter cluster sits. Cached. */
export function shape(text: string, font: string, size: number): Shape {
  const key = font + '\u0000' + text; const hit = cache.get(key); if (hit) return hit;
  const c = measurer(), script = scriptOf(text), rtl = isRtl(script); c.font = font; c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = 'left';
  const m = c.measureText(text), parts = clusters(text), cl: Cluster[] = []; let pre = '', px = 0;
  const joined = isCursive(script);
  // Each letter's pen position includes kerning with the letter before it ("Yo"); joined scripts keep their share of the run.
  for (const p of parts) { pre += p; const nx = pre === text ? m.width : c.measureText(pre).width, own = joined ? nx - px : c.measureText(p).width; cl.push({ text: p, x: rtl ? m.width - nx : joined ? px : nx - own, w: Math.max(0.01, own) }); px = nx; }
  const s: Shape = { text, font, size, w: m.width, asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent, cl, script, rtl, cursive: joined };
  if (cache.size > 6000) cache.clear(); cache.set(key, s); return s;
}
/** Call after fonts change or finish loading. */
export const clearShapes = () => cache.clear();

/** Largest size <= `size` at which `text` fits in `maxW`. */
export const fit = (env: Env, text: string, size: number, maxW: number, weight?: number) => { const w = shape(text, fontCss(env, size, weight), size).w; return w > maxW ? (size * maxW) / w : size; };

/** Draw a measured word with its left edge at x and baseline at y, using the current fillStyle. */
export function drawWord(c: Ctx, s: Shape, x: number, y: number) { c.font = s.font; c.direction = s.rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(s.text, x, y); }

export interface Pose { dx?: number; dy?: number; scale?: number; rot?: number; alpha?: number; color?: string }
/**
 * Draw a word letter by letter. `pose(i, n)` styles the i-th letter in reading order; return null to hide it.
 * Joined scripts (Arabic) are revealed through a moving clip instead, so letters stay connected: colour and alpha
 * apply per letter, movement is averaged over the word.
 */
export function drawLetters(c: Ctx, s: Shape, x: number, y: number, pose: (i: number, n: number) => Pose | null) {
  const n = s.cl.length, ps = s.cl.map((_, i) => pose(i, n)), base = c.globalAlpha, fill = c.fillStyle;
  const plain = ps.every(p => p && !p.dx && !p.dy && !p.rot && (p.scale ?? 1) === 1 && (p.alpha ?? 1) === (ps[0]!.alpha ?? 1) && p.color === ps[0]!.color);
  if (plain) { if (ps[0]!.color) c.fillStyle = ps[0]!.color; c.globalAlpha = base * (ps[0]!.alpha ?? 1); drawWord(c, s, x, y); }
  else if (s.cursive) {
    const on = ps.filter(Boolean) as Pose[]; if (!on.length) return;
    const avg = (k: 'dx' | 'dy' | 'rot') => on.reduce((a, p) => a + (p[k] ?? 0), 0) / on.length, sc = on.reduce((a, p) => a + (p.scale ?? 1), 0) / on.length;
    c.save(); c.translate(x + s.w / 2 + avg('dx'), y + avg('dy')); c.rotate(avg('rot')); c.scale(sc, sc); c.translate(-s.w / 2, 0);
    s.cl.forEach((k, i) => { const p = ps[i]; if (!p || (p.alpha ?? 1) <= 0) return; c.save(); c.beginPath(); c.rect(i === n - 1 ? k.x - s.size : k.x, -s.size * 2, k.w + (i === 0 ? s.size : 0) + (i === n - 1 ? s.size : 0), s.size * 4); c.clip(); c.globalAlpha = base * (p.alpha ?? 1); if (p.color) c.fillStyle = p.color; drawWord(c, s, 0, 0); c.restore(); });
    c.restore();
  } else {
    c.font = s.font; c.direction = s.rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    s.cl.forEach((k, i) => { const p = ps[i]; if (!p || (p.alpha ?? 1) <= 0) return; c.save(); c.globalAlpha = base * (p.alpha ?? 1); if (p.color) c.fillStyle = p.color; const cx = k.x + k.w / 2; c.translate(x + cx + (p.dx ?? 0), y + (p.dy ?? 0)); if (p.rot) c.rotate(p.rot); if (p.scale !== undefined && p.scale !== 1) c.scale(p.scale, p.scale); c.fillText(k.text, -k.w / 2, 0); c.restore(); });
  }
  c.globalAlpha = base; c.fillStyle = fill;
}

export interface Placed { word: Word; s: Shape; /** left edge, relative to the block's left */ x: number; row: number; /** extra slot before the word (e.g. icon) */ lead: number }
export interface Block { items: Placed[]; rows: { w: number; from: number; to: number }[]; w: number; size: number; space: number }
export interface LayoutOpts { align?: 'left' | 'center' | 'right' | 'justify'; rtl?: boolean; weight?: number; /** multiply the normal space width */ gap?: number; /** width to reserve in front of a word, in px */ lead?: (w: Word) => number; map?: (s: string) => string; font?: (size: number) => string }

/** Wrap words into rows no wider than maxW and give each its x. Handles right-to-left and mixed-direction lines. */
export function layoutWords(env: Env, words: Word[], size: number, maxW: number, o: LayoutOpts = {}): Block {
  const font = o.font ? o.font(size) : fontCss(env, size, o.weight), c = measurer(); c.font = font;
  const space = (c.measureText('a a').width - c.measureText('aa').width) * (o.gap ?? 1), rtl = o.rtl ?? words[0]?.rtl ?? false;
  const items: Placed[] = words.map(w => ({ word: w, s: shape(o.map ? o.map(w.text) : w.text, font, size), x: 0, row: 0, lead: o.lead?.(w) ?? 0 }));
  const rows: Block['rows'] = []; let from = 0, run = 0;
  const gapAfter = (i: number) => (items[i].word.space ? space : 0);
  items.forEach((it, i) => { const need = it.lead + it.s.w; if (i > from && run + gapAfter(i - 1) + need > maxW) { rows.push({ w: run, from, to: i }); from = i; run = need; } else run += (i > from ? gapAfter(i - 1) : 0) + need; });
  if (items.length) rows.push({ w: run, from, to: items.length });
  const W = Math.max(0, ...rows.map(r => r.w)), full = o.align === 'justify' ? maxW : W;
  rows.forEach((r, ri) => {
    const idx = Array.from({ length: r.to - r.from }, (_, k) => r.from + k), n = idx.length;
    const extra = o.align === 'justify' && n > 1 ? (full - r.w) / (n - 1) : 0;
    // Visual order: reverse everything for RTL lines, then put embedded opposite-direction runs back.
    const vis = rtl ? [...idx].reverse() : [...idx];
    for (let a = 0; a < n;) { if (items[vis[a]].word.rtl === rtl) { a++; continue; } let b = a; while (b < n && items[vis[b]].word.rtl !== rtl) b++; vis.splice(a, b - a, ...vis.slice(a, b).reverse()); a = b; }
    let x = o.align === 'center' ? (full - r.w) / 2 : o.align === 'right' || (o.align === undefined && rtl) ? full - r.w : 0;
    vis.forEach((k, vi) => { const it = items[k]; it.row = ri; if (vi > 0) { const p = vis[vi - 1]; x += gapAfter(Math.min(p, k)) + extra; } if (rtl) { it.x = x; x += it.s.w + it.lead; } else { x += it.lead; it.x = x; x += it.s.w; } });
  });
  return { items, rows, w: full, size, space };
}

/** A canvas that fills the host at the env's pixel ratio. Call fitCanvas() from restyle(). */
export function makeCanvas(host: HTMLElement): HTMLCanvasElement { const c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(c); return c; }
export function fitCanvas(c: HTMLCanvasElement, env: Env) { const w = Math.max(1, Math.round(env.w * env.dpr)), h = Math.max(1, Math.round(env.h * env.dpr)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
