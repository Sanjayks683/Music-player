/** Small pushes of the whole lyric layer, so any style leans into the words. Pure functions of song time. */
import { clamp, noise, outCubic, smooth, spring } from '../core/anim';
import type { Act, Cue, Reading } from '../core/meaning';
import type { Song } from '../core/types';
import type { Gesture } from './index';

type Kind = 'dip' | 'float' | 'jump' | 'hop' | 'shake' | 'blast' | 'roll' | 'push' | 'ease' | 'sway' | 'leanR' | 'leanL' | 'thud' | 'jolt' | 'sag';
export interface Move { kind: Kind; t: number; /** strength */ k: number; /** how long it is held before letting go */ hold: number; dur: number; negated: boolean; /** for hops: when each one lands */ steps: number[] }
const MOVES: Partial<Record<Act, [Kind, number]>> = {
  fall: ['dip', 1], sink: ['dip', 0.8], drown: ['dip', 0.8], down: ['dip', 0.8], heavy: ['dip', 1], low: ['dip', 0.6], hit: ['jolt', 1], rise: ['float', 1], fly: ['float', 1], up: ['float', 0.9], high: ['float', 0.9], climb: ['float', 0.7], hope: ['float', 0.5], wake: ['float', 0.6], plane: ['float', 0.6], bird: ['float', 0.5],
  jump: ['jump', 1], dance: ['hop', 1], party: ['hop', 0.7], laugh: ['hop', 0.5], shake: ['shake', 1], fear: ['shake', 0.7], anger: ['shake', 0.8], crazy: ['shake', 0.6], storm: ['shake', 0.45], lightning: ['shake', 0.6], explode: ['blast', 1], gun: ['jolt', 0.9], war: ['shake', 0.6], loud: ['push', 1], freeze: ['shake', 0.25],
  spin: ['roll', 1], turn: ['roll', 0.8], around: ['roll', 0.7], near: ['push', 0.9], big: ['push', 1], grow: ['push', 0.8], push: ['push', 0.8], open: ['push', 0.5], kiss: ['push', 0.45], away: ['ease', 1], leave: ['ease', 0.9], whisper: ['ease', 0.8], small: ['ease', 0.9], shrink: ['ease', 0.9], hide: ['ease', 0.7], silence: ['ease', 0.5], pull: ['ease', 0.7], fade: ['ease', 0.6], lonely: ['ease', 0.6],
  slow: ['sway', 0.7], dream: ['sway', 0.8], swing: ['sway', 1], float: ['sway', 0.9], boat: ['sway', 0.9], sea: ['sway', 0.7], drunk: ['sway', 1], sleep: ['sag', 0.8], wind: ['sway', 0.6], peace: ['sway', 0.4], run: ['leanR', 0.8], fast: ['leanR', 0.8], chase: ['leanR', 1], right: ['leanR', 1], slide: ['leanR', 0.7], car: ['leanR', 0.5], train: ['leanR', 0.6], left: ['leanL', 1], back: ['leanL', 0.7],
  love: ['thud', 0.7], beat: ['thud', 1], heartbreak: ['jolt', 0.8], break: ['jolt', 1], knife: ['jolt', 0.5], pain: ['jolt', 0.5], cry: ['sag', 0.6], melt: ['sag', 1], death: ['sag', 0.9], bend: ['roll', 0.4],
};

export function movesFor(song: Song, cues: (Cue | null)[], r: Reading): Move[] {
  const out: Move[] = [], busy = r.pace > 5 ? 0.6 : 1;
  for (const l of song.lines) {
    // Two per line at most, or the page never comes to rest.
    const here = [...new Set(l.words.map(w => cues[w.gi]).filter((c): c is Cue => !!c && !!MOVES[c.act]))].sort((a, b) => b.strength * MOVES[b.act]![1] - a.strength * MOVES[a.act]![1]).slice(0, 2);
    for (const c of here) {
      const [kind, amp] = MOVES[c.act]!, t = song.words[c.from]?.start ?? l.start, last = out.at(-1), k = amp * (0.55 + 0.45 * clamp(c.strength)) * busy * (last && last.kind === kind && t - last.t < 1.6 ? 0.5 : 1), left = Math.max(0, l.end - t);
      const steps = kind === 'hop' ? l.words.map(w => w.start).filter(s => s >= t - 0.01).reduce<number[]>((a, s) => (a.length < 6 && (!a.length || s - a[a.length - 1] >= 0.36) ? [...a, s] : a), []) : [];
      const hold = kind === 'sway' ? clamp(left, 1.4, 3.6) : clamp(left, 0.35, 1.7), tail = kind === 'sway' ? 1 : 1.3;
      const dur = c.negated ? 0.7 : kind === 'jump' ? 0.95 : kind === 'hop' ? (steps.at(-1) ?? t) - t + 0.36 : kind === 'shake' || kind === 'jolt' ? 0.8 : kind === 'blast' ? 1.2 : kind === 'roll' ? 1.9 : kind === 'thud' ? 1.6 : hold + tail;
      out.push({ kind, t, k, hold, dur, negated: c.negated, steps });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
const LIMIT = { move: 0.036, scale: 0.038, rot: 0.05 };
const soft = (v: number, m: number) => m * Math.tanh(v / m), arc = (p: number) => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p)), beat = (t: number) => (t <= 0 ? 0 : outCubic(t / 0.09) * Math.exp(-t * 7));
const g: Gesture = { x: 0, y: 0, rot: 0, scale: 1, alpha: 1 };

/** The push at song time t, or null when the page is at rest. `most` scales it (phone screens move less). */
export function gestureAt(moves: Move[], t: number, h: number, most: number): Gesture | null {
  let lo = 0, hi = moves.length; while (lo < hi) { const m = (lo + hi) >> 1; if (moves[m].t <= t) lo = m + 1; else hi = m; }
  let x = 0, y = 0, rot = 0, s = 0, any = false;
  for (let i = lo - 1; i >= 0 && t - moves[i].t < 6; i--) {
    const m = moves[i], T = t - m.t; if (T >= m.dur) continue; any = true;
    // Held back: it starts, then is caught before it gets anywhere.
    const k = m.k * (m.negated ? 0.55 * (1 - smooth((T - 0.1) / 0.55)) : 1), out = m.negated ? 1 : 1 - smooth((T - m.hold) / (m.dur - m.hold)), fade = 1 - smooth((T / m.dur - 0.7) / 0.3);
    switch (m.kind) {
      case 'dip': y += 0.026 * k * spring(T, 230, 14) * out; break;
      case 'float': y -= 0.029 * k * spring(T, 70, 13) * out; x += 0.003 * k * Math.sin(T * 2.4) * out; break;
      case 'jump': y -= k * (0.034 * arc(T / 0.44) + 0.009 * arc((T - 0.44) / 0.24)); y += 0.006 * k * beat(T - 0.44); break;
      case 'hop': m.steps.forEach((a, j) => { y -= 0.02 * k * arc((t - a) / 0.34); rot += 0.006 * k * (j % 2 ? -1 : 1) * arc((t - a) / 0.34); }); break;
      case 'shake': case 'blast': { const e = Math.exp(-T * 4) * fade * k * (m.kind === 'blast' ? 1.5 : 1); x += 0.009 * e * noise(T * 19, 1.3); y += 0.008 * e * noise(T * 21, 7.7); rot += 0.009 * e * noise(T * 16, 3.1); if (m.kind === 'blast') s += 0.034 * k * beat(T) * 1.4 * fade; break; }
      case 'roll': { const p = T / m.dur; rot += 0.05 * k * Math.sin(p * Math.PI * 2) * (1 - p) * 1.25; break; }
      case 'push': s += 0.035 * k * spring(T, 210, 17) * out; break;
      case 'ease': s -= 0.034 * k * smooth(T / 0.8) * out; break;
      case 'sway': { const e = smooth(T / 0.7) * out * k; x += 0.014 * e * Math.sin(T * 2); rot += 0.014 * e * Math.sin(T * 2 + 0.7); y += 0.004 * e * Math.sin(T * 4); break; }
      case 'leanR': case 'leanL': x += (m.kind === 'leanR' ? 1 : -1) * 0.02 * k * spring(T, 200, 19) * out; break;
      case 'thud': s += 0.02 * k * (beat(T) + 0.7 * beat(T - 0.22) + 0.7 * beat(T - 0.86) + 0.5 * beat(T - 1.08)) * fade; break;
      case 'jolt': { const e = clamp(T / 0.025) * Math.exp(-T * 6) * k * fade; rot += 0.022 * e * Math.cos(T * 34); x += 0.008 * e * Math.sin(T * 41); y += 0.006 * e * Math.cos(T * 37); break; }
      case 'sag': y += 0.014 * k * smooth(T / 1.1) * out; break;
    }
  }
  if (!any) return null;
  g.x = soft(x, LIMIT.move) * h * most; g.y = soft(y, LIMIT.move) * h * most; g.rot = soft(rot, LIMIT.rot) * most; g.scale = 1 + soft(s, LIMIT.scale) * most; return g;
}
