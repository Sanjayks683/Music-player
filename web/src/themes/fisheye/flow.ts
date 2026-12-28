/** When words arrive, roll up and leave: pure functions of song time, shared by the one-word-per-row themes. */
import type { Env, Frame, Song, Word } from '../../core/types';
import { clamp, outBack, outCubic, prog, smooth, spring } from '../../core/anim';
import { mix } from '../../core/color';
import { iconFor, type Icon } from '../../core/icons';
import type { Kit, Metric } from './kit';

/** Words between two silences. The stack is empty before it starts and clears again after `leave`. */
export interface Phrase { from: number; to: number; start: number; leave: number }
export interface Step { w: Word; icon: Icon | null; phrase: Phrase; /** speeds springs up when the next word is close behind */ rate: number; /** when the next word takes over */ next: number }
export interface Row { step: Step; m: Metric; /** place in the stack: 0 = current, -1 = the one before, 1 = about to enter */ p: number; s: number; /** optical middle, relative to the anchor row */ y: number }

export class Flow {
  steps: Step[] = []; private phrases: Phrase[] = [];
  constructor(readonly song: Song, icons: boolean) {
    const ws = song.words, title = song.sync === 'title'; let ph: Phrase | null = null;
    ws.forEach((w, i) => {
      const n = ws[i + 1], quiet = n ? n.start - w.end : Infinity; ph ??= { from: i, to: i, start: w.start, leave: Infinity }; ph.to = i;
      const last = quiet > (title ? 0.8 : 2.4); if (last) ph.leave = title && n ? n.start - 0.62 : w.end + 1;
      this.steps.push({ w, icon: icons ? iconFor(w) : null, phrase: ph, rate: last ? 1 : clamp(0.34 / Math.max(0.03, n.start - w.start), 1, 3.4), next: last ? Infinity : n.start });
      if (last) { this.phrases.push(ph); ph = null; }
    });
  }
  /** Latest word that has started. The cursor can briefly belong to the next song while its fonts load, hence the cap. */
  at(f: Frame) { return Math.min(f.cur.gi, this.steps.length - 1); }
  /** 0 → 1 as word i makes the stack roll up by one row. */
  roll(i: number, t: number, still: boolean) { const { w, rate } = this.steps[i], d = (t - w.start) * rate; return still ? outCubic(d / 0.26) : spring(d, 380, 28); }
  /** How far the stack still has to roll, in rows. */
  lag(c: number, t: number, still: boolean) { let s = 0; for (let i = Math.max(this.steps[c].phrase.from, c - 8); i <= c; i++) s += 1 - this.roll(i, t, still); return s; }
  /** 0 → 1 while the stack clears at the end of a phrase. */
  leaving(c: number, t: number) { const l = this.steps[c].phrase.leave; return prog(t, l, l + 0.55); }
  /** Silence around t long enough for the waiting dots: [from, to], or null. */
  quiet(t: number): [number, number] | null {
    const { phrases: p, song } = this; if (song.sync === 'title') return null; let i = -1; while (i + 1 < p.length && p[i + 1].start <= t) i++;
    const a = i < 0 ? 0 : p[i].leave + 0.45, b = i + 1 < p.length ? p[i + 1].start - 0.3 : Math.max(song.duration, a); return t >= a && t <= b && b - a > 1.1 ? [a, b] : null;
  }
}

/** Size unit: 1478 on the tablet in landscape. Single words are narrow, so portrait can go bigger than its width suggests. */
export const unit = (env: Env) => Math.min(env.w * 1.45, env.h * 1.6);

/** Stack rows tightly by the ink they really have; the row at place `anchor` sits at y = 0. */
export function stack(rows: Row[], anchor: number, gap: number, pitch: number) {
  let base = 0; rows.forEach((r, i) => { const q = rows[i - 1]; if (q) base += Math.max(q.m.D, q.m.em * 0.08) * q.s + gap * (q.s + r.s) * 0.5 + r.m.A * r.s; r.y = base - r.m.mid * r.s; });
  const n = rows.length - 1, f = anchor - rows[0].p, i = clamp(Math.floor(f), 0, Math.max(0, n - 1)), at = n ? rows[i].y + (rows[i + 1].y - rows[i].y) * clamp(f - i) : rows[0].y;
  const y0 = at + (f < 0 ? f : f > n ? f - n : 0) * pitch; for (const r of rows) r.y -= y0;
}

/** Shared word arrival: how visible, how soft and how big (1 = resting) a word is `t` seconds after it starts. */
export function arrive(t: number, rate: number, still: boolean) { const d = t * rate; return { alpha: smooth(d / 0.12), blur: still ? 0 : (1 - outCubic(d / 0.15)), pop: still ? 1 : 0.8 + 0.2 * spring(d, 400, 22), rise: still ? 0 : 1 - spring(d, 400, 26) }; }
/** Visible span of the highlight box: wipes in and out in reading direction. */
export function boxSpan(s: Step, t: number, still: boolean): [number, number] {
  const a = outCubic(((t - s.w.start) * s.rate) / 0.12), b = s.next === Infinity ? 0 : clamp((t - s.next) / Math.min(0.2, Math.max(0.08, (s.next - s.w.start) * 0.55))) ** 1.6;
  if (still) return b >= 0.5 ? [0, 0] : [0, 1]; return s.w.rtl ? [1 - a, 1 - b] : [b, a];
}
/** Icons spring in with a small twist just after their word. */
export function iconPop(s: Step, t: number, still: boolean) { const d = (t - s.w.start - 0.04) * s.rate, k = still ? clamp(d / 0.12) : spring(d, 420, 17); return { s: Math.max(0, k), rot: still ? 0 : (-12 * Math.PI / 180) * (1 - k), alpha: smooth(d / 0.09) }; }

/** Three dots that breathe while nobody sings. Drawn through the theme's own camera, so they bend and tilt with it. */
export function waiting(kit: Kit, env: Env, flow: Flow, f: Frame, size: number, x = 0, y = 0) {
  const q = flow.quiet(f.t); if (!q) return; const [a, b] = q, last = b >= flow.song.duration - 0.31, C = env.colors, disc = kit.disc(size);
  for (let i = 0; i < 3; i++) {
    const inn = env.reduceMotion ? smooth((f.t - a) / 0.4) : outBack(clamp((f.t - a - i * 0.09) / 0.5), 1.4), out = last ? 1 - smooth((f.t - b + 1.5) / 1.5) : 1 - smooth((f.t - b + 0.34 - i * 0.05) / 0.22);
    const wave = Math.max(0, Math.sin(f.now * 2.1 - i * 0.85)) ** 2, s = (env.reduceMotion ? 0.85 : 0.72 + 0.32 * wave + 0.16 * f.beat.pulse * (i === 1 ? 1 : 0.5)) * Math.max(0, inn) * out;
    kit.put(disc, { x: x + (i - 1) * size * 2.1, y: y - (env.reduceMotion ? 0 : wave * size * 0.22), s, color: mix(C.accent, C.text, wave), alpha: (0.5 + 0.5 * wave) * out * clamp(inn) });
  }
}
