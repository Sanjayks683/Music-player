/** Saves lyrics before they are needed: the songs coming up, the songs on the tablet, and lists the person brings. */
import { ACCEPT, ask, findLyrics, load, save, trackKey, type Saved, type ScriptPref, type TrackInfo } from '../core/lyrics';
import { amend, findSaved, forget, keepers, refreshShelf, shelf, slim, wordless, type Rec } from '../core/saved';
import type { Listed } from '../core/songlist';
import type { Player } from './player';
import { store } from './settings';
import type { Queued } from './source';

/** What became of a song: already there, saved now, sung by nobody, or not to be found. */
export type Outcome = 'had' | 'found' | 'silent' | 'none';
/** A list being worked through. The songs themselves are kept apart, so that progress is quick to write. */
export interface Batch { id: string; name: string; from: 'list' | 'tablet'; at: number; n: number; /** next one to do */ i: number; found: number; had: number; silent: number; none: number[]; paused: boolean; /** lines read "title, artist" turned out right more often */ flip: number }
export type Doing = 'idle' | 'working' | /** the service wants a rest */ 'resting' | 'offline' | /** no room left on the tablet */ 'full';
/** The service asked for a rest or could not answer, or there is nowhere to put the song. */
export class Trouble extends Error { constructor(readonly kind: 'resting' | 'offline' | 'full', readonly rest = 0) { super(kind); } }
type Fetcher = Parameters<typeof findLyrics>[3] & {};

const PAUSE = 1100, GAP = 350, MAX_REST = 600e3, RECENT = 6 * 3600e3;
/** Lets the stage draw between two pieces of work. */
const breath = () => new Promise(r => setTimeout(r));
const key = (t: TrackInfo) => 'lyr:' + trackKey(t);
/** Until when the service wants to be left alone. Shared by the app and the lock screen, and kept when they are closed. */
const rested = (set?: number) => { try { if (set) localStorage.setItem('afterglow.rest', String(set)); return Math.min(+(localStorage.getItem('afterglow.rest') ?? 0) || 0, Date.now() + MAX_REST); } catch { return 0; } };

/** Looks up one song and saves it. Tries both readings of a line; `flip` above 0 starts with the second. Throws Trouble if the service can't say. */
export async function saveSong(s: Listed, o: { pref: ScriptPref; from: NonNullable<Saved['from']>; fetcher: Fetcher; signal?: AbortSignal; flip?: number }): Promise<{ as: Outcome; alt: boolean; asked: boolean }> {
  const ways = [{ title: s.title, artist: s.artist }, ...(s.alt ? [s.alt] : [])].map((x, i) => ({ t: { ...x, album: s.album, duration: s.duration } as TrackInfo, alt: i > 0 })); if ((o.flip ?? 0) > 0) ways.reverse();
  const all = await shelf(); let asked = false, silent = false;
  for (const { t, alt } of ways) { const own = all.get(key(t).slice(4)); if (own && ((own.f & 3) || (own.p ?? 'auto') === o.pref)) return { as: 'had', alt, asked }; if (!t.artist && ways.length > 1) continue; const n = await findSaved(t, o.pref); if (n && (t.duration > 0 ? n.trust === 3 && (n.exact || (n.same && n.rec.f & 3)) : n.trust > 1) && ((n.rec.f & 3) || (n.rec.p ?? 'auto') === o.pref)) return { as: 'had', alt, asked }; }
  const main = key({ title: s.title, artist: s.artist, duration: s.duration }), old = await load<Saved>(main); if (old?.none && Date.now() - old.none < RECENT) return { as: 'none', alt: false, asked };
  const heard = new Map<string, unknown>();
  for (const { t, alt } of ways) {
    let trouble: unknown; const hits = await findLyrics(t, o.pref, o.signal, (async (p, q, sig) => {
      // Two questions that can be spared: for the title alone, which finds nothing that could be trusted without a length, and for the same words in another order.
      if (t.artist && !t.duration && q.track_name && !q.artist_name && !q.q) return []; const words = q.q?.toLowerCase().split(/\s+/).sort().join(' '); if (words && heard.has(words)) return heard.get(words);
      try { const r = await o.fetcher(p, q, sig); if (words) heard.set(words, r); return r; } catch (e) { trouble = e; throw e; } }) as Fetcher); asked = true; o.signal?.throwIfAborted();
    // With its length known, a song gets the same lyrics it would get when it plays.
    const kept = keepers(hits, t, o.pref, t.duration > 0 ? (o.from === 'list' ? 2 : 1) : t.artist ? 4 : 7) ?? (t.duration > 0 && hits[0]?.score >= ACCEPT ? { hit: hits[0].hit } : null);
    if (kept) { let mine = false; for (const h of [kept, ...(kept.more ?? []).map((_, i) => i)]) { await breath(); if (typeof h === 'number') kept.more![h] = slim(kept.more![h]); else kept.hit = slim(kept.hit!); } const ok = await amend(key(t), v => ((mine = !!(v?.text || v?.own)) ? undefined : { ...v, none: undefined, more: undefined, aka: undefined, ...kept, pref: o.pref, title: t.title, artist: t.artist, at: Date.now(), from: o.from })); if (!ok && !mine) throw new Trouble('full'); return { as: 'found', alt, asked }; }
    if (trouble) throw trouble; silent ||= wordless(hits, t);
  }
  if (!silent && asked) await amend(main, v => (v?.hit || v?.text ? undefined : { ...v, none: Date.now() }));
  return { as: silent ? 'silent' : 'none', alt: false, asked };
}

export class Offline extends EventTarget {
  batches: Batch[] = []; doing: Doing = 'idle'; /** the song being looked up */ now: { title: string; artist: string } | null = null; /** when a rest is over */ until = 0;
  /** Songs the player says come next, and what is known about each. */
  coming: { s: Listed; as?: Outcome }[] = []; /** the player has said something about what comes next */ told = false;
  /** Kept here so that closing the settings loses nothing. */
  draft = ''; brought: { text: string; name: string } | null = null; /** the browser promised not to clear it */ safe: boolean | null = null;
  private lists = new Map<string, Listed[]>(); private shown: boolean; private stop: AbortController | null = null; private wake: (() => void) | null = null; private line: Promise<unknown> = Promise.resolve(); private lastAsk = 0; private said = 0; private sayT = 0; private ready: Promise<void> | null = null; private wrote = 0; private comingFromSpotify = false;
  constructor(protected p: Player) {
    super(); this.shown = !(globalThis as { AfterglowNative?: unknown }).AfterglowNative; if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => this.visible(this.shown)); addEventListener('online', () => { if (this.doing === 'offline') this.wake?.(); }); setTimeout(() => void this.look(), 1500);
  }
  private say(now = false) { const f = () => { this.sayT = 0; this.said = Date.now(); this.dispatchEvent(new Event('change')); }; if (now || Date.now() - this.said > 250) { clearTimeout(this.sayT); f(); } else this.sayT ||= setTimeout(f, 250) as unknown as number; }

  /* ---------- what comes in ---------- */
  /** The player told us what comes next. */
  queue(tracks: Queued[], fromSpotify = false) {
    if (!fromSpotify && !tracks.length && this.comingFromSpotify) return;
    if (fromSpotify) this.comingFromSpotify = tracks.length > 0;
    this.told = tracks.length > 0; const was = new Map(this.coming.map(c => [trackKey(c.s), c]));
    // A name without an artist is a radio station or a talk, unless the name holds both.
    const next = tracks.filter(t => t.title?.trim() && (t.artist?.trim() || /\S\s+[-–—]\s+\S/.test(t.title)) && !(t.duration > 1200)).slice(0, 30).map(t => { const s = { title: t.title, artist: t.artist ?? '', duration: t.duration > 0 ? t.duration : 0 }; return was.get(trackKey(s)) ?? { s }; });
    if (next.length === this.coming.length && next.every((c, i) => trackKey(c.s) === trackKey(this.coming[i].s))) return;
    this.coming = next; this.say(); void this.look();
  }
  /** Text or a list file shared from another app: shown for the person to confirm, never started by itself. */
  shared(text: string, name: string) { this.brought = { text, name }; this.dispatchEvent(new Event('brought')); this.say(true); }
  visible(on: boolean) { this.shown = on; if (this.up) { refreshShelf(); this.ready = null; void this.look(); } else this.stop?.abort(); }
  private get up() { return this.shown && !(typeof document !== 'undefined' && document.hidden); }
  /** The settings changed. */
  changed() { this.say(true); void this.look(); }

  /* ---------- lists ---------- */
  private open() { return (this.ready ??= (async () => { const b = (await load<Batch[]>('jobs')) ?? [], ids = new Set(b.map(x => x.id)); this.batches = b; for (const k of [...this.lists.keys()]) if (!ids.has(k)) this.lists.delete(k); this.safe ??= (await globalThis.navigator?.storage?.persisted?.().catch(() => false)) ?? null; this.say(); })()); }
  private async songs(b: Batch) { let l = this.lists.get(b.id); if (!l) this.lists.set(b.id, (l = (await load<Listed[]>('job:' + b.id)) ?? [])); return l; }
  private keep() { this.wrote = Date.now(); return save('jobs', this.batches); }
  /** Starts saving a list. A new scan of the tablet takes the place of the old one. */
  async add(name: string, songs: Listed[], from: Batch['from'] = 'list') {
    if (!songs.length) return; await this.open(); void globalThis.navigator?.storage?.persist?.().then(ok => { this.safe = ok; this.say(); }, () => {});
    const b: Batch = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, from, at: Date.now(), n: songs.length, i: 0, found: 0, had: 0, silent: 0, none: [], paused: false, flip: 0 };
    if (from === 'tablet') for (const x of this.batches.filter(x => x.from === 'tablet')) void this.drop(x.id); this.lists.set(b.id, songs); await save('job:' + b.id, songs); this.batches = [b, ...this.batches]; await this.keep(); this.say(true); void this.look();
  }
  pause(id: string, on: boolean) { const b = this.batches.find(x => x.id === id); if (!b) return; b.paused = on; void this.keep(); this.say(true); void this.look(); }
  async drop(id: string) { this.batches = this.batches.filter(x => x.id !== id); this.lists.delete(id); this.say(true); await save('job:' + id, undefined); await this.keep(); }
  /** Looks once more for the songs of a list that were not found. */
  async again(id: string) { const b = this.batches.find(x => x.id === id); if (!b) return; const l = await this.songs(b), left = b.none.map(i => l[i]).filter(Boolean); for (const s of left) await amend(key({ ...s }), v => (v?.none ? { ...v, none: undefined } : undefined)); await this.drop(id); await this.add(b.name, left, b.from === 'tablet' ? 'list' : b.from); }
  async missing(b: Batch) { const l = await this.songs(b); return b.none.map(i => l[i]).filter(Boolean); }
  /** Songs stored on the tablet, as far as they say who sings. */
  tablet(): Listed[] { return this.p.library.filter(t => t.title && !(t.duration > 0 && (t.duration < 40 || t.duration > 1200))).map(t => ({ title: t.title.replace(/^\d{1,3}\s*[.-]\s*(?=\S)/, ''), artist: t.artist, album: t.album, duration: t.duration })); }

  /* ---------- what is there ---------- */
  /** Everything saved, one entry per song, newest first. */
  async saved(): Promise<{ keys: string[]; rec: Rec; bytes: number }[]> { const by = new Map<string, { keys: string[]; rec: Rec; bytes: number }>(); for (const [k, r] of await shelf()) { const id = k.slice(0, k.lastIndexOf('|')), g = by.get(id); if (!g) by.set(id, { keys: [k], rec: r, bytes: r.s }); else { g.keys.push(k); g.bytes += r.s; if (r.at > g.rec.at || (r.f & 3 && !(g.rec.f & 3))) g.rec = r; } } return [...by.values()].sort((a, b) => b.rec.at - a.rec.at || a.rec.t.localeCompare(b.rec.t)); }
  /** How much there is. Quick enough to ask again after every song. */
  async sums() { const ids = new Set<string>(); let bytes = 0, mine = 0; for (const [k, r] of await shelf()) { ids.add(k.slice(0, k.lastIndexOf('|'))); bytes += r.s; if (r.f) mine++; } return { songs: ids.size, bytes, mine }; }
  async remove(keys?: string[], keepMine = false) { await forget(keys, keepMine); for (const c of this.coming) c.as = undefined; this.say(true); if (this.doing === 'full') void this.look(); }

  /* ---------- the work ---------- */
  private next(): { s: Listed; b?: Batch; c?: Offline['coming'][0] } | null {
    if (store.s.ahead) { const c = this.coming.find(c => !c.as); if (c) return { s: c.s, c }; }
    const b = [...this.batches].reverse().find(b => !b.paused && b.i < b.n), s = b && this.lists.get(b.id)?.[b.i]; if (b && !s) { b.i = b.n; return this.next(); } return b ? { s: s!, b } : null;
  }
  private async look() {
    if (!this.up) return; if (this.stop) { if (this.doing === 'offline') this.wake?.(); return; } let again = 300; const stop = (this.stop = new AbortController()); if (this.doing === 'full') this.doing = 'idle'; try {
      await this.open(); for (const b of this.batches) if (b.i < b.n && !b.paused) await this.songs(b); if (!this.next()) return;
      // One page at a time: the app and the lock screen are both alive, and only one of them is seen.
      const since = Date.now(), work = () => this.run(stop.signal, Date.now() - since > 40); await (globalThis.navigator?.locks ? navigator.locks.request('afterglow-saving', { signal: stop.signal }, work) : work());
    } catch (e) { if (!stop.signal.aborted) { again = 60e3; console.warn('saving lyrics', e); } } finally { this.stop = null; this.now = null; const full = (this.doing as Doing) === 'full'; if (!full) this.doing = 'idle'; this.say(true); if (this.up && !full && (stop.signal.aborted || this.next())) setTimeout(() => void this.look(), again); }
  }
  private async run(stop: AbortSignal, waited: boolean) {
    // The other page may have moved on while this one waited.
    if (waited) { this.ready = null; await this.open(); refreshShelf(); } let row = 0, stuck: Listed | null = null, tries = 0; const left = rested() - Date.now(); if (left > 0 && this.next()) { this.doing = 'resting'; this.until = Date.now() + left; this.say(true); await this.wait(left, stop); }
    for (;;) {
      if (stop.aborted) return; for (const b of this.batches) if (!this.lists.has(b.id) && b.i < b.n && !b.paused) await this.songs(b); const job = this.next(); if (!job) break;
      const { s, b, c } = job; this.doing = 'working'; this.now = s; this.say(); let r: Awaited<ReturnType<typeof saveSong>>;
      try { r = await saveSong(s, { pref: store.s.script, from: c ? 'next' : b!.from, fetcher: this.fetcher, signal: stop, flip: b?.flip }); row = 0; } catch (e) {
        if (stop.aborted) return; const t = e instanceof Trouble ? e : new Trouble('offline'); if (stuck !== s) { stuck = s; tries = 0; }
        if (t.kind === 'full') { this.doing = 'full'; return; }
        // One question the service can't answer must not hold up the rest.
        if (t.kind === 'resting' && ++tries > 4) r = { as: 'none', alt: false, asked: true }; else { this.doing = t.kind; this.now = null; const ms = Math.min(MAX_REST, Math.max(t.rest * 1000, (t.kind === 'offline' ? 20e3 : 30e3) * 2 ** Math.min(5, row++))); this.until = Date.now() + ms; if (t.kind === 'resting') rested(this.until); this.say(true); await this.wait(ms, stop); continue; }
      }
      if (c) c.as = r.as; else if (b && this.batches.includes(b)) { if (r.as === 'none') b.none.push(b.i); else b[r.as]++; if (s.alt && r.as === 'found') b.flip = Math.max(-5, Math.min(5, b.flip + (r.alt ? 1 : -1))); b.i++; if (r.asked || b.i >= b.n || Date.now() - this.wrote > 900) await this.keep(); }
      this.say(); await this.wait(r.asked ? PAUSE : 0, stop);
    }
  }
  /** Sleeps until time is up, the page is hidden, the network is back or the person changed something. */
  private wait(ms: number, stop: AbortSignal) { return new Promise<void>(res => { const end = () => { clearTimeout(t); stop.removeEventListener('abort', end); if (this.wake === end) this.wake = null; res(); }, t = setTimeout(end, ms); stop.addEventListener('abort', end); if (ms > PAUSE) this.wake = end; if (stop.aborted) end(); }); }
  /** The song that is playing goes first. */
  private async calm(stop?: AbortSignal) { for (let i = 0; i < 200 && (this.p.status === 'loading' || this.p.isLookingUp) && !stop?.aborted; i++) await new Promise(r => setTimeout(r, 150)); }
  /** One question at a time, with a breath between them. LRCLIB is free and shared. */
  private fetcher: Fetcher = <T,>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T | null> => {
    const turn = this.line.then(async () => {
      await this.calm(signal); const left = this.lastAsk + GAP - Date.now(); if (left > 0) await new Promise(r => setTimeout(r, left)); signal?.throwIfAborted(); if (globalThis.navigator?.onLine === false) throw new Trouble('offline');
      let r; try { r = await ask<T>(path, params, signal, 25e3); } catch (e) { if (signal?.aborted) throw e; throw new Trouble('offline'); } finally { this.lastAsk = Date.now(); }
      if (r.data !== null || (r.status !== 429 && r.status < 500)) return r.data; throw new Trouble('resting', r.rest);
    }); this.line = turn.catch(() => {}); return turn;
  };
}
