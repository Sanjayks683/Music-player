/** What each act brings on screen. Channels are sustained (rain falls while its line is sung), events happen once. */
import type { Act, World } from '../core/meaning';

/** Every sustained ingredient. The order is the row order of the track texture. */
export const CHANNELS = [
  // particles
  'rain', 'snow', 'dust', 'ember', 'petal', 'leaf', 'paper', 'confetti', 'star', 'bubble', 'fizz', 'gold', 'glint', 'tear', 'butterfly', 'fly', 'bokeh', 'ash', 'motes', 'lift', 'sink', 'rush', 'back', 'swirl', 'warp', 'draw', 'frost', 'city', 'home', 'lane', 'ticks', 'moon', 'boat',
  // light and air
  'heat', 'beam', 'dawn', 'fog', 'smoke', 'aurora', 'wash', 'pulse', 'red', 'spot', 'gate', 'shaft', 'arc', 'pane', 'sheen', 'dark', 'lids',
  // the ground
  'sea', 'ridge', 'drown',
  // how time and air move
  'hush', 'gust',
] as const;
export type Ch = (typeof CHANNELS)[number];
export type Ev = 'flash' | 'blast' | 'shock' | 'ripple' | 'call' | 'pool' | 'shoot' | 'plane' | 'shard' | 'crack' | 'burst' | 'ignite' | 'pop' | 'flock' | 'car' | 'train' | 'slash' | 'gleam';
/** [event, seconds after the word, strength] */
export type Shot = [Ev, number, number];
export interface Recipe { on: Partial<Record<Ch, number>>; /** seconds to arrive */ a: number; /** seconds to let go */ r: number; ev: Shot[]; /** what this act drives out of the air */ mute: Ch[] }

const R = (on: Recipe['on'], a = 0.35, r = 2.6, ev: Shot[] = [], mute: Ch[] = []): Recipe => ({ on, a, r, ev, mute });
const DARKS: Ch[] = ['beam', 'dawn', 'arc'], WETS: Ch[] = ['rain', 'sheen', 'snow', 'fog', 'dark'], HOT: Ch[] = ['ember', 'heat', 'beam'], COLD: Ch[] = ['snow', 'frost', 'rain', 'sheen', 'pulse'];

export const RECIPES: Record<Act, Recipe> = {
  // motion: air that moves the way the word does
  fall: R({ sink: 0.9 }, 0.12, 1.8), rise: R({ lift: 0.9, dawn: 0.2 }, 0.15), jump: R({ lift: 0.5 }, 0.12, 1.2), run: R({ rush: 0.9 }, 0.15, 1.6), walk: R({ rush: 0.3, lane: 0.3 }, 0.5), fly: R({ lift: 0.55 }, 0.2, 2.6, [['flock', 0, 0.8]]), float: R({ motes: 0.7, bokeh: 0.5 }, 0.5, 3.2),
  sink: R({ sink: 0.6, bubble: 0.35, dark: 0.3 }, 0.3), spin: R({ swirl: 1 }, 0.15, 1.8), turn: R({ swirl: 0.7 }, 0.2, 1.8), swing: R({ dust: 0.3, petal: 0.12 }, 0.4), shake: R({ dust: 0.45 }, 0.08, 1.4), dance: R({ spot: 0.8, bokeh: 0.45, confetti: 0.14 }, 0.25), hit: R({ dust: 0.25 }, 0.06, 1.4, [['shock', 0, 0.8]]),
  push: R({ warp: 0.6 }, 0.12, 1.4), pull: R({ draw: 0.6 }, 0.12, 1.4), break: R({ glint: 0.3 }, 0.05, 2, [['crack', 0, 0.8], ['shard', 0.03, 0.8]]), melt: R({ tear: 0.55, heat: 0.45 }, 0.6), bend: R({ swirl: 0.3 }, 0.3), climb: R({ lift: 0.45, ridge: 0.7 }, 0.4), slide: R({ rush: 0.45 }, 0.2, 1.6), chase: R({ rush: 0.95 }, 0.12, 1.5, [['car', 0.1, 0.5]]), crawl: R({ fog: 0.4 }, 0.6),
  // change
  grow: R({ warp: 0.45, lift: 0.3 }, 0.35), shrink: R({ draw: 0.5 }, 0.3), appear: R({ glint: 0.7, bokeh: 0.35 }, 0.15), fade: R({ hush: 0.3, dark: 0.45, ash: 0.2 }, 0.8), open: R({ gate: 1, motes: 0.3 }, 0.45), close: R({ lids: 0.8, dark: 0.4 }, 0.3), stop: R({ hush: 1, ticks: 0.45 }, 0.12, 1.6), wait: R({ hush: 0.55, ticks: 0.9 }, 0.3), hold: R({ pulse: 0.45, hush: 0.2 }, 0.4), leave: R({ draw: 0.5, dust: 0.35 }, 0.4), return: R({ warp: 0.4, dawn: 0.35 }, 0.4),
  burn: R({ ember: 1, heat: 1, smoke: 0.3 }, 0.18, 3, [['ignite', 0, 1]], COLD), freeze: R({ frost: 1, hush: 0.8, snow: 0.12 }, 0.3, 3, [], HOT), wake: R({ dawn: 0.95, beam: 0.35 }, 0.7, 3.2, [], ['dark', 'star', 'moon']), sleep: R({ dark: 0.65, star: 0.35, hush: 0.4, fog: 0.25 }, 1, 3, [], DARKS), hide: R({ dark: 0.65, fog: 0.5 }, 0.5), explode: R({ ember: 0.55, heat: 0.4, smoke: 0.6 }, 0.05, 3, [['blast', 0, 1], ['shock', 0, 1], ['burst', 0, 1]]), drown: R({ drown: 1, bubble: 1, dark: 0.35, hush: 0.2 }, 0.5, 3, [], ['ember', 'heat', 'star']), bleed: R({ red: 1 }, 0.4, 3),
  // nature and light
  fire: R({ ember: 1, heat: 1, smoke: 0.25 }, 0.18, 3, [['ignite', 0, 1]], COLD), water: R({ sea: 0.55, tear: 0.2 }, 0.3, 3, [['pool', 0, 1], ['pool', 0.35, 0.7]]), sea: R({ sea: 1, fog: 0.15 }, 0.45, 3.4, [], ['ember', 'heat']), rain: R({ rain: 1, sheen: 1, fog: 0.25 }, 0.12, 2.8, [], ['beam', 'dawn', 'ember', 'heat', 'petal']), snow: R({ snow: 1, fog: 0.25 }, 0.4, 3.4, [], HOT), ice: R({ frost: 1, glint: 0.35 }, 0.3, 3, [], HOT), wind: R({ dust: 1, gust: 1, leaf: 0.12 }, 0.15, 2.4),
  storm: R({ rain: 0.95, sheen: 0.9, gust: 1, fog: 0.6, dark: 0.35 }, 0.15, 3, [['flash', 0.18, 1]], ['beam', 'dawn', 'petal']), lightning: R({ dark: 0.3, fog: 0.35 }, 0.05, 2.4, [['flash', 0, 1]], ['beam', 'dawn']), sun: R({ beam: 1, motes: 0.4 }, 0.4, 3.4, [], [...WETS, 'star', 'moon']), moon: R({ moon: 1, star: 0.35 }, 0.35, 4, [], DARKS), star: R({ star: 1 }, 0.2, 3.6, [['shoot', 0.05, 1]], DARKS), sky: R({ fog: 0.5, beam: 0.35 }, 0.5, 3.2, [['flock', 0.2, 0.5]]), cloud: R({ fog: 1 }, 0.5, 3.4),
  flower: R({ petal: 1 }, 0.25, 3.2, [], ['rain', 'ember']), tree: R({ leaf: 1 }, 0.25, 3.2), mountain: R({ ridge: 1, fog: 0.35 }, 0.5, 3.6), earth: R({ ridge: 0.55, dust: 0.4 }, 0.4), rainbow: R({ arc: 1, rain: 0.08, beam: 0.2 }, 0.9, 3.6, [], ['dark']), smoke: R({ smoke: 1 }, 0.4, 3.4), light: R({ beam: 0.65, glint: 0.45 }, 0.2, 3, [], ['dark', 'fog']), dark: R({ dark: 1 }, 0.5, 3, [], [...DARKS, 'motes', 'bokeh']), night: R({ star: 0.85, moon: 0.45, dark: 0.45 }, 0.5, 3.8, [], DARKS), morning: R({ dawn: 1, beam: 0.3, motes: 0.3 }, 1.3, 4, [], ['dark', 'star', 'moon', 'rain', 'sheen']), shadow: R({ dark: 0.85, fog: 0.3 }, 0.4, 3, [], DARKS),
  // feeling
  love: R({ pulse: 1, bokeh: 0.4 }, 0.2, 3.2, [], ['dark']), kiss: R({ pulse: 0.85, petal: 0.22, glint: 0.3 }, 0.2, 3), heartbreak: R({ dark: 0.3, tear: 0.2, glint: 0.2 }, 0.1, 2.8, [['crack', 0, 1], ['shard', 0.03, 1]]), cry: R({ tear: 1, dark: 0.2, sheen: 0.35 }, 0.2, 3.4), laugh: R({ beam: 0.4, bokeh: 0.4, confetti: 0.2 }, 0.2), smile: R({ beam: 0.45, bokeh: 0.5 }, 0.3, 3), anger: R({ red: 1, heat: 0.45, ember: 0.2 }, 0.12, 2.4), fear: R({ dark: 1, fog: 0.45 }, 0.25, 2.8), lonely: R({ dark: 0.8, fly: 0.03, fog: 0.2 }, 0.8, 3.4), pain: R({ red: 0.75 }, 0.08, 2.4, [['shock', 0, 0.35]]), peace: R({ dawn: 0.5, sea: 0.4, motes: 0.35 }, 0.9, 4),
  dream: R({ aurora: 1, bokeh: 0.35, hush: 0.3 }, 0.5, 4), crazy: R({ swirl: 0.8, spot: 0.45 }, 0.15, 2), drunk: R({ bokeh: 1, fizz: 0.35, hush: 0.3 }, 0.4, 3), pray: R({ shaft: 0.75, motes: 0.7 }, 0.6, 3.6), hope: R({ dawn: 0.85, motes: 0.75 }, 0.6, 3.6, [], ['dark', 'rain']), death: R({ dark: 0.85, ash: 1, hush: 0.25 }, 0.5, 3.6, [], [...DARKS, 'petal', 'confetti']), life: R({ petal: 0.35, motes: 0.6, beam: 0.45 }, 0.4, 3.2, [], ['dark', 'ash']), soul: R({ aurora: 0.7, motes: 0.7 }, 0.5, 3.6), beauty: R({ petal: 0.5, glint: 0.55, bokeh: 0.3 }, 0.35, 3.2),
  // sound
  loud: R({ warp: 0.5 }, 0.06, 1.4, [['shock', 0, 1], ['shock', 0.22, 0.6]]), whisper: R({ hush: 0.45, dark: 0.35, fly: 0.3 }, 0.4, 2.4), sing: R({ bokeh: 0.2, glint: 0.15 }, 0.25, 2.4, [['ripple', 0, 0.8], ['ripple', 0.4, 0.6], ['ripple', 0.8, 0.45]]), silence: R({ hush: 1, dark: 0.45 }, 0.2, 2), echo: R({}, 0.2, 2, [['ripple', 0, 0.9], ['ripple', 0.45, 0.55], ['ripple', 0.9, 0.32], ['ripple', 1.35, 0.18]]), call: R({}, 0.2, 2, [['call', 0, 1], ['call', 0.3, 0.8], ['call', 0.6, 0.6], ['call', 1.5, 0.9], ['call', 1.8, 0.7], ['call', 2.1, 0.5]]), beat: R({ pulse: 0.9 }, 0.12, 2.4, [['ripple', 0, 0.6]]), bell: R({ glint: 0.3 }, 0.15, 2.6, [['ripple', 0, 1], ['ripple', 0.28, 0.6], ['ripple', 0.9, 0.7], ['ripple', 1.18, 0.4]]),
  // things and places
  time: R({ ticks: 1 }, 0.25, 2.6), clock: R({ ticks: 1 }, 0.25, 2.6), money: R({ gold: 0.8, glint: 0.4 }, 0.15), gold: R({ gold: 1, glint: 0.2, shaft: 0.22, bokeh: 0.2 }, 0.15, 3.2), gem: R({ glint: 1 }, 0.1, 2.8, [['gleam', 0, 0.8]]), crown: R({ gold: 0.6, shaft: 0.5 }, 0.3, 3), road: R({ lane: 1 }, 0.25, 3, [['car', 0.1, 0.8]]), car: R({ lane: 0.75, rush: 0.25 }, 0.2, 2.6, [['car', 0, 1]]), train: R({ rush: 0.25, smoke: 0.2 }, 0.2, 2.4, [['train', 0, 1]]), plane: R({ fog: 0.35, star: 0.2 }, 0.3, 3, [['plane', 0, 1]]), boat: R({ sea: 0.85, boat: 1 }, 0.4, 3.6), home: R({ home: 1 }, 0.3, 3.8), city: R({ city: 1, bokeh: 0.2 }, 0.3, 3.8),
  door: R({ gate: 1 }, 0.4, 2.8), key: R({ glint: 0.5, gate: 0.3 }, 0.2, 2.4, [['gleam', 0, 0.5]]), window: R({ pane: 1 }, 0.4, 3.4), eyes: R({ lids: 0.75, glint: 0.3 }, 0.25, 2.2), hand: R({ pulse: 0.3 }, 0.4), bird: R({ fog: 0.2 }, 0.3, 2.6, [['flock', 0, 1]]), butterfly: R({ butterfly: 1, petal: 0.12 }, 0.3, 3.4), gun: R({ smoke: 0.4, dark: 0.2 }, 0.05, 2.6, [['blast', 0, 0.55], ['shock', 0, 0.6]]), knife: R({ dark: 0.2 }, 0.05, 1.8, [['slash', 0, 1]]), phone: R({}, 0.2, 2, [['call', 0, 1], ['call', 0.28, 0.8], ['call', 1.4, 0.9], ['call', 1.68, 0.7]]), letter: R({ paper: 1 }, 0.25, 3),
  party: R({ confetti: 1, spot: 0.6 }, 0.12, 2.8, [['pop', 0, 1]], ['dark']), drink: R({ fizz: 1, bokeh: 0.5, shaft: 0.12 }, 0.2, 2.8), game: R({ glint: 0.4, spot: 0.35 }, 0.2), war: R({ smoke: 0.8, ember: 0.55, heat: 0.45, red: 0.3 }, 0.2, 3, [['blast', 0.05, 0.5], ['shock', 0.05, 0.4]]), ghost: R({ fog: 0.55, smoke: 0.8, dark: 0.55 }, 0.5, 3.4), god: R({ shaft: 1, motes: 0.8 }, 0.45, 3.8, [], ['dark']), mirror: R({ glint: 0.35 }, 0.1, 2.2, [['gleam', 0, 1]]),
  // size, number, direction, speed, temperature, colour
  big: R({ warp: 0.45 }, 0.15, 1.6), small: R({ draw: 0.4 }, 0.25, 1.8), long: R({ rush: 0.3 }, 0.3), high: R({ lift: 0.6 }, 0.2), low: R({ sink: 0.45 }, 0.25), deep: R({ dark: 0.5, sink: 0.35, bubble: 0.2 }, 0.4, 3), many: R({ fly: 0.9, star: 0.3 }, 0.3, 3), one: R({ star: 0.03, dark: 0.3 }, 0.5), zero: R({ hush: 0.5, dark: 0.45 }, 0.3), half: R({ lids: 0.4 }, 0.4), double: R({}, 0.2, 2, [['ripple', 0, 0.7], ['ripple', 0.3, 0.7]]), forever: R({ star: 0.7, aurora: 0.35 }, 0.6, 4.4), up: R({ lift: 0.65 }, 0.12, 2), down: R({ sink: 0.65 }, 0.12, 2), left: R({ back: 0.55 }, 0.15, 1.6), right: R({ rush: 0.55 }, 0.15, 1.6), away: R({ draw: 0.6 }, 0.3, 2.4), near: R({ warp: 0.5 }, 0.25, 2), around: R({ swirl: 0.8 }, 0.2, 2.2), back: R({ back: 0.45 }, 0.2, 1.8), fast: R({ rush: 1 }, 0.1, 1.5), slow: R({ hush: 0.5, fog: 0.2 }, 0.4, 2.4), hot: R({ heat: 0.85, ember: 0.15 }, 0.3, 3, [], COLD), cold: R({ frost: 0.75, snow: 0.18, fog: 0.25 }, 0.4, 3, [], HOT), heavy: R({ sink: 0.6, dark: 0.25 }, 0.2), sharp: R({ glint: 0.3 }, 0.05, 1.6, [['slash', 0, 0.8]]), colour: R({ wash: 1 }, 0.4, 3.4),
};
/** Acts that weigh on a line. Taking them away ("no rain", "don't cry") lets some light back in. */
export const GLOOM = new Set<Act>(['fall', 'sink', 'break', 'leave', 'drown', 'bleed', 'rain', 'storm', 'lightning', 'dark', 'night', 'shadow', 'heartbreak', 'cry', 'anger', 'fear', 'lonely', 'pain', 'death', 'war', 'gun', 'knife', 'cold', 'freeze', 'cloud', 'smoke', 'ghost', 'hide', 'down', 'heavy', 'silence', 'zero']);
/** Taking these away dims the picture instead. */
export const GLOW = new Set<Act>(['sun', 'light', 'morning', 'love', 'hope', 'life', 'smile', 'laugh', 'star', 'moon', 'peace', 'home', 'god', 'beauty', 'gold', 'party']);

/** The air of a whole song: what is always there, and a pool from which each song picks its own second voice. */
export const WORLDS: Record<World, { main: [Ch, number][]; pool: [Ch, number][]; now?: [Ev, number, number][] }> = {
  night: { main: [['star', 0.6]], pool: [['moon', 0.36], ['moon', 0.3], ['fly', 0.3], ['fog', 0.35], ['bokeh', 0.22], ['motes', 0.2]], now: [['shoot', 34, 0.5]] },
  rain: { main: [['rain', 0.27], ['sheen', 0.5]], pool: [['fog', 0.4], ['bokeh', 0.3], ['city', 0.22]] },
  sea: { main: [['sea', 0.62]], pool: [['star', 0.25], ['fog', 0.3], ['moon', 0.3], ['fly', 0.14]] },
  fire: { main: [['ember', 0.24], ['heat', 0.36]], pool: [['smoke', 0.3], ['ash', 0.16], ['motes', 0.16]] },
  garden: { main: [['petal', 0.32], ['fly', 0.5]], pool: [['beam', 0.24], ['butterfly', 0.4], ['leaf', 0.12], ['bokeh', 0.2]] },
  road: { main: [['lane', 0.42], ['dust', 0.09]], pool: [['star', 0.25], ['fog', 0.25], ['dawn', 0.25], ['rush', 0.08]], now: [['car', 21, 0.5]] },
  city: { main: [['city', 0.66]], pool: [['bokeh', 0.3], ['rain', 0.07], ['fog', 0.25], ['star', 0.12]], now: [['car', 27, 0.35]] },
  winter: { main: [['snow', 0.36]], pool: [['fog', 0.4], ['frost', 0.3], ['star', 0.2], ['moon', 0.3]] },
  sunlit: { main: [['beam', 0.46], ['motes', 0.3]], pool: [['petal', 0.1], ['bokeh', 0.25], ['fly', 0.15], ['gold', 0.1]] },
  storm: { main: [['rain', 0.32], ['fog', 0.45], ['sheen', 0.4], ['gust', 0.35]], pool: [['dark', 0.2], ['dust', 0.12], ['smoke', 0.22]], now: [['flash', 19, 0.26]] },
  space: { main: [['star', 1]], pool: [['aurora', 0.42], ['warp', 0.07], ['bokeh', 0.16]], now: [['shoot', 17, 0.8]] },
  club: { main: [['spot', 0.5], ['bokeh', 0.45]], pool: [['smoke', 0.3], ['confetti', 0.05], ['fizz', 0.12]] },
  gold: { main: [['gold', 0.55]], pool: [['bokeh', 0.3], ['shaft', 0.24], ['glint', 0.12]] },
  heart: { main: [['pulse', 0.5], ['bokeh', 0.42]], pool: [['petal', 0.1], ['motes', 0.25], ['fly', 0.16]] },
  dream: { main: [['aurora', 0.62]], pool: [['bokeh', 0.3], ['star', 0.3], ['motes', 0.3], ['fog', 0.25]] },
  battle: { main: [['smoke', 0.55], ['ember', 0.18]], pool: [['heat', 0.25], ['ash', 0.2], ['red', 0.18]], now: [['blast', 26, 0.2]] },
  temple: { main: [['shaft', 0.46], ['fly', 0.45]], pool: [['smoke', 0.24], ['motes', 0.3], ['gold', 0.1], ['petal', 0.06]] },
  void: { main: [['ash', 0.3]], pool: [['fog', 0.3], ['star', 0.14], ['motes', 0.1], ['dark', 0.2]] },
};
