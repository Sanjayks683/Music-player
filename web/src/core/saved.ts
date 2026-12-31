/**
 * What is saved, and how to find it again. A song saved from a list has no length and somebody else's spelling, while the
 * player names the film, the singer instead of the composer, or a length one second off. This keeps a small record next
 * to every saved song (`ix:` beside `lyr:`), so that thousands can be searched without reading any lyrics.
 */
import { cleanTitle, db, fold, hasText, invalidateLyricsCache, load, similar, songFromHit, songFromText, type LrcHit, type Saved, type ScriptPref, type TrackInfo } from './lyrics';
import { canRomanize, romanize } from './romanize';
import { scriptOf } from './text';
import type { Song } from './types';

/** One set of lyrics as the record knows it: id, title, artist, album, length, timing (1 none, 2 lines, 3 words), in Latin letters. */
export interface Cand { id: number; t: string; a: string; l: string; d: number; y: number; r: boolean }
export interface Rec {
  /** as shown in lists */ t: string; a: string;
  /** length it was saved for, 0 if unknown */ d: number;
  c: Cand[]; /** other names the same recording goes by */ n?: Alias[];
  /** bytes, roughly */ s: number; /** 1 chosen by hand, 2 pasted, 4 shifted */ f: number;
  p?: ScriptPref; /** when, in ms; 0 if unknown */ at: number; from?: Saved['from'];
}
/** title, artist, and the album or film it is on */
export type Alias = [string, string, string?];
const BY_HAND = 3;

/* ---------- comparing names ---------- */
const memo = <T,>(f: (s: string) => T) => { const m = new Map<string, T>(); return (s: string) => { let v = m.get(s); if (v === undefined) { if (m.size > 30000) m.clear(); m.set(s, (v = f(s))); } return v; }; };

/** Spelling-proof form of a name. Indian titles have no fixed spelling in Latin letters: Vaathi, Vathi and Vaadhi are one song. */
export const sound = memo((s: string) => fold(s).replace(/^the /, '').replace(/chh/g, 'c').replace(/ck|q/g, 'k').replace(/([bdgjktc])h/g, '$1').replace(/ph/g, 'f').replace(/zh/g, 'l').replace(/sh/g, 's').replace(/w/g, 'v').replace(/z/g, 'j')
  .replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/a[iy](?![aeiou])|ei/g, 'e').replace(/iy(?=[aeou])/g, 'i').replace(/(\p{Script=Latin})\1+/gu, '$1').replace(/h\b/g, ''));
const joined = memo((s: string) => sound(s).replace(/ /g, ''));
/** Coarser still, for comparing across scripts: Tamil writes k and g, t and d, s and ch, p and b with one letter each. */
const coarse = memo((s: string) => { const w = s.split(/\s+/).map(x => romanize(x, scriptOf(x)) ?? '').join(' '); return joined(w).replace(/g/g, 'k').replace(/d/g, 't').replace(/[cj]/g, 's').replace(/b/g, 'p').replace(/e/g, 'i').replace(/o/g, 'u').replace(/(\p{Script=Latin})\1+/gu, '$1').replace(/[aiu]$/, ''); });
const digits = (s: string) => (fold(s).match(/\p{N}+/gu) ?? []).join(' ');
const spoken = (a: string, b: string) => { const x = scriptOf(a), y = scriptOf(b); return x !== y && (canRomanize(x) || canRomanize(y)) && (canRomanize(x) || x === 'latin') && (canRomanize(y) || y === 'latin'); };

/** Words that make it another recording with another timing, or no singing at all. A remaster is not one of them. */
const KINDS: [string, RegExp][] = [['live', /\blive\b(?!\s+(?:and|or|your|my|is|life|for(?:ever)?|like|while|to)\b)|\bin concert\b|\bconcert version\b|\btiny desk\b|\bcoke studio\b/i], ['remix', /\bre-?mix(?:ed)?\b|\bmashup\b|\bmash-up\b|\bbootleg\b|\bclub mix\b|\bdance mix\b/i], ['cover', /\bcover(?:ed)?\b(?! me| girl| up)|\btribute\b|\bin the style of\b/i], ['karaoke', /\bkaraoke\b|\binstrumental\b|\bbacking track\b|\bminus one\b|\bbgm\b|\bpiano version\b/i], ['slow', /\bslowed\b|\breverb\b|\blo-?fi\b/i], ['fast', /\bsped[ -]?up\b|\bnightcore\b|\bspeed up\b/i], ['bare', /\bunplugged\b|\bacoustic\b|\bstripped\b/i], ['reprise', /\breprise\b|\brepraise\b|\b(?:sad|happy) version\b|(?:^|; )\s*(?:sad|happy|pathos|pathetic)\s*(?:$|;)/i], ['her', /\bfemale\b/i], ['him', /\b(?<!fe)male\b/i], ['duet', /\bduet\b/i], ['demo', /\bdemo\b/i]];
const TONGUE = 'japanese|english|korean|spanish|chinese|mandarin|hindi|tamil|telugu|malayalam|kannada|punjabi|bengali|marathi', TONGUES = new RegExp(`\\b(${TONGUE})\\s*(?:ver\\b|version)|(?:^|; )\\s*(${TONGUE})\\s*(?:$|;)`, 'i');
const ALBUM = /\blive (?:at|in|from|on)\b|\bunplugged\b|\bkaraoke\b|\btribute\b|\binstrumental\b|\blullaby\b/i;
const kinds = memo((s: string) => { const out = KINDS.filter(([, re]) => re.test(s)).map(([k]) => k); const lang = s.match(TONGUES); if (lang) out.push((lang[1] ?? lang[2]).toLowerCase()); return out.sort().join(' '); });
/** The title alone may be named after what it says ("Live Forever"), so only a word in brackets or after a dash counts, or one at the very end. */
const aside = memo((s: string) => [...s.matchAll(/[([{]([^)\]}]*)[)\]}]/gu)].map(m => m[1]).concat(s.replace(/[([{][^)\]}]*[)\]}]/gu, ' ').split(/\s+[-–—|｜~]\s+|\s*[|｜]\s*/u).slice(1)).join(' ; ') + (/\s(?:remix|karaoke|cover|unplugged|instrumental|reprise|lofi|lo-fi|live|acoustic|nightcore)\s*$/i.exec(s)?.[0] ?? ''));
export const kindOf = (title: string, album = '') => { const k = kinds(aside(title)); return ALBUM.test(album) ? [...new Set([...k.split(' ').filter(Boolean), ...kinds(album).split(' ').filter(Boolean)])].sort().join(' ') : k; };

/** A title and the parts it is made of: "Hukum - Thalaivar Alappara (From "Jailer")" also goes by "Hukum". */
const parts = memo((s: string) => {
  const full = cleanTitle(s), bits = new Set<string>(); let plain = s; for (let i = 0; i < 3; i++) plain = plain.replace(/[([{][^()[\]{}]*[)\]}]/gu, ' '); const said = plain.match(/^(.*?)(?:^|\s)[‘“"'](.{2,}?)[’”"'](?:\s|$)/u);
  for (const b of [...(said ? [said[2], said[1]] : []), ...plain.split(/\s+[-–—~•·]\s+|\s*[|｜]\s*|:\s+/u), ...[...s.matchAll(/[([{]([^)\]}]*)[)\]}]/gu)].map(m => m[1])]) { const c = cleanTitle(b); if (joined(c) && joined(c) !== joined(full)) bits.add(c); }
  return { full, bits: [...bits] };
});
/** The film a song is from, when the title says so. */
const film = memo((s: string) => s.match(/\bfrom\s+["“'‘]?([^"”'’)\]]{2,60})/iu)?.[1]?.trim() ?? '');

/** 4 the same title · 3 the same but for a letter · 2 one is a part of the other · 1 perhaps · 0 no */
function sameTitle(a: string, b: string): number {
  const x = parts(a), y = parts(b), p = joined(x.full), q = joined(y.full); if (!p || !q) return 0;
  if (p === q) return 4;
  if (digits(x.full) === digits(y.full)) {
    if (spoken(x.full, y.full)) { const u = coarse(x.full), v = coarse(y.full); if (u.length > 5 && u === v) return 2.5; if (u.length > 3 && (u === v || (u.length > 5 && similar(u, v) >= 0.75))) return 2; }
    const near = Math.min(p.length, q.length) > 4 ? similar(p, q) : 0; if (near >= 0.88) return 3;
    if (near >= 0.7 && p.length > 6 && q.length > 6 && Math.min(p.length, q.length) >= Math.max(p.length, q.length) * 0.75) return 1;
  }
  const xb = [...new Set(x.bits.map(joined))], yb = [...new Set(y.bits.map(joined))], both = xb.filter(k => yb.includes(k));
  if (yb.includes(p) || xb.includes(q)) return 2;
  // Titles of videos name the film and the cast. Sharing those says nothing when each has a name of its own besides.
  return both.some(k => k.length > 3) && both.length === Math.min(xb.length, yb.length) ? 1 : 0;
}
const SPLIT = /\s*(?:,|;|&|\/|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bx\b|\band\b|、|·|•|\(|\))\s*/iu;
const people = memo((s: string) => [...new Set(s.replace(/\s*-\s*Topic$/i, '').replace(/VEVO\b/i, '').split(SPLIT).filter(x => joined(x)))]);
function samePerson(a: string, b: string): boolean {
  const x = joined(a), y = joined(b); if (x === y || (Math.min(x.length, y.length) > 6 && similar(x, y) >= 0.76)) return true;
  if (scriptOf(a) !== scriptOf(b)) { if (!spoken(a, b)) return false; const u = coarse(a), v = coarse(b); return u.length > 3 && v.length > 3 && similar(u, v) >= 0.7; }
  // "Anirudh" and "Anirudh Ravichander"
  const m = sound(a).split(' '), n = sound(b).split(' '), [s, l] = m.length < n.length ? [m, n] : [n, m]; return s.join('').length > 4 && s.every(w => l.includes(w));
}
/** `is`: 2 somebody is on both · 1 can't tell · 0 other people. `odd`: each side also names somebody the other doesn't. */
const samePeople = (a: string, b: string) => pair(`${a}\u0001${b}`);
const pair = memo((ab: string): { is: 0 | 1 | 2; n: number; odd: boolean } => {
  const [a, b] = ab.split('\u0001'), p = people(a), q = people(b); if (!p.length || !q.length) return { is: 1, n: 0, odd: false };
  if (samePerson(a, b)) return { is: 2, n: Math.min(p.length, q.length), odd: false };
  const n = p.filter(x => q.some(y => samePerson(x, y))).length; if (n) return { is: 2, n, odd: n < p.length && n < q.length };
  return { is: scriptOf(a) === scriptOf(b) ? 0 : 1, n: 0, odd: false };
});

/** 3 certain · 2 the right song, maybe another cut of it · 1 only if nothing better can be had · 0 not this song */
export type Trust = 0 | 1 | 2 | 3;
interface Names { t: string; a: string; l?: string; d: number }
function trust(t: TrackInfo, x: Names, slack = 0): [Trust, number] {
  if (kindOf(t.title, t.album) !== kindOf(x.t, x.l)) return [0, 0];
  const dd = t.duration > 0 && x.d > 0 ? Math.max(0, Math.abs(t.duration - x.d) - slack) : null; if (dd !== null && dd > 12) return [0, 0];
  let T = sameTitle(t.title, x.t); const who = samePeople(t.artist, x.a); let A: number = who.is;
  // Video apps put the singer or the film into the title and a channel's name where the artist belongs.
  if (T && A < 2) { const bits = parts(t.title).bits, own = joined(parts(x.t).full); if (bits.some(b => joined(b) !== own && samePeople(b, x.a).is === 2)) A = 2; }
  if (!T) return [0, 0];
  const rank = T * 8 + A * 6 + who.n * 2 - (dd ?? 6) * 3;
  if (A === 2) { if (dd === null) return [T >= 3 ? 2 : T === 2 ? 1 : 0, rank]; /* One composer, two singers: that may be the same film song in two languages. */ if (T >= 2) return [dd <= 3 ? (who.odd ? 2 : 3) : dd <= (T > 2 ? 12 : 6) ? 2 : 0, rank]; return [dd <= 2 ? 2 : 0, rank]; }
  if (dd === null || dd > 2) return [0, 0];
  // Written in letters that can't be compared: 晴天 by Jay Chou and by 周杰倫. The very same name and length will do when there is no other way.
  if (A === 1 && t.artist && x.a && scriptOf(t.artist) !== scriptOf(x.a) && dd <= 1.5 && (T === 2.5 || (T === 4 && scriptOf(t.title) !== 'latin') || joined(parts(x.t).full).length >= 8)) return [1, rank];
  if (T < 4) return [0, 0];
  // The composer on one side, the singer on the other: the film or a long, rare title has to make up for it.
  const place = [t.album ?? '', film(t.title)].filter(s => fold(s).length > 2), there = [x.l ?? '', film(x.t)].filter(s => fold(s).length > 2), own = joined(parts(t.title).full), sameFilm = place.some(p => there.some(q => { const u = joined(cleanTitle(p)), v = joined(cleanTitle(q)); return u !== own && v !== own && (similar(u, v) >= 0.8 || (u.length > 4 && v.length > 4 && (u.startsWith(v) || v.startsWith(u)))); }));
  if (sameFilm) return [2, rank]; const rare = own.length >= 16 && sound(parts(t.title).full).split(' ').length > 2 && dd <= 1;
  return [rare || (A === 1 && own.length >= 8 && !(t.artist && x.a)) ? 1 : 0, rank];
}

/* ---------- the records ---------- */
const bytes = (s?: string | null) => (s ? (/^[\0-\xff]*$/.test(s) ? s.length : s.length * 2) : 0);
const latin = (h: LrcHit) => scriptOf((h.plainLyrics || h.syncedLyrics || h.lyricsfile?.replace(/^[\s\S]*?\nlines:/, '').replace(/\b(?:text|start_ms|end_ms|words)\b/g, '') || '').replace(/\[[\d:.]+\]/g, '').slice(0, 600)) === 'latin';
const cand = (h: LrcHit): Cand => ({ id: h.id, t: h.trackName, a: h.artistName, l: h.albumName ?? '', d: Math.round(h.duration * 10) / 10, y: h.hasWordSync ? 3 : h.syncedLyrics || h.lyricsfile ? 2 : 1, r: latin(h) });
export function describe(k: string, v: Saved | undefined): Rec | undefined {
  if (!v || !(v.text || v.hit)) return; const [t, a, n] = k.split('|'), all = [...(v.hit ? [v.hit] : []), ...(v.more ?? [])];
  return { t: v.title ?? (v.own ? t : v.hit?.trackName) ?? t, a: v.artist ?? (v.own ? a : v.hit?.artistName) ?? a, d: +n * 3 || 0, c: all.map(cand), ...(v.aka?.length ? { n: v.aka } : {}), s: bytes(v.text) + all.reduce((s, h) => s + bytes(h.lyricsfile) + bytes(h.syncedLyrics) + bytes(h.plainLyrics) + 200, 0), f: (v.own ? 1 : 0) | (v.text ? 2 : 0) | (v.offset ? 4 : 0), p: v.pref, at: v.at ?? 0, from: v.from };
}
let recs: Map<string, Rec> | null = null, reading: Promise<Map<string, Rec>> | null = null, heads: Map<string, Set<string>> | null = null, sorting: Promise<Map<string, Set<string>>> | null = null, turn = 0;
const breath = () => new Promise(r => setTimeout(r));
const head = (s: string) => (/^[\p{Script=Latin}\p{N}]/u.test(s) ? s.slice(0, 3) : s.slice(0, 2));
/** The first letters of every word a song may be looked for by. */
const headsOf = (titles: string[]) => { const out = new Set<string>(); for (const t of titles) for (const w of sound(t).split(' ')) if (w) out.add(head(w)); for (const t of titles) { const c = canRomanize(scriptOf(t)) || scriptOf(t) === 'latin' ? coarse(parts(t).full) : ''; if (c) out.add('~' + c.slice(0, 3)); } return out; };
const titlesOf = (k: string, r: Rec) => [k.split('|')[0], r.t, ...r.c.map(c => c.t), ...(r.n ?? []).map(n => n[0])];
const enlist = (to: Map<string, Set<string>>, k: string, r: Rec) => { for (const x of headsOf(titlesOf(k, r))) { let s = to.get(x); if (!s) to.set(x, (s = new Set())); s.add(k); } };

/** Sorts everything by those letters, a few hundred at a time: the stage goes on drawing. Whoever waits for it gets it whole, even if everything is read again meanwhile. */
const sorted = (all: Map<string, Rec>) => (sorting ??= (async () => { const to = (heads = new Map()); let i = 0; for (const [k, r] of [...all]) { if (all.has(k)) enlist(to, k, r); if (++i % 400 === 0) await breath(); } return to; })());

/** Called by `save` inside its own transaction, so a song and its record never part. */
export function note(os: IDBObjectStore, key: string, v: Saved | undefined) {
  const k = key.slice(4), r = describe(k, v); v === undefined ? os.delete('ix:' + k) : os.put(r ?? 0, 'ix:' + k); invalidateLyricsCache(key); if (recs) { r ? recs.set(k, r) : recs.delete(k); if (r && heads) enlist(heads, k, r); }
}
const range = (p: string) => IDBKeyRange.bound(p, p + '\uffff');
const done = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** Everything saved, by key (without "lyr:"). Songs saved by older versions get their record on the way. */
export function shelf(): Promise<Map<string, Rec>> {
  const mine = turn; return (reading ??= (async () => {
    const out = new Map<string, Rec>(), d = await db(); if (d) try {
      const os = d.transaction('kv').objectStore('kv'), [keys, vals, songs] = await Promise.all([done(os.getAllKeys(range('ix:'))), done(os.getAll(range('ix:'))), done(os.getAllKeys(range('lyr:')))]);
      const have = new Set(songs.map(k => String(k).slice(4))); keys.forEach((k, i) => { const id = String(k).slice(3); if (vals[i] && have.has(id)) out.set(id, vals[i] as Rec); });
      const known = new Set(keys.map(k => String(k).slice(3))), old = [...have].filter(k => !known.has(k)); for (let i = 0; i < old.length; i += 250) { const some = old.slice(i, i + 250), want = new Set(some), span = IDBKeyRange.bound('lyr:' + some[0], 'lyr:' + some[some.length - 1]), os = d.transaction('kv', 'readwrite').objectStore('kv'), [ks, vs] = await Promise.all([done(os.getAllKeys(span)), done(os.getAll(span))]); ks.forEach((x, j) => { const k = String(x).slice(4); if (!want.has(k)) return; const r = describe(k, vs[j] as Saved); if (r) out.set(k, r); os.put(r ?? 0, 'ix:' + k); }); await breath(); }
    } catch (e) { console.warn('saved lyrics', e); }
    if (mine === turn) { recs = out; heads = sorting = null; } return out;
  })());
}
/** The other page (app, lock screen) may have saved something: read again when next needed. */
export const refreshShelf = () => { turn++; recs = null; reading = null; heads = sorting = null; invalidateLyricsCache(); };

/** Changes one entry without losing what somebody else writes at the same time. Return undefined to leave it as it is. */
export async function amend(key: string, f: (v: Saved | undefined) => Saved | undefined): Promise<boolean> {
  const d = await db(); if (!d) return false; if (recs === null) await shelf();
  return new Promise(res => { try { let wrote = false; const tx = d.transaction('kv', 'readwrite'), os = tx.objectStore('kv'), r = os.get(key); r.onsuccess = () => { const v = f(r.result as Saved | undefined); if (v) { wrote = true; os.put(v, key); note(os, key, v); } }; tx.oncomplete = () => res(wrote); tx.onerror = tx.onabort = () => { refreshShelf(); res(false); }; } catch { res(false); } });
}
/** Forgets songs, all of them if no keys are given. `keepMine` leaves lyrics picked, pasted or shifted by hand. */
export async function forget(keys?: string[], keepMine = false) {
  const all = await shelf(), gone = (keys ?? [...all.keys()]).filter(k => !(keepMine && all.get(k)?.f)), d = await db(); if (!d) return;
  await new Promise<void>(res => { try { const tx = d.transaction('kv', 'readwrite'), os = tx.objectStore('kv'); for (const k of gone) { os.delete('lyr:' + k); os.delete('ix:' + k); } tx.oncomplete = tx.onerror = tx.onabort = () => res(); } catch { res(); } });
  if (!keys && !keepMine) await new Promise<void>(res => { try { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(range('lyr:')); tx.objectStore('kv').delete(range('ix:')); /* and what they mean */ tx.objectStore('kv').delete(range('gls:')); tx.oncomplete = tx.onerror = tx.onabort = () => res(); } catch { res(); } });
  refreshShelf();
}

/* ---------- finding ---------- */
export interface Near { key: string; id: number; trust: Trust; rec: Rec; /** timed word by word */ words: boolean; /** its length is that of the track; two or three seconds more are another cut, with the words at other times */ exact: boolean; /** saved for a track of this length */ same: boolean }
/** The saved song that is this track, if there is one that can be trusted to be it. */
export async function findSaved(t: TrackInfo, pref: ScriptPref = 'auto'): Promise<Near | null> {
  const all = await shelf(); if (!all.size) return null; const index = await sorted(all), away = (d: number) => (d > 0 && t.duration > 0 ? Math.abs(d - t.duration) : Infinity);
  const pool = new Map<string, number>(), p = parts(t.title), marks = headsOf([p.full, ...p.bits]); for (const x of marks) for (const k of index.get(x) ?? []) pool.set(k, (pool.get(k) ?? 0) + 1);
  let best: Near | null = null, top = -Infinity;
  for (const k of pool.keys()) {
    const r = all.get(k); if (!r) continue; const [kt, ka] = k.split('|'), mine = !!(r.f & BY_HAND);
    const say = (id: number, [tr, rank]: [Trust, number], c?: Cand) => { if (!tr) return; const s = tr * 100 + rank + (c ? c.y * 3 : 6) + (pref !== 'auto' && c && (pref === 'latin') === c.r ? 14 : 0) + (mine ? 20 : 0); if (s > top) { top = s; best = { key: k, id, trust: tr, rec: r, words: c?.y === 3, exact: away(c ? c.d : r.d) <= 1.5, same: away(r.d) <= 3 }; } };
    // Pasted text is timed for the song it was pasted on; its length is known to 1.5 s.
    if (r.f & 2) { say(0, trust(t, { t: r.t, a: r.a, d: r.d }, 1.5)); continue; }
    r.c.forEach((c, i) => {
      say(c.id, trust(t, c), c);
      // The name it was saved under counts too, and so does the length it was played with then. Not for a recording that says it is another kind.
      if (kindOf(c.t, c.l) !== kindOf(r.t)) return; const d = !i && r.d ? (Math.abs(r.d - t.duration) < Math.abs(c.d - t.duration) ? r.d : c.d) : c.d, slack = d === r.d && !i ? 1.5 : 0;
      say(c.id, trust(t, { t: r.t, a: r.a || c.a, l: c.l, d }, slack), c); if (r.a !== ka && samePeople(r.a, ka).is < 2) say(c.id, trust(t, { t: r.t, a: ka, l: c.l, d }, slack), c);
      for (const [nt, na, nl] of r.n ?? []) say(c.id, trust(t, { t: nt, a: na, l: nl ?? c.l, d }, slack), c);
    });
  }
  return best;
}
/** The lyrics of a found entry, ready to show. */
export async function openSaved(n: Near, t: TrackInfo): Promise<{ song: Song; hit?: LrcHit; offset: number } | null> {
  const v = await load<Saved>('lyr:' + n.key); if (!v) return null; const offset = v.offset ?? 0;
  if (v.text) { const song = songFromText(v.text, t); return song && { song, offset }; }
  const hit = [v.hit, ...(v.more ?? [])].find(h => h?.id === n.id) ?? v.hit, song = hit && songFromHit(hit, t); return song ? { song, hit, offset } : null;
}

/* ---------- choosing what to keep ---------- */
/** Leaves out what is there twice: the service sends the same words up to three times. */
export function slim(h: LrcHit): LrcHit {
  const { id, trackName, artistName, albumName, duration, instrumental, hasWordSync } = h, base = { id, trackName, artistName, albumName, duration, instrumental, hasWordSync, plainLyrics: null, syncedLyrics: null, lyricsfile: null };
  const f = rows(h.lyricsfile, IN_FILE), s = rows(h.syncedLyrics, IN_LRC);
  if (f && (f + 1 >= s || (hasWordSync && f * 2 >= s)) && (hasWordSync || !s || /^\s+language:\s*\S/m.test(h.lyricsfile!)) && songFromHit({ ...h, syncedLyrics: null, plainLyrics: null }, { title: 'x', artist: 'x', duration })) return { ...base, lyricsfile: h.lyricsfile };
  if (s && s + 1 >= f) return { ...base, syncedLyrics: h.syncedLyrics };
  return !f && !s ? { ...base, plainLyrics: h.plainLyrics } : h;
}
/** Counting lines instead of reading them: this runs for every answer while the stage draws 120 pictures a second. Stamps without words, which mark a pause, are only in one of the two. */
const IN_FILE = /^ {2}start_ms:/gm, IN_LRC = /^\s*\[\s*\d+\s*:\s*\d+(?:[.:]\d+)?\s*\](?=[^\S\n]*\S)/gm, IN_TEXT = /^[^\S\n]*\S/gm;
const rows = (s: string | null | undefined, re: RegExp) => (s?.match(re) ?? []).length;
/** Synced lyrics that stop after a line or two are damaged; better none than those. */
const whole = (h: LrcHit) => { if (!hasText(h)) return false; const plain = rows(h.plainLyrics, IN_TEXT), n = rows(h.lyricsfile, IN_FILE) || rows(h.syncedLyrics, IN_LRC) || plain; return n > 2 && n * 2 >= plain; };

/**
 * Sorts the service's answers for a song of a list. Without a length nobody knows yet which cut will be played, so one good
 * hit of each length is kept, the most common first. Returns nothing if no answer is surely this song.
 */
export function keepers(hits: { hit: LrcHit; score: number }[], t: TrackInfo, pref: ScriptPref, max = 4): Pick<Saved, 'hit' | 'more' | 'aka'> | null {
  const all = hits.map((x, i) => ({ ...x, i, tr: trust(t, { t: x.hit.trackName, a: x.hit.artistName, l: x.hit.albumName, d: x.hit.duration }) })), good = all.filter(x => whole(x.hit));
  let near = t.artist ? good.filter(x => x.tr[0] > 1) : good.filter(x => sameTitle(t.title, x.hit.trackName) >= 3 && kindOf(t.title) === kindOf(x.hit.trackName, x.hit.albumName));
  if (!near.length && t.artist) near = good.filter(x => x.tr[0]);
  if (!near.length) return null; const groups: (typeof near)[] = [];
  for (const x of near.sort((a, b) => a.hit.duration - b.hit.duration)) { const g = groups[groups.length - 1]; if (g && x.hit.duration - g[g.length - 1].hit.duration <= 1.5 && x.hit.duration - g[0].hit.duration <= 4 && (t.artist || samePeople(x.hit.artistName, g[0].hit.artistName).is === 2)) g.push(x); else groups.push([x]); }
  const right = (h: LrcHit) => pref === 'auto' || (pref === 'latin') === latin(h), /* With the length known the order is that of the player's own search. */ worth = (x: (typeof near)[0]) => (t.duration > 0 ? -x.i : x.score + (x.hit.hasWordSync ? 4 : 0));
  const tops = groups.map(g => { g.sort((a, b) => worth(b) - worth(a)); return { g, n: g.length, best: g[0] }; }).sort((a, b) => (t.duration > 0 ? worth(b.best) - worth(a.best) : 0) || +right(b.best.hit) - +right(a.best.hit) || b.n - a.n || worth(b.best) - worth(a.best));
  // Clips and previews: a lone upload much shorter than the usual cut.
  const main = tops[0].best.hit.duration, pick = tops.filter((x, i) => !i || !(x.best.hit.duration < main * 0.6 && x.n < 3) && x.best.hit.duration > 45).slice(0, max).map(x => x.best.hit), other = tops[0].g.find(x => latin(x.hit) !== latin(pick[0]))?.hit; if (other && pick.length > 1 && pick.length >= max) pick.pop(); if (other) pick.push(other);
  const aka: Alias[] = [], seen = new Set<string>(pick.map(h => joined(cleanTitle(h.trackName)) + '|' + people(h.artistName).map(joined).join())); seen.add(joined(cleanTitle(t.title)) + '|' + people(t.artist).map(joined).join());
  // The same recording under other names, for players that know it by those.
  for (const x of all.filter(x => x.tr[0] && Math.abs(x.hit.duration - pick[0].duration) <= 2)) { const k = joined(cleanTitle(x.hit.trackName)) + '|' + people(x.hit.artistName).map(joined).join(); if (!seen.has(k) && aka.length < 6) { seen.add(k); aka.push([x.hit.trackName, x.hit.artistName]); } }
  // And the films it is said to be from, for players that name the composer where the others name the singer.
  const films = new Map<string, { n: number; x: LrcHit; l: string }>(); for (const { hit: x } of near) { const l = film(x.albumName ?? '') || cleanTitle(x.albumName ?? ''), k = joined(l); if (k.length < 3 || /\b(?:null|unknown|best|hits|top|songs?|essentials?|collection|playlist)\b/i.test(l) || k === joined(cleanTitle(x.trackName)) || samePerson(l, x.artistName)) continue; films.set(k, { n: (films.get(k)?.n ?? 0) + 1, x, l }); }
  for (const { x, l } of [...films.values()].sort((a, b) => b.n - a.n).slice(0, 3)) aka.push([x.trackName, x.artistName, l]);
  return { hit: pick[0], ...(pick.length > 1 ? { more: pick.slice(1) } : {}), ...(aka.length ? { aka } : {}) };
}
/** The service knows the song and says nobody sings in it. */
export const wordless = (hits: { hit: LrcHit }[], t: TrackInfo) => hits.some(({ hit: h }) => h.instrumental && !hasText(h) && trust(t, { t: h.trackName, a: h.artistName, l: h.albumName, d: h.duration })[0] > 1);
