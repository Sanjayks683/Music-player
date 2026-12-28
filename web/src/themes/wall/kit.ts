/** Helpers shared by Wall, Butter, Slot Machine and Silk: cached word sprites, soft focus, balanced rows, tight tracking. */
import type { Env, Line, Script, Word } from '../../core/types';
import { layoutWords, measurer, type Block, type Ctx, type LayoutOpts, type Shape } from '../../core/layout';
import { fontCss } from '../../core/fonts';
import { isCased, lineBoost } from '../../core/text';

/** A pre-rendered picture. x,y = where its top-left goes relative to the origin it was drawn around (CSS px). */
export interface Sprite { img: ImageBitmap; x: number; y: number; w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }

let songLang = '';
/** Han characters differ by language; tell every canvas which one the song is in (where the browser supports it). */
export const setLang = (l: string) => { songLang = l; };
export const applyLang = (c: Ctx) => { if (songLang && 'lang' in c) (c as unknown as { lang: string }).lang = songLang; };

/** Draw once into a bitmap. `res` = pixels per CSS px. */
export function raster(b: Box, res: number, draw: (c: OffscreenCanvasRenderingContext2D) => void): Sprite {
  const W = Math.max(1, Math.min(4096, Math.ceil(b.w * res))), H = Math.max(1, Math.min(4096, Math.ceil(b.h * res)));
  const o = new OffscreenCanvas(W, H), c = o.getContext('2d')!; applyLang(c);
  c.scale(res, res); c.translate(-b.x, -b.y); draw(c);
  return { img: o.transferToImageBitmap(), x: b.x, y: b.y, w: W / res, h: H / res };
}
export const blit = (c: Ctx, s: Sprite, x: number, y: number) => c.drawImage(s.img, x + s.x, y + s.y, s.w, s.h);

/** Gaussian softening of a sprite. Rendered small, because a blurred picture has no fine detail to keep. */
export function soften(s: Sprite, sigma: number, res: number): Sprite {
  const r = Math.min(res, 3 / sigma), pad = sigma * 3, px = sigma * r;
  return raster({ x: s.x - pad, y: s.y - pad, w: s.w + pad * 2, h: s.h + pad * 2 }, r, c => { c.imageSmoothingQuality = 'high'; c.filter = `blur(${px.toFixed(2)}px)`; c.drawImage(s.img, s.x, s.y, s.w, s.h); });
}
/** Two tints of the same picture side by side in one bitmap. */
export interface Pair { img: ImageBitmap; /** pixel size of one half */ pw: number; ph: number; x: number; y: number; w: number; h: number }
let tiny: OffscreenCanvasRenderingContext2D | undefined;
/** Lens-like defocus of a white picture: every point spreads into an even disc of `radius` with a slightly brighter rim,
 *  then the left half takes tint `a` and the right half tint `b`. Radius 0 only tints. */
export function defocus(s: Sprite, radius: number, res: number, a: string, b: string, gain = 1): Pair {
  const r = radius > 0 ? Math.min(res, 6 / radius) : res, pad = radius * 1.3, w = s.w + pad * 2, h = s.h + pad * 2, pw = Math.ceil(w * r), ph = Math.ceil(h * r), sw = s.w * r, sh = s.h * r;
  const o = new OffscreenCanvas(pw * 2, ph), c = o.getContext('2d')!; let src: CanvasImageSource = s.img, SW = s.img.width, SH = s.img.height;
  if (r < res * 0.6) { // shrink once, so the many samples below are cheap and free of shimmer
    SW = Math.ceil(sw); SH = Math.ceil(sh); tiny ??= new OffscreenCanvas(8, 8).getContext('2d')!; const t = tiny.canvas; if (t.width < SW || t.height < SH) { t.width = Math.max(t.width, SW); t.height = Math.max(t.height, SH); }
    tiny.globalCompositeOperation = 'copy'; tiny.imageSmoothingQuality = 'high'; tiny.drawImage(s.img, 0, 0, sw, sh); src = t; SW = sw; SH = sh;
  }
  const n = radius > 0 ? Math.max(9, Math.min(34, Math.round((radius * r) ** 2 * 1.1))) : 1; c.globalCompositeOperation = 'lighter'; let sum = 0; const wt: number[] = [];
  for (let i = 0; i < n; i++) { const q = Math.sqrt((i + 0.5) / n); wt.push(0.75 + 0.5 * q * q * q); sum += wt[i]; }
  for (let i = 0; i < n; i++) { const q = n > 1 ? Math.sqrt((i + 0.5) / n) * radius * r : 0, g = i * 2.399963; c.globalAlpha = Math.min(1, (wt[i] / sum) * gain); c.drawImage(src, 0, 0, SW, SH, pad * r + Math.cos(g) * q, pad * r + Math.sin(g) * q, sw, sh); }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.drawImage(o, 0, 0, pw, ph, pw, 0, pw, ph);
  c.globalCompositeOperation = 'source-atop'; c.fillStyle = a; c.fillRect(0, 0, pw, ph); c.fillStyle = b; c.fillRect(pw, 0, pw, ph);
  return { img: o.transferToImageBitmap(), pw, ph, x: s.x - pad, y: s.y - pad, w: pw / r, h: ph / r };
}
/** Vertical motion blur over `len` px: what a shutter sees while the word runs past. Averages the picture with a
 *  shifted copy of itself, halving the shift each time, so 7 passes give 128 even samples. */
export function smear(s: Sprite, len: number, res: number): Sprite {
  const r = Math.min(res, 1), W = Math.max(1, Math.ceil(s.w * r)), H = Math.max(1, Math.ceil((s.h + len) * r)), px = len * r;
  let [a, b] = pads ??= [new OffscreenCanvas(8, 8).getContext('2d')!, new OffscreenCanvas(8, 8).getContext('2d')!]; for (const c of pads) if (c.canvas.width < W || c.canvas.height < H) { c.canvas.width = Math.max(W, c.canvas.width); c.canvas.height = Math.max(H, c.canvas.height); }
  a.globalCompositeOperation = 'copy'; a.globalAlpha = 1; a.imageSmoothingQuality = 'high'; a.drawImage(s.img, 0, px / 2, s.w * r, s.h * r);
  for (let d = px / 4; d > 0.4; d /= 2) { b.globalCompositeOperation = 'copy'; b.globalAlpha = 0.5; b.drawImage(a.canvas, 0, 0, W, H, 0, -d, W, H); b.globalCompositeOperation = 'lighter'; b.drawImage(a.canvas, 0, 0, W, H, 0, d, W, H); [a, b] = [b, a]; }
  return raster({ x: s.x, y: s.y - len / 2, w: W / r, h: H / r }, r, c => { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(a.canvas, 0, 0, W, H, 0, 0, W, H); });
}
let pads: OffscreenCanvasRenderingContext2D[] | undefined;

/** Room for a word's ink plus `pad` on every side. */
export const wordBox = (s: Shape, pad: number): Box => { const a = Math.max(s.asc, s.size * 0.3), d = Math.max(s.desc, s.size * 0.05); return { x: -pad, y: -a - pad, w: s.w + pad * 2, h: a + d + pad * 2 }; };

/* ---- tracking ---- */
/** Big display type looks better a touch tighter. Only alphabets are tracked; the trailing blanks keep these
 *  measurements apart from untracked ones in the shared shape cache. */
export const trackOf = (words: Word[], em = -0.018) => (words.every(w => isCased(w.script) || w.script === 'other') ? em : 0);
export function layTight(env: Env, words: Word[], size: number, maxW: number, o: LayoutOpts & { track?: number } = {}): Block {
  const em = o.track ?? 0, m = measurer(); if (!em) return layoutWords(env, words, size, maxW, o);
  m.letterSpacing = `${(em * size).toFixed(2)}px`;
  try { return layoutWords(env, words, size, maxW, { ...o, font: s => (o.font ? o.font(s) : fontCss(env, s, o.weight)) + ' '.repeat(Math.round(-em * 1000)) }); } finally { m.letterSpacing = '0px'; }
}
export function drawTight(c: Ctx, s: Shape, x: number, y: number, em: number) {
  c.font = s.font; c.direction = s.rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.letterSpacing = em ? `${(em * s.size).toFixed(2)}px` : '0px'; c.fillText(s.text, x, y); c.letterSpacing = '0px';
}

/* ---- wrapping ---- */
export interface WrapOpts extends LayoutOpts { /** like `lead`, but in ems so it follows the final size */ leadEm?: (w: Word) => number; track?: number; maxRows?: number; /** never go below this share of the asked size to save a row */ minScale?: number; /** width up to which one row is preferred */ oneRow?: number }
/** Wrap into few, evenly filled rows. Shrinks for words wider than the column. */
export function wrap(env: Env, words: Word[], size: number, maxW: number, o: WrapOpts = {}): Block {
  const lay = (s: number, w: number) => layTight(env, words, s, w, o.leadEm ? { ...o, lead: x => o.leadEm!(x) * s } : o);
  let b = lay(size, 1e6);
  for (let i = 0; i < 3; i++) { const widest = Math.max(...b.items.map(it => it.s.w + it.lead)); if (widest <= maxW) break; size *= (maxW / widest) * 0.995; b = lay(size, 1e6); }
  if (b.w <= (o.oneRow ?? maxW)) return b;
  const maxRows = o.maxRows ?? 99, floor = size * (o.minScale ?? 0.5); b = lay(size, maxW);
  while (b.rows.length > maxRows && size > floor) { size *= 0.94; b = lay(size, maxW); }
  const n = b.rows.length; if (n === 1) return b;
  let lo = Math.max(b.w / n / 1.2, ...b.items.map(it => it.s.w + it.lead)), hi = maxW;
  for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2, q = lay(size, m); if (q.rows.length <= n) { hi = m; b = q; } else lo = m; }
  return b;
}
export const boostOf = (l: Line | Word[]) => Math.max(1, ...(Array.isArray(l) ? l : l.words).map(w => lineBoost(w.script)));

/* ---- light weights ---- */
const lightCache = new Map<string, boolean>();
const SAMPLE: Partial<Record<Script, string>> = { han: '永国', kana: 'あの永', hangul: '한글', arabic: 'سلام', hebrew: 'שלום', thai: 'กขค', tamil: 'கமல', devanagari: 'कमल' };
/** Does this script's face really have strokes thinner than regular at `weight`? Compares ink. */
export function hasLight(env: Env, script: Script, sample: string, weight: number): boolean {
  const key = env.font.id + script + weight, hit = lightCache.get(key); if (hit !== undefined) return hit;
  const ink = (wt: number) => { const o = new OffscreenCanvas(180, 90), c = o.getContext('2d', { willReadFrequently: true })!; c.font = fontCss(env, 48, wt); c.fillText(SAMPLE[script] ?? sample.slice(0, 4), 10, 62); const d = c.getImageData(0, 0, 180, 90).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return n; };
  const r = ink(weight) < ink(400) * 0.94; lightCache.set(key, r); return r;
}

/** Limits how many sprites are made in one frame, so new lines never cause a hitch. */
export class Budget { left = 0; constructor(private per: number) {} frame(all = false) { this.left = all ? 1e9 : this.per; } take() { return this.left-- > 0; } }
/** Index of the last element for which ok() holds (elements are sorted so that ok is true, then false). */
export const lastWhere = <T>(a: T[], ok: (x: T) => boolean) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ok(a[m])) lo = m + 1; else hi = m; } return lo - 1; };

/* ---- focus stacks ---- */
/** The same picture at several blur strengths, each made when first needed. drawAt() blends the two nearest, so focus
 *  can change smoothly every frame. */
export class Stack {
  private img: (Sprite | undefined)[];
  constructor(readonly at: number[], readonly base: Sprite, private make: (b: number) => Sprite) { this.img = at.map((_, i) => (i ? undefined : base)); }
  level(i: number) { return (this.img[i] ??= this.make(this.at[i])); }
  /** Make one missing level; false when all exist. */
  warm() { const i = this.img.indexOf(undefined); if (i < 0) return false; this.level(i); return true; }
  /** `b` in the units of `at`. Adds light rather than covering, which keeps the brightness constant while blending. */
  drawAt(c: Ctx, b: number, x: number, y: number, alpha: number) {
    const { at } = this, n = at.length - 1; let i = 0; while (i < n - 1 && b > at[i + 1]) i++;
    const p = Math.min(1, Math.max(0, (b - at[i]) / (at[i + 1] - at[i]))), op = c.globalCompositeOperation;
    if (p < 0.004) { c.globalAlpha = alpha; blit(c, this.level(i), x, y); return; } if (p > 0.996) { c.globalAlpha = alpha; blit(c, this.level(i + 1), x, y); return; }
    c.globalAlpha = alpha * (1 - p); blit(c, this.level(i), x, y); c.globalCompositeOperation = 'lighter'; c.globalAlpha = alpha * p; blit(c, this.level(i + 1), x, y); c.globalCompositeOperation = op;
  }
  close() { this.img.forEach(s => s?.img.close()); }
}
/** Split a long line into phrases of similar width, preferring to break after punctuation. */
export function phrases(words: Word[], width: (w: Word) => number, cap: number, maxWords: number): Word[][] {
  const ws = words.map(width), total = ws.reduce((a, b) => a + b, 0), n = Math.max(1, Math.min(words.length, Math.ceil(Math.max(total / cap, words.length / maxWords)))); if (n === 1) return [words];
  const out: Word[][] = []; let from = 0, left = total;
  for (let k = n; k > 1; k--) {
    const want = left / k; let run = 0, best = from + 1, score = Infinity;
    for (let i = from; i < words.length - (k - 1); i++) { run += ws[i]; const stop = /[,.;:!?،。、！？…]["'”’」』)]*$/u.test(words[i].text) ? 0.3 : 0, small = (i + 1 - from < 2 || words.length - i - 1 < 2 * (k - 1)) ? 0.35 : 0, s = Math.abs(run - want) / want - stop + small + (run > cap * 1.02 ? 2 : 0); if (s < score) { score = s; best = i + 1; } if (run > cap * 1.3) break; }
    out.push(words.slice(from, best)); for (let i = from; i < best; i++) left -= ws[i]; from = best;
  }
  out.push(words.slice(from)); return out;
}
