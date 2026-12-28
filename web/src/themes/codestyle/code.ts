/** Codestyle: the lyric typed out as a source file under a blinking red cursor. Shared by Codestyle and Codestyle Visual. */
import type { Env, Frame, Line, Song, ThemeInstance } from '../../core/types';
import { approach, clamp, lerp, prog, rng, smooth, spring } from '../../core/anim';
import { fromHsl, hex, mix, rgb, rgba, toHsl } from '../../core/color';
import { MONO } from '../../core/fonts';
import { drawIcon, iconFor, type Icon } from '../../core/icons';
import { drawWord, fitCanvas, layoutWords, makeCanvas, shape, type Shape } from '../../core/layout';
import { lineBoost } from '../../core/text';
import { ink } from '../constellation/fx';

const RED = '#ff3b30';
/** What a piece of code is, which decides its colour. */
type Role = 'kw' | 'fn' | 'id' | 'op' | 'str' | 'com' | 'num';
type Tok = [string, Role];
/** Something typed onto the page between t0 and t1. */
interface Run { row: number; x: number; w: number; t0: number; t1: number; kind: 'code' | 'word' | 'bars' | 'note'; s: Shape | null; role: Role; icon: Icon | null; ix: number; /** seconds the word is sung */ off: number }
interface Row { t0: number; runs: Run[]; /** lyric line it belongs to */ line: number; indent: number; guide: number }

/** How a line of lyric is dressed up. `open`/`close` hug the string; `wopen`/`wclose` are used when it has to wrap. */
interface Form { open: Tok[]; close: Tok[]; wopen: Tok[]; wclose: Tok[]; head?: Tok[]; tail?: Tok[]; quote: string; comment?: boolean }
const FNS = ['sing', 'hold', 'hum', 'glow', 'drift', 'echo', 'keep', 'play'], VARS = ['night', 'moon', 'light', 'heart', 'tide', 'sky', 'ember', 'echo', 'dawn', 'verse'], SLOW = ['rain', 'dawn', 'tide', 'dream', 'silence'], ONE = ['star', 'wave', 'spark', 'beat'], MANY = ['sky', 'sea', 'night', 'heart'];
const call = (pre: Tok[], fn: string): Form => ({ open: [...pre, [fn, 'fn'], ['(', 'op']], close: [[');', 'op']], wopen: [...pre, [fn, 'fn'], ['(', 'op']], wclose: [[');', 'op']], quote: '"' });
const FORMS: ((p: (a: string[]) => string) => Form)[] = [
  p => call([], p(FNS)),
  p => { const o: Tok[] = [['const ', 'kw'], [p(VARS), 'id'], [' = ', 'op']]; return { open: o, close: [[';', 'op']], wopen: [o[0], o[1], [' =', 'op']], wclose: [], quote: '"' }; },
  p => ({ ...call([], p(FNS)), head: [['if ', 'kw'], ['(', 'op'], [p(VARS), 'id'], [') {', 'op']], tail: [['}', 'op']] }),
  () => ({ open: [], close: [], wopen: [], wclose: [], quote: '', comment: true }),
  () => ({ open: [['return ', 'kw']], close: [[';', 'op']], wopen: [['return ', 'kw'], ['(', 'op']], wclose: [[');', 'op']], quote: '"' }),
  p => call([['await ', 'kw']], p(SLOW)),
  p => ({ ...call([], p(FNS)), head: [['for ', 'kw'], ['(', 'op'], ['const ', 'kw'], [p(ONE), 'id'], [' of ', 'kw'], [p(MANY), 'id'], [') {', 'op']], tail: [['}', 'op']] }),
  p => call([[p(VARS), 'id'], ['.', 'op']], 'push'),
  p => { const o: Tok[] = [['let ', 'kw'], [p(VARS), 'id'], [' = ', 'op']]; return { open: o, close: [[';', 'op']], wopen: [o[0], o[1], [' =', 'op']], wclose: [], quote: '`' }; },
  p => ({ ...call([], p(FNS)), head: [['while ', 'kw'], ['(', 'op'], [p(VARS), 'id'], [') {', 'op']], tail: [['}', 'op']] }),
];

export class Code implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private rows: Row[] = []; private runs: Run[] = []; private moves: { t: number; d: number }[] = [];
  private L = 0; private S = 0; private lh = 0; private x0 = 0; private maxW = 0; /** colour and strength per role */ private col = {} as Record<Role, [string, number]>; private cx = 0; private cw = 0; private bars: number[] = [];
  constructor(host: HTMLElement, private env: Env, private icons: boolean) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; this.write(); }
  restyle() { fitCanvas(this.cv, this.env); this.write(); }
  destroy() { this.cv.remove(); }
  private lyricFont = (z: number) => `700 ${z.toFixed(2)}px ${MONO}`;
  private codeFont = (z: number) => `400 ${z.toFixed(2)}px ${MONO}`;

  private palette() {
    const { text, accent, rimA, rimB } = this.env.colors, soft = (c: string, k: number) => { const [h, s, l] = toHsl(rgb(c)); return hex(fromHsl([h, Math.min(0.62, s * 0.66), lerp(l, 0.72, k)])); };
    const plain = toHsl(rgb(accent))[1] < 0.12;
    this.col = { kw: plain ? [text, 0.95] : [soft(rimB, 0.75), 1], fn: [plain ? mix(accent, '#ffffff', 0.45) : soft(rimA, 0.85), 1], id: plain ? [text, 0.74] : [mix(text, soft(rimA, 0.9), 0.35), 1], op: [text, 0.52], str: [plain ? accent : mix(accent, '#ffffff', 0.1), 1], com: [text, 0.44], num: [plain ? text : soft(accent, 0.8), 1] };
  }

  /** Lay out the whole file and decide when every character is typed. */
  private write() {
    const { env, song } = this, tall = env.w < env.h, u = Math.min(env.w, env.h * 1.6); this.rows = []; this.runs = []; this.moves = []; this.palette();
    this.L = Math.max(env.preview ? 11 : 13, u * (tall ? 0.047 : env.preview ? 0.042 : 0.036)) * env.scale; this.S = this.L * 0.84; const L = this.L, S = this.S; this.cw = shape('0', this.lyricFont(L), L).w; this.x0 = Math.max(env.w * (tall ? 0.135 : 0.12), this.cw * 2.6); this.maxW = env.w * 0.945 - this.x0;
    if (!song?.lines.length) { this.lh = L * 1.72; return; }
    this.lh = L * 1.66 * Math.max(...song.lines.map(l => Math.max(lineBoost(l.script), ...l.words.map(w => lineBoost(w.script))))); const r = rng(`${song.id}/code`), tab = this.cw * 2; this.bars = Array.from({ length: 64 }, () => 0.12 + 0.75 * r() * r());
    let clock = -1e9, x = 0, row: Row | null = null, stamp = -1e9;
    const line = (li: number, indent = 0) => { row = { t0: Infinity, runs: [], line: li, indent, guide: 0 }; this.rows.push(row); x = indent * tab; return row; };
    const push = (o: Partial<Run> & { t0: number; t1: number; w: number }) => { const run: Run = { row: this.rows.length - 1, x, kind: 'code', s: null, role: 'op', icon: null, ix: 0, off: 0, ...o }; run.t0 = Math.max(run.t0, stamp); run.t1 = Math.max(run.t1, run.t0 + 0.001); stamp = run.t0; if (row!.t0 === Infinity) row!.t0 = run.t0; row!.runs.push(run); this.runs.push(run); return run; };
    const width = (t: Tok[]) => t.reduce((a, k) => a + shape(k[0], this.codeFont(S), S).w, 0), chars = (t: Tok[]) => t.reduce((a, k) => a + k[0].length, 0);
    /** Type some syntax at the caret between two times. */
    const type = (t: Tok[], a: number, b: number) => { const n = chars(t) || 1; let k = 0; for (const [text, role] of t) { const s = shape(text, this.codeFont(S), S); push({ s, role, w: s.w, t0: lerp(a, b, k / n), t1: lerp(a, b, (k + text.length) / n) }); k += text.length; x += s.w; } clock = Math.max(clock, b); };
    const note = (text: string, a: number, b: number, li: number) => { line(li); type([['// ', 'com']], a, a + (b - a) * 0.12); let z = S; const w = shape(text, this.codeFont(z), z).w; if (w > this.maxW - x) z *= (this.maxW - x) / w; const s = shape(text, this.codeFont(z), z); push({ kind: 'note', role: 'com', s, w: s.w, t0: a + (b - a) * 0.12, t1: b }); };
    const wait = (a: number, b: number, li: number) => { line(li); type([['// ', 'com']], a, a + 0.15); push({ kind: 'bars', role: 'com', w: Math.min(this.maxW * 0.62, S * 0.55 * 44), t0: a + 0.15, t1: b }); clock = b; };

    // File header, typed during the intro.
    const first = song.lines[0].start, titled = song.sync === 'title', long0 = first > 7, begin = Math.min(0.35, first - 1), done = Math.min(first - 0.5, begin + 3), mid = lerp(begin, done, 0.5);
    note(song.title, begin, mid, -1); note(song.artist, mid + 0.02, done, -1); if (long0) wait(done + 0.7, first - 0.8, -1);

    let a = -1, b = -1, depthLine = 0;
    song.lines.forEach((l, i) => {
      const prev = song.lines[i - 1], next = song.lines[i + 1]; if (i === 0 || (i - depthLine >= 4 && r() < 0.8) || (prev && l.start - prev.end > 2.6)) { line(i); depthLine = i; }
      // Keep the shapes varied, but favour ones where the lyric fits on a single row.
      let k = 0, f!: Form; const long = this.zoom(l) < this.L; for (let go = 0; go < 4; go++) { do k = Math.floor(r() * FORMS.length); while (k === a || k === b || (k === 3 && (titled || r() < 0.5)) || (long && k !== 3 && FORMS[k](p => p[0]).head)); f = FORMS[k](p => p[Math.floor(r() * p.length)]); if (this.fits(l, f, width, tab)) break; } b = a; a = k;
      this.statement(l, f, { line, type, push, width, chars, get x() { return x; }, set x(v) { x = v; }, get clock() { return clock; } }, tab);
      const until = next ? next.start : Math.max(song.duration, l.end + 6); if (until - l.end > 3.4 && !titled) wait(Math.max(clock + 0.35, l.end + 0.7), until - 0.75, i);
    });
    // Remember how far the page moves and when, so scrolling is a pure function of time.
    let at = 0; this.rows.forEach((q, i) => { if (q.t0 < Infinity && i > at) { this.moves.push({ t: q.t0, d: i - at }); at = i; } });
  }

  private lead = (w: { text: string }) => (this.icons && iconFor(w.text) ? this.L * 1.24 : 0);
  /** Lyric size for a line: only smaller than usual when a single word is too long for the page. */
  private zoom(l: Line) { const L = this.L, wide = Math.max(...l.words.map(w => shape(w.text, this.lyricFont(L), L).w + this.lead(w))), room = this.maxW - this.cw * 5.4; return wide > room ? (L * room) / wide : L; }
  private wrap(l: Line, W: number) { return layoutWords(this.env, l.words, this.zoom(l), W, { rtl: l.rtl, font: this.lyricFont, lead: this.lead }); }
  private fits(l: Line, f: Form, width: (t: Tok[]) => number, tab: number) { return width(f.comment ? [['// ', 'com']] : f.open) + (f.quote ? width([[f.quote, 'str']]) * 2 : 0) + this.wrap(l, 1e9).w + width(f.close) <= this.maxW - (f.head ? tab : 0); }
  /** Wrap into as few rows as fit, then even them out so no word is left alone on the last one. */
  private even(l: Line, W: number) { const full = this.wrap(l, W), n = full.rows.length; if (n < 2) return full; let a = W / 2, b = W; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (this.wrap(l, m).rows.length > n) a = m; else b = m; } return this.wrap(l, b); }

  private statement(l: Line, f: Form, p: { line: (li: number, indent?: number) => Row; type: (t: Tok[], a: number, b: number) => void; push: (o: Partial<Run> & { t0: number; t1: number; w: number }) => Run; width: (t: Tok[]) => number; chars: (t: Tok[]) => number; x: number; readonly clock: number }, tab: number) {
    const { L } = this, q: Tok[] = f.quote ? [[f.quote, 'str']] : [], qw = p.width(q);
    const depth = f.head ? 1 : 0, one = this.wrap(l, 1e9), prefix: Tok[] = f.comment ? [['// ', 'com']] : f.open, inline = this.fits(l, f, p.width, tab), plus = p.width([[' +', 'op']]), inner = f.comment ? 0 : depth + 1;
    const block = inline ? one : this.even(l, this.maxW - inner * tab - (f.comment ? p.width(prefix) : qw * 2 + plus)), before: Tok[] = [...(f.head ?? []), ...(inline ? prefix : f.wopen), ...q], n = p.chars(before), start = l.words[0].start, a = Math.max(p.clock, start - clamp(n * 0.03, 0.22, 0.75)), b = Math.max(a + 0.02, start - 0.015), span = (from: number, to: number): [number, number] => [lerp(a, b, from / Math.max(1, n)), lerp(a, b, to / Math.max(1, n))];
    let k = 0; const lay = (t: Tok[]) => { const m = p.chars(t); p.type(t, ...span(k, k + m)); k += m; };
    const headRow = f.head ? p.line(l.i) : null; if (f.head) lay(f.head); if (inline || !f.comment) p.line(l.i, depth); if (!inline && !f.comment) lay(f.wopen);
    let end = b;
    block.rows.forEach((rw, ri) => {
      if (!inline) p.line(l.i, inner); const items = block.items.slice(rw.from, rw.to), left = Math.min(...items.map(i => i.x - (l.rtl ? 0 : i.lead)));
      const t0 = ri ? end : 0, t1 = ri ? Math.max(end + 0.01, Math.min(items[0].word.start - 0.01, end + 0.12)) : 0, put = (t: Tok[]) => (ri ? p.type(t, t0, t1) : lay(t));
      if (inline) lay(prefix); else if (f.comment) put(prefix); const bx = p.x + (l.rtl ? 0 : qw), wide = rw.w;
      // A right-to-left string opens at its right-hand quote and is typed leftwards.
      if (q.length) { if (l.rtl) p.x += qw + wide; put(q); }
      for (const it of items) { const w = it.word, x = (l.rtl ? bx + qw : bx) + it.x - left, typed = w.start + Math.min((w.end - w.start) * 0.82, Math.max(0.1, it.s.cl.length * 0.085)), ic = this.icons ? iconFor(w) : null; p.push({ kind: 'word', x, w: it.s.w, s: it.s, role: 'str', t0: w.start, t1: typed, icon: ic, ix: l.rtl ? x + it.s.w + L * 0.17 : x - it.lead + L * 0.06, off: Math.max(w.end, l.words[w.i + 1]?.start ?? l.end + 0.15) }); end = typed; }
      const lastRow = ri === block.rows.length - 1, after = bx + wide + (l.rtl ? qw * 2 : 0); if (q.length) { p.x = l.rtl ? bx : bx + wide; p.type(q, end, end + 0.03); end += 0.03; p.x = l.rtl ? after : p.x; } else p.x = bx + wide;
      if (!lastRow && !f.comment) { p.type([[' +', 'op']], end, end + 0.04); end += 0.04; } else if (lastRow) { const c = inline ? f.close : f.wclose.length ? [] : f.close; if (c.length) { p.type(c, end, end + 0.07); end += 0.07; } }
    });
    if (!inline && f.wclose.length) { p.line(l.i, depth); p.type(f.wclose, end + 0.01, end + 0.08); end += 0.08; }
    if (f.tail) { p.line(l.i); p.type(f.tail, end + 0.02, end + 0.07); if (headRow) headRow.guide = this.rows.length - 1 - this.rows.indexOf(headRow); }
  }

  /** Row the page is centred on, gliding from row to row. */
  private scroll(t: number) { let y = 0; for (const m of this.moves) { if (m.t > t) break; const a = t - m.t; y += m.d * (a > 1.6 || this.env.reduceMotion ? 1 : spring(a, 120, 21)); } return y; }

  frame(f: Frame) {
    const { c, env, L, S, lh, x0, rows, runs, song } = this, t = f.t, C = env.colors; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h); if (!song || !rows.length) { this.caret(f, x0, env.h * 0.5, true, 9); return; }
    let lo = 0, hi = runs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (runs[m].t0 <= t) lo = m + 1; else hi = m; } const now = runs[lo - 1], active = now ? now.row : 0;
    const at = this.scroll(t), anchor = env.h * 0.6, Y = (r: number) => anchor + (r - at) * lh, top = Math.max(0, Math.floor(at - anchor / lh) - 1), li = f.cur.line, ended = li >= 0 ? song.lines[li].end : 0, quiet = f.cur.gap && li >= 0 ? smooth((t - ended - 1.6) / 2.4) : 0;
    /** How present a statement is: 1 while sung, dimmer with every line that follows. */
    const fresh = li >= 0 ? smooth((t - song.lines[li].start + 0.35) / 0.55) : 1, level = (q: number) => { const d = li - q; return d < 0 ? 1 : d === 0 ? 1 : lerp(rank(d - 1), rank(d), d === 1 ? fresh : fresh); };
    for (let i = top; i <= active; i++) {
      const row = rows[i], y = Y(i); if (y < -lh * 0.4 || y > env.h + lh) continue; const lv = level(row.line) * lerp(1, 0.4, quiet), live = i === active, num = live ? 0.62 : 0.24;
      // Gutter number and the guide that ties a block together.
      const ns = shape(String(i + 1), this.codeFont(S * 0.8), S * 0.8); c.fillStyle = rgba(C.text, num * lerp(1, 0.6, quiet)); drawWord(c, ns, x0 - this.cw * 1.35 - ns.w, y);
      if (row.guide > 1) { const end = Math.min(row.guide - 1, active - i); if (end > 0) { c.fillStyle = rgba(C.text, 0.16 * lv); c.fillRect(x0 + this.cw * 0.18, y + lh * 0.34, Math.max(1, L * 0.02), end * lh); } }
      for (const r of row.runs) if (r.t0 <= t) this.run(f, r, x0 + r.x, y, lv, li >= 0 && row.line === li);
    }
    // Older rows dissolve at the top edge.
    const fade = c.createLinearGradient(0, S * 0.35, 0, env.h * 0.17); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.5, 'rgba(0,0,0,.5)'); fade.addColorStop(1, 'rgba(0,0,0,0)'); c.globalCompositeOperation = 'destination-out'; c.fillStyle = fade; c.fillRect(0, 0, env.w, env.h * 0.17); c.globalCompositeOperation = 'source-over';
    // The cursor sits where the next character goes.
    if (!now) { this.caret(f, x0, Y(0), f.seeked, 9); return; }
    const p = prog(t, now.t0, now.t1), s = now.s, rtl = !!s?.rtl; let off: number; if (now.kind === 'bars' || !s) off = now.w * p; else { const n = s.cl.length, k = Math.min(n, Math.floor(p * n + 0.0001) + (p < 1 ? 1 : 0)), e = k ? s.cl[k - 1] : null; off = e ? (rtl ? s.w - e.x : e.x + e.w) : 0; }
    const px = rtl ? x0 + now.x + now.w - off - this.cw - L * 0.05 : x0 + now.x + off + L * 0.05; this.caret(f, px, Y(now.row), f.seeked || Math.abs(px - this.cx) > this.cw * 9 || now.row !== this.lastRow, now.kind === 'bars' ? 9 : t - now.t1); this.lastRow = now.row;
  }
  private lastRow = -1;

  private run(f: Frame, r: Run, x: number, y: number, lv: number, current: boolean) {
    const { c, env, L, S } = this, C = env.colors, t = f.t, p = prog(t, r.t0, r.t1);
    if (r.kind === 'bars') {
      // Instrumental: a comment that fills up as the music plays, dancing while it is live.
      const w = S * 0.55, n = Math.floor(r.w / w), k = p * n, live = p < 1; for (let i = 0; i < Math.min(n, Math.ceil(k)); i++) { const v = live && !env.reduceMotion ? lerp(this.bars[i % 64] * 0.35, 1, f.beat.bands[Math.min(31, Math.floor((i / n) * 26) + 1)]) : this.bars[i % 64], h = L * (0.07 + 0.85 * clamp(v)) * clamp(k - i); c.fillStyle = rgba(i > k - 2 && live ? C.accent : C.text, (live ? lerp(0.34, 0.7, clamp(v)) : 0.26) * (live ? 1 : lv)); c.fillRect(x + i * w, y + L * 0.05 - h, w * 0.6, h); } return;
    }
    const s = r.s!; if (r.kind !== 'word') { const [hue, a] = this.col[r.role]; c.fillStyle = ink(hue, Math.min(1, a * lv * (r.kind === 'note' ? 1.25 : 1)), s.script, C.bg); this.typed(s, x, y, p); return; }
    // Lyric: brightest thing on the page, with the letter just typed still warm.
    const sung = current ? 1 - smooth((t - r.off) / 0.3) : 0, k = mix(C.text, C.bright, sung); c.fillStyle = ink(k, lerp(lv < 1 ? Math.min(1, lv * 1.18) : 0.9, 1, sung), s.script, C.bg); this.typed(s, x, y, p);
    const n = s.cl.length, each = (r.t1 - r.t0) / n; if (t < r.t1 + 0.24) for (let i = Math.max(0, Math.floor(p * n) - 4); i < Math.min(n, Math.floor(p * n + 0.0001) + 1); i++) { const a = (t - r.t0 - i * each) / 0.22; if (a < 0 || a >= 1) continue; const q = s.cl[i]; c.save(); c.beginPath(); c.rect(x + q.x - (s.rtl ? 0 : 0.5), y - L * 1.5, q.w + 0.5, L * 2.3); c.clip(); c.fillStyle = mix(C.accent, k, a); c.globalAlpha = 1 - a * a; drawWord(c, s, x, y); c.restore(); }
    if (r.icon) { const a = t - r.t0 - 0.04, z = L * 0.98, g = env.reduceMotion ? clamp(a / 0.15) : spring(a, 330, 15); if (a > 0) { c.save(); c.translate(x - r.x + r.ix + z / 2, y - L * 0.35); c.rotate((1 - g) * -0.42); c.scale(g, g); c.fillStyle = rgba(C.accent, Math.min(1, lv * 1.1)); drawIcon(c, r.icon, -z / 2, -z / 2, z); c.restore(); } }
  }

  /** Draw a run up to progress p, whole letters at a time, as one shaped piece so every script stays joined and ordered. */
  private typed(s: Shape, x: number, y: number, p: number) {
    const { c, L } = this; if (p >= 1) { drawWord(c, s, x, y); return; } const n = s.cl.length, k = Math.min(n, Math.floor(p * n + 0.0001) + 1), e = s.cl[k - 1]; c.save(); c.beginPath(); if (s.rtl) c.rect(x + e.x, y - L * 1.6, s.w - e.x + L * 0.3, L * 2.6); else c.rect(x - L * 0.3, y - L * 1.6, e.x + e.w + L * 0.3, L * 2.6); c.clip(); drawWord(c, s, x, y); c.restore();
  }

  /** `idle` = seconds since the last keystroke. Solid while typing, then blinking. */
  private caret(f: Frame, x: number, y: number, snap: boolean, idle: number) {
    const { c, L, env } = this; this.cx = snap || env.reduceMotion ? x : approach(this.cx, x, f.dt, 0.008); const rest = !f.playing || idle > 8, ph = ((!f.playing ? f.now : rest ? f.t : idle) % 1.06) / 1.06, on = !rest && idle < 0.4 ? 1 : rest ? 1 - smooth((ph - 0.5) / 0.08) + smooth((ph - 0.92) / 0.08) : 1 - smooth((ph - 0.52) / 0.07) + smooth((ph - 0.93) / 0.07), h = L * 1.18, w = this.cw * 0.94, k = clamp(on);
    if (k <= 0.01) return; const g = c.createRadialGradient(this.cx + w / 2, y - L * 0.35, 0, this.cx + w / 2, y - L * 0.35, L * 1.7), glow = 0.2 + f.beat.pulse * 0.1; g.addColorStop(0, rgba(RED, glow * k)); g.addColorStop(0.45, rgba(RED, glow * 0.28 * k)); g.addColorStop(1, rgba(RED, 0)); c.fillStyle = g; c.fillRect(this.cx + w / 2 - L * 1.7, y - L * 2.05, L * 3.4, L * 3.4); c.fillStyle = rgba(RED, k); c.beginPath(); c.roundRect(this.cx, y - L * 0.94, w, h, L * 0.045); c.fill();
  }
}
const rank = (d: number) => (d <= 0 ? 1 : d === 1 ? 0.62 : d === 2 ? 0.5 : d === 3 ? 0.42 : 0.36);
