/** Light pen: the S Pen (even hovering), a finger or a mouse leaves a ribbon of light that flows, sheds sparks and fades. */
import { clamp, rng } from '../core/anim';
import { mix, rgba } from '../core/color';
import type { Env, Frame } from '../core/types';

import { clearDoodle, loadDoodle, saveDoodle, type DoodlePoint } from './doodles';

interface P { x: number; y: number; t: number; /** pressure or speed based width */ w: number; gap: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; t: number; life: number; r: number; c: number }
const LIFE = 1.15;

export class LightPen {
  private cv = document.createElement('canvas'); private c: CanvasRenderingContext2D; private pts: P[] = []; private sparks: Spark[] = []; private now = 0; private songT = 0; private last: P | null = null; private r = rng(11); private dirty = false; private hue = 0; private off: (() => void)[] = []; private ramp: string[] = [];
  saveOn = true; private songKey = ''; private saved: DoodlePoint[] = []; private replayIdx = 0; private lastReplayT = -99; private saveTimer = 0; private drawnNow = false;
  constructor(host: HTMLElement, source: HTMLElement, private env: Env, private on: () => boolean) {
    this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(this.cv); this.c = this.cv.getContext('2d')!; this.restyle();
    const add = (e: PointerEvent) => { if (!this.on() || (e.pointerType === 'touch' && !e.isPrimary)) return; if (e.pointerType === 'mouse' && !e.buttons) return; const b = source.getBoundingClientRect(); for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) this.put(x.clientX - b.left, x.clientY - b.top, x.pointerType === 'pen' && x.pressure > 0 ? 0.55 + x.pressure * 1.5 : x.pointerType === 'pen' ? 0.62 : 0.95); };
    const stop = () => { this.last = null; this.drawnNow = false; }; const L: [string, (e: PointerEvent) => void][] = [['pointermove', add], ['pointerdown', e => { stop(); add(e); if (this.on() && e.pointerType === 'pen') { const b = source.getBoundingClientRect(); this.burst(e.clientX - b.left, e.clientY - b.top, 16); } }], ['pointerup', stop], ['pointerleave', stop], ['pointercancel', stop]];
    for (const [n, h] of L) { source.addEventListener(n, h as EventListener, { passive: true }); this.off.push(() => source.removeEventListener(n, h as EventListener)); }
  }
  setSong(key: string) {
    if (key === this.songKey) return;
    clearTimeout(this.saveTimer);
    this.songKey = key;
    this.saved = key && !this.env.preview ? loadDoodle(key) : [];
    this.replayIdx = 0;
    this.lastReplayT = -99;
  }
  clearSong() {
    this.saved = [];
    this.pts = [];
    this.sparks = [];
    this.replayIdx = 0;
    if (this.songKey) clearDoodle(this.songKey);
  }
  restyle() { const d = Math.min(1.25, this.env.dpr), w = Math.round(this.env.w * d), h = Math.round(this.env.h * d); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } const { rimA, rimB, bright } = this.env.colors; this.ramp = Array.from({ length: 24 }, (_, i) => { const p = Math.abs(((i / 24) * 2) % 2 - 1); return mix(mix(rimA, rimB, p), bright, 0.12); }); this.blobs = []; }
  /** Also used by tests. */
  put(x: number, y: number, press = 0.8, fromReplay = false) {
    const p = this.last, d = p ? Math.hypot(x - p.x, y - p.y) : 0; if (p && d < 1.5) return; const v = p ? d / Math.max(0.004, this.now - p.t) : 0, w = press * (0.65 + clamp(1 - v / 4200) * 0.6), gap = !p || d > 260, q: P = { x, y, t: this.now, w: p ? p.w + (w - p.w) * 0.35 : w * 0.3, gap }; this.pts.push(q); if (this.pts.length > 900) this.pts.splice(0, 200); this.last = q;
    if (this.r() < clamp(d / 60) * 0.55) this.sparks.push({ x, y, vx: (this.r() - 0.5) * 90, vy: (this.r() - 0.5) * 90 - 20, t: this.now, life: 0.5 + this.r() * 0.8, r: 0.8 + this.r() * 1.9, c: this.r() });
    if (!fromReplay && this.saveOn && this.songKey && !this.env.preview && this.env.w > 1 && this.env.h > 1) {
      this.saved.push({ t: this.songT, x: clamp(x / this.env.w), y: clamp(y / this.env.h), w: q.w, g: !this.drawnNow || gap ? 1 : 0 });
      this.drawnNow = true;
      if (this.saved.length > 360) this.saved.splice(0, this.saved.length - 360);
      clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => { saveDoodle(this.songKey, this.saved); }, 900);
    }
  }
  burst(x: number, y: number, n: number) { for (let i = 0; i < n; i++) { const a = this.r() * 6.283, v = 60 + this.r() * 260; this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: this.now, life: 0.45 + this.r() * 0.7, r: 0.9 + this.r() * 2, c: this.r() }); } }
  private replay(f: Frame) {
    if (!this.saveOn || !this.saved.length || this.env.preview || !f.playing) return;
    if (f.seeked || f.t < this.lastReplayT - 0.3 || f.t > this.lastReplayT + 2.5) {
      this.replayIdx = this.saved.findIndex(p => p.t >= f.t - 0.12);
      if (this.replayIdx < 0) this.replayIdx = this.saved.length;
    }
    this.lastReplayT = f.t;
    while (this.replayIdx < this.saved.length && this.saved[this.replayIdx].t <= f.t) {
      const pt = this.saved[this.replayIdx++];
      if (f.t - pt.t < 0.85) {
        if (pt.g) this.last = null;
        this.put(pt.x * this.env.w, pt.y * this.env.h, pt.w, true);
      }
    }
  }
  frame(f: Frame) {
    this.now = f.now; this.songT = f.t;
    this.replay(f);
    if (!this.pts.length && !this.sparks.length) { if (this.dirty) { this.c.clearRect(0, 0, this.cv.width, this.cv.height); this.dirty = false; } return; } this.dirty = true;
    const { c, env } = this, d = this.cv.width / env.w, U = Math.min(env.w, env.h * 1.6) / 1480, P = this.pts, beat = 1 + f.beat.pulse * 0.45; while (P.length && this.now - P[0].t > LIFE) P.shift(); this.hue += f.dt * 0.12; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, env.w, env.h); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < P.length;) { let k = i + 1; while (k < P.length && !P[k].gap) k++; if (k - i > 2) this.ribbon(P.slice(i, k), U * beat); i = k; }
    this.sparks = this.sparks.filter(s => this.now - s.t < s.life); for (const s of this.sparks) { const a = this.now - s.t, e = 1 - a / s.life, g = (1 - Math.exp(-a * 3)) / 3, x = s.x + s.vx * g, y = s.y + s.vy * g + 60 * a * a, r = s.r * U * (0.5 + e); c.fillStyle = rgba(this.ramp[Math.floor(s.c * 24) % 24], 0.22 * e); c.beginPath(); c.arc(x, y, r * 3.2, 0, 7); c.fill(); c.fillStyle = rgba('#ffffff', 0.9 * e * e); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    c.globalCompositeOperation = 'source-over';
  }
  /** One stroke: soft light stamped densely along the curve, then a hot core filled as a single shape, so nothing beads. */
  private ribbon(p: P[], U: number) {
    const c = this.c, now = this.now, S: { x: number; y: number; e: number; w: number; t: number }[] = [];
    for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], q = p[i + 1], z = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.ceil(Math.hypot(q.x - b.x, q.y - b.y) / 5)); for (let k = 0; k < n; k++) { const u = k / n, u2 = u * u, u3 = u2 * u, h = (m: number, o: number, r: number, l: number) => 0.5 * (2 * o + (r - m) * u + (2 * m - 5 * o + 4 * r - l) * u2 + (3 * o - m - 3 * r + l) * u3), t = b.t + (q.t - b.t) * u, age = clamp((now - t) / LIFE), e = 1 - age; S.push({ x: h(a.x, b.x, q.x, z.x), y: h(a.y, b.y, q.y, z.y) + Math.sin(t * 7) * age * age * 9 * U, e, w: (b.w + (q.w - b.w) * u) * e ** 1.5 * U, t }); } }
    if (S.length < 3) return; const n = S.length, tip = (i: number) => clamp((n - 1 - i) / 5 + 0.25);
    let run = 99; for (let i = 0; i < n; i++) { const s = S[i], r = s.w * 23; if (i) run += Math.hypot(s.x - S[i - 1].x, s.y - S[i - 1].y); if (r < 1.5 || run < r * 0.16) continue; run = 0; const b = this.blob(Math.floor((this.hue + s.t * 0.45) * 24) % 24); c.globalAlpha = 0.085 * s.e; c.drawImage(b, s.x - r, s.y - r, r * 2, r * 2); c.globalAlpha = 0.17 * s.e; const q = r * 0.42; c.drawImage(b, s.x - q, s.y - q, q * 2, q * 2); } c.globalAlpha = 1;
    for (const [k, white, al] of [[4.6, 0.2, 0.5], [2.1, 0.85, 1]]) { const L: number[] = [], R: number[] = []; for (let i = 0; i < n; i++) { const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, w = S[i].w * k * tip(i) * 0.5, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l; L.push(S[i].x + nx * w, S[i].y + ny * w); R.push(S[i].x - nx * w, S[i].y - ny * w); }
      const g = c.createLinearGradient(S[0].x, S[0].y, S[n - 1].x, S[n - 1].y), at = (i: number) => mix(this.ramp[Math.floor((this.hue + S[i].t * 0.45) * 24) % 24], '#ffffff', white * S[i].e); g.addColorStop(0, rgba(at(0), 0)); g.addColorStop(0.5, rgba(at(n >> 1), al * 0.7)); g.addColorStop(1, rgba(at(n - 1), al)); c.fillStyle = g;
      c.beginPath(); c.moveTo(L[0], L[1]); for (let i = 2; i < L.length; i += 2) c.lineTo(L[i], L[i + 1]); for (let i = R.length - 2; i >= 0; i -= 2) c.lineTo(R[i], R[i + 1]); c.closePath(); c.fill('nonzero'); }
  }
  private blobs: (HTMLCanvasElement | undefined)[] = [];
  private blob(i: number) { let b = this.blobs[i]; if (!b) { b = this.blobs[i] = document.createElement('canvas'); b.width = b.height = 96; const x = b.getContext('2d')!, g = x.createRadialGradient(48, 48, 0, 48, 48, 48); for (let k = 0; k <= 10; k++) g.addColorStop(k / 10, rgba(this.ramp[i], Math.exp(-3.4 * (k / 10) ** 2) * (1 - (k / 10) ** 4))); x.fillStyle = g; x.fillRect(0, 0, 96, 96); } return b; }
  get busy() { return this.pts.length > 0 || this.sparks.length > 0; }
  destroy() { clearTimeout(this.saveTimer); this.off.forEach(f => f()); this.cv.remove(); }
}
