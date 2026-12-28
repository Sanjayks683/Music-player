/**
 * Reads a song for meaning: what each word does or shows, how each line feels, how the song is built, and which world it
 * lives in. Works in every language of the icon dictionary, on the device, with no network. Same song, same reading.
 */
import { iconFor, type Icon } from './icons';
import type { Song, Word } from './types';
import { rng } from './anim';

/** What a word makes happen on screen. Grouped by family; see ACTS. */
export type Act =
  // motion
  | 'fall' | 'rise' | 'jump' | 'run' | 'walk' | 'fly' | 'float' | 'sink' | 'spin' | 'turn' | 'swing' | 'shake' | 'dance' | 'hit' | 'push' | 'pull' | 'break' | 'melt' | 'bend' | 'climb' | 'slide' | 'chase' | 'crawl'
  // change
  | 'grow' | 'shrink' | 'appear' | 'fade' | 'open' | 'close' | 'stop' | 'wait' | 'hold' | 'leave' | 'return' | 'burn' | 'freeze' | 'wake' | 'sleep' | 'hide' | 'explode' | 'drown' | 'bleed'
  // nature and light
  | 'fire' | 'water' | 'sea' | 'rain' | 'snow' | 'ice' | 'wind' | 'storm' | 'lightning' | 'sun' | 'moon' | 'star' | 'sky' | 'cloud' | 'flower' | 'tree' | 'mountain' | 'earth' | 'rainbow' | 'smoke' | 'light' | 'dark' | 'night' | 'morning' | 'shadow'
  // feeling
  | 'love' | 'kiss' | 'heartbreak' | 'cry' | 'laugh' | 'smile' | 'anger' | 'fear' | 'lonely' | 'pain' | 'peace' | 'dream' | 'crazy' | 'drunk' | 'pray' | 'hope' | 'death' | 'life' | 'soul' | 'beauty'
  // sound
  | 'loud' | 'whisper' | 'sing' | 'silence' | 'echo' | 'call' | 'beat' | 'bell'
  // things and places
  | 'time' | 'clock' | 'money' | 'gold' | 'gem' | 'crown' | 'road' | 'car' | 'train' | 'plane' | 'boat' | 'home' | 'city' | 'door' | 'key' | 'window' | 'eyes' | 'hand' | 'bird' | 'butterfly' | 'gun' | 'knife' | 'phone' | 'letter' | 'party' | 'drink' | 'game' | 'war' | 'ghost' | 'god' | 'mirror'
  // size, number, direction, speed, temperature, colour
  | 'big' | 'small' | 'long' | 'high' | 'low' | 'deep' | 'many' | 'one' | 'zero' | 'half' | 'double' | 'forever' | 'up' | 'down' | 'left' | 'right' | 'away' | 'near' | 'around' | 'back' | 'fast' | 'slow' | 'hot' | 'cold' | 'heavy' | 'sharp' | 'colour';
export type ActFamily = 'motion' | 'change' | 'nature' | 'feeling' | 'sound' | 'thing' | 'quality';

export interface Cue {
  act: Act;
  family: ActFamily;
  /** 0..1: how strongly to play it. Metaphor, repetition and weak matches lower it; a key word of the song raises it. */
  strength: number;
  /** "don't cry", "no rain": show it being held back or undone, not acted out. */
  negated: boolean;
  /** Global word indexes the cue covers, e.g. "fall in love" is one cue over three words. from = to for single words. */
  from: number;
  to: number;
  icon: Icon | null;
  /** Set for act 'colour', and wherever the words name a colour ("golden hour", "blue sky"). */
  tint?: string;
}
export type World = 'night' | 'rain' | 'sea' | 'fire' | 'garden' | 'road' | 'city' | 'winter' | 'sunlit' | 'storm' | 'space' | 'club' | 'gold' | 'heart' | 'dream' | 'battle' | 'temple' | 'void';
export interface LineMood { /** -1 dark .. 1 bright */ valence: number; /** 0 still .. 1 wild */ energy: number; /** strongest cue in the line, if any */ lead: Cue | null; question: boolean; shout: boolean }
export interface Section { kind: 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro'; /** line indexes, inclusive */ from: number; to: number; start: number; end: number; /** 0 for the first chorus, 1 for the second … */ nth: number; energy: number }
export interface Reading {
  /** One entry per word of the song (by Word.gi). A phrase puts the same Cue object on each of its words. */
  cues: (Cue | null)[];
  lines: LineMood[];
  sections: Section[];
  valence: number;
  energy: number;
  /** Words sung per second in the busiest part; about 1 slow, 3 pop, 6+ rap. */
  pace: number;
  world: World;
  /** The acts that recur most, best first: the song's own motifs. */
  motifs: Act[];
  /** Stable number for this song: seed all random choices from it. */
  seed: number;
}

/* ---- Working stand-in until the full reader lands: single words only, through the icon dictionary. Same signatures. ---- */
const FROM_ICON: Record<string, Act> = {
  sun: 'sun', 'sun-horizon': 'morning', moon: 'moon', 'moon-stars': 'night', 'cloud-moon': 'night', star: 'star', 'shooting-star': 'star', sparkle: 'light', cloud: 'cloud', 'cloud-sun': 'sky', 'cloud-rain': 'rain', umbrella: 'rain', 'cloud-lightning': 'storm', lightning: 'lightning', snowflake: 'snow', wind: 'wind', tornado: 'storm', hurricane: 'storm', rainbow: 'rainbow', waves: 'sea', drop: 'water', fire: 'fire', campfire: 'fire', tree: 'tree', leaf: 'tree', flower: 'flower', 'flower-tulip': 'flower', 'flower-lotus': 'flower', mountains: 'mountain',
  hourglass: 'wait', clock: 'clock', timer: 'time', alarm: 'wake', eye: 'eyes', hand: 'hand', 'hand-grabbing': 'hold', 'hands-praying': 'pray', 'person-simple-walk': 'walk', 'person-simple-run': 'run', skull: 'death', heartbeat: 'beat', heart: 'love', 'heart-break': 'heartbreak', smiley: 'smile', 'smiley-sad': 'cry', 'smiley-angry': 'anger', confetti: 'party', crown: 'crown', sword: 'war', knife: 'knife', bomb: 'explode', 'airplane-tilt': 'plane', 'rocket-launch': 'fly', car: 'car', train: 'train', boat: 'boat', sailboat: 'boat', 'road-horizon': 'road', house: 'home', buildings: 'city', 'door-open': 'door', key: 'key', bed: 'sleep', lightbulb: 'light', 'music-note': 'sing', 'music-notes': 'sing', 'microphone-stage': 'sing', bell: 'bell', phone: 'phone', envelope: 'letter', money: 'money', coins: 'money', gem: 'gem', wine: 'drink', bird: 'bird', butterfly: 'butterfly', ghost: 'ghost', megaphone: 'loud',
};
const FAMILY: Partial<Record<Act, ActFamily>> = { run: 'motion', walk: 'motion', fly: 'motion', hold: 'change', wait: 'change', wake: 'change', sleep: 'change', explode: 'change', love: 'feeling', heartbreak: 'feeling', smile: 'feeling', cry: 'feeling', anger: 'feeling', death: 'feeling', pray: 'feeling', sing: 'sound', loud: 'sound', beat: 'sound', bell: 'sound' };
const NATURE = new Set<Act>(['sun', 'morning', 'moon', 'night', 'star', 'light', 'cloud', 'sky', 'rain', 'storm', 'lightning', 'snow', 'wind', 'rainbow', 'sea', 'water', 'fire', 'tree', 'flower', 'mountain']);
const cache = new WeakMap<Song, Reading>();
export function read(song: Song): Reading {
  const hit = cache.get(song); if (hit) return hit;
  const cueOf = (w: Word): Cue | null => { const icon = iconFor(w), act = icon && FROM_ICON[icon.id]; return act ? { act, family: FAMILY[act] ?? (NATURE.has(act) ? 'nature' : 'thing'), strength: 0.7, negated: false, from: w.gi, to: w.gi, icon } : null; };
  const cues = song.words.map(cueOf), seed = Math.floor(rng(`${song.title}|${song.artist}`)() * 2 ** 31), n = song.lines.length;
  const lines = song.lines.map((l): LineMood => ({ valence: 0, energy: 0.5, lead: l.words.map(w => cues[w.gi]).find(Boolean) ?? null, question: /[?？؟]\s*$/.test(l.text), shout: /[!！]\s*$/.test(l.text) }));
  const count = new Map<Act, number>(); for (const c of cues) if (c) count.set(c.act, (count.get(c.act) ?? 0) + 1); const motifs = [...count].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const r: Reading = { cues, lines, sections: n ? [{ kind: 'verse', from: 0, to: n - 1, start: song.lines[0].start, end: song.lines[n - 1].end, nth: 0, energy: 0.5 }] : [], valence: 0, energy: 0.5, pace: 2.5, world: 'night', motifs, seed };
  cache.set(song, r); return r;
}
/** The section being sung at song time t, or null before the first line. */
export function sectionAt(r: Reading, t: number): Section | null { let s: Section | null = null; for (const x of r.sections) if (x.start <= t) s = x; return s; }
