/** Three words stacked tight, seen through a barrel lens. The middle one swells; the newest sits below in its box. */
import type { Env, Frame, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { clamp, inOutCubic, lerp, noise, smooth } from '../../core/anim';
import { inkOn, mix } from '../../core/color';
import { Flow, unit, arrive, boxSpan, iconPop, stack, waiting, type Row } from './flow';
import { Kit, type Metric, type Sheet } from './kit';

/** Row size by place: entering, current, middle, top, gone. */
const SIZE = [0.42, 0.645, 1, 0.71, 0.46];
const sizeAt = (p: number) => { const x = clamp(1 - p, 0, 4), i = Math.min(3, Math.floor(x)); return lerp(SIZE[i], SIZE[i + 1], smooth(x - i)); };
interface Cut { m: Metric; icon: Sheet | null; iconSize: number }

class Fisheye implements ThemeInstance {
  private kit: Kit; private flow: Flow | null = null; private cuts: Cut[] = []; private E = 100;
  constructor(host: HTMLElement, private env: Env, private icons: boolean) { this.kit = new Kit(host, env); this.restyle(); }
  setSong(s: Song | null) { this.flow = s ? new Flow(s, this.icons) : null; this.kit.forget(); this.cuts = []; }
  restyle() { const { env } = this; this.E = unit(env) * 0.148 * env.scale; this.kit.restyle(); this.cuts = []; }
  /** Word i measured at full (middle row) size. */
  private cut(i: number): Cut {
    let c = this.cuts[i]; if (c) return c; const { env, E } = this, { w, icon } = this.flow!.steps[i], room = env.w * (env.w < env.h ? 0.88 : 0.84);
    // An icon adds about 1.15 em, so leave space for it before fitting.
    const m = this.kit.word(w.text, w.script, E, icon ? Math.max(room * 0.6, room - E * 1.15) : room, env.h * 0.34), size = Math.min(m.em * 0.88, E * 0.88);
    c = { m, icon: icon ? this.kit.icon(icon, size) : null, iconSize: size }; return (this.cuts[i] = c);
  }
  frame(f: Frame) {
    const { env, kit, flow, E } = this, still = env.reduceMotion, n = f.now, drift = still ? 0 : 1, beat = still ? 0 : f.beat.pulse, k = f.pointer.power * 0.75;
    const lens = {
      x: lerp(-E * 0.04 + noise(n * 0.11, 1) * E * 0.75 * drift, f.pointer.x - env.w / 2, k), y: lerp(-E * 0.14 + noise(n * 0.13, 9) * E * 0.3 * drift, f.pointer.y - env.h / 2, k),
      kx: (0.165 * (1 + beat * 0.05 + k * 0.5)) / E, ky: (0.345 * (1 + beat * 0.07 + k * 0.25)) / E,
    };
    kit.begin({ x: noise(n * 0.05, 21) * E * 0.12 * drift, y: E * 0.03 + noise(n * 0.06, 33) * E * 0.08 * drift, z: noise(n * 0.07, 41) * E * 0.35 * drift + beat * E * 0.05, rx: noise(n * 0.09, 51) * 0.09 * drift, ry: noise(n * 0.08, 61) * 0.14 * drift, rz: -0.014 + noise(n * 0.1, 71) * 0.035 * drift, d: E * 7.5, lens });
    if (flow) { const at = flow.at(f); if (at >= 0) this.words(f, flow, at, still); waiting(kit, env, flow, f, E * 0.17); for (let i = at + 1; i <= at + 3 && i < flow.steps.length; i++) { const c = this.cut(i); kit.warm(c.m.sheet); if (c.icon) kit.warm(c.icon); } }
    kit.end();
  }
  private words(f: Frame, flow: Flow, c: number, still: boolean) {
    const { env, kit, E } = this, C = env.colors, ph = flow.steps[c].phrase, out = flow.leaving(c, f.t); if (out >= 1) return;
    // The first words of a phrase start nearer the middle, so one or two words never look lost.
    const away = still ? 0 : inOutCubic(out) * 1.6, shift = c - ph.from > 9 ? 0 : 1 - 0.62 * flow.roll(Math.min(ph.to, ph.from + 1), f.t, still) - (ph.to > ph.from + 1 ? 0.38 : 0) * flow.roll(Math.min(ph.to, ph.from + 2), f.t, still), lead = shift * 0.78, lag = flow.lag(c, f.t, still);
    const rows: Row[] = []; for (let i = Math.max(ph.from, c - 4); i <= c; i++) { const p = i - c + lag - away; rows.push({ step: flow.steps[i], m: this.cut(i).m, p, s: sizeAt(p - lead), y: 0 }); }
    stack(rows, -1 + lead, E * 0.245, E * 0.93);
    const dark = inkOn(C.accent) !== '#ffffff', ink = dark ? inkOn(C.accent) : C.bright, shade = mix(C.accent, dark ? '#ffffff' : '#000000', 0.27);
    for (const r of rows) {
      const fade = 1 - smooth((-r.p - 2.12) / 0.62); if (fade <= 0) continue;
      const { m, icon, iconSize } = this.cut(r.step.w.gi), a = arrive(f.t - r.step.w.start, r.step.rate, still), em = m.em, rtl = r.step.w.rtl, gone = 1 - smooth(out * 1.25), alpha = a.alpha * fade * gone;
      const [from, to] = boxSpan(r.step, f.t, still), s = r.s * (0.55 + 0.45 * a.pop), gap = em * 0.2, side = icon ? gap + iconSize : 0, mid = (m.x0 + m.x1) / 2, x = (rtl ? 0.5 : -0.5) * side * 0.72 * s;
      const pad = em * (dark ? 0.07 : 0.016), wide = Math.max(pad, (em * 0.5 - m.x1 + m.x0) / 2), blur = (a.blur * 0.06 + smooth(out) * 0.05) * em;
      kit.put(m.sheet, { x, y: r.y, s, px: mid, py: -m.mid, color: C.text, alpha, blur, box: to > from ? { x0: m.x0 - wide, x1: m.x1 + wide, y0: -m.A - pad * (dark ? 1 : 1.6), y1: m.D + pad * (dark ? 0.8 : 0.4), from, to, color: C.accent, shade, ink } : undefined });
      if (icon) { const q = iconPop(r.step, f.t, still), half = (m.x1 - m.x0) / 2 + wide + gap + iconSize / 2; kit.put(icon, { x: x + (rtl ? -half : half) * s, y: r.y, s: s * q.s, rz: q.rot, color: C.accent, alpha: alpha * q.alpha, blur }); }
    }
  }
  destroy() { this.kit.destroy(); }
}
export const fisheye = (icons: boolean): ThemeModule => ({ create: (h, e) => new Fisheye(h, e, icons) });
