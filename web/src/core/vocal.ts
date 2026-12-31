/** Real-time vocal-band fine-tuner for line-synced lyrics. Gently holds words when vocals haven't started or paused, snaps smoothly on voiced syllable onsets, and learns small per-song master bias. */
import { clamp } from './anim';
import type { VocalFrame } from './beat';
import type { Song } from './types';

const MAX_LAG = 0.55;
const MAX_LEAD = 0.28;

function lineIndexAt(song: Song, t: number): number {
  const L = song.lines;
  if (!L.length) return -1;
  let lo = 0, hi = L.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (L[m].start <= t) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}

export class VocalAligner {
  private songId = '';
  private drift = 0;
  private lineIdx = -2;
  private lineHeard = false;
  private lineBias = 0;
  private biasSamples = 0;
  private lastRawT = 0;
  private lastOutT = 0;
  private lastActive = false;
  private silentFor = 0;

  /** Current alignment offset applied to raw song time (seconds, negative = holding words back). */
  get offset() { return this.drift; }
  /** Learned per-song vocal-entry bias (seconds). */
  get learnedBias() { return this.lineBias; }
  get samples() { return this.biasSamples; }

  reset(clearBias = true) {
    this.drift = 0;
    this.lineIdx = -2;
    this.lineHeard = false;
    this.lastActive = false;
    this.silentFor = 0;
    if (clearBias) {
      this.songId = '';
      this.lineBias = 0;
      this.biasSamples = 0;
    }
  }

  /**
   * Maps raw playback time `rawT` to vocal-aligned lyric time `lyricT`.
   * Leaves real word-synced songs (`sync === 'word'`), title stand-ins, and sessions without live audio completely untouched.
   */
  step(song: Song | null, rawT: number, dt: number, playing: boolean, seeked: boolean, liveAudio: boolean, vocal: VocalFrame): number {
    if (!song || !song.lines.length || song.sync === 'word' || song.sync === 'title') {
      if (this.songId || this.drift) this.reset(true);
      this.lastRawT = this.lastOutT = rawT;
      return rawT;
    }
    if (song.id !== this.songId) {
      this.reset(true);
      this.songId = song.id;
      this.lastRawT = this.lastOutT = rawT;
    }
    if (!playing || !liveAudio) {
      this.silentFor = 0;
      this.lastActive = vocal.active;
      if (playing && !seeked && Math.abs(rawT - this.lastRawT) <= 0.6) {
        // The audio feed went quiet mid-song: let go of the hold gradually so the words never jump or step back.
        const eased = rawT + this.drift * Math.exp(-dt / 0.3);
        const outT = Math.abs(eased - rawT) < 0.004 ? rawT : Math.max(eased, Math.min(this.lastOutT, rawT + MAX_LEAD));
        this.drift = outT - rawT;
        this.lastRawT = rawT;
        this.lastOutT = outT;
        return outT;
      }
      if (seeked || !liveAudio) {
        this.drift = 0;
        this.lastRawT = this.lastOutT = rawT;
      } else {
        this.lastRawT = rawT;
        this.lastOutT = rawT + this.drift;
      }
      return rawT + this.drift;
    }
    if (seeked || Math.abs(rawT - this.lastRawT) > 0.6) {
      const target = this.biasSamples >= 2 ? this.lineBias : 0;
      this.drift = target;
      this.lineIdx = lineIndexAt(song, rawT + target);
      this.lineHeard = vocal.active && vocal.confidence >= 0.35;
      this.silentFor = 0;
      this.lastActive = vocal.active;
      this.lastRawT = rawT;
      this.lastOutT = rawT + target;
      return this.lastOutT;
    }

    const baseTarget = this.biasSamples >= 2 ? this.lineBias : 0;
    const li = lineIndexAt(song, rawT + baseTarget);
    const curLine = li >= 0 ? song.lines[li] : null;
    const nextLine = song.lines[li + 1] ?? null;

    if (li !== this.lineIdx) {
      this.lineIdx = li;
      this.lineHeard = vocal.active && vocal.confidence >= 0.35;
      this.silentFor = 0;
    }

    // Learn subtle per-song master offset from clean vocal entries after silence near line starts.
    if (vocal.active && !this.lastActive && nextLine && vocal.confidence >= 0.45 && (!curLine || rawT > curLine.end)
      && nextLine.start - rawT > 0 && nextLine.start - rawT <= 0.4) {
      // The singer came in just ahead of the next line's timestamp: the lyrics run late, so learn a lead as well as a lag.
      const alpha = this.biasSamples < 3 ? 0.25 : 0.12;
      this.lineBias = clamp(this.lineBias * (1 - alpha) + (nextLine.start - rawT) * alpha, -MAX_LEAD, MAX_LEAD);
      this.biasSamples++;
    } else if (vocal.active && !this.lastActive && curLine && !this.lineHeard) {
      const entryErr = curLine.start - rawT;
      if (Math.abs(entryErr) <= 0.55 && vocal.confidence >= 0.45) {
        const alpha = this.biasSamples < 3 ? 0.25 : 0.12;
        this.lineBias = clamp(this.lineBias * (1 - alpha) + entryErr * alpha, -MAX_LEAD, MAX_LEAD);
        this.biasSamples++;
      }
      this.lineHeard = true;
    } else if (vocal.active && vocal.confidence >= 0.4) {
      this.lineHeard = true;
    }

    let rate = 1;
    const nextSoon = !!nextLine && nextLine.start - (rawT + baseTarget) < 0.45;
    const effectiveNow = rawT + this.drift;
    const upcomingWord = curLine?.words.find(w => w.start > effectiveNow && w.start - effectiveNow < 0.24);

    if (nextSoon) {
      // Always relax cleanly before the next real Spotify/LRCLIB line timestamp so line switches never lag.
      rate = clamp(1 + (baseTarget - this.drift) * 3.5, 0.5, 1.85);
      this.silentFor = 0;
    } else if (curLine && !this.lineHeard && !vocal.active && rawT >= curLine.start && rawT - curLine.start < 0.65) {
      // Line timestamp arrived before singing began: hold words gently so they don't race past in silence.
      rate = this.drift <= -MAX_LAG ? 1 : 0.2;
      this.silentFor += dt;
    } else if (curLine && this.lineHeard && !vocal.active && rawT < curLine.end) {
      this.silentFor += dt;
      // Ignore tiny unvoiced stop-consonant dips (<90 ms); brake softly on real breaths/held silences.
      rate = this.silentFor > 0.09 ? (this.drift <= -MAX_LAG ? 1 : 0.42) : 1;
    } else if (curLine && vocal.onset && vocal.confidence >= 0.42 && upcomingWord && this.drift < baseTarget - 0.04) {
      // Voiced syllable attack while slightly held back: glide smoothly forward onto the sung word.
      this.silentFor = 0;
      rate = 1.65;
    } else {
      this.silentFor = 0;
      rate = clamp(1 + (baseTarget - this.drift) * 1.4, 0.85, 1.45);
    }

    const deltaT = Math.max(0, rawT - this.lastRawT);
    let outT = this.lastOutT + deltaT * rate;
    outT = clamp(outT, rawT - MAX_LAG, rawT + MAX_LEAD);
    // Strict monotonicity during continuous forward playback (never flicker backward).
    if (outT < this.lastOutT) outT = this.lastOutT;

    this.drift = outT - rawT;
    this.lastRawT = rawT;
    this.lastOutT = outT;
    this.lastActive = vocal.active;
    return outT;
  }
}
