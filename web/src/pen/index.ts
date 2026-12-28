/** Light pen: the S Pen (even hovering), a finger or a mouse leaves a ribbon of light that flows, sheds sparks and fades. */
import { clamp, rng } from '../core/anim';
import { mix, rgba } from '../core/color';
import type { Env, Frame } from '../core/types';

interface P { x: number; y: number; t: number; /** pressure or speed based width */ w: number; gap: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; t: number; life: number; r: number; c: number }
const LIFE = 1.15;

export class LightPen {
  private cv = document.createElement('canvas'); private c: CanvasRenderingContext2D; private pts: P[] = []; private sparks: Spark[] = []; private now = 0; private last: P | null = null; private r = rng(11); private dirty = false; private hue = 0; private off: (() => void)[] = []; private ramp: string[] = [];
  constructor(host: HTMLElement, source: HTMLElement, private env: Env, private on: () => boolean) {
    this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(this.cv); this.c = this.cv.getContext('2d')!; this.restyle();
    const add = (e: PointerEvent) => { if (!this.on() || (e.pointerType === 'touch' && !e.isPrimary)) return; if (e.pointerType === 'mouse' && !e.buttons) return; const b = source.getBoundingClientRect(); for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) this.put(x.clientX - b.left, x.clientY - b.top, x.pointerType === 'pen' && x.pressure > 0 ? 0.55 + x.pressure * 1.5 : x.pointerType === 'pen' ? 0.62 : 0.95); };
    const stop = () => { this.last = null; }; const L: [string, (e: PointerEvent) => void][] = [['pointermove', add], ['pointerdown', e => { stop(); add(e); if (this.on() && e.pointerType === 'pen') { const b = source.getBoundingClientRect(); this.burst(e.clientX - b.left, e.clientY - b.top, 16); } }], ['pointerup', stop], ['pointerleave', stop], ['pointercancel', stop]];
    for (const [n, h] of L) { source.addEventListener(n, h as EventListener, { passive: true }); this.off.push(() => source.removeEventListener(n, h as EventListener)); }
  }
  restyle() { const d = Math.min(1.25, this.env.dpr), w = Math.round(this.env.w * d), h = Math.round(this.env.h * d); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } const { rimA, rimB, bright } = this.env.colors; this.ramp = Array.from({ length: 24 }, (_, i) => { const p = Math.abs(((i / 24) * 2) % 2 - 1); return mix(mix(rimA, rimB, p), bright, 0.12); }); }
  /** Also used by tests. */
  put(x: number, y: number, press = 0.8) {
    const p = this.last, d = p ? Math.hypot(x - p.x, y - p.y) : 0; if (p && d < 1.5) return; const v = p ? d / Math.max(0.004, this.now - p.t) : 0, w = press * (0.65 + clamp(1 - v / 4200) * 0.6), q: P = { x, y, t: this.now, w: p ? p.w + (w - p.w) * 0.35 : w * 0.3, gap: !p || d > 260 }; this.pts.push(q); if (this.pts.length > 900) this.pts.splice(0, 200); this.last = q;
    if (this.r() < clamp(d / 60) * 0.55) this.sparks.push({ x, y, vx: (this.r() - 0.5) * 90, vy: (this.r() - 0.5) * 90 - 20, t: this.now, life: 0.5 + this.r() * 0.8, r: 0.8 + this.r() * 1.9, c: this.r() });
  }
  burst(x: number, y: number, n: number) { for (let i = 0; i < n; i++) { const a = this.r() * 6.283, v = 60 + this.r() * 260; this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: this.now, life: 0.45 + this.r() * 0.7, r: 0.9 + this.r() * 2, c: this.r() }); } }
  frame(f: Frame) {
    this.now = f.now; if (!this.pts.length && !this.sparks.length) { if (this.dirty) { this.c.clearRect(0, 0, this.cv.width, this.cv.height); this.dirty = false; } return; } this.dirty = true;
    const { c, env } = this, d = this.cv.width / env.w, U = Math.min(env.w, env.h * 1.6) / 1480, P = this.pts, beat = 1 + f.beat.pulse * 0.45; while (P.length && this.now - P[0].t > LIFE) P.shift(); this.hue += f.dt * 0.12; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, env.w, env.h); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round';
    // Wide and faint first, thin and white last: three strokes make the glow, no blur needed.
    for (const [k, al] of [[15, 0.07], [6.5, 0.2], [2.1, 0.95]] as const) for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i]; if (b.gap) continue; const age = (this.now - b.t) / LIFE, e = 1 - age, w = b.w * k * U * e * e * beat * 1.7; if (w < 0.15) continue; const m = P[i + 1] && !P[i + 1].gap ? P[i + 1] : b, sway = Math.sin(b.t * 9 + i * 0.12) * age * 7 * U;
      c.strokeStyle = k < 3 ? rgba(mix(this.ramp[Math.floor((this.hue + b.t * 0.5) * 24) % 24], '#ffffff', 0.72 * e), al * e) : rgba(this.ramp[Math.floor((this.hue + b.t * 0.5) * 24) % 24], al * e); c.lineWidth = w; c.beginPath(); c.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sway); c.quadraticCurveTo(b.x, b.y + sway, (b.x + m.x) / 2, (b.y + m.y) / 2 + sway); c.stroke();
    }
    this.sparks = this.sparks.filter(s => this.now - s.t < s.life); for (const s of this.sparks) { const a = this.now - s.t, e = 1 - a / s.life, g = (1 - Math.exp(-a * 3)) / 3, x = s.x + s.vx * g, y = s.y + s.vy * g + 60 * a * a, r = s.r * U * (0.5 + e); c.fillStyle = rgba(this.ramp[Math.floor(s.c * 24) % 24], 0.22 * e); c.beginPath(); c.arc(x, y, r * 3.2, 0, 7); c.fill(); c.fillStyle = rgba('#ffffff', 0.9 * e * e); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    c.globalCompositeOperation = 'source-over';
  }
  get busy() { return this.pts.length > 0 || this.sparks.length > 0; }
  destroy() { this.off.forEach(f => f()); this.cv.remove(); }
}
