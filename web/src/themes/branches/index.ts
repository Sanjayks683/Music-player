/** Branches: one line keeps drawing itself, wandering and forking; every word lights a node on it and the camera follows the tip. */
import type { Env, Frame, Song, ThemeInstance, ThemeModule, Word } from '../../core/types';
import { clamp, lerp, outCubic, prog, rng, smooth, spring } from '../../core/anim';
import { mix, rgba } from '../../core/color';
import { fontCss } from '../../core/fonts';
import { drawWord, fitCanvas, makeCanvas, shape, type Shape } from '../../core/layout';
import { arrive, drawGlow, ink, overlap, restAt, segIn, SoftWords, specks, unit, type Box, type Speck } from '../constellation/fx';

const PEAK = 1.3, STEPS = 12;
/** A side shoot: a quadratic curve that can carry shoots of its own. */
interface Shoot { x: number; y: number; cx: number; cy: number; ex: number; ey: number; at: number; birth: number; ph: number; bud: number; w: number; g: number; kids: Shoot[] }
interface Label { s: Shape; hot: Shape; size: number; /** twig end */ tx: number; ty: number; bx: number; by: number; dir: 1 | -1; box: Box; big: Box }
interface Node { t: number; w: Word | null; x: number; y: number; h: number; /** curve from the previous node */ pts: Float32Array; len: number; lb: Label | null; fx: number; fy: number; z: number; cost: number; shoots: Shoot[] }

class Branches implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private soft = new SoftWords(); private motes: Speck[] = specks(24, 'motes');
  private times: { t: number; w: Word | null; z: number; quiet: boolean }[] = []; private nodes: Node[] = []; private sprouted = 0; private byWord: number[] = []; private u = 0; private size = 0; private rand = rng(1); /** fingertip in page coordinates, and how present it is */ private hand = [0, 0, 0]; private idle = 0;
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; this.schedule(); this.replant(); }
  restyle() { const { env } = this; fitCanvas(this.cv, env); this.u = unit(env); this.size = Math.max(env.preview ? 13 : 16, this.u * (env.w < env.h ? 0.05 : 0.0355)) * env.scale; this.replant(); }
  destroy() { this.cv.remove(); }
  private replant() { this.nodes = []; this.sprouted = 0; this.soft.clear(); this.rand = rng(`${this.song?.id ?? 'seed'}/branch`); }

  /** When the line passes each node. Words set the pace; silences get a few quiet nodes so it never stops drawing. */
  private schedule() {
    const s = this.song, out: typeof this.times = []; this.times = out; this.byWord = []; if (!s?.lines.length) return;
    const rest = (a: number, b: number, z: number) => { const n = Math.min(40, Math.floor((b - a) / 1.7)); for (let k = 1; k <= n; k++) out.push({ t: a + ((b - a) * k) / (n + 1), w: null, z, quiet: true }); };
    out.push({ t: Math.min(-0.6, s.lines[0].start - 1.6), w: null, z: 0.92, quiet: true }); if (s.lines[0].start > 2) rest(0, s.lines[0].start, 0.9);
    s.lines.forEach((l, i) => { const z = clamp(1.1 - (l.words.length - 5) * 0.022, 0.8, 1.1); for (const w of l.words) { this.byWord[w.gi] = out.length; out.push({ t: w.start, w, z, quiet: false }); } const n = s.lines[i + 1], lw = l.words[l.words.length - 1]; if (!n) rest(lw.start, Math.max(s.duration, lw.end + 8), 0.8); else if (n.start - lw.end > 2.4) rest(lw.start + 0.4, n.start, n.start - lw.end > 4.5 ? 0.84 : z); });
  }

  /** Grow the plan far enough to cover node `k`. Always proceeds in order, so any seek gives the same tree. */
  private ensure(k: number) { const need = Math.min(this.times.length, k + 7); while (this.nodes.length < need) this.grow(); const done = this.nodes.length === this.times.length ? this.nodes.length : this.nodes.length - 5; while (this.sprouted < done) this.sprout(this.sprouted++); }

  /** Add the next node. If it cannot avoid a word, try again with the one before it somewhere else. */
  private grow() {
    const { nodes, size } = this, i = nodes.length; let n = this.place(i);
    for (let go = 0; go < 4 && i > 2 && n.cost > size * 6; go++) { const keep = nodes[i - 1], alt = (nodes.pop(), this.place(i - 1)); nodes.push(alt); const m = this.place(i); if (m.cost + alt.cost < n.cost + keep.cost) n = m; else nodes[i - 1] = keep; }
    nodes.push(n);
  }

  private goal(i: number, rtl: boolean, tall: boolean) {
    const li = this.times[i].w?.line ?? -1, r = rng((li < 0 ? Math.floor(i / 4) + 900 : li) * 97 + 11), up = (li < 0 ? i >> 2 : li) % 2 ? 1 : -1, sway = tall ? lerp(0.4, 0.85, r()) : lerp(0.3, 0.92, r());
    return tall ? -Math.PI / 2 + up * sway : rtl ? Math.PI + up * sway : up * sway;
  }

  private place(i: number): Node {
    const { env, size, rand, nodes } = this, T = this.times[i], prev = nodes[i - 1], rtl = this.song!.lines[0].rtl, tall = env.w < env.h;
    if (!prev) return { t: T.t, w: null, x: 0, y: 0, h: tall ? -1.2 : rtl ? Math.PI - 0.1 : -0.1, pts: new Float32Array(0), len: 0, lb: null, fx: 0, fy: 0, z: T.z, cost: 0, shoots: [] };
    // Where this stretch wants to go, and where the one after it will: across the page in landscape, climbing in portrait.
    const goal = this.goal(i, rtl, tall), soon = this.goal(Math.min(this.times.length - 1, i + 1), rtl, tall);
    let lbl: { s: Shape; size: number } | null = null; if (T.w) { let z = size; const probe = shape(T.w.text, fontCss(env, size, 650), size), mw = env.w * (tall ? 0.52 : 0.56); if (probe.w * PEAK * T.z > mw) z = (size * mw) / (probe.w * PEAK * T.z); lbl = { size: z, s: z === size ? probe : shape(T.w.text, fontCss(env, z, 650), z) }; }
    const near = nodes.slice(-11), base = size * (T.w ? 1.75 : 2.6) * lerp(0.9, 1.2, rand()); let best: Node | null = null, bc = Infinity;
    // Usually a few dozen tries are plenty; keep looking, with wider turns, while every option still runs into something.
    for (let k = 0; k < 54 || (k < 180 && bc > size * 7); k++) {
      const turn = (rand() - 0.5) * (k < 54 ? 1.7 : 2.6), dir = prev.h + turn, d = base * (1 + (k % 18) * 0.13), x = prev.x + Math.cos(dir) * d, y = prev.y + Math.sin(dir) * d, h = dir + clamp(turn, -0.8, 0.8) * 0.6;
      let c = Math.abs(ang(dir - goal)) * size * 0.9 + Math.abs(ang(h - goal)) * size * 0.4 + d * 0.62 + rand() * size * 0.25;
      const pts = new Float32Array((STEPS + 1) * 2), m = d * 0.38, ax = prev.x + Math.cos(prev.h) * m, ay = prev.y + Math.sin(prev.h) * m, qx = x - Math.cos(h) * m, qy = y - Math.sin(h) * m; let len = 0;
      for (let q = 0; q <= STEPS; q++) { const s = q / STEPS, v = 1 - s, a = v * v * v, b = 3 * v * v * s, e = 3 * v * s * s, f = s * s * s; pts[q * 2] = a * prev.x + b * ax + e * qx + f * x; pts[q * 2 + 1] = a * prev.y + b * ay + e * qy + f * y; if (q) len += Math.hypot(pts[q * 2] - pts[q * 2 - 2], pts[q * 2 + 1] - pts[q * 2 - 1]); }
      for (const n of near) if (n.lb) c += through(n.lb.big, size * 0.2, pts) * 12 + Math.sqrt(overlap(n.lb.big, { x: x - size * 0.3, y: y - size * 0.3, w: size * 0.6, h: size * 0.6 })) * 12 + through({ x: Math.min(n.x, n.lb.tx), y: Math.min(n.y, n.lb.ty), w: Math.abs(n.x - n.lb.tx), h: Math.abs(n.y - n.lb.ty) }, 0, pts) * (n === prev ? 0 : 3);
      let lb: Label | null = null;
      if (lbl) for (const side of rand() < 0.5 ? [1, -1] : [-1, 1]) {
        const a = h + side * lerp(0.95, k % 3 === 2 ? 1.95 : 1.3, rand()), L = size * lerp(0.95, 1.25, rand()), sg = (Math.cos(a) >= 0 ? 1 : -1) as 1 | -1, s = lbl.s, gap = size * 0.2, asc = Math.max(s.asc, lbl.size * 0.72), desc = Math.max(s.desc, lbl.size * 0.05), up0 = asc - lbl.size * 0.3, dn = desc + lbl.size * 0.3;
        // Where the line runs level, tall scripts need a longer twig to clear it.
        const below = Math.sin(a) > 0, clear = ((below ? up0 : dn) * PEAK + size * 0.3) * smooth((Math.abs(Math.cos(h)) - 0.35) / 0.4), tx = x + Math.cos(a) * L, ty = y + (below ? Math.max(Math.sin(a) * L, clear) : Math.min(Math.sin(a) * L, -clear));
        const boxAt = (z: number): Box => ({ x: sg > 0 ? tx + gap : tx - gap - s.w * z, y: ty - up0 * z, w: s.w * z, h: (up0 + dn) * z }), big = boxAt(PEAK), box = boxAt(1); let cc = c + (prev.lb && Math.sign(prev.lb.ty - prev.y) === Math.sign(ty - y) && !tall ? size * 0.5 : 0) + (tall && prev.lb && prev.lb.dir === sg ? size * 0.5 : 0);
        for (const n of near) { if (n.lb) cc += Math.sqrt(overlap(big, n.lb.box, size * 0.26)) * 14; if (n.pts.length) cc += through(big, size * 0.2, n.pts) * 12; cc += Math.sqrt(overlap(big, { x: n.x - size * 0.2, y: n.y - size * 0.2, w: size * 0.4, h: size * 0.4 }, 0)) * 5; }
        cc += through(big, size * 0.2, pts) * 12 + segIn(big, size * 0.1, x, y, x + Math.cos(h) * size * 2.2, y + Math.sin(h) * size * 2.2) * 2.4 + segIn(big, size * 0.1, x, y, x + Math.cos(goal) * size * 7, y + Math.sin(goal) * size * 7) * 1.2 + segIn(big, size * 0.1, x, y, x + Math.cos(soon) * size * 7, y + Math.sin(soon) * size * 7) * 1.6;
        if (cc < bc) { const bend = side * L * 0.22; lb = { s, hot: shape(T.w!.text, fontCss(env, lbl.size * PEAK, 650), lbl.size * PEAK), size: lbl.size, tx, ty, bx: (x + tx) / 2 + Math.cos(a + Math.PI / 2) * bend, by: (y + ty) / 2 + Math.sin(a + Math.PI / 2) * bend, dir: sg, box, big }; bc = cc; best = { t: T.t, w: T.w, x, y, h, pts, len, lb, fx: lerp(x, big.x + big.w / 2, lerp(0.45, 0.85, prog(big.w * T.z, env.w * 0.2, env.w * 0.5))), fy: lerp(y, big.y + big.h / 2, 0.45), z: T.z, cost: 0, shoots: [] }; }
      } else if (c < bc) { bc = c; best = { t: T.t, w: null, x, y, h, pts, len, lb: null, fx: x, fy: y, z: T.z, cost: 0, shoots: [] }; }
    }
    best!.cost = bc; return best!;
  }

  /** Fine side shoots, kept clear of the words around them. A line's last node forks into a longer arm. */
  private sprout(i: number) {
    const { size, nodes, env } = this, n = nodes[i]; if (!n.pts.length) return; const r = rng(i * 131 + 17), near = nodes.slice(Math.max(0, i - 6), i + 7), w = n.w, end = !!w && w.i === this.song!.lines[w.line].words.length - 1;
    const clear = (s: Shoot) => near.every(k => !k.lb || (segIn(k.lb.big, size * 0.16, s.x, s.y, s.cx, s.cy) === 0 && segIn(k.lb.big, size * 0.16, s.cx, s.cy, s.ex, s.ey) === 0)) && near.every(k => k === n || !k.pts.length || through({ x: Math.min(s.ex, (s.cx + s.ex) / 2) - 1, y: Math.min(s.ey, (s.cy + s.ey) / 2) - 1, w: Math.abs(s.ex - s.cx) / 2 + 2, h: Math.abs(s.ey - s.cy) / 2 + 2 }, size * 0.1, k.pts) === 0);
    const grow = (x: number, y: number, a: number, len: number, birth: number, at: number, depth: number, side: number): Shoot | null => {
      for (let tryN = 0; tryN < 7; tryN++) {
        const b = a + side * lerp(0.2, 0.75, r()), L = len * lerp(0.75, 1.2, r()) * (1 - tryN * 0.07), cx = x + Math.cos(a) * L * 0.55, cy = y + Math.sin(a) * L * 0.55, ex = cx + Math.cos(b) * L * 0.5, ey = cy + Math.sin(b) * L * 0.5, s: Shoot = { x, y, cx, cy, ex, ey, at, birth, ph: r() * 6.28, bud: r() < 0.6 ? 1 : 0, w: Math.max(0.55, 0.95 - depth * 0.2), g: 0, kids: [] };
        if (!clear(s)) { a += (r() - 0.5) * 0.7; side = -side; continue; }
        const kids = depth > 2 ? 0 : len > size * 5 ? 5 : len > size * 2 ? 3 : r() < 0.6 ? 1 : 0;
        for (let k = 0; k < kids; k++) { const q = lerp(0.35, 0.85, (k + r()) / kids), v = 1 - q, kx = v * v * x + 2 * v * q * cx + q * q * ex, ky = v * v * y + 2 * v * q * cy + q * q * ey, sd = k % 2 ? 1 : -1, kid = grow(kx, ky, lerp(a, b, q) + sd * lerp(0.4, 0.8, r()), len * lerp(0.26, 0.5, r()) * lerp(1.15, 0.8, q), 0, q, depth + 1, sd); if (kid) s.kids.push(kid); }
        return s;
      } return null;
    };
    const prevT = nodes[i - 1].t, count = env.preview ? 1 : r() < 0.35 ? 2 : 1;
    for (let k = 0; k < count; k++) { const q = 2 + Math.floor(r() * (STEPS - 4)), x = n.pts[q * 2], y = n.pts[q * 2 + 1], th = Math.atan2(n.pts[q * 2 + 3] - y, n.pts[q * 2 + 2] - x), sd = r() < 0.5 ? 1 : -1, s = grow(x, y, th + sd * lerp(0.35, 0.7, r()), size * lerp(0.8, 1.9, r()), lerp(prevT, n.t, easeInv(q / STEPS)), 0, 0, sd); if (s) n.shoots.push(s); }
    if ((end || (!w && r() < 0.45)) && nodes[i + 1]) { let away = ang(nodes[i + 1].h - n.h) > 0 ? -1 : 1, s: Shoot | null = null; for (let k = 0; k < 6 && !s; k++) { s = grow(n.x, n.y, n.h + away * lerp(0.3, 0.75, r()), size * lerp(6, 10, r()) * (1 - k * 0.09), n.t + 0.05, 0, 0, away); away = -away; } if (s) { s.w = 1.6; n.shoots.push(s); } }
  }

  /** Index of the node the line is heading for at time t, and how far along it is. */
  private tip(t: number) { const T = this.times; let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m].t <= t) lo = m + 1; else hi = m; } const k = Math.min(lo, T.length - 1); return { k, p: k ? ease(prog(t, T[k - 1].t, T[k].t)) : 1 }; }
  /** Camera: the point of interest averaged over a window of song time, so it glides and lands the same on every seek. */
  private camera(t: number) {
    let x = 0, y = 0, z = 0, W = 0; for (let q = -6; q <= 5; q++) { const g = Math.exp(-((q / 3.1) ** 2)), { k, p } = this.tip(t + q * 0.2 + 0.08), b = this.nodes[k], a = this.nodes[Math.max(0, k - 1)]; x += lerp(a.fx, b.fx, p) * g; y += lerp(a.fy, b.fy, p) * g; z += lerp(a.z, b.z, p) * g; W += g; }
    return { x: x / W, y: y / W, z: z / W };
  }
  /** Extra nudge that keeps the words being sung inside the page, easing in just before each and out after it. */
  private keep(t: number, k: number, mx: number, my: number, z: number) {
    const { env } = this, px = env.w * 0.045, py = env.h * 0.08; let sx = 0, sy = 0;
    for (let i = Math.max(1, k - 3); i <= k + 1; i++) { const n = this.nodes[i]; if (!n?.lb || !n.w) continue; const r = t - restAt(this.song!.lines[n.w.line], n.w), g = smooth(prog(t, n.t - 0.4, n.t + 0.12)) * (1 - smooth(r / 0.7)); if (g <= 0) continue; const b = n.lb.big, x = b.x * z + mx + sx, y = b.y * z + my + sy; sx += g * (Math.max(0, px - x) - Math.max(0, x + b.w * z - (env.w - px))); sy += g * (Math.max(0, py - y) - Math.max(0, y + b.h * z - (env.h - py))); }
    return [sx, sy];
  }

  frame(f: Frame) {
    const { c, env, u, size, song } = this, still = env.reduceMotion, C = env.colors, t = f.t; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h);
    if (!song || !this.times.length) { this.drift(f, 0, 0, 1); return; }
    const { k, p } = this.tip(t); this.ensure(k + 6); if (++this.idle % 4 === 0) this.ensure(this.nodes.length - 6); const nodes = this.nodes, cam = this.camera(t), tall = env.w < env.h, rtl = song.lines[0].rtl;
    const ax = env.w * (tall ? 0.5 : rtl ? 0.37 : 0.63), ay = env.h * (tall ? 0.37 : 0.5), bob = still ? 0 : u * 0.004, mx0 = ax - cam.x * cam.z, my0 = ay - cam.y * cam.z, nudge = this.keep(t, k, mx0, my0, cam.z), mx = mx0 + nudge[0] + Math.sin(f.now * 0.23) * bob, my = my0 + nudge[1] + Math.cos(f.now * 0.19) * bob;
    this.drift(f, cam.x * cam.z - nudge[0], cam.y * cam.z - nudge[1], cam.z);
    this.hand = [(f.pointer.x - mx) / cam.z, (f.pointer.y - my) / cam.z, f.pointer.power];
    c.save(); c.translate(mx, my); c.scale(cam.z, cam.z); c.lineCap = 'round'; c.lineJoin = 'round';
    const L = -mx / cam.z - size * 3, R = (env.w - mx) / cam.z + size * 3, T = -my / cam.z - size * 3, B = (env.h - my) / cam.z + size * 3, thin = Math.max(0.8 / cam.z, u * 0.0011); let from = k; while (from > 1 && k - from < 90) { const n = nodes[from - 1]; if (k - from > 12 && (n.x < L - size * 5 || n.x > R + size * 5 || n.y < T - size * 5 || n.y > B + size * 5)) break; from--; }
    // Side shoots first, underneath everything.
    for (let i = from; i <= k; i++) for (const s of nodes[i].shoots) this.shoot(f, s, s.birth, thin);
    // The line itself: thickens as it ages, brightest where it is still being drawn.
    let hx = nodes[0].x, hy = nodes[0].y;
    for (let i = Math.max(1, from); i <= k; i++) {
      const n = nodes[i], P = n.pts, live = i === k, age = Math.max(0, t - n.t), stop = live ? p * STEPS : STEPS, w = thin * lerp(1.25, 2.5, outCubic(age / 2.2)); if (Math.max(n.x, P[0]) < L || Math.min(n.x, P[0]) > R || Math.max(n.y, P[1]) < T || Math.min(n.y, P[1]) > B) continue;
      c.beginPath(); c.moveTo(P[0], P[1]); for (let q = 1; q <= Math.floor(stop); q++) c.lineTo(P[q * 2], P[q * 2 + 1]);
      if (live) { const q = Math.min(STEPS - 1, Math.floor(stop)), s = stop - q; hx = lerp(P[q * 2], P[q * 2 + 2], s); hy = lerp(P[q * 2 + 1], P[q * 2 + 3], s); c.lineTo(hx, hy); }
      c.lineWidth = w; const fresh = live ? 1 : clamp(1 - age); c.strokeStyle = rgba(mix(C.text, C.bright, fresh * 0.85), lerp(lerp(0.5, 0.34, prog(age, 1, 10)), 0.92, fresh)); c.stroke();
    }
    for (let i = from; i <= k; i++) { const n = nodes[i]; if ((i < k || p >= 1) && n.x > L - size * 9 && n.x < R + size * 9 && n.y > T && n.y < B) this.node(f, n, thin); }
    const push = still ? 0 : f.beat.pulse; drawGlow(c, C.accent, hx, hy, size * (0.8 + push * 0.35), 0.75); drawGlow(c, C.bright, hx, hy, size * 0.32, 1);
    c.restore();
    const nx = nodes[k]; if (nx?.lb && nx.t - t < 0.45) this.soft.get(nx.lb.hot, C.bright, size * 0.16, env.dpr);
  }

  private node(f: Frame, n: Node, thin: number) {
    const { c, env, size } = this, C = env.colors, still = env.reduceMotion, a = f.t - n.t, w = n.w; if (a < 0) return;
    if (!w || !n.lb) { const pop = still ? 1 : spring(a, 260, 18); c.fillStyle = mix(C.bg, C.text, 0.42); c.beginPath(); c.arc(n.x, n.y, size * 0.075 * pop, 0, 6.2832); c.fill(); return; }
    const l = n.lb, line = this.song!.lines[w.line], m = arrive(a, f.t - restAt(line, w), PEAK, still), pop = still ? 1 : spring(a, 420, 17), r0 = size * lerp(0.155, 0.25, m.hot), since = f.t - restAt(line, w), beat = still ? 0 : f.beat.pulse * m.hot, old = prog(a, 1.5, 9);
    if (a < 0.9 && !still) for (const d of [0, 0.13]) { const q = prog(a, d, d + 0.72); if (q > 0 && q < 1) { c.strokeStyle = rgba(d ? C.bright : C.accent, (1 - q) ** 2 * (d ? 0.35 : 0.8)); c.lineWidth = thin * lerp(2.2, 0.6, q); c.beginPath(); c.arc(n.x, n.y, r0 + size * (d ? 0.95 : 1.35) * outCubic(q), 0, 6.2832); c.stroke(); } }
    // Twig out to the word.
    const g = still ? 1 : outCubic(prog(a, 0, 0.26)), lit = lerp(lerp(0.52, 0.3, old), 0.95, m.hot); c.strokeStyle = rgba(mix(C.text, C.accent, m.hot * 0.6), lit); c.lineWidth = thin * lerp(1, 1.5, m.hot); c.beginPath(); c.moveTo(n.x, n.y); for (let q = 1; q <= 7; q++) { const s = (q / 7) * g, v = 1 - s; c.lineTo(v * v * n.x + 2 * v * s * l.bx + s * s * l.tx, v * v * n.y + 2 * v * s * l.by + s * s * l.ty); } c.stroke();
    if (m.hot > 0.01) drawGlow(c, C.accent, n.x, n.y, size * (1.25 + beat * 0.35), 0.5 * m.hot);
    c.fillStyle = C.bg; c.beginPath(); c.arc(n.x, n.y, r0 * pop, 0, 6.2832); c.fill(); c.lineWidth = thin * 1.25; c.strokeStyle = mix(C.bg, mix(C.text, C.accent, m.hot), lerp(lerp(0.75, 0.42, old), 1, m.hot)); c.stroke();
    c.fillStyle = mix(C.bg, C.accent, lerp(lerp(0.75, 0.4, old), 1, m.hot)); c.beginPath(); c.arc(n.x, n.y, r0 * lerp(0.5, 0.68 + beat * 0.12, m.hot) * clamp(pop, 0, 1.4), 0, 6.2832); c.fill();
    // The word. It rests quietly, then lets go after a while so long pauses don't leave stale lyrics behind.
    const gone = smooth(prog(since, 7, 11)); if (gone >= 1) return; const sc = m.scale, hot = sc > 1.12, s = hot ? l.hot : l.s, k = sc / (hot ? PEAK : 1), gap = size * 0.2, al = m.alpha * (1 - gone), oy = l.ty + l.size * 0.3 * sc + (still ? 0 : m.dy * size);
    c.save(); c.translate(l.tx + l.dir * gap, oy); c.scale(k, k); const x = l.dir > 0 ? 0 : -s.w;
    if (m.sharp < 1 && a < 0.3) { c.globalAlpha = al * (1 - m.sharp); c.save(); const q = sc / PEAK / k; c.scale(q, q); this.soft.draw(c, l.hot, l.dir > 0 ? 0 : -l.hot.w, 0, C.bright, size * 0.16, env.dpr); c.restore(); }
    c.globalAlpha = al * m.sharp; c.fillStyle = ink(mix(C.text, C.bright, m.hot), lerp(lerp(0.78, 0.42, prog(since, 1, 6)), 1, m.hot), w.script, C.bg); drawWord(c, s, x, 0); c.restore();
  }

  private shoot(f: Frame, s: Shoot, birth: number, thin: number) {
    const { c, env, size } = this, still = env.reduceMotion, age = f.t - birth; if (age <= 0) { s.g = 0; return; }
    // Growth creeps, and jumps ahead on every beat. After a seek it is simply as grown as its age.
    const pace = s.w > 1.2 ? 0.42 : 1, full = clamp(age * 0.55 * pace); if (f.seeked || still || s.g < full * 0.4) s.g = full; else s.g = clamp(s.g + f.dt * (0.16 + f.beat.pulse * 1.7) * pace); const g = outCubic(s.g); if (g <= 0.01) return;
    const near = this.hand[2] > 0.01 ? this.hand[2] * clamp(1 - Math.hypot(this.hand[0] - s.ex, this.hand[1] - s.ey) / (size * 6)) : 0, sw = still ? 0 : Math.sin(f.now * 0.9 + s.ph) * size * 0.05 + f.beat.pulse * size * 0.035, ex = s.ex - (s.ey - s.y) * 0.03 * sw + (this.hand[0] - s.ex) * near * 0.35, ey = s.ey + (s.ex - s.x) * 0.03 * sw + (this.hand[1] - s.ey) * near * 0.35, C = env.colors; let x = s.x, y = s.y; c.strokeStyle = rgba(C.text, lerp(0.5, s.w > 1.2 ? 0.36 : 0.26, prog(age, 1, 6))); c.lineWidth = thin * s.w * (0.6 + 0.4 * g); c.beginPath(); c.moveTo(x, y);
    for (let q = 1; q <= 8; q++) { const v = (q / 8) * g, m = 1 - v; x = m * m * s.x + 2 * m * v * s.cx + v * v * ex; y = m * m * s.y + 2 * m * v * s.cy + v * v * ey; c.lineTo(x, y); } c.stroke();
    if (s.bud && g > 0.7) { const b = (g - 0.7) / 0.3; c.fillStyle = mix(C.bg, C.accent, Math.max(near, lerp(0.42, 0.8, still ? 0 : f.beat.pulse * Math.exp(-age * 0.25)))); c.beginPath(); c.arc(x, y, size * 0.052 * b * (s.w > 1 ? 1.4 : 1) * (1 + near), 0, 6.2832); c.fill(); }
    for (const kid of s.kids) if (g > kid.at) this.shoot(f, kid, birth + 0.5 + kid.at * 0.8, thin);
  }

  /** Pollen in the air behind the branches, sliding slower than the page so the camera has something to move against. */
  private drift(f: Frame, x: number, y: number, z: number) {
    const { c, env, u } = this, now = env.reduceMotion ? 0 : f.now, m = 0.06;
    for (const s of this.motes) { const k = 0.12 + s.z * 0.22, wx = ((((s.x * env.w - x * k + now * 3 * s.sp) / env.w) % 1) + 1) % 1, wy = ((((s.y * env.h - y * k + Math.sin(now * 0.3 * s.sp + s.ph) * 8) / env.h) % 1) + 1) % 1, e = smooth(Math.min(wx, 1 - wx, wy, 1 - wy) / m); c.fillStyle = rgba(env.colors.text, e * s.a * s.z * 0.2 * (0.7 + f.beat.high * 0.5)); c.beginPath(); c.arc(wx * env.w, wy * env.h, Math.max(0.5, u * 0.0013 * s.r * z), 0, 6.2832); c.fill(); }
  }
}
/** Travel between nodes: mostly even, with a soft start and landing. */
const ease = (p: number) => lerp(p, p * p * (3 - 2 * p), 0.7), easeInv = (y: number) => { let a = 0, b = 1; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (ease(m) < y) a = m; else b = m; } return a; };
const ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Length of a sampled curve inside a box. */
function through(b: Box, m: number, p: Float32Array) { const e = p.length - 2, pad = m + Math.hypot(p[e] - p[0], p[e + 1] - p[1]) * 0.4; if (Math.max(p[0], p[e]) < b.x - pad || Math.min(p[0], p[e]) > b.x + b.w + pad || Math.max(p[1], p[e + 1]) < b.y - pad || Math.min(p[1], p[e + 1]) > b.y + b.h + pad) return 0; let s = 0; for (let i = 2; i < p.length; i += 2) s += segIn(b, m, p[i - 2], p[i - 1], p[i], p[i + 1]); return s; }
export default { create: (h, e) => new Branches(h, e) } satisfies ThemeModule;
