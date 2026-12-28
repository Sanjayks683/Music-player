/** Measures words letter by letter in any script and paints them into textures the performances can take apart. */
import type { Env, Script } from '../../core/types';
import { clamp, rng } from '../../core/anim';
import { fontCss } from '../../core/fonts';
import { measurer } from '../../core/layout';
import { clusters, isCased, isCursive, isRtl, scriptOf } from '../../core/text';

const REF = 100;
/** Letters hang from one shared headline: spacing them apart tears it, and see-through fills show the joints. */
const HEADLINE = new Set<Script>(['devanagari', 'bengali', 'gurmukhi']);
/** Ideographs fill their square and some scripts run wide, so they look bigger than Latin at the same size. */
export const OPTICAL: Partial<Record<Script, number>> = { han: 0.88, kana: 0.86, hangul: 0.9, tamil: 0.84, malayalam: 0.84, telugu: 0.94, kannada: 0.94 };
const TRACKS = new Set<Script>(['latin', 'cyrillic', 'greek', 'han', 'kana', 'hangul', 'hebrew', 'armenian', 'georgian', 'other']);
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;

/** One word in one weight. All lengths in em; the origin is the left end of the baseline, y down. */
export interface Face {
  key: string; text: string; script: Script; weight: number; font: string; rtl: boolean; emoji: boolean;
  /** Joined scripts are drawn whole and moved as a ribbon of slices. */
  ribbon: boolean; solid: boolean; /** letter spacing really applied */ track: number;
  n: number; parts: string[];
  /** pen position and ink box of each letter, in reading order */
  px: Float32Array; l: Float32Array; r: Float32Array; a: Float32Array; d: Float32Array;
  /** ink edges and extents of the whole word */
  x0: number; x1: number; asc: number; desc: number; /** height of the optical middle above the baseline */ mid: number;
}
export interface Print { tex: WebGLTexture; /** letter boxes, em */ box: Float32Array; /** where each sits in the texture */ uv: Float32Array; tw: number; th: number; /** texture px per em */ per: number; n: number; used: number }
/** A small soft copy of the whole word, for light, flames, drips and reflections, plus points on its ink to emit from. */
export interface Aura { tex: WebGLTexture; x: number; y: number; w: number; h: number; per: number; buf: WebGLBuffer; tops: number; feet: number; fill: number; used: number }
export const POINTS = 192, BODY = 640;

export class Type {
  private faces = new Map<string, Face>(); constructor(private env: Env) {}
  clear() { this.faces.clear(); }
  face(text: string, weight: number, track = 0): Face {
    const script = scriptOf(text), sp = TRACKS.has(script) ? track : 0, key = `${weight}|${sp}|${text}`, hit = this.faces.get(key); if (hit) return hit;
    const font = fontCss(this.env, REF, weight), c = measurer(), rtl = isRtl(script), ribbon = isCursive(script); c.font = font; c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const parts = clusters(text), n = parts.length, m = c.measureText(text), W = m.width, px = new Float32Array(n), l = new Float32Array(n), r = new Float32Array(n), a = new Float32Array(n), d = new Float32Array(n);
    let x0 = Infinity, x1 = -Infinity, asc = 0, desc = 0;
    if (ribbon) { x0 = -m.actualBoundingBoxLeft; x1 = m.actualBoundingBoxRight; asc = m.actualBoundingBoxAscent; desc = m.actualBoundingBoxDescent; }
    else {
      let pre = '', pen = 0;
      parts.forEach((p, i) => {
        pre += p; const nx = i === n - 1 ? W : c.measureText(pre).width, k = c.measureText(p), own = k.width, x = (rtl ? W - nx : nx - own) + sp * REF * (rtl ? n - 1 - i : i); pen = nx;
        px[i] = x; l[i] = x - k.actualBoundingBoxLeft; r[i] = x + k.actualBoundingBoxRight; a[i] = k.actualBoundingBoxAscent; d[i] = k.actualBoundingBoxDescent;
        if (r[i] > l[i]) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, r[i]); asc = Math.max(asc, a[i]); desc = Math.max(desc, d[i]); }
      });
    }
    if (!(x1 > x0)) { x0 = 0; x1 = Math.max(1, W); }
    for (const v of [px, l, r, a, d]) for (let i = 0; i < n; i++) v[i] /= REF;
    asc /= REF; desc /= REF; const cased = isCased(script) || script === 'other';
    const f: Face = { key, track: sp, text, script, weight, font, rtl, emoji: EMOJI.test(text), ribbon, solid: ribbon || HEADLINE.has(script), n, parts, px, l, r, a, d, x0: x0 / REF, x1: x1 / REF, asc: asc || 0.7, desc: Math.max(0, desc), mid: cased ? 0.36 : (asc - Math.max(0, desc)) / 2 };
    if (this.faces.size > 4000) this.faces.clear(); this.faces.set(key, f); return f;
  }
}

const sheet = (() => { let c: OffscreenCanvasRenderingContext2D | null = null; return () => (c ??= new OffscreenCanvas(8, 8).getContext('2d')!); })();
const sheet2 = (() => { let c: OffscreenCanvasRenderingContext2D | null = null; return () => (c ??= new OffscreenCanvas(8, 8).getContext('2d')!); })();
const small = (() => { let c: OffscreenCanvasRenderingContext2D | null = null; return () => (c ??= new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true })!); })();
const PAD = 0.07;

/** Paint every letter apart from its neighbours: red = fill, green = a line around it. */
export function paint(gl: WebGL2RenderingContext, f: Face, per: number, rich: boolean): Print {
  const cells = f.ribbon ? 1 : f.n, box = new Float32Array(cells * 4), uv = new Float32Array(cells * 4), W0 = f.x1 - f.x0 + 2 * PAD;
  const place = (scale: number) => {
    const maxW = Math.min(2048, Math.max(256, Math.ceil(W0 * scale) + 8)); let x = 1, y = 1, row = 0, tw = 0;
    for (let i = 0; i < cells; i++) {
      const l = f.ribbon ? f.x0 : f.l[i], r = f.ribbon ? f.x1 : Math.max(f.r[i], f.l[i] + 0.01), a = f.ribbon ? f.asc : f.a[i], d = f.ribbon ? f.desc : f.d[i], w = Math.ceil((r - l + 2 * PAD) * scale), h = Math.ceil((a + d + 2 * PAD) * scale);
      if (x + w + 1 > maxW && x > 1) { x = 1; y += row + 2; row = 0; }
      box[i * 4] = l - PAD; box[i * 4 + 1] = -a - PAD; box[i * 4 + 2] = w / scale; box[i * 4 + 3] = h / scale; uv[i * 4] = x; uv[i * 4 + 1] = y; uv[i * 4 + 2] = w; uv[i * 4 + 3] = h; x += w + 2; row = Math.max(row, h); tw = Math.max(tw, x);
    }
    return [Math.max(4, tw), y + row + 1];
  };
  let [tw, th] = place(per); for (let q = 0; q < 6 && (tw > 2048 || th > 1536); q++) { per *= Math.min(2040 / tw, 1530 / th, 0.92); [tw, th] = place(per); }
  tw = Math.ceil(tw / 4) * 4; th = Math.ceil(th / 4) * 4;
  const c = sheet(); c.canvas.width = tw; c.canvas.height = th; const k = per / REF;
  const letters = (g: OffscreenCanvasRenderingContext2D, stroke: boolean) => {
    g.font = f.font; g.direction = f.rtl ? 'rtl' : 'ltr'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    for (let i = 0; i < cells; i++) { const pen = f.ribbon ? 0 : f.px[i], t = f.ribbon ? f.text : f.parts[i]; g.setTransform(k, 0, 0, k, uv[i * 4] + (pen - box[i * 4]) * per, uv[i * 4 + 1] - box[i * 4 + 1] * per); if (stroke) g.strokeText(t, 0, 0); else g.fillText(t, 0, 0); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  };
  if (f.emoji) { c.fillStyle = '#fff'; letters(c, false); }
  else {
    c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'; c.fillRect(0, 0, tw, th); c.globalCompositeOperation = 'lighter'; c.fillStyle = '#f00'; letters(c, false);
    if (rich) {
      // Variable fonts overlap their own strokes, so the outline is drawn wide and the inside cut away.
      const o = sheet2(); o.canvas.width = tw; o.canvas.height = th; o.lineWidth = Math.max(4.2, 300 / per); o.lineJoin = 'round'; o.strokeStyle = o.fillStyle = '#0f0'; letters(o, true); o.globalCompositeOperation = 'destination-out'; letters(o, false); o.globalCompositeOperation = 'source-over'; c.drawImage(o.canvas, 0, 0);
    }
    c.globalCompositeOperation = 'source-over';
  }
  const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c.canvas); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (let i = 0; i < cells; i++) { uv[i * 4] /= tw; uv[i * 4 + 1] /= th; uv[i * 4 + 2] /= tw; uv[i * 4 + 3] /= th; }
  return { tex, box, uv, tw, th, per, n: cells, used: 0 };
}

/** The whole word, small and with wide margins. */
export function paintAura(gl: WebGL2RenderingContext, f: Face, em: number, seed: number): Aura {
  const mx = 0.75, top = 1.25, bot = 1.05, w = f.x1 - f.x0 + mx * 2, h = f.asc + f.desc + top + bot, per = Math.min(130, em * 1.25, 1500 / w), tw = Math.ceil(w * per), th = Math.ceil(h * per), x = f.x0 - mx, y = -f.asc - top;
  const c = small(); c.canvas.width = tw; c.canvas.height = th; c.fillStyle = '#fff'; c.font = f.font; c.direction = f.rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; const k = per / REF;
  if (f.ribbon) { c.setTransform(k, 0, 0, k, -x * per, -y * per); c.fillText(f.text, 0, 0); } else for (let i = 0; i < f.n; i++) { c.setTransform(k, 0, 0, k, (f.px[i] - x) * per, -y * per); c.fillText(f.parts[i], 0, 0); } c.setTransform(1, 0, 0, 1, 0, 0);
  const px = c.getImageData(0, 0, tw, th).data, a = new Uint8Array(tw * th); for (let i = 0, j = 3; i < a.length; i++, j += 4) a[i] = px[j];
  const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, tw, th, 0, gl.RED, gl.UNSIGNED_BYTE, a); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  // Points on the ink: tops of strokes, undersides, then anywhere inside. Shuffled evenly, so the first few already span the word.
  const r = rng(seed), pts = new Float32Array((POINTS * 2 + BODY) * 4); let o = 0;
  const put = (ix: number, iy: number) => { pts[o++] = x + (ix + r()) / per; pts[o++] = y + (iy + r()) / per; pts[o++] = (ix / per + x - f.x0) / Math.max(0.01, f.x1 - f.x0); pts[o++] = r(); };
  const l0 = Math.floor(mx * per), span = Math.max(1, tw - l0 * 2);
  for (let side = 0; side < 2; side++) for (let i = 0; i < POINTS; i++) {
    let hit = false; for (let q = 0; q < 24 && !hit; q++) { const ix = l0 + Math.floor((((i * 73) % POINTS + r()) / POINTS + (q ? r() : 0)) % 1 * span); if (!side) { for (let j = 0; j < th; j++) if (a[j * tw + ix] > 110) { put(ix, j); hit = true; break; } } else for (let j = th - 1; j >= 0; j--) if (a[j * tw + ix] > 110) { put(ix, j); hit = true; break; } }
    if (!hit) put(l0 + Math.floor(r() * span), Math.floor((side ? bot : top) * per));
  }
  for (let i = 0; i < BODY; i++) { let ix = 0, j = 0; for (let q = 0; q < 60; q++) { ix = l0 + Math.floor(r() * span); j = Math.floor(top * per + r() * (f.asc + f.desc) * per); if (a[Math.min(th - 1, j) * tw + ix] > 128) break; } put(ix, j); }
  const buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
  return { tex, x, y, w: tw / per, h: th / per, per, buf, tops: 0, feet: POINTS, fill: POINTS * 2, used: 0 };
}

const TILE = 128;
/** Little shapes that fall, fly and glitter, drawn once by the browser: 8 x 3 tiles, white with alpha. */
export const enum Tile { Soft, Dot, Ember, Flake, Petal, Leaf, Glint, Bubble, Shard, Chip, Puff, Drop, Coin, Feather, Butterfly, Bird, Bokeh, Heart, Streak, Flame, Ring, Splash, Crystal, Scrap }
export function paintSprites(gl: WebGL2RenderingContext, seed = 5): WebGLTexture {
  const cv = new OffscreenCanvas(TILE * 8, TILE * 3), c = cv.getContext('2d')!, r = rng(seed), H = TILE / 2;
  const tile = (id: number, f: () => void) => { c.save(); c.translate((id % 8) * TILE + H, Math.floor(id / 8) * TILE + H); c.beginPath(); c.rect(-H + 2, -H + 2, TILE - 4, TILE - 4); c.clip(); c.beginPath(); c.fillStyle = c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round'; f(); c.restore(); };
  const rad = (stops: [number, number][], R = H - 4, x = 0, y = 0) => { const g = c.createRadialGradient(x, y, 0, x, y, R); for (const [p, a] of stops) g.addColorStop(p, `rgba(255,255,255,${a})`); c.fillStyle = g; c.fillRect(-H, -H, TILE, TILE); };
  tile(Tile.Soft, () => rad([[0, 1], [0.15, 0.78], [0.35, 0.38], [0.6, 0.12], [0.82, 0.025], [1, 0]]));
  tile(Tile.Dot, () => rad([[0, 1], [0.8, 1], [0.93, 0.35], [1, 0]]));
  tile(Tile.Ember, () => { rad([[0, 1], [0.3, 1], [0.42, 0.5], [0.6, 0.17], [0.82, 0.04], [1, 0]]); });
  tile(Tile.Flake, () => { c.lineWidth = 5; for (let i = 0; i < 6; i++) { c.save(); c.rotate((i * Math.PI) / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -52); for (const [y, s] of [[-20, 13], [-34, 14], [-46, 7]]) { c.moveTo(0, y); c.lineTo(-s, y - s * 0.72); c.moveTo(0, y); c.lineTo(s, y - s * 0.72); } c.stroke(); c.restore(); } });
  tile(Tile.Petal, () => { const g = c.createLinearGradient(0, 52, 0, -52); g.addColorStop(0, 'rgba(255,255,255,.45)'); g.addColorStop(0.5, 'rgba(255,255,255,.86)'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.moveTo(0, 54); c.bezierCurveTo(-46, 22, -44, -44, -10, -52); c.quadraticCurveTo(0, -40, 10, -52); c.bezierCurveTo(44, -44, 46, 22, 0, 54); c.fill(); c.globalCompositeOperation = 'destination-out'; c.lineWidth = 1.6; c.strokeStyle = 'rgba(0,0,0,.35)'; for (const x of [-12, 0, 12]) { c.beginPath(); c.moveTo(0, 48); c.quadraticCurveTo(x, 10, x * 1.5, -28); c.stroke(); } });
  tile(Tile.Leaf, () => { c.moveTo(0, 56); c.bezierCurveTo(-38, 14, -26, -34, 0, -58); c.bezierCurveTo(26, -34, 38, 14, 0, 56); c.fill(); c.globalCompositeOperation = 'destination-out'; c.lineWidth = 2.5; c.strokeStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.moveTo(0, 56); c.lineTo(0, -40); for (let i = 0; i < 4; i++) { const y = 34 - i * 18; c.moveTo(0, y); c.lineTo(-17, y - 14); c.moveTo(0, y); c.lineTo(17, y - 14); } c.stroke(); });
  tile(Tile.Glint, () => { rad([[0, 0.9], [0.08, 0.5], [0.3, 0.1], [0.6, 0]]); c.fillStyle = '#fff'; c.beginPath(); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, b = a + Math.PI / 4; c.lineTo(Math.sin(a) * 58, -Math.cos(a) * 58); c.quadraticCurveTo(Math.sin(a) * 6, -Math.cos(a) * 6, Math.sin(b) * 7, -Math.cos(b) * 7); const d = a + Math.PI / 2; c.quadraticCurveTo(Math.sin(d) * 6, -Math.cos(d) * 6, Math.sin(d) * 58, -Math.cos(d) * 58); } c.fill(); });
  tile(Tile.Bubble, () => { rad([[0, 0.02], [0.7, 0.08], [0.86, 0.36], [0.93, 1], [0.97, 0.6], [1, 0]]); c.lineWidth = 6; c.beginPath(); c.arc(0, 0, 38, 3.5, 4.5); c.stroke(); });
  tile(Tile.Shard, () => { c.moveTo(-44, 38); c.lineTo(-6, -54); c.lineTo(48, 16); c.closePath(); c.fill(); });
  tile(Tile.Chip, () => { c.rect(-26, -44, 52, 88); c.fill(); });
  tile(Tile.Puff, () => { for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = r() * 30, R = 14 + r() * 18, x = Math.cos(a) * d, y = Math.sin(a) * d, g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-H, -H, TILE, TILE); } });
  tile(Tile.Drop, () => { const g = c.createLinearGradient(-20, 0, 24, 0); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.4, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,.95)'); c.fillStyle = g; c.moveTo(0, -56); c.bezierCurveTo(8, -26, 30, -4, 30, 22); c.arc(0, 22, 30, 0, Math.PI); c.bezierCurveTo(-30, -4, -8, -26, 0, -56); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-11, 24, 5, 11, 0.3, 0, 7); c.fill(); });
  tile(Tile.Coin, () => { rad([[0, 0.72], [0.62, 0.8], [0.66, 0.42], [0.72, 0.42], [0.76, 1], [0.9, 1], [0.96, 0]], H - 4); });
  tile(Tile.Feather, () => { c.lineWidth = 2.4; c.moveTo(-6, 58); c.quadraticCurveTo(8, 10, 0, -50); c.stroke(); for (let i = 0; i < 24; i++) { const p = i / 24, y = 36 - p * 86, w = 24 * Math.sin(Math.PI * (0.12 + p * 0.86)) ** 0.8; c.globalAlpha = 0.75; c.beginPath(); c.moveTo(3 - p * 3, y); c.quadraticCurveTo(-w * 0.6, y - 4, -w, y - 14); c.moveTo(3 - p * 3, y); c.quadraticCurveTo(w * 0.6, y - 4, w, y - 14); c.stroke(); } });
  tile(Tile.Butterfly, () => { for (const s of [-1, 1]) { c.save(); c.scale(s, 1); c.globalAlpha = 0.95; c.beginPath(); c.moveTo(3, -6); c.bezierCurveTo(14, -52, 58, -52, 54, -18); c.bezierCurveTo(52, 4, 20, 8, 3, 2); c.fill(); c.globalAlpha = 0.75; c.beginPath(); c.moveTo(3, 2); c.bezierCurveTo(30, 6, 44, 24, 30, 42); c.bezierCurveTo(18, 52, 4, 24, 3, 2); c.fill(); c.restore(); } c.lineWidth = 5; c.beginPath(); c.moveTo(0, -16); c.lineTo(0, 24); c.stroke(); });
  tile(Tile.Bird, () => { c.moveTo(-60, -14); c.quadraticCurveTo(-28, -34, 0, 4); c.quadraticCurveTo(28, -34, 60, -14); c.quadraticCurveTo(26, -16, 0, 22); c.quadraticCurveTo(-26, -16, -60, -14); c.fill(); });
  tile(Tile.Bokeh, () => rad([[0, 0.42], [0.7, 0.5], [0.88, 0.8], [0.94, 0.7], [1, 0]]));
  tile(Tile.Heart, () => { c.moveTo(0, 50); c.bezierCurveTo(-70, 2, -50, -48, -22, -44); c.quadraticCurveTo(-4, -42, 0, -22); c.quadraticCurveTo(4, -42, 22, -44); c.bezierCurveTo(50, -48, 70, 2, 0, 50); c.fill(); });
  tile(Tile.Streak, () => { for (let y = -58; y < 58; y++) { const p = (y + 58) / 116, v = p < 0.9 ? (p / 0.9) ** 1.7 : 1 - (p - 0.9) / 0.1, g = c.createLinearGradient(-56, 0, 56, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, `rgba(255,255,255,${v * 0.8})`); g.addColorStop(0.5, `rgba(255,255,255,${v})`); g.addColorStop(0.7, `rgba(255,255,255,${v * 0.8})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-56, y, 112, 1); } });
  tile(Tile.Flame, () => { const g = c.createRadialGradient(0, 26, 2, 0, 6, 58); g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,.92)'); g.addColorStop(0.8, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,.05)'); c.fillStyle = g; c.moveTo(0, -58); c.bezierCurveTo(6, -26, 27, 0, 22, 28); c.bezierCurveTo(18, 54, -18, 54, -22, 28); c.bezierCurveTo(-27, 0, -6, -26, 0, -58); c.fill(); });
  tile(Tile.Ring, () => rad([[0, 0], [0.84, 0], [0.9, 1], [0.94, 1], [1, 0]]));
  tile(Tile.Splash, () => { c.lineWidth = 6; for (const [a, l] of [[-1.05, 40], [-0.55, 50], [0, 34], [0.5, 52], [1.1, 38]]) { c.beginPath(); c.moveTo(Math.sin(a) * 12, 34 - Math.cos(a) * 8); c.quadraticCurveTo(Math.sin(a) * l * 0.7, 30 - Math.cos(a) * l * 0.9, Math.sin(a) * l, 34 - Math.cos(a) * l); c.stroke(); } });
  tile(Tile.Crystal, () => { const g = c.createLinearGradient(-22, 0, 22, 0); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.35, 'rgba(255,255,255,.45)'); g.addColorStop(0.7, 'rgba(255,255,255,.75)'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.moveTo(-23, -60); c.lineTo(23, -60); c.bezierCurveTo(15, -30, 8, 10, 1.5, 58); c.lineTo(-1.5, 58); c.bezierCurveTo(-7, 14, -13, -26, -23, -60); c.fill(); });
  tile(Tile.Scrap, () => { c.moveTo(-30, -20); c.lineTo(-8, -40); c.lineTo(22, -30); c.lineTo(34, 4); c.lineTo(10, 38); c.lineTo(-26, 26); c.closePath(); c.fill(); });
  const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
}
/** Tileable noise: r = soft, g = soft and unrelated, b = veins, a = grain. */
export function paintNoise(gl: WebGL2RenderingContext): WebGLTexture {
  const N = 128, d = new Uint8Array(N * N * 4), r = rng(91), lat = [0, 1, 2].map(() => Float32Array.from({ length: 64 * 64 }, () => r()));
  const v = (L: Float32Array, x: number, y: number, p: number) => { const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy), g = (i: number, j: number) => L[(((Y + j) % p) + p) % p * 64 + (((X + i) % p) + p) % p]; return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - w) + (g(0, 1) * (1 - u) + g(1, 1) * u) * w; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 0, b = 0, c = 0, amp = 0.5; for (let o = 0; o < 4; o++) { const p = 4 << o; a += v(lat[0], (x / N) * p, (y / N) * p, p) * amp; b += v(lat[1], (x / N) * p, (y / N) * p, p) * amp; c = Math.max(c, (1 - Math.abs(v(lat[2], (x / N) * p * 1, (y / N) * p, p) * 2 - 1)) ** 5 * (1 - o * 0.18)); amp *= 0.5; } const i = (y * N + x) * 4; d[i] = clamp((a / 0.94 - 0.5) * 1.5 + 0.5) * 255; d[i + 1] = clamp((b / 0.94 - 0.5) * 1.5 + 0.5) * 255; d[i + 2] = c * 255; d[i + 3] = r() * 255; }
  const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return t;
}
