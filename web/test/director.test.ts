import { expect, it } from 'vitest';
import { castFor, planSmartTimeline, scoreThemes, smartCast, smartSlotAt, styleFromSmart, styleOf } from '../src/app/director';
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
it('smart shuffle changes themes mid-song according to lyric cues cleanly on line starts', () => {
  const lines = [
    ...Array.from({ length: 4 }, (_, i) => ({ text: 'Rain falls softly on the dark water tonight', start: i * 4, end: i * 4 + 3.2 })),
    ...Array.from({ length: 4 }, (_, i) => ({ text: 'Call me on the phone, read my letter again', start: 16 + i * 4, end: 16 + i * 4 + 3.2 })),
    ...Array.from({ length: 4 }, (_, i) => ({ text: 'Stars and the moon glow high in the sky', start: 32 + i * 4, end: 32 + i * 4 + 3.2 })),
    ...Array.from({ length: 4 }, (_, i) => ({ text: 'Gold crown money diamonds in the club', start: 48 + i * 4, end: 48 + i * 4 + 3.2 })),
    ...Array.from({ length: 4 }, (_, i) => ({ text: 'Driving down the open road far away home', start: 64 + i * 4, end: 64 + i * 4 + 3.2 })),
  ];
  const song = buildSong({ title: 'Mood Journey', artist: 'Artist', duration: 84, sync: 'line', lines });
  const plan = planSmartTimeline(song, read(song));
  expect(plan.slots.length).toBeGreaterThanOrEqual(4);
  expect(new Set(plan.slots.map(s => s.theme)).size).toBeGreaterThanOrEqual(3);
  const lineStarts = new Set(song.lines.map(l => l.start));
  plan.slots.forEach((slot, i) => {
    expect(ids.has(slot.theme)).toBe(true);
    if (i > 0) {
      expect(slot.theme).not.toBe(plan.slots[i - 1].theme);
      expect(lineStarts.has(slot.start)).toBe(true);
    }
    expect(smartSlotAt(plan, slot.start + 0.1)?.theme).toBe(slot.theme);
  });
  expect(new Set(plan.slots.map(s => s.theme)).size).toBe(plan.slots.length);
});
it('never repeats inside a song up to 22 slots and uses the entire 22-theme pool fairly without map monopoly', () => {
  const worlds = ['night', 'rain', 'sea', 'fire', 'garden', 'road', 'city', 'winter', 'sunlit', 'storm', 'space', 'club', 'gold', 'heart', 'dream', 'battle', 'temple', 'void'] as World[];
  const recent = new Map<string, number>();
  const totals = new Map<string, number>();
  let totalSlots = 0;

  // Simulate 36 diverse songs including heavy "road / car" tracks.
  for (let si = 0; si < 36; si++) {
    const roadHeavy = si % 3 === 0;
    const lines = Array.from({ length: 40 }, (_, i) => ({
      text: roadHeavy ? 'Driving in my car down the road away from home tonight' : i % 4 === 0 ? 'Softly dreaming in the silence' : i % 4 === 1 ? 'Lights burning fast in the crowd' : i % 4 === 2 ? 'Shadows echo across time' : 'Hold on tight with all my soul',
      start: i * 4.5,
      end: i * 4.5 + 3.6,
    }));
    const song = buildSong({ title: `Track ${si}`, artist: `Artist ${si}`, duration: 185, sync: 'line', lines });
    const r = { ...read(song), world: roadHeavy ? 'road' as World : worlds[si % worlds.length], energy: 0.25 + (si % 5) * 0.08, seed: (si + 1) * 7919 };
    const plan = planSmartTimeline(song, r, null, recent);
    const chosen = plan.slots.map(s => s.theme);
    expect(new Set(chosen).size).toBe(Math.min(chosen.length, THEMES.length));
    for (const id of chosen) {
      totals.set(id, (totals.get(id) ?? 0) + 1);
      recent.set(id, (recent.get(id) ?? 0) + 1);
      totalSlots++;
    }
    // Trim simulated recent map to mimic a 44-entry ring buffer.
    if (recent.size > 0 && si % 4 === 3) for (const [k, v] of [...recent.entries()]) { if (v <= 1) recent.delete(k); else recent.set(k, v - 1); }
  }
  expect(totals.size).toBe(THEMES.length);
  const maxShare = Math.max(...totals.values()) / totalSlots;
  expect(maxShare).toBeLessThan(0.11);
  expect((totals.get('map') ?? 0) / totalSlots).toBeLessThan(0.10);
});
