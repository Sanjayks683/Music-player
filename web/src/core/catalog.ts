import type { CoverModule, ThemeModule } from './types';
export type Group = 'Made for the song' | 'Kinetic type' | 'Motion scenes' | 'Magnetic' | 'Phone screens';
export interface ThemeInfo { id: string; name: string; group: Group; blurb: string; /** grainy gradient behind the gallery tile: shadow, body, glow */ tint: [string, string, string]; /** keeps its own colours */ fixed?: boolean }
export const THEMES: ThemeInfo[] = [
  { id: 'story', name: 'Story', group: 'Made for the song', blurb: 'Every word acts out what it means, in a world made for this one song.', tint: ['#120a2a', '#5b2fb0', '#ff8f5a'] },
  { id: 'neon', name: 'Neon', group: 'Made for the song', blurb: 'The line bent from glass tubes, flickering on over a dark street.', tint: ['#120418', '#7a1f8a', '#22d3ee'] },
  { id: 'ink', name: 'Ink', group: 'Made for the song', blurb: 'Words bloom like ink dropped into still water.', tint: ['#050a14', '#1f3f7a', '#c9b8f0'] },
  { id: 'ship', name: 'Ship', group: 'Kinetic type', blurb: 'Words land one by one on a wall that drifts in 3D.', tint: ['#0a1a38', '#1d6aa5', '#d9854a'] },
  { id: 'fisheye', name: 'Fisheye', group: 'Kinetic type', blurb: 'A tight stack of three words, bulging through a lens.', tint: ['#1d0f48', '#a92f76', '#ee8a5c'] },
  { id: 'visual', name: 'Visual', group: 'Kinetic type', blurb: 'A centred stack, with an icon for every word that has one.', tint: ['#0b2a25', '#2f9a7e', '#d9c565'] },
  { id: 'fisheye-visual', name: 'Fisheye Visual', group: 'Kinetic type', blurb: 'Fisheye, with icons beside the words that have one.', tint: ['#241033', '#b8434a', '#f0b27a'] },
  { id: 'wall', name: 'Wall', group: 'Kinetic type', blurb: 'The whole song on one rising wall, each word popping bold letter by letter.', tint: ['#14131c', '#5a4b8c', '#d78bb0'] },
  { id: 'butter', name: 'Butter', group: 'Kinetic type', blurb: 'Short phrases that glide in and out, with icons and a passing light.', tint: ['#2a1a08', '#b9822a', '#f6dc8c'] },
  { id: 'slot', name: 'Slot Machine', group: 'Kinetic type', blurb: 'Three words at a time, dropped in like reels beside a changing icon.', tint: ['#2a0a12', '#b32a3a', '#f3b04a'] },
  { id: 'silk', name: 'Silk', group: 'Kinetic type', blurb: 'Words come into focus where they stand, like a lens finding them.', tint: ['#101a2c', '#6d7fb8', '#e8cfe0'] },
  { id: 'codestyle', name: 'Codestyle', group: 'Motion scenes', blurb: 'The lyric typed out as code, under a blinking red cursor.', tint: ['#050d0a', '#14523c', '#7fd6a1'] },
  { id: 'codestyle-visual', name: 'Codestyle Visual', group: 'Motion scenes', blurb: 'Codestyle, with icons beside the words that have one.', tint: ['#070b16', '#23427f', '#7fc0e6'] },
  { id: 'branches', name: 'Branches', group: 'Motion scenes', blurb: 'A line draws itself, and each word lights a node on it.', tint: ['#0a1c14', '#3c7a4a', '#e2c86c'] },
  { id: 'web', name: 'Web', group: 'Motion scenes', blurb: 'Each line spun into a spider’s web, a strand for every word.', tint: ['#0c0c12', '#4a4d63', '#c8cbe0'] },
  { id: 'constellation', name: 'Constellation', group: 'Motion scenes', blurb: 'Each line traced as a constellation, star by star.', tint: ['#060a1e', '#2a3a86', '#a98be0'] },
  { id: 'record', name: 'Record', group: 'Magnetic', blurb: 'A slowly spinning record whose dots snap into the words.', tint: ['#161a30', '#4a2a4a', '#8a4a66'] },
  { id: 'rose', name: 'Magnetic Rose', group: 'Magnetic', blurb: 'A rose swaying on its stem, its petals snapping into the words.', tint: ['#1c0a16', '#8a2246', '#f08a9a'] },
  { id: 'messages', name: 'Messages', group: 'Phone screens', blurb: 'The song as a message thread, a bubble for every line.', tint: ['#04102a', '#2f66c4', '#a9cdf4'], fixed: true },
  { id: 'money', name: 'Money', group: 'Phone screens', blurb: 'The song as a run of payments, one for every line.', tint: ['#04180c', '#1f8a4a', '#b9e8a0'], fixed: true },
  { id: 'map', name: 'Map', group: 'Phone screens', blurb: 'A walk across San Francisco, with a pin for every line.', tint: ['#0a1a20', '#2f7f8a', '#e6d59a'], fixed: true },
  { id: 'notifications', name: 'Notifications', group: 'Phone screens', blurb: 'Lines arrive as lock-screen notifications, stacks and widgets.', tint: ['#180f2c', '#7a4ac0', '#f0a8c8'], fixed: true },
];
export interface CoverInfo { id: string; name: string; blurb: string; options?: { id: string; name: string }[] }
export const COVERS: CoverInfo[] = [
  { id: 'original', name: 'Original', blurb: 'The cover as it is, edge to edge.' },
  { id: 'microdots', name: 'Microdots', blurb: 'A field of tiny coloured dots that moves with the music.', options: [{ id: 'bloom', name: 'Bloom' }, { id: 'nodes', name: 'Nodes' }, { id: 'off', name: 'Still' }] },
  { id: 'codestyle', name: 'Codestyle', blurb: 'Drawn in monospaced text, with code crawling through it.' },
  { id: 'headliner', name: 'Headliner', blurb: 'A wall of square LED bulbs with a soft glow.' },
  { id: 'stitch', name: 'Stitch', blurb: 'Cross-stitch on black cloth.' },
  { id: 'relief', name: 'Relief', blurb: 'The cover carved in metal and lit by a moving lamp. Tilt the tablet.' },
  { id: 'liquid', name: 'Liquid', blurb: 'The cover as flowing paint that the bass pushes around.' },
];
const themeMods = import.meta.glob<{ default: ThemeModule }>('../themes/*/index.ts');
const coverMods = import.meta.glob<{ default: CoverModule }>('../covers/*/index.ts');
const themeCache = new Map<string, ThemeModule>();
const themePending = new Map<string, Promise<ThemeModule>>();
const coverCache = new Map<string, CoverModule>();
const coverPending = new Map<string, Promise<CoverModule>>();

export function hasTheme(id: string): boolean { return themeCache.has(id); }

export async function loadTheme(id: string): Promise<ThemeModule> {
  const hit = themeCache.get(id);
  if (hit) return hit;
  const inflight = themePending.get(id);
  if (inflight) return inflight;
  const m = themeMods[`../themes/${id}/index.ts`];
  if (!m) throw new Error(`theme "${id}" not built yet`);
  const p = m().then(mod => { themeCache.set(id, mod.default); themePending.delete(id); return mod.default; }).catch(e => { themePending.delete(id); throw e; });
  themePending.set(id, p);
  return p;
}

export async function loadCover(id: string): Promise<CoverModule> {
  const hit = coverCache.get(id);
  if (hit) return hit;
  const inflight = coverPending.get(id);
  if (inflight) return inflight;
  const m = coverMods[`../covers/${id}/index.ts`];
  if (!m) throw new Error(`cover "${id}" not built yet`);
  const p = m().then(mod => { coverCache.set(id, mod.default); coverPending.delete(id); return mod.default; }).catch(e => { coverPending.delete(id); throw e; });
  coverPending.set(id, p);
  return p;
}

/** Silently downloads & parses theme chunks during idle frames so switching never stalls. */
export function preloadTheme(id: string): void {
  if (!id || themeCache.has(id) || themePending.has(id) || !themeMods[`../themes/${id}/index.ts`]) return;
  void loadTheme(id).catch(() => {});
}

let warmQueued = false;
export function warmThemePool(ids: string[]): void {
  if (warmQueued) return;
  warmQueued = true;
  const queue = [...new Set(ids)].filter(id => id && !themeCache.has(id) && !!themeMods[`../themes/${id}/index.ts`]);
  const idle = (typeof requestIdleCallback === 'function' ? requestIdleCallback : (fn: () => void) => setTimeout(fn, 180));
  const step = () => {
    const next = queue.shift();
    if (!next) return;
    void loadTheme(next).catch(() => {}).finally(() => idle(step));
  };
  idle(step);
}
