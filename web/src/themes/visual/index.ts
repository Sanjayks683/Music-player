/** A centred stack, one word per row, with a filled icon in front of every word that has one. */
import type { Env, Frame, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { clamp, inOutCubic, noise, smooth } from '../../core/anim';
import { mix } from '../../core/color';
import { Flow, unit, arrive, iconPop, stack, waiting, type Row } from '../fisheye/flow';
import { Kit, type Metric, type Sheet } from '../fisheye/kit';

interface Cut { m: Metric; icon: Sheet | null; iconSize: number }
class Visual implements ThemeInstance {
  private kit: Kit; private flow: Flow | null = null; private cuts: Cut[] = []; private E = 100;
  constructor(host: HTMLElement, private env: Env) { this.kit = new Kit(host, env); this.restyle(); }
  setSong(s: Song | null) { this.flow = s ? new Flow(s, true) : null; this.kit.forget(); this.cuts = []; }
  restyle() { const { env } = this; this.E = unit(env) * 0.08 * env.scale; this.kit.restyle(); this.cuts = []; }
  private cut(i: number): Cut {
    let c = this.cuts[i]; if (c) return c; const { env, E } = this, { w, icon } = this.flow!.steps[i], room = env.w * 0.78, m = this.kit.word(w.text, w.script, E, icon ? Math.max(room * 0.6, room - E * 1.15) : room, env.h * 0.22, 1.2), size = m.em * 0.94;
    return (this.cuts[i] = { m, icon: icon ? this.kit.icon(icon, size) : null, iconSize: size });
  }
  frame(f: Frame) {
    const { env, kit, flow, E } = this, still = env.reduceMotion, n = f.now, d = still ? 0 : 1;
    kit.begin({ x: noise(n * 0.06, 3) * E * 0.22 * d, y: noise(n * 0.07, 8) * E * 0.16 * d, z: 0, rx: -(f.pointer.y / env.h - 0.5) * f.pointer.power * 0.3, ry: (f.pointer.x / env.w - 0.5) * f.pointer.power * 0.5, rz: 0, d: E * 16 });
    if (flow) { const at = flow.at(f); if (at >= 0) this.words(f, flow, at, still); waiting(kit, env, flow, f, E * 0.26); for (let i = at + 1; i <= at + 3 && i < flow.steps.length; i++) { const c = this.cut(i); kit.warm(c.m.sheet); if (c.icon) kit.warm(c.icon); } }
    kit.end();
  }
  private words(f: Frame, flow: Flow, c: number, still: boolean) {
    const { env, kit, E } = this, C = env.colors, ph = flow.steps[c].phrase, out = flow.leaving(c, f.t); if (out >= 1) return;
    const lag = flow.lag(c, f.t, still), away = still ? 0 : inOutCubic(out) * 1.1, rows: Row[] = [], half = env.h / 2;
    for (let i = Math.max(ph.from, c - 6); i <= c; i++) { const st = flow.steps[i], sung = st.next === Infinity ? 1 : 1 - smooth((f.t - st.next) / 0.18), p = i - c + lag - away; rows.push({ step: st, m: this.cut(i).m, p, s: 1 + 0.15 * sung - 0.035 * clamp(-p - 1, 0, 4), y: 0 }); }
    stack(rows, 0, E * 0.33, E * 1.28);
    // The stack grows downward from the middle over the first few words, then holds its line and rolls.
    let low = Math.min(E * 1.75, half - E * 1.05); if (c - ph.from < 12) for (let i = 1; i <= 4; i++) low -= E * [0.75, 0.55, 0.3, 0.15][i - 1] * (ph.from + i <= c ? 1 - flow.roll(ph.from + i, f.t, still) : 1);
    for (const r of rows) {
      const { m, icon, iconSize } = this.cut(r.step.w.gi), y = Math.min(low + r.y, half - (m.D + m.mid) * r.s - E * 0.08), a = arrive(f.t - r.step.w.start, r.step.rate, still), em = m.em, rtl = r.step.w.rtl;
      const top = smooth((y - m.mid * r.s + half - E * 0.1) / (E * 0.9)), alpha = a.alpha * top * (1 - smooth(out * 1.2)) * (1 - 0.8 * smooth((-r.p - 0.5) / 4.6)) * (1 - smooth((-r.p - 4.1) / 0.8)); if (alpha <= 0.004) continue;
      const lit = r.step.next === Infinity ? 1 : 1 - smooth((f.t - r.step.next) / 0.18), s = r.s * a.pop * (still ? 1 : 1 + 0.018 * f.beat.pulse * lit), gap = em * 0.2, side = icon ? gap + iconSize : 0, x = (rtl ? -0.5 : 0.5) * side * s, blur = (a.blur * 0.06 + smooth(out) * 0.05) * em;
      kit.put(m.sheet, { x, y, s, px: (m.x0 + m.x1) / 2, py: -m.mid, color: mix(C.text, C.bright, lit), alpha, blur });
      if (icon) { const q = iconPop(r.step, f.t, still), h = (m.x1 - m.x0) / 2 + gap + iconSize / 2; kit.put(icon, { x: x + (rtl ? h : -h) * s, y, s: s * q.s, rz: q.rot, color: C.accent, alpha: alpha * q.alpha, blur }); }
    }
  }
  destroy() { this.kit.destroy(); }
}
export default { create: (h, e) => new Visual(h, e) } satisfies ThemeModule;
