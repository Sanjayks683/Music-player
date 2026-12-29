/** Sets every line like a title card: who leads, how big, where each word stands, and when it all leaves again. */
import type { Env, Line, Song, Word } from '../../core/types';
import { clamp, lerp, rng } from '../../core/anim';
import type { Act, Cue, Reading, Section, World } from '../../core/meaning';
import { bare, clusters, isCased, lineBoost, syllables, upper } from '../../core/text';
import { OPTICAL, type Face, type Type } from './type';

export type Enter = 'rise' | 'focus' | 'drop' | 'gather' | 'drift' | 'swing' | 'type' | 'near' | 'wash';
export type Exit = 'depth' | 'past' | 'glide' | 'sink' | 'lift' | 'dust' | 'wash' | 'fold' | 'cut' | 'melt' | 'blow';
export type Fam = 'stack' | 'left' | 'right' | 'tuck' | 'poster' | 'side' | 'wide' | 'climb' | 'descend' | 'arc' | 'lonely' | 'drift';
/** How this song speaks: fixed for the song, bent a little by each section. */
export interface Voice { id: string; lead: number; sub: number; capsLead: boolean; capsSub: boolean; track: number; subTrack: number; ratio: number; fams: Fam[]; enter: Enter[]; exit: Exit[]; lean: number }

/** Words that act together: one word, or a phrase such as "fall in love". */
export interface Group { act: Act | null; cue: Cue | null; q: number; neg: boolean; lead: boolean; /** px box around its resting place, relative to the stage centre */ x0: number; x1: number; y0: number; y1: number; cx: number; cy: number; t0: number; t1: number; casts: Cast[]; /** the word that carries the phrase */ key: Cast | null; /** all of it stands on one row */ row: boolean }
export interface Cast { w: Word; face: Face; em: number; /** left end of the baseline, px from the middle of the stage */ x: number; y: number; /** where it settles once the whole line is there */ hx: number; hy: number; rot: number; z: number; /** bend of the baseline, 1/px, + = arch */ curve: number; g: Group; /** place in the group */ gi: number; big: number; quiet: boolean; until: number; tint: string | null; seed: number }
export interface Scene { li: number; line: Line; casts: Cast[]; groups: Group[]; fam: Fam; start: number; leave: number; gone: number; enter: Enter; exit: Exit; sec: Section | null; /** 0 verse … 1 chorus, higher when it returns */ lift: number; energy: number; side: number; seed: number; x0: number; x1: number; y0: number; y1: number; pace: number; /** middle of the words heard so far, after each word */ mx: number[]; my: number[] }

interface Hint { size?: number; fams?: Fam[]; ax?: number; ay?: number }
/** Acts that reach out sideways past their word. */
const WIDE = new Set<Act>(['window', 'stop', 'hold', 'eyes', 'close', 'letter', 'call', 'phone', 'gun', 'open', 'door', 'bell', 'wake', 'pray', 'one', 'zero']);
/** Clear air an act needs above and below its word, em: flames, falling drops, reflections. */
const AIR: Partial<Record<Act, [number, number]>> = { rise: [0.2, 0], bend: [0.62, 0.2], fly: [0.36, 0.1], up: [0.1, 0], float: [0.16, 0.12], climb: [0.34, 0.3], jump: [0.62, 0], party: [0.72, 0], dance: [0.24, 0.06], swing: [0.1, 0.16], bell: [0.3, 0.12], beat: [0.32, 0.05], sink: [0.35, 0.45], melt: [0, 0.8], bleed: [0, 0.75], burn: [0.1, 0], fire: [0.52, 0], hot: [0.3, 0.05], war: [0.3, 0.05], cry: [0, 0.4], rain: [0.16, 0.3], sea: [0.1, 0.62], water: [0.06, 0.45], boat: [0.1, 0.5], slide: [0, 0.22], peace: [0, 0.5], mirror: [0.14, 1.05], drown: [0.34, 0.2], ice: [0, 0.2], tree: [0.1, 0.12], mountain: [0.62, 0.16], city: [0.4, 0.4], flower: [0.26, 0.24], crown: [0.5, 0], home: [0.98, 0.08], window: [0.66, 0.6], letter: [0.42, 0.42], smile: [0.55, 0.3], earth: [0.34, 0.7], rainbow: [0.62, 0], soul: [0.7, 0], ghost: [0.1, 0.45], smoke: [0.75, 0], bird: [0.2, 0.05], butterfly: [0.25, 0.05], double: [0.62, 0.3], echo: [0.62, 0], knife: [0.12, 0.12], break: [0.18, 0.18], heartbreak: [0.12, 0.2], explode: [0.4, 0.4], hit: [0.1, 0.1], shake: [0.08, 0.08], crazy: [0.26, 0.24], drunk: [0.16, 0.16], sing: [0.34, 0.34], wind: [0.2, 0.2], storm: [0.18, 0.18], high: [0.62, 0.34], road: [0.1, 0.9], car: [0.05, 0.22], train: [0.12, 0.3], plane: [0.4, 0.3], wait: [0, 0.42], stop: [0.46, 0.46], half: [0.06, 0.06], sun: [0.14, 0], morning: [0.1, 0.26], dream: [0.2, 0.16], fear: [0.2, 0.2], clock: [0.55, 0.55], time: [0.3, 0.3], one: [0.3, 0.3], zero: [0.3, 0.3], hold: [0.14, 0.14], hand: [0.4, 0.05], pray: [0.12, 0], many: [1.1, 1.1], anger: [0.1, 0.1], loud: [0.12, 0.12], laugh: [0.5, 0.1], heavy: [0, 0.2], death: [0, 0.12], life: [0.12, 0.05], eyes: [0.55, 0.45], close: [0.55, 0.45], sleep: [0.3, 0.4], wake: [0.5, 0.45], star: [0.12, 0], fall: [0.06, 0] };
const S = (size?: number, fams?: Fam[], ax?: number, ay?: number): Hint => ({ size, fams, ax, ay });
/** What an act asks of the page: size of its word, layouts that suit it, and where it belongs on screen. */
export const HINT: Partial<Record<Act, Hint>> = {
  fall: S(1.05, ['descend', 'tuck']), rise: S(1, ['climb', 'left'], 0, -0.03), jump: S(1), run: S(1, ['left', 'wide']), walk: S(0.9, ['wide', 'left']), fly: S(1, ['climb', 'drift'], 0, -0.06), float: S(0.95, ['drift']), sink: S(1, ['descend', 'stack'], 0, 0.06), spin: S(1.05, ['arc', 'stack']), turn: S(1, ['stack']), swing: S(0.95, ['stack']), shake: S(1.05), dance: S(1.05, ['wide', 'tuck']), hit: S(1.2, ['stack', 'poster']), push: S(1, ['left']), pull: S(1, ['right']), break: S(1.15, ['stack', 'tuck']), melt: S(1.05, ['stack'], 0, -0.05), bend: S(1), climb: S(0.95, ['climb']), slide: S(1, ['left']), chase: S(0.95, ['wide', 'left']), crawl: S(0.85, ['left'], 0, 0.1),
  grow: S(1.3, ['stack']), shrink: S(0.9, ['stack']), appear: S(1), fade: S(1, ['drift', 'stack']), open: S(1.1, ['side', 'stack']), close: S(1.05, ['side', 'stack']), stop: S(1.15, ['stack', 'tuck']), wait: S(0.95, ['wide', 'stack']), hold: S(1, ['side', 'stack']), leave: S(1, ['drift', 'right']), return: S(1.05, ['stack']), burn: S(1.15, ['stack', 'tuck'], 0, 0.04), freeze: S(1.1, ['stack', 'tuck']), wake: S(1.05, ['stack']), sleep: S(0.95, ['stack', 'drift'], 0, 0.06), hide: S(0.95, ['left']), explode: S(1.2, ['stack']), drown: S(1.05, ['stack'], 0, 0.04), bleed: S(1.05, ['stack'], 0, -0.05),
  fire: S(1.15, ['stack', 'tuck'], 0, 0.05), water: S(1.05, ['stack', 'drift']), sea: S(1.15, ['stack'], 0, -0.02), rain: S(1.1, ['stack', 'tuck', 'descend']), snow: S(1.05, ['stack', 'drift']), ice: S(1.1, ['stack']), wind: S(1.05, ['left', 'drift']), storm: S(1.15, ['stack', 'poster']), lightning: S(1.15, ['stack']), sun: S(1.1, ['stack', 'arc'], 0, -0.02), moon: S(1.05, ['stack', 'arc']), star: S(1, ['climb', 'stack', 'drift'], 0, -0.05), sky: S(1.15, ['wide', 'drift'], 0, -0.07), cloud: S(1.05, ['drift', 'stack'], 0, -0.05), flower: S(1.05, ['stack', 'arc']), tree: S(1.05, ['stack']), mountain: S(1.15, ['stack', 'climb'], 0, 0.03), earth: S(1.05, ['stack'], 0, -0.06), rainbow: S(1, ['arc', 'stack'], 0, 0.08), smoke: S(1, ['drift', 'stack']), light: S(1.05, ['stack']), dark: S(1.05, ['stack']), night: S(1.1, ['stack', 'wide']), morning: S(1.05, ['stack'], 0, 0.02), shadow: S(1.05, ['stack'], 0, -0.06),
  love: S(1.1, ['stack', 'arc']), kiss: S(1, ['side', 'stack']), heartbreak: S(1.1, ['stack', 'tuck']), cry: S(1, ['stack', 'drift'], 0, -0.03), laugh: S(1), smile: S(1, ['stack']), anger: S(1.2, ['poster', 'stack']), fear: S(0.85, ['lonely', 'stack']), lonely: S(0.8, ['lonely']), pain: S(1.05, ['stack']), peace: S(0.95, ['wide', 'stack']), dream: S(1.05, ['drift', 'stack']), crazy: S(1.1, ['stack', 'poster']), drunk: S(1.05, ['stack', 'drift']), pray: S(0.95, ['stack'], 0, 0.04), hope: S(1, ['climb', 'stack']), death: S(1.05, ['stack'], 0, 0.04), life: S(1.05, ['stack']), soul: S(1, ['stack', 'drift']), beauty: S(1.05, ['stack', 'drift']),
  loud: S(1.4, ['poster', 'stack']), whisper: S(0.55, ['lonely', 'left']), sing: S(1.05, ['wide', 'stack']), silence: S(0.75, ['lonely']), echo: S(0.95, ['stack']), call: S(1, ['stack']), beat: S(1.1, ['stack']), bell: S(1, ['stack'], 0, 0.02),
  time: S(1.05, ['stack', 'wide']), clock: S(1, ['stack']), money: S(1.05, ['stack']), gold: S(1.15, ['stack']), gem: S(1.05, ['stack']), crown: S(1.05, ['stack'], 0, 0.04), road: S(1.1, ['stack'], 0, -0.02), car: S(1.05, ['wide', 'left']), train: S(1.05, ['wide', 'left']), plane: S(1, ['climb', 'left'], 0, -0.05), boat: S(1, ['stack'], 0, -0.02), home: S(1.05, ['stack'], 0, 0.05), city: S(1.1, ['wide', 'stack'], 0, 0.03), door: S(1.05, ['side', 'stack']), key: S(1, ['stack']), window: S(1, ['side', 'stack']), eyes: S(1.1, ['stack']), hand: S(1, ['stack']), bird: S(1, ['climb', 'drift'], 0, -0.06), butterfly: S(1, ['drift', 'arc'], 0, -0.04), gun: S(1.1, ['left', 'stack']), knife: S(1.05, ['stack', 'left']), phone: S(0.95, ['stack']), letter: S(0.95, ['stack']), party: S(1.15, ['poster', 'stack']), drink: S(1.05, ['stack']), game: S(1.05, ['stack']), war: S(1.2, ['poster', 'stack']), ghost: S(1, ['drift', 'stack']), god: S(1.1, ['stack'], 0, 0.06), mirror: S(1, ['stack'], 0, -0.08),
  big: S(1.45, ['stack', 'poster']), small: S(0.45, ['lonely', 'stack']), long: S(0.7, ['stack']), high: S(1, ['climb', 'stack'], 0, -0.16), low: S(1, ['descend', 'stack'], 0, 0.17), deep: S(1.05, ['descend', 'stack'], 0, 0.1), many: S(0.62, ['stack']), one: S(0.8, ['stack']), zero: S(0.8, ['stack']), half: S(1.1, ['stack']), double: S(1, ['stack']), forever: S(0.72, ['stack']), up: S(1, ['climb'], 0, -0.12), down: S(1, ['descend'], 0, 0.13), left: S(1, ['left'], -0.16, 0), right: S(1, ['right'], 0.16, 0), away: S(0.95, ['right', 'drift'], 0.06, -0.04), near: S(1.25, ['stack']), around: S(0.95, ['arc']), back: S(1, ['stack', 'right']), fast: S(1, ['left', 'wide']), slow: S(1, ['wide', 'stack']), hot: S(1.1, ['stack']), cold: S(1.05, ['stack']), heavy: S(1.25, ['stack'], 0, 0.08), sharp: S(1.05, ['stack', 'left']), colour: S(1.05, ['stack', 'tuck']),
};

const V = (id: string, lead: number, sub: number, capsLead: boolean, capsSub: boolean, track: number, subTrack: number, ratio: number, fams: Fam[]) => ({ id, lead, sub, capsLead, capsSub, track, subTrack, ratio, fams });
const VOICES = [
  V('poster', 860, 640, true, true, -0.012, 0.05, 1, ['poster', 'stack', 'tuck', 'left', 'descend']),
  V('film', 540, 420, true, true, 0.13, 0.24, 0.78, ['stack', 'wide', 'lonely', 'stack', 'drift']),
  V('soft', 640, 420, false, false, -0.018, 0, 0.96, ['stack', 'drift', 'left', 'tuck', 'arc']),
  V('thin', 330, 330, false, false, -0.01, 0.015, 1, ['left', 'drift', 'lonely', 'wide', 'stack']),
  V('editorial', 790, 440, false, false, -0.032, -0.004, 1.04, ['tuck', 'left', 'side', 'descend', 'stack']),
  V('contrast', 850, 360, true, false, -0.006, 0.01, 1.02, ['side', 'tuck', 'stack', 'climb', 'right']),
];
/** Which voices, entrances and exits belong to a world; the song's own number picks among them. */
const GRAMMAR: Record<World, { v: number[]; enter: Enter[]; exit: Exit[] }> = {
  night: { v: [1, 2, 3], enter: ['focus', 'rise', 'near'], exit: ['depth', 'lift', 'glide'] }, rain: { v: [2, 4, 3], enter: ['wash', 'focus', 'rise'], exit: ['wash', 'sink', 'depth'] }, sea: { v: [1, 2, 4], enter: ['drift', 'rise', 'focus'], exit: ['sink', 'glide', 'depth'] },
  fire: { v: [0, 5, 4], enter: ['rise', 'near', 'drop'], exit: ['dust', 'lift', 'past'] }, garden: { v: [2, 4, 3], enter: ['drift', 'rise', 'swing'], exit: ['blow', 'lift', 'depth'] }, road: { v: [5, 4, 1], enter: ['near', 'drift', 'rise'], exit: ['past', 'glide', 'depth'] }, city: { v: [5, 0, 4], enter: ['rise', 'type', 'swing'], exit: ['glide', 'fold', 'depth'] },
  winter: { v: [1, 3, 2], enter: ['focus', 'gather', 'drift'], exit: ['blow', 'depth', 'dust'] }, sunlit: { v: [2, 4, 5], enter: ['rise', 'swing', 'focus'], exit: ['lift', 'glide', 'depth'] }, storm: { v: [0, 5, 4], enter: ['drop', 'near', 'wash'], exit: ['blow', 'wash', 'cut'] }, space: { v: [1, 3, 5], enter: ['near', 'focus', 'gather'], exit: ['past', 'depth', 'dust'] },
  club: { v: [0, 5, 4], enter: ['near', 'drop', 'type'], exit: ['cut', 'past', 'fold'] }, gold: { v: [5, 1, 0], enter: ['gather', 'rise', 'near'], exit: ['dust', 'depth', 'glide'] }, heart: { v: [2, 4, 1], enter: ['focus', 'rise', 'near'], exit: ['depth', 'lift', 'melt'] }, dream: { v: [3, 2, 1], enter: ['focus', 'drift', 'gather'], exit: ['depth', 'melt', 'lift'] },
  battle: { v: [0, 5, 0], enter: ['near', 'drop', 'type'], exit: ['cut', 'dust', 'past'] }, temple: { v: [2, 1, 4], enter: ['rise', 'focus', 'gather'], exit: ['lift', 'dust', 'depth'] }, void: { v: [3, 1, 4], enter: ['focus', 'type', 'near'], exit: ['cut', 'depth', 'fold'] },
};
export function voiceOf(r: Reading, song: Song): Voice {
  const k = rng(r.seed ^ 0x51ed), g = GRAMMAR[r.world], roll = k(), hot = r.energy > 0.68 ? 0 : r.energy < 0.3 ? 1 : -1; let vi = g.v[roll < 0.5 ? 0 : roll < 0.82 ? 1 : 2]; if (hot === 0 && (vi === 3 || vi === 1)) vi = k() < 0.5 ? 0 : 5; if (hot === 1 && vi === 0) vi = 4;
  const b = VOICES[vi], rot = <T,>(a: T[], n: number) => a.map((_, i) => a[(i + n) % a.length]); void song;
  return { ...b, lead: b.lead + Math.round((k() - 0.5) * 90), sub: b.sub + Math.round((k() - 0.5) * 60), ratio: b.ratio * (0.94 + k() * 0.14), track: b.track * (0.8 + k() * 0.5), subTrack: b.subTrack * (0.8 + k() * 0.4), fams: rot(b.fams, Math.floor(k() * b.fams.length)), enter: rot(g.enter, Math.floor(k() * 3)), exit: rot(g.exit, Math.floor(k() * 3)), lean: (k() - 0.5) * 0.05 };
}

/** Size unit: 1478 on the tablet in landscape; standing up a little more than its width, since words are stacked there. */
export const unitOf = (env: Env) => Math.min(env.w * (env.h > env.w ? 1.25 : 1), env.h * 1.6);
interface Chunk { casts: Cast[]; /** 2 lead, 1 second, 0 small */ rank: number }
interface Row { casts: Cast[]; rank: number; w: number; asc: number; desc: number; x: number; y: number }

export class Composer {
  private cache = new Map<number, Scene>(); private fams: Fam[] = []; readonly voice: Voice; private byText = new Map<string, number>();
  constructor(private env: Env, private type: Type, readonly song: Song, readonly r: Reading, private force: Act | null, private neg = false, private plain = false) { this.voice = voiceOf(r, song); this.plan(); }
  clear() { this.cache.clear(); }
  section(li: number): Section | null { for (const s of this.r.sections) if (li >= s.from && li <= s.to) return s; return null; }
  private scenes: { fam: Fam; seed: number; enter: Enter; exit: Exit; side: number }[] = [];
  /** Decide the staging of all lines at once, so neighbours differ and a line that returns is staged the same way again. */
  private plan() {
    const { song, r, voice } = this; let prev: Fam | '' = '', prev2: Fam | '' = '';
    song.lines.forEach((l, li) => {
      const key = bare(l.text), seen = this.byText.get(key); if (seen !== undefined) { this.scenes.push(this.scenes[seen]); prev2 = prev; prev = this.scenes[seen].fam; return; }
      const seed = Math.floor(rng(`${r.seed}|${key}`)() * 2 ** 31), k = rng(seed), sec = this.section(li), mood = r.lines[li], act = this.lead(l)?.act ?? null, n = l.words.length; let want: Fam[] = [];
      const own = act ? HINT[act]?.fams ?? [] : []; if (act) want = [...own, 'stack', 'tuck', 'left', 'right'];
      if (sec?.kind === 'bridge') want.push('lonely', 'arc', 'side'); if (mood?.shout && n <= 6) want.unshift('poster'); if (mood && mood.energy < 0.22 && n <= 8) want.push('lonely', 'drift');
      if (sec?.kind === 'chorus' && n <= 8) want.push('poster', 'stack'); want.push(...voice.fams);
      want = want.filter((f, i) => want.indexOf(f) === i && this.suits(f, l) && (!act || own.includes(f) || (f !== 'lonely' && f !== 'wide' && f !== 'arc'))); if (!want.length) want = ['stack'];
      let pick = want.find((f, i) => f !== prev && f !== prev2 && (i === want.length - 1 || k() < (act && i < 2 ? 0.8 : 0.6))) ?? want.find(f => f !== prev) ?? want[0];
      if (song.sync === 'title') pick = li % 2 ? 'wide' : 'stack';
      const si = sec?.kind === 'chorus' ? 1 : sec?.kind === 'bridge' ? 2 : 0; this.byText.set(key, li); this.scenes.push({ fam: pick, seed, enter: voice.enter[(si + (k() < 0.25 ? 1 : 0)) % 3], exit: voice.exit[(si + (k() < 0.25 ? 1 : 0)) % 3], side: k() < 0.5 ? -1 : 1 }); prev2 = prev; prev = pick;
    });
  }
  private suits(f: Fam, l: Line) {
    const n = l.words.length, len = l.words.reduce((a, w) => a + clusters(w.text).length, 0), p = this.env.h > this.env.w; if (f === 'arc') { if (l.rtl) return false; const c0 = this.lead(l); if (!this.force && !this.plain) for (const w of l.words) { const c = this.r.cues[w.gi]; if (c && c !== c0 && c.strength >= 0.3) return false; } }
    switch (f) { case 'wide': return len <= (p ? 12 : 24) && n <= 5; case 'climb': return n >= 2 && n <= 8 && len <= (p ? 22 : 38); case 'descend': return n >= 3; case 'arc': return !p && n >= 3 && n <= 9 && len <= 46; case 'side': return !p && n >= 3 && n <= 9 && len <= 40; case 'lonely': return n <= 9; case 'poster': return n >= 2 && n <= 12; default: return true; }
  }
  private lead(l: Line): Cue | null { if (this.plain) return null; if (this.force) { const w = this.longest(l); return { act: this.force, family: 'motion', strength: 0.9, negated: this.neg, from: w.gi, to: w.gi, icon: null }; } return this.r.lines[l.i]?.lead ?? null; }
  /** With no cue to follow, the word that carries most weight: long, held, or closing the line. */
  private longest(l: Line): Word { let best = l.words[0], bs = -1; for (const w of l.words) { const s = Math.min(6, syllables(w.text)) * 0.5 + Math.min(8, clusters(bare(w.text)).length) * 0.22 + Math.min(1.2, w.end - w.start) + (w.i === l.words.length - 1 ? 1.15 : 0) - (clusters(bare(w.text)).length < 3 && isCased(w.script) ? 0.8 : 0); if (s > bs) { bs = s; best = w; } } return best; }

  leaveAt(li: number): [number, number] {
    const { song } = this, l = song.lines[li], n = song.lines[li + 1], last = l.words[l.words.length - 1]; if (!n) return [l.end + 2.4, l.end + 3.1];
    if (song.sync === 'title') return [n.start - 0.6, n.start + 0.05]; if (n.start - l.end > 2.8) return [l.end + 1.5, l.end + 2.15];
    const a = Math.max(last.start + Math.min(0.32, (last.end - last.start) * 0.75), n.start - 0.3); return [a, Math.max(a + 0.22, Math.min(a + 0.55, n.start + 0.2))];
  }
  scene(li: number): Scene {
    const hit = this.cache.get(li); if (hit) return hit; const { env, song, r, voice, type } = this, l = song.lines[li], p = this.scenes[li], mood = r.lines[li], sec = this.section(li), title = song.sync === 'title', U = unitOf(env);
    const chorus = sec?.kind === 'chorus', bridge = sec?.kind === 'bridge', lift = chorus ? 1 + Math.min(3, sec!.nth) * 0.34 : 0, [leave, gone] = this.leaveAt(li), k = rng(p.seed ^ 77), dur = Math.max(0.4, leave - l.start), pace = l.words.length / dur;
    const lead = this.lead(l), cues: Cue[] = []; if (lead) cues.push(lead); if (!this.force && !this.plain) for (const w of l.words) { const c = r.cues[w.gi]; if (c && !cues.includes(c)) cues.push(c); }
    const rest = cues.slice(lead ? 1 : 0).filter(c => c.strength >= 0.3).sort((a, b) => b.strength - a.strength), acting = new Set<Cue>(); if (lead) acting.add(lead);
    // Several words may act in one line, but one after another: never more than two at a time.
    const when = (c: Cue) => song.words[c.from].start; for (const c of rest) { if (acting.size >= (dur > 2 ? 4 : 2) || dur < 0.9) break; let near = 0, clash = false; for (const a of acting) { if (Math.abs(when(a) - when(c)) < 0.85) near++; if ((c.from <= a.to && c.to >= a.from) || (a.act === c.act && Math.abs(when(a) - when(c)) < 1.2)) clash = true; } if (near < 2 && !clash) acting.add(c); }
    const star = lead ? null : this.longest(l), groups: Group[] = [], casts: Cast[] = [], gOf = new Map<Cue, Group>(), long = l.words.length > 9;
    const group = (c: Cue | null, isLead: boolean): Group => ({ act: c && acting.has(c) ? c.act : null, cue: c, q: c ? clamp(c.strength * (1 + lift * 0.12), 0.25, 1.15) : 0, neg: c?.negated ?? false, lead: isLead, x0: 0, x1: 0, y0: 0, y1: 0, cx: 0, cy: 0, t0: l.start, t1: l.end, casts: [], key: null, row: true });
    l.words.forEach((w, i) => {
      let c: Cue | null = null; for (const q of cues) if (w.gi >= q.from && w.gi <= q.to) { c = q; break; } const on = c && acting.has(c); let g: Group;
      if (on) { g = gOf.get(c!) ?? group(c, c === lead); if (!gOf.has(c!)) { gOf.set(c!, g); groups.push(g); g.t0 = w.start; } } else { g = group(c, w === star); groups.push(g); g.t0 = w.start; } g.t1 = w.end;
      const big = on ? (c === lead ? 2 : 1) : w === star ? 1.5 : 0, quietAct = g.act === 'whisper' || g.act === 'silence' || g.act === 'small' || g.act === 'lonely', cased = isCased(w.script), thin = quietAct || (bridge && voice.id !== 'thin');
      const caps = cased && !quietAct && (big ? voice.capsLead : voice.capsSub) && !(title && !voice.capsLead), weight = big ? (thin ? Math.min(voice.lead, 360) : voice.lead + (chorus ? 50 : 0)) : voice.sub, text = big ? w.text.replace(/(.)[,;:.،؛、。，]+$/u, '$1') : w.text, face = type.face(caps ? upper(text, song.lang) : text, weight, big ? voice.track : voice.subTrack);
      const nx = l.words[i + 1]?.start ?? w.end + 0.2; casts.push({ w, face, em: 1, x: 0, y: 0, hx: 0, hy: 0, rot: 0, z: 0, curve: 0, g, gi: g.casts.length, big, quiet: !on, until: nx, tint: c && !c.negated ? c.tint ?? null : null, seed: Math.floor(k() * 9999) }); g.casts.push(casts[casts.length - 1]);
    });
    // Sizes: the lead gives way first when a line is long; small words never drop below what reads across a room.
    const act = lead?.act ?? null, h = (act && HINT[act]) || {}, e = mood ? mood.energy : 0.5, len = l.words.reduce((a, w) => a + clusters(w.text).length, 0), calm = !lead, solo = casts.length === groups.filter(g => g.lead).reduce((a, g) => a + g.casts.length, 0);
    const base = U * env.scale * (title ? 0.95 : 1) * lerp(0.92, 1.08, clamp(e)) * (chorus ? 1.1 + 0.03 * lift : bridge ? 0.86 : 1), sub = base * clamp(0.056 - len * 0.00016, 0.034, 0.056), top = base * voice.ratio * (h.size ?? 1) * (calm ? (solo ? 0.15 : p.fam === 'lonely' ? 0.075 : 0.138) : 0.172) * (long ? 0.8 : 1);
    let fam = p.fam; if (solo && fam !== 'lonely') fam = 'stack'; let best: Row[] | null = null;
    for (const q of [1, 0.88, 0.77, 0.67, 0.58, 0.5]) { best = this.arrange(fam, casts, Math.max(top * q, sub * (calm ? 1.25 : 1.5) * (h.size && h.size < 0.7 ? 0.8 : 1)), sub * lerp(1, q, 0.35), l, p.side); if (best) break; }
    if (!best && fam !== 'stack') { fam = 'stack'; for (const q of [1, 0.85, 0.72, 0.6, 0.5]) { best = this.arrange(fam, casts, top * q, sub * lerp(1, q, 0.35), l, p.side); if (best) break; } }
    if (!best) this.arrange('stack', casts, top * 0.45, sub * 0.8, l, p.side, true);
    const s: Scene = { li, line: l, casts, groups, fam, start: l.start, leave, gone, enter: p.enter, exit: p.exit, sec, lift, energy: e, side: p.side, seed: p.seed, x0: 0, x1: 0, y0: 0, y1: 0, pace, mx: [], my: [] };
    this.settle(s, h, k); if (this.cache.size > 60) this.cache.clear(); this.cache.set(li, s); return s;
  }
  private chunks(casts: Cast[]): Chunk[] { const out: Chunk[] = []; for (const c of casts) { const rank = c.big >= 1.5 ? 2 : c.big > 0 ? 1 : 0, last = out[out.length - 1]; if (last && last.rank === rank && (rank === 0 || last.casts[0].g === c.g)) last.casts.push(c); else out.push({ casts: [c], rank }); } return out; }
  private measure(row: Row, rtl: boolean) {
    // Reading order to visual order, with runs of the other direction kept the right way round.
    const n = row.casts.length, vis = row.casts.map((_, i) => i); if (rtl) vis.reverse(); for (let a = 0; a < n;) { if (row.casts[vis[a]].w.rtl === rtl) { a++; continue; } let b = a; while (b < n && row.casts[vis[b]].w.rtl !== rtl) b++; vis.splice(a, b - a, ...vis.slice(a, b).reverse()); a = b; }
    let x = 0; row.asc = row.desc = 0; vis.forEach((k, vi) => { const c = row.casts[k]; if (vi) { const p = row.casts[vis[vi - 1]], f = Math.min(vis[vi - 1], k), sp = row.casts[f].w.space; const tr = Math.min(p.face.track, c.face.track); x += sp ? Math.min(p.em, c.em) * (0.4 + Math.max(0, tr) * 1.5) : Math.min(p.em, c.em) * ((p.g.act || c.g.act) && p.g !== c.g ? 0.16 : 0.05 + Math.max(0, tr)); } c.x = x - c.face.x0 * c.em; x += (c.face.x1 - c.face.x0) * c.em; row.asc = Math.max(row.asc, Math.max(c.face.asc, 0.66) * c.em); row.desc = Math.max(row.desc, c.face.desc * c.em); }); row.w = x;
  }
  private wrap(casts: Cast[], rank: number, maxW: number, rtl: boolean): Row[] {
    const mk = (cs: Cast[]): Row => { const r: Row = { casts: cs, rank, w: 0, asc: 0, desc: 0, x: 0, y: 0 }; this.measure(r, rtl); return r; }, whole = mk(casts); if (whole.w <= maxW || casts.length < 2) return [whole]; if (!rank && whole.w < maxW * 1.3 && whole.w < this.env.w * 0.8) return [whole];
    // Even rows rather than one long and one stub: the narrowest limit that still fits in as few rows as possible.
    const split = (lim: number) => { const out: Cast[][] = [[]]; for (const c of casts) { const cur = out[out.length - 1]; if (cur.length && mk([...cur, c]).w > lim) out.push([c]); else cur.push(c); } return out; };
    const rows = split(maxW).length; let lo = whole.w / rows * 0.9, hi = maxW; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (split(m).length <= rows) hi = m; else lo = m; } return split(hi).map(mk);
  }
  /** Place every word for one layout. Returns null when it does not fit, so the caller can try smaller. */
  private arrange(fam: Fam, casts: Cast[], big: number, small: number, l: Line, side: number, force = false): Row[] | null {
    const { env } = this, port = env.h > env.w, W = env.w * (port ? 0.84 : 0.82), Hh = env.h * (port ? 0.66 : 0.72), rtl = l.rtl, dir = rtl ? -1 : 1; if (fam === 'lonely') big = Math.max(small * 1.05, Math.min(big, small * 1.7));
    const seconds = new Set(casts.filter(c => c.big === 1).map(c => c.g)).size; for (const c of casts) { c.em = (c.big >= 1.5 ? big : c.big > 0 ? Math.max(small * 1.3, Math.min(big * (seconds > 1 ? 0.52 : 0.66), big)) : small) * (OPTICAL[c.face.script] ?? 1); c.rot = c.z = c.curve = 0; }
    const ch = this.chunks(casts), lead = ch.find(c => c.rank === 2) ?? ch[0]; const boost = lineBoost(l.script), rows: Row[] = [];
    // A single word too wide for the page shrinks on its own.
    for (const c of casts) { const w = (c.face.x1 - c.face.x0) * c.em, m = W * (fam === 'side' ? 0.56 : 0.98); if (w > m) { if (!force && c.big < 2 && c.big >= 0 && w > m * 1.9 && big > small * 2) return null; c.em *= m / w; } const hh = (c.face.asc + c.face.desc) * c.em; if (hh > Hh * 0.62) c.em *= (Hh * 0.62) / hh; }
    if (fam === 'wide') { const r = this.wrap(casts, 2, W, rtl); if (r.length > 1 && !force) return null; rows.push(...r); this.pile(rows, 0, 'c', dir, boost); }
    else if (fam === 'climb') {
      // One stair per word or two, each wholly to one side of the last, so the way up is the way it reads.
      const uniq: Row[] = []; for (const c of ch) { if (c.rank) uniq.push(...this.wrap(c.casts, c.rank, W, rtl)); else for (let i = 0; i < c.casts.length;) { const take = c.casts.length - i === 3 ? 3 : 2; uniq.push(...this.wrap(c.casts.slice(i, i + take), 0, W, rtl)); i += take; } }
      const gap = small * 0.5, total = uniq.reduce((a, r) => a + r.w, 0) + gap * (uniq.length - 1); if (total > W && !force) return null; const rise = Math.min(Hh * 0.62 / Math.max(1, uniq.length - 1), small * 1.6); let x = rtl ? total : 0;
      uniq.forEach((r, i) => { r.x = rtl ? x - r.w : x; x += dir * (r.w + gap); r.y = -i * rise; }); rows.push(...uniq);
    } else if (fam === 'side') {
      const i = ch.indexOf(lead), pre = ch.slice(0, i).flatMap(c => c.casts), post = ch.slice(i + 1).flatMap(c => c.casts), L = this.wrap(lead.casts, 2, W * 0.58, rtl), Lw = Math.max(...L.map(r => r.w)), col = (W - Lw) / (pre.length && post.length ? 2 : 1) - small * 0.9; if ((pre.length && post.length ? col : col * 0.7) < small * 2.6 && !force) return null;
      this.pile(L, 0, 'c', dir, boost); const h0 = Math.min(...L.map(r => r.y - r.asc)), h1 = Math.max(...L.map(r => r.y)), mid = (h0 + h1) / 2, la = lead.casts[0].g.act, gap = small * 0.75 + (la ? (WIDE.has(la) ? 0.62 : 0.12) * lead.casts[0].em : 0);
      for (const [cs, s] of [[pre, -dir], [post, dir]] as const) { if (!cs.length) continue; const rs = this.wrap(cs, 0, Math.min(col, W * 0.3), rtl); if (!force && rs.some(r => r.w > col * 1.02)) return null; this.pile(rs, 0, s < 0 ? 'r' : 'l', dir, boost); const w = Math.max(...rs.map(r => r.w)), a = Math.min(...rs.map(r => r.y - r.asc)), b = Math.max(...rs.map(r => r.y)); for (const r of rs) { r.x += s < 0 ? -Lw / 2 - gap - w / 2 : Lw / 2 + gap + w / 2; r.y += mid - (a + b) / 2; } rows.push(...rs); if (rs.length > 5 && !force) return null; }
      rows.push(...L);
    } else if (fam === 'arc') {
      const i = ch.indexOf(lead), pre = ch.slice(0, i).flatMap(c => c.casts), post = ch.slice(i + 1).flatMap(c => c.casts), L = this.wrap(lead.casts, 2, W * 0.8, rtl); this.pile(L, 0, 'c', dir, boost); const top = Math.min(...L.map(r => r.y - r.asc)), bot = Math.max(...L.map(r => r.y + r.desc)), R = W * 0.5; rows.push(...L);
      for (const [cs, up] of [[pre, true], [post, false]] as const) { if (!cs.length) continue; const r = this.wrap(cs, 0, 1e9, rtl)[0]; if (r.w > R * 1.35 && !force) return null; const reach = Math.min(R * 0.9, r.w / 2), sag = R - Math.sqrt(R * R - reach * reach), apex = up ? top - small * 0.55 - r.desc - sag : bot + small * 0.62 + r.asc + sag; for (const c of r.casts) { const mid = c.x + ((c.face.x0 + c.face.x1) / 2) * c.em - r.w / 2, a = mid / R; const bx = Math.sin(a) * R, by = up ? apex + (1 - Math.cos(a)) * R : apex - (1 - Math.cos(a)) * R; c.rot = up ? a : -a; c.curve = up ? 1 / R : -1 / R; c.x = bx - ((c.face.x0 + c.face.x1) / 2) * c.em; c.y = by; } rows.push({ ...r, x: NaN }); }
    } else {
      const wide = fam === 'poster' ? W * 0.9 : fam === 'lonely' ? W * 0.5 : fam === 'left' || fam === 'right' ? W * 0.74 : W * 0.86, Lw = (() => { const r = this.wrap(lead.casts, lead.rank, W, rtl); return Math.max(...r.map(x => x.w)); })(), room = Math.max(Math.min(W, Lw * (fam === 'tuck' ? 1 : 1.12)), fam === 'lonely' ? W * 0.42 : W * (port ? 0.78 : casts.length > 9 ? 0.64 : lead.casts[0].g.act ? 0.46 : 0.68));
      for (const c of ch) rows.push(...this.wrap(c.casts, c.rank, c.rank ? W : Math.min(wide, room), rtl)); if (rows.length > (port ? 9 : 7) && !force) return null;
      if (fam === 'poster') { const goal = Math.min(W * 0.86, Math.max(Lw, W * 0.5)); const acts = !!lead.casts[0].g.act; for (const r of rows) { const z = clamp(goal / r.w, 0.7, r.rank ? 1.35 : Math.max(1, (big * (acts ? 0.5 : 0.85)) / small)); for (const c of r.casts) c.em *= z; this.measure(r, rtl); if (r.w > goal * 1.01) { const y = goal / r.w; for (const c of r.casts) c.em *= y; this.measure(r, rtl); } } }
      const al = fam === 'left' ? (rtl ? 'r' : 'l') : fam === 'right' ? (rtl ? 'l' : 'r') : fam === 'tuck' || fam === 'poster' ? 'c' : fam === 'lonely' ? (side < 0 ? 'l' : 'c') : 'c'; this.pile(rows, fam === 'poster' ? -0.03 : 0, al, dir, boost);
      if (fam === 'tuck') { const li = rows.findIndex(r => r.rank === 2), ref = rows[Math.max(0, li)]; rows.forEach((r, i) => { if (r.rank !== 2 && r.w < ref.w * 0.94) r.x = (i < li ? -dir : dir) * (ref.w - r.w) / 2 + ref.x; }); }
      if (fam === 'descend' && rows.length > 1) { const mw = Math.max(...rows.map(r => r.w)), slack = Math.max(0, W - mw), st = Math.min(slack / (rows.length - 1), small * 2.4); rows.forEach((r, i) => { const q = i / (rows.length - 1); r.x += dir * ((r.w - mw) / 2 + (mw - r.w) * q * 0.9 + st * (i - (rows.length - 1) / 2)); }); }
      if (fam === 'drift') rows.forEach((r, i) => { if (rows.length > 1) r.x += Math.sin(i * 2.1 + side) * Math.min(small * 2.2, Math.max(0, W - r.w) / 2); });
    }
    for (const r of rows) if (!Number.isNaN(r.x)) for (const c of r.casts) { c.x += r.x - r.w / 2; c.y = r.y; if (fam === 'climb') c.x += r.w / 2; c.z = c.big ? 0 : fam === 'drift' ? -(r.y > 0 ? 40 : 90) : -26 - 22 * Math.abs(Math.sin(r.y * 0.013 + side)); }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const c of casts) { const a = c.x + c.face.x0 * c.em, b = c.x + c.face.x1 * c.em; x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, c.y - c.face.asc * c.em); y1 = Math.max(y1, c.y + c.face.desc * c.em); }
    if (!force && (x1 - x0 > W * 1.01 || y1 - y0 > Hh * 1.01)) return null; const z = Math.min(1, W / (x1 - x0), Hh / (y1 - y0)); if (z < 1) for (const c of casts) { c.em *= z; c.x *= z; c.y *= z; c.curve /= z; } return rows;
  }
  private airOf(r: Row, i: 0 | 1) { const c = r.casts[0], act = c.quiet ? null : c.g.act; if (act === 'one' || act === 'zero') return Math.min(1.8, (r.w / c.em) * 0.5 + 0.42) * c.em; return act ? (AIR[act]?.[i] ?? 0) * c.em : 0; }
  /** Stack rows by the ink they really have, first row at the top, lined up on the left, right or middle of x = 0. */
  private pile(rows: Row[], tight: number, align: 'l' | 'c' | 'r', _dir: number, boost: number) {
    let y = 0; const mw = Math.max(...rows.map(r => r.w)); rows.forEach((r, i) => { if (i) { const p = rows[i - 1], g = Math.max(Math.min(Math.max(p.asc, r.asc) * 0.2, Math.min(p.asc, r.asc) * 0.62), Math.min(p.asc, r.asc) * (0.42 + Math.max(0, r.casts[0].face.track) * 1.4)) * (boost > 1 ? 1.1 : 1) * (1 + tight * 4); y += p.desc + g + r.asc + (r.rank ? this.airOf(r, 0) : 0) + (p.rank ? this.airOf(p, 1) : 0); } r.y = y; r.x = align === 'l' ? (r.w - mw) / 2 : align === 'r' ? (mw - r.w) / 2 : 0; });
  }
  /** Centre the composition, lean it where its meaning belongs, keep it on screen and off the camera. */
  private settle(s: Scene, h: Hint, k: () => number) {
    const { env } = this, port = env.h > env.w, mx = env.w * 0.06, my = env.h * (port ? 0.11 : 0.105);
    const bounds = () => {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const c of s.casts) { const w = (c.face.x1 - c.face.x0) * c.em, sag = c.rot ? Math.abs(Math.sin(c.rot)) * w * 0.5 : 0; x0 = Math.min(x0, c.x + c.face.x0 * c.em); x1 = Math.max(x1, c.x + c.face.x1 * c.em); y0 = Math.min(y0, c.y - c.face.asc * c.em - sag); y1 = Math.max(y1, c.y + c.face.desc * c.em + sag); }
      return [x0, x1, y0, y1] as const;
    };
    let [x0, x1, y0, y1] = bounds();
    const fit = Math.min(1, (env.w - 2 * mx) / Math.max(1, x1 - x0), (env.h - 2 * my) / Math.max(1, y1 - y0));
    if (fit < 1) { for (const c of s.casts) { c.em *= fit; c.x *= fit; c.y *= fit; c.curve /= fit; } [x0, x1, y0, y1] = bounds(); }
    const rx = Math.max(0, env.w / 2 - mx - (x1 - x0) / 2), ry = Math.max(0, env.h / 2 - my - (y1 - y0) / 2), alone = s.fam === 'lonely', off = s.fam === 'left' ? -0.11 : s.fam === 'right' ? 0.11 : 0, fl = s.line.rtl ? -1 : 1;
    const ax = clamp(env.w * ((h.ax ?? 0) + off * fl * Math.min(1, ((x1 - x0) / env.w) * 1.5) + (alone ? s.side * (0.12 + k() * 0.1) : (k() - 0.5) * 0.03)), -rx, rx), ay = clamp(env.h * ((h.ay ?? 0) + (alone ? (k() - 0.5) * 0.34 : (k() - 0.5) * 0.04) - (port ? 0.02 : 0)), -ry, ry), dx = ax - (x0 + x1) / 2, dy = ay - (y0 + y1) / 2;
    { let a = 1e9, b = -1e9, q = 1e9, d = -1e9; for (const c of s.casts) { c.hx = c.x += dx; c.hy = c.y += dy; a = Math.min(a, c.x + c.face.x0 * c.em); b = Math.max(b, c.x + c.face.x1 * c.em); q = Math.min(q, c.y - c.face.asc * c.em); d = Math.max(d, c.y + c.face.desc * c.em); s.mx.push((a + b) / 2); s.my.push((q + d) / 2); } } s.x0 = x0 + dx; s.x1 = x1 + dx; s.y0 = y0 + dy; s.y1 = y1 + dy;
    for (const g of s.groups) { g.x0 = g.y0 = 1e9; g.x1 = g.y1 = -1e9; for (const c of g.casts) { g.x0 = Math.min(g.x0, c.x + c.face.x0 * c.em); g.x1 = Math.max(g.x1, c.x + c.face.x1 * c.em); g.y0 = Math.min(g.y0, c.y - c.face.asc * c.em); g.y1 = Math.max(g.y1, c.y + c.face.desc * c.em); } g.cx = (g.x0 + g.x1) / 2; g.cy = (g.y0 + g.y1) / 2; let best = -1; for (const c of g.casts) { const v = clusters(bare(c.w.text)).length + c.gi * 0.45 + (c.w.end - c.w.start); if (v > best) { best = v; g.key = c; } if (Math.abs(c.y - g.casts[0].y) > c.em * 0.2) g.row = false; } }
  }
}
