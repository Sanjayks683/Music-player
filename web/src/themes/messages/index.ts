/** The song as a chat: a bubble for every line, now and then a place card, dots while nobody sings. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { fitCanvas, makeCanvas, shape, drawWord, type Ctx } from '../../core/layout';
import { fontCss } from '../../core/fonts';
import { clamp, lerp, outCubic, prog, rng, smooth, spring } from '../../core/anim';
import { LineText, label, rr, sprite, timeText, todayText } from './kit';
import { mapArt, type MapArt } from './mapart';

const IN = '#262629', OUT = '#0a80ff', GREY = '#98989f';
const ENTER = 0.1; // a bubble starts rising this long before its line is sung
interface Item { line: Line; text: LineText; mine: boolean; card: number; art: MapArt | null; w: number; h: number; gap: number; enter: number; done: number; emph: number; sp: OffscreenCanvas | null; spTail: number }
const PAD = 0.86, MARGIN = 1.1; // em: text inset, spare room around cached bubbles

class Messages implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private items = new Map<number, Item>(); private mine: boolean[] = []; private cards: number[] = [];
  private s = 40; private col = 800; private x0 = 0; private anchor = 600; private r = 50; private bh = 100; private fade: CanvasGradient | null = null; private scratch = new OffscreenCanvas(8, 8); private sc = this.scratch.getContext('2d')!;
  private stamp: [string, string] = ['', '']; private stampAt = -1; private ys: number[] = []; private vs: number[] = [];
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) {
    this.song = s; this.items.clear(); this.mine = []; this.cards = []; if (!s) return;
    // Who is talking (runs of one to four lines) and which lines arrive as place cards. Same every time for one song.
    const R = rng(s.title + '|' + s.artist), title = s.sync === 'title'; let me = R() < 0.5, left = 1 + Math.floor(R() * 3), nextCard = 2 + Math.floor(R() * 3), nth = Math.floor(R() * 3);
    s.lines.forEach((l, i) => {
      if (title) { this.mine.push(i % 2 === 1); this.cards.push(i % 5 === 3 ? nth++ : -1); return; }
      if (left-- <= 0) { me = !me; left = Math.floor(R() * R() * 4.2); }
      const len = l.text.length, card = i === nextCard && l.words.length > 1 && len < 60; if (i === nextCard) nextCard += card ? 5 + Math.floor(R() * 5) : 1;
      this.cards.push(card ? nth++ : -1); if (card) { me = false; left = 0; } this.mine.push(card ? false : me);
    });
  }
  restyle() {
    const { env } = this, { w, h } = env; fitCanvas(this.cv, env); this.items.clear();
    this.s = Math.min(w * 0.042, h * 0.0465) * env.scale * (env.preview ? 1.5 : 1); this.col = Math.min(w * 0.92, this.s * 22.5); this.x0 = (w - this.col) / 2; this.anchor = h * 0.745; this.bh = this.s * 2.5; this.r = this.s * 1.25;
    const g = this.c.createLinearGradient(0, h * 0.015, 0, h * 0.145); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,.82)'); g.addColorStop(1, 'rgba(0,0,0,0)'); this.fade = g; this.stampAt = -1;
  }
  private item(i: number): Item {
    let it = this.items.get(i); if (it) return it; const { env, s } = this, l = this.song!.lines[i], card = this.cards[i], mine = this.mine[i], maxB = Math.min(this.col * 0.85, this.col - s), cw = Math.min(this.col * 0.86, s * 17.6);
    const text = new LineText(env, l, s, (card >= 0 ? cw - s * 1.5 : maxB - s * PAD * 2), { weight: card >= 0 ? 640 : 430, pitch: 1.27 });
    const mh = Math.min(s * 6.5, env.h * 0.27), h = card >= 0 ? mh + s * 0.62 + text.h + s * 1.72 : Math.max(this.bh, text.h + s * 1.22), prev = i > 0, change = prev && (this.mine[i - 1] !== mine || this.cards[i - 1] >= 0 || card >= 0);
    // The longest-held word (not the first) sends out a second ring.
    let emph = Infinity, best = 0.42; l.words.forEach((w, k) => { const d = w.end - w.start; if (k > 1 && d > best) { best = d; emph = w.start; } });
    it = { line: l, text, mine, card, art: card >= 0 ? mapArt(env, l.text + i, card, cw, mh) : null, w: card >= 0 ? cw : 0, h, gap: !prev ? s * 0.62 : change ? s * 0.74 : s * 0.13, enter: l.start - ENTER, done: Math.max(text.settled, l.end + 0.9), emph, sp: null, spTail: -1 };
    this.items.set(i, it); if (this.items.size > 40) for (const k of this.items.keys()) if (Math.abs(k - i) > 20) this.items.delete(k);
    return it;
  }
  private width(it: Item, t: number) { return it.card >= 0 ? it.w : it.text.widthAt(t) + this.s * PAD * 2; }

  /** Bubble with its bottom-left corner at 0,0. `tail` 0..1 grows the little tail. */
  private bubble(c: Ctx, W: number, H: number, mine: boolean, tail: number, col: string) {
    const r = Math.min(this.r, H / 2), q = (x: number) => x * r; c.fillStyle = col; c.save(); if (mine) c.translate(W, 0); else c.scale(-1, 1);
    // One path for body and tail (same winding), so nothing shows through when the thread is dimmed.
    c.beginPath(); c.roundRect(-W, -H, W, H, r);
    if (tail > 0.02) { c.translate(-r * 0.62, -r * 0.1); c.scale(tail, tail); c.translate(r * 0.62, r * 0.1); c.moveTo(q(-0.331), q(-0.257)); c.bezierCurveTo(q(-0.5), q(-0.12), q(-0.53), q(0.05), q(-0.415), q(0.27)); c.quadraticCurveTo(q(-0.39), q(0.35), q(-0.48), q(0.342)); c.bezierCurveTo(q(-0.66), q(0.31), q(-0.86), q(0.12), q(-0.97), q(0.028)); c.quadraticCurveTo(q(-1.01), 0, q(-1.1), 0); c.lineTo(q(-1), q(-0.4)); c.closePath(); }
    c.fill(); c.restore();
  }
  /** Whole message, bottom-left corner at 0,0. */
  private paint(c: Ctx, it: Item, t: number, W: number, tail: number) {
    const { s } = this; if (it.card >= 0) { this.card(c, it, t, W); return; }
    this.bubble(c, W, it.h, it.mine, tail, it.mine ? OUT : IN); it.text.draw(c, s * PAD, -it.h + (it.h - it.text.h) / 2, W - s * PAD * 2, t, '#ffffff');
  }
  private card(c: Ctx, it: Item, t: number, W: number) {
    const { s, env } = this, a = it.art!, H = it.h, mh = H - (s * 0.62 + it.text.h + s * 1.72), e = t - it.enter, r = this.r * 1.04, p = clamp((t - it.line.start + 0.05) / Math.max(0.6, it.line.end - it.line.start)), still = env.reduceMotion;
    c.save(); rr(c, 0, -H, W, H, r); c.fillStyle = IN; c.fill(); c.clip();
    // Map window: settles back from a closer view, then glides with the song line.
    const z = still ? 1 : 1.24 - 0.2 * spring(e, 46, 13) - 0.04 * outCubic(e / 5), focus = this.focus(a, p); const px = lerp(0.5, clamp(focus[0] / a.w, 0.4, 0.6), 0.5), py = lerp(0.5, clamp(focus[1] / a.h, 0.4, 0.6), 0.5);
    c.save(); c.beginPath(); c.rect(0, -H, W, mh); c.clip(); c.translate(W / 2 - (a.w - W) * (px - 0.5), -H + mh / 2 - (a.h - mh) * (py - 0.5)); c.scale(z, z); c.translate(-a.w / 2, -a.h / 2); c.drawImage(a.img, 0, 0, a.w, a.h); this.overlay(c, a, t, e, p, mh, it.line.end); c.restore();
    c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(0, -H + mh, W, 1); c.restore();
    it.text.draw(c, s * 0.75, -H + mh + s * 0.62, W - s * 1.5, t, '#ffffff');
    const y = -s * 0.98, rtl = it.line.rtl, ix = rtl ? W - s * 0.75 - s * 0.72 : s * 0.75; this.placeIcon(c, a.kind, ix, y - s * 0.36, s * 0.72);
    label(c, env, a.place, rtl ? ix - s * 0.28 : ix + s * 1.0, y, s * 0.72, 430, GREY, rtl ? 'right' : 'left', W - s * 2.6);
  }
  private focus(a: MapArt, p: number): [number, number] { if (a.path.length === 1) return a.path[0]; const L = a.len[a.len.length - 1], d = L * (1 - (1 - p) ** 1.25); let i = 1; while (i < a.len.length - 1 && a.len[i] < d) i++; const k = clamp((d - a.len[i - 1]) / (a.len[i] - a.len[i - 1] || 1)); return [lerp(a.path[i - 1][0], a.path[i][0], k), lerp(a.path[i - 1][1], a.path[i][1], k)]; }
  private overlay(c: Ctx, a: MapArt, t: number, e: number, p: number, mh: number, end: number) {
    const u = mh * 0.24, [fx, fy] = this.focus(a, p), still = this.env.reduceMotion, TAU = Math.PI * 2;
    const dot = (x: number, y: number, k: number) => { c.fillStyle = 'rgba(0,10,50,.3)'; c.beginPath(); c.arc(x, y + u * 0.05, u * 0.31 * k, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, u * 0.28 * k, 0, TAU); c.fill(); c.fillStyle = OUT; c.beginPath(); c.arc(x, y, u * 0.185 * k, 0, TAU); c.fill(); };
    const pulse = (x: number, y: number, k: number, R: number) => { if (k <= 0 || k >= 1) return; c.strokeStyle = `rgba(255,255,255,${0.75 * (1 - k)})`; c.lineWidth = u * 0.05; c.beginPath(); c.ellipse(x, y, u * (0.3 + R * outCubic(k)), u * (0.3 + R * outCubic(k)), 0, 0, TAU); c.stroke(); };
    if (a.kind === 'walk') {
      const P = a.path, trace = (upto: boolean) => { c.beginPath(); c.moveTo(P[0][0], P[0][1]); const L = a.len[a.len.length - 1], d = L * (1 - (1 - p) ** 1.25); for (let i = 1; i < P.length; i++) { if (upto && a.len[i] >= d) { c.lineTo(fx, fy); break; } c.lineTo(P[i][0], P[i][1]); } };
      c.lineJoin = 'round'; c.lineCap = 'round'; trace(false); c.strokeStyle = 'rgba(150,196,255,.42)'; c.lineWidth = u * 0.24; c.stroke(); trace(true); c.strokeStyle = '#0a55c8'; c.lineWidth = u * 0.3; c.stroke(); c.strokeStyle = OUT; c.lineWidth = u * 0.23; c.stroke();
      const g = P[P.length - 1], drop = still ? 1 : spring(e - 0.22, 260, 17), up = p >= 1 ? 1 + 0.12 * Math.sin(prog(t, end, end + 0.35) * Math.PI) : 1;
      if (drop > 0) this.pin(c, g[0], g[1] - (1 - Math.min(1, drop)) * u * 1.6, u * 0.44 * lerp(0.5, 1, drop) * up, '#ff453a', clamp(e / 0.15 - 1.5), 'pin');
      pulse(fx, fy, (t - end) / 0.8, 1); dot(fx, fy, 1);
    } else if (a.kind === 'island') {
      const breathe = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.2); c.fillStyle = `rgba(40,130,255,${0.16 + 0.06 * breathe})`; c.beginPath(); c.arc(fx, fy, u * (0.95 + 0.12 * breathe), 0, TAU); c.fill(); c.strokeStyle = 'rgba(90,170,255,.45)'; c.lineWidth = u * 0.04; c.stroke();
      const h = a.heading + (still ? 0 : Math.sin(t * 0.7) * 0.5 + e * 0.12), g = c.createRadialGradient(fx, fy, u * 0.2, fx, fy, u * 1.25); g.addColorStop(0, 'rgba(60,160,255,.75)'); g.addColorStop(1, 'rgba(60,160,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(fx, fy); c.arc(fx, fy, u * 1.25, h - 0.42, h + 0.42); c.closePath(); c.fill();
      if (!still) { pulse(fx, fy, (e - 0.1) / 1.1, 1.7); pulse(fx, fy, (((t * 0.42) % 1) + 1) % 1, 1.35); } dot(fx, fy, still ? 1 : lerp(0.4, 1, spring(e - 0.05, 300, 16)));
    } else { const d = still ? 1 : spring(e - 0.16, 280, 15); if (d > 0) this.pin(c, fx, fy + u * 0.5, u * 0.62 * Math.max(0.01, d), '#6d62f0', 1, 'tower'); }
  }
  /** Balloon marker whose tip is at x,y. */
  private pin(c: Ctx, x: number, y: number, r: number, col: string, a: number, mark: 'pin' | 'tower') {
    if (a <= 0) return; c.save(); c.globalAlpha *= clamp(a); c.translate(x, y); c.fillStyle = 'rgba(0,0,20,.35)'; c.beginPath(); c.ellipse(0, 0, r * 0.42, r * 0.16, 0, 0, 7); c.fill();
    const g = c.createLinearGradient(0, -r * 2.5, 0, 0); g.addColorStop(0, '#fff'); g.addColorStop(0.001, col); g.addColorStop(1, col); c.fillStyle = col; c.beginPath(); c.arc(0, -r * 1.5, r, Math.PI * 0.78, Math.PI * 2.22); c.quadraticCurveTo(r * 0.3, -r * 0.62, 0, 0); c.quadraticCurveTo(-r * 0.3, -r * 0.62, Math.cos(Math.PI * 0.78) * r, -r * 1.5 + Math.sin(Math.PI * 0.78) * r); c.fill();
    c.fillStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.arc(0, -r * 1.5, r * 0.94, Math.PI, Math.PI * 2); c.fill(); c.fillStyle = '#fff';
    if (mark === 'pin') { c.beginPath(); c.arc(0, -r * 1.72, r * 0.24, 0, 7); c.fill(); rr(c, -r * 0.055, -r * 1.6, r * 0.11, r * 0.62, r * 0.05); c.fill(); }
    else { rr(c, -r * 0.42, -r * 2.0, r * 0.46, r * 0.95, r * 0.06); c.fill(); rr(c, r * 0.1, -r * 1.72, r * 0.32, r * 0.67, r * 0.05); c.fill(); c.fillStyle = col; for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) c.fillRect(-r * 0.33 + i * r * 0.17, -r * (1.86 - j * 0.24), r * 0.1, r * 0.12); for (let j = 0; j < 2; j++) c.fillRect(r * 0.2, -r * (1.58 - j * 0.22), r * 0.11, r * 0.1); }
    c.restore();
  }
  private placeIcon(c: Ctx, k: MapArt['kind'], x: number, y: number, z: number) {
    c.save(); c.translate(x + z / 2, y + z / 2); c.fillStyle = GREY; c.strokeStyle = IN; c.lineWidth = z * 0.09; c.lineCap = c.lineJoin = 'round';
    if (k === 'walk') { c.save(); c.rotate(Math.PI / 4); rr(c, -z * 0.37, -z * 0.37, z * 0.74, z * 0.74, z * 0.13); c.fill(); c.restore(); c.beginPath(); c.moveTo(-z * 0.15, z * 0.2); c.lineTo(-z * 0.15, 0); c.quadraticCurveTo(-z * 0.15, -z * 0.09, -z * 0.05, -z * 0.09); c.lineTo(z * 0.19, -z * 0.09); c.moveTo(z * 0.07, -z * 0.21); c.lineTo(z * 0.19, -z * 0.09); c.lineTo(z * 0.07, z * 0.03); c.stroke(); }
    else if (k === 'island') { c.beginPath(); c.moveTo(z * 0.42, -z * 0.42); c.lineTo(-z * 0.45, -z * 0.02); c.lineTo(-z * 0.03, z * 0.05); c.lineTo(z * 0.04, z * 0.46); c.closePath(); c.fill(); }
    else { c.beginPath(); c.arc(0, -z * 0.12, z * 0.32, Math.PI * 0.82, Math.PI * 2.18); c.quadraticCurveTo(z * 0.1, z * 0.24, 0, z * 0.46); c.quadraticCurveTo(-z * 0.1, z * 0.24, Math.cos(Math.PI * 0.82) * z * 0.32, -z * 0.12 + Math.sin(Math.PI * 0.82) * z * 0.32); c.fill(); c.fillStyle = IN; c.beginPath(); c.arc(0, -z * 0.12, z * 0.12, 0, 7); c.fill(); }
    c.restore();
  }
  private ring(c: Ctx, e: number, W: number, H: number, mine: boolean, k: number) {
    const p = e / 0.46; if (p <= 0 || p >= 1 || this.env.reduceMotion) return; const s = this.s, d = s * (0.1 + 0.88 * outCubic(p)), a = (1 - p) ** 1.5 * k;
    c.strokeStyle = mine ? `rgba(36,140,255,${a})` : `rgba(196,196,206,${a * 0.72})`; c.lineWidth = Math.max(0.8, s * 0.05 * (1 - p * 0.5)); rr(c, -d, -H - d, W + d * 2, H + d * 2, Math.min(this.r, H / 2) + d); c.stroke();
  }
  /** Seconds the "typing" dots are allowed in the pause after line i. */
  private pause(i: number): { on: number; off: number } | null {
    const L = this.song!.lines, next = L[i + 1]; const from = i < 0 ? Math.max(0, L[0].start - 40) : L[i].end + 0.95, off = next ? next.start - ENTER : Infinity; return off - from > (i < 0 ? 0.3 : 1.5) ? { on: from, off } : null;
  }
  private typing(c: Ctx, t: number, k: number, out: number, mine: boolean) {
    const { s } = this, H = this.bh * 0.92, W = s * 3.7, x = mine ? this.x0 + this.col - W : this.x0; c.save(); c.globalAlpha = clamp(k * 1.6) * (1 - out); const px = mine ? x + W - this.r * 0.7 : x + this.r * 0.7; c.translate(px, this.anchor); const z = this.env.reduceMotion ? 1 : lerp(0.35, 1, k) * (1 - out * 0.25); c.scale(z, z); c.translate(x - px, 0);
    this.bubble(c, W, H, mine, 1, mine ? OUT : IN);
    for (let i = 0; i < 3; i++) { const ph = t * 1.5 - i * 0.17, b = Math.max(0, Math.sin((ph - Math.floor(ph)) * Math.PI * 2)); c.fillStyle = mine ? `rgba(255,255,255,${0.5 + 0.5 * b})` : `rgba(${150 + 70 * b},${150 + 70 * b},${158 + 70 * b},1)`; c.beginPath(); c.arc(W / 2 + (i - 1) * s * 0.72, -H / 2 - (this.env.reduceMotion ? 0 : b * s * 0.12), s * 0.235, 0, 7); c.fill(); }
    c.restore();
  }
  private header(c: Ctx, y: number) {
    if (Date.now() - this.stampAt > 5000) { this.stamp = [todayText(), timeText()]; this.stampAt = Date.now(); } const { env, s } = this, z = s * 0.62, a = shape(this.stamp[0], fontCss(env, z, 620), z), b = shape(this.stamp[1], fontCss(env, z, 430), z), g = z * 0.32, x = (env.w - a.w - b.w - g) / 2; c.fillStyle = '#8e8e93'; drawWord(c, a, x, y); drawWord(c, b, x + a.w + g, y);
  }

  frame(f: Frame) {
    const { c, env, s, song } = this, { t } = f, dpr = env.dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, env.w, env.h);
    if (!song || !song.lines.length) { c.globalAlpha = 0.7; this.header(c, env.h * 0.5); c.globalAlpha = 1; return; }
    const L = song.lines; let n = f.cur.line; if (n + 1 < L.length && L[n + 1].start - ENTER <= t) n++;
    if (n + 1 < L.length && L[n + 1].start - t < 1.2) this.item(n + 1); // lay the next one out ahead of time
    const S = (x: number) => (env.reduceMotion ? smooth(x / 0.3) : spring(x, 250, 27)), dtB = 1 / 60;
    // Where every bubble's bottom sits, now and one 60th earlier (for the motion blur while the thread shoots up).
    const after = this.pause(n), before = n >= 0 ? this.pause(n - 1) : null, th = this.bh * 0.92 + s * 0.5, ys = this.ys, vs = this.vs;
    const push = (tt: number) => (after ? th * S(tt - after.on) : 0); let y = this.anchor - push(t), y1 = this.anchor - push(t - dtB), first = n; const top = -s * 2;
    if (n >= 0) { const tall = (i: number) => (i < 0 ? 0 : clamp(this.item(i).h - (this.anchor - env.h * 0.15), 0, env.h * 0.2)), a = tall(n - 1), b = tall(n), e = t - this.item(n).enter; y += lerp(a, b, S(e)); y1 += lerp(a, b, S(e - dtB)); }
    for (let i = n; i >= -1; i--) {
      ys[i + 1] = y; vs[i + 1] = y - y1; first = i; if (y < top || i < 0) break; const it = this.item(i), adv = it.h + it.gap, e = t - it.enter; y -= adv * S(e); y1 -= adv * S(e - dtB);
      if (i === n && before) { const w = clamp((before.off - before.on) / 0.3); y -= th * (1 - S(e)) * w; y1 -= th * (1 - S(e - dtB)) * w; }
    }
    // In long pauses the thread sinks back, and once the song is over it leaves.
    const idle = n < 0 ? 0 : t - Math.max(L[n].end, L[n].start + 1), dim = (x: number) => 1 - 0.62 * smooth((x - 3) / 3) - 0.38 * smooth((x - 9) / 4), prevIdle = n > 0 ? L[n].start - L[n - 1].end : 0, base = dim(idle), wake = lerp(dim(prevIdle), 1, smooth((t - (n >= 0 ? this.item(n).enter : 0)) / 0.35));
    for (let i = first; i <= n; i++) {
      const yy = ys[i + 1], v = vs[i + 1], a = Math.min(base, i < n ? wake : 1); if (a <= 0.004) continue; c.globalAlpha = a;
      if (i < 0) { this.header(c, Math.round(yy * dpr) / dpr); continue; }
      const it = this.item(i); if (yy - it.h > env.h + s) continue;
      const same = i < L.length - 1 && this.mine[i + 1] === it.mine && this.cards[i + 1] < 0 && it.card < 0, tail = it.card >= 0 ? 0 : i === n ? 1 : !same ? 1 : i === n - 1 ? 1 - smooth((t - this.item(n).enter) / 0.13) : 0;
      if (i === n && !(a < 1 && t > it.done)) this.newest(c, it, t, yy, a); else this.older(c, it, t, yy, v, tail);
    }
    c.globalAlpha = 1;
    if (after) { const last = n + 1 >= L.length, side = last ? !this.mine[n] : this.mine[n + 1], k = env.reduceMotion ? smooth((t - after.on) / 0.3) : spring(t - after.on, 320, 24); if (k > 0) { const old = last ? 1 - 0.55 * smooth((t - after.on - 8) / 6) : 1; c.globalAlpha = 1; this.typing(c, t, k, 1 - old, side); } }
    if (before && n >= 0 && t - before.off < 0.14) this.typing(c, t, 1, clamp((t - before.off) / 0.13), this.mine[n]);
    if (this.fade) { c.globalCompositeOperation = 'destination-out'; c.fillStyle = this.fade; c.fillRect(0, 0, env.w, env.h * 0.15); c.globalCompositeOperation = 'source-over'; }
  }
  /** The bubble being sung: rises from below, swings on its tail corner, comes into focus and sends out a ring. */
  private newest(c: Ctx, it: Item, t: number, y: number, a: number) {
    const { env, s } = this, dpr = env.dpr, e = t - it.enter, W = this.width(it, t), x = it.mine ? this.x0 + this.col - W : this.x0, still = env.reduceMotion;
    if (still) { c.save(); c.globalAlpha = a * smooth((e - 0.14) / 0.2); c.translate(x, y); this.paint(c, it, t, W, 1); c.restore(); return; }
    const sc = 0.4 + 0.6 * spring(e, 760, 45), far = Math.min(1, (s * 11) / W), dir = it.mine ? 1 : -1; let rot = dir * 8 * far * (1 - spring(e, 170, 11.7));
    // Each new word nudges the bubble a touch.
    for (const w of it.line.words) { const q = t - w.start; if (w.i && q > 0 && q < 0.9) rot += (w.i % 2 ? 1 : -1) * 0.55 * far * Math.exp(-q * 5.5) * Math.sin(q * 15); }
    const dy = s * 1.7 * (1 - spring(e, 420, 33)), blur = it.card >= 0 ? 0.16 * (1 - prog(e, 0.02, 0.2)) : 0.15 * (1 - prog(e, 0.01, 0.13)), px = it.mine ? W - this.r : this.r, py = -Math.min(this.r, it.h / 2);
    c.save(); c.globalAlpha = a * smooth(e / 0.07); c.translate(x + px, y + dy + py); c.rotate((rot * Math.PI) / 180); c.scale(sc, sc); c.translate(-px, -py);
    this.ring(c, e - 0.03, W, it.h, it.mine, 0.62); this.ring(c, t - it.emph, W, it.h, it.mine, 0.95);
    const bp = blur * s * dpr; if (bp > 0.5 && !env.preview) { const m = s * MARGIN, cv = this.rough(it, t, W, 1); c.filter = `blur(${(Math.ceil(bp * 2) / 2).toFixed(1)}px)`; c.drawImage(cv, 0, 0, Math.ceil((W + 2 * m) * dpr), Math.ceil((it.h + 2 * m) * dpr), -m, -it.h - m, Math.ceil((W + 2 * m) * dpr) / dpr, Math.ceil((it.h + 2 * m) * dpr) / dpr); c.filter = 'none'; }
    else this.paint(c, it, t, W, 1);
    c.restore();
  }
  /** Draws a message into the shared scratch canvas. */
  private rough(it: Item, t: number, W: number, tail: number) { const { s, env, sc } = this, m = s * MARGIN, w = Math.ceil((W + 2 * m) * env.dpr), h = Math.ceil((it.h + 2 * m) * env.dpr); if (this.scratch.width < w || this.scratch.height < h) { this.scratch.width = Math.max(w, this.scratch.width); this.scratch.height = Math.max(h, this.scratch.height); } sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, w + 2, h + 2); sc.setTransform(env.dpr, 0, 0, env.dpr, m * env.dpr, (it.h + m) * env.dpr); this.paint(sc, it, t, W, tail); return this.scratch; }
  private older(c: Ctx, it: Item, t: number, y: number, v: number, tail: number) {
    const { env, s } = this, dpr = env.dpr, m = s * MARGIN, rest = t > it.done && (tail === 0 || tail === 1), W = this.width(it, t), x = it.mine ? this.x0 + this.col - W : this.x0, n = env.reduceMotion ? 1 : Math.min(9, 1 + Math.round((Math.abs(v) * dpr) / 2.2));
    if (n < 2 && !rest) { c.save(); c.translate(x, y); this.paint(c, it, t, W, tail); c.restore(); return; }
    let cv: OffscreenCanvas; if (rest) { if (!it.sp || it.spTail !== tail) { it.sp = sprite(env, W + 2 * m, it.h + 2 * m, k => { k.translate(m, it.h + m); this.paint(k, it, t, W, tail); }); it.spTail = tail; } cv = it.sp; } else cv = this.rough(it, t, W, tail);
    const w = Math.ceil((W + 2 * m) * dpr), h = Math.ceil((it.h + 2 * m) * dpr), X = Math.round((x - m) * dpr) / dpr, still = Math.abs(v) < 0.04, Y = (yy: number) => { const q = yy - it.h - m; return still ? Math.round(q * dpr) / dpr : q; };
    if (n < 2) { c.drawImage(cv, 0, 0, w, h, X, Y(y), w / dpr, h / dpr); return; }
    const ga = c.globalAlpha; c.globalCompositeOperation = 'lighter'; c.globalAlpha = ga / n; for (let i = 0; i < n; i++) c.drawImage(cv, 0, 0, w, h, X, Y(y - v * 1.15 * (i / (n - 1) - 0.5)), w / dpr, h / dpr); c.globalCompositeOperation = 'source-over'; c.globalAlpha = ga;
  }
  destroy() { this.items.clear(); this.cv.remove(); this.scratch.width = this.scratch.height = 1; }
}
export default { create: (h, e) => new Messages(h, e) } satisfies ThemeModule;
