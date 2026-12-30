import { expect, it } from 'vitest';
import { castFor, createSongMix, mixSlotAt, scoreThemes, smartCast, styleFromSmart, styleOf } from '../src/app/director';
import { THEMES } from '../src/core/catalog';
import { read, type Reading, type World } from '../src/core/meaning';
import { buildSong } from '../src/core/timing';
import { FIXTURES } from '../src/dev/fixtures';
const ids = new Set(THEMES.map(t => t.id)), base = read(FIXTURES.en());
it('casts real, different styles for every world and mood, the same each time', () => {
  for (const world of ['night', 'rain', 'sea', 'fire', 'garden', 'road', 'city', 'winter', 'sunlit', 'storm', 'space', 'club', 'gold', 'heart', 'dream', 'battle', 'temple', 'void'] as World[]) for (const energy of [0.1, 0.5, 0.9]) for (let seed = 1; seed < 40; seed++) {
    const r: Reading = { ...base, world, energy, seed }, c = castFor(r); expect(castFor(r)).toEqual(c); expect(new Set([c.verse, c.chorus, c.bridge]).size).toBe(3); for (const id of Object.values(c)) expect(ids.has(id), id).toBe(true);
  }
});
it('gives different songs different casts', () => { const seen = new Set<string>(); for (let seed = 1; seed <= 60; seed++) seen.add(JSON.stringify(castFor({ ...base, seed: seed * 7919 }))); expect(seen.size).toBeGreaterThan(10); });
it('maps sections to the cast', () => { const c = castFor(base), s = { from: 0, to: 1, start: 0, end: 1, nth: 0, energy: 0.5 }; expect(styleOf(c, { ...s, kind: 'chorus' })).toBe(c.chorus); expect(styleOf(c, { ...s, kind: 'bridge' })).toBe(c.bridge); expect(styleOf(c, { ...s, kind: 'intro' })).toBe(c.verse); expect(styleOf(c, null)).toBe(c.verse); });
it('ranks semantically fitting themes first and explains why', () => {
  const top = (world: World, motifs: Reading['motifs'], energy: number) => scoreThemes({ ...base, world, motifs, energy, pace: 2.5, valence: 0.1 })[0];
  expect(top('gold', ['money', 'gold', 'crown'], 0.7).id).toBe('money');
  expect(['ink', 'silk']).toContain(top('rain', ['rain', 'cry', 'water'], 0.25).id);
  expect(top('space', ['star', 'moon', 'sky'], 0.25).id).toBe('constellation');
  expect(top('road', ['road', 'car', 'train'], 0.55).id).toBe('map');
  expect(top('heart', ['phone', 'call', 'letter'], 0.45).id).toBe('messages');
  const sc = smartCast({ ...base, world: 'rain', motifs: ['rain', 'cry'], energy: 0.25 });
  expect(sc.reasons.verse.length).toBeGreaterThan(3);
  expect(ids.has(styleFromSmart(sc, null))).toBe(true);
  expect(styleFromSmart(sc, { from: 0, to: 1, start: 0, end: 1, nth: 0, energy: 0.2, kind: 'outro' })).toBe(sc.outro);
});
it('shuffles all 22 themes inside one song cleanly on line starts without repeating early', () => {
  const lines = Array.from({ length: 48 }, (_, i) => ({ text: i % 8 === 0 ? 'Dancing in the city lights tonight' : i % 8 === 1 ? 'Rain falls on the dark window' : i % 8 === 2 ? 'Stars and the moon above' : i % 8 === 3 ? 'Call me on the phone again' : i % 8 === 4 ? 'Gold crown money in the club' : i % 8 === 5 ? 'Driving on the open road away' : i % 8 === 6 ? 'Love rose petals in the garden' : 'Shadows echo in the silence', start: i * 6, end: i * 6 + 4.8 }));
  const song = buildSong({ title: 'Mix Test', artist: 'Artist', duration: 48 * 6, sync: 'line', lines });
  const mix = createSongMix(song, read(song));
  expect(mix.slots.length).toBeGreaterThanOrEqual(THEMES.length);
  const firstDeck = mix.slots.slice(0, THEMES.length).map(s => s.theme);
  expect(new Set(firstDeck).size).toBe(THEMES.length);
  const lineStarts = new Set(song.lines.map(l => l.start));
  mix.slots.forEach((slot, i) => {
    expect(ids.has(slot.theme)).toBe(true);
    if (i > 0) {
      expect(slot.theme).not.toBe(mix.slots[i - 1].theme);
      expect(lineStarts.has(slot.start)).toBe(true);
    }
    expect(mixSlotAt(mix, slot.start + 0.1)?.theme).toBe(slot.theme);
  });
});
