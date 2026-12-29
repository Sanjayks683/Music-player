/** Butter: one short phrase at a time. Words glide in soft and settle sharp, a warm light passes through each as it is sung. */
import type { Env, Frame, Song, ThemeInstance, ThemeModule, Word } from '../../core/types';
import { fitCanvas, makeCanvas, shape, type Shape } from '../../core/layout';
import { fontCss } from '../../core/fonts';
import { clamp, noise, outQuint, prog, smooth, spring } from '../../core/anim';
import { mix, rgba } from '../../core/color';
import { drawIcon, iconFor, type Icon } from '../../core/icons';
import { applyLang, blit, boostOf, Budget, drawTight, lastWhere, phrases, raster, setLang, soften, Stack, trackOf, wordBox, wrap, type Sprite } from '../wall/kit';

const GOLD = '#f0b429', SOFT = [0, 0.3, 1], ICON = 1.08, ICON_GAP = 0.2;
interface Tok { w: Word; s: Shape; x: number; row: number; icon: Icon | null; /** left edge of the icon relative to the word */ ix: number; em: number; /** centre of everything up to and including this word */ mid: number; pic?: Stack; ipic?: Stack }
interface Phrase { toks: Tok[]; rows: number; w: number; lh: number; size: number; rtl: boolean; mids: number[] }
interface Slot { words: Word[]; start: number; out: number; /** how much the next phrase has to push this one out of its way, 0..1 */ hurry: number; laid?: Phrase }

class Butter implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private slots: Slot[] = []; private budget = new Budget(2); private flare: Sprite | null = null; private ink = '#fff'; private wt = 600;
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.cv.style.willChange = 'transform'; this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; setLang(s?.lang ?? ''); this.build(); }
  restyle() { fitCanvas(this.cv, this.env); const k = this.env.colors; this.ink = mix(k.text, k.bright, 0.72); this.wt = this.env.font.weight - 90; this.flare?.img.close(); this.flare = null; this.build(); }
  destroy() { this.slots.forEach(s => this.free(s)); this.flare?.img.close(); this.cv.remove(); }
  private free(s: Slot) { s.laid?.toks.forEach(k => { k.pic?.close(); k.ipic?.close(); }); s.laid = undefined; }

  private get size() { const { w, h, scale, preview } = this.env, wide = w > h; return Math.min(w, h * 1.6) * (wide ? 0.09 : 0.112) * scale * (preview ? 1.1 : 1); }
  private build() {
    this.slots.forEach(s => this.free(s)); this.slots = []; const { env, song } = this; if (!song) return;
    const size = this.size, font = fontCss(env, size, this.wt), wide = env.w > env.h, col = env.w * (wide ? 0.84 : 0.88), cap = col * (wide ? 1.72 : 3.1), sp = size * 0.26;
    for (const l of song.lines) for (const ws of phrases(l.words, w => shape(w.text, font, size).w + (w.space ? sp : 0) + (iconFor(w) ? size * (ICON + ICON_GAP) : 0), cap, l.words.some(w => !w.space && w.i < l.words.length - 1) ? 12 : 7)) this.slots.push({ words: ws, start: ws[0].start, out: 0, hurry: 0 });
    this.slots.forEach((s, i) => { const n = this.slots[i + 1], lw = s.words[s.words.length - 1]; s.out = n && (n.start - lw.end < 2.2 || song.sync === 'title') ? Math.max(lw.start + 0.2, n.start - 0.27) : lw.end + 1.15; s.hurry = n ? smooth((s.out + 0.5 - n.start) / 0.35) : 0; });
  }
  private lay(s: Slot): Phrase {
    if (s.laid) return s.laid; const { env } = this, wide = env.w > env.h, em = trackOf(s.words, -0.02), rtl = this.song!.lines[s.words[0].line].rtl;
    const b = wrap(env, s.words, this.size, env.w * (wide ? 0.84 : 0.88), { rtl, align: 'center', weight: this.wt, track: em, oneRow: env.w * (wide ? 0.75 : 0.88), maxRows: wide ? 2 : 4, minScale: 0.55, leadEm: w => (iconFor(w) ? ICON + ICON_GAP : 0) });
    const is = ICON * b.size, toks: Tok[] = b.items.map(it => ({ w: it.word, s: it.s, x: it.x, row: it.row, icon: it.lead ? iconFor(it.word) : null, ix: rtl ? it.s.w + it.lead - is : -it.lead, em, mid: 0 }));
    // Track where the middle of the row lies after each word, so the row can stay centred on what has arrived.
    b.rows.forEach(r => { let lo = Infinity, hi = -Infinity; for (let i = r.from; i < r.to; i++) { const k = toks[i]; lo = Math.min(lo, k.x + (k.icon ? Math.min(0, k.ix) : 0)); hi = Math.max(hi, k.x + Math.max(k.s.w, k.icon ? k.ix + is : 0)); k.mid = (lo + hi) / 2; } });
    return (s.laid = { toks, rows: b.rows.length, w: b.w, lh: b.size * 1.13 * boostOf(s.words), size: b.size, rtl, mids: b.rows.map(r => toks[r.to - 1].mid) });
  }
  private dress(k: Tok, size: number, warm = false) {
    if (!k.pic) { const res = this.env.dpr, a = raster(wordBox(k.s, size * 0.22), res, c => { c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = size * 0.11 * res; c.fillStyle = this.ink; drawTight(c, k.s, 0, 0, k.em); }); k.pic = new Stack(SOFT, a, b => soften(a, size * b * 0.085, res)); return true; }
    if (k.icon && !k.ipic) { const res = this.env.dpr, n = ICON * size, p = size * 0.22, a = raster({ x: -n / 2 - p, y: -n / 2 - p, w: n + p * 2, h: n + p * 2 }, res, c => { c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = size * 0.11 * res; c.fillStyle = this.ink; drawIcon(c, k.icon!, -n / 2, -n / 2, n); }); k.ipic = new Stack(SOFT, a, b => soften(a, size * b * 0.085, res)); return true; }
    return warm && (k.pic.warm() || !!k.ipic?.warm());
  }

  private phrase(s: Slot, f: Frame, prev?: Slot, next?: Slot) {
    const { c, env } = this, P = this.lay(s), z = P.size, t = f.t, calm = env.reduceMotion, dir = P.rtl ? -1 : 1;
    const slide = (from: number) => (calm ? 1 : spring(t - from + 0.05, 66, 16.2)), arrive = (w: Word) => w.start - 0.13;
    let left = calm ? 0 : -dir * z * 0.075 * Math.min(8, Math.max(0, t - s.start)), top = 0;
    // Hand-over: the new phrase rises from just below the old one and carries it up and away, so the two never share a spot.
    const step = (a: Phrase, b: Phrase, h: number) => z * 0.55 + (((a.rows + 1) / 2) * Math.max(a.lh, b.lh) - z * 0.35) * h; top += (prev ? step(this.lay(prev), P, prev.hurry) : z * 0.55) * (1 - slide(arrive(s.words[0]) - 0.03));
    if (next && t > next.start - 0.2 && !calm) top -= step(P, this.lay(next), s.hurry) * slide(arrive(next.words[0]) - 0.03) * s.hurry;
    // Rows make room for each other the same way words do.
    const shift: number[] = []; for (let r = 0; r < P.rows; r++) shift.push(0);
    for (let i = 0; i < P.toks.length; i++) { const k = P.toks[i], p = P.toks[i - 1]; if (!p || p.row !== k.row) { shift[k.row] = P.mids[k.row] - k.mid; if (k.row) top -= (P.lh / 2) * slide(arrive(k.w)); } else shift[k.row] -= (k.mid - p.mid) * slide(arrive(k.w)); }
    const mx = env.w * 0.05, x0 = clamp(env.w / 2 - P.w / 2 + left, mx, Math.max(mx, env.w - mx - P.w)), y0 = env.h / 2 + z * 0.33 + top;
    // Words the light is on go down first: the light tints whatever is already there, so nothing else may be.
    for (const lit of [true, false]) P.toks.forEach((k, i) => {
      if (this.lit(k, t) !== lit) return; const at = arrive(k.w), age = t - at; if (age <= 0) return;
      const e = outQuint(age / 0.95), o = 1 - e, q = clamp((t - s.out - Math.min(0.022 * i, 0.12)) / 0.46); if (q >= 1) return; const gone = q * q * (1.6 - 0.6 * q);
      this.dress(k, z); this.dress(k, z);
      const al = smooth(age / 0.17) * (1 - smooth((q - 0.02) / 0.68)), blur = Math.max(clamp(o * 1.25) ** 1.25, clamp(q * 1.5)), sway = calm ? 0 : 1;
      let x = x0 + k.x + shift[k.row], y = y0 + k.row * P.lh;
      if (!calm) { x += dir * (o * z * 1.0 - gone * z * 2.1); y += o * z * 0.09 - gone * z * 0.5 + noise(f.now * 0.23, k.w.gi * 3.7) * z * 0.014; }
      const span0 = Math.min(0, k.icon ? k.ix : 0), span1 = Math.max(k.s.w, k.icon ? k.ix + ICON * z : 0), mid = (span0 + span1) / 2, rot = sway * (dir * (o * 0.085 - gone * 0.05) + noise(f.now * 0.17, k.w.gi * 1.9 + 40) * 0.0075), lean = sway * dir * (-0.24 * o + 0.12 * gone);
      c.save(); c.translate(x + mid, y - z * 0.3); c.rotate(rot); c.transform(1, 0, lean, 1, 0, 0); c.scale(1 + 0.05 * o * sway, 1 + 0.05 * o * sway); c.translate(-mid, z * 0.3);
      k.pic!.drawAt(c, blur, 0, 0, al);
      if (k.ipic) { const g = calm ? 1 : spring(t - at - 0.03, 330, 19), n = ICON * z; c.save(); c.translate(k.ix + n / 2, -z * 0.36); c.scale(0.45 + 0.55 * g, 0.45 + 0.55 * g); c.rotate((1 - g) * -0.25 * dir); k.ipic.drawAt(c, blur, 0, 0, al * clamp(g * 1.6)); c.restore(); }
      this.light(k, z, t, span0, span1, dir); c.restore();
    });
    c.globalAlpha = 1;
  }
  private lit(k: Tok, t: number) { return (t - k.w.start + 0.03) / clamp(k.w.end - k.w.start, 0.26, 1.15) <= 1.02; }
  /** Warm band running through the word in singing direction: white behind it, waiting letters dimmer ahead of it. */
  private light(k: Tok, z: number, t: number, a: number, b: number, dir: number) {
    const D = clamp(k.w.end - k.w.start, 0.26, 1.15), L = z * 0.62, p = (t - k.w.start + 0.03) / D, len = b - a + L * 2.1; if (!this.lit(k, t)) return;
    const c = this.c, head = clamp(p) * len - L * 0.35, at = (d: number) => (dir > 0 ? a + d : b - d), top = -Math.max(k.s.asc, k.icon ? z * 0.9 : 0) - z * 0.09, h = k.s.desc + z * 0.09 - top, pad = z * 0.12; c.globalAlpha = 1;
    if (head < b - a) { const g = c.createLinearGradient(at(head), 0, at(head + L * 0.75), 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.72)'); c.globalCompositeOperation = 'destination-out'; c.fillStyle = g; c.fillRect(a - pad, top, b - a + pad * 2, h); }
    const g = c.createLinearGradient(at(head - L * 1.75), 0, at(head + L * 0.9), 0), full = rgba(GOLD, 1); g.addColorStop(0, rgba(GOLD, 0)); g.addColorStop(0.32, rgba(GOLD, 0.35)); g.addColorStop(0.56, full); g.addColorStop(0.72, full); g.addColorStop(1, rgba(GOLD, 0.35));
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = g; c.fillRect(a - pad, top, b - a + pad * 2, h); c.globalCompositeOperation = 'source-over';
  }
  /** Between phrases only the light itself keeps passing. */
  private streak(f: Frame, amount: number) {
    const { c, env } = this, W = Math.min(env.w, env.h * 1.6) * 0.62;
    this.flare ??= raster({ x: -1, y: -0.1, w: 2, h: 0.2 }, 160, k => { const draw = (sy: number, a: number) => { const g = k.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, rgba('#fff1cf', a)); g.addColorStop(0.12, rgba(GOLD, a * 0.7)); g.addColorStop(0.5, rgba(GOLD, a * 0.16)); g.addColorStop(1, rgba(GOLD, 0)); k.save(); k.scale(1, sy); k.fillStyle = g; k.fillRect(-1, -1, 2, 2); k.restore(); }; k.globalCompositeOperation = 'lighter'; draw(0.095, 0.34); draw(0.012, 0.8); });
    const per = 5.2, p = env.reduceMotion ? 0.5 : (f.now % per) / per, x = env.w * (-0.1 + 1.2 * p), a = amount * Math.sin(Math.PI * p) ** 0.8 * (0.5 + 0.2 * f.beat.level); if (a < 0.01) return;
    c.save(); c.globalAlpha = a; c.globalCompositeOperation = 'lighter'; c.translate(x, env.h * 0.5 + (env.reduceMotion ? 0 : noise(f.now * 0.1, 9) * env.h * 0.05)); c.scale(W / 2, W / 2); blit(c, this.flare, 0, 0); c.restore();
  }

  frame(f: Frame) {
    const { c, env } = this, S = this.slots, t = f.t; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h); if (!S.length) return; applyLang(c); this.budget.frame();
    const i = lastWhere(S, s => s.start - 0.14 <= t);
    for (let k = i; k >= Math.max(0, i - 2); k--) if (t < S[k].out + 0.66) this.phrase(S[k], f, S[k - 1], S[k + 1]); else if (S[k].laid) this.free(S[k]);
    // Get the next phrase ready a little at a time.
    const next = S[i + 1]; if (next && next.start - t < 6) { const P = this.lay(next); for (const k of P.toks) while (this.budget.left > 0 && this.dress(k, P.size, true)) this.budget.take(); }
    for (let k = 0; k < S.length; k++) if (S[k].laid && (k < i - 2 || k > i + 2)) this.free(S[k]);
    const since = i < 0 ? 9 : t - S[i].out - 0.4, until = next ? next.start - t : Infinity, quiet = smooth(prog(since, 0, 1.2)) * smooth(prog(until, 0.2, 1)) * (next ? 1 : 1 - smooth(prog(since, 10, 16))); if (quiet > 0.01) this.streak(f, quiet);
    const n = env.reduceMotion ? 0 : 1, ry = n * noise(f.now * 0.11, 1) * 8, rx = n * noise(f.now * 0.09, 5) * 5, rz = n * noise(f.now * 0.07, 8) * 0.9;
    this.cv.style.transform = n ? `perspective(${Math.round(env.w * 1.15)}px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg)` : 'none';
  }
}
export default { create: (h, e) => new Butter(h, e) } satisfies ThemeModule;
