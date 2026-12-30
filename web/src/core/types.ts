/** Shared contract. Every theme, cover style and the UI talk through these types. Times are SECONDS. */

export type Script =
  | 'latin' | 'cyrillic' | 'greek' | 'arabic' | 'hebrew' | 'devanagari' | 'bengali' | 'gurmukhi'
  | 'gujarati' | 'oriya' | 'tamil' | 'telugu' | 'kannada' | 'malayalam' | 'sinhala' | 'thai' | 'lao'
  | 'khmer' | 'myanmar' | 'ethiopic' | 'armenian' | 'georgian' | 'han' | 'kana' | 'hangul' | 'other';

export interface Word {
  /** Text to draw, trimmed, punctuation kept. */
  text: string;
  start: number;
  end: number;
  /** Index within its line. */
  i: number;
  /** Index within the whole song. */
  gi: number;
  line: number;
  /** Whether a space follows this word in running text (false between CJK/Thai tokens). */
  space: boolean;
  script: Script;
  rtl: boolean;
}

export interface Line {
  i: number;
  text: string;
  start: number;
  end: number;
  words: Word[];
  script: Script;
  rtl: boolean;
  /** What the line means, where the lyrics themselves carry a translation. The last of `trs`, which has everything that
   *  stood at the same time in another script: often the line in Latin letters first, then the translation. */
  tr?: string; trs?: string[];
}

export type SyncKind = 'word' | 'line' | 'none' | 'title';

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  lines: Line[];
  /** Every word of the song in order. */
  words: Word[];
  /** 'word' = real per-word timings, 'line' = words estimated inside real lines, 'none' = estimated from
   *  unsynced text, 'title' = no lyrics, the title/artist stand in for them. */
  sync: SyncKind;
  lang: string;
}

/** Where the singer is. `line`/`word` are the latest that STARTED (they stay set during gaps). */
export interface Cursor {
  /** Index of the latest started line, -1 before the first. */
  line: number;
  /** Index (within the line) of the latest started word, -1 if none. */
  word: number;
  /** Global word index, -1 before the first word. */
  gi: number;
  /** 0..1 progress through the current line / word. */
  lineP: number;
  wordP: number;
  /** True in instrumental gaps: nobody is singing and the next line is more than ~1.2 s away. */
  gap: boolean;
  /** Seconds until the next line starts (Infinity after the last one). */
  untilNext: number;
}

export interface Colors {
  /** Lyric text already sung / normal. */
  text: string;
  /** Highlight: boxes, accents, icons. */
  accent: string;
  /** Emphasis: the word being sung, small secondary text. */
  bright: string;
  /** Dark page tint, near black. */
  bg: string;
  /** Rim light pair, vivid. */
  rimA: string;
  rimB: string;
  /** Up to five cover swatches, most dominant first. */
  swatches: string[];
}

export interface Beat {
  /** Overall loudness 0..1, smoothed. */
  level: number;
  bass: number;
  mid: number;
  high: number;
  /** Jumps to 1 on a beat then decays to 0 over ~350 ms. */
  pulse: number;
  /** True only on the frame a beat lands. */
  onset: boolean;
  /** Count of beats so far; handy for alternating behaviour. */
  count: number;
  /** 32 log-spaced bands 0..1, low to high. */
  bands: Float32Array;
}

/** Finger, mouse, or S Pen (the pen counts while merely hovering above the glass). */
export interface Pointer { x: number; y: number; down: boolean; /** 0..1, eases in/out with presence */ power: number }

export interface Frame {
  /** Song position in seconds, lyric offset already applied. */
  t: number;
  /** Real seconds since last frame, clamped to 0..0.1. */
  dt: number;
  /** Monotonic seconds since the stage started; use for idle motion. */
  now: number;
  playing: boolean;
  /** True on the first frame and whenever t jumped: drop springs/particles straight to where they belong. */
  seeked: boolean;
  cur: Cursor;
  beat: Beat;
  pointer: Pointer;
}

export interface FontChoice {
  id: string;
  label: string;
  /** Complete CSS font-family list, including fallbacks for every script. */
  family: string;
  /** Default display weight. */
  weight: number;
  /** Lightest / heaviest weights the face really has. */
  min: number;
  max: number;
}

export interface Env {
  /** Stage size in CSS px. Landscape tablet is about 1480x924, but portrait and 320x200 previews also occur. */
  w: number;
  h: number;
  /** Backing-store ratio to use for canvases (already capped for performance). */
  dpr: number;
  colors: Colors;
  font: FontChoice;
  /** User size slider, 0.6..1.6, 1 = as designed. */
  scale: number;
  reduceMotion: boolean;
  /** True inside small gallery tiles: skip expensive extras. */
  preview: boolean;
  /** Per-style options, keyed by style id, e.g. opts.microdots = 'bloom'. */
  opts: Record<string, string>;
  rim: RimOptions;
  /** Camera notch in CSS px, relative to the stage, or null. On the Tab S9 Ultra it sits at the middle of one long edge
   *  (top in landscape, a side in portrait). Keep text out of it; the rim light flows around it. */
  notch: { x: number; y: number; w: number; h: number } | null;
  /** How the tablet is being tilted, each -1..1, smoothed, 0 at rest (it re-centres by itself). x > 0: right edge away from the viewer.
   *  The stage already shifts whole layers with it; read it for real parallax or moving light inside a layer. */
  tilt: { x: number; y: number };
  /** Deterministic per-song animation DNA (set automatically by Stage when a song loads). */
  sig?: import('./signature').SongSignature;
}

export interface RimOptions {
  on: boolean;
  /** 0..1 */
  thickness: number;
  glow: number;
  /** One colour or a two-colour gradient. */
  gradient: 1 | 2;
  /** sync = dances to the beat, idle = slow drift regardless of music, still = no movement, default = gentle mix */
  mode: 'default' | 'sync' | 'idle' | 'still';
}
export interface RimInstance { restyle(): void; frame(f: Frame): void; destroy(): void }

export interface ThemeInstance {
  /** New song (or null when nothing plays). Fonts for its text are already loaded. */
  setSong(song: Song | null): void;
  /** Size, colours, font, scale or dpr changed; read them from env again. */
  restyle(): void;
  frame(f: Frame): void;
  destroy(): void;
}

export interface ThemeModule {
  create(host: HTMLElement, env: Env): ThemeInstance;
}

/** Full-screen artwork treatments that sit behind the lyrics. */
export interface CoverInstance {
  /** Same-origin image, safe to read pixels from. null clears it. */
  setCover(img: ImageBitmap | null): void;
  restyle(): void;
  /** `dim` 0..1: how much to darken for lyrics on top. */
  frame(f: Frame, dim: number): void;
  destroy(): void;
}
export interface CoverModule { create(host: HTMLElement, env: Env): CoverInstance }
