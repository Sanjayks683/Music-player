import { expect, it } from 'vitest';
import { ACTS } from '../src/core/meaning';
import { buildSong } from '../src/core/timing';
import { buildWordFx, WORD_FX } from '../src/core/wordfx';

it('maps every semantic Act to a literal WordFX animation', () => {
  for (const act of Object.keys(ACTS)) {
    expect(WORD_FX[act as keyof typeof WORD_FX], act).toBeTruthy();
  }
});

it('builds deterministic shattering, burning, flying, and Hindi/Punjabi word animations', () => {
  const song = buildSong({
    title: 'Word Act Test',
    artist: 'Test',
    duration: 24,
    sync: 'line',
    lines: [
      { text: 'I feel my heart break tonight', start: 0, end: 3.5 },
      { text: 'Watch the birds fly across the sky', start: 4, end: 7.5 },
      { text: 'Let the wild fire burn bright', start: 8, end: 11.5 },
      { text: 'Ice will freeze then melt away', start: 12, end: 15.5 },
      { text: 'पंछी उड़ान भरे आसमान में', start: 16, end: 19.5 },
    ],
  });
  const a = buildWordFx(song);
  const b = buildWordFx(song);
  expect(a).toEqual(b);
  expect(a.length).toBeGreaterThanOrEqual(4);
  expect(a.some(x => x.kind === 'shatter' || x.kind === 'heartsplit')).toBe(true);
  expect(a.some(x => x.kind === 'fly')).toBe(true);
  expect(a.some(x => x.kind === 'burn')).toBe(true);
  expect(a.some(x => x.kind === 'freeze' || x.kind === 'melt')).toBe(true);
});
