import { describe, expect, it } from 'vitest';
import { clusters, scriptOf, splitWords, upper } from '../src/core/text';
import { buildSong, cursorAt, titleSong, untimedLines } from '../src/core/timing';
import { parseLrc, parseLyricsfile } from '../src/core/lrc';
import { ACCEPT, cleanTitle, findLyrics, firstArtist, scoreHit, similar, songFromHit, songFromText, type LrcHit } from '../src/core/lyrics';
import { FIXTURES } from '../src/dev/fixtures';
import { paletteFrom, lum, rgb } from '../src/core/color';
import { SongClock } from '../src/core/stage';
import { BeatTracker } from '../src/core/beat';
const T = (s: string) => splitWords(s).map(w => w.text);

describe('text in every script', () => {
  it('finds the script', () => { for (const [s, k] of [['hello', 'latin'], ['காதல்', 'tamil'], ['दिल', 'devanagari'], ['ప్రేమ', 'telugu'], ['قلبي', 'arabic'], ['夜に駆ける', 'kana'], ['月光', 'han'], ['달빛', 'hangul'], ['แสง', 'thai'], ['♪', 'other']] as const) expect(scriptOf(s)).toBe(k); });
  it('never splits a conjunct or vowel sign', () => { expect(clusters('क्षण')).toEqual(['क्ष', 'ण']); expect(clusters('स्त्री')).toEqual(['स्त्री']); expect(clusters('ప్రేమ')).toEqual(['ప్రే', 'మ']); expect(clusters('பெய்யும்')).toEqual(['பெ', 'ய்', 'யு', 'ம்']); expect(clusters('ஸ்ரீ')).toHaveLength(1); expect(clusters('👨‍👩‍👧é')).toHaveLength(2); for (const w of ['നക്ഷത്രങ്ങൾ', 'ಬೆಳದಿಂಗಳ', 'বৃষ্টি', 'ਚਾਨਣੀ', 'นี้']) { expect(clusters(w).join('')).toBe(w); for (const c of clusters(w)) expect(c).not.toMatch(/^\p{M}/u); } });
  it('splits unspaced languages into words and keeps the text intact', () => { for (const s of ['月明かりの下で君を待つ', '下雨的夜晚我想起你', 'หัวใจของฉันร้องเพลงเบาๆ']) { const w = T(s); expect(w.length).toBeGreaterThan(2); expect(w.join('')).toBe(s); expect(splitWords(s).slice(0, -1).every(x => !x.space)).toBe(true); } });
  it('keeps punctuation with its word', () => { expect(T('Wait - what?!')).toEqual(['Wait -', 'what?!']); expect(T('「さよなら」だけだった')[0]).toMatch(/^「さよなら」/); });
  it('uppercases by language', () => { expect(upper('istanbul', 'tr')).toBe('İSTANBUL'); expect(upper('காதல்')).toBe('காதல்'); });
});
describe('timeline', () => {
  it('every demo song is well formed', () => { for (const [id, f] of Object.entries(FIXTURES)) { const s = f(); expect(s.lines.length, id).toBeGreaterThan(0); s.lines.forEach((l, i) => { expect(l.words.length).toBeGreaterThan(0); expect(l.end).toBeGreaterThan(l.start); if (i) expect(l.start).toBeGreaterThanOrEqual(s.lines[i - 1].end - 0.001); l.words.forEach((w, k) => { expect(w.end).toBeGreaterThan(w.start); if (k) expect(w.start).toBeGreaterThanOrEqual(l.words[k - 1].start); }); }); s.words.forEach((w, i) => expect(w.gi).toBe(i)); } });
  it('shares a phrase timed as one Japanese word', () => { const s = buildSong({ title: 'a', artist: 'b', duration: 60, sync: 'word', lang: 'ja', lines: [{ text: '沈むように溶けてゆくように', start: 1, end: 5, words: [{ text: '沈むように溶けてゆくように', start: 1 }] }] }); expect(s.words.length).toBeGreaterThan(2); expect(s.words[0].start).toBe(1); expect(s.words.at(-1)!.end).toBeCloseTo(5, 1); });
  it('rejoins syllables of one word', () => { const s = buildSong({ title: 'a', artist: 'b', duration: 60, sync: 'word', lines: [{ text: 'beautiful day', start: 1, end: 3, words: [{ text: 'beau', start: 1 }, { text: 'tiful ', start: 1.4 }, { text: 'day', start: 2 }] }] }); expect(s.words.map(w => w.text)).toEqual(['beautiful', 'day']); });
  it('drops section labels and empty rows', () => { const s = buildSong({ title: 'a', artist: 'b', duration: 60, sync: 'line', lines: [{ text: '[Chorus]', start: 1 }, { text: '♪', start: 2 }, { text: 'real line', start: 3 }] }); expect(s.lines.map(l => l.text)).toEqual(['real line']); });
  it('two lines with one time: a translation is left out, two voices are sung together', () => {
    const f = (a: string, b: string) => buildSong({ title: 'a', artist: 'b', duration: 60, sync: 'line', lines: [{ text: a, start: 10 }, { text: b, start: 10 }, { text: 'after', start: 14 }] }).lines.map(l => l.text);
    expect(f('君の名は', 'Your name is')).toEqual(['君の名は', 'after']); expect(buildSong({ title: 'a', artist: 'b', duration: 60, sync: 'line', lines: [{ text: '君の名は', start: 10 }, { text: 'Your name is', start: 10 }] }).lines[0].tr).toBe('Your name is'); expect(f('Stay with me', 'Never let go')).toEqual(['Stay with me Never let go', 'after']); expect(cursorAt(buildSong({ title: 'a', artist: 'b', duration: 60, sync: 'line', lines: [{ text: '君の名は', start: 10 }, { text: 'Your name', start: 10 }] }), 11).line).toBe(0);
  });
  it('cursor: before, during, in the gap, after', () => { const s = FIXTURES.en(); expect(cursorAt(s, 0.2).line).toBe(-1); expect(cursorAt(s, 1.05)).toMatchObject({ line: 0, word: 0, gap: false }); const g = cursorAt(s, 20.5); expect(g.line).toBe(5); expect(g.gap).toBe(true); expect(cursorAt(s, 999)).toMatchObject({ line: 9, gap: true, untilNext: Infinity }); expect(cursorAt(null, 1).gap).toBe(true); });
  it('stands in for missing lyrics', () => { expect(titleSong('Song', 'Artist', 200).lines.length).toBeGreaterThan(20); expect(titleSong('', '', 0).lines).toHaveLength(0); const u = untimedLines('one two\nthree four five\n\nsix', 100); expect(u).toHaveLength(3); expect(u[2].end!).toBeLessThan(100); });
});
describe('lyric files', () => {
  it('shifts embedded word stamps with the line, including its end', () => {
    const file = parseLyricsfile("metadata:\n  offset_ms: 350\nlines:\n- start_ms: 1000\n  text: '<00:01>One <00:02>two<00:03>'");
    expect(file?.lines[0]).toMatchObject({ start: 1.35, end: 3.35, words: [{ start: 1.35 }, { start: 2.35 }] });
    expect(parseLrc('[offset:1500]\n[00:01]<00:01>Start').lines[0].words?.[0].start).toBe(0);
  });
  it('ignores nonnumeric offsets and word ends in otherwise usable lyrics', () => {
    const file = parseLyricsfile(`metadata: {offset_ms: unknown}
lines:
- start_ms: 1000
  text: Hi
  words: [{text: Hi, start_ms: 1010, end_ms: unknown}]`);
    expect(file?.lines[0]).toMatchObject({ start: 1, words: [{ start: 1.01, end: undefined }] });
  });
  it('reads LRC, repeats, offsets and word stamps', () => { const p = parseLrc('[offset:500]\n[00:10.00][00:20.00]again\n[00:12.5]<00:12.5>one <00:13.0>two<00:13.6>\n[00:15.00]'); expect(p.word).toBe(true); expect(p.lines.map(l => l.start)).toEqual([9.5, 12, 14.5, 19.5]); expect(p.lines[1].words!.map(w => [w.text.trim(), w.start, w.end])).toEqual([['one', 12, 12.5], ['two', 12.5, 13.1]]); });
  it('reads the lyricsfile format', () => { const p = parseLyricsfile("version: '1.0'\nmetadata:\n  language: en\nlines:\n- text: I've been\n  start_ms: 1000\n  end_ms: 2000\n  words:\n  - text: 'I''ve '\n    start_ms: 1000\n  - text: been\n    start_ms: 1500\n- text: 1999\n  start_ms: 3000\n")!; expect(p.word).toBe(true); expect(p.lang).toBe('en'); expect(p.lines[1].text).toBe('1999'); expect(parseLyricsfile(': : :')).toBeNull(); });
  it('survives odd language tags', () => { for (const lang of ['z1', 'xx-??', 'jp', '', 'zh-Hans-CN', 'zz_ZZ']) { const x = buildSong({ title: 'a', artist: 'b', duration: 60, sync: 'line', lang, lines: [{ text: '月光落在你的窗前', start: 1 }] }); expect(x.words.length, lang).toBeGreaterThan(2); expect(upper('abc', lang)).toBe('ABC'); } });
  it('reads word stamps with spaces inside, in LRC and in lyricsfile text', () => { const a = parseLrc('[03: 19.10]< 03: 19.654>天 <03:20.10 >青< 03 : 20.60 >色'); expect(a.word).toBe(true); expect(a.lines[0].text).toBe('天 青色'); expect(a.lines[0].words!.map(w => w.start)).toEqual([199.654, 200.1, 200.6]); const b = parseLyricsfile("lines:\n- text: '< 03: 19.654>天 <03:20.10>青'\n  start_ms: 199100\n  end_ms: 203000\n")!; expect(b.word).toBe(true); expect(b.lines[0].text).toBe('天 青'); expect(b.lines[0].start).toBeCloseTo(199.1, 1); });
  it('accepts pasted text', () => { const t = { title: 'a', artist: 'b', duration: 90 }; expect(songFromText('[00:01.00]hi there', t)!.sync).toBe('line'); expect(songFromText('hi\nthere', t)!.sync).toBe('none'); expect(songFromText('  ', t)).toBeNull(); });
});
describe('matching', () => {
  it('cleans titles', () => { for (const [a, b] of [['Tum Hi Ho (From "Aashiqui 2")', 'Tum Hi Ho'], ['Blinding Lights (Official Video)', 'Blinding Lights'], ['Heroes - 2017 Remaster', 'Heroes'], ['Vaathi Coming - Lyrical Video', 'Vaathi Coming'], ['Sunflower - Spider-Man: Into the Spider-Verse', 'Sunflower - Spider-Man: Into the Spider-Verse'], ['Arabic Kuthu | Halamithi Habibo - Lyric Video | Beast', 'Arabic Kuthu'], ['(I Can\'t Get No) Satisfaction', '(I Can\'t Get No) Satisfaction'], ['Snooze (feat. Someone)', 'Snooze'], ['Claudio', 'Claudio'], ['Naatu Naatu Full Video Song', 'Naatu Naatu'], ['Hukum Lyric Video', 'Hukum']]) expect(cleanTitle(a)).toBe(b); expect(firstArtist('Anirudh Ravichander, Jonita Gandhi')).toBe('Anirudh Ravichander'); expect(firstArtist('Post Malone & Swae Lee')).toBe('Post Malone'); expect(firstArtist('SZA - Topic')).toBe('SZA'); });
  const hit = (o: Partial<LrcHit>): LrcHit => ({ id: 1, trackName: 'Snooze', artistName: 'SZA', albumName: '', duration: 201, instrumental: false, hasWordSync: false, plainLyrics: 'x', syncedLyrics: '[00:01.00]x', ...o });
  it('prefers the right length, word timing, and rejects strangers', () => { const t = { title: 'Snooze', artist: 'SZA', duration: 201 }; expect(scoreHit(hit({}), t)).toBeGreaterThan(ACCEPT); expect(scoreHit(hit({ hasWordSync: true }), t)).toBeGreaterThan(scoreHit(hit({}), t)); expect(scoreHit(hit({ duration: 290 }), t)).toBeLessThan(scoreHit(hit({}), t)); expect(scoreHit(hit({ trackName: 'Kill Bill' }), t)).toBeLessThan(ACCEPT); expect(scoreHit(hit({ artistName: 'Agust D', duration: 180 }), t)).toBeLessThan(ACCEPT); });
  it('does not hand a nameless stream somebody’s song', () => { const t = { title: 'Home', artist: '', duration: 0 }; expect(scoreHit(hit({ trackName: 'Home', artistName: 'Michael Bublé', duration: 224, hasWordSync: true }), t)).toBeLessThan(ACCEPT); });
  it('ignores empty entries marked instrumental', () => { const t = { title: 'Tum Hi Ho', artist: 'Mithoon, Arijit Singh', duration: 262 }, shell = hit({ trackName: 'Tum Hi Ho', artistName: 'Mithoon', duration: 262, instrumental: true, plainLyrics: '', syncedLyrics: null, lyricsfile: "version: '1.0'\nlines: []\n" }), real = hit({ trackName: 'Tum Hi Ho', artistName: 'Arijit Singh', duration: 262 }); expect(scoreHit(real, t)).toBeGreaterThan(scoreHit(shell, t) + 40); });
  it('compares any script', () => { expect(similar('காதல்', 'காதல்')).toBe(1); expect(similar('Beyoncé', 'Beyonce')).toBe(1); expect(similar('abc', 'xyz')).toBe(0); });
  it('rejects wrong cross-script songs, wrong artists with same title, and unsynced over synced', () => {
    const t = { title: 'Softly', artist: 'Karan Aujla', duration: 155 };
    expect(scoreHit(hit({ trackName: 'ਜੱਟ ਦਾ ਮੁਕਾਬਲਾ', artistName: 'Karan Aujla', duration: 155, syncedLyrics: '[00:01.00]ਜੱਟ' }), t, 'native')).toBeLessThan(ACCEPT);
    expect(scoreHit(hit({ trackName: 'ਦਿਲ ਮੇਰਾ', artistName: 'Karan Aujla', duration: 155, syncedLyrics: '[00:01.00]ਦਿਲ ਮੇਰਾ' }), { title: 'Dil Mera', artist: 'Karan Aujla', duration: 155 }, 'native')).toBeGreaterThan(ACCEPT);
    expect(scoreHit(hit({ trackName: 'Lover', artistName: 'Taylor Swift', duration: 221 }), { title: 'Lover', artist: 'Diljit Dosanjh', duration: 221 })).toBeLessThan(ACCEPT);
    const syncedLatin = hit({ trackName: 'Softly', artistName: 'Karan Aujla', duration: 158, plainLyrics: 'Softly softly', syncedLyrics: '[00:01.00]Softly softly' });
    const unsyncedGurmukhi = hit({ trackName: 'Softly', artistName: 'Karan Aujla', duration: 155, plainLyrics: 'ਸੌਫਟਲੀ ਸੌਫਟਲੀ', syncedLyrics: null });
    expect(scoreHit(syncedLatin, t, 'native')).toBeGreaterThan(scoreHit(unsyncedGurmukhi, t, 'native'));
  });
});
it('palettes stay readable', () => { for (const c of [[200, 30, 40], [10, 10, 12], [240, 240, 240], [20, 60, 200], [90, 200, 120]]) { const px = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < px.length; i += 4) { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; } const p = paletteFrom(px); expect(lum(p.text)).toBeGreaterThan(0.2); expect(lum(p.bg)).toBeLessThan(0.02); expect(rgb(p.accent).every(v => v >= 0 && v <= 255)).toBe(true); } });
it('picks the colour people would name', () => { const S = 64, px = new Uint8ClampedArray(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, sky = y < 43, p = y / 43; px[i] = sky ? 27 + 213 * p : 13; px[i + 1] = sky ? 17 + 84 * p : 26; px[i + 2] = sky ? 64 : 58; px[i + 3] = 255; } const [r, , b] = rgb(paletteFrom(px).accent); expect(r).toBeGreaterThan(b); });
describe('tight lyric and beat sync', () => {
  it('falls through broken timestamps to readable text and rejects empty pastes', () => {
    const track = { title: 'Snooze', artist: 'SZA', duration: 201 };
    const song = songFromHit(hit({ syncedLyrics: '[00:01]♪', plainLyrics: 'One\nTwo' }), track);
    expect(song?.lines.map(l => l.text)).toEqual(['One', 'Two']);
    expect(songFromText('[00:01]♪', track)).toBeNull();
  });
  it('limits sustained corrections to ten percent even at slow playback speeds', () => {
    for (const speed of [1, 0.5, 0.001]) {
      let now = 0;
      const clock = new SongClock(() => now);
      clock.sync(30, true, speed);
      for (let i = 0; i < 2; i++) clock.sync(29, true, speed, 0, false);
      now = 1;
      expect(clock.get()).toBeCloseTo(30 + speed * 0.9, 5);
    }
  });
  const hit = (o: Partial<LrcHit>): LrcHit => ({ id: 1, trackName: 'Snooze', artistName: 'SZA', albumName: 'SOS', duration: 201, instrumental: false, hasWordSync: false, plainLyrics: 'x', syncedLyrics: '[00:01.00]x', ...o });
  it('prefers an exact-duration album cut over a 3s-shifted word-sync upload', () => {
    const t = { title: 'Snooze', artist: 'SZA', album: 'SOS', duration: 201 };
    const exactLine = hit({ albumName: 'SOS', duration: 201, hasWordSync: false });
    const shiftedWord = hit({ albumName: 'Single Video', duration: 204, hasWordSync: true });
    expect(scoreHit(exactLine, t)).toBeGreaterThan(scoreHit(shiftedWord, t));
  });
  it('cleans HTML entities and BOM/zero-width spaces from LRC lines and hydrates v2 word-sync stubs', async () => {
    const p = parseLrc('\uFEFF[00:01.00]I\u200B &amp; you&#39;re &quot;home&quot;');
    expect(p.lines[0].text).toBe('I & you\'re "home"');
    const stub: LrcHit = { id: 42, trackName: 'Snooze', artistName: 'SZA', albumName: 'SOS', duration: 201, instrumental: false, hasWordSync: true, hasLyricsfile: true, hasSyncedLyrics: true, plainLyrics: null, syncedLyrics: null };
    const full: LrcHit = { ...stub, lyricsfile: "version: '1.0'\nlines:\n- text: hi\n  start_ms: 1000\n  words:\n  - text: hi\n    start_ms: 1000\n", syncedLyrics: '[00:01.00]hi' };
    const calls: string[] = [];
    const res = await findLyrics({ title: 'Snooze', artist: 'SZA', album: 'SOS', duration: 201 }, 'auto', undefined, async (path) => {
      calls.push(path);
      if (path === 'v2/search') return [stub] as never;
      if (path === 'get/42') return full as never;
      return (path === 'get' ? null : []) as never;
    });
    expect(calls).toContain('v2/search');
    expect(calls).toContain('get/42');
    expect(res[0].hit.lyricsfile).toContain('start_ms: 1000');
  });
  it('hydrates v2 stubs during the first wave and skips fallback searches on a strong synced hit', async () => {
    const calls: string[] = [];
    const exactSynced: LrcHit = { id: 7, trackName: 'Snooze', artistName: 'SZA', albumName: 'SOS', duration: 201, instrumental: false, hasWordSync: false, plainLyrics: 'one', syncedLyrics: '[00:01.00]one' };
    const stub: LrcHit = { id: 9, trackName: 'Snooze', artistName: 'SZA', albumName: 'SOS', duration: 201, instrumental: false, hasWordSync: true, hasLyricsfile: true, hasSyncedLyrics: true, plainLyrics: null, syncedLyrics: null };
    const full: LrcHit = { ...stub, lyricsfile: "version: '1.0'\nlines:\n- text: one\n  start_ms: 1000\n  words:\n  - text: one\n    start_ms: 1000\n" };
    const res = await findLyrics({ title: 'Snooze', artist: 'SZA, Feature', album: 'SOS', duration: 201 }, 'auto', undefined, async (path, q) => {
      calls.push(`${path}:${q.artist_name ?? q.q ?? ''}`);
      if (path === 'v2/search') return [stub] as never;
      if (path === 'get/9') return full as never;
      if (path === 'get') return exactSynced as never;
      return [] as never;
    });
    expect(res[0].hit.id).toBe(9);
    expect(res[0].hit.lyricsfile).toContain('start_ms: 1000');
    expect(calls.filter(c => c.startsWith('search:Feature'))).toHaveLength(0);
    expect(calls.filter(c => c === 'search:')).toHaveLength(0);
  });
  it('keeps playback smooth under IPC jitter, ignores single late packets, and snaps on real seeks', () => {
    let now = 10;
    const c = new SongClock(() => now);
    c.sync(50, true, 1, 0, true);
    // Harsh 0..160ms late heartbeats every 3s must never snap or fast-forward jerk.
    let prev = c.get(now), maxRate = 0, minRate = 99;
    const jitters = [0.02, 0.15, 0.01, 0.18, 0.04, 0.11, 0.16, 0.02];
    for (let i = 1; i <= 800; i++) {
      now = 10 + i * 0.02;
      if (i % 150 === 0) c.sync(50 + i * 0.02 - jitters[(i / 150 - 1) % jitters.length], true, 1, 0, false);
      const cur = c.get(now), rate = (cur - prev) / 0.02;
      maxRate = Math.max(maxRate, rate); minRate = Math.min(minRate, rate);
      prev = cur;
    }
    expect(maxRate).toBeLessThanOrEqual(1.12);
    expect(minRate).toBeGreaterThanOrEqual(0.88);
    // Sustained genuine drift (+0.30s over two consecutive heartbeats) glides smoothly at ~1.10x.
    const d0 = c.get(now);
    c.sync(d0 + 0.30, true, 1, 0, false);
    expect(c.get(now)).toBeCloseTo(d0, 3); // 1st reading held for confirmation
    now += 0.02;
    const d1 = c.get(now);
    c.sync(d1 + 0.30, true, 1, 0, false);
    expect(c.get(now)).toBeCloseTo(d1, 3); // starts gently from current position, never jumps
    now += 0.5;
    expect(c.get(now) - d1).toBeCloseTo(0.55, 2); // 1.10x smooth glide
    // Single stale unforced backward packet (e.g. 2:44 -> 2:14 glitch) must be ignored.
    const beforeGlitch = c.get(now);
    c.sync(beforeGlitch - 30, true, 1, 0, false);
    expect(c.get(now)).toBeCloseTo(beforeGlitch, 3);
    // Explicit seek (force = true) jumps immediately.
    c.sync(90.0, true, 1, 0, true);
    expect(c.get(now)).toBeCloseTo(90.0, 3);
  });
  it('catches a kick transient between frames and supports Bluetooth delay buffering', () => {
    let now = 1;
    const bt = new BeatTracker(() => now);
    const cur = cursorAt(FIXTURES.en(), 1);
    const low = new Float32Array(32).fill(0.05);
    const kick = new Float32Array(32).fill(0.05); for (let i = 0; i < 7; i++) kick[i] = 0.9;
    bt.feed(low); bt.step(0.016, 0.016, true, cur);
    now = 1.008; bt.feed(kick);
    now = 1.016; bt.feed(low);
    const out = bt.step(0.016, 0.032, true, cur);
    expect(out.onset).toBe(true);
    expect(out.pulse).toBe(1);
    expect(out.bass).toBeGreaterThan(0.5);

    const delayed = new BeatTracker(() => now);
    delayed.setDelay(0.2);
    now = 2.0; delayed.feed(kick);
    now = 2.05; delayed.step(0.05, 0.05, true, cur);
    expect(delayed.live).toBe(false);
    now = 2.21; delayed.step(0.05, 0.21, true, cur);
    expect(delayed.live).toBe(true);
  });
});
