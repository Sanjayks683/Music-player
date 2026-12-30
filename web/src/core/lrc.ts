import { load as parseYaml } from 'js-yaml';
import type { RawLine, RawWord } from './timing';

const stamp = (m: string, s: string) => +m * 60 + parseFloat(s.replace(':', '.'));
const cleanText = (s: string) => s
  .replace(/[\uFEFF\u200B\u200E\u200F\u202A-\u202E\u2060]/g, '')
  .replace(/&amp;/g, '&')
  .replace(/&apos;|&#39;/g, "'")
  .replace(/&quot;/g, '"');
/** [mm:ss.xx] in front of lines and <mm:ss.xx> between words. Some files put spaces inside. */
const LINE = /\[\s*(\d{1,3})\s*:\s*(\d{1,2}(?:[.:]\d{1,3})?)\s*\]/g, WORD = /<\s*(\d{1,3})\s*:\s*(\d{1,2}(?:[.:]\d{1,3})?)\s*>/g;

/** LRC, including enhanced <mm:ss.xx> word stamps, repeated stamps, and [offset:]. */
export function parseLrc(text: string): { lines: RawLine[]; word: boolean } {
  const out: RawLine[] = []; let word = false;
  const off = -(parseFloat(text.match(/^\[offset:\s*([+-]?\d+)/im)?.[1] ?? '0') / 1000);
  for (const row of text.split(/\r?\n/)) {
    const st = [...row.matchAll(LINE)];
    if (!st.length) continue;
    const body = cleanText(row.slice(st[st.length - 1].index! + st[st.length - 1][0].length));
    const marks = [...body.matchAll(WORD)];
    const plain = body.replace(WORD, '').replace(/ {2,}/g, ' ').trim();
    for (const m of st) {
      const start = Math.max(0, stamp(m[1], m[2]) + off);
      let words: RawWord[] | undefined, end: number | undefined;
      if (marks.length && st.length === 1) {
        words = [];
        const head = body.slice(0, marks[0].index!);
        if (head.trim()) words.push({ text: head, start });
        marks.forEach((k, i) => {
          const txt = body.slice(k.index! + k[0].length, marks[i + 1]?.index ?? body.length), at = stamp(k[1], k[2]) + off;
          if (txt.trim()) words!.push({ text: txt, start: at }); else if (i === marks.length - 1) end = at;
        });
        words.forEach((w, i) => { w.end = words![i + 1]?.start ?? end; });
        word = true;
      }
      out.push({ text: plain, start, end, words });
    }
  }
  out.sort((a, b) => a.start - b.start);
  // An empty stamped line marks where the previous line stops.
  out.forEach((l, i) => { if (l.end === undefined && out[i + 1]) l.end = out[i + 1].start; });
  return { lines: out, word };
}

interface LfWord { text?: unknown; start_ms?: number; end_ms?: number }
interface LfLine { text?: unknown; start_ms?: number; end_ms?: number; words?: LfWord[] }

/** LRCLIB "lyricsfile" YAML: lines with real start/end and, for many songs, per-word stamps. */
export function parseLyricsfile(text: string): { lines: RawLine[]; word: boolean; lang?: string } | null {
  let d: { metadata?: { language?: string; offset_ms?: number }; lines?: LfLine[] };
  try { d = parseYaml(text) as typeof d; } catch { return null; }
  if (!d?.lines?.length) return null;
  const off = (d.metadata?.offset_ms ?? 0) / 1000; let word = false;
  const lines = d.lines.filter(l => typeof l.start_ms === 'number').map((l): RawLine => {
    const words = l.words?.filter(w => typeof w.start_ms === 'number').map(w => ({ text: cleanText(String(w.text ?? '')), start: w.start_ms! / 1000 + off, end: w.end_ms !== undefined ? w.end_ms / 1000 + off : undefined }));
    if (words?.length) word = true;
    // Word stamps left inside the text of a line: read them instead of singing them (keeping metadata.offset_ms).
    const raw = cleanText(String(l.text ?? '')); if (raw.search(WORD) >= 0) { const t = Math.max(0, l.start_ms! / 1000 + off), one = parseLrc(`[${Math.floor(t / 60)}:${(t % 60).toFixed(2)}]${raw}`); if (one.lines[0]) { word ||= one.word; return { ...one.lines[0], end: one.lines[0].end ?? (l.end_ms !== undefined ? l.end_ms / 1000 + off : undefined) }; } }
    return { text: raw, start: l.start_ms! / 1000 + off, end: l.end_ms !== undefined ? l.end_ms / 1000 + off : undefined, words: words?.length ? words : undefined };
  });
  return lines.length ? { lines, word, lang: d.metadata?.language } : null;
}
