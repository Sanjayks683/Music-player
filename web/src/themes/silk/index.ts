/** Silk: the line hangs still, far out of focus, and a lens finds each word at the moment it is sung. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule, Word } from '../../core/types';
import { fitCanvas, makeCanvas, type Shape } from '../../core/layout';
import { clamp, lerp, noise, prog, rng, smooth, spring } from '../../core/anim';
import { hex, mix, rgb, rgba } from '../../core/color';
import { applyLang, blit, boostOf, Budget, defocus, drawTight, lastWhere, raster, setLang, soften, trackOf, wordBox, wrap, type Pair, type Sprite } from '../wall/kit';

/** Blur-disc radius in ems. */
const FOCUS = [0, 0.028, 0.075, 0.17, 0.33], FAR = 0.33;
interface Tok { w: Word; s: Shape; x: number; y: number; em: number; far: number; seed: number; ink?: Sprite; /** one per FOCUS step, each holding the warm and the cool half of the light; together they make the text colour */ at: (Pair | undefined)[]; bloom?: Sprite }
interface Sheet { line: Line; show: number; ready: number; out: number; gone: number; toks?: Tok[]; x: number; y: number; size: number }

class Silk implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private sheets: Sheet[] = []; private budget = new Budget(1);
  private warm = '#fff'; private cool = '#fff'; private halo = '#fff'; private lamp: Sprite[] = []; private lights: { x: number; y: number; r: number; k: number; s: number }[] = [];
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; const r = rng(41); this.lights = Array.from({ length: env.preview ? 7 : 15 }, (_, i) => ({ x: r(), y: r(), r: 0.022 + 0.075 * r() ** 2, k: i % 3, s: r() })); this.restyle(); }
  setSong(s: Song | null) { this.song = s; setLang(s?.lang ?? ''); this.build(); }
  restyle() {
    fitCanvas(this.cv, this.env); const k = this.env.colors, [r, g, b] = rgb(mix(k.text, k.bright, 0.78)); this.warm = hex([r, g * 0.42, b * 0.08]); this.cool = hex([0, g - Math.round(g * 0.42), b - Math.round(b * 0.08)]); this.halo = mix(k.accent, k.bright, 0.45);
    this.lamp.forEach(s => s.img.close()); this.lamp = [k.accent, mix(k.text, k.accent, 0.5), k.swatches[1] ?? k.accent].map(q => raster({ x: -1, y: -1, w: 2, h: 2 }, 72, c => { const f = c.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0, rgba(q, 0.42)); f.addColorStop(0.7, rgba(q, 0.55)); f.addColorStop(0.86, rgba(q, 0.85)); f.addColorStop(0.94, rgba(q, 0.42)); f.addColorStop(1, rgba(q, 0)); c.fillStyle = f; c.fillRect(-1, -1, 2, 2); }));
    this.build();
  }
  destroy() { this.sheets.forEach(s => this.free(s)); this.lamp.forEach(s => s.img.close()); this.cv.remove(); }
  private free(s: Sheet) { s.toks?.forEach(k => { k.ink?.img.close(); k.at.forEach(p => p?.img.close()); k.bloom?.img.close(); }); s.toks = undefined; }

  private build() {
    this.sheets.forEach(s => this.free(s)); const L = this.song?.lines ?? [], title = this.song?.sync === 'title';
    this.sheets = L.map((line, i) => {
      const p = L[i - 1], n = L[i + 1], quiet = p && !title ? line.start - p.end : title && p ? 1 : 9, show = quiet > 2.6 ? line.start - 2.4 : Math.max(line.start - 0.72, p ? p.start + 0.15 : -9), lw = line.words[line.words.length - 1];
      const out = n && (n.start - line.end <= 2.6 || title) ? Math.max(Math.min(lw.start + 0.4, n.start), n.start - 0.66) : line.end + 1.1, gone = out + (n && n.start - out < 1.4 ? 0.78 : 1.7);
      return { line, show, ready: quiet > 2.6 ? line.start - 0.9 : Math.min(line.start - 0.05, show + 0.75), out, gone, x: 0, y: 0, size: 0 };
    });
  }
  private lay(s: Sheet): Tok[] {
    if (s.toks) return s.toks; const { env } = this, { w, h } = env, wide = w > h, em = trackOf(s.line.words, -0.016), size = Math.min(w, h * 1.6) * (wide ? 0.076 : 0.1) * env.scale * (env.preview ? 1.12 : 1);
    const lh = (z: number) => z * 1.25 * boostOf(s.line), rows = Math.max(1, Math.floor((h * 0.86) / lh(size))), b = wrap(env, s.line.words, size, w * (wide ? 0.76 : 0.86), { rtl: s.line.rtl, weight: 500, track: em, maxRows: Math.min(rows, wide ? 4 : 7), minScale: 0.6, oneRow: w * (wide ? 0.7 : 0.86) }), H = lh(b.size), r = rng(s.line.i * 31 + 5);
    s.size = b.size; s.x = (w - b.w) / 2; s.y = h / 2 - ((b.rows.length - 1) * H) / 2 + b.size * 0.34;
    return (s.toks = b.items.map(it => ({ w: it.word, s: it.s, x: it.x, y: it.row * H, em, at: [], far: 0.74 + 0.26 * r(), seed: r() * 90 })));
  }
  private step(k: Tok, z: number, i: number): Pair {
    const res = this.env.dpr; k.ink ??= raster(wordBox(k.s, z * 0.08), res, c => { c.fillStyle = '#fff'; drawTight(c, k.s, 0, 0, k.em); });
    return (k.at[i] ??= defocus(k.ink, FOCUS[i] * z, res, this.warm, this.cool, i ? 1.1 : 1));
  }
  /** Make one missing picture for this word, blurriest first; false when it has them all. */
  private dress(k: Tok, z: number): boolean {
    for (let i = FOCUS.length - 1; i >= 0; i--) if (!k.at[i]) { this.step(k, z, i); return true; }
    if (!k.bloom) { this.glow(k, z); return true; } return false;
  }
  private glow(k: Tok, z: number) { const a = raster(wordBox(k.s, z * 0.08), this.env.dpr * 0.5, c => { c.fillStyle = this.halo; drawTight(c, k.s, 0, 0, k.em); }); k.bloom = soften(a, z * 0.13, this.env.dpr); a.img.close(); return k.bloom; }
  /** One half of the light (0 warm, 1 cool) with a blur disc of `b` ems, blended between the two nearest steps. */
  private ray(k: Tok, z: number, half: number, b: number, x: number, alpha: number) {
    const n = FOCUS.length - 1; let i = 0; while (i < n - 1 && b > FOCUS[i + 1]) i++; const p = clamp((b - FOCUS[i]) / (FOCUS[i + 1] - FOCUS[i]));
    for (const [j, a] of [[i, 1 - p], [i + 1, p]]) if (a > 0.004) { const q = this.step(k, z, j); this.c.globalAlpha = alpha * a; this.c.drawImage(q.img, half * q.pw, 0, q.pw, q.ph, x + q.x, q.y, q.w, q.h); }
  }

  private sheet(s: Sheet, f: Frame) {
    const { c, env } = this, toks = this.lay(s), z = s.size, t = f.t, calm = env.reduceMotion, inn = smooth(prog(t, s.show, s.ready)), q = prog(t, s.out, s.gone), melt = q * q * (3 - 2 * q), fade = 1 - smooth((q - 0.25) / 0.75), cx = env.w / 2 - s.x, half = env.w / 2;
    for (const k of toks) {
      const pull = calm ? 0.1 : 0.21, a = t - k.w.start + pull, late = Math.min(1, k.far * (calm ? 1 : 1 + 0.07 * noise(f.now * 0.5, k.seed)));
      // The lens runs a hair past the sharp point and comes back. Warm light arrives a moment before cool light.
      const r1 = 1 - spring(a, 205, calm ? 29 : 19.5), r2 = 1 - spring(a - (calm ? 0 : 0.028), 205, calm ? 29 : 19.5); let b1 = Math.abs(r1) * late, b2 = Math.abs(r2) * late;
      const sung = clamp(1 - r1), lit = lerp(0.55, 1, smooth(sung)) * inn * fade; if (melt > 0) { b1 = Math.max(b1, melt * 0.94); b2 = Math.max(b2, melt); } if (lit < 0.004) continue;
      const split = calm ? 0 : (4 * Math.max(0, r1) * (1 - Math.max(0, r1)) * 0.6 + (r1 < 0 ? -r1 * 2 : 0) + 4 * melt * (1 - melt) * 0.35) * z * 0.05, side = clamp((k.x + k.s.w / 2 - cx) / half, -1, 1), dx = split * (side * 0.8 + (side < 0 ? -0.45 : 0.45)), grow = 1 + 0.03 * Math.max(b1 * (melt > 0 ? 1 : 0.7), 0) * (calm ? 0 : 1);
      c.save(); c.translate(s.x + k.x + k.s.w / 2, s.y + k.y - z * 0.33); c.scale(grow, grow); c.translate(-k.s.w / 2, z * 0.33); c.globalCompositeOperation = 'lighter';
      const since = t - k.w.start - 0.01; if (since > -0.08 && !melt) { const glow = smooth((since + 0.08) / 0.12) * Math.exp(-Math.max(0, since) * 2.5) * (0.62 + 0.15 * f.beat.pulse); if (glow > 0.01) { const g = k.bloom ?? this.glow(k, z); c.globalAlpha = glow * inn; blit(c, g, 0, 0); } }
      this.ray(k, z, 0, b1 * FAR, dx, lit); this.ray(k, z, 1, b2 * FAR, -dx, lit); c.restore();
    }
  }
  /** Far lights, thrown completely out of focus. They come forward when the singing stops. */
  private distance(f: Frame, quiet: number) {
    const { c, env } = this, u = Math.min(env.w, env.h * 1.6), T = env.reduceMotion ? 0 : f.now; c.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      const y = (((l.y - T * (0.0035 + l.s * 0.004)) % 1.3) + 1.3) % 1.3 - 0.15, x = l.x * 1.1 - 0.05 + 0.03 * noise(T * 0.05, l.s * 50), r = u * l.r * (1 + 0.08 * noise(T * 0.2, l.s * 20)), tw = 0.6 + 0.4 * noise(T * 0.16, l.s * 70);
      c.globalAlpha = clamp((0.045 + 0.09 * quiet) * tw * (1 + 0.35 * f.beat.bass) * smooth((y + 0.15) / 0.15) * smooth((1.15 - y) / 0.15)); const p = this.lamp[l.k]; c.drawImage(p.img, x * env.w - r, y * env.h - r, r * 2, r * 2);
    }
    c.globalCompositeOperation = 'source-over';
  }

  frame(f: Frame) {
    const { c, env } = this, S = this.sheets, t = f.t; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h); if (!S.length) return; applyLang(c); this.budget.frame();
    const i = lastWhere(S, s => s.show <= t), now = S[i], next = S[i + 1], quiet = smooth(prog(t, now ? now.out + 0.3 : -99, now ? now.out + 2 : -98)) * (next ? 1 - smooth(prog(t, next.show, next.line.start)) : 1);
    if (!env.reduceMotion) { const k = 1 + 0.007 * Math.sin(f.now * 0.42); c.translate(env.w / 2 + noise(f.now * 0.06, 3) * env.w * 0.006, env.h / 2 + noise(f.now * 0.05, 8) * env.h * 0.008); c.scale(k, k); c.translate(-env.w / 2, -env.h / 2); }
    this.distance(f, quiet);
    for (let k = Math.max(0, i - 2); k <= i; k++) if (t < S[k].gone) this.sheet(S[k], f);
    // Pictures for the words ahead, one per frame: this line first, then the next.
    for (const s of [now, next]) if (s && t < s.out && s.show - t < 8) { let done = false; for (const k of this.lay(s)) if (k.w.start > t - 0.1 && this.dress(k, s.size)) { done = true; break; } if (done) break; }
    for (let k = 0; k < S.length; k++) if (S[k].toks && (k < i - 1 && t > S[k].gone || k > i + 1)) this.free(S[k]);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
}
export default { create: (h, e) => new Silk(h, e) } satisfies ThemeModule;
