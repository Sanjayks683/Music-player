/** Reads a list of songs somebody brings: pasted text, a table from another app, an M3U playlist, a tracklist copied from a web page. */
import { cleanTitle, fold, firstArtist } from './lyrics';

export interface Listed { title: string; artist: string; /** seconds, 0 if unknown */ duration: number; album?: string; /** the other way to read the line, for the lyrics service to decide */ alt?: { title: string; artist: string } }
export type Way = 'pairs' | 'titles';
export interface SongList { songs: Listed[]; skipped: string[]; /** only a link, and those can't be read */ link: boolean; /** more songs than are taken at once */ cut: number; /** set when lines could be titles alone, or titles and artists in turn */ way?: Way }

const MAX = 5000, URLS = /\bhttps?:\/\/\S+|\b(?:open\.spotify\.com|music\.youtube\.com|youtu\.be|spotify:)\S+/giu;
const DASH = /\s+[-–—−]+\s+|\s*[–—]\s*|\s+[-–—−]+(?=\S)(?![-\d])/u, TIME = /(?:^|[\s([|,–—-])\[?\(?((?:\d{1,2}:)?\d{1,3}:\d{2})\)?\]?\s*$/u, ONLY_TIME = /^\[?\(?((?:\d{1,2}:)?\d{1,3}:\d{2})\)?\]?$/;
/** Things web pages put between songs. */
const CLUTTER = /^(?:e|explicit|now playing|lyrics|video|music video|mv|song|songs|save|play|add|more|share|title|artist|album|time|duration|date added|#|♪|♫|•|·|\.{3}|…|▶|►|\d+(?:\.\d+)?\s*[kmb]?\s*(?:plays|views|likes)|\d+\s+(?:minutes?|hours?|days?|weeks?|months?|years?)\s+ago|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{4}-\d{2}-\d{2})$/iu;
const secs = (s: string) => s.split(':').reduce((a, x) => a * 60 + +x, 0);
/** Longer than twenty minutes is a mix or a talk; then the number says nothing about the song. */
const sane = (n: number) => (n >= 30 && n <= 1200 ? Math.round(n * 10) / 10 : 0);
const unquote = (s: string) => s.trim().replace(/^["“”„«»'‘’`]+(.*?)["“”„«»'‘’`]+$/u, '$1').trim();
const wordy = (s: string) => /[\p{L}\p{N}]/u.test(s);
const tidy = (s: string) => s.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '').replace(/\s+/gu, ' ').trim();

/** One table row at a time, with quotes, doubled quotes and line breaks inside quotes. */
function table(text: string, sep: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && !cell.trim()) { q = true; cell = ''; } else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); } return rows.map(r => r.map(tidy));
}
const TITLE = /^(?:track|song|title|name|(?:track|song) ?(?:name|title)|titel|t[ií]tulo|titre|canci[oó]n|música)$/, ARTIST = /^(?:artists?|artist ?names?(?:\(s\))?(?: 1)?|artist\(s\)(?: name)?|artistname|track artists?|performers?|singers?|interpret|artista|artiste|k[uü]nstler)$/, ALBUM = /^(?:album|album ?(?:name|title)|movie|film)$/, LONG = /^(?:(?:track |song )?duration|length|time|duration ?[([_]?(?:ms|milliseconds|s|sec|seconds)[)\]]?|(?:track )?duration \(ms\)|total time|milliseconds|seconds)$/;
function csv(text: string): SongList | null {
  // Some put the name of the list above the names of the columns.
  for (const top of text.split('\n', 20).filter(l => l.trim()).slice(0, 3)) for (const sep of [',', ';', '\t', '|']) {
    if (!top.includes(sep)) continue; const names = table(top, sep)[0].map(s => s.toLowerCase().replace(/^#\s*/, '')), t = names.findIndex(n => TITLE.test(n)), a = names.findIndex(n => ARTIST.test(n)); if (t < 0 || a < 0) continue;
    const l = names.findIndex(n => ALBUM.test(n)), d = names.findIndex(n => LONG.test(n)), ms = d >= 0 && /ms|milli/.test(names[d]), out: Listed[] = [], skipped: string[] = [];
    for (const r of table(text.slice(text.indexOf(top) + top.length + 1), sep)) {
      if (r.every(c => !c)) continue; const title = r[t] ?? '', artist = r[a] ?? '', raw = d >= 0 ? r[d] ?? '' : ''; if (!wordy(title) || title.length > 300) { skipped.push(r.filter(Boolean).join(' · ')); continue; }
      const n = raw.includes(':') ? secs(raw) : parseFloat(raw.replace(',', '.')) || 0; out.push({ title, artist, duration: sane(ms || n > 10000 ? n / 1000 : n), ...(l >= 0 && r[l] ? { album: r[l] } : {}) });
    }
    return finish(out, skipped);
  }
  return null;
}
function m3u(rows: string[]): SongList {
  const out: Listed[] = [], skipped: string[] = []; let info: { d: number; s: string } | null = null, by = '', on = '';
  const add = (s: string, d: number) => { const x = line(s); if (x) out.push({ ...x, duration: sane(d) || x.duration, ...(on ? { album: on } : {}), ...(by && !x.artist ? { artist: by } : {}) }); else skipped.push(s); };
  for (const l of rows) {
    const m = l.match(/^#EXTINF:\s*(-?[\d.]+)([^,]*),(.*)$/iu);
    if (m) { if (info) add(info.s, info.d); info = { d: +m[1], s: m[3].trim() }; } else if (/^#EXTART:/i.test(l)) by = l.slice(8).trim(); else if (/^#EXTALB:/i.test(l)) on = l.slice(8).trim();
    else if (l && !l.startsWith('#')) { const file = l.split(/[\\/]/).pop()!.replace(/\?.*$/, '').replace(/\.\w{2,5}$/, ''); let f = file; if (/^\w+:\/\//.test(l)) try { f = decodeURIComponent(file); } catch { /* as it is */ } if (info?.s && !(info.d <= 0 && /^https?:/i.test(l))) add(info.s, info.d); else if (/^https?:/i.test(l)) skipped.push(info?.s || l); else add(f.replace(/_/g, ' ').replace(/^\d{1,3}(?:[\s.-]+)(?=\S)/, ''), info?.d ?? 0); info = null; by = on = ''; }
  }
  if (info) add(info.s, info.d); return finish(out, skipped);
}

/** Messages copied from a chat: "[12/12/2025, 21:03] Name: ", "12/12/25, 9:03 pm - Name: ". */
const CHAT = /^[\u200e\u200f]?\[?\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]\.?\s?m\.?)?\]?\s*(?:[-–]\s*)?[^:\n]{1,40}:\s+/iu;
/** "Artist - Title", "Title by Artist", a title alone. `naked`: numbers without a dot in front belong to the list, not the title. */
function line(raw: string, naked = false): Listed | null {
  let s = tidy(raw.replace(CHAT, '').replace(URLS, ' ')).replace(/^(?:[-*•·▪▸▶►♪♫🎵🎶✓✔➤→]+\s*)+/u, '').replace(/^#?\d{1,4}\s*[.):\]](?:\s+|(?=[^\s\d]))/u, '').replace(/^\[\d{1,4}\]\s*/, '').replace(/^#\d+\s+/, '').replace(/^(?:\d{1,2}:)?\d{1,2}:\d{2}\s*[-–—|]?\s*/, ''); if (naked) s = s.replace(/^\d{1,4}\s+(?:[-–—]\s+)?(?=\S)/, '');
  s = s.replace(/^i used shazam to discover\s+/i, '').replace(/^(?:now playing|listen(?:ing)? to|check out)\s*:?\s+/i, '').replace(/^here['’]s a song for you\s*(?:…|\.\.\.)?\s*/i, ''); if (/[:：]$/.test(s)) return null; let duration = 0; const m = s.match(TIME); if (m) { duration = sane(secs(m[1])); s = s.slice(0, m.index).replace(/[\s([|,–—-]+$/u, ''); }
  if (!/\p{L}/u.test(s) && !(wordy(s) && /[-–—]/.test(s)) || s.length > 220 || CLUTTER.test(s)) { if (!/^\d{1,4}$/.test(s)) return null; }
  if (s.includes('\t')) return null; const both = (a: string, b: string): Listed | null => { a = unquote(a); b = unquote(b); return wordy(a) && wordy(b) ? { title: b, artist: a, duration, alt: { title: a, artist: b } } : null; };
  // Titles of videos: song | film | actors | composer.
  const bars = s.split(/\s*[|｜]\s*/u).filter(wordy); if (bars.length > 2) return { title: unquote(bars[0]), artist: bars.slice(1).map(unquote).join(', '), duration };
  const bits = s.split(DASH).filter(x => wordy(x)); if (bits.length === 2) return both(bits[0], bits[1]); if (bits.length > 2) { const first = bits[0], rest = s.slice(s.indexOf(first) + first.length).replace(/^[\s–—−-]+/u, ''), last = bits[bits.length - 1], front = s.slice(0, s.lastIndexOf(last)).replace(/[\s–—−-]+$/u, ''); return { title: unquote(rest), artist: unquote(first), duration, alt: { title: unquote(front), artist: unquote(last) } }; }
  const by = s.match(/^(.+)\s+by\s+(.+?)\.?$/iu); if (by && wordy(by[1]) && wordy(by[2])) return { title: unquote(by[1]), artist: unquote(by[2]), duration, alt: { title: unquote(s), artist: '' } };
  const bar = s.split(/\s*[|｜~]\s*|\s+[·•/]\s+/u).filter(x => wordy(x) && !CLUTTER.test(x)); if (bar.length > 1) return both(bar[1], bar[0]);
  s = unquote(s); const tight = s.match(/^([^-]{2,})-([^-]{2,})$/); return wordy(s) ? { title: s, artist: '', duration, ...(tight ? { alt: { title: tight[2].trim(), artist: tight[1].trim() } } : {}) } : null;
}
/** Artists come back in a list, titles hardly ever: which of two columns holds them? Above 0 the first one. */
function lean(rows: [string, string][]): number {
  const key = (s: string) => fold(firstArtist(s)), rep = (i: 0 | 1) => rows.length - new Set(rows.map(r => key(r[i]))).size, crowd = (i: 0 | 1) => rows.filter(r => /,|&|\bfeat\b|\bft\b/iu.test(r[i])).length, aside = (i: 0 | 1) => rows.filter(r => /[([]|\bfrom\b|\bversion\b|\bremix\b/iu.test(r[i])).length;
  return (rep(0) - rep(1)) * 2 + (crowd(0) - crowd(1)) + (aside(1) - aside(0));
}
const orient = (songs: Listed[], first = 0) => { const two = songs.filter(s => s.alt && s.artist); if (two.length < 2) return songs; const l = lean(two.map(s => [s.artist, s.title])) || first; return l < 0 ? songs.map(s => (s.alt && s.artist && s.alt.artist ? { ...s, ...s.alt, alt: { title: s.title, artist: s.artist } } : s)) : songs; };

/** Tracklists copied from web pages: number, title, artist, album, date and length each on a line of their own. */
function stacked(rows: string[], how?: Way): SongList | null {
  const text = rows.filter(r => r && !(CLUTTER.test(r) && !/^\d+$/.test(r))), num = (r: string) => /^\d{1,4}\.?$/.test(r), clock = (r: string) => ONLY_TIME.test(r), words = text.filter(r => !num(r) && !clock(r));
  if (words.length < 2) return null; const times = text.filter(clock), groups: { w: string[]; d: number }[] = []; let g: { w: string[]; d: number } = { w: [], d: 0 }; const push = () => { if (g.w.length) groups.push(g); g = { w: [], d: 0 }; };
  // Numbers that count up are the list's own; "25" may well be an album.
  const own = new Set<number>(); let next = -1; text.forEach((r, i) => { if (num(r) && (next < 0 || parseInt(r) === next)) { own.add(i); next = parseInt(r) + 1; } }); const counted = own.size > 1;
  if (times.length > 1 && times.length * 5 >= words.length) text.forEach((r, i) => { if (clock(r)) { g.d = secs(r.replace(/[[\]()]/g, '')); push(); } else if (counted && own.has(i)) push(); else g.w.push(r); });
  else if (counted && own.size * 5 >= words.length) text.forEach((r, i) => { if (own.has(i)) push(); else g.w.push(r); });
  else {
    // Blank lines may hold the groups together.
    for (const r of rows) { if (!r) push(); else if (!CLUTTER.test(r) && !num(r) && !clock(r)) g.w.push(r); } push(); const n = groups.length, two = groups.filter(x => x.w.length >= 2 && x.w.length <= 4).length;
    if (!(n > 1 && two >= n * 0.8)) { groups.length = 0; if (how !== 'titles') for (let i = 0; i + 1 < words.length; i += 2) groups.push({ w: [words[i], words[i + 1]], d: 0 });
      const pairs = groups.map(x => [x.w[0], x.w[1]] as [string, string]), l = lean(pairs), way: Way = how ?? (words.length % 2 ? 'titles' : 'pairs');
      if (way === 'titles') return { ...finish(words.map(w => line(w)).filter(x => !!x), []), way };
      return { ...finish(orient(pairs.map(([a, b]) => ({ title: unquote(a), artist: unquote(b), duration: 0, alt: { title: unquote(b), artist: unquote(a) } })), 1), words.length % 2 ? [words[words.length - 1]] : []), way };
    }
  }
  push(); const ok = groups.filter(x => x.w.length > 1); if (ok.length < groups.length / 2) return null;
  return finish(orient(ok.map(x => ({ title: unquote(x.w[0]), artist: unquote(x.w[1].split(/\s+[•·]\s+/u)[0]), duration: sane(x.d), ...(x.w[2] && !/\d{4}$/.test(x.w[2]) ? { album: x.w[2] } : {}), alt: { title: unquote(x.w[1]), artist: unquote(x.w[0]) } })), 1), groups.filter(x => x.w.length < 2).map(x => x.w[0]));
}

function finish(songs: Listed[], skipped: string[]): SongList {
  const seen = new Set<string>(), out: Listed[] = []; for (const s of songs) { const k = fold(cleanTitle(s.title)) + '|' + fold(firstArtist(s.artist)); if (!seen.has(k)) { seen.add(k); out.push(s); } }
  return { songs: out.slice(0, MAX), skipped, link: false, cut: Math.max(0, out.length - MAX) };
}
export function readList(input: string, how?: Way): SongList {
  const text = input.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\0/g, ''), rows = text.split('\n').map(r => (wordy(r) ? r.trim() : '')); if (/^#EXT(?:M3U|INF)/im.test(text)) return m3u(rows);
  const sheet = csv(text); if (sheet?.songs.length) return sheet;
  // Rows in quotes without names on top are a table all the same.
  const quoted = rows.filter(r => /^".*"$/.test(r) && r.includes('","')).length * 2 > rows.filter(Boolean).length, rest = rows.map(r => (r && !tidy(r.replace(URLS, '')) ? '' : quoted ? table(r, ',')[0]?.join('\t') ?? '' : r)), full = rest.filter(Boolean); if (!full.length) return { songs: [], skipped: [], link: rows.some(Boolean), cut: 0 };
  if (full.length < 3 && input.match(URLS) && !full.some(r => line(r)?.artist)) return { songs: [], skipped: [], link: true, cut: 0 };
  // A table without names on top: title and artist in the first two columns of text.
  const tabs = full.filter(r => r.includes('\t')); if (tabs.length * 2 > full.length) { const out: Listed[] = [], skipped: string[] = []; for (const r of full) { const c = r.split('\t').map(tidy).filter(Boolean), d = c.find(x => ONLY_TIME.test(x)), w = c.filter(x => x !== d && wordy(x) && !/^\d+\.?$/.test(x)); if (w.length > 1) out.push({ title: unquote(w[0]), artist: unquote(w[1]), duration: d ? sane(secs(d.replace(/[[\]()]/g, ''))) : 0, ...(w[2] && !CLUTTER.test(w[2]) ? { album: w[2] } : {}), alt: { title: unquote(w[1]), artist: unquote(w[0]) } }); else if (w.length) { const x = line(w[0]); x ? out.push(x) : skipped.push(r); } } return finish(orient(out, 1), skipped); }
  const lead = full.map(r => r.match(/^(\d{1,4})\s+\S/)?.[1]).filter(Boolean).map(Number), naked = lead.length > 1 && lead.length >= full.length * 0.8 && lead.every((n, i) => !i || n === lead[i - 1] + 1), read = full.map(r => line(r, naked)), split = read.filter(x => x?.artist).length;
  if (split * 2 < read.filter(Boolean).length || full.filter(r => ONLY_TIME.test(r)).length * 5 >= full.length) {
    // One comma in most lines: "Title, Artist".
    const comma = full.filter(r => /^[^,]+,[^,]+$/.test(r)); if (!split && full.length > 1 && comma.length >= full.length * 0.8) return finish(orient(full.map((r, i) => { const x = read[i], [a, b] = (x?.title ?? '').split(/,\s*/); return x && b ? { title: unquote(a), artist: unquote(b), duration: x.duration, alt: { title: unquote(b), artist: unquote(a) } } : x; }).filter(x => !!x), 1), full.filter((_, i) => !read[i]));
    const s = stacked(rest, how); if (s?.songs.length) return s;
  }
  // "My favourites" on top of a list is no song.
  if (split > 2 && read[0] && !read[0].artist && split >= read.filter(Boolean).length - 1) read[0] = null;
  return finish(orient(read.filter(x => !!x)), full.filter((_, i) => !read[i]));
}
