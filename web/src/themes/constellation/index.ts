/** Constellation: every word is a four-pointed star, joined in the order it is sung; finished figures recede into the sky. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { clamp, inOutCubic, lerp, outCubic, prog, rng, smooth, spring } from '../../core/anim';
import { mix, rgba } from '../../core/color';
import { fontCss } from '../../core/fonts';
import { drawWord, fitCanvas, makeCanvas, shape, type Shape } from '../../core/layout';
import { arrive, drawGlow, ink, leaveAt, outside, overlap, restAt, segIn, SoftWords, specks, starPath, unit, type Box, type Speck } from './fx';

const GROW = 1.7;
interface Star { x: number; y: number; up: boolean; s: Shape; big: Shape; k: number; asc: number; desc: number }
interface Figure { stars: Star[]; cx: number; cy: number }

/** Where finished figures come to rest, as fractions of the page. */
const FAR = [[0.13, 0.17], [0.87, 0.8], [0.86, 0.16], [0.14, 0.82], [0.5, 0.09], [0.52, 0.92]];

class Constellation implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private figs = new Map<number, Figure>(); private soft = new SoftWords();
  private job: { i: number; it: Generator<void, Figure, void> } | null = null; private tick = 0; private dust: Speck[] = []; private u = 0; private size = 0; private r = 0; private dim = ''; private hot = '';
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; this.figs.clear(); this.job = null; this.soft.clear(); this.dust = specks(this.env.preview ? 14 : 27, s?.id ?? 'sky'); }
  restyle() {
    const { env } = this; fitCanvas(this.cv, env); this.figs.clear(); this.job = null; this.soft.clear(); this.u = unit(env); if (!this.dust.length) this.dust = specks(27, 'sky');
    this.size = Math.max(env.preview ? 7 : 11, this.u * (env.w < env.h ? 0.024 : 0.0178)) * env.scale; this.r = this.size * 0.62; this.dim = mix(env.colors.text, env.colors.bright, 0.5); this.hot = env.colors.bright;
  }
  destroy() { this.cv.remove(); }

  /** Label geometry of a star at magnification k (1 = resting, `s.k` = being sung). */
  private box(st: Star, k: number): Box & { base: number } {
    const { env, size } = this, m = env.w * 0.035, w = st.s.w * k, p = (k - 1) / Math.max(0.01, st.k - 1), R = this.r * lerp(1, GROW, clamp(p)), gap = size * 0.52 * k;
    const x = clamp(st.x, m + w / 2, Math.max(m + w / 2, env.w - m - w / 2)) - w / 2, base = st.up ? st.y - R - gap - st.desc * k : st.y + R + gap * 0.92 + st.asc * k;
    return { x, y: base - st.asc * k, w, h: (st.asc + st.desc) * k, base };
  }

  /** Scatter a line's stars: many random walks, keep the one whose labels, stars and strokes stay clear of each other. */
  private figure(l: Line): Figure { let f = this.figs.get(l.i); while (!f) f = this.plan(l); return f; }
  /** One attempt at a line's figure per call, so the next line is prepared across idle frames without a hitch. */
  private plan(l: Line): Figure | undefined {
    const hit = this.figs.get(l.i); if (hit) return hit; if (this.job?.i !== l.i) this.job = { i: l.i, it: this.scatter(l) };
    const r = this.job.it.next(); if (r.done) { this.figs.set(l.i, r.value); this.job = null; return r.value; } return undefined;
  }
  private *scatter(l: Line): Generator<void, Figure, void> {
    const { env, u, size, r } = this, n = l.words.length, rand = rng(`${this.song!.id}/${l.i}/${l.text}`), font = fontCss(env, size, Math.min(env.font.weight, 650)), tight = clamp((n - 5) / 14);
    const items = l.words.map(w => { const s = shape(w.text, font, size), k = clamp((env.w * 0.72) / s.w, 1, 2.3 - tight * 0.45); return { s, k, big: shape(w.text, fontCss(env, size * k, Math.min(env.font.weight, 650)), size * k), asc: Math.max(size * 0.72, s.asc), desc: Math.max(size * 0.02, Math.min(s.desc, size * 0.5)) }; });
    const land = env.w >= env.h, inX = lerp(land ? 0.2 : 0.17, 0.085, tight), inY = lerp(0.27, 0.15, tight), L = env.w * inX, R = env.w - L, T = env.h * inY, B = env.h - T;
    const base = u * lerp(land ? 0.185 : 0.25, land ? 0.118 : 0.17, tight);
    let best: Star[] = [], bestCost = Infinity;
    for (let go = 0; go < (n === 1 ? 1 : n > 10 ? 36 : 46) && bestCost > size * 0.6; go++) {
      const dir = (rand() < 0.68) !== l.rtl ? 1 : -1, span = Math.min((n - 1) * base * 0.92, R - L), pts: { x: number; y: number }[] = []; let cost = 0;
      let x = n === 1 ? env.w * lerp(0.42, 0.58, rand()) : env.w / 2 - dir * (span / 2) * lerp(0.75, 1, rand()), y = lerp(T, B, n === 1 ? lerp(0.35, 0.6, rand()) : lerp(0.12, 0.88, rand())), head = (dir > 0 ? 0 : Math.PI) + (rand() - 0.5) * 1.1 + (y < env.h / 2 ? 0.25 : -0.25) * dir; pts.push({ x, y });
      for (let i = 1; i < n; i++) {
        let bc = Infinity, bx = x, by = y, bh = head;
        for (let k = 0; k < 12; k++) {
          const turn = (rand() - 0.5) * (k < 7 ? 1.7 : 5.2), h = head + turn, d = base * lerp(0.74, 1.3, rand()) + Math.max(0, items[i].s.w + items[i - 1].s.w - base) * 0.4 * Math.abs(Math.cos(h)), nx = x + Math.cos(h) * d, ny = y + Math.sin(h) * d * 0.86;
          let c = Math.abs(turn) * size * 0.35 + rand() * size * 0.7 + (Math.max(0, L - nx) + Math.max(0, nx - R) + Math.max(0, T - ny) + Math.max(0, ny - B)) * 4;
          for (let j = 0; j < i; j++) { const q = pts[j], dd = Math.hypot(q.x - nx, q.y - ny * 1); if (j < i - 1 && dd < base * 0.8) c += (base * 0.8 - dd) * 2.4; if (j < i - 1) c += segIn({ x: q.x - r, y: q.y - r, w: r * 2, h: r * 2 }, size, x, y, nx, ny) * 5; if (j > 0) { const p = pts[j - 1]; if (cross(p.x, p.y, q.x, q.y, x, y, nx, ny)) c += size * 9; c += segIn({ x: nx - r, y: ny - r, w: r * 2, h: r * 2 }, size, p.x, p.y, q.x, q.y) * 5; } }
          if (c < bc) { bc = c; bx = nx; by = ny; bh = h; }
        }
        cost += bc * 0.5; x = bx; y = by; head = bh; pts.push({ x, y });
      }
      const st: Star[] = pts.map((p, i) => ({ ...p, up: rand() < 0.5, ...items[i] }));
      const judge = (i: number) => {
        const a = st[i], small = this.box(a, 1), big = this.box(a, a.k); let c = outside(big, env.w * 0.03, env.h * 0.05, env.w * 0.97, env.h * 0.95) * 30 + (i > 0 && a.up === st[i - 1].up ? size * 0.12 : 0);
        for (let j = 1; j < n; j++) { const p = st[j - 1], q = st[j]; c += segIn(small, size * 0.22, p.x, p.y, q.x, q.y) * 3; if (j <= i + 1) c += segIn(big, size * 0.12, p.x, p.y, q.x, q.y) * 1.5; }
        for (let j = 0; j < n; j++) if (j !== i) { const q = st[j], sb = { x: q.x - r, y: q.y - r, w: r * 2, h: r * 2 }; c += Math.sqrt(overlap(small, sb, size * 0.2)) * 8 + Math.sqrt(overlap(small, this.box(q, 1), size * 0.45)) * 9; if (j < i) c += Math.sqrt(overlap(big, sb, size * 0.15)) * 7 + Math.sqrt(overlap(big, this.box(q, 1), size * 0.35)) * 9; }
        return c;
      };
      for (let pass = 0; pass < 3; pass++) for (let i = 0; i < n; i++) { const a = st[i]; a.up = true; const cu = judge(i); a.up = false; a.up = cu < judge(i); }
      for (let i = 0; i < n; i++) cost += judge(i);
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y), offC = Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - env.w / 2) + Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - env.h / 2); cost += offC * (land ? 0.12 : 0.22);
      if (cost < bestCost) { bestCost = cost; best = st; }
      yield;
    }
    // Whatever the walk did, every word must end up on the page: slide the figure back in, and tighten it if it is too big.
    for (let pass = 0; pass < 3; pass++) {
      let l0 = 1e9, t0 = 1e9, r0 = -1e9, b0 = -1e9; for (const st of best) { const b = this.box(st, st.k); l0 = Math.min(l0, b.x, st.x - r * 2); r0 = Math.max(r0, b.x + b.w, st.x + r * 2); t0 = Math.min(t0, b.y, st.y - r * 2); b0 = Math.max(b0, b.y + b.h, st.y + r * 2); }
      const mx = env.w * 0.03, my = env.h * 0.045, kx = Math.min(1, (env.w - mx * 2) / (r0 - l0)), ky = Math.min(1, (env.h - my * 2) / (b0 - t0)), cx = (l0 + r0) / 2, cy = (t0 + b0) / 2, dx = kx < 1 ? env.w / 2 - cx : Math.max(0, mx - l0) - Math.max(0, r0 - env.w + mx), dy = ky < 1 ? env.h / 2 - cy : Math.max(0, my - t0) - Math.max(0, b0 - env.h + my);
      if (kx === 1 && ky === 1 && !dx && !dy) break; for (const st of best) { st.x = cx + (st.x - cx) * kx + dx; st.y = cy + (st.y - cy) * ky + dy; }
    }
    const xs = best.map(p => p.x), ys = best.map(p => p.y); return { stars: best, cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }

  frame(f: Frame) {
    const { c, env, song } = this; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h);
    this.sky(f); if (!song?.lines.length) return;
    const li = f.cur.line; if (++this.tick % 3 === 0) { const next = [li, li + 1, li + 2].find(j => song.lines[j] && !this.figs.has(j)); if (next !== undefined) this.plan(song.lines[next]); }
    for (let j = Math.max(0, li - 4); j <= li + 1; j++) { const l = song.lines[j]; if (l && f.t > l.start - 0.7) this.draw(f, l); }
    if (li >= 0 && f.cur.gap && !env.reduceMotion) this.shooting(f, f.t - leaveAt(song, li));
  }

  /** Dust that twinkles, leans a little with the music, and links up around a fingertip. */
  private sky(f: Frame) {
    const { c, env, u } = this, col = env.colors.text, drift = env.reduceMotion ? 0 : f.now, P = f.pointer, R = u * 0.17;
    for (const s of this.dust) {
      let x = ((s.x + drift * 0.00055 * s.z) % 1) * env.w, y = s.y * env.h + Math.sin(drift * 0.07 * s.sp + s.ph) * u * 0.004;
      const tw = env.reduceMotion ? 0.7 : 0.55 + 0.45 * Math.sin(drift * s.sp + s.ph), edge = clamp(Math.min(x, env.w - x) / (env.w * 0.02)); let a = (0.09 + 0.27 * s.a * tw + f.beat.high * 0.1 * s.a) * edge;
      if (P.power > 0.01) { const dx = P.x - x, dy = P.y - y, d = Math.hypot(dx, dy); if (d < R) { const k = (1 - d / R) * P.power; x += dx * k * 0.25; y += dy * k * 0.25; a += k * 0.5; c.strokeStyle = rgba(col, k * 0.45); c.lineWidth = Math.max(0.6, u * 0.0009); c.beginPath(); c.moveTo(P.x, P.y); c.lineTo(x, y); c.stroke(); } }
      c.fillStyle = rgba(col, clamp(a)); c.beginPath(); c.arc(x, y, Math.max(0.5, u * 0.00165 * s.r), 0, 6.2832); c.fill();
    }
    if (P.power > 0.01) drawGlow(c, this.hot, P.x, P.y, u * 0.03, P.power * 0.5);
  }

  private shooting(f: Frame, a: number) {
    if (a < 0.9) return; const { c, env, u } = this, n = Math.floor((a - 0.9) / 3.7), p = (a - 0.9 - n * 3.7) / 0.95; if (p > 1) return;
    const r = rng(n * 31 + f.cur.line * 7 + 5), ang = lerp(0.3, 0.62, r()), dir = r() < 0.5 ? 1 : -1, x0 = env.w * (dir > 0 ? lerp(0.12, 0.45, r()) : lerp(0.55, 0.88, r())), y0 = env.h * lerp(0.1, 0.42, r()), len = u * 0.34, q = outCubic(p), hx = x0 + dir * Math.cos(ang) * len * q, hy = y0 + Math.sin(ang) * len * q, tail = u * 0.13 * Math.sin(Math.PI * p) + 1, tx = hx - dir * Math.cos(ang) * tail, ty = hy - Math.sin(ang) * tail, g = c.createLinearGradient(tx, ty, hx, hy), al = Math.sin(Math.PI * p);
    g.addColorStop(0, rgba(this.hot, 0)); g.addColorStop(1, rgba(this.hot, 0.75 * al)); c.strokeStyle = g; c.lineWidth = u * 0.0013; c.lineCap = 'round'; c.beginPath(); c.moveTo(tx, ty); c.lineTo(hx, hy); c.stroke(); drawGlow(c, this.hot, hx, hy, u * 0.009, al * 0.8);
  }

  private draw(f: Frame, l: Line) {
    const { c, env, u, size, r } = this, song = this.song!, out = leaveAt(song, l.i), gone = f.t - out; if (gone > 15) return;
    const fig = this.figure(l), n = fig.stars.length, words = l.words, still = env.reduceMotion, W = env.colors;
    // Receding: the figure shrinks toward its own corner of the sky, words first to go.
    const far = gone > 0 ? (still ? smooth(gone / 0.6) : spring(gone, 7.5, 5.6)) : 0, spot = FAR[l.i % FAR.length], textA = 1 - smooth(gone / 0.4); let farA = gone > 0 ? lerp(1, 0.24, outCubic(gone / 0.75)) * (1 - smooth((gone - 7) / 7)) : 1;
    // Older figures step back further when the line being sung needs the whole sky.
    const li = f.cur.line, crowd = (j: number) => clamp(((song.lines[j]?.words.length ?? 0) - 8) / 6), quiet = far > 0 && li > l.i ? 1 - 0.72 * lerp(crowd(li - 1), crowd(li), smooth(prog(f.t, song.lines[li].start - 0.1, song.lines[li].start + 0.9))) : 1;
    farA *= lerp(1, quiet, clamp(far));
    const z = (1 + (still ? 0 : 0.022 * prog(f.t, l.start, out + 0.5))) * lerp(1, 0.2, far), ox = lerp(env.w / 2, spot[0] * env.w, far), oy = lerp(env.h / 2, spot[1] * env.h, far) + (still ? 0 : Math.sin(f.t * 0.35 + l.i) * u * 0.0025), px = lerp(env.w / 2, fig.cx, far), py = lerp(env.h / 2, fig.cy, far);
    const X = (s: Star) => ox + (s.x - px) * z, Y = (s: Star) => oy + (s.y - py) * z, lw = Math.max(0.7, u * 0.00142) * lerp(1, 0.5, far);
    c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const w = words[i], st = fig.stars[i], a = f.t - w.start, x = X(st), y = Y(st);
      if (a < 0) {
        // Not sung yet: a faint point waiting among the dust.
        const k = smooth(prog(f.t, l.start - 0.65, l.start + 0.1 + i * 0.03)) * textA; if (k > 0) { c.fillStyle = rgba(W.text, 0.22 * k); c.beginPath(); c.arc(x, y, u * 0.0014, 0, 6.2832); c.fill(); }
        if (i && f.t > words[i - 1].start) { const gap = w.start - words[i - 1].start, d = clamp(gap * 0.82, 0.06, 0.62), p = inOutCubic(prog(f.t, w.start - d, w.start)); if (p > 0) { const q = fig.stars[i - 1], x0 = X(q), y0 = Y(q), hx = lerp(x0, x, p), hy = lerp(y0, y, p); c.strokeStyle = rgba(W.text, 0.5 * farA); c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.lineTo(hx, hy); c.stroke(); drawGlow(c, this.hot, hx, hy, size * 0.7, 0.6 * farA); } }
        continue;
      }
      if (i) { const q = fig.stars[i - 1]; c.strokeStyle = rgba(W.text, (0.36 + 0.2 * Math.exp(-a * 2.2)) * farA); c.lineWidth = lw; c.beginPath(); c.moveTo(X(q), Y(q)); c.lineTo(x, y); c.stroke(); }
    }
    for (let i = 0; i < n; i++) {
      const w = words[i], a = f.t - w.start; if (a < 0) break;
      const st = fig.stars[i], x = X(st), y = Y(st), m = arrive(a, f.t - restAt(l, w), 1, still), pop = still ? 1 : spring(a, 340, 17), flare = still ? 0 : Math.exp(-a * 7), R = r * lerp(1, GROW, m.hot) * clamp(pop, 0, 1.3) * lerp(1, 0.34, far), beat = still ? 0 : f.beat.pulse;
      drawGlow(c, W.accent, x, y, R * (4.6 + flare * 4 + beat * 0.8), (0.1 + 0.34 * m.hot + 0.5 * flare) * farA);
      c.fillStyle = rgba(mix(W.text, W.bright, m.hot), lerp(0.62, 1, Math.max(m.hot * 0.92, flare)) * farA); c.beginPath(); starPath(c, x, y, R * (1 + flare * 0.75 + beat * 0.05 * m.hot), still ? 0 : (1 - clamp(pop, 0, 1.2)) * -0.9, 0.335 / (1 + flare * 1.1)); c.fill();
      if (textA <= 0) continue;
      const k = lerp(1, st.k, m.hot), b = this.box(st, k), dx = x - st.x, dy = y - st.y, al = m.alpha * textA, big = m.hot > 0.5, S = big ? st.big : st.s, sc = (k / (big ? st.k : 1)) * lerp(0.82, 1, clamp(pop, 0, 1.1)), cx = b.x + b.w / 2 + dx, by = b.base + dy + (still ? 0 : (st.up ? -1 : 1) * -0.45 * (1 - clamp(pop, 0, 1.2)) * size * k * -1);
      const col = mix(this.dim, this.hot, m.hot), tone = lerp(0.66, 1, m.hot);
      c.save(); c.translate(cx, by); if (Math.abs(sc - 1) > 0.002) c.scale(sc, sc);
      if (m.sharp < 1 && a < 0.3) { c.globalAlpha = al * (1 - m.sharp); this.soft.draw(c, st.big, -st.big.w / 2, 0, this.hot, size * 0.28, env.dpr); }
      c.globalAlpha = al * m.sharp; c.fillStyle = ink(col, tone, w.script, W.bg); drawWord(c, S, -S.w / 2, 0); c.restore();
    }
    const nx = words.find(w => w.start > f.t); if (nx && nx.start - f.t < 0.5) this.soft.get(fig.stars[nx.i].big, this.hot, size * 0.28, env.dpr);
  }
}
/** Do two segments cross? */
function cross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return o(ax, ay, bx, by, cx, cy) * o(ax, ay, bx, by, dx, dy) < 0 && o(cx, cy, dx, dy, ax, ay) * o(cx, cy, dx, dy, bx, by) < 0;
}
export default { create: (h, e) => new Constellation(h, e) } satisfies ThemeModule;
