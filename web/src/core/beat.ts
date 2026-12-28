import type { Beat, Cursor } from './types';
import { approach, noise } from './anim';

/** Turns raw spectrum frames into beats. Without a feed it makes gentle motion from the lyric timing instead. */
export class BeatTracker {
  readonly beat: Beat = { level: 0, bass: 0, mid: 0, high: 0, pulse: 0, onset: false, count: 0, bands: new Float32Array(32) };
  private raw = new Float32Array(32); private age = 99; private peak = 0.25; private avg = 0; private prevBass = 0; private since = 9; private lastGi = -2; private fresh = false;
  /** 32 log-spaced magnitudes, 0..1. Silence (all zero) counts as no feed. */
  feed(b: ArrayLike<number>) { let s = 0; for (let i = 0; i < 32; i++) s += this.raw[i] = b[i] ?? 0; if (s > 0.02) { this.age = 0; this.fresh = true; } }
  get live() { return this.age < 1.5; }
  step(dt: number, now: number, playing: boolean, cur: Cursor): Beat {
    const b = this.beat; this.age += dt; this.since += dt; b.onset = false;
    if (this.live) {
      const R = this.raw, mean = (a: number, z: number) => { let s = 0; for (let i = a; i < z; i++) s += R[i]; return s / (z - a); };
      const bass = mean(0, 7), mid = mean(7, 20), high = mean(20, 32), lvl = bass * 0.5 + mid * 0.35 + high * 0.15;
      this.peak = Math.max(lvl, this.peak * 0.5 ** (dt / 6), 0.08); const g = 0.85 / this.peak;
      const ease = (x: number, y: number) => approach(x, Math.min(1, y * g), dt, y * g > x ? 0.012 : 0.09);
      b.bass = ease(b.bass, bass); b.mid = ease(b.mid, mid); b.high = ease(b.high, high); b.level = ease(b.level, lvl);
      for (let i = 0; i < 32; i++) b.bands[i] = ease(b.bands[i], R[i]);
      if (this.fresh) { const flux = Math.max(0, bass - this.prevBass) * g; if (flux > 0.09 && flux > this.avg * 2.2 && this.since > 0.24) b.onset = true; this.avg = this.avg * 0.93 + flux * 0.07; this.prevBass = bass; this.fresh = false; }
    } else if (playing) {
      const sing = cur.gap ? 0.22 : 0.5, tgt = sing + noise(now * 0.9, 3) * 0.18;
      if (cur.gi !== this.lastGi && cur.gi >= 0 && this.since > 0.28) b.onset = true;
      b.level = approach(b.level, tgt, dt, 0.18); b.bass = approach(b.bass, tgt * (0.75 + b.pulse * 0.5), dt, 0.08); b.mid = approach(b.mid, tgt * 0.9, dt, 0.12); b.high = approach(b.high, tgt * 0.6, dt, 0.12);
      for (let i = 0; i < 32; i++) b.bands[i] = approach(b.bands[i], Math.max(0, tgt * (0.95 - i / 60) + noise(now * 2.2, i * 0.7) * 0.3), dt, 0.07);
    } else { b.level = approach(b.level, 0, dt, 0.35); b.bass = approach(b.bass, 0, dt, 0.35); b.mid = approach(b.mid, 0, dt, 0.35); b.high = approach(b.high, 0, dt, 0.35); for (let i = 0; i < 32; i++) b.bands[i] = approach(b.bands[i], 0, dt, 0.3); }
    this.lastGi = cur.gi;
    if (b.onset) { b.pulse = 1; b.count++; this.since = 0; } else b.pulse = approach(b.pulse, 0, dt, 0.09);
    return b;
  }
}
