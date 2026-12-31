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
  P('story', 0.46, 0.05, 2.5, 'vivid', 'expressive lyrics',
    { rain: 1.5, fire: 1.8, sea: 1.8, storm: 2.0, night: 1.2, dream: 1.6, battle: 1.8, heart: 1.4, sunlit: 1.4, temple: 1.6 },
    { fly: 1.4, fall: 1.3, rise: 1.3, explode: 1.6, break: 1.2, burn: 1.4, lightning: 1.5, butterfly: 1.4, rainbow: 1.3 },
    { chorus: 1.6, bridge: 0.9, verse: 0.4 }),
  P('neon', 0.56, 0.12, 2.9, 'vivid', 'city nights & energy',
    { city: 2.8, club: 2.7, rain: 1.6, road: 1.4, night: 1.4 },
    { party: 2.0, dance: 2.0, city: 2.2, night: 1.1, beat: 1.7, loud: 1.5, drunk: 1.3, crazy: 1.4, light: 0.8 },
    { chorus: 1.4, verse: 0.7, bridge: 0.2 }),
  P('ink', 0.28, -0.22, 1.7, 'cool', 'rain, water & reflective mood',
    { rain: 2.9, sea: 2.6, dream: 2.1, void: 1.6, night: 1.2, winter: 1.4 },
    { rain: 2.3, water: 2.0, sea: 2.0, cry: 1.9, drown: 2.0, sink: 1.6, smoke: 1.5, fade: 1.6, shadow: 1.4, dream: 1.3, lonely: 1.3 },
    { intro: 1.6, verse: 1.2, bridge: 1.4, outro: 1.6 }),
  P('ship', 0.54, -0.08, 2.7, 'cool', 'motion, drama & wide space',
    { sea: 2.5, storm: 2.7, battle: 2.5, fire: 2.0, road: 1.5, space: 1.5 },
    { boat: 2.4, sea: 1.8, storm: 2.0, wind: 1.6, lightning: 1.8, fly: 1.6, war: 1.8, fire: 1.4, rise: 1.3, climb: 1.4 },
    { chorus: 1.4, bridge: 0.9, verse: 0.6 }),
  P('fisheye', 0.56, 0.16, 3.3, 'vivid', 'fast rhythm & bold focus',
    { club: 2.4, gold: 2.0, city: 1.8, battle: 1.5, storm: 1.2, road: 1.0 },
    { fast: 2.0, beat: 1.9, loud: 1.6, crazy: 1.8, spin: 1.8, jump: 1.7, dance: 1.4, eyes: 1.5, big: 1.3 },
    { chorus: 1.3, verse: 0.8 }),
  P('visual', 0.44, 0.34, 2.4, 'warm', 'bright imagery & clear symbols',
    { sunlit: 2.7, garden: 2.1, heart: 1.3, temple: 1.3, dream: 1.0 },
    { sun: 2.0, morning: 1.8, rainbow: 2.1, smile: 1.6, laugh: 1.6, bird: 1.6, butterfly: 1.6, hope: 1.5, light: 1.1, sky: 1.1 },
    { verse: 1.1, chorus: 1.0, intro: 0.8 }),
  P('fisheye-visual', 0.54, 0.25, 3.1, 'vivid', 'punchy hooks & lively visuals',
    { city: 2.1, club: 2.4, sunlit: 1.6, gold: 1.6, fire: 1.3, heart: 1.0 },
    { party: 1.9, dance: 1.9, beat: 1.7, crazy: 1.6, eyes: 1.5, star: 1.1, fire: 1.2, kiss: 1.3, fast: 1.5 },
    { chorus: 1.4, verse: 0.7 }),
  P('wall', 0.52, -0.26, 3.0, 'mono', 'heavy punch & raw tension',
    { battle: 2.8, storm: 2.4, void: 2.3, city: 1.2, fire: 1.1 },
    { anger: 2.2, hit: 2.0, break: 2.0, loud: 1.8, heavy: 1.9, war: 2.0, gun: 1.9, knife: 1.8, fear: 1.4, shake: 1.5 },
    { chorus: 1.2, verse: 0.9, bridge: 0.9 }),
  P('butter', 0.36, 0.36, 2.0, 'gold', 'warm glow & smooth flow',
    { sunlit: 2.5, sea: 1.7, heart: 1.9, garden: 1.8, dream: 1.4 },
    { love: 1.4, peace: 1.8, smile: 1.6, morning: 1.7, sun: 1.5, melt: 1.9, float: 1.7, slow: 1.6, beauty: 1.6, light: 1.0 },
    { intro: 1.1, verse: 1.2, outro: 1.3, chorus: 0.6 }),
  P('slot', 0.58, 0.24, 3.2, 'gold', 'high energy & rapid turns',
    { club: 2.6, gold: 2.5, fire: 2.0, battle: 1.6, city: 1.2 },
    { game: 2.3, spin: 2.1, party: 1.8, money: 1.7, gold: 1.6, crazy: 1.7, double: 1.8, hit: 1.4, fire: 1.4, jump: 1.5, dance: 1.5 },
    { chorus: 1.3, verse: 0.6 }),
  P('silk', 0.26, 0.04, 1.6, 'cool', 'soft focus & quiet atmosphere',
    { dream: 2.6, night: 1.8, winter: 2.1, temple: 2.0, rain: 1.5, sea: 1.5 },
    { whisper: 2.2, silence: 2.2, sleep: 2.1, peace: 2.0, slow: 1.9, fade: 1.6, pray: 1.6, soul: 1.6, cloud: 1.5, forever: 1.2 },
    { intro: 1.7, outro: 1.7, bridge: 1.4, verse: 1.0 }),
  P('codestyle', 0.42, -0.14, 2.8, 'mono', 'crisp minimal rhythm',
    { void: 2.6, city: 1.7, space: 1.5, night: 1.1, winter: 1.1 },
    { zero: 2.3, clock: 1.9, time: 1.6, mirror: 1.8, echo: 1.8, ghost: 1.5, key: 1.8, door: 1.5, close: 1.3, open: 1.3 },
    { verse: 1.2, bridge: 1.2, intro: 0.9 }),
  P('codestyle-visual', 0.45, 0.02, 2.8, 'cool', 'digital lines with icons',
    { space: 2.1, city: 2.0, void: 1.6, road: 1.1, club: 1.0 },
    { phone: 1.7, game: 1.8, clock: 1.6, time: 1.5, star: 1.1, plane: 1.4, train: 1.4, echo: 1.5, key: 1.6, mirror: 1.4 },
    { verse: 1.1, bridge: 1.1 }),
  P('branches', 0.34, 0.14, 2.0, 'warm', 'organic lines & gentle build',
    { garden: 2.6, sunlit: 1.8, temple: 1.7, dream: 1.3, road: 1.1 },
    { tree: 2.5, flower: 2.0, grow: 2.3, wind: 1.6, mountain: 1.9, earth: 1.8, walk: 1.3, bird: 1.5, hold: 1.1, time: 0.9 },
    { verse: 1.2, bridge: 1.4, intro: 1.0, outro: 1.2 }),
  P('web', 0.40, -0.24, 2.4, 'mono', 'delicate threads & tension',
    { winter: 2.7, storm: 2.0, space: 1.8, void: 1.7, night: 1.2 },
    { snow: 2.3, ice: 2.3, cold: 2.0, freeze: 2.0, ghost: 2.1, fear: 1.8, around: 1.5, shadow: 1.7, pull: 1.5, hide: 1.5 },
    { bridge: 1.7, verse: 1.0, intro: 0.9 }),
  P('constellation', 0.30, 0.16, 1.9, 'cool', 'stars, night & wonder',
    { space: 3.1, night: 2.5, temple: 2.1, dream: 1.9, winter: 1.5 },
    { star: 2.6, moon: 2.5, sky: 2.1, night: 1.8, dream: 1.4, forever: 1.6, god: 1.9, pray: 1.6, light: 1.1, soul: 1.4 },
    { intro: 1.4, bridge: 1.4, outro: 1.5, verse: 0.9 }),
  P('record', 0.42, 0.08, 2.4, 'warm', 'groove, nostalgia & vinyl feel',
    { night: 1.8, club: 1.7, heart: 1.5, dream: 1.4, sunlit: 1.1, void: 1.0 },
    { sing: 2.3, echo: 1.9, time: 1.7, forever: 1.5, beat: 1.6, bell: 1.4, soul: 1.6, dance: 1.2, return: 1.5, wait: 1.3 },
    { verse: 1.3, outro: 1.2, intro: 1.0 }),
  P('rose', 0.35, 0.06, 2.0, 'warm', 'romance & floral lyrics',
    { heart: 2.6, garden: 2.5, fire: 1.2, temple: 1.2 },
    { love: 2.1, kiss: 2.2, flower: 2.4, heartbreak: 2.1, bleed: 1.8, beauty: 1.9, pain: 1.5, cry: 1.2, hold: 1.3, butterfly: 1.5 },
    { verse: 1.2, bridge: 1.3, outro: 1.1, chorus: 0.8 }),
  P('messages', 0.42, -0.04, 2.6, 'cool', 'conversational & intimate lines',
    { heart: 2.0, city: 1.7, rain: 1.1, night: 1.2, void: 1.0 },
    { phone: 2.8, call: 2.7, letter: 2.5, whisper: 1.4, wait: 1.3, leave: 1.2, lonely: 1.5, heartbreak: 1.3, near: 1.0 },
    { verse: 1.4, bridge: 1.1 }),
  P('money', 0.50, 0.22, 3.0, 'gold', 'wealth, gold & swagger',
    { gold: 3.1, club: 1.6, city: 1.4 },
    { money: 3.0, gold: 2.8, gem: 2.7, crown: 2.6, drink: 1.5, party: 1.1, big: 1.0 },
    { chorus: 1.3, verse: 1.1 }),
  P('map', 0.44, 0.10, 2.5, 'warm', 'journeys & open roads',
    { road: 2.5, sunlit: 0.9, sea: 0.9 },
    { road: 2.6, car: 2.2, train: 2.4, plane: 2.4, mountain: 1.5, chase: 1.2, walk: 0.7, run: 0.6, away: 0.6, home: 0.6 },
    { verse: 1.1, bridge: 0.9 }),
  P('notifications', 0.48, 0.04, 2.8, 'vivid', 'late-night alerts & bustle',
    { city: 2.2, club: 1.5, night: 1.2, heart: 1.0, space: 0.9 },
    { phone: 2.5, call: 2.4, wake: 2.2, clock: 2.0, time: 1.5, loud: 1.3, letter: 1.8, wait: 1.1, near: 1.0 },
    { verse: 1.2, intro: 0.8 }),
];

const BY_ID = new Map(PROFILES.map(p => [p.id, p]));
const ALL_IDS = THEMES.map(t => t.id);

/** Visual families so back-to-back Smart shuffle transitions always feel fresh and distinct. */
const FAMILY: Record<string, string> = {
  story: 'cinematic', ship: 'cinematic', ink: 'cinematic', silk: 'cinematic',
  neon: 'kinetic', fisheye: 'kinetic', 'fisheye-visual': 'kinetic', wall: 'kinetic', butter: 'kinetic',
  record: 'object', rose: 'object', messages: 'object', notifications: 'object', money: 'object', slot: 'object', map: 'object',
  visual: 'graphic', branches: 'graphic', web: 'graphic', constellation: 'graphic',
  codestyle: 'digital', 'codestyle-visual': 'digital',
};

export interface Cast { verse: string; chorus: string; bridge: string }
export interface ThemeScore { id: string; score: number; reason: string; motifHit?: number }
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
  /** When true, rely on local line cues and dampen global world weight so one chorus word never hijacks every slot. */
  localOnly?: boolean;
  /** Previous visual family to softly prefer switching into a different visual style. */
  prevFamily?: string;
  /** Cross-song theme usage counts for fairness cooldown across the full 22-theme pool. */
  recent?: Map<string, number>;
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
  if (!opts.localOnly) {
    const baseMotifs = opts.motifs ?? r.motifs;
    baseMotifs.forEach((m, i) => motifSet.set(m, Math.max(motifSet.get(m) ?? 0, 1 - i * 0.1)));
  } else if (opts.motifs) {
    for (const m of opts.motifs) motifSet.set(m, Math.max(motifSet.get(m) ?? 0, 1));
  }
  if (opts.lineMoods) for (const lm of opts.lineMoods) if (lm.lead && !lm.lead.negated) motifSet.set(lm.lead.act, Math.max(motifSet.get(lm.lead.act) ?? 0, lm.lead.strength * 1.15));

  const out: ThemeScore[] = [];
  for (const p of PROFILES) {
    if (opts.exclude?.has(p.id)) continue;
    let s = 0;
    const rawWorld = p.worlds[r.world] ?? 0;
    const worldHit = opts.localOnly ? Math.min(1.15, rawWorld * 0.35) : rawWorld;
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
    const cappedMotif = Math.min(opts.localOnly ? 4.4 : 4.8, motifScore);
    s += cappedMotif;

    // Mood + tempo similarity (Gaussian affinity calibrated to real reader.ts distributions).
    s += gauss(energy, p.energy, 0.24) * 1.9;
    s += gauss(valence, p.valence, 0.55) * 1.1;
    s += gauss(pace, p.pace, 1.5) * 0.85;

    if (role && p.roles[role]) s += p.roles[role]! * (opts.localOnly ? 0.65 : 1);
    if (tone && tone === p.tone) s += 0.5;
    if (p.id === 'story') s += clamp((cueDensity - 0.08) * (opts.localOnly ? 5 : 10), 0, opts.localOnly ? 1.4 : 2.8);
    if (opts.prevFamily && FAMILY[p.id] && FAMILY[p.id] !== opts.prevFamily) s += 0.55;
    // Cross-song cooldown: softly step back themes shown heavily in recent songs unless lyrics directly match right here.
    const recentCount = opts.recent?.get(p.id) ?? 0;
    if (recentCount > 0 && cappedMotif < 2.2) s -= Math.min(2.6, recentCount * 0.65);
    if (opts.jitter) s += opts.jitter() * (opts.jitterAmp ?? 0.35);

    const feel = energy > 0.55 ? 'high energy' : energy < 0.32 ? 'calm' : valence > 0.2 ? 'bright' : valence < -0.18 ? 'dark' : 'balanced';
    const why = bestAct && bestW >= 0.85
      ? `${WORLD_LABEL[r.world]} · “${bestAct}” · ${feel}`
      : rawWorld >= 2.0
        ? `${WORLD_LABEL[r.world]} · ${feel}`
        : `${p.cue} · ${feel}`;
    out.push({ id: p.id, score: s, reason: why, motifHit: cappedMotif });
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
    if (!secs.length) return { section: { kind, from: 0, to: 0, start: 0, end: 0, nth: 0, energy: kind === 'chorus' ? Math.min(1, r.energy + 0.14) : kind === 'intro' || kind === 'outro' ? Math.max(0.12, r.energy - 0.14) : r.energy } as Section, lineMoods: [] as LineMood[] };
    const section = secs[0], lineMoods = r.lines.slice(section.from, section.to + 1);
    return { section, lineMoods };
  };
  const choose = (kind: Role, exclude: Set<string>, temp = 1.2): ThemeScore => {
    const ctx = moodsFor(kind);
    const ranked = scoreThemes(r, { section: ctx.section, lineMoods: ctx.lineMoods, colors, exclude });
    const top = ranked.slice(0, 5);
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
    summary: `${WORLD_LABEL[r.world]} · ${r.energy > 0.55 ? 'high energy' : r.energy < 0.32 ? 'calm' : 'mid energy'}`,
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

/** Extract every non-negated lyric motif that actually appears in lines [from..to]. */
function localMotifsOf(song: Song, r: Reading, from: number, to: number): Act[] {
  const seen = new Set<Act>();
  const firstGi = song.lines[from]?.words[0]?.gi;
  const lastLine = song.lines[to];
  const lastGi = lastLine?.words[lastLine.words.length - 1]?.gi;
  if (firstGi !== undefined && lastGi !== undefined) {
    for (let gi = firstGi; gi <= lastGi && gi < r.cues.length; gi++) {
      const c = r.cues[gi];
      if (c && !c.negated && c.strength >= 0.35) seen.add(c.act);
    }
  }
  for (let i = from; i <= to && i < r.lines.length; i++) {
    const lead = r.lines[i]?.lead;
    if (lead && !lead.negated && lead.strength >= 0.35) seen.add(lead.act);
  }
  return [...seen];
}

/** Local speaking pace (words/sec) for a slice of lines. */
function localPaceOf(song: Song, from: number, to: number, fallback: number): number {
  let words = 0, span = 0;
  for (let i = from; i <= to && i < song.lines.length; i++) {
    const l = song.lines[i];
    words += l.words.length;
    span += Math.max(0.5, l.end - l.start);
  }
  return span > 0.5 ? clamp(words / span, 0.5, 6.0) : fallback;
}

/**
 * Builds an unbreakable, creative Smart shuffle timeline using the full 22-theme pool:
 * - Strictly NO repeats inside a song until all 22 themes have been shown (resets keeping the last 8 excluded).
 * - Matches each stretch strictly on its OWN local lyric cues, energy, valence, pace, section role, and cover colors
 *   (so one chorus word like "car" can never hijack the entire song into Map).
 * - Favors contrasting visual families between consecutive switches and applies optional cross-song recency cooldown
 *   so every theme in the catalog gets fair, smart rotation.
 * - Switches happen ONLY on line starts (section breaks, pauses, strong lyric shifts, or every ~14–18 s).
 */
export function planSmartTimeline(song: Song, r: Reading, colors?: Colors | null, recent?: Map<string, number>, userExcluded?: Set<string>): SmartTimeline {
  const L = song.lines;
  const dur = Math.max(song.duration || (L.length ? L[L.length - 1].end : 180), 30);
  const summary = `${WORLD_LABEL[r.world]} · ${r.energy > 0.55 ? 'high energy' : r.energy < 0.32 ? 'calm' : 'mid energy'}`;
  const pick = rng(r.seed ^ 0x9e3779b9);
  // Keep at least 3 themes eligible even if a user excludes almost the whole catalog.
  const baseExclude = userExcluded && ALL_IDS.length - userExcluded.size >= 3 ? new Set(userExcluded) : new Set<string>();
  const activePoolSize = Math.max(3, ALL_IDS.length - baseExclude.size);

  if (!L.length || song.sync === 'title') {
    const top = scoreThemes(r, { colors, recent, exclude: baseExclude, jitter: pick, jitterAmp: 0.45 })[0] ?? { id: ALL_IDS[0], reason: summary };
    return { slots: [{ start: 0, end: dur, theme: top.id, reason: top.reason }], summary };
  }

  const secIndexAt = (li: number) => r.sections.findIndex(s => li >= s.from && li <= s.to);
  const motifTheme = (lineIdx: number) => {
    const to = Math.min(L.length - 1, lineIdx + 2);
    const lineMoods = r.lines.slice(lineIdx, to + 1);
    const motifs = localMotifsOf(song, r, lineIdx, to);
    const section = r.sections[secIndexAt(lineIdx)] ?? null;
    const energy = lineMoods.length ? lineMoods.reduce((a, m) => a + m.energy, 0) / lineMoods.length : r.energy;
    const valence = lineMoods.length ? lineMoods.reduce((a, m) => a + m.valence, 0) / lineMoods.length : r.valence;
    const pace = localPaceOf(song, lineIdx, to, r.pace);
    return scoreThemes(r, { section, lineMoods, motifs, energy, valence, pace, colors, exclude: baseExclude, localOnly: true })[0];
  };

  // Partition into musical scenes at section breaks, pauses, strong local lyric shifts, or every ~14–18 s.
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
    const motifShift = !!probe && probe.id !== lastBest && (probe.motifHit ?? 0) >= 2.0 && elapsed >= 9.5;
    if ((secChanged && elapsed >= 8.5) || (pause && elapsed >= 8.0) || motifShift || elapsed >= 17.0) {
      cuts.push(i);
      segStart = cur.start;
      lastBest = probe?.id ?? motifTheme(i)?.id ?? lastBest;
    }
    lastSec = secI;
  }

  // Strict no-repeat bag across all eligible themes for this song.
  const usedInSong = new Set<string>(baseExclude);
  const history: string[] = [];
  let prevFamily = '';

  const slots: SmartSlot[] = cuts.map((from, ci) => {
    const to = (cuts[ci + 1] ?? L.length) - 1;
    const start = ci === 0 ? 0 : L[from].start;
    const end = cuts[ci + 1] !== undefined ? L[cuts[ci + 1]].start : Math.max(dur, L[L.length - 1].end + 4);
    const secI = secIndexAt(from), section = secI >= 0 ? r.sections[secI] : null;
    const lineMoods = r.lines.slice(from, to + 1);
    const motifs = localMotifsOf(song, r, from, to);
    const energy = lineMoods.length ? lineMoods.reduce((a, m) => a + m.energy, 0) / lineMoods.length : r.energy;
    const valence = lineMoods.length ? lineMoods.reduce((a, m) => a + m.valence, 0) / lineMoods.length : r.valence;
    const pace = localPaceOf(song, from, to, r.pace);

    if (usedInSong.size - baseExclude.size >= activePoolSize) {
      // Only reached on very long tracks: keep the last few themes on cooldown while preserving user exclusions.
      usedInSong.clear();
      for (const id of baseExclude) usedInSong.add(id);
      for (const id of history.slice(-Math.min(8, Math.max(1, activePoolSize - 2)))) usedInSong.add(id);
    }

    const ranked = scoreThemes(r, {
      section, lineMoods, motifs, energy, valence, pace, colors,
      exclude: usedInSong, localOnly: true, prevFamily, recent, jitter: pick, jitterAmp: 0.45,
    });
    // Strong direct literal lyric cue takes the lead; otherwise pick cleanly with variety from top fitting unvisited styles.
    const top = ranked[0];
    let chosen: ThemeScore;
    if (top && (top.motifHit ?? 0) >= 2.2) {
      const close = ranked.filter(x => (x.motifHit ?? 0) >= 2.0 && x.score >= top.score - 0.9).slice(0, 3);
      chosen = close.length > 1 ? close[Math.floor(pick() * close.length)] : top;
    } else {
      const bestScore = top?.score ?? 0;
      const pool = ranked.filter(x => x.score >= bestScore - 2.0).slice(0, 8);
      const weights = pool.map(x => Math.exp((x.score - bestScore) / 1.35));
      let t = pick() * weights.reduce((a, b) => a + b, 0);
      chosen = pool.find((_, i) => (t -= weights[i]) <= 0) ?? top ?? { id: ALL_IDS[0], score: 0, reason: summary };
    }

    usedInSong.add(chosen.id);
    history.push(chosen.id);
    prevFamily = FAMILY[chosen.id] ?? '';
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

const HISTORY_KEY = 'afterglow.recentThemes';
const HISTORY_LIMIT = 44;

/** Load cross-song recency counts so Smart shuffle distributes fairly across all 22 themes over time. */
export function loadRecentThemes(): Map<string, number> {
  const counts = new Map<string, number>();
  try {
    const arr = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    if (Array.isArray(arr)) {
      for (const id of arr) if (typeof id === 'string' && BY_ID.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  } catch { /* ignore storage errors */ }
  return counts;
}

/** Persist themes chosen for a song so the next song naturally favors fresh styles from the full pool. */
export function recordRecentThemes(themes: string[]): void {
  if (!themes.length) return;
  try {
    const prev = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    const list = (Array.isArray(prev) ? prev : []).filter((x): x is string => typeof x === 'string' && BY_ID.has(x));
    const next = [...list, ...themes.filter(id => BY_ID.has(id))].slice(-HISTORY_LIMIT);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch { /* ignore storage errors */ }
}
