/** Slot Machine: three reels, one word each. A reel spins, then snaps to a stop the moment its word is sung. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule, Word } from '../../core/types';
import { fitCanvas, makeCanvas, shape, type Shape } from '../../core/layout';
import { fontCss } from '../../core/fonts';
import { lineBoost } from '../../core/text';
import { clamp, rng, smooth, spring } from '../../core/anim';
import { mix, rgba } from '../../core/color';
import { drawIcon, iconFor, type Icon } from '../../core/icons';
import { applyLang, blit, drawTight, lastWhere, layTight, raster, setLang, smear, Stack, trackOf, wordBox, type Sprite } from '../wall/kit';
import { SYMBOLS } from './symbols';

/** Something printed on a strip. */
interface Sym { key: string; s?: Shape; em: number; icon?: Icon; size: number; w: number; /** baseline below the middle */ oy: number; tone: 'ink' | 'accent' | 'dim'; pic?: Stack; seen: number }
/** One spin: leaves at `a`, passes `n` symbols at speed `v` (symbols per second) and hits its stop at `s`. */
interface Spin { a: number; s: number; n: number; v: number; ramp: number; at: number; sym: Sym; idle: boolean }
interface Shape9 { t: number; k: number; /** centre x and width of reel 0..2, then icon x, icon y, reel row y, icon width */ g: number[]; first: number; last: number }
const BLUR = [0, 0.17, 0.5], W0 = 34, Z0 = 0.4, WD = W0 * Math.sqrt(1 - Z0 * Z0), IDLE_EVERY = 3.1;

class Slot implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null;
  private reels: Spin[][] = [[], [], [], []]; private forms: Shape9[] = []; private syms = new Map<string, Sym>(); private pool: Sym[] = []; private z = 60; private H = 160; private pitch = 80; private tick = 0; private glow: Sprite | null = null; private bars: Sprite[] = []; private wide = true;
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; setLang(s?.lang ?? ''); this.build(); }
  restyle() { fitCanvas(this.cv, this.env); this.wipe(); this.build(); }
  destroy() { this.syms.forEach(s => s.pic?.close()); this.wipe(); this.cv.remove(); }
  private wipe() { this.glow?.img.close(); this.glow = null; this.bars.forEach(b => b.img.close()); this.bars = []; }
  /** Vertical light and shade of the windows, drawn once and stretched: glass, backing, rail, edge falloff. */
  private paint(acc: string) {
    const H = this.H, bar = (stops: [number, string][]) => raster({ x: 0, y: 0, w: 4, h: H }, 1, c => { const g = c.createLinearGradient(0, 0, 0, H); stops.forEach(([p, k]) => g.addColorStop(p, k)); c.fillStyle = g; c.fillRect(0, 0, 4, H); }), k = 'rgba(0,0,0,';
    this.bars = [bar([[0, rgba(acc, 0)], [0.28, rgba(acc, 0.35)], [0.5, acc], [0.72, rgba(acc, 0.35)], [1, rgba(acc, 0)]]), bar([[0, k + '0)'], [0.3, k + '.46)'], [0.7, k + '.46)'], [1, k + '0)']]), bar([[0, rgba(acc, 0)], [0.5, acc], [1, rgba(acc, 0)]]), bar([[0, k + '1)'], [0.13, k + '.72)'], [0.36, k + '0)'], [0.64, k + '0)'], [0.87, k + '.72)'], [1, k + '1)']])];
  }

  private word(w: Word, size: number, em: number): Sym {
    const key = `w${size.toFixed(1)}|${w.text}`; let q = this.syms.get(key); if (q) return q;
    const s = layTight(this.env, [w], size, 1e6, { track: em }).items[0].s, tall = lineBoost(w.script) > 1;
    q = { key, s, em, size, w: s.w, oy: tall || s.cursive ? (s.asc - s.desc) * 0.36 + size * 0.1 : size * 0.355, tone: 'ink', seen: 0 }; this.syms.set(key, q); return q;
  }
  private sign(icon: Icon, size: number, tone: Sym['tone']): Sym { const key = `i${tone}${size.toFixed(1)}|${icon.id}`; let q = this.syms.get(key); if (!q) this.syms.set(key, (q = { key, icon, em: 0, size, w: size, oy: size / 2, tone, seen: 0 })); return q; }

  private build() {
    this.syms.forEach(s => s.pic?.close()); this.syms.clear(); this.reels = [[], [], [], []]; this.forms = []; this.pool = []; const { env, song } = this; if (!song?.lines.length) return;
    const { w, h } = env, wide = (this.wide = w > h * 1.05), z = (this.z = Math.min(w, h * 1.6) * (wide ? 0.094 : 0.118) * env.scale), tall = Math.max(...song.words.map(x => lineBoost(x.script))), r = rng(song.id);
    this.pitch = z * 1.3 * (1 + (tall - 1) * 0.8); this.H = this.pitch * 2.02; const iw = z * 1.85, gap = z * 0.3, room = wide ? w * 0.94 - iw - gap : w * 0.94, pad = z * 0.3;
    const plan = (n: number, tw: number[], rtl: boolean): number[] => {
      let sum = tw.reduce((a, b) => a + b, 0), ws = tw.map(x => Math.max(z * 1.75, x + pad * 2)); const all = () => ws.reduce((a, b) => a + b, 0);
      if (all() > room) { const k = Math.max(0.58, (room - 2 * pad * n) / sum); ws = tw.map(x => x * k + pad * 2); if (all() > room) { const big = ws.indexOf(Math.max(...ws)), rest = all() - ws[big]; if (room - rest > room * 0.4) ws[big] = room - rest; else { const q = room / all(); ws = ws.map(x => x * q); } } }
      const least = Math.min(room, (n === 1 ? 4.6 : n * 2.7) * z); if (all() < least) { const add = (least - all()) / n; ws = ws.map(x => x + add); } sum = all();
      const full = wide ? sum + gap + iw : sum, x0 = (w - full) / 2; let x = rtl ? x0 + sum : wide ? x0 + iw + gap : x0; const g: number[] = [];
      for (let i = 0; i < 3; i++) { const v = ws[i] ?? 0; g.push(rtl ? x - v / 2 : x + v / 2, v); x += rtl ? -v : v; }
      const ry = wide ? h / 2 : h / 2 + iw * 0.62; g.push(wide ? (rtl ? w - x0 - iw / 2 : x0 + iw / 2) : w / 2, wide ? h / 2 : ry - this.H / 2 - gap - this.H / 2, ry, iw); return g;
    };
    // Strip filler: short words of the same song, so every language spins its own letters.
    const seen = new Set<string>(); for (const x of [...song.words].sort((a, b) => Math.abs(a.text.length - 4) - Math.abs(b.text.length - 4))) { if (seen.has(x.text)) continue; seen.add(x.text); const s = this.word(x, z * 0.92, trackOf([x], -0.02)); if (s.w < z * 3.4 || !this.pool.length) this.pool.push(s); if (this.pool.length >= 9) break; }
    for (let i = this.pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [this.pool[i], this.pool[j]] = [this.pool[j], this.pool[i]]; }

    const add = (reel: number, a: number, s: number, sym: Sym, idle = false) => {
      const e = this.reels[reel], p = e[e.length - 1]; a = Math.max(a, p ? p.s + 0.06 : -1e9); s = Math.max(s, a + 0.08); const T = s - a, ramp = Math.min(0.15, T * 0.4), n = env.reduceMotion ? 1 : Math.max(1, Math.round(12.5 * (T - ramp / 2)));
      e.push({ a, s, n, v: n / (T - ramp / 2), ramp, at: p ? p.at + p.n : reel * 7, sym, idle });
    };
    const calmForm = (t: number, k: number) => { const f = this.forms[this.forms.length - 1]; const g = plan(3, [z * 2.1, z * 2.1, z * 2.1], false); if (!f || f.k) this.forms.push({ t, k, g, first: t, last: Infinity }); };
    /** Reels turning over by themselves through an empty stretch. */
    const idle = (from: number, to: number, end = false) => {
      if (to - from < 1.3) return; calmForm(from, 0); let n = 0;
      for (let t = from; t < to - 1 && n < 60; t += IDLE_EVERY, n++) { const same = end && n === 2, pick = Math.floor(r() * 8); for (let k = 0; k < 4; k++) { const j = (k + 3) % 4, ic = SYMBOLS[same ? 0 : (pick + k * 3) % 8]; add(j, t + k * 0.05, t + 0.62 + k * 0.19, this.sign(ic, z * (j === 3 ? 1.25 : 0.98), j === 3 ? 'accent' : 'dim'), true); } if (same) break; }
    };
    const groups: { ws: Word[]; l: Line }[] = [];
    for (const l of song.lines) {
      // A giant word gets the whole row to itself; the rest go in threes and twos.
      const em = trackOf(l.words, -0.02), runs: Word[][] = [[]]; for (const x of l.words) if (this.width(x, z, em) > room * 0.56) runs.push([x], []); else runs[runs.length - 1].push(x);
      for (const run of runs) { const n = run.length, k = Math.ceil(n / 3); for (let i = 0, from = 0; i < k; i++) { const c = Math.ceil((n - from) / (k - i)); groups.push({ ws: run.slice(from, from + c), l }); from += c; } }
    }
    [2, 5, 7, 6].forEach((q, j) => add(j, -31, -30, this.sign(SYMBOLS[q], z * (j === 3 ? 1.25 : 0.98), j === 3 ? 'accent' : 'dim'), true));
    let done = -1; idle(0.15, groups[0].ws[0].start - 0.9); if (!this.forms.length) calmForm(-9, 0);
    let dull = Math.floor(r() * 8);
    groups.forEach(({ ws, l }, gi) => {
      const g0 = ws[0].start, quiet = g0 - done; if (gi && quiet > 3.2 && song.sync !== 'title') idle(done + 1, g0 - 0.9); const rested = !gi || quiet > 1.1;
      const em = trackOf(ws, -0.02), tw = ws.map(x => this.width(x, z, em)), g = plan(ws.length, tw, l.rtl), lead = rested ? 0.85 : 0.33;
      const prevStop = Math.max(...[0, 1, 2].map(k => this.reels[k][this.reels[k].length - 1]?.s ?? -9)); this.forms.push({ t: Math.min(g0 - 0.06, Math.max(g0 - 0.34, prevStop + 0.16)), k: ws.length, g, first: g0, last: ws[ws.length - 1].start });
      ws.forEach((x, k) => { const p = this.reels[k][this.reels[k].length - 1], hold = p ? p.s + 0.3 : -9, a = Math.min(Math.max(hold, g0 - lead + k * 0.07), x.start - 0.17), size = Math.min(z, (z * (g[k * 2 + 1] - pad * 1.7)) / tw[k]); add(k, a, x.start, this.word(x, size, em)); });
      const withIcon = ws.map(x => ({ x, i: iconFor(x) })).filter(q => q.i); if (!withIcon.length) add(3, g0 - lead, g0, this.sign(SYMBOLS[(dull = (dull + 3) % 8)], z * 1.25, 'accent')); let before = -9;
      withIcon.forEach(({ x, i }, k) => { if (k && x.start - before < 0.3) return; before = x.start; const p = this.reels[3][this.reels[3].length - 1]; add(3, Math.max(k ? x.start - 0.36 : g0 - lead, p ? p.s + 0.12 : -9), x.start, this.sign(i!, z * 1.25, 'accent')); });
      done = ws[ws.length - 1].end;
    });
    idle(done + 1.3, done + 60, true);
  }
  private width(w: Word, size: number, em: number) { return layTight(this.env, [w], size, 1e6, { track: em }).items[0].s.w; }

  private ink(t: Sym['tone']) { const k = this.env.colors; return t === 'ink' ? mix(k.text, k.bright, 0.72) : t === 'accent' ? mix(k.accent, k.bright, 0.12) : mix(k.accent, k.bg, 0.45); }
  private dress(q: Sym, warm = false) {
    if (q.pic) return warm && q.pic.warm(); const res = this.env.dpr, z = this.z, p = z * 0.12; let a: Sprite;
    if (q.s) { const b = wordBox(q.s, p); a = raster(b, res, c => { c.fillStyle = this.ink(q.tone); drawTight(c, q.s!, 0, 0, q.em); }); } else a = raster({ x: -p, y: -q.size - p, w: q.size + p * 2, h: q.size + p * 2 }, res, c => { c.fillStyle = this.ink(q.tone); drawIcon(c, q.icon!, 0, -q.size, q.size); });
    q.pic = new Stack(BLUR, a, l => smear(a, l * z, res)); return true;
  }
  private filler(reel: number, k: number): Sym { let x = Math.imul(k * 374761 + reel * 66826 + 7, 668265263); x = (x ^ (x >>> 13)) >>> 0; if (reel === 3) return this.sign(SYMBOLS[x % 8], this.z * 1.25, 'accent'); const n = this.pool.length; return this.pool[(((k * 4 + reel * 3 + (x % 3)) % n) + n) % n]; }

  private strip(i: number, cx: number, cy: number, w: number, full: number, t: number, dim: number, clipPad: number) {
    if (w < 2) return 0; const e = this.reels[i], { c, z } = this, n = lastWhere(e, x => x.a <= t), ev = e[n], prev = e[n - 1]; let p = i * 7, v = 0;
    if (ev) { const q = t - ev.a; if (t < ev.s) { p = ev.at + (q < ev.ramp ? (ev.v * q * q) / (2 * ev.ramp) - 0.07 * Math.sin((Math.PI * q) / ev.ramp) : ev.v * (q - ev.ramp / 2)); v = ev.v * Math.min(1, q / ev.ramp); } else { const u = t - ev.s, x = Math.exp(-Z0 * W0 * u); p = ev.at + ev.n + (this.env.reduceMotion ? 0 : (ev.v / WD) * x * Math.sin(WD * u) * Math.min(1, 13 / ev.v)); v = ev.v * x * (Math.cos(WD * u) - ((Z0 * W0) / WD) * Math.sin(WD * u)); } }
    const land = ev ? ev.at + ev.n : NaN, from = ev ? ev.at : NaN, pitch = i === 3 ? this.pitch * 1.18 : this.pitch, R = pitch / 0.62, blur = this.env.reduceMotion ? 0 : (Math.abs(v) * pitch) / z / 36, busy = clamp(Math.abs(v) / 6);
    c.save(); c.beginPath(); c.rect(cx - w / 2 + clipPad, cy - this.H / 2, w - clipPad * 2, this.H); c.clip(); c.globalCompositeOperation = 'lighter';
    for (let k = Math.floor(p - 1.6); k <= p + 1.7; k++) {
      const d = p - k, q = k === land ? ev.sym : k === from && prev ? prev.sym : this.filler(i, k), th = d * 0.62; if (Math.abs(th) > 1.45) continue; const main = k === land || (k === from && !!prev);
      this.dress(q); q.seen = this.tick; const fit = main ? 1 : Math.min(1, (full - z * 0.34) / q.w), near = 1 - smooth(Math.abs(d));
      // Neighbours stay a hint of the strip; only the word on the line is meant to be read.
      const al = dim * (0.22 + 0.78 * Math.max(near, busy * 0.62)) * (main || busy > 0.02 ? 1 : 0.8 + 0.2 * near);
      c.save(); c.translate(cx, cy + R * Math.sin(th)); c.scale(fit, fit * Math.cos(th)); q.pic!.drawAt(c, blur, -q.w / 2, q.oy, al); c.restore();
    }
    c.restore(); return ev && t >= ev.s && !ev.idle ? Math.exp(-(t - ev.s) * 7) : 0;
  }

  frame(f: Frame) {
    const { c, env, z, H } = this, t = f.t; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h); if (!this.forms.length) return; applyLang(c); this.tick++;
    // Reel widths glide from one group of words to the next.
    const F = this.forms, n = Math.max(0, lastWhere(F, x => x.t <= t)); let base = Math.max(0, n - 5); const g = [...F[base].g]; for (let k = base + 1; k <= n; k++) { const s = env.reduceMotion ? 1 : spring(t - F[k].t, 250, 28); for (let i = 0; i < g.length; i++) g[i] += (F[k].g[i] - F[k - 1].g[i]) * s; }
    const cur = F[n], ry = g[8], iw = g[9], end = this.song!.words[this.song!.words.length - 1].end, tired = 1 - 0.5 * smooth((t - end - 12) / 8), k = env.colors, acc = mix(k.accent, k.bright, 0.15), flash = [0, 0, 0, 0], sep = Math.max(1, z * 0.011);
    for (let i = 0; i < 3; i++) flash[i] = this.strip(i, g[i * 2], ry, g[i * 2 + 1], Math.max(cur.g[i * 2 + 1], n && !cur.g[i * 2 + 1] ? F[n - 1].g[i * 2 + 1] : 0, z), t, tired, sep); flash[3] = this.strip(3, g[6], g[7], iw, iw, t, tired, sep);
    const boxes: [number, number, number, number, number][] = [0, 1, 2].filter(i => g[i * 2 + 1] > 2).map(i => [g[i * 2] - g[i * 2 + 1] / 2, ry - H / 2, g[i * 2 + 1], H, flash[i]]); boxes.push([g[6] - iw / 2, g[7] - H / 2, iw, H, flash[3]]);
    if (!this.bars.length) this.paint(acc); const [glass, back, , fade] = this.bars, bar = (q: Sprite, x: number, y: number, w: number) => c.drawImage(q.img, x, y, w, H);
    // Strips curve away into the dark at the top and bottom of the window.
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; for (const [x, y, w] of boxes) c.drawImage(fade.img, x - 1, y - 1, w + 2, H + 2);
    c.globalCompositeOperation = 'destination-over'; const pulse = env.reduceMotion ? 0 : f.beat.pulse;
    for (const [x, y, w, , fl] of boxes) { c.globalAlpha = tired * (0.09 + 0.02 * pulse + fl * 0.3); bar(glass, x + sep, y, Math.max(0, w - sep * 2)); c.globalAlpha = 1; bar(back, x, y, w); }
    c.globalCompositeOperation = 'source-over'; this.rails(boxes, sep, tired, pulse); this.payline(boxes, cur, t, acc, tired, ry);
    c.globalAlpha = 1; this.prepare(t);
  }
  private rails(boxes: [number, number, number, number, number][], sep: number, tired: number, pulse: number) {
    const c = this.c; for (const [x, y, w, h, fl] of boxes) { c.globalAlpha = tired * Math.min(1, 0.42 + pulse * 0.14 + fl * 0.6); for (const X of [x, x + w]) c.drawImage(this.bars[2].img, X - sep / 2, y, sep, h); }
  }
  /** Markers either side of the line; they click inward on every stop, and a light runs across when the row is complete. */
  private payline(boxes: [number, number, number, number, number][], cur: Shape9, t: number, acc: string, tired: number, ry: number) {
    const { c, z, env } = this, words = boxes.slice(0, -1); if (!words.length) return; const x0 = Math.min(...words.map(b => b[0])), x1 = Math.max(...words.map(b => b[0] + b[2])), hit = Math.max(...words.map(b => b[4])), m = z * 0.13, inn = z * 0.07 * hit;
    c.globalAlpha = tired * (0.55 + 0.45 * hit); c.fillStyle = acc; for (const [x, d] of [[x0, 1], [x1, -1]]) { const X = x + d * (inn - z * 0.02) - d * m * 0.2; c.beginPath(); c.moveTo(X, ry - m * 0.72); c.lineTo(X + d * m, ry); c.lineTo(X, ry + m * 0.72); c.closePath(); c.fill(); }
    if (!cur.k || env.reduceMotion) return; const p = (t - cur.last - 0.05) / 0.62; if (p <= 0 || p >= 1) return;
    this.glow ??= raster({ x: -1, y: -1, w: 2, h: 2 }, 64, k => { const g = k.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, rgba(env.colors.bright, 0.9)); g.addColorStop(0.2, rgba(acc, 0.5)); g.addColorStop(1, rgba(acc, 0)); k.fillStyle = g; k.fillRect(-1, -1, 2, 2); });
    const rtl = cur.g[0] > cur.g[2] && cur.k > 1, e = 1 - (1 - p) ** 2, x = rtl ? x1 - (x1 - x0) * e : x0 + (x1 - x0) * e, a = Math.sin(Math.PI * p); c.save(); c.beginPath(); c.rect(x0, ry - this.H / 2, x1 - x0, this.H); c.clip(); c.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1]) { c.save(); c.globalAlpha = a * 0.75; c.translate(x, ry + s * this.H * 0.43); c.scale(z * 2.6, z * 0.05); blit(c, this.glow, 0, 0); c.restore(); } c.restore();
  }
  /** Make strips ahead of time, one symbol per frame, and forget the ones long gone. */
  private prepare(t: number) {
    for (const q of this.pool) if (this.dress(q, true)) { q.seen = this.tick; return; }
    for (const e of this.reels) { const n = lastWhere(e, x => x.a <= t); for (let k = n + 1; k < Math.min(e.length, n + 4); k++) if (this.dress(e[k].sym, true)) { e[k].sym.seen = this.tick; return; } }
    if (this.tick % 240 === 0) this.syms.forEach(q => { if (q.pic && this.tick - q.seen > 2400 && !this.pool.includes(q)) { q.pic.close(); q.pic = undefined; } });
  }
}
export default { create: (h, e) => new Slot(h, e) } satisfies ThemeModule;
