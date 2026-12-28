/** Words slam one by one onto an uneven wall that drifts in 3D; the newest wears a light paper label. */
import type { Env, Frame, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { clamp, lerp, outQuint, rng, smooth } from '../../core/anim';
import { lum, mix } from '../../core/color';
import { clusters, isCased } from '../../core/text';
import { Flow, unit, arrive, boxSpan, stack, waiting, type Row } from '../fisheye/flow';
import { Kit, type Metric } from '../fisheye/kit';

/** How a word is pinned to the wall. */
interface Pin { m: Metric; /** the same with room for its tilt */ row: Metric; x: number; z: number; rx: number; ry: number; rz: number; mass: number }
class Ship implements ThemeInstance {
  private kit: Kit; private flow: Flow | null = null; private pins: Pin[] = []; private E = 80;
  constructor(host: HTMLElement, private env: Env) { this.kit = new Kit(host, env); this.restyle(); }
  setSong(s: Song | null) { this.flow = s ? new Flow(s, false) : null; this.kit.forget(); this.pins = []; }
  restyle() { const { env } = this; this.E = unit(env) * 0.069 * env.scale; this.kit.restyle(); this.pins = []; }
  private pin(i: number): Pin {
    let p = this.pins[i]; if (p) return p; const { env, E } = this, { w } = this.flow!.steps[i], r = rng(`${w.text}#${i}`); for (let k = 0; k < 3; k++) r();
    // Little words are set smaller, the ones that carry the line bigger.
    const long = clusters(w.text).length > (isCased(w.script) ? 3 : 2), size = E * (long ? 0.98 + r() * 0.27 : 0.78 + r() * 0.17), m = this.kit.word(w.text, w.script, size, env.w * 0.76, env.h * 0.2, 1.25), W = m.x1 - m.x0, side = w.rtl ? -1 : 1;
    const step = W > E * 2.1 ? (r() < 0.62 ? Math.min(W * 0.55, E * 1.5) : r() * E * 0.25) : r() < 0.16 ? E * 0.8 : 0, edge = env.w * 0.42;
    let x = side * (W / 2 - step); x = clamp(x, -edge + W / 2, Math.max(-edge + W / 2, edge - W / 2));
    // Neighbours lean different ways, so rows look placed by hand.
    const lean = (i % 2 ? 1 : -1) * (0.012 + r() * 0.058) * (r() < 0.2 ? -0.5 : 1) * Math.min(1, (E * 3) / W);
    const slack = Math.abs(Math.sin(lean)) * W * 0.4;
    return (this.pins[i] = { m, row: { ...m, A: m.A + slack, D: m.D + slack }, x, z: (r() - 0.5) * E * 0.9, rx: (r() - 0.5) * 0.16, ry: (r() - 0.5) * 0.2, rz: lean, mass: size / E });
  }
  frame(f: Frame) {
    const { env, kit, flow, E } = this, still = env.reduceMotion, n = f.now, d = unit(env) * 0.66, touch = f.pointer.power * 0.12, c = flow ? flow.at(f) : -1;
    let ry = 0.157 * Math.sin(n * 0.21 + 3.6), rx = 0.105 * Math.sin(n * 0.17 + 1.1), rz = 0.012 * Math.sin(n * 0.13), z = E * (0.7 * Math.sin(n * 0.12 + 0.5) + 0.12 * f.beat.pulse), sx = 0, sy = 0; if (still) { ry = -0.1; rx = 0.04; rz = z = 0; }
    rx -= (f.pointer.y / env.h - 0.5) * touch * 2; ry += (f.pointer.x / env.w - 0.5) * touch * 3;
    if (flow && c >= 0 && !still) for (let i = Math.max(0, c - 4); i <= c; i++) {
      const s = flow.steps[i], q = f.t - s.w.start - 0.085 / s.rate; if (q <= 0 || q > 0.6) continue; const a = Math.exp(-q * 13) * this.pin(i).mass ** 2 * (s.rate > 1 ? 1 / s.rate : 1), h = i * 2.4;
      sx += Math.sin(q * 74 + h) * a * E * 0.035; sy += Math.cos(q * 67) * a * E * 0.06; rz += Math.sin(q * 60 + h) * a * 0.0035;
    }
    kit.begin({ x: sx, y: sy, z, rx, ry, rz, d });
    if (flow) { if (c >= 0) this.words(f, flow, c, d, still); waiting(kit, env, flow, f, E * 0.3); for (let i = c + 1; i <= c + 3 && i < flow.steps.length; i++) kit.warm(this.pin(i).m.sheet); }
    kit.end();
  }
  private words(f: Frame, flow: Flow, c: number, d: number, still: boolean) {
    const { env, kit, E } = this, C = env.colors, ph = flow.steps[c].phrase, out = flow.leaving(c, f.t); if (out >= 1) return;
    const lag = flow.lag(c, f.t, still), rows: Row[] = [], half = env.h / 2;
    for (let i = Math.max(ph.from, c - 6); i <= c; i++) rows.push({ step: flow.steps[i], m: this.pin(i).row, p: i - c + lag, s: 1, y: 0 });
    stack(rows, 0, E * 0.36, E * 1.32);
    let low = Math.min(E * 2.05, half - E * 1.12); if (c - ph.from < 12) for (let i = 1; i <= 4; i++) low -= E * [0.8, 0.65, 0.45, 0.25][i - 1] * (ph.from + i <= c ? 1 - flow.roll(ph.from + i, f.t, still) : 1);
    // The camera leans a little toward the word being sung.
    const here = this.pin(c).x, was = c > ph.from ? this.pin(c - 1).x : here, pan = -0.2 * lerp(was, here, clamp(flow.roll(c, f.t, still), 0, 1.1));
    const paper = mix(C.text, C.bright, lum(C.text) > 0.4 ? 0.3 : 0.55), ink = mix(C.bg, '#0b0d12', 0.5), shade = mix(paper, C.accent, 0.16);
    for (const r of rows) {
      const i = r.step.w.gi, { m, x, z, rx, ry, rz } = this.pin(i), a = arrive(f.t - r.step.w.start, r.step.rate, still), q = Math.max(0, f.t - r.step.w.start) * r.step.rate, em = m.em, y = Math.min(low + r.y, half - m.D - m.mid + E * 0.3);
      const fly = still ? 0 : 1 - outQuint(q / 0.2), hit = still || q < 0.09 ? 0 : -Math.exp(-(q - 0.09) * 13) * Math.sin((q - 0.09) * 34) * E * 0.55, late = smooth(clamp(out * 1.5 - (c - i) * 0.09));
      const fade = (1 - smooth((-r.p - 3.05) / 1.9)) * smooth((y - m.A + half - E * 0.05) / (E * 0.8)), alpha = smooth(q / 0.07) * fade * (1 - late); if (alpha <= 0.004) continue;
      const [lo, hi] = boxSpan(r.step, f.t, still), rtl = r.step.w.rtl, from = rtl ? 0 : lo, to = rtl ? hi : 1, tight = Math.max(m.desc, em * 0.2), room = Math.max(em * 0.13, (em * 0.62 - m.x1 + m.x0) / 2), flat = 1 - z / d;
      kit.put(m.sheet, {
        x: x * flat + pan, y: y * flat, z: z + fly * d * 0.375 + hit - (still ? 0 : late * d * 0.55), rx, ry, rz: rz * (1 + fly * 1.8), px: (m.x0 + m.x1) / 2, py: -m.mid, color: C.text, alpha, blur: ((still ? 0 : a.blur) * 0.1 + late * 0.07) * em, shadow: 0.34 * (1 - fly),
        box: to > from && lo < 1 && hi > 0 ? { x0: m.x0 - room, x1: m.x1 + room, y0: -Math.max(m.asc, em * 0.73) - em * 0.17, y1: tight + em * 0.06, from, to, color: paper, shade, ink } : undefined,
      });
    }
  }
  destroy() { this.kit.destroy(); }
}
export default { create: (h, e) => new Ship(h, e) } satisfies ThemeModule;
