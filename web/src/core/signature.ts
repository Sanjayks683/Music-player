/**
 * Per-song bespoke choreography DNA: deterministically turns a song's own identity, lyrics reading, energy,
 * valence, pace, and section structure into a unique visual signature so every song feels hand-directed.
 */
import { clamp, rng } from './anim';
import { fromHsl, hex, rgb, toHsl } from './color';
import { read, sectionAt, type Reading, type World } from './meaning';
import type { Colors, Song } from './types';

export type Persona = 'cinematic' | 'kinetic' | 'dreamy' | 'electric' | 'poetic' | 'nocturne' | 'solar' | 'velvet';
export type TransitionStyle = 'aperture' | 'glide-left' | 'glide-up' | 'zoom-bloom' | 'iris-drift' | 'dissolve';
export type PulseStyle = 'snappy' | 'elastic' | 'velvet' | 'staccato';

export interface SongSignature {
  /** Stable 32-bit hash unique to this song (title + artist + lyrics seed). */
  seed: number;
  persona: Persona;
  /** Concise human-readable descriptor shown when Smart shuffle introduces a song. */
  label: string;
  /** Subtle hue shift (-14..+14 deg) so two songs with similar covers still feel distinct. */
  hueShift: number;
  /** Warmth / atmosphere tint RGB hex derived from world + song seed. */
  auraA: string;
  auraB: string;
  /** Ambient drift vector (radians) and slow speed multiplier (0.7..1.45). */
  driftAngle: number;
  driftSpeed: number;
  /** Hardware-composited motion theme transition style for this song. */
  transition: TransitionStyle;
  transitionMs: number;
  easing: string;
  /** Beat reaction personality. */
  pulseStyle: PulseStyle;
  /** Per-song WordFX choreography tuning. */
  fxScale: number;
  fxSpread: number;
  fxTilt: number;
  fxArcY: number;
  fxDriftX: number;
  fxTempo: number;
  /** Per-song vertical lane bias (-0.03..+0.03) so effects sit uniquely in frame. */
  fxLaneBias: number;
  /** Overall ambient glow intensity (0.14..0.34). */
  auraOpacity: number;
}

const WORLD_AURA: Record<World, [string, string]> = {
  night: ['#1b2d6b', '#4d2b7a'],
  rain: ['#173654', '#2c4c70'],
  sea: ['#0e4260', '#186d78'],
  fire: ['#6e1d10', '#9a4312'],
  garden: ['#1a4f36', '#5e3d62'],
  road: ['#5e3818', '#1f445c'],
  city: ['#4c1960', '#145878'],
  winter: ['#1c3c5c', '#3c4c78'],
  sunlit: ['#6e4618', '#783440'],
  storm: ['#1f2d4f', '#3c2156'],
  space: ['#101c4f', '#461a6c'],
  club: ['#5c1258', '#1a4278'],
  gold: ['#5e4512', '#4a2b18'],
  heart: ['#661838', '#421d58'],
  dream: ['#2d2060', '#5b2858'],
  battle: ['#5c1818', '#3c2640'],
  temple: ['#543c1a', '#2d2452'],
  void: ['#181e2c', '#261a36'],
};

const PERSONA_LABEL: Record<Persona, string> = {
  cinematic: 'Cinematic',
  kinetic: 'Kinetic',
  dreamy: 'Dreamy',
  electric: 'Electric',
  poetic: 'Poetic',
  nocturne: 'Nocturne',
  solar: 'Solar',
  velvet: 'Velvet',
};

const TRANSITIONS: TransitionStyle[] = ['aperture', 'glide-left', 'glide-up', 'zoom-bloom', 'iris-drift', 'dissolve'];

const hashStr = (s: string): number => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
};

function pickPersona(r: Reading, rand: () => number): Persona {
  if (r.world === 'night' || r.world === 'void' || r.world === 'space') return r.energy > 0.56 ? 'electric' : 'nocturne';
  if (r.world === 'club' || r.world === 'battle' || r.world === 'storm') return r.pace > 3.1 || r.energy > 0.6 ? 'electric' : 'kinetic';
  if (r.world === 'sunlit' || r.world === 'gold' || r.world === 'fire') return r.energy > 0.55 ? 'solar' : 'cinematic';
  if (r.world === 'heart' || r.world === 'garden') return r.energy < 0.38 ? 'velvet' : 'poetic';
  if (r.world === 'dream' || r.world === 'winter' || r.world === 'temple') return r.valence > 0.1 ? 'dreamy' : 'poetic';
  if (r.energy > 0.58) return rand() < 0.55 ? 'kinetic' : 'electric';
  if (r.energy < 0.32) return rand() < 0.5 ? 'dreamy' : 'velvet';
  const pool: Persona[] = ['cinematic', 'poetic', 'nocturne', 'velvet'];
  return pool[Math.floor(rand() * pool.length)];
}

const cache = new WeakMap<Song, SongSignature>();

/** Compute a deterministic, bespoke animation DNA signature for a given song. */
export function signatureOf(song: Song | null): SongSignature | undefined {
  if (!song) return undefined;
  const hit = cache.get(song);
  if (hit) return hit;

  const r = read(song);
  const seed = ((r.seed >>> 0) ^ hashStr(`${song.title}|${song.artist}|${song.album}|${song.lines.length}|${Math.round(song.duration)}`)) >>> 0;
  const rand = rng(seed);
  const persona = pickPersona(r, rand);
  const [auraA, auraB] = WORLD_AURA[r.world] ?? WORLD_AURA.night;

  // Choose transition personality based on energy & persona (all GPU transform+opacity only).
  let transition: TransitionStyle;
  let transitionMs: number;
  let easing: string;
  let pulseStyle: PulseStyle;

  if (persona === 'electric' || persona === 'kinetic') {
    transition = rand() < 0.5 ? 'glide-left' : 'zoom-bloom';
    transitionMs = 300 + Math.round(rand() * 70);
    easing = 'cubic-bezier(0.16, 1, 0.3, 1)';
    pulseStyle = r.pace > 3.2 ? 'staccato' : 'snappy';
  } else if (persona === 'dreamy' || persona === 'velvet') {
    transition = rand() < 0.5 ? 'dissolve' : 'iris-drift';
    transitionMs = 420 + Math.round(rand() * 90);
    easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    pulseStyle = 'velvet';
  } else if (persona === 'solar') {
    transition = rand() < 0.55 ? 'aperture' : 'glide-up';
    transitionMs = 340 + Math.round(rand() * 80);
    easing = 'cubic-bezier(0.2, 0.9, 0.25, 1)';
    pulseStyle = 'elastic';
  } else {
    transition = TRANSITIONS[Math.floor(rand() * TRANSITIONS.length)];
    transitionMs = 350 + Math.round(rand() * 80);
    easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    pulseStyle = r.energy > 0.48 ? 'elastic' : 'velvet';
  }

  const paceNorm = clamp((r.pace - 1.2) / 3.8, 0, 1);
  const sig: SongSignature = {
    seed,
    persona,
    label: PERSONA_LABEL[persona],
    hueShift: Math.round((rand() - 0.5) * 28),
    auraA,
    auraB,
    driftAngle: rand() * Math.PI * 2,
    driftSpeed: 0.72 + paceNorm * 0.48 + (rand() - 0.5) * 0.25,
    transition,
    transitionMs,
    easing,
    pulseStyle,
    fxScale: 0.88 + r.energy * 0.2 + (rand() - 0.5) * 0.14,
    fxSpread: 0.86 + paceNorm * 0.24 + (rand() - 0.5) * 0.16,
    fxTilt: (rand() - 0.5) * 0.22,
    fxArcY: (rand() - 0.5) * 22,
    fxDriftX: (rand() - 0.5) * 34,
    fxTempo: 0.88 + paceNorm * 0.26 + (rand() - 0.5) * 0.12,
    fxLaneBias: (rand() - 0.5) * 0.06,
    auraOpacity: 0.16 + r.energy * 0.12 + (rand() - 0.5) * 0.05,
  };

  cache.set(song, sig);
  return sig;
}

/** Dynamic energy multiplier for the active song section (intimate intro/bridge, lifted chorus). */
export function sectionEnergyAt(song: Song | null, t: number): number {
  if (!song || !song.lines.length) return 1;
  const sec = sectionAt(read(song), t);
  if (!sec) return 0.92;
  switch (sec.kind) {
    case 'chorus': return 1.12;
    case 'bridge': return 0.94;
    case 'intro': return 0.86;
    case 'outro': return 0.82;
    default: return 1.0;
  }
}

/** GPU-composited transform keyframes for a theme crossfade matching this song's signature. */
export function transitionKeyframes(sig?: SongSignature): { enter: Keyframe[]; leave: Keyframe[]; ms: number; easing: string } {
  const style = sig?.transition ?? 'aperture';
  const ms = sig?.transitionMs ?? 360;
  const easing = sig?.easing ?? 'cubic-bezier(0.22, 1, 0.36, 1)';
  switch (style) {
    case 'glide-left':
      return {
        enter: [{ opacity: 0, transform: 'translate3d(4%,0,0) scale(0.992)' }, { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
        leave: [{ opacity: 1, transform: 'translate3d(0,0,0)' }, { opacity: 0, transform: 'translate3d(-3%,0,0) scale(0.992)' }],
        ms, easing,
      };
    case 'glide-up':
      return {
        enter: [{ opacity: 0, transform: 'translate3d(0,3.5%,0) scale(0.992)' }, { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
        leave: [{ opacity: 1, transform: 'translate3d(0,0,0)' }, { opacity: 0, transform: 'translate3d(0,-2.8%,0) scale(1.01)' }],
        ms, easing,
      };
    case 'zoom-bloom':
      return {
        enter: [{ opacity: 0, transform: 'translate3d(0,0,0) scale(0.945)' }, { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
        leave: [{ opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }, { opacity: 0, transform: 'translate3d(0,0,0) scale(1.04)' }],
        ms, easing,
      };
    case 'iris-drift':
      return {
        enter: [{ opacity: 0, transform: 'translate3d(-1.5%,1.5%,0) scale(0.975)' }, { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
        leave: [{ opacity: 1, transform: 'translate3d(0,0,0)' }, { opacity: 0, transform: 'translate3d(1.5%,-1.5%,0) scale(1.02)' }],
        ms, easing,
      };
    case 'dissolve':
      return {
        enter: [{ opacity: 0, transform: 'translate3d(0,0,0)' }, { opacity: 1, transform: 'translate3d(0,0,0)' }],
        leave: [{ opacity: 1, transform: 'translate3d(0,0,0)' }, { opacity: 0, transform: 'translate3d(0,0,0)' }],
        ms, easing,
      };
    default: // aperture
      return {
        enter: [{ opacity: 0, transform: 'translate3d(0,0,0) scale(0.975)' }, { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
        leave: [{ opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }, { opacity: 0, transform: 'translate3d(0,0,0) scale(1.02)' }],
        ms, easing,
      };
  }
}

function shiftHex(c: string, deg: number): string {
  if (!deg || !/^#[0-9a-f]{6}$/i.test(c)) return c;
  const [h, s, l] = toHsl(rgb(c));
  if (s < 0.08) return c;
  return hex(fromHsl([h + deg, s, l]));
}

/** Subtle per-song hue harmony shift so all 22 themes inherit each song's unique colour fingerprint. */
export function shiftPalette(c: Colors, deg: number): Colors {
  if (!deg) return c;
  return {
    ...c,
    accent: shiftHex(c.accent, deg),
    rimA: shiftHex(c.rimA, deg * 0.85),
    rimB: shiftHex(c.rimB, -deg * 0.7),
    text: shiftHex(c.text, deg * 0.35),
  };
}
