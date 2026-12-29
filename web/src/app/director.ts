/** Casts the lyric styles for one song: verse, chorus and bridge each get the style that suits them, and keep it. */
import { rng } from '../core/anim';
import type { Reading, Section, World } from '../core/meaning';

const CALM = ['silk', 'ink', 'constellation', 'rose', 'butter', 'branches'], MID = ['neon', 'visual', 'fisheye-visual', 'record', 'web', 'messages', 'butter'], WILD = ['ship', 'neon', 'slot', 'wall', 'fisheye', 'fisheye-visual'];
/** Styles that belong to a world, most fitting first. */
const FITS: Record<World, string[]> = {
  night: ['constellation', 'silk', 'record'], space: ['constellation', 'web'], rain: ['ink', 'neon', 'silk'], sea: ['ink', 'butter', 'silk'], fire: ['ship', 'slot', 'rose'], garden: ['rose', 'branches', 'butter'], road: ['map', 'branches', 'ship'],
  city: ['neon', 'fisheye-visual', 'notifications', 'messages'], winter: ['web', 'silk', 'constellation'], sunlit: ['butter', 'visual', 'branches'], storm: ['ship', 'wall', 'web'], club: ['neon', 'slot', 'record', 'fisheye'], gold: ['money', 'slot', 'fisheye'], heart: ['rose', 'messages', 'butter'],
  dream: ['ink', 'silk', 'constellation'], battle: ['ship', 'wall', 'slot'], temple: ['constellation', 'rose', 'silk'], void: ['wall', 'codestyle', 'visual'],
};
export interface Cast { verse: string; chorus: string; bridge: string }

/** Same song, same cast. Verse and chorus always differ, and Story takes the chorus of songs that say a lot. */
export function castFor(r: Reading): Cast {
  const pick = rng(r.seed ^ 0x51ab), pool = r.energy < 0.38 ? CALM : r.energy < 0.68 ? MID : WILD, said = r.cues.filter(c => c && !c.negated && c.strength > 0.4).length / Math.max(1, r.cues.length);
  const weigh = (not: string[], love: number) => { const all = [...new Set([...FITS[r.world], ...pool])].filter(x => !not.includes(x)), w = all.map(x => (FITS[r.world].includes(x) ? love - FITS[r.world].indexOf(x) : 0) + (pool.includes(x) ? 1.5 : 0) + 0.2); let t = pick() * w.reduce((a, b) => a + b, 0); return all.find((_, i) => (t -= w[i]) <= 0) ?? all[0]; };
  const chorus = said > 0.12 || pick() < 0.45 ? 'story' : weigh([], 3), verse = weigh([chorus], 4), bridge = weigh([chorus, verse], 2);
  return { verse, chorus, bridge };
}
export const styleOf = (c: Cast, s: Section | null) => (s?.kind === 'chorus' ? c.chorus : s?.kind === 'bridge' ? c.bridge : c.verse);
