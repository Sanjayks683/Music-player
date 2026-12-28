import { expect, it } from 'vitest';
import { castFor, styleOf } from '../src/app/director';
import { THEMES } from '../src/core/catalog';
import { read, type Reading, type World } from '../src/core/meaning';
import { FIXTURES } from '../src/dev/fixtures';
const ids = new Set(THEMES.map(t => t.id)), base = read(FIXTURES.en());
it('casts real, different styles for every world and mood, the same each time', () => {
  for (const world of ['night', 'rain', 'sea', 'fire', 'garden', 'road', 'city', 'winter', 'sunlit', 'storm', 'space', 'club', 'gold', 'heart', 'dream', 'battle', 'temple', 'void'] as World[]) for (const energy of [0.1, 0.5, 0.9]) for (let seed = 1; seed < 40; seed++) {
    const r: Reading = { ...base, world, energy, seed }, c = castFor(r); expect(castFor(r)).toEqual(c); expect(new Set([c.verse, c.chorus, c.bridge]).size).toBe(3); for (const id of Object.values(c)) expect(ids.has(id), id).toBe(true);
  }
});
it('gives different songs different casts', () => { const seen = new Set<string>(); for (let seed = 1; seed <= 60; seed++) seen.add(JSON.stringify(castFor({ ...base, seed: seed * 7919 }))); expect(seen.size).toBeGreaterThan(18); });
it('maps sections to the cast', () => { const c = castFor(base), s = { from: 0, to: 1, start: 0, end: 1, nth: 0, energy: 0.5 }; expect(styleOf(c, { ...s, kind: 'chorus' })).toBe(c.chorus); expect(styleOf(c, { ...s, kind: 'bridge' })).toBe(c.bridge); expect(styleOf(c, { ...s, kind: 'intro' })).toBe(c.verse); expect(styleOf(c, null)).toBe(c.verse); });
