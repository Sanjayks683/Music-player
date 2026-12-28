/** Web: each line spins a spider's web, a strand for every word; the next line tears it loose and it falls away. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { clamp, inOutCubic, lerp, noise, outCubic, prog, rng, smooth, spring } from '../../core/anim';
import { mix, rgba } from '../../core/color';
import { fontCss } from '../../core/fonts';
import { drawWord, fitCanvas, makeCanvas, shape, type Shape } from '../../core/layout';
import { lineBoost } from '../../core/text';
import { arrive, drawGlow, ink, leaveAt, restAt, SoftWords, unit } from '../constellation/fx';

const PEAK = 1.16, D = Math.PI / 180, SEG = 5;
interface Text { i: number; s: Shape; hot: Shape; size: number; r: number; lift: number; asc: number; desc: number; flip: boolean }
interface Spoke { th: number; cs: number; sn: number; birth: number; R: number; far: number; ph: number; /** seconds after the tear starts that its outer end lets go */ rel: number; txt: Text | null }
interface Web { x: number; y: number; r0: number; rings: number; size: number; spokes: Spoke[]; rad: Float32Array; seed: Float32Array; dew: { s: number; j: number; q: number; sz: number; ph: number }[]; side: number; out: number; end: number }

class WebTheme implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private webs = new Map<number, Web>(); private soft = new SoftWords(); private u = 0; private f!: Frame;
  /** Scratch vertex positions for the web being drawn: [spoke][ring]. */
  private vx = new Float32Array(0); private vy = new Float32Array(0); private px = 0; private py = 0;
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; this.webs.clear(); this.soft.clear(); }
  restyle() { fitCanvas(this.cv, this.env); this.webs.clear(); this.soft.clear(); this.u = unit(this.env); }
  destroy() { this.cv.remove(); }

  private web(l: Line): Web {
    const hit = this.webs.get(l.i); if (hit) return hit;
    const { env, u } = this, r = rng(`${this.song!.id}/web/${l.i}`), n = l.words.length, tall = env.w < env.h, boost = lineBoost(l.script);
    const x = env.w * lerp(0.46, 0.54, r()), y = env.h * (tall ? lerp(0.44, 0.52, r()) : lerp(0.47, 0.55, r()));
    // Words keep to two fans either side of the hub, so no strand is ever too steep to read. Clockwise from upper left; mirrored for right-to-left.
    const lim = (tall ? 64 : 50 + clamp((n - 8) / 10) * 8) * D, total = lim * 4, head = lim * 0.5, at = (p: number) => { p = ((p % total) + total) % total; const a = p < head ? Math.PI + lim - head + p : p < head + lim * 2 ? -lim + (p - head) : Math.PI - lim + (p - head - lim * 2); return l.rtl ? Math.PI - a : a; };
    const step = total / n, spin = n === 1 ? lim * 1.35 : n < 4 ? lerp(-0.1, 0.12, r()) * lim : lerp(-0.18, 0.18, r()) * step, angs = l.words.map((_, k) => norm(at(k * step + spin + (n > 1 ? (r() - 0.5) * step * 0.16 : 0))));
    const order = angs.map((a, k) => ({ a, k })).sort((p, q) => p.a - q.a); let gap = Math.PI; if (n > 1) order.forEach((o, i) => { gap = Math.min(gap, i ? o.a - order[i - 1].a : o.a + Math.PI * 2 - order[n - 1].a); });
    let size = Math.max(env.preview ? 9 : 12, u * lerp(tall ? 0.056 : 0.043, tall ? 0.034 : 0.0265, clamp((n - 4) / 12)) * (n > 16 ? 16 / n : 1)) * lerp(1, env.scale, 0.85); const need = Math.min(gap, 27 * D); let r0 = Math.max(size * 1.3, (size * 1.22 * boost) / Math.sin(need));
    const room = Math.min(env.w, env.h * 1.2) * 0.2; if (r0 > room) { const k = Math.max(0.72, room / r0); size *= k; r0 *= k; }
    const mx = env.w * 0.035, my = env.h * 0.055, reach = (a: number, px: number, py: number) => { const cs = Math.cos(a), sn = Math.sin(a), dx = cs > 0 ? env.w - px - x : x - px, dy = sn > 0 ? env.h - py - y : y - py; return Math.min(dx / Math.max(1e-6, Math.abs(cs)), dy / Math.max(1e-6, Math.abs(sn))); };
    const rx = env.w * (tall ? 0.47 : 0.45), ry = env.h * (tall ? 0.42 : 0.47), rim = (a: number) => 1 / ((Math.abs(Math.cos(a)) / rx) ** 2.3 + (Math.abs(Math.sin(a)) / ry) ** 2.3) ** (1 / 2.3);
    const spokes: Spoke[] = l.words.map((w, k) => {
      const a = angs[k], flip = Math.cos(a) < 0, probe = shape(w.text, fontCss(env, size, 650), size), max = (reach(a, mx, my) - r0 - size * 0.25) / PEAK, sz = probe.w > max ? (size * max) / probe.w : size, s = sz === size ? probe : shape(w.text, fontCss(env, sz, 650), sz), slack = max - s.w;
      const txt: Text = { i: k, s, hot: shape(w.text, fontCss(env, sz * PEAK, 650), sz * PEAK), size: sz, r: r0 + clamp(slack * 0.45, 0, size * 1.3) * r(), lift: Math.max(s.desc, sz * 0.2) + sz * 0.07, asc: Math.max(s.asc, sz * 0.72), desc: Math.max(s.desc, sz * 0.12), flip };
      return { th: a, cs: Math.cos(a), sn: Math.sin(a), birth: w.start, R: Math.max(rim(a) * lerp(0.93, 1.05, r()), Math.min(txt.r + s.w + size * 0.5, reach(a, 0, 0))), far: reach(a, -size, -size), ph: r() * 6.28, rel: 0, txt };
    }).sort((p, q) => p.th - q.th);
    // Bare strands fill the wide gaps, spun straight after the word before them.
    const own = spokes.slice(); for (let i = 0; i < n; i++) { const A = own[i], B = own[(i + 1) % n], g = (B.th - A.th + Math.PI * 2 - 1e-6) % (Math.PI * 2) + 1e-6, m = g < 54 * D ? 0 : g < 98 * D ? 1 : g < 145 * D ? 2 : g < 220 * D ? 3 : Math.round(g / (52 * D)) - 1; const lead = Math.min(A.birth, B.birth); for (let k = 1; k <= m; k++) { const a = norm(A.th + (g * (k + (r() - 0.5) * 0.16)) / (m + 1)); spokes.push({ th: a, cs: Math.cos(a), sn: Math.sin(a), birth: lead + 0.1 + 0.07 * k, R: rim(a) * lerp(0.92, 1.04, r()), far: reach(a, -size, -size), ph: r() * 6.28, rel: 0, txt: null }); } }
    spokes.sort((p, q) => p.th - q.th);
    const S = spokes.length, rings = env.preview ? 6 : tall ? 9 : 8, rad = new Float32Array(S * (rings + 1)), seed = new Float32Array(S * (rings + 1)), dew: Web['dew'] = [];
    // One continuous spiral: every strand meets it a little further out than the last.
    for (let s = 0; s < S; s++) for (let j = 0; j <= rings; j++) { const p = clamp((j + s / S) / (rings + 0.6)); rad[s * (rings + 1) + j] = lerp(r0 * 0.36, spokes[s].R, p ** 1.12) * (1 + (r() - 0.5) * 0.035); seed[s * (rings + 1) + j] = r(); }
    for (let k = 0; k < (env.preview ? 6 : 17); k++) dew.push({ s: (r() * S) | 0, j: 1 + ((r() * (rings - 1)) | 0), q: r() < 0.45 ? 0 : r(), sz: lerp(0.5, 1.25, r() ** 2), ph: r() * 6.28 });
    const side = r() < 0.5 ? 1 : -1; for (const s of spokes) s.rel = 0.58 * clamp(0.5 - (side * s.cs * s.R) / env.w) ** 1.15;
    const out = leaveAt(this.song!, l.i), web: Web = { x, y, r0, rings, size, spokes, rad, seed, dew, side, out, end: out + 1.5 }; this.webs.set(l.i, web); return web;
  }

  /** Where a point `r` along strand `s` is now: trembling, leaning to a fingertip, or falling. */
  private at(w: Web, s: Spoke, r: number) {
    const f = this.f, { env, u } = this, still = env.reduceMotion; let px = w.x + s.cs * r, py = w.y + s.sn * r;
    if (!still) { const a = f.t - s.birth, bow = Math.sin(Math.PI * clamp(r / s.far)), pluck = a > 0 ? Math.exp(-a * 3.4) * Math.sin(a * 44) * w.size * 0.13 : 0, hum = Math.sin(f.now * 31 + s.ph) * f.beat.pulse * w.size * 0.022 + Math.sin(f.now * 0.8 + s.ph) * w.size * 0.018, k = (pluck + hum) * bow; px -= s.sn * k; py += s.cs * k; }
    const P = f.pointer; if (P.power > 0.01) { const dx = P.x - px, dy = P.y - py, d = Math.hypot(dx, dy), R = u * 0.16; if (d < R) { const k = (1 - d / R) ** 2 * P.power * 0.4; px += dx * k; py += dy * k; } }
    // Tearing: anchors let go one after another from one side, the hub swings toward the side still holding, then everything drops.
    const tau = f.t - w.out; if (tau > 0 && !still) {
      const k = r / s.R, free = tau - s.rel, g = env.h * 2.9, q = Math.max(0, free), drop = Math.max(0, tau - 0.5), swing = smooth(tau / 0.75), hx = -w.side * env.w * 0.1 * swing, hy = env.h * 0.1 * swing + g * 0.5 * drop * drop, ex = -w.side * env.w * 0.13 * q - s.cs * s.R * 0.4 * outCubic(q / 0.45), ey = g * 0.42 * q * q + env.h * 0.05 * q - s.sn * s.R * 0.4 * outCubic(q / 0.45), m = Math.min(k, 1.15), flap = Math.sin(tau * 13 - k * 4 + s.ph) * w.size * 0.3 * m * clamp(q * 5) * Math.exp(-q * 1.6);
      px += lerp(hx, ex, m) - s.sn * flap; py += lerp(hy, ey, m) + s.cs * flap;
    }
    this.px = px; this.py = py;
  }

  frame(f: Frame) {
    const { c, env, song } = this; this.f = f; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h); c.lineCap = 'round'; c.lineJoin = 'round';
    const li = f.cur.line, L = song?.lines, prevOut = li >= 0 && song ? leaveAt(song, li) : -9, idle = !L?.length ? 1 : smooth((f.t - prevOut - 0.7) / 1.6) * (1 - smooth(prog(f.t, (L[li + 1]?.start ?? 1e9) - 0.7, (L[li + 1]?.start ?? 1e9) + 0.3))); if (idle > 0.01) this.gossamer(f, idle);
    if (!song || !L) return; const next = L[li + 1]; if (next && f.cur.lineP > 0.5) this.web(next);
    for (let j = Math.max(0, li - 2); j <= li + 1; j++) { const l = L[j]; if (l && f.t > l.start - 0.2 && f.t < leaveAt(song, j) + 1.5) this.draw(f, l); }
  }

  private draw(f: Frame, l: Line) {
    const { c, env, u } = this, C = env.colors, w = this.web(l), S = w.spokes.length, K = w.rings + 1, still = env.reduceMotion, t = f.t, tau = t - w.out, fall = Math.max(0, tau), fade = still ? 1 - smooth(tau / 0.5) : 1 - smooth((tau - 0.75) / 0.7); if (fade <= 0) return;
    if (this.vx.length < S * K) { this.vx = new Float32Array(S * K); this.vy = new Float32Array(S * K); } const { vx, vy } = this;
    for (let s = 0; s < S; s++) for (let j = 0; j < K; j++) { this.at(w, w.spokes[s], w.rad[s * K + j]); vx[s * K + j] = this.px; vy[s * K + j] = this.py; }
    const thin = Math.max(0.6, u * 0.00082), silk = mix(C.text, C.bright, 0.3), reach = (s: Spoke) => (still ? prog(t, s.birth - 0.1, s.birth + 0.15) : t < s.birth - 0.17 ? 0 : outCubic(prog(t, s.birth - 0.17, s.birth + 0.1)));
    // Spiral threads, bucketed by brightness so each bucket is a single stroke.
    const B = 6, buckets: number[][] = [[], [], [], [], [], []];
    for (let s = 0; s < S; s++) {
      const n = (s + 1) % S, up = n === 0 ? 1 : 0, born = Math.max(w.spokes[s].birth, w.spokes[n].birth); if (t < born) continue;
      for (let j = 0; j < K - up; j++) { const sd = w.seed[s * K + j], p = prog(t, born + 0.1 + j * 0.05, born + 0.34 + j * 0.05); if (p <= 0) continue; const cut = Math.max(w.spokes[s].rel, w.spokes[n].rel) * 0.7 + sd * 0.55 + 0.05, snap = fall ? 1 - prog(fall, cut, cut + 0.2) : 1; if (snap <= 0) continue; const glint = Math.exp(-(t - born - j * 0.05) * 2.2) * 0.45, a = clamp((0.23 + sd * 0.15 + glint) * lerp(1, 0.6, j / K) * snap * fade); buckets[Math.min(B - 1, Math.floor(a * B * 1.6))].push(s * K + j, n * K + j + up, p); }
    }
    buckets.forEach((b, bi) => {
      if (!b.length) return; c.strokeStyle = rgba(silk, ((bi + 0.6) / (B * 1.6)) * 1); c.lineWidth = thin * 0.9; c.beginPath();
      for (let i = 0; i < b.length; i += 3) { const A = b[i], Z = b[i + 1], p = inOutCubic(b[i + 2]), ax = vx[A], ay = vy[A], zx = vx[Z], zy = vy[Z], mx = (ax + zx) / 2, my = (ay + zy) / 2, len = Math.hypot(zx - ax, zy - ay), qx = mx + (w.x - mx) * 0.085, qy = my + (w.y - my) * 0.085 + len * (0.035 + fall * 0.25); c.moveTo(ax, ay); if (p >= 1) c.quadraticCurveTo(qx, qy, zx, zy); else { const bx = lerp(ax, qx, p), by = lerp(ay, qy, p); c.quadraticCurveTo(bx, by, lerp(bx, lerp(qx, zx, p), p), lerp(by, lerp(qy, zy, p), p)); } }
      c.stroke();
    });
    // Strands.
    for (const s of w.spokes) {
      const g = reach(s); if (g <= 0) continue; const a = t - s.birth, loose = fall ? outCubic((fall - s.rel) / 0.3) : 0, end = lerp(s.far, s.R * 0.98, loose) * g, on = Math.min(end, s.R), word = !!s.txt, m = word ? this.heat(l, s.txt!.i, t) : 0;
      c.strokeStyle = rgba(mix(silk, C.bright, m), clamp((word ? 0.42 : 0.28) + 0.4 * m + 0.4 * Math.exp(-Math.max(0, a) * 3)) * fade); c.lineWidth = thin * (word ? 1.25 : 1) * (1 + m * 0.5); this.strand(w, s, 0, on);
      if (end > on) { c.strokeStyle = rgba(silk, 0.13 * fade); c.lineWidth = thin * 0.9; this.strand(w, s, on, end); }
      // A bead of light runs down the strand as it is shot.
      if (!still && a > -0.17 && a < 0.62 && !fall) { const p = prog(a, -0.17, 0.62), r = s.far * outCubic(p); this.at(w, s, r); drawGlow(c, word ? C.accent : silk, this.px, this.py, w.size * (word ? 0.75 : 0.35), (1 - p) * (word ? 0.9 : 0.4)); }
    }
    // Hub.
    const h = clamp((t - l.start + 0.15) / 0.25) * fade; if (h > 0) { this.at(w, w.spokes[0], 0); const hx = this.px, hy = this.py; drawGlow(c, C.accent, hx, hy, w.r0 * (0.85 + (still ? 0 : f.beat.pulse * 0.16)), 0.3 * h * (1 - clamp(fall * 2))); c.fillStyle = rgba(C.bright, 0.8 * h); c.beginPath(); c.arc(hx, hy, thin * 1.7, 0, 6.2832); c.fill(); }
    // Dew.
    for (const d of w.dew) { const n = (d.s + 1) % S, up = n === 0 ? 1 : 0; if (d.j + up >= K) continue; const born = Math.max(w.spokes[d.s].birth, w.spokes[n].birth) + 0.4 + d.j * 0.05, k = clamp((t - born) / 0.4); if (k <= 0) continue; const A = d.s * K + d.j, Z = n * K + d.j + up, q = d.q, v = 1 - q, ax = vx[A], ay = vy[A], zx = vx[Z], zy = vy[Z], mx = (ax + zx) / 2, my = (ay + zy) / 2, len = Math.hypot(zx - ax, zy - ay), qx = mx + (w.x - mx) * 0.085, qy = my + (w.y - my) * 0.085 + len * (0.035 + fall * 0.25), x = v * v * ax + 2 * v * q * qx + q * q * zx, y = v * v * ay + 2 * v * q * qy + q * q * zy, tw = still ? 0.3 : (0.5 + 0.5 * Math.sin(f.now * 1.3 * d.sz + d.ph)) ** 5 + f.beat.high * 0.25, al = k * fade; c.fillStyle = rgba(C.bright, (0.35 + 0.6 * clamp(tw)) * al); c.beginPath(); c.arc(x, y, thin * (0.9 + d.sz * 0.9), 0, 6.2832); c.fill(); drawGlow(c, C.bright, x, y, w.size * 0.36 * d.sz * (0.5 + tw), clamp(tw) * 0.55 * al); }
    if (fall < 1.1) for (const s of w.spokes) if (s.txt) this.word(f, l, w, s, fade);
    const nx = l.words.find(q => q.start > t); if (nx && nx.start - t < 0.45) { const s = w.spokes.find(q => q.txt?.i === nx.i)!; this.soft.get(s.txt!.hot, C.bright, w.size * 0.14, env.dpr); }
  }
  private heat(l: Line, i: number, t: number) { const w = l.words[i], a = t - w.start; return a < 0 ? 0 : 1 - smooth((t - restAt(l, w)) / 0.3); }
  private strand(w: Web, s: Spoke, a: number, b: number) { const { c } = this; c.beginPath(); const n = this.f.pointer.power > 0.01 || this.f.t > w.out ? SEG * 2 : SEG; for (let k = 0; k <= n; k++) { this.at(w, s, lerp(a, b, k / n)); if (k) c.lineTo(this.px, this.py); else c.moveTo(this.px, this.py); } c.stroke(); }

  private word(f: Frame, l: Line, w: Web, s: Spoke, fade: number) {
    const { c, env } = this, C = env.colors, still = env.reduceMotion, x = s.txt!, wd = l.words[x.i], a = f.t - wd.start; if (a < 0) return;
    const fall = Math.max(0, f.t - w.out), m = arrive(a, f.t - restAt(l, wd), PEAK, still), al = m.alpha * Math.min(fade, 1 - smooth((fall - 0.08) / 0.45)); if (al <= 0) return;
    // Read the strand's direction from two live points, so words ride the web as it shakes and falls.
    const slide = still ? 0 : (1 - clamp(spring(a, 300, 24), 0, 1.1)) * -w.size * 0.8, r = x.r + slide; this.at(w, s, r); const ax = this.px, ay = this.py; let rot = s.th; if (fall > 0) { this.at(w, s, r + x.s.w); rot = Math.atan2(this.py - ay, this.px - ax); }
    const flip = x.flip, sc = m.scale; c.save(); c.translate(ax, ay); c.rotate(rot + (flip ? Math.PI : 0)); c.globalAlpha = 1;
    // Clear a quiet lane for the letters: the threads behind stop short of them.
    const W = x.s.w * sc, up = (x.asc + x.desc * 0.6) * sc, cy = -(x.lift + (x.asc - x.desc * 0.4) * 0.5 * sc), x0 = flip ? -W : 0, k = up * 0.42; c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 0.9 * al; c.lineWidth = up; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0 + Math.min(k, W * 0.5), cy); c.lineTo(x0 + W - Math.min(k, W * 0.5) + 0.01, cy); c.stroke(); c.globalCompositeOperation = 'source-over';
    const hot = sc > 1.06, S = hot ? x.hot : x.s, z = sc / (hot ? PEAK : 1); c.translate(0, -x.lift); c.scale(z, z); const left = flip ? -S.w : 0;
    if (m.sharp < 1 && a < 0.3) { c.save(); const q = hot ? 1 : 1 / PEAK; c.scale(q, q); c.globalAlpha = al * (1 - m.sharp); this.soft.draw(c, x.hot, flip ? -x.hot.w : 0, 0, C.bright, w.size * 0.14, env.dpr); c.restore(); }
    c.globalAlpha = al * m.sharp; c.fillStyle = ink(mix(C.text, C.bright, m.hot), lerp(0.74, 1, m.hot), wd.script, C.bg); drawWord(c, S, left, 0); c.restore(); c.globalAlpha = 1; c.lineCap = 'round';
  }

  /** Loose silk drifting through the quiet parts. */
  private gossamer(f: Frame, a: number) {
    const { c, env, u } = this, C = env.colors, now = env.reduceMotion ? 0 : f.now, N = 30, count = env.preview ? 2 : 4;
    for (let k = 0; k < count; k++) {
      const base = env.h * lerp(0.24, 0.78, (k + 0.5) / count), amp = env.h * 0.17, at = (p: number) => base + noise(p * 1.7 + now * 0.05 * (k % 2 ? 1 : -1) + k * 9, now * 0.045 + k * 3) * amp + noise(p * 5 - now * 0.12, k * 5 + 40) * amp * 0.12 * (1 + f.beat.level);
      c.strokeStyle = rgba(C.text, (0.12 + 0.1 * (k % 2)) * a); c.lineWidth = Math.max(0.6, u * 0.00085); c.beginPath(); for (let q = 0; q <= N; q++) { const p = q / N, x = lerp(-0.02, 1.02, p) * env.w, y = at(p); if (q) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
      for (let d = 0; d < 3; d++) { const p = (((d + 0.37 * k) / 3 + now * 0.006 * (k % 2 ? 1 : -1)) % 1 + 1) % 1, tw = (0.5 + 0.5 * Math.sin(now * 0.9 + d * 2.1 + k * 1.7)) ** 4, x = lerp(-0.02, 1.02, p) * env.w, y = at(p); c.fillStyle = rgba(C.bright, (0.25 + 0.6 * tw) * a); c.beginPath(); c.arc(x, y, Math.max(0.7, u * 0.0013), 0, 6.2832); c.fill(); drawGlow(c, C.accent, x, y, u * 0.014 * (0.5 + tw), 0.55 * tw * a); }
    }
  }
}
const norm = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export default { create: (h, e) => new WebTheme(h, e) } satisfies ThemeModule;
