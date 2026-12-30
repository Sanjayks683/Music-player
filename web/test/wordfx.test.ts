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
  expect(a.every(x => !('text' in x))).toBe(true);
});

it('allows multiple distinct special words in a long line when spaced apart', () => {
  const song = buildSong({
    title: 'Multi Cue',
    artist: 'Test',
    duration: 24,
    sync: 'line',
    lines: [
      { text: 'Cold ice will freeze then slowly melt under the golden crown', start: 0, end: 8 },
      { text: 'Forever sailing on a boat through the rainbow rain', start: 9, end: 17 },
    ],
  });
  const fx = buildWordFx(song);
  expect(fx.length).toBeGreaterThanOrEqual(3);
  expect(fx.every((e, i) => i === 0 || e.t0 - fx[i - 1].t0 >= 1.25)).toBe(true);
});

it('matches special word animations across additional global scripts and languages', () => {
  const samples: [string, string, string[]][] = [
    ['vi', 'Lửa cháy trong mưa', ['burn', 'rain']],
    ['pl', 'Ogień i deszcz tej nocy', ['burn', 'rain', 'moon']],
    ['nl', 'Ik zie de regen en het vuur', ['rain', 'burn']],
    ['sv', 'Eld och regn i natt', ['burn', 'rain', 'moon']],
    ['fa', 'آتش و باران در شب', ['burn', 'rain', 'moon']],
    ['uk', 'Вогонь і дощ у ночі', ['burn', 'rain', 'moon']],
    ['el', 'φωτιά και βροχή', ['burn', 'rain']],
    ['he', 'אש וגשם', ['burn', 'rain']],
  ];
  for (const [lang, text, want] of samples) {
    const song = buildSong({
      title: lang,
      artist: 'Test',
      duration: 8,
      lang,
      sync: 'line',
      lines: [{ text, start: 0, end: 6 }],
    });
    const fx = buildWordFx(song);
    expect(fx.some(x => want.includes(x.kind)), `${lang}: ${text} -> ${fx.map(x => x.kind).join(',')}`).toBe(true);
  }
});

it('matches expanded EXTRA_WORD_FX vocabulary for cosmic, pop, Punjabi, and Hinglish lyrics', () => {
  const song = buildSong({
    title: 'Galaxy Anthem',
    artist: 'Test',
    duration: 40,
    sync: 'line',
    lines: [
      { text: 'Flying across the galaxy', start: 0, end: 3.5 },
      { text: 'Rising like a phoenix', start: 4, end: 7.5 },
      { text: 'Hear the thunder roll', start: 8, end: 11.5 },
      { text: 'Meri dhadkan tez hai', start: 12, end: 15.5 },
      { text: 'Aaj toofan aayega', start: 16, end: 19.5 },
      { text: 'Tu heera hai mera', start: 20, end: 23.5 },
      { text: 'Gehra samandar hai', start: 24, end: 27.5 },
      { text: 'Raat ki mehfil mein', start: 28, end: 31.5 },
    ],
  });
  const fx = buildWordFx(song);
  expect(fx.some(x => x.kind === 'star')).toBe(true);
  expect(fx.some(x => x.kind === 'burn')).toBe(true);
  expect(fx.some(x => x.kind === 'lightning')).toBe(true);
  expect(fx.some(x => x.kind === 'jolt')).toBe(true);
  expect(fx.some(x => x.kind === 'sparkle')).toBe(true);
  expect(fx.some(x => x.kind === 'wave')).toBe(true);
  expect(fx.some(x => x.kind === 'party')).toBe(true);
});

