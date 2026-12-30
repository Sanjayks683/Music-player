import type { Beat, Cursor } from './types';
import { approach, noise } from './anim';

/** Turns raw spectrum frames into beats. Without a feed it makes gentle motion from the lyric timing instead. */
export class BeatTracker {
  readonly beat: Beat = { level: 0, bass: 0, mid: 0, high: 0, pulse: 0, onset: false, count: 0, bands: new Float32Array(32) };
  private raw = new Float32Array(32); private peakHold = new Float32Array(32); private age = 99; private peak = 0.25;
  private fluxAvg = 0; private midFluxAvg = 0; private prevBass = 0; private prevMid = 0; private since = 9; private lastGi = -2;
  private primed = false; private pendingOnset = false; private lastOnsetAt = -9; private delay = 0; private queue: { at: number; b: Float32Array }[] = [];
  constructor(private clock = () => performance.now() / 1000) {}
  /** Optional output delay in seconds (0..1.5) to hold live audio analysis back for Bluetooth audio. */
  setDelay(seconds: number) {
    const d = Math.max(0, Math.min(1.5, Number.isFinite(seconds) ? seconds : 0));
    if (Math.abs(d - this.delay) < 0.005) return;
    this.delay = d; this.queue.length = 0;
  }
  /** 32 log-spaced magnitudes, 0..1. Silence (all zero) counts as no feed. */
  feed(b: ArrayLike<number>) {
    const now = this.clock();
    if (this.delay > 0.005) {
      const copy = new Float32Array(32); let s = 0;
      for (let i = 0; i < 32; i++) s += (copy[i] = b[i] ?? 0);
      if (s > 0.02) { this.queue.push({ at: now, b: copy }); if (this.queue.length > 260) this.queue.shift(); }
      return;
    }
    this.ingest(b, now);
  }
  private ingest(b: ArrayLike<number>, wallNow: number) {
    let s = 0, bass = 0, mid = 0;
    for (let i = 0; i < 32; i++) {
      const v = b[i] ?? 0; s += v; this.raw[i] = v;
      if (v > this.peakHold[i]) this.peakHold[i] = v;
      if (i < 7) bass += v; else if (i < 14) mid += v;
    }
    if (s <= 0.02) return;
    this.age = 0; bass /= 7; mid /= 7;
    if (!this.primed) { this.primed = true; this.prevBass = bass; this.prevMid = mid; return; }
    const g = 0.85 / Math.max(0.08, this.peak);
    const flux = Math.max(0, bass - this.prevBass) * g, midFlux = Math.max(0, mid - this.prevMid) * g;
    const kickHit = flux > 0.065 && flux > this.fluxAvg * 1.9;
    const snareHit = midFlux > 0.095 && midFlux > this.midFluxAvg * 2.4;
    if ((kickHit || snareHit) && wallNow - this.lastOnsetAt > 0.18) { this.pendingOnset = true; this.lastOnsetAt = wallNow; }
    this.fluxAvg = this.fluxAvg * 0.9 + flux * 0.1; this.midFluxAvg = this.midFluxAvg * 0.9 + midFlux * 0.1;
    this.prevBass = bass; this.prevMid = mid;
  }
  get live() { return this.age < 1.5; }
  step(dt: number, now: number, playing: boolean, cur: Cursor): Beat {
    const b = this.beat, wall = this.clock();
    while (this.queue.length && this.queue[0].at <= wall - this.delay) this.ingest(this.queue.shift()!.b, wall);
    this.age += dt; this.since += dt; b.onset = false;
    if (this.live) {
      const R = this.peakHold, mean = (a: number, z: number) => { let s = 0; for (let i = a; i < z; i++) s += R[i]; return s / (z - a); };
      const bass = mean(0, 7), mid = mean(7, 20), high = mean(20, 32), lvl = bass * 0.5 + mid * 0.35 + high * 0.15;
      this.peak = Math.max(lvl, this.peak * 0.5 ** (dt / 5), 0.08); const g = 0.85 / this.peak;
      const ease = (x: number, y: number) => approach(x, Math.min(1, y * g), dt, y * g > x ? 0.004 : 0.075);
      b.bass = ease(b.bass, bass); b.mid = ease(b.mid, mid); b.high = ease(b.high, high); b.level = ease(b.level, lvl);
      for (let i = 0; i < 32; i++) { b.bands[i] = ease(b.bands[i], R[i]); R[i] = this.raw[i]; }
      if (this.pendingOnset && this.since > 0.16) { b.onset = true; this.pendingOnset = false; } else if (this.pendingOnset) { this.pendingOnset = false; }
    } else if (playing) {
      const sing = cur.gap ? 0.22 : 0.5, tgt = sing + noise(now * 0.9, 3) * 0.18;
      if (cur.gi !== this.lastGi && cur.gi >= 0 && this.since > 0.28) b.onset = true;
      b.level = approach(b.level, tgt, dt, 0.18); b.bass = approach(b.bass, tgt * (0.75 + b.pulse * 0.5), dt, 0.08); b.mid = approach(b.mid, tgt * 0.9, dt, 0.12); b.high = approach(b.high, tgt * 0.6, dt, 0.12);
      for (let i = 0; i < 32; i++) b.bands[i] = approach(b.bands[i], Math.max(0, tgt * (0.95 - i / 60) + noise(now * 2.2, i * 0.7) * 0.3), dt, 0.07);
    } else { this.primed = false; this.pendingOnset = false; this.peakHold.fill(0); this.queue.length = 0; b.level = approach(b.level, 0, dt, 0.35); b.bass = approach(b.bass, 0, dt, 0.35); b.mid = approach(b.mid, 0, dt, 0.35); b.high = approach(b.high, 0, dt, 0.35); for (let i = 0; i < 32; i++) b.bands[i] = approach(b.bands[i], 0, dt, 0.3); }
    this.lastGi = cur.gi;
    if (b.onset) { b.pulse = 1; b.count++; this.since = 0; } else b.pulse = approach(b.pulse, 0, dt, 0.08);
    return b;
  }
}
