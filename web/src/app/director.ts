/**
 * On-device song director: scores all 22 lyric styles against a song's lyrics, motifs, energy, valence, pace,
 * section structure and cover palette. Supports both per-section smart casting and full-catalog in-song shuffling.
 */
import { clamp, rng } from '../core/anim';
import { THEMES } from '../core/catalog';
import { toHsl, rgb } from '../core/color';
import type { Act, LineMood, Reading, Section, World } from '../core/meaning';
import type { Colors, Song } from '../core/types';

type Role = Section['kind'];
interface Profile {
  id: string;
  label: string;
  worlds: Partial<Record<World, number>>;
  motifs: Partial<Record<Act, number>>;
  energy: number;
  valence: number;
  pace: number;
  roles: Partial<Record<Role, number>>;
  /** 'warm' | 'cool' | 'vivid' | 'mono' | 'gold' */
  tone: 'warm' | 'cool' | 'vivid' | 'mono' | 'gold';
  cue: string;
}

const P = (
  id: string,
  energy: number,
  valence: number,
  pace: number,
  tone: Profile['tone'],
  cue: string,
  worlds: Partial<Record<World, number>>,
  motifs: Partial<Record<Act, number>>,
  roles: Partial<Record<Role, number>>,
): Profile => ({ id, label: THEMES.find(t => t.id === id)?.name ?? id, worlds, motifs, energy, valence, pace, roles, tone, cue });

const PROFILES: Profile[] = [
  P('story', 0.56, 0.05, 3.0, 'vivid', 'expressive lyrics',
    { rain: 1.5, fire: 1.8, sea: 1.8, storm: 2.0, night: 1.4, dream: 1.6, battle: 1.8, heart: 1.5, sunlit: 1.5, temple: 1.6 },
    { fly: 1.2, fall: 1.2, rise: 1.2, explode: 1.4, break: 1.1, burn: 1.2, lightning: 1.3, butterfly: 1.2, rainbow: 1.2 },
    { chorus: 2.4, bridge: 0.9, verse: 0.4 }),
  P('neon', 0.78, 0.12, 3.6, 'vivid', 'city nights & high energy',
    { city: 3.4, club: 3.3, rain: 2.2, road: 1.8, night: 1.8 },
    { party: 1.8, dance: 1.8, city: 2.0, night: 1.2, car: 1.3, beat: 1.5, loud: 1.4, drunk: 1.2, crazy: 1.3, light: 0.8 },
    { chorus: 1.8, verse: 0.8, bridge: 0.2 }),
  P('ink', 0.26, -0.25, 1.8, 'cool', 'rain, water & reflective mood',
    { rain: 3.5, sea: 3.2, dream: 3.0, void: 1.8, night: 1.6, winter: 1.6 },
    { rain: 2.0, water: 1.8, sea: 1.9, cry: 1.7, drown: 1.9, sink: 1.5, smoke: 1.3, fade: 1.6, shadow: 1.4, dream: 1.4, lonely: 1.2 },
    { intro: 2.0, verse: 1.6, bridge: 1.8, outro: 2.1 }),
  P('ship', 0.76, -0.1, 3.4, 'cool', 'motion, drama & wide space',
    { sea: 2.8, storm: 3.2, battle: 3.0, fire: 2.6, road: 2.2, space: 1.6 },
    { boat: 2.0, sea: 1.6, storm: 1.8, wind: 1.4, lightning: 1.6, fly: 1.5, run: 1.3, war: 1.7, fire: 1.4, rise: 1.2, climb: 1.2 },
    { chorus: 1.9, bridge: 1.0, verse: 0.6 }),
  P('fisheye', 0.8, 0.2, 4.4, 'vivid', 'fast rhythm & bold focus',
    { club: 2.6, gold: 2.3, city: 2.0, battle: 1.6, storm: 1.2 },
    { fast: 1.7, beat: 1.6, loud: 1.4, crazy: 1.5, spin: 1.5, jump: 1.4, dance: 1.2, eyes: 1.3, big: 1.2 },
    { chorus: 1.5, verse: 0.8 }),
  P('visual', 0.52, 0.42, 2.7, 'warm', 'bright imagery & clear symbols',
    { sunlit: 3.2, garden: 2.4, heart: 1.6, road: 1.4, temple: 1.5 },
    { sun: 1.7, morning: 1.5, rainbow: 1.8, smile: 1.4, laugh: 1.4, bird: 1.4, butterfly: 1.4, hope: 1.3, light: 1.2, sky: 1.1 },
    { verse: 1.2, chorus: 1.2, intro: 0.9 }),
  P('fisheye-visual', 0.78, 0.32, 4.0, 'vivid', 'punchy hooks & lively visuals',
    { city: 2.6, club: 2.8, sunlit: 1.8, gold: 1.8, fire: 1.4 },
    { party: 1.6, dance: 1.6, beat: 1.5, crazy: 1.4, eyes: 1.3, star: 1.0, fire: 1.1, kiss: 1.1, fast: 1.3 },
    { chorus: 1.7, verse: 0.7 }),
  P('wall', 0.72, -0.35, 3.8, 'mono', 'heavy punch & raw tension',
    { battle: 3.1, storm: 2.8, void: 2.7, city: 1.4 },
    { anger: 2.0, hit: 1.8, break: 1.8, loud: 1.6, heavy: 1.7, war: 1.8, gun: 1.6, knife: 1.5, fear: 1.2, shake: 1.3 },
    { chorus: 1.4, verse: 1.0, bridge: 0.9 }),
  P('butter', 0.38, 0.45, 2.2, 'gold', 'warm glow & smooth flow',
    { sunlit: 3.0, sea: 2.2, heart: 2.5, garden: 2.1, dream: 1.6 },
    { love: 1.3, peace: 1.6, smile: 1.4, morning: 1.5, sun: 1.4, melt: 1.7, float: 1.5, slow: 1.5, beauty: 1.4, light: 1.1 },
    { intro: 1.4, verse: 1.5, outro: 1.6, chorus: 0.6 }),
  P('slot', 0.84, 0.28, 3.9, 'gold', 'high energy & rapid turns',
    { club: 3.2, gold: 3.0, fire: 2.5, battle: 2.0 },
    { game: 2.0, spin: 1.9, party: 1.6, money: 1.6, gold: 1.5, crazy: 1.5, double: 1.6, hit: 1.3, fire: 1.3, jump: 1.4, dance: 1.4 },
    { chorus: 1.6, verse: 0.5 }),
  P('silk', 0.24, 0.05, 1.7, 'cool', 'soft focus & quiet atmosphere',
    { dream: 3.2, night: 2.6, winter: 2.5, temple: 2.4, rain: 1.9, sea: 2.0 },
    { whisper: 2.0, silence: 2.0, sleep: 1.9, peace: 1.9, slow: 1.8, fade: 1.5, pray: 1.4, soul: 1.5, cloud: 1.3, forever: 1.2 },
    { intro: 2.2, outro: 2.3, bridge: 1.8, verse: 1.2 }),
  P('codestyle', 0.48, -0.15, 3.5, 'mono', 'crisp minimal rhythm',
    { void: 2.8, city: 1.9, space: 1.6, night: 1.2 },
    { zero: 2.1, clock: 1.6, time: 1.4, mirror: 1.5, echo: 1.6, ghost: 1.3, key: 1.5, door: 1.2, close: 1.1, open: 1.1 },
    { verse: 1.3, bridge: 1.2, intro: 1.0 }),
  P('codestyle-visual', 0.55, 0.0, 3.4, 'cool', 'digital lines with icons',
    { space: 2.3, city: 2.2, void: 1.8, road: 1.2 },
    { phone: 1.6, game: 1.5, clock: 1.4, time: 1.3, star: 1.0, plane: 1.1, train: 1.1, echo: 1.3, key: 1.4, mirror: 1.2 },
    { verse: 1.2, bridge: 1.1 }),
  P('branches', 0.34, 0.12, 2.0, 'warm', 'organic lines & gentle build',
    { garden: 3.1, road: 2.5, sunlit: 2.1, temple: 1.9, dream: 1.5 },
    { tree: 2.3, flower: 1.8, grow: 2.1, wind: 1.5, mountain: 1.6, earth: 1.6, walk: 1.5, bird: 1.3, hold: 1.1, time: 1.0 },
    { verse: 1.5, bridge: 1.7, intro: 1.3, outro: 1.5 }),
  P('web', 0.44, -0.28, 2.7, 'mono', 'delicate threads & tension',
    { winter: 3.2, storm: 2.3, space: 2.2, void: 1.8, night: 1.6 },
    { snow: 2.0, ice: 2.0, cold: 1.8, freeze: 1.8, ghost: 1.9, fear: 1.6, around: 1.5, shadow: 1.6, pull: 1.4, hide: 1.4 },
    { bridge: 2.0, verse: 1.1, intro: 1.0 }),
  P('constellation', 0.28, 0.16, 1.9, 'cool', 'stars, night & wonder',
    { space: 3.6, night: 3.5, temple: 2.7, dream: 2.4, winter: 1.9 },
    { star: 2.4, moon: 2.3, sky: 2.0, night: 1.9, dream: 1.5, forever: 1.7, god: 1.7, pray: 1.5, light: 1.1, soul: 1.4 },
    { intro: 1.9, bridge: 1.8, outro: 2.0, verse: 1.1 }),
  P('record', 0.46, 0.08, 2.6, 'warm', 'groove, nostalgia & vinyl feel',
    { night: 2.4, club: 2.1, heart: 1.8, dream: 1.6, sunlit: 1.2 },
    { sing: 2.1, echo: 1.7, time: 1.6, forever: 1.4, beat: 1.5, bell: 1.2, soul: 1.5, dance: 1.1, return: 1.3, wait: 1.2 },
    { verse: 1.6, outro: 1.4, intro: 1.2 }),
  P('rose', 0.36, 0.05, 2.1, 'warm', 'romance & floral lyrics',
    { heart: 3.5, garden: 3.3, fire: 1.6, temple: 1.5 },
    { love: 2.1, kiss: 2.1, flower: 2.3, heartbreak: 2.0, bleed: 1.7, beauty: 1.8, pain: 1.4, cry: 1.2, hold: 1.3, butterfly: 1.4 },
    { verse: 1.5, bridge: 1.6, outro: 1.4, chorus: 0.9 }),
  P('messages', 0.46, -0.05, 3.2, 'cool', 'conversational & intimate lines',
    { heart: 2.6, city: 2.1, rain: 1.2, night: 1.4 },
    { phone: 2.6, call: 2.5, letter: 2.3, whisper: 1.4, wait: 1.4, leave: 1.5, lonely: 1.5, kiss: 1.0, heartbreak: 1.3, away: 1.4 },
    { verse: 1.7, bridge: 1.1 }),
  P('money', 0.68, 0.25, 3.8, 'gold', 'wealth, gold & swagger',
    { gold: 3.8, club: 1.6, city: 1.5 },
    { money: 3.0, gold: 2.8, gem: 2.6, crown: 2.5, drink: 1.2, party: 1.0, car: 1.0, big: 0.9 },
    { chorus: 1.5, verse: 1.3 }),
  P('map', 0.56, 0.1, 3.0, 'warm', 'journeys, roads & distance',
    { road: 3.8, city: 2.0, sunlit: 1.2, sea: 1.2 },
    { road: 2.8, car: 2.4, train: 2.5, plane: 2.5, walk: 1.8, run: 1.5, away: 2.0, home: 1.9, leave: 1.5, chase: 1.6, mountain: 1.4 },
    { verse: 1.6, bridge: 1.2 }),
  P('notifications', 0.6, 0.05, 3.4, 'vivid', 'late-night alerts & bustle',
    { city: 2.9, club: 1.6, night: 1.4, heart: 1.1 },
    { phone: 2.3, call: 2.2, wake: 2.0, clock: 1.8, time: 1.4, loud: 1.3, letter: 1.6, wait: 1.1, near: 1.0 },
    { verse: 1.3, intro: 0.8 }),
];

const BY_ID = new Map(PROFILES.map(p => [p.id, p]));
const ALL_IDS = THEMES.map(t => t.id);

export interface Cast { verse: string; chorus: string; bridge: string }
export interface ThemeScore { id: string; score: number; reason: string }
export interface SmartCast {
  cast: Cast;
  intro: string;
  outro: string;
  reasons: Record<Role, string>;
  summary: string;
}

const gauss = (x: number, mu: number, sigma: number) => Math.exp(-(((x - mu) / sigma) ** 2));

function paletteTone(colors?: Colors | null): Profile['tone'] | null {
  if (!colors) return null;
  const [h, s] = toHsl(rgb(colors.accent));
  if (s < 0.18) return 'mono';
  if (s > 0.72 && (h >= 270 || h <= 20 || (h >= 165 && h <= 205))) return 'vivid';
  if (h >= 34 && h <= 65 && s >= 0.35) return 'gold';
  if (h < 70 || h > 305) return 'warm';
  return 'cool';
}

export interface ScoreOpts {
  section?: Section | null;
  lineMoods?: LineMood[];
  motifs?: Act[];
  energy?: number;
  valence?: number;
  pace?: number;
  colors?: Colors | null;
  exclude?: Set<string>;
  jitter?: () => number;
  jitterAmp?: number;
  /** How strongly narrative cue density boosts Story. */
  cueDensity?: number;
}

const WORLD_LABEL: Record<World, string> = {
  night: 'night', rain: 'rain', sea: 'ocean', fire: 'fire', garden: 'garden', road: 'road trip', city: 'city',
  winter: 'winter', sunlit: 'sunlit', storm: 'storm', space: 'space', club: 'club', gold: 'gold', heart: 'love',
  dream: 'dreamy', battle: 'fierce', temple: 'spiritual', void: 'moody',
};

/** Score every theme against a song's reading and optional local section/line mood and cover palette. */
export function scoreThemes(r: Reading, opts: ScoreOpts = {}): ThemeScore[] {
  const energy = opts.energy ?? opts.section?.energy ?? r.energy;
  const valence = opts.valence ?? (opts.lineMoods?.length ? opts.lineMoods.reduce((a, m) => a + m.valence, 0) / opts.lineMoods.length : r.valence);
  const pace = opts.pace ?? r.pace;
  const role = opts.section?.kind;
  const tone = paletteTone(opts.colors);
  const cueDensity = opts.cueDensity ?? (r.cues.filter(c => c && !c.negated && c.strength > 0.4).length / Math.max(1, r.cues.length));
  const motifSet = new Map<Act, number>();
  const baseMotifs = opts.motifs ?? r.motifs;
  baseMotifs.forEach((m, i) => motifSet.set(m, Math.max(motifSet.get(m) ?? 0, 1 - i * 0.1)));
  if (opts.lineMoods) for (const lm of opts.lineMoods) if (lm.lead && !lm.lead.negated) motifSet.set(lm.lead.act, Math.max(motifSet.get(lm.lead.act) ?? 0, lm.lead.strength * 1.15));

  const out: ThemeScore[] = [];
  for (const p of PROFILES) {
    if (opts.exclude?.has(p.id)) continue;
    let s = 0;
    const worldHit = p.worlds[r.world] ?? 0;
    s += worldHit;

    let motifScore = 0, bestAct: Act | null = null, bestW = 0;
    for (const [act, w] of Object.entries(p.motifs) as [Act, number][]) {
      const m = motifSet.get(act);
      if (m) {
        const add = w * m;
        motifScore += add;
        if (add > bestW) { bestW = add; bestAct = act; }
      }
    }
    s += Math.min(4.8, motifScore);

    // Mood + tempo similarity (Gaussian affinity in energy/valence/pace space).
    s += gauss(energy, p.energy, 0.34) * 2.2;
    s += gauss(valence, p.valence, 0.65) * 1.2;
    s += gauss(pace, p.pace, 2.0) * 0.9;

    if (role && p.roles[role]) s += p.roles[role]!;
    if (tone && tone === p.tone) s += 0.65;
    if (p.id === 'story') s += clamp((cueDensity - 0.08) * 10, 0, 2.8);
    if (opts.jitter) s += opts.jitter() * (opts.jitterAmp ?? 0.35);

    const feel = energy > 0.68 ? 'high energy' : energy < 0.34 ? 'calm' : valence > 0.25 ? 'bright' : valence < -0.25 ? 'dark' : 'balanced';
    const why = bestAct && bestW >= 0.9
      ? `${WORLD_LABEL[r.world]} · “${bestAct}” · ${feel}`
      : worldHit >= 2.0
        ? `${WORLD_LABEL[r.world]} · ${feel}`
        : `${p.cue} · ${feel}`;
    out.push({ id: p.id, score: s, reason: why });
  }
  return out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}

/**
 * Full 5-role smart cast with human-readable reasons. Deterministic for a given song and cover palette:
 * verse, chorus and bridge always differ, while intro and outro feel cohesive.
 */
export function smartCast(r: Reading, colors?: Colors | null): SmartCast {
  const pick = rng(r.seed ^ 0x51ab);
  const moodsFor = (kind: Role) => {
    const secs = r.sections.filter(s => s.kind === kind);
    if (!secs.length) return { section: { kind, from: 0, to: 0, start: 0, end: 0, nth: 0, energy: kind === 'chorus' ? Math.min(1, r.energy + 0.16) : kind === 'intro' || kind === 'outro' ? Math.max(0.12, r.energy - 0.16) : r.energy } as Section, lineMoods: [] as LineMood[] };
    const section = secs[0], lineMoods = r.lines.slice(section.from, section.to + 1);
    return { section, lineMoods };
  };
  const choose = (kind: Role, exclude: Set<string>, temp = 1.2): ThemeScore => {
    const ctx = moodsFor(kind);
    const ranked = scoreThemes(r, { section: ctx.section, lineMoods: ctx.lineMoods, colors, exclude });
    const top = ranked.slice(0, 4);
    if (!top.length) return { id: ALL_IDS[0], score: 0, reason: 'default' };
    const maxS = top[0].score;
    const weights = top.map(x => Math.exp((x.score - maxS) / temp));
    let t = pick() * weights.reduce((a, b) => a + b, 0);
    return top.find((_, i) => (t -= weights[i]) <= 0) ?? top[0];
  };

  const chorus = choose('chorus', new Set(), 1.25);
  const verse = choose('verse', new Set([chorus.id]), 1.2);
  const bridge = choose('bridge', new Set([chorus.id, verse.id]), 1.35);
  const intro = choose('intro', new Set([chorus.id]), 1.0);
  const outro = choose('outro', new Set([chorus.id]), 1.0);

  return {
    cast: { verse: verse.id, chorus: chorus.id, bridge: bridge.id },
    intro: intro.id,
    outro: outro.id,
    reasons: { intro: intro.reason, verse: verse.reason, chorus: chorus.reason, bridge: bridge.reason, outro: outro.reason },
    summary: `${WORLD_LABEL[r.world]} · ${r.energy > 0.68 ? 'high energy' : r.energy < 0.34 ? 'calm' : 'mid energy'}`,
  };
}

/** Backwards-compatible cast picker returning distinct verse, chorus and bridge style IDs. */
export function castFor(r: Reading, colors?: Colors | null): Cast {
  return smartCast(r, colors).cast;
}

export const styleOf = (c: Cast, s: Section | null) => (s?.kind === 'chorus' ? c.chorus : s?.kind === 'bridge' ? c.bridge : c.verse);

/** Style choice for a section using the full 5-role smart cast. */
export const styleFromSmart = (sc: SmartCast, s: Section | null) => {
  if (!s) return sc.intro || sc.cast.verse;
  if (s.kind === 'intro') return sc.intro;
  if (s.kind === 'outro') return sc.outro;
  if (s.kind === 'chorus') return sc.cast.chorus;
  if (s.kind === 'bridge') return sc.cast.bridge;
  return sc.cast.verse;
};

export interface SmartSlot { start: number; end: number; theme: string; reason: string }
export interface SmartTimeline { slots: SmartSlot[]; summary: string }

/**
 * Builds a deterministic, creative style timeline for Smart shuffle.
 * Picks the best-fitting style for each stretch of lyrics — reacting to literal motifs (e.g. phone/call/letter ->
 * Messages, star/moon -> Constellation, rain/cry -> Ink, money/gold -> Money, road/car -> Map) as well as mood,
 * energy, section role and cover palette. Switches happen ONLY on line starts (section changes, instrumental gaps,
 * or sustained ~12–18 s lyric shifts), never mid-line, and avoid repeating the immediately preceding style.
 */
export function planSmartTimeline(song: Song, r: Reading, colors?: Colors | null): SmartTimeline {
  const L = song.lines;
  const dur = Math.max(song.duration || (L.length ? L[L.length - 1].end : 180), 30);
  const summary = `${WORLD_LABEL[r.world]} · ${r.energy > 0.68 ? 'high energy' : r.energy < 0.34 ? 'calm' : 'mid energy'}`;
  const pick = rng(r.seed ^ 0x9e3779b9);

  if (!L.length || song.sync === 'title') {
    const top = scoreThemes(r, { colors, jitter: pick, jitterAmp: 0.2 })[0] ?? { id: ALL_IDS[0], reason: summary };
    return { slots: [{ start: 0, end: dur, theme: top.id, reason: top.reason }], summary };
  }

  const secIndexAt = (li: number) => r.sections.findIndex(s => li >= s.from && li <= s.to);
  const used = new Set<string>();
  const motifTheme = (lineIdx: number) => {
    const to = Math.min(L.length - 1, lineIdx + 2);
    const lineMoods = r.lines.slice(lineIdx, to + 1);
    const section = r.sections[secIndexAt(lineIdx)] ?? null;
    const energy = lineMoods.length ? lineMoods.reduce((a, m) => a + m.energy, 0) / lineMoods.length : r.energy;
    const valence = lineMoods.length ? lineMoods.reduce((a, m) => a + m.valence, 0) / lineMoods.length : r.valence;
    return scoreThemes(r, { section, lineMoods, energy, valence, colors })[0];
  };

  // Partition into musical scenes at section breaks, long pauses, strong lyric motif changes, or every ~14–18 s.
  const cuts: number[] = [0];
  let segStart = L[0].start;
  let lastSec = secIndexAt(0);
  let lastBest = motifTheme(0)?.id ?? '';

  for (let i = 1; i < L.length; i++) {
    const prev = L[i - 1], cur = L[i], elapsed = cur.start - segStart;
    const secI = secIndexAt(i);
    const secChanged = secI >= 0 && secI !== lastSec;
    const pause = cur.start - prev.end >= 2.4;
    const probe = elapsed >= 9.0 ? motifTheme(i) : null;
    const motifShift = !!probe && probe.id !== lastBest && probe.score >= 5.2 && elapsed >= 9.5;
    if ((secChanged && elapsed >= 8.5) || (pause && elapsed >= 8.0) || motifShift || elapsed >= 18.0) {
      cuts.push(i);
      segStart = cur.start;
      lastBest = probe?.id ?? motifTheme(i)?.id ?? lastBest;
    }
    lastSec = secI;
  }

  let prevTheme = '';
  const slots: SmartSlot[] = cuts.map((from, ci) => {
    const to = (cuts[ci + 1] ?? L.length) - 1;
    const start = ci === 0 ? 0 : L[from].start;
    const end = cuts[ci + 1] !== undefined ? L[cuts[ci + 1]].start : Math.max(dur, L[L.length - 1].end + 4);
    const secI = secIndexAt(from), section = secI >= 0 ? r.sections[secI] : null;
    const lineMoods = r.lines.slice(from, to + 1);
    const energy = lineMoods.length ? lineMoods.reduce((a, m) => a + m.energy, 0) / lineMoods.length : r.energy;
    const valence = lineMoods.length ? lineMoods.reduce((a, m) => a + m.valence, 0) / lineMoods.length : r.valence;

    const exclude = new Set<string>();
    if (prevTheme) exclude.add(prevTheme);
    const ranked = scoreThemes(r, { section, lineMoods, energy, valence, colors, exclude, jitter: pick, jitterAmp: 0.25 });
    // Favor fresh themes from the top fitting candidates so one song feels varied and cinematic, yet always relevant.
    const top = ranked.slice(0, 4);
    const fresh = top.filter(x => !used.has(x.id) && x.score >= top[0].score - 1.6);
    const pool = fresh.length ? fresh : top;
    const maxS = pool[0]?.score ?? 0;
    const weights = pool.map(x => Math.exp((x.score - maxS) / 0.85));
    let t = pick() * weights.reduce((a, b) => a + b, 0);
    const chosen = pool.find((_, i) => (t -= weights[i]) <= 0) ?? pool[0] ?? { id: ALL_IDS[0], score: 0, reason: summary };

    used.add(chosen.id);
    prevTheme = chosen.id;
    return { start, end, theme: chosen.id, reason: chosen.reason };
  });

  return { slots, summary };
}

/** Pure lookup of the active Smart shuffle slot at song time `t` so seeking lands on the exact same style. */
export function smartSlotAt(plan: SmartTimeline, t: number): SmartSlot | null {
  if (!plan.slots.length) return null;
  let lo = 0, hi = plan.slots.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (plan.slots[m].start <= t) lo = m + 1;
    else hi = m;
  }
  return plan.slots[Math.max(0, lo - 1)];
}
