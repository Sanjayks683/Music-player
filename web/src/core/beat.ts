import type { Beat, Cursor } from './types';
import { approach, noise } from './anim';

export interface VocalFrame {
  /** Normalized vocal-band prominence 0..1 (310 Hz - 5.7 kHz above adaptive track floor). */
  level: number;
  /** True when singing voice / vocal presence is actively heard (with hysteresis). */
  active: boolean;
  /** True for one frame when a fresh syllable/consonant onset lands inside active vocals. */
  onset: boolean;
  /** 0..1 confidence that current midrange energy is voice rather than pure kick/hi-hat. */
  confidence: number;
}

/** Turns raw spectrum frames into beats and vocal-band activity. Without a feed it makes gentle motion from the lyric timing instead. */
export class BeatTracker {
  readonly beat: Beat = { level: 0, bass: 0, mid: 0, high: 0, pulse: 0, onset: false, count: 0, bands: new Float32Array(32) };
  readonly vocal: VocalFrame = { level: 0, active: false, onset: false, confidence: 0 };
  private raw = new Float32Array(32); private peakHold = new Float32Array(32); private age = 99; private peak = 0.25;
  private fluxAvg = 0; private midFluxAvg = 0; private prevBass = 0; private prevMid = 0; private since = 9; private lastGi = -2;
  private vFloor = 0.08; private vRaw = 0; private vConfRaw = 0; private vFluxAvg = 0; private prevVocal = 0; private vHold = 0;
  private pendingVocalOnset = false; private lastVocalOnsetAt = -9;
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
    let s = 0, bass = 0, mid = 0, coreVocal = 0, presence = 0, air = 0;
    for (let i = 0; i < 32; i++) {
      const v = b[i] ?? 0; s += v; this.raw[i] = v;
      if (v > this.peakHold[i]) this.peakHold[i] = v;
      if (i < 7) bass += v;
      else if (i < 14) mid += v;
      // Spectrum.kt spans 40 Hz - 12 kHz log-spaced: 11..22 (~310 Hz - 2.7 kHz) = vocal F0/formants, 23..26 (~2.7 - 5.7 kHz) = consonants/presence.
      if (i >= 11 && i <= 22) coreVocal += v;
      else if (i >= 23 && i <= 26) presence += v;
      else if (i >= 27) air += v;
    }
    if (s <= 0.02) return;
    this.age = 0; bass /= 7; mid /= 7; coreVocal /= 12; presence /= 4; air /= 5;
    const vocalE = coreVocal * 0.78 + presence * 0.22;
    const sideE = bass * 0.6 + air * 0.4;
    if (!this.primed) {
      this.primed = true;
      this.prevBass = bass;
      this.prevMid = mid;
      this.prevVocal = vocalE;
      this.vFloor = Math.min(0.42, Math.max(0.05, vocalE * 0.65));
      return;
    }
    // Adapt ambient floor slowly upward so sustained backing tracks don't look like vocals, and faster downward in quiet passages.
    this.vFloor = vocalE < this.vFloor
      ? Math.max(0.04, this.vFloor * 0.94 + vocalE * 0.06)
      : Math.min(0.55, this.vFloor * 0.996 + vocalE * 0.004);
    this.vRaw = Math.min(1, Math.max(0, (vocalE - this.vFloor * 0.9) / Math.max(0.18, 0.9 - this.vFloor * 0.5)));
    const dominance = coreVocal / Math.max(0.08, sideE * 0.85 + coreVocal);
    this.vConfRaw = Math.min(1, Math.max(0, (dominance - 0.24) / 0.48));

    const g = 0.85 / Math.max(0.08, this.peak);
    const flux = Math.max(0, bass - this.prevBass) * g, midFlux = Math.max(0, mid - this.prevMid) * g;
    const vocalFlux = Math.max(0, vocalE - this.prevVocal);
    const kickHit = flux > 0.065 && flux > this.fluxAvg * 1.9;
    const snareHit = midFlux > 0.095 && midFlux > this.midFluxAvg * 2.4;
    if ((kickHit || snareHit) && wallNow - this.lastOnsetAt > 0.18) { this.pendingOnset = true; this.lastOnsetAt = wallNow; }
    // Reject pure sub-bass drum transients so kick hits don't impersonate sung syllables.
    const bassJump = Math.max(0, bass - this.prevBass);
    const voicedJump = vocalFlux > 0.055 && vocalFlux > this.vFluxAvg * 1.65 && (bassJump <= vocalFlux * 2.1 || coreVocal > bass * 0.65);
    if (voicedJump && this.vConfRaw >= 0.35 && wallNow - this.lastVocalOnsetAt > 0.14) {
      this.pendingVocalOnset = true;
      this.lastVocalOnsetAt = wallNow;
    }
    this.fluxAvg = this.fluxAvg * 0.9 + flux * 0.1; this.midFluxAvg = this.midFluxAvg * 0.9 + midFlux * 0.1;
    this.vFluxAvg = this.vFluxAvg * 0.88 + vocalFlux * 0.12;
    this.prevBass = bass; this.prevMid = mid; this.prevVocal = vocalE;
  }
  get live() { return this.age < 1.5; }
  step(dt: number, now: number, playing: boolean, cur: Cursor): Beat {
    const b = this.beat, v = this.vocal, wall = this.clock();
    while (this.queue.length && this.queue[0].at <= wall - this.delay) this.ingest(this.queue.shift()!.b, wall);
    this.age += dt; this.since += dt; b.onset = false; v.onset = false;
    if (this.live) {
      // Clear stale vocal state quickly on digital silence (BeatTap stops sending frames when s.silent is true).
      if (this.age > 0.22) { this.vRaw = 0; this.vConfRaw = 0; this.pendingVocalOnset = false; }
      const R = this.peakHold, mean = (a: number, z: number) => { let s = 0; for (let i = a; i < z; i++) s += R[i]; return s / (z - a); };
      const bass = mean(0, 7), mid = mean(7, 20), high = mean(20, 32), lvl = bass * 0.5 + mid * 0.35 + high * 0.15;
      this.peak = Math.max(lvl, this.peak * 0.5 ** (dt / 5), 0.08); const g = 0.85 / this.peak;
      const ease = (x: number, y: number) => approach(x, Math.min(1, y * g), dt, y * g > x ? 0.004 : 0.075);
      b.bass = ease(b.bass, bass); b.mid = ease(b.mid, mid); b.high = ease(b.high, high); b.level = ease(b.level, lvl);
      for (let i = 0; i < 32; i++) { b.bands[i] = ease(b.bands[i], R[i]); R[i] = this.raw[i]; }
      if (this.pendingOnset && this.since > 0.16) { b.onset = true; this.pendingOnset = false; } else if (this.pendingOnset) { this.pendingOnset = false; }
      // Smooth vocal presence with hysteresis so brief unvoiced consonants don't flicker active state off.
      v.level = approach(v.level, this.vRaw, dt, this.vRaw > v.level ? 0.015 : 0.09);
      v.confidence = approach(v.confidence, this.vConfRaw, dt, 0.08);
      if (this.vRaw >= 0.24 && this.vConfRaw >= 0.35) { this.vHold = 0.12; v.active = true; }
      else if (this.vHold > 0 && this.vRaw >= 0.14) { this.vHold = Math.max(0, this.vHold - dt); v.active = true; }
      else { this.vHold = 0; v.active = false; }
      if (this.pendingVocalOnset) { if (v.active) v.onset = true; this.pendingVocalOnset = false; }
    } else if (playing) {
      this.pendingVocalOnset = false; this.vHold = 0; v.active = false; v.level = approach(v.level, 0, dt, 0.2); v.confidence = approach(v.confidence, 0, dt, 0.2);
      const sing = cur.gap ? 0.22 : 0.5, tgt = sing + noise(now * 0.9, 3) * 0.18;
      if (cur.gi !== this.lastGi && cur.gi >= 0 && this.since > 0.28) b.onset = true;
      b.level = approach(b.level, tgt, dt, 0.18); b.bass = approach(b.bass, tgt * (0.75 + b.pulse * 0.5), dt, 0.08); b.mid = approach(b.mid, tgt * 0.9, dt, 0.12); b.high = approach(b.high, tgt * 0.6, dt, 0.12);
      for (let i = 0; i < 32; i++) b.bands[i] = approach(b.bands[i], Math.max(0, tgt * (0.95 - i / 60) + noise(now * 2.2, i * 0.7) * 0.3), dt, 0.07);
    } else {
      this.primed = false; this.pendingOnset = false; this.pendingVocalOnset = false; this.vHold = 0; this.vRaw = 0; this.vConfRaw = 0; this.vFloor = 0.08;
      v.active = false; v.level = approach(v.level, 0, dt, 0.25); v.confidence = approach(v.confidence, 0, dt, 0.25);
      this.peakHold.fill(0); this.queue.length = 0; b.level = approach(b.level, 0, dt, 0.35); b.bass = approach(b.bass, 0, dt, 0.35); b.mid = approach(b.mid, 0, dt, 0.35); b.high = approach(b.high, 0, dt, 0.35); for (let i = 0; i < 32; i++) b.bands[i] = approach(b.bands[i], 0, dt, 0.3);
    }
    this.lastGi = cur.gi;
    if (b.onset) { b.pulse = 1; b.count++; this.since = 0; } else b.pulse = approach(b.pulse, 0, dt, 0.08);
    return b;
  }
}
