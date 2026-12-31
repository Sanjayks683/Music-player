/** Finds lyrics on LRCLIB (open database, no key, every language) and picks the best match. */
import { parseLrc, parseLyricsfile } from './lrc';
import { romanize } from './romanize';
import { buildSong, titleSong, untimedLines, type RawLine } from './timing';
import { scriptOf } from './text';
import { amend, findSaved, kindOf, note, openSaved, type Alias } from './saved';
import type { Song } from './types';

export interface TrackInfo { title: string; artist: string; album?: string; duration: number }
export interface LrcHit { id: number; trackName: string; artistName: string; albumName: string; duration: number; instrumental: boolean; hasWordSync?: boolean; hasPlainLyrics?: boolean; hasSyncedLyrics?: boolean; hasLyricsfile?: boolean; plainLyrics: string | null; syncedLyrics: string | null; lyricsfile?: string | null }
export type ScriptPref = 'auto' | 'native' | 'latin';

const API = 'https://lrclib.net/api';
const NOISE = /\s*[([{][^)\]}]*\b(?:feat|ft|featuring|with|from|official|video|audio|lyrics?|lyrical|remaster(?:ed)?|version|live|hd|hq|4k|8k|soundtrack|ost|film|movie|visuali[sz]er|mv|m\/v|explicit|clean|deluxe|edit|mix|remix|bonus|full song|teaser|slowed|reverb|prod\.?|punjabi|latest|new)\b[^)\]}]*[)\]}]/giu;
const TAIL = /\s+[-–—]\s+(?:from\b.*|(?:\d{4}\s+)?remaster(?:ed)?.*|live\b.*|single\b.*|radio edit.*|.*\bversion|bonus track.*|official\b.*|lyrical?\b.*|.*\bsoundtrack.*|.*\bpunjabi.*)$/iu;

export const cleanTitle = (s: string) => {
  const c = s.replace(NOISE, '').replace(TAIL, '').replace(/\s+(?:feat|ft)\.?\s.*$/iu, '').replace(/\s*[|｜].*$/u, '').replace(/(?:\s+official)?(?:\s+(?:music|lyric(?:al)?|full))?\s+(?:video|audio)(?:\s+song)?\s*$/iu, '').trim();
  return c || s.trim();
};
export const firstArtist = (s: string) => s.replace(/\s*-\s*Topic$/i, '').split(/\s*(?:,|;|&|\/|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bx\b|×|、|·|•)\s*/iu)[0].trim() || s.trim();

export const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}+/gu, m => (/[\u0300-\u036f]/.test(m) ? '' : m)).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const compact = (s: string) => fold(s).replace(/ /g, '');
/** 0..1 similarity from shared character pairs; works for any script. */
export function similar(a: string, b: string): number {
  const x = fold(a), y = fold(b); if (!x || !y) return 0; if (x === y) return 1;
  const cx = x.replace(/ /g, ''), cy = y.replace(/ /g, '');
  if (cx && cx === cy) return 0.98;
  const grams = (s: string) => { const m = new Map<string, number>(); const c = [...s]; if (c.length === 1) m.set(c[0], 1); for (let i = 0; i < c.length - 1; i++) { const g = c[i] + c[i + 1]; m.set(g, (m.get(g) ?? 0) + 1); } return m; };
  const p = grams(cx), q = grams(cy); let hit = 0, n = 0;
  for (const [g, k] of p) { hit += Math.min(k, q.get(g) ?? 0); n += k; } for (const k of q.values()) n += k;
  const dice = (2 * hit) / (n || 1);
  return Math.max(dice, x.length > 3 && y.length > 3 && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)) ? 0.85 : 0);
}
function romanTitle(s: string): string | null {
  const out: string[] = [];
  for (const w of s.trim().split(/\s+/u)) { if (!w) continue; const sc = scriptOf(w); if (sc === 'latin' || sc === 'other') { out.push(w); continue; } const r = romanize(w, sc); if (!r) return null; out.push(r); }
  return out.length ? out.join(' ') : null;
}

const hasBody = (h: LrcHit) => !!(h.syncedLyrics?.trim() || h.plainLyrics?.trim() || (h.lyricsfile && !/^lines:\s*\[\s*\]\s*$/m.test(h.lyricsfile)));
/** Some entries are empty shells wrongly marked instrumental (common under film composers' names). */
export const hasText = (h: LrcHit) => hasBody(h) || !!(h.hasSyncedLyrics || h.hasPlainLyrics || h.hasLyricsfile);

export function scoreHit(h: LrcHit, t: TrackInfo, pref: ScriptPref = 'auto'): number {
  if (kindOf(t.title, t.album) !== kindOf(h.trackName, h.albumName)) return -Infinity;
  const ch = cleanTitle(h.trackName), ct = cleanTitle(t.title);
  const title = Math.max(similar(ch, ct), similar(h.trackName, t.title), similar(compact(ch), compact(ct)));
  const arts = t.artist.split(/\s*(?:,|;|&|\/|×|、|·|•)\s*/u).filter(Boolean);
  const hArts = h.artistName.split(/\s*(?:,|;|&|\/|×|、|·|•)\s*/u).filter(Boolean);
  let artist = Math.max(similar(h.artistName, t.artist), ...arts.map(a => similar(h.artistName, a)), ...hArts.flatMap(ha => arts.map(a => similar(ha, a))), 0);
  if (scriptOf(h.artistName) !== scriptOf(t.artist)) {
    const rhA = romanTitle(firstArtist(h.artistName)), rtA = romanTitle(firstArtist(t.artist));
    if (rhA && rtA) artist = Math.max(artist, similar(rhA, rtA));
  }
  const dd = t.duration > 0 ? Math.abs(h.duration - t.duration) : 3;
  // Titles in different scripts: romanize and compare phonetically when possible; only lean on artist+exact length for scripts that cannot be romanized (e.g. Hanzi).
  const cross = scriptOf(ch) !== scriptOf(ct);
  let titleOk = title;
  if (cross) {
    const rh = romanTitle(ch), rt = romanTitle(ct);
    titleOk = rh && rt ? Math.max(title, similar(rh, rt)) : Math.max(title, artist > 0.7 && dd <= 1.5 ? 0.55 : 0);
  }
  let s = titleOk * 40 + artist * 28;
  // Singles vs music-video/album masters (especially Punjabi/Hindi releases) often differ by 3–10s.
  const strongPair = titleOk >= 0.84 && artist >= 0.7;
  s += dd <= 1.5 ? 28 : dd <= 3 ? 20 : dd <= 6 ? (strongPair ? 14 : 8) : dd <= 10 ? (strongPair ? 6 : -4) : dd <= 12 ? -6 : dd <= 25 ? -22 : -44;
  if (t.album && h.albumName && similar(cleanTitle(h.albumName), cleanTitle(t.album)) >= 0.72) s += 6;
  if (!hasText(h)) s -= 45; else { if (h.hasWordSync) s += 6; if (h.syncedLyrics || h.lyricsfile || h.hasSyncedLyrics || h.hasLyricsfile) s += 12; else s -= 24; }
  if (titleOk < 0.35) s -= 40; if (artist < 0.2) s -= !(t.duration > 0) ? 36 : dd > 3 ? 36 : 26;
  if (pref !== 'auto') { const latin = scriptOf((h.plainLyrics ?? h.syncedLyrics ?? '').replace(/\[[\d:.]+\]/g, '').slice(0, 600)) === 'latin'; s += (pref === 'latin') === latin ? 14 : 0; }
  return s;
}
export const ACCEPT = 58;

let retryAfter = 0;
/** One question to the service. Gives up quickly so slow endpoints never freeze song transitions. */
export async function ask<T>(path: string, params: Record<string, string>, signal?: AbortSignal, limit = 5500): Promise<{ status: number; data: T | null; /** seconds the service wants to be left alone */ rest: number }> {
  signal?.throwIfAborted();
  const remaining = Math.ceil((retryAfter - Date.now()) / 1000);
  if (remaining > 0) return { status: 429, data: null, rest: remaining };
  const c = new AbortController(), stop = () => c.abort(signal!.reason), t = setTimeout(() => c.abort(new Error('no answer')), limit); signal?.addEventListener('abort', stop);
  const qs = new URLSearchParams(params).toString();
  try {
    const r = await fetch(`${API}/${path}${qs ? `?${qs}` : ''}`, { signal: c.signal });
    const header = r.headers.get('retry-after')?.trim() ?? '';
    let rest = 0;
    if (r.status === 429 || r.status === 503) {
      rest = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now()) / 1000);
      if (!Number.isFinite(rest) || rest <= 0) rest = r.status === 429 ? 30 : 0;
      retryAfter = Math.max(retryAfter, Date.now() + rest * 1000);
    }
    return { status: r.status, data: r.ok ? ((await r.json()) as T) : null, rest };
  } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
}
async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T | null> {
  // "Online" can be wrong, "offline" is not.
  if (globalThis.navigator?.onLine === false) throw new Error('offline');
  for (let tryNo = 0; tryNo < 2; tryNo++) {
    try {
      const r = await ask<T>(path, params, signal, 3500);
      if (r.data !== null || r.status === 404) return r.data;
      if (r.rest > 0) break;
      if (r.status < 500) return null;
    } catch (e) { if (signal?.aborted) throw e; if (tryNo === 1) throw e; }
    await new Promise(r => setTimeout(r, 120 * 2 ** tryNo));
  }
  throw new Error('lyrics service unavailable');
}

/** Fetches the full record (including word-sync lyricsfile YAML) for a lightweight v2/search stub. */
export async function hydrateHit(h: LrcHit, signal?: AbortSignal, fetcher: typeof get = get): Promise<LrcHit> {
  if (hasBody(h) || h.instrumental || !h.id) return h;
  const full = await fetcher<LrcHit>(`get/${h.id}`, {}, signal).catch(() => null);
  return full?.id ? { ...h, ...full } : h;
}

/** Every plausible match, best first. Used by automatic lookup and the "choose lyrics" sheet. */
export async function findLyrics(t: TrackInfo, pref: ScriptPref = 'auto', signal?: AbortSignal, fetcher: typeof get = get, onFast?: (hits: { hit: LrcHit; score: number }[]) => void): Promise<{ hit: LrcHit; score: number }[]> {
  const title = cleanTitle(t.title), artist = firstArtist(t.artist), seen = new Map<number, LrcHit>();
  const hydrated = new Set<number>(), hydrating: Promise<void>[] = [];
  const sub = onFast && fetcher === get ? new AbortController() : null;
  const onAbort = () => sub?.abort(signal?.reason);
  if (sub && signal) { if (signal.aborted) sub.abort(signal.reason); else signal.addEventListener('abort', onAbort, { once: true }); }
  const askSig = sub ? sub.signal : signal;
  let emittedFast = false, cutTimer = 0 as ReturnType<typeof setTimeout> | 0;
  const add = (hs: LrcHit[] | LrcHit | null) => {
    for (const h of Array.isArray(hs) ? hs : hs ? [hs] : []) if (h?.id) {
      const prev = seen.get(h.id);
      // Keep an already-hydrated body record if v2/search also returns the same id as a stub.
      seen.set(h.id, prev && hasBody(prev) && !hasBody(h) ? { ...h, ...prev } : prev ? { ...prev, ...h } : h);
    }
  };
  const rank = (info = t) => [...seen.values()].map(hit => ({ hit, score: scoreHit(hit, info, pref) })).sort((a, b) => b.score - a.score);
  const strongSynced = (r: { hit: LrcHit; score: number }[]) => !!(r.length && r[0].score >= 86 && hasBody(r[0].hit) && !!(r[0].hit.syncedLyrics?.trim() || r[0].hit.lyricsfile));
  const maybeEmit = () => {
    if (!onFast) return;
    const r = rank();
    if (!emittedFast && r.length && r[0].score >= ACCEPT && hasBody(r[0].hit)) { emittedFast = true; onFast(r); }
    // Once a strong synced hit arrives, give straggling first-wave endpoints (e.g. slow v2/search) a brief grace window for word-sync.
    if (sub && !cutTimer && strongSynced(r)) cutTimer = setTimeout(() => sub.abort(new Error('fast-hit')), 650);
  };
  const hydrateEarly = () => {
    const stubs = rank().filter(x => x.score >= ACCEPT && !hasBody(x.hit) && !x.hit.instrumental && !hydrated.has(x.hit.id)).slice(0, 2);
    for (const { hit } of stubs) {
      hydrated.add(hit.id);
      hydrating.push(hydrateHit(hit, signal, fetcher).then(full => { add(full); maybeEmit(); }));
    }
  };
  try {
    const first: Promise<LrcHit[] | null>[] = [
      fetcher<LrcHit[]>('v2/search', { track_name: title, artist_name: artist }, askSig).then(v => { add(v); maybeEmit(); hydrateEarly(); return v; }),
      fetcher<LrcHit[]>('search', { track_name: title, artist_name: artist }, askSig).then(v => { add(v); maybeEmit(); return v; }),
    ];
    if (t.duration > 0 && t.artist) first.push(fetcher<LrcHit>('get', { track_name: t.title, artist_name: t.artist, album_name: t.album ?? '', duration: String(Math.round(t.duration)) }, askSig).then(h => { const arr = h ? [h] : []; add(arr); maybeEmit(); return arr; }));
    const res = await Promise.allSettled(first);
    if (cutTimer) { clearTimeout(cutTimer); cutTimer = 0; }
    if (res.every(r => r.status === 'rejected') && !seen.size) throw (res[0] as PromiseRejectedResult).reason;
    if (hydrating.length) await Promise.allSettled(hydrating);
    let best = rank();
    // Skip secondary searches completely once we already have a strong synced body match.
    if (!strongSynced(best)) {
      // Film & Punjabi songs list composer/featured singers in varying order: ask for each artist separately.
      const others = [...new Set(t.artist.split(/\s*(?:,|;|&|\/|×|、|·|•)\s*/u).map(firstArtist))].filter(a => a && a !== artist).slice(0, 3);
      if (others.length && (!best.length || best[0].score < 88 || !hasBody(best[0].hit))) {
        (await Promise.allSettled(others.map(a => fetcher<LrcHit[]>('search', { track_name: title, artist_name: a }, signal)))).forEach(r => r.status === 'fulfilled' && add(r.value));
        best = rank();
        maybeEmit();
      }
      if (!best.length || best[0].score < ACCEPT + 14) {
        const qRes = await Promise.allSettled([
          fetcher<LrcHit[]>('search', { q: `${title} ${artist}`.trim() }, signal),
          fetcher<LrcHit[]>('search', { track_name: title }, signal),
        ]);
        qRes.forEach(r => r.status === 'fulfilled' && add(r.value));
        best = rank();
        maybeEmit();
      }
      // Retry once with spaces collapsed in the artist (e.g. "Sidhu Moose Wala" vs "Moosewala") if still unmatched.
      if ((!best.length || best[0].score < ACCEPT) && /\s/.test(artist)) {
        const tight = await fetcher<LrcHit[]>('search', { q: `${title} ${artist.replace(/\s+/g, '')}` }, signal).catch(() => null);
        if (tight) { add(tight); best = rank(); maybeEmit(); }
      }
      // Video apps report "Artist - Song" as the title and a channel as the artist.
      const m = cleanTitle(t.title).match(/^(.{2,}?)\s+[-–—:]\s+(.{2,})$/u);
      if (m && (!best.length || best[0].score < ACCEPT)) for (const [a, s] of [[m[1], m[2]], [m[2], m[1]]]) {
        const info = { ...t, title: s, artist: a };
        add(await fetcher<LrcHit[]>('search', { track_name: cleanTitle(s), artist_name: firstArtist(a) }, signal));
        const r = rank(info); if (r.length && r[0].score >= ACCEPT) return r;
      }
    }
    // Hydrate any remaining top v2 word-sync stubs discovered during fallback searches.
    const stubs = best.filter(x => x.score >= ACCEPT && !hasBody(x.hit) && !x.hit.instrumental && !hydrated.has(x.hit.id)).slice(0, 2);
    if (stubs.length) {
      const filled = await Promise.all(stubs.map(x => hydrateHit(x.hit, signal, fetcher)));
      add(filled);
      best = rank();
    }
    return best;
  } finally {
    if (cutTimer) clearTimeout(cutTimer);
    if (sub && signal) signal.removeEventListener('abort', onAbort);
  }
}

/** Quick deduplicated track catalog search over LRCLIB (already whitelisted, zero login/keys) for the Spotify search bar. */
export async function searchCatalog(query: string, signal?: AbortSignal, limit = 16): Promise<LrcHit[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await ask<LrcHit[]>('search', { q }, signal, 8e3);
  if (!Array.isArray(res.data)) return [];
  const byTrack = new Map<string, LrcHit>();
  for (const h of res.data) {
    if (!h?.id || !h.trackName?.trim()) continue;
    const key = `${fold(cleanTitle(h.trackName))}|${fold(firstArtist(h.artistName || ''))}`;
    const prev = byTrack.get(key);
    const rank = (x: LrcHit) => (x.hasWordSync ? 4 : 0) + (x.syncedLyrics || x.hasSyncedLyrics || x.hasLyricsfile ? 2 : 0) + (x.plainLyrics || x.hasPlainLyrics ? 1 : 0);
    if (!prev || rank(h) > rank(prev)) byTrack.set(key, h);
  }
  return [...byTrack.values()]
    .sort((a, b) => Number(!!(b.syncedLyrics || b.hasSyncedLyrics || b.hasLyricsfile)) - Number(!!(a.syncedLyrics || a.hasSyncedLyrics || a.hasLyricsfile)))
    .slice(0, limit);
}

/** A damaged entry counts as no match, so the next best one gets its turn. */
export function songFromHit(h: LrcHit, t: TrackInfo): Song | null { try { return songOf(h, t); } catch (e) { console.warn('unreadable lyrics', h.id, e); return null; } }
function songOf(h: LrcHit, t: TrackInfo): Song | null {
  const base = { id: `lrclib:${h.id}`, title: t.title, artist: t.artist, album: t.album, duration: t.duration || h.duration };
  const lf = h.lyricsfile ? parseLyricsfile(h.lyricsfile) : null;
  if (lf) {
    const song = buildSong({ ...base, lang: lf.lang, lines: lf.lines, sync: lf.word ? 'word' : 'line' });
    if (song.lines.length) return song;
  }
  if (h.syncedLyrics) {
    const lrc = parseLrc(h.syncedLyrics);
    const song = buildSong({ ...base, lines: lrc.lines, sync: lrc.word ? 'word' : 'line' });
    if (song.lines.length) return song;
  }
  if (!h.plainLyrics) return null;
  const song = buildSong({ ...base, lines: untimedLines(h.plainLyrics, base.duration || 200), sync: 'none' });
  return song.lines.length ? song : null;
}

/** Song from text the person pasted or imported: LRC if stamped, otherwise spread evenly. */
export function songFromText(text: string, t: TrackInfo): Song | null {
  const p = parseLrc(text), lines: RawLine[] = p.lines.length ? p.lines : untimedLines(text, t.duration || 200);
  if (!lines.length) return null;
  const song = buildSong({ id: 'local', ...t, lines, sync: p.lines.length ? (p.word ? 'word' : 'line') : 'none' });
  return song.lines.length ? song : null;
}

export const fallbackSong = (t: TrackInfo) => titleSong(cleanTitle(t.title), t.artist.replace(/\s*-\s*Topic$/i, ''), t.duration, t.album);

/* ---------- small persistent store ---------- */
let dbp: Promise<IDBDatabase | null> | undefined;
export const db = () => (dbp ??= new Promise(res => { try { const r = indexedDB.open('afterglow', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } }));
export async function load<T>(k: string): Promise<T | undefined> { const d = await db(); if (!d) return; return new Promise(res => { try { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result as T); r.onerror = () => res(undefined); } catch { res(undefined); } }); }
export async function save(k: string, v: unknown): Promise<void> { const d = await db(); if (!d) return; await new Promise<void>(res => { try { const tx = d.transaction('kv', 'readwrite'), os = tx.objectStore('kv'); v === undefined ? os.delete(k) : os.put(v, k); if (k.startsWith('lyr:')) note(os, k, v as Saved | undefined); tx.oncomplete = tx.onerror = tx.onabort = () => res(); } catch { res(); } }); }

export function trackKey(t: TrackInfo) {
  const base = `${fold(cleanTitle(t.title))}|${fold(firstArtist(t.artist))}|${Math.round((t.duration || 0) / 3)}`;
  const kind = kindOf(t.title, t.album);
  return kind ? `${base}|${kind}` : base;
}
export interface Saved { hit?: LrcHit; text?: string; offset?: number; none?: number; /** script preference it was found with */ pref?: ScriptPref; /** picked by hand */ own?: boolean;
  /** Saved ahead of time: other cuts of the song, best first, for when the length was not known. */ more?: LrcHit[]; /** other names of the recording: title, artist */ aka?: Alias[];
  /** as the list or the player named it */ title?: string; artist?: string; /** when it was saved */ at?: number; from?: 'list' | 'tablet' | 'next' }
export interface Found { song: Song; offset: number; status: 'found' | 'none' | 'offline' | 'instrumental'; hit?: LrcHit }

const MEM_CAP = 120;
const memCache = new Map<string, Found>();
function rememberLyrics(k: string, f: Found) {
  if (f.status !== 'found' && f.status !== 'instrumental') return;
  if (memCache.has(k)) memCache.delete(k);
  else if (memCache.size >= MEM_CAP) memCache.delete(memCache.keys().next().value!);
  memCache.set(k, f);
}
export function invalidateLyricsCache(lyrKey?: string) {
  if (!lyrKey) { memCache.clear(); return; }
  const prefix = `${lyrKey}|`;
  for (const k of [...memCache.keys()]) if (k.startsWith(prefix)) memCache.delete(k);
}

/**
 * Cached lookup. `status` tells the UI exactly what happened. Songs saved under another name or for another length are found
 * too: at once if it is surely the same recording, otherwise as a first answer (`early`) while the service is asked.
 * `fresh` asks the service whatever is saved, and forgets that once there is an answer.
 */
export async function lyricsFor(t: TrackInfo, pref: ScriptPref, signal?: AbortSignal, o: { early?: (r: Found) => void; fresh?: boolean } = {}): Promise<Found> {
  const key = 'lyr:' + trackKey(t), cacheKey = `${key}|${pref}`;
  if (!o.fresh) {
    const hot = memCache.get(cacheKey);
    if (hot) {
      memCache.delete(cacheKey);
      memCache.set(cacheKey, hot);
      return { ...hot };
    }
  }
  const was = await load<Saved>(key), saved = o.fresh && was ? { offset: was.offset } as Saved : was, offset = saved?.offset ?? 0;
  if (saved?.text) { const s = songFromText(saved.text, t); if (s) { const r: Found = { song: s, offset, status: 'found' }; rememberLyrics(cacheKey, r); return r; } }
  if (saved?.hit && (saved.own || (saved.pref ?? 'auto') === pref)) { const s = songFromHit(saved.hit, t); if (s) { const r: Found = { song: s, offset, status: 'found', hit: saved.hit }; rememberLyrics(cacheKey, r); return r; } }
  // A shift belongs to the length it was made at: the video may start later than the album version.
  const near = await findSaved(t, pref).catch(() => null), other = near && await openSaved(near, t); let spare: Found | null = other ? { ...other, offset: saved?.offset ?? (near!.same ? other.offset : 0), status: 'found' } : null;
  // Surely this recording, to the second. Word by word is the best there is; anything less the service may have better by now.
  const mine = !!spare && !!(near!.rec.f & 3), sure = !!spare && !o.fresh && near!.trust === 3 && (mine ? near!.same : near!.exact && (near!.rec.p ?? 'auto') === pref); if (sure && (mine || near!.words)) { rememberLyrics(cacheKey, spare!); return spare!; }
  // Saved after the service last said no: that answer is out of date.
  const newer = spare && near!.trust > 1 && near!.rec.at > (saved?.none ?? 0);
  if (saved?.none && !newer && Date.now() - saved.none < 20 * 60e3) return { song: fallbackSong(t), offset, status: 'none' };
  // The right song in the other script beats no song.
  if (!spare && saved?.hit) { const s = songFromHit(saved.hit, t); if (s) spare = { song: s, offset, status: 'found', hit: saved.hit }; }
  const sound = !!spare && !o.fresh && (!near || near.trust > 1); if (sound) { signal?.throwIfAborted(); o.early?.(spare!); }
  /** Puts down what the service said. A shift, or lyrics given by hand, may have come in while it was asked, from this page or the other one: gives those back if there are any. */
  const hand = (v?: Saved) => v?.text ?? (v?.own ? v.hit?.id : undefined), put = async (x: Saved, shift = 0): Promise<{ offset: number; given: Found | null }> => {
    const at = { now: was, given: false }; await amend(key, v => { at.now = v; at.given = hand(v) !== undefined && hand(v) !== hand(was); return at.given ? undefined : { ...(o.fresh ? {} : v), offset: v?.offset ?? (shift || undefined), none: undefined, ...x }; });
    const v = at.now, offset = v?.offset ?? shift, song = !at.given ? null : v!.text ? songFromText(v!.text, t) : songFromHit(v!.hit!, t); return { offset, given: song && { song, offset, status: 'found', hit: v!.text ? undefined : v!.hit } };
  };
  try {
    let sentEarly = !!sound;
    const all = await findLyrics(t, pref, signal, get, fastHits => {
      if (sentEarly || !o.early || signal?.aborted) return;
      for (const { hit } of fastHits.filter(x => x.score >= ACCEPT).slice(0, 3)) {
        const s = songFromHit(hit, t);
        if (s) { sentEarly = true; o.early({ song: s, offset, status: 'found', hit }); break; }
      }
    });
    for (const { hit } of all.filter(x => x.score >= ACCEPT).slice(0, 5)) { const song = songFromHit(hit, t); if (song) { signal?.throwIfAborted(); /* No better than what is on stage already: leave that there. */ const stay = sure && spare!.hit && spare!.song.sync === 'line' && song.sync !== 'word', now = stay ? spare! : { song, hit, offset: 0 }, { offset, given } = await put({ hit: now.hit, pref, at: Date.now() }, now.offset); const res: Found = given ?? { song: now.song, offset, status: 'found', hit: now.hit }; rememberLyrics(cacheKey, res); return res; } }
    if (all.some(x => x.hit.instrumental && x.score >= ACCEPT - 45)) { const res: Found = { song: fallbackSong(t), offset, status: 'instrumental' }; rememberLyrics(cacheKey, res); return res; }
    if (sound) { rememberLyrics(cacheKey, spare!); return spare!; }
    // Nothing to put in the place of what somebody typed in or picked.
    if (o.fresh && was && hand(was) !== undefined) { const s = was.text ? songFromText(was.text, t) : songFromHit(was.hit!, t); if (s) return { song: s, offset, status: 'found', hit: was.text ? undefined : was.hit }; }
    signal?.throwIfAborted(); const { given } = await put({ none: Date.now() }); return given ?? { song: fallbackSong(t), offset, status: 'none' };
  } catch (e) {
    if (signal?.aborted) throw e; const s = o.fresh && was && (was.text ? songFromText(was.text, t) : was.hit && songFromHit(was.hit, t)); if (s) return { song: s, offset, status: 'found', hit: was.text ? undefined : was.hit };
    return spare ?? { song: fallbackSong(t), offset, status: 'offline' };
  }
}
