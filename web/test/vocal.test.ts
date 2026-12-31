import { describe, expect, it } from 'vitest';
import { BeatTracker, type VocalFrame } from '../src/core/beat';
import { buildSong, cursorAt } from '../src/core/timing';
import { VocalAligner } from '../src/core/vocal';

const flat = (v: number) => new Float32Array(32).fill(v);
const makeVocal = (level: number, presence = level * 0.65, bass = 0.12, air = 0.08) => {
  const b = new Float32Array(32);
  for (let i = 0; i < 7; i++) b[i] = bass;
  for (let i = 7; i < 11; i++) b[i] = bass * 0.7;
  for (let i = 11; i <= 22; i++) b[i] = level;
  for (let i = 23; i <= 26; i++) b[i] = presence;
  for (let i = 27; i < 32; i++) b[i] = air;
  return b;
};

describe('vocal-band detection in BeatTracker', () => {
  it('rejects pure kick and hi-hat hits as vocals while still catching the beat', () => {
    let now = 0;
    const bt = new BeatTracker(() => now);
    const cur = cursorAt(null, 0);
    const quiet = flat(0.05);
    const kickHat = new Float32Array(32).fill(0.05);
    for (let i = 0; i < 7; i++) kickHat[i] = 0.92;
    for (let i = 27; i < 32; i++) kickHat[i] = 0.75;

    bt.feed(quiet);
    bt.step(0.016, 0.016, true, cur);
    now = 0.05;
    bt.feed(kickHat);
    const b = bt.step(0.016, 0.05, true, cur);

    expect(b.onset).toBe(true);
    expect(bt.vocal.active).toBe(false);
    expect(bt.vocal.onset).toBe(false);
  });

  it('activates on singing formants (310 Hz - 5.7 kHz) and emits syllable onsets', () => {
    let now = 0;
    const bt = new BeatTracker(() => now);
    const cur = cursorAt(null, 0);

    // Establish quiet ambient backing bed.
    for (let i = 0; i < 10; i++) {
      now += 0.02;
      bt.feed(makeVocal(0.12, 0.1, 0.14, 0.08));
      bt.step(0.02, now, true, cur);
    }
    expect(bt.vocal.active).toBe(false);

    // Singer enters cleanly above backing floor.
    now += 0.02;
    bt.feed(makeVocal(0.78, 0.56, 0.16, 0.12));
    bt.step(0.02, now, true, cur);
    now += 0.02;
    bt.feed(makeVocal(0.82, 0.62, 0.16, 0.12));
    bt.step(0.02, now, true, cur);

    expect(bt.vocal.active).toBe(true);
    expect(bt.vocal.confidence).toBeGreaterThan(0.4);
    expect(bt.vocal.level).toBeGreaterThan(0.35);

    // Brief dip followed by a fresh syllable onset.
    now += 0.16;
    bt.feed(makeVocal(0.35, 0.25, 0.12, 0.08));
    bt.step(0.02, now, true, cur);
    now += 0.04;
    bt.feed(makeVocal(0.88, 0.7, 0.14, 0.1));
    bt.step(0.02, now, true, cur);
    expect(bt.vocal.onset).toBe(true);
  });
});

describe('VocalAligner word-sync fine-tuning', () => {
  const lineSong = buildSong({
    id: 'line-test',
    title: 'Test Song',
    artist: 'Tester',
    duration: 30,
    sync: 'line',
    lines: [
      { text: 'Hold on, breathe in slow', start: 2.0 },
      { text: 'Stay right here with me', start: 6.0 },
      { text: 'Watch the morning light', start: 10.0 },
      { text: 'Before the shadows fade', start: 14.0 },
    ],
  });

  const vf = (active: boolean, onset = false, confidence = 0.8): VocalFrame => ({
    level: active ? 0.75 : 0.05,
    active,
    onset,
    confidence,
  });

  it('leaves word-synced songs, title stand-ins, and non-live sessions untouched', () => {
    const wordSong = buildSong({
      id: 'word-test',
      title: 'Word Song',
      artist: 'Tester',
      duration: 20,
      sync: 'word',
      lines: [{ text: 'One two', start: 1, words: [{ text: 'One ', start: 1 }, { text: 'two', start: 1.5 }] }],
    });
    const aligner = new VocalAligner();
    expect(aligner.step(wordSong, 1.35, 0.02, true, false, true, vf(false))).toBe(1.35);
    expect(aligner.step(lineSong, 2.3, 0.02, true, false, false, vf(false))).toBe(2.3);
  });

  it('holds words gently during silent line intros and glides smoothly on voiced onsets without ever moving backward', () => {
    const aligner = new VocalAligner();
    let prev = aligner.step(lineSong, 1.98, 0.02, true, true, true, vf(false));

    // Singer enters 0.36 s late after the line timestamp (2.00..2.36 silent).
    for (let i = 1; i <= 18; i++) {
      const t = 1.98 + i * 0.02;
      const out = aligner.step(lineSong, t, 0.02, true, false, true, vf(false));
      expect(out).toBeGreaterThanOrEqual(prev);
      expect(t - out).toBeLessThanOrEqual(0.56);
      prev = out;
    }
    // Should be visibly holding words back so they haven't raced past the silent intro.
    expect(aligner.offset).toBeLessThan(-0.18);

    // Singer begins singing with a syllable onset: stays monotonic and starts catching up smoothly.
    const holdOffset = aligner.offset;
    for (let i = 1; i <= 20; i++) {
      const t = 2.34 + i * 0.02;
      const out = aligner.step(lineSong, t, 0.02, true, false, true, vf(true, i === 1 || i === 10));
      expect(out).toBeGreaterThanOrEqual(prev);
      prev = out;
    }
    expect(aligner.offset).toBeGreaterThan(holdOffset);
  });

  it('brakes softly on mid-line breaths (>90 ms) and ignores brief consonant dips (<90 ms)', () => {
    const aligner = new VocalAligner();
    aligner.step(lineSong, 2.0, 0.02, true, true, true, vf(true));
    // Short 60 ms unvoiced consonant dip should NOT hold back.
    for (let i = 1; i <= 3; i++) {
      aligner.step(lineSong, 2.0 + i * 0.02, 0.02, true, false, true, vf(false));
    }
    expect(aligner.offset).toBeCloseTo(0, 3);

    // Longer 300 ms breath pause inside the line should brake words gently.
    for (let i = 4; i <= 18; i++) {
      aligner.step(lineSong, 2.0 + i * 0.02, 0.02, true, false, true, vf(false));
    }
    expect(aligner.offset).toBeLessThan(-0.08);
  });

  it('relaxes smoothly before the next line timestamp and learns bounded per-song bias', () => {
    const aligner = new VocalAligner();
    aligner.step(lineSong, 2.0, 0.02, true, true, true, vf(false));

    // Simulate 3 lines where the singer consistently starts 0.22 s after the LRC timestamp.
    for (const base of [2.0, 6.0, 10.0]) {
      for (let i = 0; i <= 11; i++) {
        const t = base + i * 0.02;
        aligner.step(lineSong, t, 0.02, true, i === 0, true, vf(false));
      }
      aligner.step(lineSong, base + 0.24, 0.02, true, false, true, vf(true, true, 0.85));
      for (let k = 1; k <= 30; k++) {
        aligner.step(lineSong, base + 0.24 + k * 0.02, 0.02, true, false, true, vf(true));
      }
    }
    expect(aligner.samples).toBe(3);
    expect(aligner.learnedBias).toBeLessThan(0);
    expect(aligner.learnedBias).toBeGreaterThanOrEqual(-0.28);

    // Verify relaxation near next line start (14.0): offset stays tight within bounds.
    let out = 0;
    for (let i = 0; i < 30; i++) {
      const t = 13.4 + i * 0.02;
      out = aligner.step(lineSong, t, 0.02, true, false, true, vf(false));
    }
    expect(Math.abs(out - 13.98)).toBeLessThan(0.32);
  });

  it('lets go of a hold gradually, never stepping back, when the audio feed stops mid-line', () => {
    const aligner = new VocalAligner();
    let prev = aligner.step(lineSong, 1.98, 0.02, true, true, true, vf(false));
    for (let t = 2.0; t < 2.4; t += 0.02) prev = aligner.step(lineSong, t, 0.02, true, false, true, vf(false));
    expect(aligner.offset).toBeLessThan(-0.15);
    const held = aligner.offset;
    let t = 2.4;
    const first = aligner.step(lineSong, t, 0.02, true, false, false, vf(false));
    expect(first).toBeGreaterThanOrEqual(prev);
    expect(first - t).toBeLessThan(held * 0.8);
    prev = first;
    for (let i = 0; i < 100; i++) {
      t += 0.02;
      const out = aligner.step(lineSong, t, 0.02, true, false, false, vf(false));
      expect(out).toBeGreaterThanOrEqual(prev);
      prev = out;
    }
    expect(prev).toBeCloseTo(t, 5);
  });

  it('learns a lead when the singer comes in just before the next line timestamp', () => {
    const gapSong = buildSong({
      id: 'gap-test', title: 'Gaps', artist: 'Tester', duration: 30, sync: 'line',
      lines: [2, 8, 14, 20].map(start => ({ text: 'Short line here', start, end: start + 2.5 })),
    });
    const aligner = new VocalAligner();
    aligner.step(gapSong, 1.9, 0.02, true, true, true, vf(false));
    for (const next of [8, 14, 20]) {
      for (let t = next - 1; t < next - 0.2; t += 0.02) aligner.step(gapSong, t, 0.02, true, false, true, vf(false));
      aligner.step(gapSong, next - 0.2, 0.02, true, false, true, vf(true, true, 0.85));
      for (let t = next - 0.18; t < next + 3; t += 0.02) aligner.step(gapSong, t, 0.02, true, false, true, vf(t < next + 2.4));
    }
    expect(aligner.samples).toBeGreaterThanOrEqual(3);
    expect(aligner.learnedBias).toBeGreaterThan(0.05);
    expect(aligner.learnedBias).toBeLessThanOrEqual(0.28);
  });
});

describe('prosody-aware word pacing in buildSong', () => {
  it('adds breath pause after punctuation, tightens short function words, and caps excessive line stretch', () => {
    const s = buildSong({
      title: 'Pacing',
      artist: 'Tester',
      duration: 30,
      sync: 'line',
      lines: [
        { text: 'Wait, the world turns slow', start: 0 },
        { text: 'Again', start: 12 }, // huge 12 s gap must NOT stretch line 0 to 6.6 s
        { text: 'Next right away', start: 12.6 },
      ],
    });
    const w = s.lines[0].words;
    // Gap after comma word "Wait," before "the".
    expect(w[1].start).toBeGreaterThan(w[0].end + 0.05);
    // Function word "the" is shorter than content word "world".
    expect(w[1].end - w[1].start).toBeLessThan(w[2].end - w[2].start);
    // Line 0 end is capped sensibly instead of stretching across the whole 12 s gap.
    expect(s.lines[0].end).toBeLessThan(5.0);
    // Tight line 1 must never let its words overhang line 2's start.
    expect(s.lines[1].end).toBeLessThanOrEqual(s.lines[2].start + 0.001);
    for (const word of s.lines[1].words) expect(word.end).toBeLessThanOrEqual(s.lines[1].end + 0.001);
  });

  it('drops stale vocal activity quickly when audio frames stop on digital silence', () => {
    let now = 0;
    const bt = new BeatTracker(() => now);
    const cur = cursorAt(null, 0);
    for (let i = 0; i < 6; i++) {
      now += 0.02;
      bt.feed(makeVocal(0.12, 0.09, 0.12, 0.08));
      bt.step(0.02, now, true, cur);
    }
    now += 0.02;
    bt.feed(makeVocal(0.84, 0.62, 0.12, 0.08));
    bt.step(0.02, now, true, cur);
    expect(bt.vocal.active).toBe(true);

    // Advance 0.40 s with zero audio frames (digital silence): must not stay stuck active for 1.5 s.
    for (let i = 0; i < 20; i++) {
      now += 0.02;
      bt.step(0.02, now, true, cur);
    }
    expect(bt.vocal.active).toBe(false);
    expect(bt.vocal.onset).toBe(false);
  });
});
