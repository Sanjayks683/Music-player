/**
 * Shared engine for the Magnetic styles. A Formation says where every dot rests (a record, a rose); the engine lends its
 * dots to the words as they are sung, pulls them in on ramped springs, lets the finger or pen part them, and sends them home.
 */
import type { Env, Frame, Line, Song, ThemeInstance } from '../../core/types';
import { approach, clamp, rng, smooth } from '../../core/anim';
import { mix } from '../../core/color';
import { fontCss } from '../../core/fonts';
import { drawIcon, iconFor, type Icon } from '../../core/icons';
import { drawWord, fitCanvas, layoutWords, makeCanvas, type Block, type Placed } from '../../core/layout';
import { lineBoost } from '../../core/text';
import { DotGL, STRIDE } from './gl';
import { field, halfStroke, packing, type Packed } from './pack';

export interface Formation {
  n: number;
  /** 1 = this dot may be lent to words. */
  supply: Uint8Array;
  /** Where the words go: centre, preferred and widest width, height, usual number of rows. */
  text: { cx: number; cy: number; w0: number; w: number; h: number; rows: number };
  /** Resting dots fade within this many px of a letter. */
  clear: number;
  /** How much resting dots grow on the rim of the hole a finger or pen makes. */
  swell: number;
  /** Middle of the figure; dots are drawn in from around it. */
  mid: { x: number; y: number };
  /** Write the resting place, radius and opacity of every dot for this frame. `busy` 0..1: words are on show. */
  pose(f: Frame, busy: number, x: Float32Array, y: Float32Array, r: Float32Array, a: Float32Array): void;
}

interface PWord { it: Placed; icon: Icon | null; start: number; end: number; x0: number; y0: number; dir: number; ready: boolean; n: number; x: Float32Array; y: Float32Array; at: Float32Array; id: Int32Array; k: number; rel: number; slot: number; /** counted in the clearing map */ lit: boolean; mi: Uint16Array; mv: Float32Array }
interface Plan { line: Line; b: Block; pitch: number; need: number; half: number; words: PWord[]; out: number; first: number }

/** Dots leave this long before their word is sung, so it is whole as the voice arrives. */
const LEAD = 0.3, WORD_B = 16, HOME_B = 24, HELD = 40, LOOSE = 41, FIRM = 42, WORD_RAMP = 0.3, HOME_RAMP = 0.7, TRAIL = 7;
const THIN = new Set(['tamil', 'malayalam', 'telugu', 'kannada', 'sinhala', 'thai', 'lao', 'khmer', 'myanmar', 'devanagari', 'bengali', 'gurmukhi', 'gujarati', 'oriya', 'arabic', 'hebrew']);
/** Small closed loops fill in when these get heavy. */
const LOOPED = new Set(['thai', 'lao', 'khmer', 'myanmar']);
const EMPTY = new Float32Array(0);

export class Magnet implements ThemeInstance {
  private cv!: HTMLCanvasElement; private gl!: DotGL; private song: Song | null = null; private fm!: Formation; private plans = new Map<number, Plan>(); private live: Plan[] = [];
  private unit = 1; private dead = false; private fresh = true;
  // per dot
  private n = 0; private px = EMPTY; private py = EMPTY; private vx = EMPTY; private vy = EMPTY; private tx = EMPTY; private ty = EMPTY; private wr = EMPTY; private wn = EMPTY; private age = EMPTY; private hot = EMPTY; private slot = new Int16Array(0);
  /** Which resting place each dot goes back to; lent dots trade places so nobody crosses the whole figure. */
  private hm = new Int32Array(0); private out = new Int32Array(0); private outAt = new Int32Array(0); private nOut = 0;
  private hx = EMPTY; private hy = EMPTY; private ox = EMPTY; private oy = EMPTY; private hr = EMPTY; private ha = EMPTY; private data = EMPTY;
  private heat = new Float32Array(256); private slots: number[] = [];
  // free-dot lookup
  private gs = 26; private gw = 1; private gh = 1; private gStart = new Int32Array(0); private gCount = new Int32Array(0); private gItem = new Int32Array(0); private gOf = new Int32Array(0); private gridOk = false; private free = 0;
  // clearing around words
  private ms = 12; private mw = 1; private mh = 1; private mt = EMPTY; private mv = EMPTY; private mb = new Uint8Array(0); private maskOn = false; private box = [0, 0, 1, 1];
  // spring step matrices
  private A = new Float32Array(43); private B = new Float32Array(43); private C = new Float32Array(43); private D = new Float32Array(43);
  // finger / pen
  private tr: { x: number; y: number; s: number }[] = []; private lx = 0; private ly = 0; private pvx = 0; private pvy = 0; private pon = false; private rest = 0; private grip = 1;
  private job: { w: PWord; g: Generator<void, void> } | null = null; private busy = 0; private sig = ''; private rnd = rng(11); private strokes = new Map<string, { half: number; ink: number }>();

  constructor(private host: HTMLElement, private env: Env, private make: (env: Env) => Formation) { this.boot(); this.restyle(); }
  private boot() {
    this.cv = makeCanvas(this.host); this.gl = new DotGL(this.cv);
    this.cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (this.dead) return; const old = this.cv; setTimeout(() => { if (this.dead) return; old.remove(); this.boot(); fitCanvas(this.cv, this.env); this.tint(); this.maskOn = true; }, 60); }, { once: true });
  }
  private tint() { const c = this.env.colors; this.gl.colors(mix(c.text, c.bright, 0.55), c.bright); }
  setSong(s: Song | null) { this.song = s; this.plans.clear(); this.fresh = true; }
  restyle() {
    const { env } = this, sig = [env.w, env.h, env.scale, env.font.id, env.preview, env.reduceMotion].join(); fitCanvas(this.cv, env); this.tint(); if (sig === this.sig) return; this.sig = sig; this.unit = Math.min(env.w * 1.18, env.h * 1.6) / 1440; this.plans.clear(); this.fm = this.make(env); const n = (this.n = this.fm.n);
    const F = () => new Float32Array(n); this.px = F(); this.py = F(); this.vx = F(); this.vy = F(); this.tx = F(); this.ty = F(); this.wr = F(); this.wn = F(); this.age = F(); this.hot = F(); this.hx = F(); this.hy = F(); this.ox = F(); this.oy = F(); this.hr = F(); this.ha = F(); this.slot = new Int16Array(n).fill(-1); this.hm = Int32Array.from({ length: n }, (_, i) => i); this.out = new Int32Array(n); this.outAt = new Int32Array(n); this.nOut = 0; this.data = new Float32Array(n * STRIDE);
    this.gs = Math.max(8, 26 * this.unit); this.gw = Math.ceil(env.w / this.gs) + 1; this.gh = Math.ceil(env.h / this.gs) + 1; this.gStart = new Int32Array(this.gw * this.gh); this.gCount = new Int32Array(this.gw * this.gh); this.gItem = new Int32Array(n); this.gOf = new Int32Array(n);
    this.ms = Math.max(4, 12 * this.unit); this.mw = Math.ceil(env.w / this.ms) + 2; this.mh = Math.ceil(env.h / this.ms) + 2; this.mt = new Float32Array(this.mw * this.mh); this.mv = new Float32Array(this.mw * this.mh); this.mb = new Uint8Array(this.mw * this.mh); this.maskOn = true;
    this.fresh = true;
  }

  // ---------------------------------------------------------------- words → dots
  private weight(l: Line) { const w = l.words.some(x => LOOPED.has(x.script)) ? 500 : l.words.some(x => THIN.has(x.script)) ? 620 : l.words.some(x => x.script === 'han' || x.script === 'kana' || x.script === 'hangul') ? 560 : 520; return Math.min(this.env.font.max, Math.max(this.env.font.min, Math.min(w, this.env.font.weight + 60))); }
  /** Stroke thickness and ink coverage of a script in this font, both relative to the size. */
  private strokeOf(it: Placed, weight: number) {
    const key = it.word.script + weight + this.env.font.id; let v = this.strokes.get(key); if (v) return v;
    const S = 100, s = it.s, k = S / s.size, f = field(s.w * k + 80, 260, 1, c => { c.font = fontCss(this.env, S, weight); c.direction = s.rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(s.text, 40, 160); });
    let ink = 0; for (let i = 0; i < f.d.length; i++) if (f.d[i] > 0) ink++;
    v = { half: Math.max(0.02, halfStroke(f) / S || 0.05), ink: ink / Math.max(1, s.w * k * S) }; if (it.s.cl.length > 1) this.strokes.set(key, v); return v;
  }
  private plan(l: Line): Plan {
    let p = this.plans.get(l.i); if (p) return p;
    const { env, fm, unit } = this, T = fm.text, wt = this.weight(l), boost = Math.max(...l.words.map(w => lineBoost(w.script))), icons = l.words.map(w => iconFor(w)), lead = (s: number) => (w: { i: number }) => (icons[w.i] ? s * 1.16 : 0);
    // Everything scales with the size, so rows are tried at one reference size and only the winner is measured for real.
    const full = 0.085 * 1440 * unit * env.scale, wrap = (sz: number, W: number) => layoutWords(env, l.words, sz, W, { align: 'center', rtl: l.rtl, weight: wt, gap: 0.95, lead: lead(sz) }), wide = Math.max(...wrap(full, 1e6).items.map(i => i.s.w + i.lead));
    let size = full, r0!: Block, lh = 0, W = T.w0;
    fitting: for (let k = 0; k < 60; k++) {
      lh = size * 1.09 * boost; const max = T.rows + (size < full * 0.8 || env.scale > 1.15 ? 1 : 0), z = full / size, ws = [T.w0, (T.w0 + T.w) / 2, T.w]; if (wide > T.w) ws.push(Math.max(T.w, Math.min(env.w * 0.92, wide / z)));
      for (const w of ws) { W = w * z; r0 = wrap(full, W); if (wide <= W * 1.0001 && r0.rows.length <= max && r0.rows.length * lh <= T.h) break fitting; }
      size *= 0.96;
    }
    // Even out the rows: the narrowest block with the same number of them.
    const rows = r0.rows.length; let best = Math.min(W, r0.w * 1.001); if (rows > 1) { let lo = Math.max(wide, r0.w / rows), hi = best; for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (wrap(full, m).rows.length === rows) hi = m; else lo = m; } best = hi; }
    let b = wrap(size, (best * size) / full + 0.5); if (b.rows.length > rows) b = wrap(size, (best * size * 1.02) / full + 1);
    let half = 0, ink = 0, tot = 0; for (const it of b.items) { const s = this.strokeOf(it, wt); half += s.half * it.s.w; ink += s.ink * it.s.w; tot += it.s.w; } half /= tot || 1;
    // Two, three or four dots across a stroke, whichever keeps the dots closest to their natural size.
    const st = half * 2 * size, ideal = 4.7 * Math.max(unit, 0.2), min = env.preview ? 1.75 : 2.6; let n = 2; while (n < 5 && st / (n + 1) >= ideal * 0.75) n++;
    let pitch = clamp(st / n, min, ideal * 1.3); let supply = 0; for (let i = 0; i < fm.n; i++) supply += fm.supply[i];
    const need = (ink * size + b.items.reduce((a, i) => a + (i.lead ? size * size * 0.5 : 0), 0)) / (0.84 * pitch * pitch), cap = supply * 0.8; if (need > cap) pitch *= Math.sqrt(need / cap);
    const next = this.song?.lines[l.i + 1], lastW = l.words[l.words.length - 1], wait = next ? next.start - l.end : Infinity;
    let out = wait < 1.7 ? Math.max(l.end - 0.04, next!.start - 0.5)  : l.end + 0.7; out = Math.max(out, lastW.start + 0.24); if (next) out = Math.min(out, next.start - 0.13);
    const y0 = T.cy - (b.rows.length * lh) / 2 + lh / 2 + size * 0.35, r = rng(l.i * 977 + 5);
    const words = b.items.map((it): PWord => {
      const x0 = T.cx - b.w / 2 + it.x, y = y0 + it.row * lh, dx = x0 + it.s.w / 2 - fm.mid.x, dy = (y - size * 0.35 - fm.mid.y) * 1.6;
      return { it, icon: icons[it.word.i], start: it.word.start, end: it.word.end, x0, y0: y, dir: Math.atan2(dy, dx) + (r() - 0.5) * (Math.hypot(dx, dy) < size * 1.2 ? 5 : 1.4), ready: false, n: 0, x: EMPTY, y: EMPTY, at: EMPTY, id: new Int32Array(0), k: 0, rel: 0, slot: -1, lit: false, mi: new Uint16Array(0), mv: EMPTY };
    });
    p = { line: l, b, pitch, need, half, words, out, first: words[0].start - LEAD - 0.05 }; this.plans.set(l.i, p); if (this.plans.size > 8) for (const k of this.plans.keys()) if (Math.abs(k - l.i) > 3) this.plans.delete(k); return p;
  }
  /** Rasterise and pack one word, a little at a time. */
  private *build(p: Plan, w: PWord): Generator<void, void> {
    const { size } = p.b, s = w.it.s, pad = size * 0.5, up = Math.max(size * 1.1, s.asc + size * 0.12), dn = Math.max(size * 0.45, s.desc + size * 0.12), S = size * 0.98, ic = w.icon, q = Math.min(4, 3.8 / p.pitch), P: Packed[] = [], O = [[w.x0 - pad, w.y0 - up], [p.line.rtl ? w.x0 + s.w + size * 0.16 - 4 : w.x0 - size * 1.12 - 4, w.y0 - size * 0.86 - 4]];
    const f = field(s.w + pad * 2, up + dn, q, c => drawWord(c, s, pad, up)); yield; P.push(yield* packing(f, p.pitch)); if (ic) { const g = field(S + 8, S + 8, q, c => drawIcon(c, ic, 4, 4, S)); yield; P.push(yield* packing(g, p.pitch)); } yield;
    const n = P.reduce((a, b) => a + b.n, 0), X = new Float32Array(n), Y = new Float32Array(n), at = new Float32Array(n), ord = new Uint32Array(n), r = rng(w.it.word.gi * 31 + 3), dur = Math.min(0.24, (w.end - w.start) * 0.55), tx = new Float32Array(n), ty = new Float32Array(n), ta = new Float32Array(n);
    let j = 0; P.forEach((a, k) => { for (let i = 0; i < a.n; i++, j++) { tx[j] = a.x[i] + O[k][0]; ty[j] = a.y[i] + O[k][1]; const pr = k ? 0 : clamp((tx[j] - w.x0) / Math.max(1, s.w)); ta[j] = dur * (s.rtl ? 1 - pr : pr) + r() * 0.07 - 0.03; ord[j] = j; } });
    ord.sort((a, b) => ta[a] - ta[b]); for (let i = 0; i < n; i++) { X[i] = tx[ord[i]]; Y[i] = ty[ord[i]]; at[i] = ta[ord[i]]; }
    w.n = n; w.x = X; w.y = Y; w.at = at; w.id = new Int32Array(n).fill(-1); yield;
    // Which cells of the clearing map this word claims.
    const m = new Map<number, number>(), R = this.fm.clear, ms = this.ms, rc = Math.ceil(R / ms);
    for (let i = 0; i < n; i += 2) { const cx = X[i] / ms, cy = Y[i] / ms, ix = Math.round(cx), iy = Math.round(cy); for (let b = -rc; b <= rc; b++) for (let a = -rc; a <= rc; a++) { const gx = ix + a, gy = iy + b; if (gx < 0 || gy < 0 || gx >= this.mw || gy >= this.mh) continue; const v = 1.5 * (1 - (Math.hypot(gx - cx, gy - cy) * ms) / R); if (v <= 0) continue; const k = gy * this.mw + gx, o = m.get(k) ?? 0; if (v > o) m.set(k, Math.min(1, v)); } }
    w.mi = Uint16Array.from(m.keys()); w.mv = Float32Array.from(m.values()); w.ready = true;
  }
  /** Work on a word for `ms` milliseconds (Infinity = finish it now). */
  private prepare(p: Plan, w: PWord, ms: number) {
    if (w.ready) return; if (!this.job || this.job.w !== w) this.job = { w, g: this.build(p, w) }; const t = performance.now(); do if (this.job.g.next().done) { this.job = null; return; } while (performance.now() - t < ms);
  }

  // ---------------------------------------------------------------- lending dots
  private grid() {
    this.gridOk = true; const { gs, gw, gh, gStart, gCount, gItem, gOf, slot, px, py, n } = this, sup = this.fm.supply; gCount.fill(0); let m = 0;
    for (let i = 0; i < n; i++) { if (slot[i] >= 0 || !sup[i]) { gOf[i] = -1; continue; } let cx = (px[i] / gs) | 0, cy = (py[i] / gs) | 0; cx = cx < 0 ? 0 : cx >= gw ? gw - 1 : cx; cy = cy < 0 ? 0 : cy >= gh ? gh - 1 : cy; const c = cy * gw + cx; gOf[i] = c; gCount[c]++; m++; }
    let s = 0; for (let c = 0; c < gCount.length; c++) { gStart[c] = s; s += gCount[c]; gCount[c] = 0; } for (let i = 0; i < n; i++) { const c = gOf[i]; if (c >= 0) gItem[gStart[c] + gCount[c]++] = i; } this.free = m;
  }
  /** Take the free dot nearest to a point, searching outward cell by cell. */
  private grab(x: number, y: number): number {
    if (!this.free) return -1; const { gs, gw, gh, gStart, gCount, gItem, px, py } = this; let cx = Math.floor(x / gs), cy = Math.floor(y / gs); cx = clamp(cx, 0, gw - 1); cy = clamp(cy, 0, gh - 1); const far = Math.max(gw, gh);
    for (let r = 0; r <= far; r++) {
      let best = -1, bc = 0, bk = 0, bd = Infinity;
      for (let b = Math.max(0, cy - r); b <= Math.min(gh - 1, cy + r); b++) { const edge = b === cy - r || b === cy + r, st = edge || r === 0 ? 1 : 2 * r; for (let a = cx - r; a <= cx + r; a += st) { if (a < 0 || a >= gw) continue; const c = b * gw + a, e = gCount[c], s0 = gStart[c]; for (let k = 0; k < e; k++) { const i = gItem[s0 + k], u = px[i] - x, v = py[i] - y, d = u * u + v * v; if (d < bd) { bd = d; best = i; bc = c; bk = k; } } } }
      if (best >= 0) { const e = --gCount[bc]; gItem[gStart[bc] + bk] = gItem[gStart[bc] + e]; this.free--; return best; }
    }
    return -1;
  }
  private lend(p: Plan, w: PWord, k: number, snap: boolean) {
    if (!this.gridOk) this.grid(); const r = this.rnd, X = w.x[k], Y = w.y[k], u = r(), reach = 185 * this.unit * (0.06 + u * u), an = w.dir + (r() - 0.5) * 1.7, i = this.grab(X + Math.cos(an) * reach, Y + Math.sin(an) * reach); w.id[k] = i; if (i < 0) return; this.outAt[i] = this.nOut; this.out[this.nOut++] = i;
    this.slot[i] = w.slot; this.tx[i] = X; this.ty[i] = Y; this.wr[i] = p.pitch * 0.435; this.age[i] = 0;
    if (snap) { this.px[i] = X; this.py[i] = Y; this.vx[i] = this.vy[i] = 0; this.wn[i] = 1; this.age[i] = 1; return; }
    if (this.env.reduceMotion) return;
    // Leave sideways, so paths bend like filings drawn along field lines.
    const dx = X - this.px[i], dy = Y - this.py[i], sw = 1.5 + r() * 1.9; this.vx[i] = this.vx[i] * 0.4 + dy * sw + dx * 0.6; this.vy[i] = this.vy[i] * 0.4 - dx * sw + dy * 0.6;
  }
  private giveBack(i: number, slot: number) {
    if (i < 0 || this.slot[i] !== slot) return; this.slot[i] = -1; this.age[i] = 0; const { hm, hx, hy, ha, out, outAt } = this, x = this.px[i], y = this.py[i];
    // Trade for a close vacancy, preferring ones that show.
    let best = i, bd = Infinity; for (let k = 0; k < 26; k++) { const j = k ? out[(this.rnd() * this.nOut) | 0] : i, g = hm[j], u = hx[g] - x, v = hy[g] - y, d = (u * u + v * v) * (ha[g] > 0.05 ? 1 : 2.2); if (d < bd) { bd = d; best = j; } }
    const g = hm[best]; hm[best] = hm[i]; hm[i] = g; const l = out[--this.nOut], o = outAt[i]; out[o] = l; outAt[l] = o;
    if (this.env.reduceMotion) return; const dx = hx[g] - x, dy = hy[g] - y, s = 0.6 + this.rnd() * 1.3; this.vx[i] = -dy * s + dx * 0.3; this.vy[i] = dx * s + dy * 0.3;
  }
  private begin(p: Plan) { this.live.push(p); for (const w of p.words) { w.k = w.rel = 0; w.slot = -1; w.lit = false; } }
  private open(p: Plan, w: PWord) { this.prepare(p, w, Infinity); w.slot = this.slots.pop() ?? 0; this.heat[w.slot] = 1; }
  private maskFrom() { const mt = this.mt; mt.fill(0); for (const p of this.live) for (const w of p.words) if (w.lit && w.rel < w.n * 0.5) { const { mi, mv } = w; for (let i = 0; i < mi.length; i++) if (mv[i] > mt[mi[i]]) mt[mi[i]] = mv[i]; } this.maskOn = true; }

  private schedule(f: Frame, snap: boolean) {
    const ls = this.song?.lines; if (ls) for (let i = Math.max(0, f.cur.line); i <= Math.min(ls.length - 1, f.cur.line + 2); i++) { if (this.live.some(p => p.line === ls[i])) continue; if (ls[i].words[0].start - LEAD - 0.06 > f.t) break; const p = this.plan(ls[i]); if (f.t < p.out) this.begin(p); }
    // Paused or just landed here: finish any word that has begun instead of leaving it half built.
    let changed = false; const whole = snap || !f.playing;
    for (const p of this.live) {
      const N = p.words.length;
      for (const w of p.words) {
        const t0 = w.start - LEAD; if (f.t < p.out && f.t >= t0 - 0.03) { if (w.slot < 0) this.open(p, w); while (w.k < w.n && (whole || f.t >= t0 + w.at[w.k])) this.lend(p, w, w.k++, snap); if (!w.lit && w.k > w.n * 0.3) w.lit = changed = true; }
        if (f.t >= p.out && w.slot >= 0) { const a = p.out + (0.24 * w.it.word.i) / N, s = 0.24 / N + 0.06; const was = w.rel; while (w.rel < w.k && f.t >= a + (s * w.rel) / w.k) this.giveBack(w.id[w.rel++], w.slot); if (was < w.n * 0.5 && w.rel >= w.n * 0.5) changed = true; }
      }
    }
    const done = this.live.filter(p => f.t > p.out + 0.5 || f.t < p.first - 0.5);
    if (done.length) { for (const p of done) for (const w of p.words) if (w.slot >= 0) { while (w.rel < w.k) this.giveBack(w.id[w.rel++], w.slot); this.slots.push(w.slot); w.slot = -1; w.lit = false; } this.live = this.live.filter(p => !done.includes(p)); changed = true; }
    if (changed) this.maskFrom();
    // Prepare what comes next while nothing is urgent.
    if (!snap && ls) { for (let i = Math.max(0, f.cur.line); i <= Math.min(ls.length - 1, f.cur.line + 1); i++) { const p = this.plan(ls[i]), w = p.words.find(x => !x.ready); if (w) { this.prepare(p, w, 0.9); break; } } }
  }

  // ---------------------------------------------------------------- frame
  private springs(dt: number) {
    const calm = this.env.reduceMotion, set = (i: number, k: number, z: number) => { if (calm) z = 0.96; const w = Math.sqrt(k), wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt) / wd; this.A[i] = e * (c + z * w * s); this.B[i] = e * s; this.C[i] = -e * k * s; this.D[i] = e * (c - z * w * s); };
    // Pull grows with time since release: a slow lean, then a snap, like a magnet closing the last inch.
    for (let b = 0; b < WORD_B; b++) { const u = (b + 0.5) / WORD_B; set(b, 24 + 620 * u * u, 0.5 + 0.28 * u); }
    for (let b = 0; b < HOME_B; b++) { const u = (b + 0.5) / HOME_B; set(WORD_B + b, 16 + 210 * u * u, 0.72 + 0.16 * u); }
    set(HELD, 900, 0.82); set(LOOSE, 120, 0.36); set(FIRM, 620, 0.62);
  }
  private finger(f: Frame) {
    const p = f.pointer, on = p.power > 0.02, dt = Math.max(f.dt, 1e-3); let vx = 0, vy = 0;
    if (on && this.pon) { vx = (p.x - this.lx) / dt; vy = (p.y - this.ly) / dt; if (Math.hypot(p.x - this.lx, p.y - this.ly) > 320 * Math.max(0.3, this.unit)) vx = vy = 0; }
    this.pvx = approach(this.pvx, vx, dt, 0.022); this.pvy = approach(this.pvy, vy, dt, 0.022); this.pon = on;
    const sp = Math.hypot(this.pvx, this.pvy);
    // A pen left hovering in one place lets the words close back in, leaving only a dimple.
    this.rest = on && sp < 24 * this.unit ? this.rest + dt : 0; this.grip = approach(this.grip, this.rest > 1 ? 0.42 : 1, dt, this.rest > 1 ? 0.3 : 0.06);
    const step = 34 * Math.max(0.3, this.unit); for (const q of this.tr) q.s -= dt / 0.42; while (this.tr.length && this.tr[0].s <= 0) this.tr.shift();
    // A quick pen leaves a channel that closes behind it.
    if (on && !this.env.reduceMotion && sp > 260 * this.unit) { const l = this.tr[this.tr.length - 1]; if (!l || Math.hypot(l.x - p.x, l.y - p.y) > step) { this.tr.push({ x: p.x, y: p.y, s: Math.min(1, sp / (1500 * this.unit)) * p.power }); if (this.tr.length > TRAIL) this.tr.shift(); } }
    this.lx = p.x; this.ly = p.y; return on || this.tr.length > 0;
  }
  frame(f: Frame) {
    const swell = this.fm.swell, { n, px, py, vx, vy, tx, ty, wr, wn, age, hot, slot, hm, heat, hr, ha, data, A, B, C, D, mv, mt, mw, ms, unit, env } = this, dt = f.dt; const jump = f.seeked || this.fresh;
    // Resting places: keep last frame's too, so dots ride along with a turning figure instead of trailing it.
    if (!jump) { const a = this.ox, b = this.oy; this.ox = this.hx; this.oy = this.hy; this.hx = a; this.hy = b; } const busy = jump ? (f.cur.line >= 0 && !f.cur.gap ? 1 : 0) : this.live.some(p => f.t < p.out) ? 1 : 0; this.busy = jump ? busy : approach(this.busy, busy, dt, busy ? 0.12 : 0.35); this.fm.pose(f, this.busy, this.hx, this.hy, hr, ha); const hx = this.hx, hy = this.hy, ox = this.ox, oy = this.oy;
    if (jump) { this.fresh = false; for (let i = 0; i < n; i++) { hm[i] = i; px[i] = hx[i]; py[i] = hy[i]; } ox.set(hx); oy.set(hy); this.nOut = 0; vx.fill(0); vy.fill(0); wn.fill(0); hot.fill(0); age.fill(9); slot.fill(-1); this.live = []; this.slots = Array.from({ length: 256 }, (_, i) => 255 - i); heat.fill(0); mt.fill(0); this.tr = []; this.pon = false; }
    this.gridOk = false; this.schedule(f, jump); if (this.maskOn || jump) this.ease(jump ? 1e9 : dt);
    for (const p of this.live) for (const w of p.words) if (w.slot >= 0) heat[w.slot] = f.t < w.end ? 1 : Math.exp((w.end - f.t) * 5);
    this.springs(dt); const touch = this.finger(f), P = f.pointer, tr = this.tr, nt = tr.length;
    const grip = this.grip, R = 92 * Math.max(0.34, unit) * (0.55 + 0.45 * P.power) * (0.4 + 0.6 * grip), R2 = R * R, h2 = (0.66 * smooth(P.power) * grip) ** 2, cxp = P.x, cyp = P.y, drag = Math.min(1, (R * 0.55) / (Math.hypot(this.pvx, this.pvy) * 0.035 + 1e-3)) * 0.035, dvx = this.pvx * drag, dvy = this.pvy * drag, Rt = R * 0.82, Rt2 = Rt * Rt;
    let bx0 = P.x, bx1 = P.x, by0 = P.y, by1 = P.y; for (const q of tr) { bx0 = Math.min(bx0, q.x); bx1 = Math.max(bx1, q.x); by0 = Math.min(by0, q.y); by1 = Math.max(by1, q.y); } bx0 -= R; bx1 += R; by0 -= R; by1 += R;
    const wb = WORD_B / WORD_RAMP, hb = HOME_B / HOME_RAMP, wk = 1 - 2 ** (-dt / 0.05), hk = 1 - 2 ** (-dt / 0.2), cool = 2 ** (-dt / 0.16), minV = 26 * unit, expo = 0.0088, im = 1 / ms, pulse = f.beat.pulse, fly = 1 / (430 * unit); let front = 0, back = n;
    for (let i = 0; i < n; i++) {
      const s = slot[i], word = s >= 0, g = hm[i]; let X: number, Y: number, bk: number, ag = age[i]; if (ag < 4) age[i] = ag += dt;
      let rx = px[i], ry = py[i];
      if (word) { X = tx[i]; Y = ty[i]; rx -= X; ry -= Y; bk = ag < WORD_RAMP ? (ag * wb) | 0 : WORD_B - 1; }
      else { X = hx[g]; Y = hy[g]; rx -= ox[g]; ry -= oy[g]; bk = ag < HOME_RAMP ? WORD_B + ((ag * hb) | 0) : WORD_B + HOME_B - 1; }
      let ht = hot[i], lift = 0;
      if (touch && X > bx0 && X < bx1 && Y > by0 && Y < by1) {
        let ax = X, ay = Y;
        for (let k = 0; k < nt; k++) { const q = tr[k], ex = ax - q.x, ey = ay - q.y, d2 = ex * ex + ey * ey; if (d2 < Rt2) { const H = 0.4 * q.s * q.s, d = Math.sqrt(d2) + 0.01, m = Math.sqrt(H * Rt2 + (1 - H) * d2) / d; ax = q.x + ex * m; ay = q.y + ey * m; if (ht < 0.6 * q.s) ht = 0.6 * q.s; } }
        const ex = ax - cxp, ey = ay - cyp, d2 = ex * ex + ey * ey;
        if (d2 < R2 && h2 > 0) { const d = Math.sqrt(d2) + 0.01, m = Math.sqrt(h2 * R2 + (1 - h2) * d2) / d, e = 1 - d / R; ax = cxp + ex * m + dvx * e * e; ay = cyp + ey * m + dvy * e * e; lift = e * P.power * grip; ht = 1; bk = HELD; }
        rx -= ax - X; ry -= ay - Y; X = ax; Y = ay;
      }
      if (ht > 0.03) { if (bk !== HELD && ag > (word ? WORD_RAMP : HOME_RAMP * 0.5)) bk = word ? FIRM : LOOSE; ht *= cool; } hot[i] = ht;
      const ux = vx[i], uy = vy[i], nvx = C[bk] * rx + D[bk] * ux, nvy = C[bk] * ry + D[bk] * uy, x = X + A[bk] * rx + B[bk] * ux, y = Y + A[bk] * ry + B[bk] * uy; px[i] = x; py[i] = y; vx[i] = nvx; vy[i] = nvy;
      let w = wn[i]; w += word ? (1 - w) * wk : -w * hk; wn[i] = w;
      let a = ha[g], r = hr[g]; if (a <= 0.004 && w < 0.01) continue;
      const mx = (x * im + 0.5) | 0, my = (y * im + 0.5) | 0; if (mx >= 0 && my >= 0 && mx < mw) { const m = mv[my * mw + mx]; if (m > 0) { a *= 1 - 0.9 * m; r *= 1 - 0.3 * m; } }
      if (w > 0.01) { const he = word ? heat[s] : 0; r += (wr[i] * (1 + 0.07 * he * (1 + pulse)) - r) * w; a += (0.93 + 0.07 * he - a) * w; }
      const sp = Math.sqrt(nvx * nvx + nvy * nvy); let lx = 0, ly = 0;
      if (sp > minV) { let e = expo * (1 - minV / sp); const mxl = r * 3.6; if (sp * e > mxl) e = mxl / sp; lx = nvx * e; ly = nvy * e; let q = (sp - minV) * fly; if (q > 1) q = 1; a += (1 - a) * q * 0.85 * (a > 0.02 ? 1 : w); r *= 1 - 0.1 * q; }
      let tn = w; if (lift > 0 || ht > 0.05) { const q = lift > ht * 0.35 ? lift : ht * 0.35; a += (1 - a) * q * (a > 0.02 ? 0.95 : 0); r *= 1 + (word ? 0.07 : swell) * q; if (q > tn) tn = q; }
      if (a <= 0.012) continue; const o = (w > 0.5 ? --back : front++) * STRIDE; data[o] = x; data[o + 1] = y; data[o + 2] = lx; data[o + 3] = ly; data[o + 4] = r; data[o + 5] = a; data[o + 6] = tn;
    }
    const sx = env.w / ((this.mw) * ms), sy = env.h / (this.mh * ms);
    this.gl.draw(data, front, back, n, env.w, env.h, env.dpr, 0.4, this.box, sx, sy);
  }
  /** Fade the clearing toward where the words are now. */
  private ease(dt: number) {
    const { mv, mt, mb, mw, mh } = this, k = 1 - 2 ** (-dt / 0.07); let busy = false, x0 = mw, x1 = -1, y0 = mh, y1 = -1;
    for (let y = 0, i = 0; y < mh; y++) for (let x = 0; x < mw; x++, i++) { let v = mv[i]; const d = mt[i] - v; if (d > 0.004 || d < -0.004) { v += d * k; busy = true; } else v = mt[i]; mv[i] = v; mb[i] = v * 255; if (v > 0.008) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    this.maskOn = busy; const sx = this.ms / this.env.w, sy = this.ms / this.env.h; this.box = x1 < 0 ? [0, 0, 0, 0] : [clamp((x0 - 1) * sx), clamp((y0 - 1) * sy), clamp((x1 + 1) * sx), clamp((y1 + 1) * sy)]; this.gl.shade(mb, mw, mh);
  }
  destroy() { this.dead = true; this.gl.destroy(); }
}
