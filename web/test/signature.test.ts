import { expect, it } from 'vitest';
import { DEFAULT_COLORS } from '../src/core/color';
import { sectionEnergyAt, shiftPalette, signatureOf, transitionKeyframes } from '../src/core/signature';
import { buildSong } from '../src/core/timing';

it('generates deterministic, unique animation DNA per song', () => {
  const calm = buildSong({
    title: 'Rain on Glass',
    artist: 'Artist A',
    duration: 180,
    sync: 'line',
    lines: [
      { text: 'Soft rain falls through the quiet night', start: 0, end: 5 },
      { text: 'Shadows drift inside my sleep', start: 6, end: 11 },
    ],
  });
  const hype = buildSong({
    title: 'Neon Inferno',
    artist: 'Artist B',
    duration: 165,
    sync: 'line',
    lines: [
      { text: 'Fire lights the club loud jump fast tonight!', start: 0, end: 2.2 },
      { text: 'Explode the beat shake the city lights!', start: 2.3, end: 4.5 },
      { text: 'Fire lights the club loud jump fast tonight!', start: 4.6, end: 6.8 },
    ],
  });
  const s1a = signatureOf(calm)!;
  const s1b = signatureOf(calm)!;
  const s2 = signatureOf(hype)!;

  expect(s1a).toEqual(s1b);
  expect(s1a.seed).not.toBe(s2.seed);
  expect(s1a.driftAngle).not.toBe(s2.driftAngle);
  expect(s1a.auraA !== s2.auraA || s1a.persona !== s2.persona || s1a.transition !== s2.transition).toBe(true);
  expect(sectionEnergyAt(hype, 1)).toBeGreaterThan(0.7);
  const kf = transitionKeyframes(s2);
  expect(kf.enter.length).toBe(2);
  expect(kf.leave.length).toBe(2);
  expect(kf.ms).toBeGreaterThanOrEqual(280);
  const shifted = shiftPalette(DEFAULT_COLORS, 12);
  expect(shifted.accent).toMatch(/^#[0-9a-f]{6}$/i);
  expect(shifted.accent).not.toBe(DEFAULT_COLORS.accent);
  expect(shiftPalette(DEFAULT_COLORS, 0)).toBe(DEFAULT_COLORS);
});
