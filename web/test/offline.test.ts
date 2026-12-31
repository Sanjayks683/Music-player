import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeIdb } from './fake-idb';
const data = fakeIdb();
import { ask, load, lyricsFor, save, songFromHit, trackKey, type LrcHit, type Saved } from '../src/core/lyrics';
import { findSaved, forget, keepers, refreshShelf, shelf, slim, sound } from '../src/core/saved';
import { readList } from '../src/core/songlist';
import { Offline, saveSong, Trouble } from '../src/app/offline';
import type { Player } from '../src/app/player';

const LRC = Array.from({ length: 10 }, (_, i) => `[00:${10 + i * 4}.00] invented line ${i}`).join('\n');
let id = 0; const hit = (trackName: string, artistName: string, duration: number, o: Partial<LrcHit> = {}): LrcHit => ({ id: ++id, trackName, artistName, albumName: '', duration, instrumental: false, hasWordSync: false, plainLyrics: LRC.replace(/\[.*?\] /g, ''), syncedLyrics: LRC, lyricsfile: null, ...o });
const names = (s: string, how?: 'pairs' | 'titles') => readList(s, how).songs.map(x => `${x.artist} > ${x.title}`);
const rowsOf = (o: object) => ({ asked: 0, ...o });
const track = (title: string, artist: string, duration = 0, album = '') => ({ title, artist, duration, album });
/** A service that knows these songs. */
const service = (all: LrcHit[]) => { const f = Object.assign(async (path: string, q: Record<string, string>) => { f.asked++; if (path !== 'search') return null; const has = (a: string, b = '') => a.toLowerCase().includes(b.toLowerCase()); return all.filter(h => (q.q ? q.q.split(' ').every(w => has(`${h.trackName} ${h.artistName}`, w)) : has(h.trackName, q.track_name) && has(h.artistName, q.artist_name))); }, rowsOf({}) as { asked: number }); return f; };
const put = (s: string, all: LrcHit[], pref: 'auto' | 'latin' | 'native' = 'auto') => saveSong(readList(s).songs[0], { pref, from: 'list', fetcher: service(all) as never });
beforeEach(() => { data.clear(); refreshShelf(); vi.stubGlobal('navigator', { onLine: false }); });

it('respects Retry-After across lyric lookups and resumes at expiry', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const request = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '40' } }))
    .mockResolvedValueOnce(new Response('[]'));
  vi.stubGlobal('fetch', request);
  try {
    expect((await ask('search', {})).rest).toBe(40);
    vi.advanceTimersByTime(39000);
    expect((await ask('get', {})).rest).toBe(1);
    expect(request).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect((await ask('search', {})).data).toEqual([]);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

describe('reading lists', () => {
  it('artist and title in either order, one order for the whole list', () => {
    expect(names('Night Ferry - Salt\nNight Ferry – Rope\nNight Ferry — Tide')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope', 'Night Ferry > Tide']);
    expect(names('Salt - Night Ferry\nRope - Night Ferry\nTide (From "Harbour") - Night Ferry, Choir')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope', 'Night Ferry, Choir > Tide (From "Harbour")']);
    expect(readList('Salt - Night Ferry').songs[0]).toMatchObject({ title: 'Night Ferry', alt: { title: 'Salt', artist: 'Night Ferry' } });
  });
  it('numbers, lengths, bullets, headings and links around the names', () => {
    const l = readList('My sea songs:\n1. Stand by the Sea by Night Ferry\n2) "Rope" by Night Ferry (4:10)\n61. 99 Boats by Night Ferry\n• Tide by Night Ferry https://example.org/x'); expect(l.songs.map(s => [s.title, s.artist, s.duration])).toEqual([['Stand by the Sea', 'Night Ferry', 0], ['Rope', 'Night Ferry', 250], ['99 Boats', 'Night Ferry', 0], ['Tide', 'Night Ferry', 0]]); expect(l.skipped).toEqual(['My sea songs:']);
    expect(names('1 7 Waves - Night Ferry\n2 99 Boats - Night Ferry\n3 Rope - Night Ferry')).toEqual(['Night Ferry > 7 Waves', 'Night Ferry > 99 Boats', 'Night Ferry > Rope']); expect(names('7 Waves - Night Ferry\n99 Boats - Night Ferry')[0]).toBe('Night Ferry > 7 Waves');
    expect(names('00:00 Night Ferry - Salt\n1:02:03 Night Ferry - Rope')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope']); expect(names('Favourites\nNight Ferry - Salt\nNight Ferry - Rope\nNight Ferry - Tide')).toHaveLength(3);
  });
  it('tables: quotes, commas, line breaks, milliseconds, other separators', () => {
    const l = readList('\ufeff"Track URI","Track Name","Album Name","Artist Name(s)","Track Duration (ms)"\r\n"x","Salt, Smoke","Harbour","Night Ferry,Choir","207000"\r\n"x","Rope (From ""Harbour"")","H","Night Ferry","268150"\r\n"x","","H","Nobody","1"'); expect(l.songs).toEqual([{ title: 'Salt, Smoke', artist: 'Night Ferry,Choir', duration: 207, album: 'Harbour' }, { title: 'Rope (From "Harbour")', artist: 'Night Ferry', duration: 268.2, album: 'H' }]); expect(l.skipped).toHaveLength(1);
    expect(names('title;artist\nSalt;Night Ferry')).toEqual(['Night Ferry > Salt']); expect(names('1\tSalt\tNight Ferry\tHarbour\t4:55\n2\tRope\tNight Ferry\tHarbour\t4:45')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope']); expect(names('"Salt","Night Ferry"\n"Rope","Night Ferry"')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope']);
  });
  it('M3U with and without names, radio left out', () => { const l = readList('#EXTM3U\n#EXTINF:262,Night Ferry - Salt\n/music/salt.mp3\n#EXTINF:-1,Harbour Radio\nhttp://x.y/z\n#EXTINF:200,\nMusic/02 - Night Ferry - Rope.flac'); expect(l.songs.map(s => [s.artist, s.title, s.duration])).toEqual([['Night Ferry', 'Salt', 262], ['Night Ferry', 'Rope', 200]]); expect(l.skipped).toEqual(['Harbour Radio']); });
  it('tracklists copied from a web page', () => {
    expect(readList('1\nSalt\nNight Ferry\nHarbour\nMar 20, 2020\n3:20\n2\nRope\nE\nNight Ferry\n25\n3 days ago\n4:55').songs.map(s => [s.title, s.artist, s.duration])).toEqual([['Salt', 'Night Ferry', 200], ['Rope', 'Night Ferry', 295]]);
    expect(names('Salt\nNight Ferry\nRope\nNight Ferry\nTide\nThe Choir')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope', 'The Choir > Tide']); expect(names('Salt\nNight Ferry\n\nRope\nThe Choir\n\nTide\nThe Choir')).toHaveLength(3); expect(names('Salt\nRope\nTide')).toEqual([' > Salt', ' > Rope', ' > Tide']); expect(names('Salt\nRope\nTide\nMast', 'titles')).toHaveLength(4);
  });
  it('a link alone is a link, junk is nothing, scripts are kept', () => { expect(readList('https://open.spotify.com/playlist/abc?si=1').link).toBe(true); expect(readList('Listen to this playlist https://music.youtube.com/playlist?list=abc').link).toBe(true); expect(readList('-----\n***\n').songs).toHaveLength(0); expect(names('இரவு படகு - நிலவின் பாடல்\nقارب الليل - أغنية القمر')).toEqual(['இரவு படகு > நிலவின் பாடல்', 'قارب الليل > أغنية القمر']); });
  it('five thousand lines are quick, more are cut', () => { const t = performance.now(), l = readList(Array.from({ length: 5200 }, (_, i) => `Artist ${i % 90} - Song number ${i}`).join('\n')); expect(l.songs).toHaveLength(5000); expect(l.cut).toBe(200); expect(performance.now() - t).toBeLessThan(2500); });
  it('messages copied from a chat', () => expect(names('[12/12/2025, 21:03] Ravi: Night Ferry - Salt\n12/12/25, 9:03 pm - Ravi: Night Ferry - Rope')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope']));
  it('exports with a heading on top, numbered artists, or a broken cell', () => { expect(names('Shazam Library\nIndex,TagTime,Title,Artist,URL\n1,2025-01-01,Salt,Night Ferry,https://x.y\n2,2025-01-02,Rope,Night Ferry,https://x.y')).toEqual(['Night Ferry > Salt', 'Night Ferry > Rope']); expect(names('Song URL,Song Title,Album Title,Artist Name 1,Artist Name 2\nhttps://x.y/z,Salt,Harbour,Night Ferry,The Choir')).toEqual(['Night Ferry > Salt']); const t = performance.now(); expect(names(`title,artist\n${'(from x '.repeat(3000)},x\nSalt,Night Ferry`)).toEqual(['Night Ferry > Salt']); expect(performance.now() - t).toBeLessThan(500); });
});

describe('finding a saved song', () => {
  const at = async (t: string, a: string, d = 0, al = '') => (await findSaved(track(t, a, d, al)))?.trust ?? 0;
  it('spelling of Indian titles', () => { for (const [a, b] of [['Vaathi', 'Vathi'], ['Kannazhaga', 'Kannalaga'], ['Tujhe Dekha Toh', 'Tuje Dekha To'], ['Phir Le Aaya', 'Fir Le Aya']]) expect(sound(a)).toBe(sound(b)); expect(sound('Salt')).not.toBe(sound('Silt')); });
  it('other names of the same recording', async () => {
    await put('Night Ferry - Paper Lanterns', [hit('Paper Lanterns', 'Night Ferry', 201), hit('Paper Lanterns', 'Night Ferry, Meera Rao', 262)]);
    expect(await at('Paper Lanterns', 'Night Ferry, Meera Rao', 202)).toBe(3); expect(await at('Paper Lanterns (From "Harbour")', 'Night Ferry', 203)).toBe(3); expect(await at('Night Ferry - Paper Lanterns (Official Video)', 'Harbour Records', 201)).toBe(3); expect(await at('Paper Lanterns | Harbour | Meera Rao', 'Harbour Records', 262)).toBe(3); expect(await at('Paper Lanterns', 'Night Ferry', 0)).toBe(2); expect(await at('Paper Lanterns', 'Night Ferry', 209)).toBe(2);
  });
  it('refuses other songs, other singers and other recordings', async () => {
    await put('Night Ferry - Paper Lanterns', [hit('Paper Lanterns', 'Night Ferry', 201)]);
    for (const t of ['Paper Lanterns (Remix)', 'Paper Lanterns - Live at the Harbour', 'Paper Lanterns (Karaoke Version)', 'Paper Lanterns (Slowed + Reverb)', 'Paper Lanterns (Hindi)', 'Paper Lanterns Unplugged', 'Paper', 'Paper Planes', 'Lanterns']) expect(await at(t, 'Night Ferry', 201), t).toBe(0); expect(await at('Paper Lanterns', 'Somebody Else', 201)).toBe(0); expect(await at('Paper Lanterns', 'Night Ferry', 240)).toBe(0);
  });
  it('composer here, singer there: only with the film to vouch for it', async () => { await put('Meera Rao - Tide', [hit('Tide', 'Meera Rao', 201, { albumName: 'Harbour (Original Motion Picture Soundtrack)' })]); expect(await at('Tide', 'Dev Anand Pillai', 201, 'Harbour')).toBe(2); expect(await at('Tide (From "Harbour")', 'Dev Anand Pillai', 201)).toBe(2); expect(await at('Tide', 'Dev Anand Pillai', 201)).toBe(0); });
  it('one composer, two singers: never taken as certain', async () => { await put('Dev Pillai, Meera Rao - Tide', [hit('Tide', 'Dev Pillai, Meera Rao', 201)]); expect(await at('Tide', 'Dev Pillai, Karan Das', 201)).toBe(2); });
  it('across scripts by sound', async () => { await put('Night Ferry - Nilavin Paadal', [hit('Nilavin Paadal', 'Night Ferry', 201)]); expect(await at('நிலவின் பாடல்', 'Night Ferry', 201)).toBeGreaterThan(1); expect(await at('மழையின் பாடல்', 'Night Ferry', 201)).toBe(0); });
  it('keeps one good hit of each length, commonest first, and picks by length', async () => {
    await put('Night Ferry - Tide', [hit('Tide', 'Night Ferry', 262), hit('Tide', 'Night Ferry', 201), hit('Tide', 'Night Ferry', 201.4), hit('Tide', 'Night Ferry', 202), hit('Tide (Remix)', 'Night Ferry', 180), hit('Tide', 'Other People', 190), hit('Tide', 'Night Ferry', 30)]);
    const v = (await load<Saved>('lyr:' + trackKey(track('Tide', 'Night Ferry'))))!; expect(Math.round(v.hit!.duration)).toBe(201); expect(v.more!.map(h => h.duration)).toEqual([262]); expect((await lyricsFor(track('Tide', 'Night Ferry', 261), 'auto')).hit!.duration).toBe(262);
  });
  it('respects the preferred script', async () => { const ta = hit('Tide', 'Night Ferry', 201, { plainLyrics: 'நிலவு\nமழை\nகாற்று', syncedLyrics: '[00:01.00]நிலவு\n[00:02.00]மழை\n[00:03.00]காற்று' }), la = hit('Tide', 'Night Ferry', 201); await put('Night Ferry - Tide', [ta, la, { ...la, id: 900 }]); expect((await lyricsFor(track('Tide', 'Night Ferry', 201), 'latin')).hit!.id).not.toBe(ta.id); expect((await lyricsFor(track('Tide', 'Night Ferry', 201), 'native')).hit!.id).toBe(ta.id); });
  it('slims without losing the times of the words', () => { const at = (i: number) => `0${i}:00`, words = [1, 2, 3].map(i => `- text: line ${i}\n  start_ms: ${i * 60000}\n  end_ms: ${i * 60000 + 900}\n  words:\n  - text: 'line '\n    start_ms: ${i * 60000}\n  - text: '${i}'\n    start_ms: ${i * 60000 + 400}\n`).join(''), h = hit('a', 'b', 300, { hasWordSync: true, lyricsfile: `version: '1.0'\nlines:\n${words}`, syncedLyrics: [1, 2, 3].map(i => `[${at(i)}.00] line ${i}\n[${at(i)}.90] `).join('\n') }); expect(songFromHit(slim(h), track('a', 'b'))!.sync).toBe('word'); });
  it('a shared film or cast is not a shared song', async () => { await save('lyr:x|harbour records|69', { hit: hit('Rope', 'Dev Pillai', 207), title: 'Harbour - Rope Lyric Video | Meera Rao | Dev Pillai', artist: 'Harbour Records' }); expect(await at('Harbour - Tide Lyric Video | Meera Rao | Dev Pillai', 'Harbour Records', 208)).toBe(0); expect(await at('Harbour - Rope Video | Meera Rao', 'Harbour Records', 208)).toBeGreaterThan(0); });
  it('a list of titles alone does not hide whose song it is', async () => { await put('Beautiful Tomorrow', [hit('Beautiful Tomorrow', 'Night Ferry', 180)]); expect(await at('Beautiful Tomorrow', 'Somebody Else', 180)).toBe(0); expect(await at('Beautiful Tomorrow', 'Night Ferry', 180)).toBe(3); });
  it('finds a song while everything is being read again', async () => { for (let i = 0; i < 1200; i++) data.set(`lyr:tide ${i} of ${i % 40}|artist ${i % 90}|67`, { hit: hit(`Tide ${i} of ${i % 40}`, `Artist ${i % 90}`, 201), pref: 'auto' }); await shelf(); const p = at('Tide 5 of 5', 'Artist 5', 201); await new Promise(r => setTimeout(r, 2)); refreshShelf(); void shelf(); expect(await p).toBe(3); });
  it('slims without losing a line', () => { const file = `version: '1.0'\nlines:\n${[1, 2, 3].map(i => `- text: line ${i}\n  start_ms: ${i}000\n  end_ms: ${i}900\n`).join('')}`; expect(slim(hit('a', 'b', 9, { lyricsfile: file, syncedLyrics: '[00:01.00]line 1\n[00:02.00]line 2\n[00:03.00]line 3' }))).toMatchObject({ lyricsfile: null, plainLyrics: null }); expect(slim(hit('a', 'b', 9, { lyricsfile: file, hasWordSync: true, syncedLyrics: '[00:01.00]line 1' })).lyricsfile).toBe(file); expect(slim(hit('a', 'b', 9, { syncedLyrics: null })).plainLyrics).toBeTruthy(); });
  it('is quick among three thousand', async () => { for (let i = 0; i < 3000; i++) data.set(`lyr:song ${i} of ${i % 40}|artist ${i % 90}|67`, { hit: hit(`Song ${i} of ${i % 40}`, `Artist ${i % 90}`, 201) }); refreshShelf(); expect((await shelf()).size).toBe(3000); refreshShelf(); await shelf(); await findSaved(track('x', 'y', 1)); const t = performance.now(); for (let i = 0; i < 20; i++) expect((await findSaved(track(`Song ${i} of ${i % 40} (From "Z")`, `Artist ${i % 90}, B`, 201)))?.trust).toBe(3); expect((performance.now() - t) / 20).toBeLessThan(120); }, 30000);
});

describe('looking up while playing', () => {
  const t = track('Tide', 'Night Ferry', 201), key = 'lyr:' + trackKey(t);
  it('songs saved by older versions still show, exactly and by other names', async () => { data.set(key, { hit: hit('Tide', 'Night Ferry', 201), pref: 'auto', offset: 0.4 }); expect(await lyricsFor(t, 'auto')).toMatchObject({ status: 'found', offset: 0.4 }); expect(await lyricsFor(track('Tide (From "Harbour")', 'Night Ferry, Meera Rao', 203), 'auto')).toMatchObject({ status: 'found', offset: 0.4 }); });
  it('nothing saved and no connection', async () => { expect((await lyricsFor(t, 'auto')).status).toBe('offline'); });
  it('a fresh list beats an older "none found"', async () => { await save(key, { none: Date.now() - 1000 }); expect((await lyricsFor(t, 'auto')).status).toBe('none'); await put('Night Ferry - Tide', [hit('Tide', 'Night Ferry', 201)]); expect((await lyricsFor(t, 'auto')).status).toBe('found'); });
  it('shows a likely answer at once and lets the service improve on it', async () => {
    await put('Night Ferry - Tide', [hit('Tide', 'Night Ferry', 209)]); const better = hit('Tide', 'Night Ferry', 201); vi.stubGlobal('navigator', { onLine: true }); vi.stubGlobal('fetch', async (u: string) => new Response(JSON.stringify(/\/search/.test(u) ? [better] : null)));
    const early: (number | undefined)[] = [], r = await lyricsFor(t, 'auto', undefined, { early: r => early.push(r.hit?.duration) }); expect(early).toEqual([209]); expect(r.hit!.duration).toBe(201); vi.stubGlobal('fetch', undefined);
  });
  const online = (all: LrcHit[], wait = 0) => { vi.stubGlobal('navigator', { onLine: true }); vi.stubGlobal('fetch', async (u: string) => { await new Promise(r => setTimeout(r, wait)); return new Response(JSON.stringify(/\/search/.test(u) ? all : null)); }); };
  it('keeps alternate recordings out of exact, in-memory and online matches', async () => {
    const original = hit('Tide', 'Night Ferry', 201);
    await save(key, { hit: original, offset: 0.5 });
    expect((await lyricsFor(t, 'auto')).status).toBe('found');
    for (const version of ['Slowed', 'Remix', 'Live']) {
      const variant = { ...t, title: `Tide (${version})` };
      expect((await lyricsFor(variant, 'auto')).status).toBe('offline');
    }
    online([original]);
    expect((await lyricsFor({ ...t, title: 'Tide (Slowed)' }, 'auto')).status).toBe('none');
    expect(trackKey({ ...t, title: 'Tide (Remastered)' })).toBe(trackKey(t));
  });
  it('another cut, or lines where there may be words, is only the first answer', async () => {
    const cut = hit('Tide', 'Night Ferry', 204), word = hit('Tide', 'Night Ferry', 201, { hasWordSync: true, lyricsfile: `version: '1.0'\nlines:\n- text: a b\n  start_ms: 1000\n  words:\n  - text: 'a '\n    start_ms: 1000\n  - text: b\n    start_ms: 1500\n` });
    await save(key, { hit: hit('Tide', 'Night Ferry', 201), pref: 'auto', offset: 3 }); online([cut]); expect(await lyricsFor(track('Tide', 'Night Ferry', 204), 'auto')).toMatchObject({ hit: { id: cut.id }, offset: 0 });
    data.clear(); refreshShelf(); await save('lyr:tide|night ferry|0', { hit: hit('Tide', 'Night Ferry', 201), pref: 'auto' }); online([word]); expect((await lyricsFor(t, 'auto')).song.sync).toBe('word');
  });
  it('a shift does not follow the song to a cut of another length', async () => { await save('lyr:tide|night ferry|68', { hit: hit('Tide', 'Night Ferry', 200), pref: 'auto', offset: 3 }); expect(await lyricsFor(track('Tide', 'Night Ferry', 200), 'auto')).toMatchObject({ status: 'found', offset: 0 }); });
  it('what the person does while the service is asked is kept', async () => {
    online([hit('Tide', 'Night Ferry', 201)], 30); let r = lyricsFor(t, 'auto'); await new Promise(r => setTimeout(r, 15)); await save(key, { text: '[00:01.00]my own words' }); expect((await r).song.lines[0].text).toBe('my own words'); expect(await load(key)).toMatchObject({ text: '[00:01.00]my own words' });
    data.clear(); refreshShelf(); r = lyricsFor(t, 'auto'); await new Promise(r => setTimeout(r, 15)); await save(key, { offset: 0.5 }); expect((await r).offset).toBe(0.5); expect(await load(key)).toMatchObject({ offset: 0.5, hit: { trackName: 'Tide' } });
  });
  it('"Search again" leaves lyrics given by hand alone when nothing is found', async () => { await save(key, { text: '[00:01.00]my own words' }); online([]); expect((await lyricsFor(t, 'auto', undefined, { fresh: true })).status).toBe('found'); expect(await load(key)).toMatchObject({ text: '[00:01.00]my own words' }); });
  it('"Search again" without a connection loses nothing', async () => { await save(key, { hit: hit('Tide', 'Night Ferry', 201), pref: 'auto' }); expect((await lyricsFor(t, 'auto', undefined, { fresh: true })).status).toBe('found'); expect((await load<Saved>(key))!.hit).toBeTruthy(); });
  it('lyrics chosen or pasted by hand are never written over', async () => {
    await save(key, { text: '[00:01.00]my own words', offset: 1.5 }); const item = { title: 'Tide', artist: 'Night Ferry', duration: 201 }; expect((await saveSong(item, { pref: 'latin', from: 'tablet', fetcher: service([hit('Tide', 'Night Ferry', 201)]) as never })).as).toBe('had'); expect(await load(key)).toMatchObject({ text: '[00:01.00]my own words', offset: 1.5 });
    await save(key, { offset: 0.7 }); expect((await saveSong(item, { pref: 'auto', from: 'tablet', fetcher: service([hit('Tide', 'Night Ferry', 201)]) as never })).as).toBe('found'); expect(await load(key)).toMatchObject({ offset: 0.7 });
  });
});

describe('saving ahead', () => {
  it('tries both readings of a line and learns the order', async () => { const f = service([hit('Tide', 'Night Ferry', 201)]), s = readList('Tide - Night Ferry').songs[0]; expect(await saveSong(s, { pref: 'auto', from: 'list', fetcher: f as never })).toMatchObject({ as: 'found', alt: true }); const n = f.asked; await forget(); f.asked = 0; expect(await saveSong(s, { pref: 'auto', from: 'list', fetcher: f as never, flip: 1 })).toMatchObject({ as: 'found', alt: true }); expect(f.asked).toBeLessThan(n); });
  it('does not take a remix, a cover or a clip for the song', () => { const t = track('Tide', 'Night Ferry'); expect(keepers([hit('Tide (Remix)', 'Night Ferry', 201), hit('Tide', 'Cover Band', 201), hit('Tidelines', 'Night Ferry', 201)].map(h => ({ hit: h, score: 90 })), t, 'auto')).toBeNull(); });
  it('with the length known, saves what would be found when it plays', async () => {
    const plain = hit('Tide', 'Night Ferry', 201, { syncedLyrics: null }), timed = hit('Tide', 'Night Ferry', 203), ta = '[00:01.00]நிலவு\n[00:02.00]மழை\n[00:03.00]காற்று', native = hit('Tide', 'Night Ferry', 203, { syncedLyrics: ta, plainLyrics: ta.replace(/\[.*?\]/g, '') }), item = { title: 'Tide', artist: 'Night Ferry', duration: 201 }, key = 'lyr:' + trackKey(item);
    await saveSong(item, { pref: 'auto', from: 'next', fetcher: service([plain, timed]) as never }); expect((await load<Saved>(key))!.hit!.id).toBe(timed.id); await forget(); await saveSong(item, { pref: 'native', from: 'next', fetcher: service([hit('Tide', 'Night Ferry', 201), native]) as never }); expect((await load<Saved>(key))!.hit!.id).toBe(native.id);
  });
  it('remembers "none found" and does not ask again', async () => { const f = service([]), s = { title: 'Tide', artist: 'Night Ferry', duration: 0 }; expect((await saveSong(s, { pref: 'auto', from: 'list', fetcher: f as never })).as).toBe('none'); const n = f.asked; expect(await saveSong(s, { pref: 'auto', from: 'list', fetcher: f as never })).toMatchObject({ as: 'none', asked: false }); expect(f.asked).toBe(n); });
  it('a busy service is not a missing song', async () => { await expect(saveSong({ title: 'Tide', artist: 'Night Ferry', duration: 0 }, { pref: 'auto', from: 'list', fetcher: (async () => { throw new Trouble('resting', 9); }) as never })).rejects.toMatchObject({ kind: 'resting', rest: 9 }); expect(data.size).toBe(0); });
  it('works through a list, once, and survives being closed', async () => {
    let live = 0, most = 0, asked = 0; vi.stubGlobal('navigator', { onLine: true }); vi.stubGlobal('fetch', async (u: string) => { asked++; most = Math.max(most, ++live); await new Promise(r => setTimeout(r, 5)); live--; const q = new URL(u).searchParams; return new Response(JSON.stringify(q.get('track_name') === 'Rope' || q.get('artist_name') !== 'Night Ferry' ? [] : [hit(q.get('track_name') ?? 'x', q.get('artist_name') ?? 'x', 201)])); });
    const p = Object.assign(new EventTarget(), { status: 'found', library: [] }) as unknown as Player, o = new Offline(p), end = async (x: Offline, n: number) => { for (let i = 0; i < 300 && !(x.batches[0]?.i >= n); i++) await new Promise(r => setTimeout(r, 25)); };
    await o.add('Sea songs', readList('Night Ferry - Salt\nNight Ferry - Rope\nNight Ferry - Tide').songs); await end(o, 1); o.visible(false); await new Promise(r => setTimeout(r, 60)); const at = o.batches[0].i, before = asked; expect(at).toBeLessThan(3); await new Promise(r => setTimeout(r, 1500)); expect(asked).toBe(before); expect(o.doing).toBe('idle');
    const again = new Offline(p); again.visible(true); await end(again, 3); expect(again.batches[0]).toMatchObject({ i: 3, found: 2, none: [1] }); expect(most).toBe(1); expect((await again.missing(again.batches[0])).map(s => s.title)).toEqual(['Rope']); expect(await again.sums()).toMatchObject({ songs: 2 }); again.visible(false); vi.stubGlobal('fetch', undefined);
  }, 20000);
  it('songs coming up: radio left out, what is known is kept, nothing starts for shared text', () => { const o = new Offline(Object.assign(new EventTarget(), { status: 'found', library: [] }) as unknown as Player); o.visible(false); o.queue([{ title: 'Salt', artist: 'Night Ferry', duration: 0 }, { title: 'Harbour Radio', artist: '', duration: 0 }, { title: 'Night Ferry - Rope', artist: '', duration: 0 }, { title: 'A long talk', artist: 'Somebody', duration: 4000 }]); expect(o.coming.map(c => c.s.title)).toEqual(['Salt', 'Night Ferry - Rope']); let told = 0; o.addEventListener('brought', () => told++); o.shared('Night Ferry - Salt', 'list.txt'); expect(told).toBe(1); expect(o.batches).toHaveLength(0); });
  it('deleting all saved lyrics can leave what was set by hand', async () => {
    await put('Night Ferry - Salt', [hit('Salt', 'Night Ferry', 201)]);
    await save('lyr:tide|night ferry|67', { text: 'mine' });
    await forget(undefined, true);
    expect([...(await shelf()).keys()]).toEqual(['tide|night ferry|67']);
    await forget();
    expect([...data.keys()].filter(k => k.startsWith('lyr:') || k.startsWith('ix:'))).toEqual([]);
  });
  it('serves repeated lookups from RAM cache, invalidates on edit, and preserves Spotify queue', async () => {
    const t = track('Salt', 'Night Ferry', 201), k = 'lyr:' + trackKey(t);
    await save(k, { hit: hit('Salt', 'Night Ferry', 201), pref: 'auto' });
    const first = await lyricsFor(t, 'auto');
    expect(first.status).toBe('found');
    // Removing raw IDB record directly verifies second read comes from RAM cache without touching IDB.
    data.delete(k);
    expect((await lyricsFor(t, 'auto')).hit?.id).toBe(first.hit?.id);
    // Saving updated lyrics invalidates RAM cache immediately.
    await save(k, { text: '[00:01.00]edited lyric' });
    expect((await lyricsFor(t, 'auto')).song.lines[0].text).toBe('edited lyric');
    // Empty MediaSession queue must not wipe an active Spotify queue.
    const o = new Offline(Object.assign(new EventTarget(), { status: 'found', library: [], isLookingUp: false }) as unknown as Player);
    o.visible(false);
    o.queue([{ title: 'Next Song', artist: 'Night Ferry', duration: 190 }], true);
    o.queue([]);
    expect(o.coming.map(c => c.s.title)).toEqual(['Next Song']);
    o.queue([], true);
    expect(o.coming).toHaveLength(0);
  });
});
