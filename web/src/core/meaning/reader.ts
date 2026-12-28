/** The reader itself: cues, mood, pace, sections, motifs and world for one song. */
import type { Act, Cue, LineMood, Reading, World } from '../meaning';
import type { Song, Word } from '../types';
import { rng } from '../anim';
import { scriptOf, splitWords, syllables } from '../text';
import { FEELING, TINTS, WORLDS } from './acts';
import { readLine, tongueOf, type LineRead } from './cues';
import { sectionsOf } from './sections';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const round = (x: number) => Math.round(x * 1000) / 1000;
/** A bracketed "(From …)", "feat. …" or "Official Video" says nothing about the song. */
const titleText = (s: string) => s.replace(/\s*[([{【（].*?[)\]}】）]/gu, ' ').replace(/\s+[-–—|｜]\s+.*$/u, '').replace(/\s+(?:feat|ft)\.?\s.*$/iu, '').trim() || s;
const QUESTION = /[?？؟;]\s*["'”’)）]*\s*$/u, SHOUT = /[!！]\s*["'”’)）]*\s*$/u;

export function readSong(song: Song): Reading {
  const L = song.lines, tongue = tongueOf(song), lines = L.map(l => readLine(l.words, tongue)), cues: (Cue | null)[] = new Array(song.words.length).fill(null);
  L.forEach((l, i) => l.words.forEach((w, k) => { cues[w.gi] = lines[i].cues[k]; }));
  const title = readTitle(song, tongue), named = new Set(title.cues.filter(c => c).map(c => c!.act));

  // How often each act returns, counted once per line; chorus lines count each time they are sung.
  const seen = new Map<Act, number>(), own = new Map<Act, number>(), text = new Set<string>();
  L.forEach((l, i) => { const acts = new Map<Act, number>(); for (const c of lines[i].cues) if (c) acts.set(c.act, Math.max(acts.get(c.act) ?? 0, c.strength * (c.negated ? 0.5 : 1))); const fresh = !text.has(l.text); text.add(l.text); for (const [a, s] of acts) { seen.set(a, (seen.get(a) ?? 0) + s); if (fresh) own.set(a, (own.get(a) ?? 0) + s); } });
  const weight = (a: Act) => (seen.get(a) ?? 0) + (own.get(a) ?? 0) + (named.has(a) ? 2.5 : 0);
  const motifs = [...seen.keys()].filter(a => seen.get(a)! >= 1.2 || named.has(a)).sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1)).slice(0, 8), top = new Set(motifs.slice(0, 4));

  // Strength: what the song is about, what is held, what closes the line; not the same trick twice in a breath.
  const last = new Map<Act, number>(), done = new Set<Cue>();
  L.forEach((l, i) => {
    const per = l.words.map(w => (w.end - w.start) / Math.max(1, [...w.text].length)).sort((a, b) => a - b)[l.words.length >> 1] || 0.1;
    l.words.forEach((w, k) => {
      const c = lines[i].cues[k]; if (!c || done.has(c)) return; done.add(c); let s = c.strength;
      if (top.has(c.act) && seen.get(c.act)! > 1.5) s += 0.08; if (named.has(c.act)) s += 0.12;
      const end = song.words[c.to], long = song.sync === 'word' && end.end - w.start > 0.7 && (end.end - end.start) / Math.max(1, [...end.text].length) > per * 1.8; if (long) s += 0.1;
      if (c.to === l.words[l.words.length - 1].gi && l.words.length > 1) s += 0.06;
      const was = last.get(c.act); if (was !== undefined && w.start - was < 1.8) s *= 0.62; last.set(c.act, w.start); c.strength = round(clamp(s, 0.12, 1));
    });
  });

  // Syllables, not words, say how fast it feels: one Tamil word holds what English spreads over three.
  const speed = L.map(l => l.words.length / Math.max(0.6, l.end - l.start)), pace = paceOf(song, speed), sung = new Map<string, number>(), beat = L.map(l => l.words.reduce((a, w) => { let n = sung.get(w.text); if (n === undefined) sung.set(w.text, (n = syllables(w.text))); return a + n; }, 0)), rate = L.map((l, i) => beat[i] / Math.max(0.6, l.end - l.start)), fill = L.map((l, i) => { let n = 0, a = l.start - 6, b = l.start + 6; for (let j = i; j >= 0 && L[j].start >= a; j--) n += beat[j]; for (let j = i + 1; j < L.length && L[j].start <= b; j++) n += beat[j]; return n / 12; }), raw = L.map((l, i) => mood(lines[i], l.words, rate[i], fill[i], l.text));
  // A line keeps something of the lines around it, less so across a pause.
  const near = (i: number, j: number) => (raw[j] && Math.abs(L[j].start - L[i].start) < 14 ? raw[j] : raw[i]);
  const moods = L.map((l, i): LineMood => { const a = near(i, i - 1), b = near(i, i + 1); let lead: Cue | null = null; for (const c of lines[i].cues) if (c && (!lead || c.strength > lead.strength)) lead = c; return { valence: round(raw[i][0] * 0.6 + a[0] * 0.2 + b[0] * 0.2), energy: round(raw[i][1] * 0.6 + a[1] * 0.2 + b[1] * 0.2), lead, question: QUESTION.test(l.text), shout: SHOUT.test(l.text) }; });
  const sections = sectionsOf(song, moods.map(m => m.energy)); for (const s of sections) s.energy = round(s.energy);
  const span = L.reduce((a, l) => a + l.end - l.start, 0) || 1, mean = (f: (m: LineMood) => number) => L.reduce((a, l, i) => a + f(moods[i]) * (l.end - l.start), 0) / span, titleMood = title.cues.reduce((a, c) => a + (c ? (FEELING.get(c.act)?.[0] ?? 0) * (c.negated ? -0.4 : 1) : 0), 0);
  const valence = L.length ? round(clamp(mean(m => m.valence) * 1.3 + clamp(titleMood, -1, 1) * 0.12, -1, 1)) : 0, energy = L.length ? round(clamp(mean(m => m.energy), 0, 1)) : 0.4;
  const world = worldOf(song, lines, title, { valence, energy, pace }), seed = Math.floor(rng(`${song.title}|${song.artist}`)() * 2 ** 31);
  return { cues, lines: moods, sections, valence, energy, pace, world, motifs, seed };
}

function readTitle(song: Song, tongue: ReturnType<typeof tongueOf>): LineRead {
  const parts = splitWords(titleText(song.title)), words = parts.map((p, i): Word => { const script = scriptOf(p.text); return { text: p.text, start: i, end: i + 1, i, gi: i, line: 0, space: p.space, script, rtl: false }; });
  return words.length ? readLine(words, tongue) : { cues: [], feel: [], worlds: [] };
}

/** Words per second in the busiest stretch: the 85th percentile of ten-second windows, so one odd line does not decide. */
function paceOf(song: Song, speed: number[]): number {
  const W = song.words; if (song.sync === 'title' || !W.length) return 1;
  if (W.length < 12 || song.lines.length < 3) return round(clamp([...speed].sort((a, b) => a - b)[speed.length >> 1] ?? 1, 0.3, 9));
  const span = 10, counts: number[] = []; let a = 0;
  for (let b = 0; b < W.length; b += 2) { while (W[b].start - W[a].start > span) a++; const from = W[a].start, busy = Math.max(3, Math.min(span, W[b].end - from)); if (W[b].start - W[0].start > span * 0.6 || b > W.length - 3) counts.push((b - a + 1) / busy); }
  counts.sort((x, y) => x - y); return round(clamp(counts[Math.floor((counts.length - 1) * 0.85)] ?? 2, 0.3, 12));
}

/** [valence, energy] of one line on its own. */
function mood(r: LineRead, words: Word[], rate: number, fill: number, text: string): [number, number] {
  let v = 0, vn = 0, e = 0, en = 0; const done = new Set<Cue>();
  words.forEach((w, i) => {
    const c = r.cues[i], f = r.feel[i];
    if (c && !done.has(c)) { done.add(c); const [cv, ce] = FEELING.get(c.act) ?? [0, 0.5], s = c.strength; v += cv * s * (c.negated ? -0.35 : 1); vn += Math.abs(cv) * s * 0.75 + 0.12; e += (c.negated ? 0.4 : ce) * s; en += s; }
    else if (f && !c) { if (f[0]) { v += f[0] * 0.7; vn += 0.6; } if (f[1] !== 0.5) { e += f[1] * 0.6; en += 0.6; } }
  });
  const shout = SHOUT.test(text) || (/\p{Lu}{4,}/u.test(text) && !/\p{Ll}/u.test(text)), quick = clamp((rate - 1.6) / 5.4, 0, 1) * 0.5 + clamp((fill - 1.2) / 4.4, 0, 1) * 0.5;
  const said = en ? e / en : 0.45, valence = vn ? clamp(v / Math.max(0.8, vn), -1, 1) : 0;
  return [valence, clamp(said * (en ? 0.45 : 0.25) + quick * (en ? 0.45 : 0.6) + 0.08 + (shout ? 0.16 : 0), 0, 1)];
}

const STREET = new Set<World>(['club', 'city', 'battle', 'gold', 'road']);
/** A painted world: black songs are dark, green ones grow. */
const PAINT: Record<string, Act> = { [TINTS.black]: 'dark', [TINTS.green]: 'tree', [TINTS.blue]: 'sky', [TINTS.red]: 'fire' };
/** Scores every world by what the lyrics keep coming back to. */
function worldOf(song: Song, lines: LineRead[], title: LineRead, m: { valence: number; energy: number; pace: number }): World {
  const act = new Map<Act, number>(), hint = new Map<World, number>(), n = Math.max(1, lines.length), add = (r: LineRead, k: number) => {
    const best = new Map<Act, number>(); for (const c of r.cues) if (c) { const a = c.act === 'colour' ? PAINT[c.tint!] : c.act; if (a) best.set(a, Math.max(best.get(a) ?? 0, 0.72 * (c.strength / 0.72) ** 1.6 * (c.negated ? 0.35 : 1) * (a === c.act ? 1 : 0.6))); } for (const [a, s] of best) act.set(a, (act.get(a) ?? 0) + s * k);
    for (const w of new Set(r.worlds)) hint.set(w, (hint.get(w) ?? 0) + 0.6 * k);
  };
  // A line sung five times says it louder, but not five times louder.
  const times = new Map<string, number>(); lines.forEach((r, i) => { const t = song.lines[i].text, k = times.get(t) ?? 0; times.set(t, k + 1); add(r, 1 / (1 + k)); });
  const size = Math.max(6, Math.min(n, 60)) ** 0.75; for (const a of act.keys()) act.set(a, act.get(a)! / size); for (const w of hint.keys()) hint.set(w, hint.get(w)! / size); add(title, song.sync === 'title' ? 1 : 0.42);
  const score = new Map<World, number>(); for (const [w, list] of WORLDS) { let s = 0; for (const [a, k] of list) s += k * Math.min(1.1, act.get(a) ?? 0) ** 0.85; score.set(w, s + 1.1 * Math.min(1.2, hint.get(w) ?? 0)); }
  const up = (w: World, k: number) => score.set(w, score.get(w)! * k);
  if (m.energy > 0.5) { up('club', 1.2); up('battle', 1.15); up('storm', 1.1); up('dream', 0.8); up('night', 0.9); } else { up('club', 0.75); up('battle', 0.8); up('dream', 1.1); }
  if (m.valence > 0.15) { up('sunlit', 1.25); up('garden', 1.15); up('rain', 0.95); up('storm', 0.8); up('void', 0.4); } else if (m.valence < -0.12) { up('sunlit', 0.65); up('club', 0.8); up('garden', 0.85); up('rain', 1.1); up('void', 1.3); up('winter', 1.1); up('storm', 1.1); }
  const rest = [...score].filter(([w]) => w !== 'heart' && w !== 'void').sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)), [w, s] = rest[0];
  if (s >= 0.2) return w;
  // Fast and thin: rap that brushes past many pictures lives in the street.
  if (m.pace > 3.6 && m.energy > 0.48) { const street = rest.find(x => STREET.has(x[0]))!; return street[1] > s * 0.6 ? street[0] : 'city'; }
  // Too little to go on: love, emptiness, or simply how fast it is.
  const love = score.get('heart')!, empty = score.get('void')!; if (Math.max(love, empty) > Math.max(0.05, s * 0.6)) return empty > love * 2 && love < 0.06 ? 'void' : 'heart'; if (s >= 0.1) return w;
  if (m.pace > 4.2) return 'city'; if (m.energy > 0.52) return 'club'; return m.valence < -0.1 ? 'void' : m.valence > 0.1 ? 'sunlit' : 'heart';
}
