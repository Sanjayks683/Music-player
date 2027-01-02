/**
 * What each line means, in the person's language. For every line in this order: the translation that came with the
 * lyrics, the one kept from last time, the translator on the tablet. Songs filed in Latin letters are looked up in
 * their own script first (twin.ts). The whole song is done at once, starting where it plays, so each line is there on time.
 */
import { key as plain } from '../core/meaning/lexicon';
import { tongueOf } from '../core/meaning/cues';
import { LANGS } from '../core/meaning/words';
import { load, save, similar } from '../core/lyrics';
import { scriptOf } from '../core/text';
import type { Line, Script, Song, Word } from '../core/types';
import type { Player } from './player';
import { store } from './settings';
import type { Tongues, Translated } from './source';
import { unstopped, written } from './spoken';
import { findTwin, type Twin } from './twin';

/* ---------- which language is a line in ---------- */
/** Scripts that belong to one language, or nearly. */
const BY_SCRIPT: Partial<Record<Script, string>> = { hangul: 'ko', kana: 'ja', han: 'zh', tamil: 'ta', telugu: 'te', kannada: 'kn', malayalam: 'ml', gujarati: 'gu', bengali: 'bn', gurmukhi: 'pa', oriya: 'or', sinhala: 'si', thai: 'th', lao: 'lo', khmer: 'km', myanmar: 'my', ethiopic: 'am', armenian: 'hy', georgian: 'ka', greek: 'el', hebrew: 'he' };
/** And those that several share, with the likeliest one. The tablet listens to the whole song before it decides. */
const SHARED: Partial<Record<Script, string>> = { devanagari: 'hi', arabic: 'ar', cyrillic: 'ru' };
const OTHERS: Record<string, Script> = { hi: 'devanagari', mr: 'devanagari', ne: 'devanagari', ar: 'arabic', ur: 'arabic', fa: 'arabic', ru: 'cyrillic', uk: 'cyrillic', be: 'cyrillic', bg: 'cyrillic', mk: 'cyrillic' };
/** The script a language is written in. */
export const scriptFor = (code: string): Script => OTHERS[code] ?? (Object.keys(BY_SCRIPT) as Script[]).find(s => BY_SCRIPT[s] === code) ?? 'latin';
const CRY = /^(?:[aeiou]+h*|(?:la|na|da|ha|hey|ho|oh|ooh|woah|whoa|yeah|yo|uh|mm+|hm+)+)$/, sets = new Map<string, Set<string>>();
const everyday = (code: string) => { let s = sets.get(code); if (!s) sets.set(code, (s = new Set((LANGS[code]?.fn ?? '').split(/\s+/).filter(Boolean).map(w => plain(w))))); return s; };
/** Share of a text's words that are everyday words of a language, 0..1. */
export function speaks(code: string, words: string[]): number { const s = everyday(code), k = words.map(w => plain(w)).filter(w => /\p{L}/u.test(w) && !CRY.test(w)); return k.length ? k.filter(w => s.has(w)).length / k.length : 0; }
/** The script that carries the line's language: a Tamil line stays Tamil with an English word or two in it. */
function carrier(l: Line): Script | null {
  const n = new Map<Script, number>(); let all = 0; for (const w of l.words) if (/\p{L}/u.test(w.text)) { const k = scriptOf(w.text), c = [...w.text].length; if (k === 'other') continue; n.set(k, (n.get(k) ?? 0) + c); all += c; }
  if (!all) return null; const own = [...n].filter(x => x[0] !== 'latin').sort((a, b) => b[1] - a[1]); const sum = own.reduce((a, x) => a + x[1], 0); return sum / all >= 0.25 ? (n.has('kana') ? 'kana' : own[0][0]) : 'latin';
}
const texts = (ws: Word[]) => ws.filter(w => w.script === 'latin').map(w => w.text);

export interface Group { /** language, or '' for the tablet to find out */ from: string; /** what it looks like */ guess: string; at: number[] }
export interface Plan { groups: Group[]; /** language of a song that is written in Latin letters but shouldn't be, or '' */ letters: string; /** the lines that wait for its own script */ spelled: number[]; /** its everyday words leave no doubt */ sure: boolean; /** what else it could be */ guess: string }
/** Which lines need translating, and from what. Judged over the whole song; a line in the wanted language is left alone. */
const PA_LATN = /^(?:tainu|tenu|mainu|menu|sanu|saanu|sadda|saada|saade|saadi|vich|naal|kudi|kudiye|kudiyan|munda|munde|jatt|jatti|gabru|sohniye|sohneya|kinna|kinni|kinne|gallan|changa|changi|mada|maada|aiven|rakane|mitran|yaaran|velly|pind|bhangra|gidda|hanju|supna|udeek|tuhada|tuada|sade|nu|da|di|de|si|ve|ni)$/;
const PA_STRONG = /^(?:tainu|tenu|mainu|menu|sanu|saanu|sadda|saada|saade|saadi|vich|naal|kudi|kudiye|kudiyan|munda|munde|jatt|jatti|gabru|sohniye|sohneya|kinna|kinni|kinne|gallan|changa|changi|mada|maada|aiven|rakane|mitran|yaaran|velly|pind|bhangra|gidda|hanju|supna|udeek|tuhada|tuada|sade|nu)$/;
function looksPunjabi(words: string[]): boolean {
  let strong = 0, any = 0;
  for (const w of words) { const k = plain(w); if (PA_STRONG.test(k)) { strong++; any++; } else if (PA_LATN.test(k)) any++; }
  return strong >= 2 || (strong >= 1 && any >= 3);
}
export function plan(song: Song, to: string, have: string[] = []): Plan {
  const by = new Map<Script, number[]>(), T = tongueOf(song), out: Plan = { groups: [], letters: '', spelled: [], sure: true, guess: '' }; for (const l of song.lines) { const s = carrier(l); if (s) by.set(s, [...(by.get(s) ?? []), l.i]); }
  const latin = by.get('latin') ?? []; by.delete('latin'); const own = [...by.values()].reduce((a, x) => a + x.length, 0), total = own + latin.length;
  // A line or two in another language are not worth a download.
  const add = (from: string, guess: string, at: number[]) => { if (at.length && (from || guess) !== to && (at.length >= Math.max(2, total * 0.1) || at.length === total || have.includes(from || guess))) { const g = out.groups.find(g => g.from === from && g.guess === guess); if (g) g.at.push(...at); else out.groups.push({ from, guess, at }); } };
  for (const [s, at] of by) { const from = s === 'han' ? T.pick.han : BY_SCRIPT[s]; add(from ?? '', from ? '' : (T.pick[s] ?? SHARED[s] ?? ''), at); }
  const said = (i: number) => texts(song.lines[i].words), english = (i: number, than = 0) => { const e = speaks('en', said(i)); return e >= 0.3 && e > than; };
  if (latin.length) {
    if (own >= latin.length * 0.3) add('en', '', latin.filter(i => english(i)));
    else {
      const L = [...T.latin].sort((a, b) => b[1] - a[1]), rom = L.filter(x => x[0].endsWith('-latn')), share = rom.reduce((a, x) => a + x[1], 0), top = L[0]?.[0] ?? '', allLatin = latin.flatMap(said), eng = speaks('en', allLatin);
      if (rom.length && (top.endsWith('-latn') || share > 0.28)) { const raw = rom[0][0].slice(0, -5); out.letters = raw === 'hi' && looksPunjabi(allLatin) ? 'pa' : raw; out.sure = rom[0][1] >= 0.5 || speaks(rom[0][0], allLatin) >= 0.25; out.spelled = latin.filter(i => !english(i, speaks(rom[0][0], said(i)))); add('en', '', latin.filter(i => english(i, speaks(rom[0][0], said(i))))); }
      else if (top === 'en' && eng >= 0.2) add('en', '', latin);
      else {
        const main = top === 'en' ? '' : top, foreign = main ? latin.filter(i => english(i, speaks(main, said(i)))) : [], rest = latin.filter(i => !foreign.includes(i)); add('en', '', foreign);
        // Nobody's everyday words: more often an Indian song in an unusual spelling than a rare language.
        if (rest.length > 2 && speaks(main || 'en', rest.flatMap(said)) < 0.12) { out.spelled = rest; out.sure = false; out.guess = main; } else add('', main, rest);
      }
    }
  }
  if (out.letters === to && to !== 'pa') { out.letters = ''; out.spelled = []; } for (const g of out.groups) g.at.sort((a, b) => a - b); return out;
}

/** The translation that stands in the lyrics themselves, if it is in the wanted language. */
export function supplied(song: Song, to: string): (string | null)[] | null {
  const deep = Math.max(0, ...song.lines.map(l => l.trs?.length ?? (l.tr ? 1 : 0))), want = scriptFor(to);
  for (let k = 0; k < deep; k++) {
    // From the back: the translation comes last, after the line in Latin letters.
    const col = song.lines.map(l => { const t = l.trs ?? (l.tr ? [l.tr] : []); return t.length > k ? t[t.length - 1 - k] : null; }), all = col.filter(x => x !== null).join(' '); if (scriptOf(all) !== want) continue;
    if (want === 'latin') { const w = all.split(/\s+/), s = speaks(to, w); if (LANGS[to]?.fn ? s < 0.2 || (to !== 'en' && s < speaks('en', w)) : true) continue; } return col;
  }
  return null;
}

/* ---------- keeping what was translated ---------- */
/** By the words of the line, not its number: edited lyrics keep what still fits. '' = nothing to show for this line. */
interface Kept { from: string; lines: Record<string, string>; /** when the song was last looked for in its own script: there is none, or this is all it gives */ none?: number; /** it is there, in a language the translator doesn't know */ no?: string; at: number }
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
export const keyOf = (song: Song, to: string) => `gls:${to}:${song.id === 'local' ? 'own:' + hash(song.lines.map(l => l.text).join('\n')) : song.id}`;
const AGAIN = 5 * 864e5;
/** It has its moments: a common Tamil word for "softly" came back as one of these. No line is better than that one. */
const CRUDE = /\b(?:cocks?|dicks?|penis|pussy|cunts?|semen)\b/i;
/** Leaves out what says nothing new, and the endless loops a translator sometimes falls into. */
export function tidy(said: string, line: string): string { const s = unstopped(said.replace(/\s+/g, ' ').trim(), line); return !s || similar(s, line) > 0.84 || (CRUDE.test(s) && !CRUDE.test(line)) || s.length > 80 + line.length * 5 || /(\b[\p{L}\p{M}']+\b)(?:\W+\1\b){5}/iu.test(s) ? '' : s; }

/* ---------- names ---------- */
const names = new Intl.DisplayNames(['en'], { type: 'language' });
export const nameOf = (code: string) => { const c = code.replace(/-.*/, ''); try { return ({ zh: 'Chinese', tl: 'Filipino', no: 'Norwegian' } as Record<string, string>)[c] ?? names.of(c) ?? code; } catch { return code; } };

export type Kind = 'off' | 'none' | 'browser' | 'absent' | 'same' | 'supplied' | 'look' | 'work' | 'fetch' | 'wait' | 'space' | 'failed' | 'broken' | 'unable' | 'letters' | 'offline' | 'ready';
/** `code`: the language it is about. */
export interface State { kind: Kind; code: string }
interface Job { id: number; lines: string[]; part(t: Translated): void; end(t: Translated | null): void }

/** Fires `change` when lines arrive or go and `state` when the story behind them changes. */
export class Gloss extends EventTarget {
  /** By line index; null where nothing is known. */
  lines: (string | null)[] = []; song: Song | null = null; state: State = { kind: 'off', code: '' }; tongue: Tongues | null = null;
  private turn = 0; private job: Job | null = null; private last = Math.floor(Math.random() * 1e6); private ctl?: AbortController; private kept: Kept | null = null; private keptAt = ''; private dirty = false; private asked = false;
  constructor(protected p: Player) { super(); }

  /** A new song is on stage, or none. */
  follow(song: Song | null) {
    const same = !!song && !!this.song && song.id === this.song.id && song.lines.length === this.song.lines.length && song.lines.every((l, i) => l.text === this.song!.lines[i].text);
    this.song = song; if (same && this.state.kind !== 'off') return; this.begin();
  }
  /** The settings changed. */
  changed() { this.begin(); }
  answer(t: Translated) { const j = this.job; if (!j || t.id !== j.id) return; if (t.done) { this.job = null; j.end(t); } else j.part(t); }
  tongues(t: Tongues) {
    this.tongue = t; const s = this.state; if (s.kind === 'work' || s.kind === 'fetch' || s.kind === 'wait') this.busy(s.code);
    // Fetched by hand after it had failed: go on.
    else if ((s.kind === 'space' || s.kind === 'failed') && t.have.includes(s.code)) return this.begin(); this.dispatchEvent(new Event('state'));
  }

  private stop() { this.turn++; this.ctl?.abort(); this.keep(); const j = this.job; this.job = null; if (j) { j.end(null); this.p.send('translate', { id: 0, lines: [] }); } this.kept = null; }
  private tell(kind: Kind, code = '') { if (kind === this.state.kind && code === this.state.code) return; this.state = { kind, code }; this.dispatchEvent(new Event('state')); }
  private put(i: number, s: string | null) { if (this.lines[i] === s) return; this.lines[i] = s; this.dirty = true; }
  private show() { if (this.dirty) { this.dirty = false; this.dispatchEvent(new Event('change')); } }
  /** Working on a language: is it here, on its way, or waiting for a network? */
  private busy(code: string) { const t = this.tongue, need = t ? [code, store.s.glossTo].filter(c => c && c !== 'en' && !t.have.includes(c)) : [], at = (l: string[]) => need.find(c => l.includes(c)); const w = t && at(t.waiting), f = t && at(t.busy); if (w) this.tell('wait', w); else if (f) this.tell('fetch', f); else this.tell('work', code === store.s.glossTo ? '' : code); }
  /** The app and the lock screen may both be at it: what the other one has got to stays. */
  private keep() { const k = this.kept, at = this.keptAt; if (k && Object.keys(k.lines).length + (k.none ?? 0) > 0) void load<Kept>(at).then(o => save(at, { ...k, lines: { ...o?.lines, ...k.lines } })); }

  private begin() {
    this.stop(); const song = this.song, s = store.s, had = this.lines.some(Boolean); this.lines = song?.lines.map(() => null) ?? []; this.dirty = had || !!song;
    if (!s.gloss) { this.show(); return this.tell('off'); }
    if (this.p.source.native && !this.asked) { this.asked = true; this.p.send('languages'); }
    if (!song || song.sync === 'title' || !song.lines.length) { this.show(); return this.tell('none'); }
    const to = s.glossTo, P = plan(song, to, this.tongue?.have), given = supplied(song, to); if (given) given.forEach((x, i) => { if (x && tidy(x, song.lines[i].text)) this.put(i, x); }); this.show();
    const left = (at: number[]) => at.filter(i => !this.lines[i]), todo = P.groups.some(g => left(g.at).length) || left(P.spelled).length > 0;
    if (!todo) return this.tell(given ? 'supplied' : 'same');
    if (left(P.spelled).length) this.tell('look', P.letters); else this.busy(P.groups[0].from || P.groups[0].guess); void this.run(song, to, P, this.turn);
  }

  private async run(song: Song, to: string, P: Plan, turn: number) {
    const live = () => turn === this.turn, L = song.lines, id = keyOf(song, to); this.keptAt = id;
    const got = await load<Kept>(id); if (!live()) return; const kept: Kept = { from: got?.from ?? '', lines: { ...got?.lines }, none: got?.none, no: got?.no, at: got?.at ?? Date.now() }, had = (i: number) => kept.lines[L[i].text] !== undefined;
    const fill = (at: number[]) => { for (const i of at) if (!this.lines[i] && had(i)) this.put(i, kept.lines[L[i].text] || null); this.show(); }; fill([...P.groups.flatMap(g => g.at), ...P.spelled]);
    const open = (at: number[]) => at.filter(i => !this.lines[i] && !had(i)); const bad: { why: [Kind, string] | null } = { why: null }; let done = kept.from;
    // The service was asked for the original not long ago. What it didn't give then it won't give now.
    const looked = !!kept.none && Date.now() - kept.none < AGAIN, lacks = looked && kept.no && !this.tongue?.all.includes(kept.no) ? kept.no : '', through = () => !open(P.spelled).length || !!lacks || (looked && P.spelled.some(had));
    const missing = P.groups.filter(g => open(g.at).length); if (!missing.length && through()) return lacks && !this.lines.some(Boolean) ? this.tell('unable', lacks) : this.tell('ready', kept.from);
    if (!this.p.source.native) return this.tell('browser'); if (this.tongue && !this.tongue.all.length) return this.tell('absent'); this.kept = kept;
    /** One group through the translator. `say` gives the words to translate where they are not the line's own. What comes of a `last` try is not kept: an original may turn up later. */
    const speak = async (g: Group, say?: (i: number) => string, last = false): Promise<string> => {
      const fromBase = g.from.replace(/-latn$/i, '');
      if (fromBase && this.tongue?.all.length && !this.tongue.all.includes(fromBase)) { bad.why ??= ['unable', fromBase]; return ''; }
      const now = this.p.stage.clock.get() + this.p.stage.offset, at = open(g.at), first = at.findIndex(i => L[i].end >= now), order = first > 0 ? [...at.slice(first), ...at.slice(0, first)] : at, ask = new Map<string, number[]>();
      const code = g.from || g.guess; for (const i of order) { const x = written(say?.(i) ?? L[i].text, code); ask.set(x, [...(ask.get(x) ?? []), i]); } if (!ask.size) return '';
      this.busy(fromBase || g.guess.replace(/-latn$/i, '')); const lines = [...ask.keys()], take = (t: Translated) => { t.lines.forEach((x, k) => { if (x === null || !lines[k]) return; for (const i of ask.get(lines[k])!) { const s = tidy(x, say?.(i) ?? L[i].text); if (!last) kept.lines[L[i].text] = s; this.put(i, s || null); } }); this.show(); };
      const end = await new Promise<Translated | null>(res => { const n = ++this.last; this.job = { id: n, lines, end: res, part: t => { if (t.from) this.busy(t.from.replace(/-latn$/i, '')); take(t); } }; this.p.send('translate', { id: n, from: g.from, guess: g.guess, to, lines, anyNetwork: store.s.glossCell, installedOnly: last }); }); if (!end || !live()) return ''; take(end);
      if (end.error && (last || /-latn$/i.test(g.from))) { bad.why = ['letters', P.letters]; return end.from; }
      if (end.error) { const f = end.from || g.guess, lang = [f, to].find(c => this.tongue?.errors[c]) ?? f; bad.why = this.tongue && !this.tongue.all.length ? ['absent', ''] : end.error === 'unsupported' ? [/-latn$/i.test(f) ? 'letters' : 'unable', f] : end.error === 'download' ? [this.tongue?.errors[lang] === 'space' ? 'space' : 'failed', lang] : ['broken', f]; return end.from; }
      done = end.from; if (last) return end.from; kept.from = end.from; if (end.from === to) for (const i of order) kept.lines[L[i].text] ??= ''; this.keep(); return end.from;
    };
    for (const g of missing) {
      const from = await speak(g); if (!live()) return;
      // The tablet reads it as Hindi in Latin letters, which the word lists had missed.
      if (/-latn$/i.test(from) && !P.letters) { P.letters = from.slice(0, 2); P.spelled = g.at; }
    }
    if (!through()) {
      const t = await this.twin(song, P.letters, kept, live); if (!live()) return;
      if (t === 'letters' && !P.sure) { bad.why = null; /* Written as the tablet writes it. */ await speak({ from: '', guess: P.letters ? P.letters + '-Latn' : P.guess, at: P.spelled }, undefined, true); if (!live()) return; }
      else if (t === 'letters' && P.letters) { bad.why = null; /* No native twin: transliterate and translate online, then cache locally. */ await speak({ from: `${P.letters}-Latn`, guess: '', at: P.spelled }); if (!live()) return; }
      else if (typeof t === 'string') { if (!bad.why || bad.why[0] === 'letters') bad.why = [t, P.letters]; }
      else {
        // A Hindi song may have a verse in Punjabi, in letters of its own.
        const by = new Map<Script, number[]>(); for (const i of P.spelled) if (t.text[i]) { const s = scriptOf(t.text[i]!); by.set(s, [...(by.get(s) ?? []), i]); } by.delete('latin'); by.delete('other'); bad.why = null;
        for (const [s, at] of by) { const from = s === 'han' && t.script !== 'han' ? 'ja' : BY_SCRIPT[s]; await speak({ from: from ?? '', guess: from ? '' : (SHARED[s] ?? ''), at }, i => t.text[i]!); if (!live()) return; }
        const why = bad.why as [Kind, string] | null; if (!why || why[0] === 'unable') { kept.none = Date.now(); kept.no = why?.[1]; }
      }
    }
    // A few lines in a language it doesn't know are no reason to complain about the song.
    this.keep(); const most = this.lines.filter(Boolean).length > L.length / 2; if (bad.why && !(bad.why[0] === 'unable' && most)) this.tell(...bad.why); else this.tell(this.lines.some(Boolean) ? 'ready' : 'same', done);
  }

  /** The song in its own script: from the lyrics themselves or from another entry. */
  private async twin(song: Song, code: string, kept: Kept, live: () => boolean): Promise<Pick<Twin, 'text' | 'script'> | 'letters' | 'offline'> {
    const deep = song.lines.filter(l => l.tr && scriptOf(l.tr) !== 'latin').length; if (deep > song.lines.length * 0.5) return { text: song.lines.map(l => l.tr ?? null), script: scriptOf(song.lines.map(l => l.tr ?? '').join(' ')) };
    if (kept.none && Date.now() - kept.none < AGAIN) return 'letters'; const t = this.p.track; if (!t) return 'letters'; this.tell('look', code); const ctl = (this.ctl = new AbortController()), all = this.tongue?.all;
    const can = (s: Script) => { const c = BY_SCRIPT[s] ?? SHARED[s]; return !!c && (!all || all.includes(c)); };
    try { const w = await findTwin(song, t, can, s => (s === 'arabic' ? /^(?:hi|ur|ar)$/.test(code) : (s === 'kana' || s === 'han') && code === 'ja'), ctl.signal); if (w) return w; if (live()) { kept.none = Date.now(); this.keep(); } return 'letters'; } catch { return 'offline'; }
  }

  private size(c: string) { const n = this.tongue?.sizes[c]?.[0]; return n ? `, ${n} MB` : ''; }
  /** One short sentence for the toast after switching it on. */
  note(): string {
    const { kind, code } = this.state, n = nameOf(code), to = nameOf(store.s.glossTo);
    switch (kind) {
      case 'off': return 'Translation off'; case 'none': return this.p.status === 'loading' ? 'Translation on' : this.p.media ? 'No lyrics to translate' : 'Translation on'; case 'browser': return 'Works in the tablet app'; case 'absent': return 'The translator doesn’t run on this tablet';
      case 'same': return `Already in ${to}`; case 'supplied': return 'The lyrics bring their own translation'; case 'look': return code ? `Looking for the ${n} original` : 'Looking for the original'; case 'work': return code ? `Translating ${n} to ${to}` : `Translating to ${to}`; case 'ready': return code ? `Translated from ${n}` : `Translated to ${to}`;
      case 'fetch': return `Downloading ${n}${this.size(code)}`; case 'wait': return store.s.glossCell ? `${n} waits for the internet` : `${n} waits for Wi-Fi`; case 'space': return `Not enough space for ${n}`; case 'failed': return `Couldn’t download ${n}`; case 'broken': return 'Couldn’t translate this song';
      case 'unable': return code ? `${n} can’t be translated yet` : 'Couldn’t tell the language'; case 'letters': return 'Latin letters can’t be translated'; case 'offline': return 'Couldn’t look for the original';
    }
  }
  /** The same for the settings page, with what to do about it. */
  more(): string {
    const { kind, code } = this.state, n = nameOf(code), to = nameOf(store.s.glossTo), MB = this.tongue?.sizes[code]?.[0] ?? 35;
    switch (kind) {
      case 'off': return 'Off.'; case 'none': return this.p.media ? 'No lyrics to translate.' : 'Nothing is playing.'; case 'browser': return 'The translator is part of the tablet app. In a browser only lyrics that bring their own translation have one.'; case 'absent': return 'The translator doesn’t run on this tablet. Lyrics that bring their own translation still show it.';
      case 'same': return `Already in ${to}.`; case 'supplied': return 'The translation came with the lyrics.'; case 'look': return `These lyrics are in Latin letters. Looking for the same song in ${code ? `${n} script` : 'its own script'}…`; case 'work': return code ? `Translating from ${n}…` : 'Finding out the language…'; case 'ready': return code ? `Translated from ${n}.` : 'Translated.';
      case 'fetch': return `Downloading ${n}, ${MB} MB. The translation starts by itself afterwards.`; case 'wait': return store.s.glossCell ? `${n} (${MB} MB) downloads as soon as the tablet is online.` : `${n} (${MB} MB) downloads as soon as the tablet is on Wi-Fi. Turn on mobile data below to get it now.`; case 'space': return `Not enough free space for ${n}. It needs about 160 MB while it unpacks. Delete something, then get it below.`; case 'failed': return `${n} couldn’t be downloaded. Check the internet connection, then get it below.`; case 'broken': return `The translator couldn’t read this song. If that happens with every ${n} song, delete the language below and get it again.`;
      case 'unable': return code ? `${n} can’t be translated yet: the translator doesn’t know it.` : 'The translator couldn’t tell which language this is.';
      case 'letters': return `These lyrics are in Latin letters, which the translator can’t read, and there is no version in ${code ? `${n} script` : 'their own script'}. “Other versions” under Lyrics and timing may have one.`; case 'offline': return 'These lyrics are in Latin letters. Couldn’t reach the lyrics service to look for them in their own script.';
    }
  }
}
