/**
 * Ink: each word is a few drops of luminous ink let into dark, still water. It unfolds from the drops, curls, and settles into
 * exact letters; when the line is over the current takes it apart and the next line blooms through what is left.
 * What a word looks like at any moment is worked out from song time alone (WORD_F unwinds it through fixed eddies), so jumps are
 * safe. water.ts adds a live fluid underneath, which the finger or the S Pen can stir; it never moves a word for long.
 */
import type { Env, Frame, Song, ThemeInstance, ThemeModule, Word } from '../../core/types';
import type { Script } from '../../core/types';
import { clamp, lerp, outCubic, rng, smooth } from '../../core/anim';
import { mix, rgb } from '../../core/color';
import { fontCss } from '../../core/fonts';
import { drawIcon, type Icon } from '../../core/icons';
import { ICONS } from '../../core/icons/data';
import { drawWord, layoutWords, shape, type Shape } from '../../core/layout';
import { read, type Reading } from '../../core/meaning';
import { FULL_V, PASS_V, Pane } from '../neon/kit';
import { rowsOf, unitAt, unitsOf, type Unit } from '../neon/phrase';
import { DYE_F, EDDY_F, FOLD_F, FOLD_V, PAGE_F, PART_F, RING_F, RING_V, SOAK_F, WORD_F, WORD_V } from './shaders';
import { WATER, Water } from './water';

const SETS: Record<string, [string, string]> = { eddy: [PASS_V, EDDY_F], fold: [FOLD_V, FOLD_F], word: [WORD_V, WORD_F], soak: [WORD_V, SOAK_F], part: [FULL_V, PART_F], ring: [RING_V, RING_F], shade: [PASS_V, DYE_F], page: [FULL_V, PAGE_F], ...WATER };
const UNITS = { uM: 0, uV: 0, uX: 1, uN: 2, uD: 3 };
const OPTICAL: Partial<Record<Script, number>> = { han: 0.9, kana: 0.88, hangul: 0.92, tamil: 0.86, malayalam: 0.86 };
type RGBf = [number, number, number];
const f3 = (c: string): RGBf => { const [r, g, b] = rgb(c); return [r / 255, g / 255, b / 255]; };

/** One word on stage. Lengths in em of its own size; x,y = left end of the baseline, px on the page. */
interface Spot { w: Word | null; icon: Icon | null; font: string; s: Shape | null; em: number; x: number; y: number; wide: number; x0: number; x1: number; y0: number; y1: number; drops: [number, number][]; key: string; seed: number; lead: boolean; start: number; end: number; tint: RGBf | null }
/** One word at one moment. */
interface Look { sc: Scene; s: Spot; a: number; p: number; e: number; dur: number; warp: number; blur: number; on: number; hot: number; front: number; dx: number; dy: number; /** rectangle to draw, em */ x0: number; y0: number; x1: number; y1: number; /** its place in the fold maps, or null when nothing moves */ map: [number, number, number, number] | null }
interface Scene { u: Unit; spots: Spot[]; seed: number; energy: number; /** where the current carries this line off to */ gx: number; gy: number; stay: number }
interface Sheet { tex: WebGLTexture; x: number; y: number; w: number; h: number; /** how much finer than usual it is, in blur levels */ fine: number; used: number }
let paper: OffscreenCanvasRenderingContext2D | null = null;
const PAD = 0.34;

class Ink implements ThemeInstance {
  private pane: Pane; private water: Water; private song: Song | null = null; private r: Reading | null = null; private units: Unit[] = []; private scenes = new Map<number, Scene>(); private sheets = new Map<string, Sheet>(); private tick = 0; private gen = 0; private made = 0; private eddy: WebGLTexture | null = null; private hit = -1; private left = -1; private px = 0; private py = 0; private touching = false; private pal = { body: [1, 1, 1] as RGBf, hot: [1, 1, 1] as RGBf, a: [0, 0, 1] as RGBf, b: [1, 0, 1] as RGBf }; private mark!: Icon; private idle: Unit; private drip = 0; private late = 0; private pace = 0.016; /** seconds until the push map has died away */ private stirred = 0; private rested = new Set<Spot>(); private restOf = -9; /** the line before, as one picture, while it comes apart */ private gone: { i: number; spots: Set<Spot> } | null = null;
  constructor(host: HTMLElement, private env: Env) { this.idle = { i: 0, line: -1, words: [], rtl: false, start: -1e9, end: 1e9, arrive: -1e9, leave: 1e9, seed: 9 }; this.pane = new Pane(host, env, 'ink'); this.pane.core.compile(SETS, UNITS); this.gen = this.pane.core.gen; this.water = new Water(this.pane, env); this.restyle(); }

  setSong(s: Song | null) { this.song = s; this.r = s ? read(s) : null; this.plan(); }
  restyle() { this.pane.size(); this.forget(); const C = this.env.colors; this.pal = { body: f3(mix(C.text, C.bright, 0.45)), hot: f3(C.bright), a: f3(C.rimA), b: f3(C.rimB) }; this.plan(); }
  private forget() { const gl = this.pane.gl; if (this.gen === this.pane.core.gen) for (const s of this.sheets.values()) gl.deleteTexture(s.tex); this.sheets.clear(); }
  private plan() { this.scenes.clear(); this.restOf = -9; this.gone = null; this.hit = this.left = -1; const { env, song } = this; this.units = song && song.lines.length ? unitsOf(song, env, env.h > env.w ? 17 : 20, 0.3) : [this.idle]; this.mark = this.pick(); }
  private pick(): Icon { const n = new Map<string, { i: Icon; k: number }>(); this.r?.cues.forEach(c => { const i = c && !c.negated ? c.icon : null; if (i && MARKS.has(i.id)) { const e = n.get(i.id) ?? { i, k: 0 }; e.k += c!.strength; n.set(i.id, e); } }); const top = [...n.values()].sort((a, b) => b.k - a.k)[0]; if (top) return top.i; const d = ICONS.find(x => x[0] === 'drop') ?? ICONS[0]; return { id: d[0], d: d[1] }; }

  /** Set one line: rows of similar width, the weightiest word a little larger, rows drifting off centre. */
  private scene(i: number): Scene {
    let sc = this.scenes.get(i); if (sc) return sc; const { env, r } = this, u = this.units[i], R = rng(u.seed ^ 0x2f1b), tall = env.h > env.w, U = Math.min(env.w, env.h * 1.5), n = u.words.length, spots: Spot[] = [], k0 = Math.min(1.12, Math.max(0.6, env.scale)), notch = env.notch, side = notch && tall ? notch.x + notch.w : 0, W = (env.w * (tall ? 0.86 : 0.8) - side * 2) * k0, H = env.h * (tall ? 0.6 : 0.62) * k0, energy = u.line >= 0 && r ? r.lines[u.line].energy : 0.35, weight = clamp(env.font.weight - 100, 500, 650);
    if (!n) { const em = Math.min(H * 0.62, W * 0.4); spots.push({ w: null, icon: this.mark, font: '', s: null, em, x: env.w / 2 - em / 2, y: env.h * 0.47 + em / 2, wide: 1, x0: 0, x1: 1, y0: -1, y1: 0, drops: [[0.5, -0.5], [0.3, -0.25], [0.7, -0.75]], key: `#${this.mark.id}`, seed: R(), lead: false, start: Math.max(u.arrive, -1e9) + 0.5, end: u.leave, tint: null }); }
    else {
      const F = (s: number) => fontCss(env, s, weight), ref = F(100), size = (w: Word) => OPTICAL[w.script] ?? 1, sh = (w: Word) => shape(w.text, ref, 100), cue = (w: Word) => r?.cues[w.gi] ?? null, score = (w: Word) => { const c = cue(w), l = [...w.text].length; return (c ? 1 + c.strength : 0) + Math.min(1, l / 7) - (l < 3 ? 1.2 : 0) + w.i * 0.02; }, lead = [...u.words].sort((a, b) => score(b) - score(a))[0], loud = n > 2 && n < 9 && R() < 0.75;
      const gap = 0.27, ws = u.words.map(w => (sh(w).w / 100) * size(w) + (w.space ? gap : 0)); type Row = { words: Word[]; k: number; w: number; a: number; d: number };
      const measure = (words: Word[], k: number): Row => { let w = 0, a = 0.5, d = 0.05; words.forEach((x, q) => { const s = sh(x), o = size(x); w += (s.w / 100) * o + (q < words.length - 1 && x.space ? gap : 0); a = Math.max(a, (s.asc / 100) * o); d = Math.max(d, (s.desc / 100) * o); }); return { words, k, w: w * k, a: a * k, d: d * k }; };
      let rows: Row[] = [], em = 0; const cap = (n === 1 ? 0.27 : n < 4 ? 0.21 : 0.18) * U * env.scale; for (let q = 1; q <= Math.min(5, n); q++) { const rr = rowsOf(u.words, ws, q).map(x => measure(x, loud && x.includes(lead) && x.length <= 3 ? 1.35 : 1)), w = Math.max(...rr.map(x => x.w)), h = rr.reduce((a, x, j) => a + x.a + x.d + (j ? 0.24 : 0), 0), e = Math.min(W / w, H / h, cap) * (1 - q * 0.015); if (e > em) { em = e; rows = rr; } }
      const tot = rows.reduce((a, x, j) => a + x.a + x.d + (j ? 0.24 : 0), 0) * em; let y = env.h * (0.49 + (rows.length < 3 ? (i % 2 ? 0.035 : -0.035) : 0)) - tot / 2, order = 0; if (notch && !tall) y = Math.max(y, notch.h + em * 0.1);
      rows.forEach((ro, ri) => {
        y += ri ? 0.24 * em : 0; const base = y + ro.a * em; y = base + ro.d * em; const free = Math.max(0, W - ro.w * em), off = rows.length > 1 ? (ri % 2 ? 1 : -1) * (u.seed % 2 ? 1 : -1) * Math.min(free * 0.22, em * 0.7) * (0.5 + 0.5 * R()) : 0; let x = env.w / 2 - (ro.w * em) / 2 + off;
        const b = layoutWords(env, ro.words, 100, 1e9, { align: 'left', rtl: u.rtl, font: F }), vis = [...b.items].sort((p, q) => p.x - q.x);
        vis.forEach((it, vi) => {
          const w = it.word, s = it.s, e = em * ro.k * size(w), wide = s.w / 100, nd = Math.min(3, Math.max(1, Math.round(s.cl.length / 3.2))), mid = (s.asc - Math.max(0, s.desc)) / 200, seed = (((u.seed >>> 3) + w.gi * 97) % 1009) / 1009, D: [number, number][] = [], Q = rng(w.gi * 31 + u.seed); for (let d = 0; d < nd; d++) { const p = (d + 0.5 + (Q() - 0.5) * 0.4) / nd; D.push([(w.rtl ? 1 - p : p) * wide, -mid + (Q() - 0.5) * 0.3]); }
          spots.push({ w, icon: null, font: F(100), s, em: e, x, y: base, wide, x0: -0.1, x1: wide + 0.1, y0: -s.asc / 100, y1: s.desc / 100, drops: D, key: w.text, seed, lead: w === lead, start: w.start, end: w.end, tint: cue(w)?.tint && !cue(w)!.negated ? f3(cue(w)!.tint!) : null }); order++;
          const nx = vis[vi + 1]; x += wide * e + (nx && (w.i < nx.word.i ? w : nx.word).space ? gap * em * ro.k : 0);
        });
      });
      spots.sort((a, b) => a.start - b.start);
    }
    const a = R() * 0.9 - 0.45 + (R() < 0.5 ? 0 : Math.PI); this.scenes.set(i, (sc = { u, spots, seed: R(), energy, gx: Math.cos(a), gy: Math.sin(a) * 0.5 - 0.35, stay: Math.min(lerp(1.5, 0.95, energy), Math.max(0.35, (this.units[i + 1]?.leave ?? 1e9) - u.leave)) })); if (this.scenes.size > 40) this.scenes.delete(this.scenes.keys().next().value!); return sc;
  }
  private key(s: Spot) { return `${Math.round(s.em)}|${s.key}`; }
  private sheet(s: Spot): Sheet {
    const k = this.key(s); let h = this.sheets.get(k); if (h) { h.used = this.tick; return h; } this.made++; const { gl } = this.pane, w = s.x1 - s.x0 + PAD * 2, hh = s.y1 - s.y0 + PAD * 2, per = Math.min(s.em * this.env.dpr, 2000 / w, 1400 / hh), W = Math.max(4, Math.ceil(w * per)), H = Math.max(4, Math.ceil(hh * per)), c = (paper ??= new OffscreenCanvas(8, 8).getContext('2d')!); c.canvas.width = W; c.canvas.height = H; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; const x = s.x0 - PAD, y = s.y0 - PAD; c.setTransform(per, 0, 0, per, -x * per, -y * per); if (s.icon) drawIcon(c, s.icon, 0, -1, 1); else { c.scale(0.01, 0.01); drawWord(c, s.s!, 0, 0); } c.setTransform(1, 0, 0, 1, 0, 0);
    const tex = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c.canvas); gl.generateMipmap(gl.TEXTURE_2D); for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b); this.sheets.set(k, (h = { tex, x, y, w: W / per, h: H / per, fine: Math.log2(per / 165), used: this.tick })); return h;
  }

  /** Everything about how one word looks at song time t, or null if there is nothing to see. */
  private look(sc: Scene, s: Spot, i: number, t: number): Look | null {
    const still = this.env.reduceMotion, dur = Math.max(0.1, s.end - s.start), icon = !s.w, a = t - s.start + 0.1, n = sc.spots.length, e = clamp((t - sc.u.leave - (n > 1 ? (i / (n - 1)) * 0.22 : 0)) / (still ? 0.35 : sc.stay)); if (a <= 0 || e >= 1) return null;
    const p = clamp(a / (icon ? 2.6 : clamp(dur * 1.5 + 0.45, 0.6, 1.35))), warp = still ? 0 : (icon ? 0.8 : lerp(0.5, 0.95, sc.energy)) * (1 - p) ** (icon ? 3 : 4.2) + lerp(1.0, 1.9, sc.energy) * e ** 1.7, dx = still ? 0 : sc.gx * e ** 2 * 1.5, dy = still ? 0 : sc.gy * e ** 2 * 1.5, m = 0.24 + Math.min(1.1, warp * 0.62);
    return { sc, s, a, p, e, dur, warp, blur: (still ? 1.6 : 3.4) * (1 - p) ** 3 + 2.2 * e, on: smooth(a / 0.12) * (1 - e) ** 1.8, hot: icon ? 0 : 1 - smooth((t - Math.max(s.end, s.start + 0.3)) / 0.5), front: p < 1 && !still ? lerp(0.3, 0.16, p) : 0, dx, dy, x0: s.x0 - m + Math.min(0, dx), y0: s.y0 - m + Math.min(0, dy), x1: s.x1 + m + Math.max(0, dx), y1: s.y1 + m + Math.max(0, dy), map: null };
  }
  /** Lay out and draw the fold maps of all words that are moving. */
  private folds(looks: Look[]) {
    const { pane } = this, { gl, core } = pane, N = 512, move = looks.filter(l => l.warp > 0.0005 || l.front > 0); if (!move.length) return null; const size = (l: Look, k: number) => [Math.max(6, Math.ceil((l.x1 - l.x0) * l.s.em * k)), Math.max(6, Math.ceil((l.y1 - l.y0) * l.s.em * k))], T = core.target('folds', N, N); let k = 0.17;
    for (let tries = 0; tries < 12; tries++, k *= 0.86) { let x = 0, y = 0, row = 0, ok = true; for (const l of move) { const [w, h] = size(l, k); if (x + w > N) { x = 0; y += row; row = 0; } if (w > N || y + h > N) { ok = false; break; } l.map = [x / N, (y + h) / N, (x + w) / N, y / N]; x += w; row = Math.max(row, h); } if (ok) break; }
    pane.to(T); gl.disable(gl.BLEND); pane.bind(null, null, this.eddy); const u = core.use('fold'); gl.uniform1f(u.uPack, core.half ? 0 : 1);
    for (const l of move) { const { s } = l, n = s.drops.length, span = Math.min(0.32, l.dur * 0.5), q = l.map!; gl.uniform4f(u.uR, l.x0, l.y0, l.x1, l.y1); gl.uniform4f(u.uA, q[0], q[1], q[2], q[3]); gl.uniform4f(u.uW, l.warp, 0.27, s.seed * 7.3, s.seed * 3.1); gl.uniform4f(u.uG, l.dx, l.dy, 0, 0); for (let i = 0; i < 3; i++) { const d = s.drops[i], z = d ? l.a - (i / n) * span : -1; Q[i * 4] = d ? d[0] : 0; Q[i * 4 + 1] = d ? d[1] : 0; Q[i * 4 + 2] = z > 0 ? 0.1 + (s.wide / n / 2 + 1.15) * outCubic(z / (s.w ? 0.62 : 1.6)) : 0; Q[i * 4 + 3] = 0; } gl.uniform4fv(u.uQ, Q); pane.fill(); const e = 0.5 / N; l.map = [q[0] + e, q[1] - e, q[2] - e, q[3] + e]; }
    return T.tex;
  }

  frame(f: Frame) {
    const { pane, env, units, water, pal } = this, { gl, core } = pane; if (core.lost) return; if (core.gen !== this.gen) { this.gen = core.gen; core.compile(SETS, UNITS); this.sheets.clear(); this.eddy = null; this.restOf = -9; this.gone = null; } this.tick++; this.made = 0; const W = env.w, H = env.h, t = f.t, still = env.reduceMotion, live = water.on && !still, half = core.half, dt = f.dt;
    if (!core.store.has('eddy')) this.paintEddies(half); this.eddy = core.store.get('eddy')!; if (f.seeked) { this.restOf = -9; this.gone = null; if (live) { water.clear(); this.hit = this.left = -2; this.stirred = 0; } }
    const li = clamp(unitAt(units, t), 0, units.length - 1), cur = this.scene(li), E = cur.energy, b = f.beat, looks: Look[] = [], rest = core.target(`${pane.id}rest`, pane.w, pane.h, false);
    if (this.restOf !== li) { // the settled words become the picture that comes apart, half size, and the sheet is wiped for the next line
      if (this.restOf === li - 1 && this.rested.size && !still) { const g = this.goneSheet(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rest.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, g.fbo); gl.blitFramebuffer(0, 0, rest.w, rest.h, 0, 0, g.w, g.h, gl.COLOR_BUFFER_BIT, gl.LINEAR); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, g.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); this.gone = { i: li - 1, spots: this.rested }; this.rested = new Set(); } else { this.gone = null; this.rested.clear(); }
      this.restOf = li; pane.to(rest); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const away = this.gone ? this.scene(this.gone.i) : null, e0 = away ? clamp((t - away.u.leave) / away.stay) : 1;
    for (let i = Math.max(0, li - 2); i <= li; i++) { const sc = this.scene(i); if (i < li && t > sc.u.leave + sc.stay + 0.25) continue; sc.spots.forEach((s, q) => { if ((i === li && this.rested.has(s)) || this.gone?.spots.has(s)) return; const l = this.look(sc, s, q, t); if (l) looks.push(l); }); }
    // A word that has settled is drawn once more, into the sheet of words at rest, and costs nothing after that.
    const calm = looks.filter(l => l.sc === cur && l.p >= 1 && l.e <= 0 && l.hot <= 0); if (calm.length) { pane.to(rest); this.over(); for (const l of calm) { this.word('word', l, 1, null, false); this.rested.add(l.s); looks.splice(looks.indexOf(l), 1); } gl.disable(gl.BLEND); }
    const bright = (l: Look) => 1 + (still ? 0 : b.pulse * 0.08 * (0.4 + l.sc.energy) * l.hot + 0.35 * (1 - l.p) ** 2);
    const maps = this.folds(looks), whole = away && e0 < 1 ? this.foldAll(away, e0) : null;

    if (live) {
      // A drop lands: a small jet, a puff of colour. A line leaves: the current picks up. The finger drags the water along.
      const now = cur.spots.filter(s => t >= s.start - 0.1).length + li * 1000; if (this.hit === -2) this.hit = now; if (now > this.hit) { const s = cur.spots[(now % 1000) - 1]; if (s) for (const [x, y] of s.drops) { const X = s.x + x * s.em, Y = s.y + y * s.em, q = lerp(0.12, 0.34, E); water.dab('vel', X, Y, s.em * 0.75, (cur.seed - 0.5) * q, q * 1.5); water.dab('vel', X, Y, s.em * 0.8, 0, 0, 0, 0, q * 0.9); } } this.hit = now;
      if (this.left === -2) this.left = li; if (li > this.left) { const s = this.scene(li - 1), q = lerp(0.1, 0.28, s.energy); for (const w of s.spots) water.dab('vel', w.x + (w.wide * w.em) / 2, w.y - w.em * 0.3, Math.max(w.em, w.wide * w.em * 0.7), s.gx * q, s.gy * q); } this.left = li;
      const P = f.pointer; this.stirred = P.power > 0.01 ? 2.2 : Math.max(0, this.stirred - dt); if (P.down) { if (this.touching && dt > 0) { const vx = clamp((P.x - this.px) / H / Math.max(dt, 0.008), -4, 4), vy = clamp((P.y - this.py) / H / Math.max(dt, 0.008), -4, 4), sp = Math.hypot(vx, vy), k = Math.min(1, dt * 14); water.dab('vel', P.x, P.y, H * 0.11, vx * k, vy * k); const c = this.tick % 40 < 20 ? pal.a : pal.b, g = Math.min(0.5, sp * 0.5) * dt * 7; water.dab('dye', P.x, P.y, H * 0.05, c[0] * g, c[1] * g, c[2] * g); } this.px = P.x; this.py = P.y; this.touching = true; } else this.touching = false;
      // In the quiet parts single drops keep falling.
      if ((!cur.u.words.length || t < cur.u.start - 0.4) && f.playing) { this.drip -= dt; if (this.drip <= 0) { const q = rng(Math.floor(t * 3) + 17), X = W * (0.16 + 0.68 * q()), Y = H * (0.14 + 0.5 * q()), c = q() < 0.5 ? pal.a : pal.b, r = H * (0.03 + 0.05 * q()); water.dab('dye', X, Y, r, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9); water.dab('vel', X, Y, r * 2.4, (q() - 0.5) * 0.2, 0.35); this.drip = 0.9 + q() * 1.3; } }
      // At 120 frames a second the water still moves 60 times; where frames come slowly it moves on every second one.
      this.late += dt; this.pace += (dt - this.pace) * 0.05; if (this.late > (this.pace > 0.025 ? this.pace * 1.5 : 0.0125)) {
        const d = Math.min(this.late, 1 / 14); this.late = 0;
        // Words feed the dye while they unfold, a trace while they rest, and all they have when they go.
        water.paint(() => { if (whole && e0 < 0.6) this.part(away!, e0, whole, Math.max(1e-4, 9 * e0 * (1 - e0 * 1.6) ** 2 * d), 1.5); for (const l of looks) this.word('soak', l, (0.05 + 3.2 * (1 - l.p) ** 2 * smooth(l.a / 0.1) + 9 * l.e * Math.max(0, 1 - l.e * 1.6) ** 2) * d * (l.s.w ? 1 : 0.5), maps, false); if (this.tick % 6 === 0) cur.spots.forEach((s, i) => { if (this.rested.has(s)) { const l = this.look(cur, s, i, t); if (l) this.word('soak', l, 0.06 * d * 6, null, false); } }); });
        water.step(d, f.now, lerp(0.028, 0.085, E) * (0.7 + 0.6 * b.level), 0.1 * b.bass, 0.6, this.eddy, this.stirred > 0 ? 0.5 * f.pointer.power : -1);
      }
    }

    // Dye, and over it ink that is far from settled: neither has hard edges, so less than half the size will do.
    const loose = looks.filter(l => l.warp > 0.04), under = core.target(`${pane.id}under`, Math.max(4, Math.round(pane.w * 0.45)), Math.max(4, Math.round(pane.h * 0.45)), false), stir = live && this.stirred > 0; pane.to(under); gl.disable(gl.BLEND);
    if (live) { const u = core.use('shade'); pane.bind(null, water.dye); gl.uniform4f(u.uK, 2.2 / W + env.tilt.x * 0.004, 3 / H - env.tilt.y * 0.004, 0.62 + 0.16 * b.bass, 0); gl.uniform4f(u.uH, 0, 0, env.tilt.x * 0.012, -env.tilt.y * 0.012); pane.fill(); } else { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    this.over(); for (const l of looks) { // a ripple where each word came down
      const { s, a } = l; if (!s.w || a > 1.5 || still) continue; const u = core.use('ring'), c = s.tint ?? pal.a; gl.uniform2f(u.uS, 1 / W, 1 / H); gl.uniform3fv(u.c0, c); gl.uniform3fv(u.c1, pal.b); s.drops.slice(0, 1).forEach(([x, y]) => { const q = a, g = q / 1.15; if (q <= 0 || g >= 1) return; const R = s.em * 1.4; gl.uniform4f(u.uP, s.x + x * s.em, s.y + y * s.em, R, R * 0.92); gl.uniform4f(u.uK, 0.06 + 0.84 * outCubic(g), 0.02 + 0.03 * g, 0.36 * (1 - g) ** 1.6, 0.1 * (1 - clamp(q / 0.22))); pane.fill(); });
    }
    for (const l of loose) this.word('word', l, bright(l), maps, stir); if (whole) this.part(away!, e0, whole, 0, 0); gl.disable(gl.BLEND);
    pane.to(null); { const u = core.use('page'); pane.bind(rest.tex, under.tex, null, stir ? water.push : null); gl.uniform4f(u.uBox, 0, 0, 1, 1); gl.uniform4f(u.uK, this.rested.size ? 1 + (still ? 0 : 0.05 * b.pulse * (0.4 + E)) : 0, stir ? H / W : 0, 1, 0); pane.fill(); }
    this.over();
    for (const l of looks) if (l.warp <= 0.04) this.word('word', l, bright(l), maps, stir); gl.disable(gl.BLEND); pane.show();
    // Paint coming words before they are needed, one a frame.
    for (let i = li; i <= Math.min(li + 1, units.length - 1) && !this.made; i++) for (const s of this.scene(i).spots) { if (this.made) break; this.sheet(s); }
    if (this.tick % 90 === 0) for (const [k, s] of this.sheets) if (this.tick - s.used > 500) { gl.deleteTexture(s.tex); this.sheets.delete(k); }
  }
  /** The same for a whole line that is leaving, over the whole stage. */
  private foldAll(sc: Scene, e: number) {
    const { pane, env } = this, { gl, core } = pane, k = 0.2, T = core.target('foldall', Math.max(16, Math.round(env.w * k)), Math.max(16, Math.round(env.h * k))), em = this.sizeOf(sc), u = core.use('fold'); pane.to(T); gl.disable(gl.BLEND); pane.bind(null, null, this.eddy); gl.uniform1f(u.uPack, core.half ? 0 : 1); gl.uniform4f(u.uR, 0, env.h / em, env.w / em, 0); gl.uniform4f(u.uA, 0, 0, 1, 1); gl.uniform4f(u.uW, lerp(1.0, 1.9, sc.energy) * e ** 1.7, 0.27, sc.seed * 7.3, sc.seed * 3.1); gl.uniform4f(u.uG, 0, 0, 0, 0); gl.uniform4fv(u.uQ, NONE); pane.fill(); return T.tex;
  }
  private goneSheet() { const { pane } = this; return pane.core.target(`${pane.id}gone`, Math.max(4, pane.w >> 1), Math.max(4, pane.h >> 1), false); }
  private sizeOf(sc: Scene) { return sc.spots.reduce((a, s) => a + s.em, 0) / sc.spots.length; }
  private part(sc: Scene, e: number, map: WebGLTexture, soak: number, blur: number) {
    const { pane, env, pal } = this, { gl, core } = pane, u = core.use('part'), em = this.sizeOf(sc); pane.bind(this.goneSheet().tex, map); gl.uniform1f(u.uPack, core.half ? 0 : 1); gl.uniform1f(u.uSoak, soak); const m = em * (0.35 + 1.5 * e), sp = sc.spots, gx = sc.gx * e ** 2 * 1.5 * em, gy = sc.gy * e ** 2 * 1.5 * em; gl.uniform4f(u.uBox, clamp((Math.min(...sp.map(s => s.x)) - m + Math.min(0, gx)) / env.w), clamp((Math.min(...sp.map(s => s.y + s.y0 * s.em)) - m + Math.min(0, gy)) / env.h), clamp((Math.max(...sp.map(s => s.x + s.wide * s.em)) + m + Math.max(0, gx)) / env.w), clamp((Math.max(...sp.map(s => s.y + s.y1 * s.em)) + m + Math.max(0, gy)) / env.h)); gl.uniform4f(u.uK, e, (1 - e) ** 1.8, blur + 2.2 * e, 0.42); gl.uniform4f(u.uG, gx / env.w, -gy / env.h, em / env.w, em / env.h); const q = soak ? 1 : 0.46 + 0.3 * e; gl.uniform3f(u.c1, pal.a[0] * q, pal.a[1] * q, pal.a[2] * q); gl.uniform3f(u.c2, pal.b[0] * q, pal.b[1] * q, pal.b[2] * q); pane.fill();
  }
  private over() { const { gl } = this.pane; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }

  private word(prog: 'word' | 'soak', l: Look, k: number, maps: WebGLTexture | null, pushed: boolean) {
    const { pane, env, pal, water } = this, { gl, core } = pane, { s } = l, sh = this.sheet(s), u = core.use(prog), W = env.w, H = env.h, m = l.map; pane.bind(sh.tex, m ? maps : this.eddy, this.eddy, pushed ? water.push : this.eddy);
    gl.uniform4f(u.uR, l.x0, l.y0, l.x1, l.y1); gl.uniform4f(u.uP, s.x, s.y, s.em, 0); gl.uniform2f(u.uS, 1 / W, 1 / H); if (m) gl.uniform4f(u.uA, m[0], m[1], m[2], m[3]); else gl.uniform4f(u.uA, 0, 0, 1, 1); gl.uniform4f(u.uT, 1 / sh.w, 1 / sh.h, -sh.x / sh.w, -sh.y / sh.h); if (u.uPack) gl.uniform1f(u.uPack, core.half ? 0 : 1); gl.uniform1f(u.uL, sh.fine); gl.uniform4f(u.uW, m ? l.warp : 0, 0.27, s.seed * 7.3, s.seed * 3.1);
    if (prog === 'soak') { gl.uniform4f(u.uF, l.blur * 0.4 + 1.2, k, m && l.front ? 0.16 : 0, 0); gl.uniform4f(u.uG, l.dx, l.dy, 0, 0); gl.uniform3fv(u.c1, s.tint ?? pal.a); gl.uniform3fv(u.c2, pal.b); pane.fill(); return; }
    // A pale body and two coloured pigments that add up to the lit colour of the word. The pale part fades first, so what is leaving never outshines what arrives.
    const { hot } = l, go = (1 - l.e) ** 4, full = s.tint ? MIXC(s.tint, pal.hot, 0.35 * hot) : s.w ? MIXC(pal.body, pal.hot, hot) : MIXC(pal.a, pal.body, 0.35), pa = s.tint ?? pal.a, pb = pal.b; for (let i = 0; i < 3; i++) { C0[i] = full[i] * lerp(0.6, 0.72, hot) * go; C1[i] = pa[i] * (0.46 + 0.3 * l.e) + full[i] * 0.06 * go; C2[i] = pb[i] * (0.46 + 0.3 * l.e) + full[i] * 0.06 * go; }
    const off = 0.006 + 0.004 * hot; gl.uniform3fv(u.c0, C0); gl.uniform3fv(u.c1, C1); gl.uniform3fv(u.c2, C2); gl.uniform4f(u.uF, l.blur, l.on * k * (s.w ? 1 : 0.62), m ? l.front : 0, 0.9 * (1 - l.p)); gl.uniform4f(u.uG, l.dx, l.dy, 0.42, (0.6 + 0.75 * hot) * (s.lead ? 1.15 : 1)); gl.uniform4f(u.uH, pushed ? H / s.em : 0, off, off * 0.4, 0); pane.fill();
  }
  private paintEddies(half: boolean) { const { gl, core } = this.pane, N = 256, t = gl.createTexture()!, fb = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, N, N, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, N, N); gl.disable(gl.BLEND); const u = core.use('eddy'); gl.uniform1f(u.uPack, half ? 0 : 1); this.pane.fill(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); core.store.set('eddy', t); }
  destroy() { this.forget(); this.pane.destroy(); }
}
const Q = new Float32Array(12), NONE = new Float32Array(12), C0 = new Float32Array(3), C1 = new Float32Array(3), C2 = new Float32Array(3), MIXC = (a: ArrayLike<number>, b: ArrayLike<number>, p: number): RGBf => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
const MARKS = new Set('sun moon moon-stars star shooting-star planet lightning snowflake drop fire waves tree tree-palm flower flower-tulip flower-lotus leaf hourglass infinity eye heart sailboat music-note vinyl-record bell key gem bird butterfly fish feather ghost balloon mountains hand-heart spiral'.split(' '));
export default { create: (h, e) => new Ink(h, e) } satisfies ThemeModule;
