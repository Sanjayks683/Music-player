import '@fontsource-variable/inter'; import '@fontsource-variable/nunito'; import '@fontsource-variable/source-serif-4'; import '@fontsource-variable/arimo';
import '@fontsource-variable/figtree'; import '@fontsource-variable/jost'; import '@fontsource-variable/bodoni-moda'; import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/noto-sans-tamil'; import '@fontsource-variable/noto-sans-devanagari'; import '@fontsource-variable/noto-sans-telugu';
import '@fontsource-variable/noto-sans-malayalam'; import '@fontsource-variable/noto-sans-kannada'; import '@fontsource-variable/noto-sans-bengali';
import '@fontsource-variable/noto-sans-gujarati'; import '@fontsource-variable/noto-sans-gurmukhi'; import '@fontsource-variable/noto-sans-oriya';
import '@fontsource-variable/noto-sans-arabic'; import '@fontsource-variable/noto-sans-hebrew'; import '@fontsource-variable/noto-sans-thai';
import '@fontsource-variable/noto-sans-sinhala'; import '@fontsource-variable/noto-sans-khmer'; import '@fontsource-variable/noto-sans-lao';
import '@fontsource-variable/noto-sans-myanmar'; import '@fontsource-variable/noto-sans-armenian'; import '@fontsource-variable/noto-sans-georgian'; import '@fontsource-variable/noto-sans-ethiopic';
import type { Env, FontChoice, Song } from './types';

const SCRIPTS = ['Tamil', 'Devanagari', 'Telugu', 'Malayalam', 'Kannada', 'Bengali', 'Gujarati', 'Gurmukhi', 'Oriya', 'Arabic', 'Hebrew', 'Thai', 'Sinhala', 'Khmer', 'Lao', 'Myanmar', 'Armenian', 'Georgian', 'Ethiopic'].map(s => `"Noto Sans ${s} Variable"`).join(', ');
const TAIL = `${SCRIPTS}, "Noto Sans CJK JP", "Noto Sans CJK KR", "Noto Sans CJK SC", sans-serif`;
const f = (id: string, label: string, face: string, weight: number, min: number, max: number): FontChoice => ({ id, label, family: `"${face}", ${TAIL}`, weight, min, max });
export const FONTS: FontChoice[] = [
  f('pro', 'Pro', 'Inter Variable', 700, 100, 900), f('rounded', 'Rounded', 'Nunito Variable', 800, 200, 1000),
  f('york', 'Serif', 'Source Serif 4 Variable', 700, 200, 900), f('neue', 'Neue', 'Arimo Variable', 700, 400, 700),
  f('next', 'Next', 'Figtree Variable', 700, 300, 900), f('geo', 'Geometric', 'Jost Variable', 700, 100, 900), f('didot', 'Didone', 'Bodoni Moda Variable', 700, 400, 900),
];
export const MONO = `"JetBrains Mono Variable", ${TAIL}`;
export const fontById = (id: string) => FONTS.find(x => x.id === id) ?? FONTS[0];
/** Canvas/CSS font shorthand for the chosen face. Weight is clamped to what the face has. */
export const fontCss = (env: Env, size: number, weight = env.font.weight) => `${Math.min(env.font.max, Math.max(env.font.min, weight))} ${size.toFixed(2)}px ${env.font.family}`;

/** Canvas text silently uses fallbacks until a face is loaded, so load everything the song needs first. */
export async function loadFontsFor(song: Song | null, font: FontChoice) {
  const text = [...new Set((song ? song.title + song.artist + song.lines.map(l => l.text).join('') : '') + 'AaBbÀ0123456789:.,!?')].join('');
  await Promise.race([Promise.allSettled([font.family, MONO].flatMap(fam => [300, 700].map(w => document.fonts.load(`${w} 40px ${fam}`, text + text.toUpperCase())))), new Promise(r => setTimeout(r, 4000))]);
}
