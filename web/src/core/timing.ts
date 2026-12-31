import type { Cursor, Line, Song, SyncKind, Word } from './types';
import { clusters, isRtl, isUnspaced, scriptOf, splitWords, syllables } from './text';

export interface RawWord { text: string; start: number; end?: number }
export interface RawLine { text: string; start: number; end?: number; words?: RawWord[]; /** other lines with the same time: spelled in Latin letters, translated */ trs?: string[] }
export interface RawSong { id?: string; title: string; artist: string; album?: string; duration: number; lang?: string; lines: RawLine[]; sync: SyncKind }

const EMPTY = /^[\s.…·•♪♫♬\-–—*~()[\]]*$/u;
/** Section labels some lyric files carry: [Chorus], (Verse 2). */
const LABEL = /^[[(](?:verse|chorus|bridge|intro|outro|hook|refrain|pre-?chorus|instrumental|interlude|solo)[^\])]*[\])]$/i;

const SHORT_WORD = /^(?:a|an|the|to|of|in|on|at|is|it|my|be|no|so|or|by|as|and|but|for|me|we|he|de|la|le|el|un|en|y|ke|ki|ka|ko|se|na|ne|ye|ya)$/iu;
const SOFT_PAUSE = /[,;:،、，]\s*["'”’)\]]*$/u;
const HARD_PAUSE = /(?:[.!?…]|—|–|।|。)\s*["'”’)\]]*$/u;

/** Share [start,end] between words by how long each takes to sing. `prosody` adds breath pauses and phrase-end sustain for line-synced lyrics. */
function spread(parts: { text: string; space: boolean }[], start: number, end: number, prosody = false): RawWord[] {
  const span = end - start;
  const wordW = parts.map((p, i) => {
    let v = syllables(p.text) + 0.35;
    if (!prosody) return v;
    const bare = p.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (SHORT_WORD.test(bare)) v *= 0.8;
    if (i === parts.length - 1 && parts.length > 1) v += 0.32;
    return v;
  });
  const pauseW: number[] = parts.map((p, i) => {
    if (!prosody || i === parts.length - 1) return 0;
    if (HARD_PAUSE.test(p.text)) return 0.52;
    if (SOFT_PAUSE.test(p.text)) return 0.34;
    return 0;
  });
  const sum = wordW.reduce((a, b) => a + b, 0) + pauseW.reduce((a, b) => a + b, 0) || 1;
  let t = start;
  return parts.map((p, i) => {
    const s = t;
    const dur = (span * wordW[i]) / sum;
    t += dur + (span * pauseW[i]) / sum;
    return { text: p.text, start: s, end: s + dur };
  });
}

/** Turn any lyric source into the timeline that themes read. */
export function buildSong(raw: RawSong): Song {
  const src: RawLine[] = [];
  for (const l of raw.lines.filter(l => !EMPTY.test(l.text) && !LABEL.test(l.text.trim())).sort((a, b) => a.start - b.start)) {
    const p = src[src.length - 1];
    // Two lines with one time: a translation under the original (sing the original), or two voices (sing both as one line).
    if (p && l.start - p.start < 0.05) { if (scriptOf(p.text) === scriptOf(l.text)) src[src.length - 1] = { ...p, text: `${p.text} ${l.text}`, end: Math.max(p.end ?? 0, l.end ?? 0) || undefined, words: undefined }; else (p.trs ??= []).push(l.text); continue; }
    src.push({ ...l });
  }
  const lines: Line[] = [], words: Word[] = [];
  src.forEach((l, li) => {
    const next = src[li + 1]?.start ?? Math.max(raw.duration, l.start + 4);
    const parts = splitWords(l.text, raw.lang);
    if (!parts.length) return;
    const syl = parts.reduce((a, p) => a + syllables(p.text), 0);
    // A held line end is unknown for line-synced lyrics: assume a natural pace, capped before long instrumental gaps.
    const natural = l.start + Math.max(0.6, syl * 0.34 + 0.45);
    const stretched = Math.min(Math.max(natural, l.start + (next - l.start) * 0.55), l.start + (natural - l.start) * 1.45 + 0.6);
    let end = l.end !== undefined && l.end > l.start && l.end < next - 0.02 ? l.end : Math.min(next, raw.sync === 'line' ? stretched : natural);
    if (end - l.start > 9) end = Math.min(end, Math.max(natural, l.start + 9));
    end = Math.max(end, l.start + 0.12);

    let timed: { text: string; space: boolean; start: number; end: number }[];
    const rw = l.words?.filter(w => w.text.trim()).sort((a, b) => a.start - b.start);
    if (rw?.length) {
      timed = [];
      rw.forEach((w, i) => {
        const wEnd = w.end ?? rw[i + 1]?.start ?? Math.max(end, w.start + 0.2);
        const raws = /\s$/.test(w.text) || i === rw.length - 1 || /^\s/.test(rw[i + 1]?.text ?? '');
        // Japanese/Chinese/Thai sources often time a whole phrase as one "word": split it and share the time.
        const sub = splitWords(w.text, raw.lang);
        const tt = spread(sub, w.start, Math.max(w.start + 0.05, wEnd));
        tt.forEach((x, k) => timed.push({ text: x.text, space: k === tt.length - 1 ? raws : sub[k].space, start: x.start, end: x.end! }));
      });
      // Pieces of one spaced word ("beau" "tiful") come back together.
      for (let i = timed.length - 2; i >= 0; i--) if (!timed[i].space && !isUnspaced(scriptOf(timed[i].text)) && !isUnspaced(scriptOf(timed[i + 1].text))) { timed[i] = { text: timed[i].text + timed[i + 1].text, space: timed[i + 1].space, start: timed[i].start, end: timed[i + 1].end }; timed.splice(i + 1, 1); }
    } else {
      const tt = spread(parts, l.start, end, raw.sync === 'line' || raw.sync === 'none');
      timed = tt.map((x, k) => ({ text: x.text, space: parts[k].space, start: x.start, end: x.end! }));
    }
    const script = scriptOf(l.text), rtl = isRtl(script), i = lines.length;
    const lw: Word[] = timed.map((w, k) => {
      const s = scriptOf(w.text);
      return { text: w.text, start: w.start, end: Math.max(w.end, w.start + 0.05), i: k, gi: words.length + k, line: i, space: w.space && k < timed.length - 1, script: s === 'other' ? script : s, rtl: s === 'other' ? rtl : isRtl(s) };
    });
    words.push(...lw);
    lines.push({ i, text: l.text.trim(), start: Math.min(l.start, lw[0].start), end: Math.max(end, lw[lw.length - 1].end), words: lw, script, rtl, ...(l.trs ? { tr: l.trs[l.trs.length - 1], trs: l.trs } : {}) });
  });
  // Lines and their trailing words must never overhang the next line's start.
  lines.forEach((l, i) => {
    const n = lines[i + 1];
    if (n && l.end > n.start) {
      l.end = Math.max(l.start + 0.1, n.start);
      for (const w of l.words) if (w.end > l.end) w.end = Math.max(w.start + 0.05, l.end);
    }
  });
  return { id: raw.id ?? `${raw.artist}–${raw.title}`, title: raw.title, artist: raw.artist, album: raw.album ?? '', duration: raw.duration, lines, words, sync: raw.sync, lang: raw.lang ?? '' };
}

/** Stand-in timeline when a song has no lyrics: title and artist take turns, so no style is ever blank. */
export function titleSong(title: string, artist: string, duration: number, album = ''): Song {
  const lines: RawLine[] = [], total = Math.max(duration || 240, 30);
  const parts = [title, artist, ...(album && album !== title ? [album] : [])].filter(Boolean);
  if (parts.length) for (let t = 1.2, i = 0; t < total - 3; t += 6.5, i++) lines.push({ text: parts[i % parts.length], start: t, end: t + 2.6 });
  return { ...buildSong({ title, artist, album, duration: total, lines, sync: 'line' }), sync: 'title' };
}

/** Unsynced lyrics: spread the lines across the song by how much there is to sing. */
export function untimedLines(text: string, duration: number): RawLine[] {
  const ls = text.split(/\r?\n/).map(s => s.trim()).filter(s => s && !EMPTY.test(s));
  const w = ls.map(l => splitWords(l).reduce((a, p) => a + syllables(p.text), 0) + 3);
  const sum = w.reduce((a, b) => a + b, 0) || 1, lead = Math.min(14, duration * 0.07), span = duration * 0.96 - lead;
  let t = lead;
  return ls.map((l, i) => { const s = t; t += (span * w[i]) / sum; return { text: l, start: s, end: s + (t - s) * 0.9 }; });
}

const last = <T,>(a: T[], ok: (x: T) => boolean) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ok(a[m])) lo = m + 1; else hi = m; } return lo - 1; };

export function cursorAt(song: Song | null, t: number): Cursor {
  if (!song || !song.lines.length) return { line: -1, word: -1, gi: -1, lineP: 0, wordP: 0, gap: true, untilNext: Infinity };
  const li = last(song.lines, l => l.start <= t);
  const untilNext = (song.lines[li + 1]?.start ?? Infinity) - t;
  if (li < 0) return { line: -1, word: -1, gi: -1, lineP: 0, wordP: 0, gap: untilNext > 1.2, untilNext };
  const l = song.lines[li], wi = last(l.words, w => w.start <= t), w = l.words[wi];
  const p = (a: number, b: number) => Math.min(1, Math.max(0, (t - a) / Math.max(0.001, b - a)));
  return { line: li, word: wi, gi: w ? w.gi : l.words[0].gi - 1, lineP: p(l.start, l.end), wordP: w ? p(w.start, w.end) : 0, gap: t > l.end + 0.5 && untilNext > 1.2, untilNext };
}
export { clusters };
