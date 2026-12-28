/**
 * Reads a song for meaning: what each word does or shows, how each line feels, how the song is built, and which world it
 * lives in. Works in every language of the icon dictionary, on the device, with no network. Same song, same reading.
 */
import type { Icon } from './icons';
import { readSong } from './meaning/reader';
import type { Song } from './types';

export { ACTS } from './meaning/acts';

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

const cache = new WeakMap<Song, Reading>();
/** Reads a song once and remembers the answer for as long as the song object lives. */
export function read(song: Song): Reading { let r = cache.get(song); if (!r) cache.set(song, (r = readSong(song))); return r; }
/** The section being sung at song time t, or null before the first line. */
export function sectionAt(r: Reading, t: number): Section | null { let s: Section | null = null; for (const x of r.sections) if (x.start <= t) s = x; return s; }
