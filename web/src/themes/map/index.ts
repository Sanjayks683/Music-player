/** A walk across San Francisco: every line drops a pin at the next landmark, with the lyric in its callout. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { fitCanvas, makeCanvas, type Ctx } from '../../core/layout';
import { clamp, inOutCubic, lerp, outCubic, prog, rng, smooth, spring } from '../../core/anim';
import { LineText, label, rr } from '../messages/kit';
import { AREAS, SEAS, STOPS, city, ll, type P } from './sf';
import { Scene, type View } from './scene';

const GOLD = '#ffc46b', SAND = '#e9d8a6', ENTER = 0.12, N = STOPS.length, HOME = ll(37.7745, -122.4490);
/** Songs begin somewhere worth seeing: the waterfront, downtown, the wharf, the Marina, the Mission, Alamo Square. */
const STARTS = ['Ferry Building', 'Union Square', 'Portsmouth Square', 'Coit Tower', 'Pier 39', 'Aquatic Park', 'Palace of Fine Arts', 'Twin Peaks', 'Mission Dolores', 'Painted Ladies', 'City Hall', 'South Park'].map(n => STOPS.findIndex(s => s.name === n)).filter(i => i >= 0);
interface Hop { pts: P[]; len: number[]; total: number }
interface Spot { x: number; y: number; z: number; k: number }
const spot = (): Spot => ({ x: 0, y: 0, z: 0, k: 1 });

class MapTheme implements ThemeInstance {
  private glc: HTMLCanvasElement; private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private scene: Scene; private song: Song | null = null; private first = 0; private hops = new Map<number, Hop>(); private notes = new Map<number, LineText>(); private way = { from: NaN, to: NaN, start: 0 }; private turns: number[] = [];
  private s = 44; private W = 800; private a = spot(); private b = spot();
  constructor(host: HTMLElement, private env: Env) { this.glc = makeCanvas(host); this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.scene = new Scene(this.glc, !env.preview); this.restyle(); }
  setSong(s: Song | null) { this.song = s; this.hops.clear(); this.notes.clear(); this.way = { from: NaN, to: NaN, start: 0 }; if (!s) return; this.turns = []; this.first = STARTS[Math.floor(rng('m' + s.title + s.artist)() * STARTS.length)]; }
  restyle() { const { env } = this, { w, h } = env; fitCanvas(this.cv, env); fitCanvas(this.glc, env); this.notes.clear(); this.s = Math.min(w * 0.048, h * 0.052) * env.scale * (env.preview ? 1.4 : 1); this.W = Math.min(w * 0.88, Math.max(w * 0.5, this.s * 17)); }

  // --- where the walker is ---------------------------------------------------------------------------------------
  /** Moment the walk reaches stop i. Past both ends of the song it simply keeps strolling. */
  private time(i: number) { const L = this.song!.lines, n = L.length; return i < 0 ? L[0].start + i * 9 : i < n ? L[i].start : L[n - 1].end + 3 + (i - n) * 8; }
  private at(t: number, guess: number) { let i = guess; while (this.time(i + 1) <= t) i++; while (this.time(i) > t) i--; return i; }
  private hop(i: number): Hop { let h = this.hops.get(i); if (h) return h; const a = (((this.first + i) % N) + N) % N, pts = city().path(a, (a + 1) % N), len = [0]; for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); h = { pts, len, total: len[len.length - 1] }; if (this.hops.size > 120) this.hops.clear(); this.hops.set(i, h); return h; }
  private along(h: Hop, d: number): P { let a = 0, b = h.len.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (h.len[m] <= d) a = m; else b = m; } const k = clamp((d - h.len[a]) / (h.len[b] - h.len[a] || 1)); return [lerp(h.pts[a][0], h.pts[b][0], k), lerp(h.pts[a][1], h.pts[b][1], k)]; }
  /** Camera bearing for hop i: swings part of the way toward where the walk is heading, gently enough for the time there is. */
  private turn(i: number): number { const T = this.turns; for (let k = T.length; k <= i + 2; k++) { const h = this.hop(k - 2), a = h.pts[0], b = h.pts[h.pts.length - 1], prev = T[k - 1] ?? 0, to = Math.atan2(b[0] - a[0], b[1] - a[1]), d = Math.atan2(Math.sin(to - prev), Math.cos(to - prev)), most = clamp((this.time(k - 1) - this.time(k - 2)) * 0.26, 0.12, 0.85); T.push(k ? prev + clamp(d * 0.6, -most, most) : to * 0.35); } return T[clamp(i + 2, 0, T.length - 1)]; }
  /** The callout sits to this side of its pin, leaving the way ahead free. */
  private side(i: number) { const h = this.hop(i), a = h.pts[0], p = this.along(h, h.total * 0.4), b = this.env.reduceMotion ? 0 : lerp(this.turn(i - 1), this.turn(i), 0.4); return (p[0] - a[0]) * Math.cos(b) - (p[1] - a[1]) * Math.sin(b) > 0 ? -1 : 1; }
  private pace(u: number) { return lerp(u, inOutCubic(u), 0.72); }
  private walker(t: number, g: number): P { const i = this.at(t, g), u = (t - this.time(i)) / (this.time(i + 1) - this.time(i)), h = this.hop(i); return this.along(h, h.total * this.pace(clamp(u))); }
  /** What the camera looks at: the pin while it is being read, then the walker on the way to the next. */
  private look(t: number, g: number, o: { x: number; y: number; b: number; d: number }) {
    const i = this.at(t, g), t0 = this.time(i), dur = this.time(i + 1) - t0, u = clamp((t - t0) / dur), l = this.song!.lines[i], sung = l ? (l.end - t0) / dur : 0.2, a = clamp(sung * 0.2, 0.04, 0.16), w = smooth((u - a) / (1 - a)), h = this.hop(i), p = this.along(h, h.total * this.pace(u)), pin = h.pts[0];
    o.x += lerp(pin[0], p[0], w); o.y += lerp(pin[1], p[1], w); o.b += lerp(this.turn(i - 1), this.turn(i), smooth(u)); o.d += Math.min(5, h.total * 0.22) * Math.sin(Math.PI * u) ** 2 * clamp(dur / 2.5);
  }
  private view(t: number, g: number, now: number): View & { high: number } {
    const { env } = this, still = env.reduceMotion, o = { x: 0, y: 0, b: 0, d: 0 }, n = 9; for (let k = 0; k < n; k++) this.look(t + lerp(-0.5, 0.3, k / (n - 1)), g, o); o.x /= n; o.y /= n; o.b /= n; o.d /= n;
    // High above the city before the song, in long pauses and after the end; low over the streets while singing.
    const L = this.song!.lines, i = g, prev = L[Math.min(i, L.length - 1)], next = L[i + 1]?.start ?? Infinity, start = i < 0 ? 0 : prev.end + 2.4, room = next - (i < 0 ? 0 : prev.end), top = i < 0 ? 1 : room > 9 ? 0.55 : 0, end = i >= L.length - 1 ? 1 : top, high = Math.min(i < 0 ? 1 : inOutCubic((t - start) / 3.2), 1 - inOutCubic((t - next + 2.6) / 2.5)) * end;
    const wide = env.w / env.h, base = (wide > 1 ? 11.5 : 18) * (env.preview ? 0.92 : 1), q = high, dist = Math.exp(lerp(Math.log(base + (still ? 0 : o.d)), Math.log(wide > 1 ? 112 : 170), q)), drift = still ? 0 : Math.sin(now * 0.11) * 0.05 + q * Math.sin(now * 0.05) * 0.12;
    return { x: lerp(o.x, HOME[0], q ** 1.4), y: lerp(o.y, HOME[1], q ** 1.4), dist, bearing: lerp((still ? 0 : o.b) + drift, (still ? 0 : Math.round(o.b / 6.28318) * 6.28318) + drift * 0.8, q), elev: lerp(still ? 1 : 0.8, 1.02, q), near: dist * lerp(0.42, 0.42, q), far: dist * lerp(1.36, 0.86, q), detail: 1 - smooth((dist - 26) / 22), high: q };
  }
  /** Route strip from a few stops back to the next one. */
  private lay(i: number) {
    const from = Math.max(-1, i - 34); if (this.way.from === from && this.way.to === i) return; const pts: P[] = []; let start = 0, L = 0; for (let k = from; k <= i; k++) { const h = this.hop(k); if (k === i) start = L; L += h.total; for (let j = pts.length ? 1 : 0; j < h.pts.length; j++) { const p = h.pts[j], q = pts[pts.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.004) pts.push(p); } }
    const n = pts.length, o = new Float32Array(n * 12); let d = 0; for (let k = 0; k < n; k++) { const p = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)]; if (k) d += Math.hypot(p[0] - a[0], p[1] - a[1]); let ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1]; const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1; ux /= lu; uy /= lu; vx /= lv; vy /= lv; if (!k) { ux = vx; uy = vy; } if (k === n - 1) { vx = ux; vy = uy; } let mx = -(uy + vy), my = ux + vx; const m = Math.hypot(mx, my); if (m < 0.2) { mx = -uy; my = ux; } else { const s = 1 / Math.max(0.55, m / 2) / m; mx *= s; my *= s; } o.set([p[0], p[1], mx, my, 1, d, p[0], p[1], -mx, -my, -1, d], k * 12); }
    // Distances in the strip skip tiny steps, so measure the start of the current hop on the strip itself.
    const s0 = this.hop(i).pts[0]; let best = 1e9, at = start; for (let k = 0; k < n; k++) { const e = Math.hypot(o[k * 12] - s0[0], o[k * 12 + 1] - s0[1]) + Math.abs(o[k * 12 + 5] - start) * 0.2; if (e < best) { best = e; at = o[k * 12 + 5]; } } this.scene.route(o); this.way = { from, to: i, start: at };
  }

  // --- drawing ----------------------------------------------------------------------------------------------------
  private note(i: number) { let n = this.notes.get(i); if (!n) { if (this.notes.size > 16) this.notes.clear(); this.notes.set(i, (n = new LineText(this.env, this.song!.lines[i], this.s, this.W - this.s * 1.5, { weight: 620, pitch: 1.24 }))); } return n; }
  private tag(c: Ctx, text: string, x: number, y: number, size: number, col: string, a: number, wide = 0.08) { if (a < 0.02) return; const e = this.env; c.globalAlpha = a; c.letterSpacing = `${(size * wide).toFixed(2)}px`; c.font = `600 ${size.toFixed(2)}px ${e.font.family}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(3,7,10,.75)'; c.lineWidth = size * 0.28; c.strokeText(text, x, y); c.fillStyle = col; c.fillText(text, x, y); c.letterSpacing = '0px'; c.globalAlpha = 1; }
  private balloon(c: Ctx, x: number, y: number, r: number, a: number, live: number) {
    if (a <= 0.01 || r < 0.5) return; c.save(); c.globalAlpha = a; c.translate(x, y); const g = c.createLinearGradient(0, -r * 2.5, 0, 0); g.addColorStop(0, live ? '#ffd98c' : '#b8935a'); g.addColorStop(1, live ? '#ff9d4d' : '#7d5c36'); c.fillStyle = g; c.beginPath(); const q = Math.PI * 0.78; c.arc(0, -r * 1.55, r, q, Math.PI * 3 - q); c.quadraticCurveTo(r * 0.3, -r * 0.62, 0, 0); c.quadraticCurveTo(-r * 0.3, -r * 0.62, Math.cos(q) * r, -r * 1.55 + Math.sin(q) * r); c.fill(); c.fillStyle = live ? '#2a1a0a' : '#1a1410'; c.beginPath(); c.arc(0, -r * 1.55, r * 0.4, 0, 7); c.fill(); c.restore();
  }
  frame(f: Frame) {
    const { c, env, s, song, scene } = this, { w, h } = env, { t } = f, dpr = env.dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); const still = env.reduceMotion;
    if (!song || !song.lines.length) { const d = still ? 0 : f.now; scene.camera({ x: HOME[0], y: HOME[1], dist: w > h ? 112 : 170, bearing: Math.sin(d * 0.04) * 0.16, elev: 1.02, near: 47, far: 96, detail: 0 }, w, h, 0); scene.draw({ walk: HOME, glow: 0, head: 0, route: 0, pulse: 0, floor: 1, t: d }); this.labels(c, 1, null, s); return; }
    const L = song.lines, i = this.at(t, Math.max(-1, f.cur.line)), hop = this.hop(i), u = clamp((t - this.time(i)) / (this.time(i + 1) - this.time(i))), go = hop.total * this.pace(u), me = this.along(hop, go); this.lay(i); if (L[i + 1] && L[i + 1].start - t < 1) { this.note(i + 1); this.hop(i + 1); }
    const v = this.view(t, i, f.now), pulse = still ? 0.4 : f.beat.pulse; scene.camera(v, w, h, lerp(-0.34, -0.06, v.high)); scene.draw({ walk: me, glow: (1 + 0.35 * pulse) * (1 - v.high), head: this.way.start + go, route: 1, pulse, floor: lerp(0.3, 0.85, v.high), t: f.now });

    // Callout geometry first, so labels can make room for it.
    const card = this.callout(i, t); this.labels(c, v.high, card, s); const A = this.a, zoom = lerp(1, 0.6, v.high);
    // Pins of the last few lines, with the names of the places.
    for (let k = Math.max(0, i - (v.high > 0.3 ? 30 : 6), i - 34); k <= Math.min(i, L.length - 1); k++) { const p = this.hop(k).pts[0], near = clamp(1 - (Math.hypot(p[0] - v.x, p[1] - v.y) - v.near) / (v.far - v.near)); scene.project(p[0], p[1], 0, A); if (A.z < 1 || A.x < -60 || A.x > w + 60 || A.y < -20 || A.y > h + 80) continue;
      if (k === i) { const e = t - L[k].start + ENTER, drop = still ? 1 : spring(e, 260, 18), g = still ? 0 : prog(e, 0.13, 0.85); if (g > 0 && g < 1) { c.strokeStyle = `rgba(255,214,140,${0.8 * (1 - g) ** 1.4})`; c.lineWidth = Math.max(1, s * 0.05 * (1 - g * 0.6)); c.beginPath(); c.ellipse(A.x, A.y, s * 2.1 * outCubic(g) * zoom, s * 2.1 * outCubic(g) * Math.sin(v.elev) * zoom, 0, 0, 7); c.stroke(); } c.fillStyle = `rgba(0,0,0,${0.4 * clamp(e / 0.2)})`; c.beginPath(); c.ellipse(A.x, A.y, s * 0.2 * zoom, s * 0.1 * zoom, 0, 0, 7); c.fill(); this.balloon(c, A.x, A.y - (1 - Math.min(1, drop)) * s * 5, s * 0.44 * zoom * (0.7 + 0.3 * drop), clamp(e / 0.1), 1); if (card && card.fold < 1) { const top = card.y + card.h, bx = clamp(A.x, card.x + s * 0.9, card.x + card.w - s * 0.9), by = A.y - s * 1.12; if (by > top + 2) { c.globalAlpha = 0.5 * card.k * (1 - card.fold); c.strokeStyle = GOLD; c.lineWidth = Math.max(1, s * 0.04); c.beginPath(); c.moveTo(bx, top); c.lineTo(lerp(bx, A.x, 1), by); c.stroke(); c.globalAlpha = 1; } } }
      else { const old = i - k, fd = near * (v.high > 0.3 ? 0.9 : clamp(1.15 - old * 0.16)) * (1 - 0.0 * u); this.balloon(c, A.x, A.y, s * lerp(0.27, 0.2, v.high), fd, 0); if (A.x > s * 2 && A.x < w - s * 2 && !(card && A.y - s > card.y && A.y - s < card.y + card.h + s && A.x > card.x - s * 2 && A.x < card.x + card.w + s * 2) && v.high < 0.4) this.tag(c, STOPS[(((this.first + k) % N) + N) % N].name, A.x, A.y + s * 0.34, Math.max(9, s * 0.27), SAND, fd * 0.72 * (1 - v.high * 2.5), 0.01); }
    }
    // The walker.
    scene.project(me[0], me[1], 0.03, A); if (A.z > 0.5) { const ahead = this.along(hop, Math.min(hop.total, go + 0.3)), B = this.b; scene.project(ahead[0], ahead[1], 0.03, B); const r = s * 0.27 * lerp(1, 0.72, v.high), sq = Math.sin(v.elev), hx = B.x - A.x, hy = B.y - A.y, ang = Math.atan2(hy, hx), show = clamp((Math.hypot(ahead[0] - me[0], ahead[1] - me[1])) / 0.1);
      const gl = c.createRadialGradient(A.x, A.y, 0, A.x, A.y, r * 4.4); gl.addColorStop(0, `rgba(255,206,130,${0.42 + 0.3 * pulse})`); gl.addColorStop(1, 'rgba(255,170,90,0)'); c.fillStyle = gl; c.beginPath(); c.arc(A.x, A.y, r * 4.4, 0, 7); c.fill();
      if (!still) for (let k = 0; k < 2; k++) { const p = (f.now * 0.55 + k * 0.5) % 1; c.strokeStyle = `rgba(255,226,170,${0.42 * (1 - p) ** 1.6})`; c.lineWidth = Math.max(0.8, r * 0.12); c.beginPath(); c.ellipse(A.x, A.y, r * (1.2 + 3 * p), r * (1.2 + 3 * p) * sq, 0, 0, 7); c.stroke(); }
      if (show > 0.05) { c.save(); c.globalAlpha = show; c.translate(A.x, A.y); c.rotate(ang); c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(r * 1.72, 0); c.lineTo(r * 0.94, -r * 0.55); c.lineTo(r * 0.94, r * 0.55); c.closePath(); c.fill(); c.restore(); }
      c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(A.x, A.y + r * 0.16, r * 1.08, 0, 7); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(A.x, A.y, r, 0, 7); c.fill(); c.fillStyle = '#ff8f3f'; c.beginPath(); c.arc(A.x, A.y, r * (0.62 + 0.08 * pulse), 0, 7); c.fill(); }
    if (card) this.paint(c, card, i, t);
  }
  /** Box of the open callout. It leans toward its pin but never leaves the screen, so the line stays readable while the camera moves on. */
  private callout(i: number, t: number) {
    const L = this.song!.lines, l: Line | undefined = L[i]; if (!l) return null; const { env, s } = this, { w, h } = env, n = this.note(i), e = t - l.start + ENTER - 0.07, next = L[i + 1]?.start ?? Infinity, shut = Math.min(next - 0.2, l.end + 1.9), fold = smooth((t - shut) / (next - shut < 0.4 ? 0.2 : 0.34)); if (e <= 0 || fold >= 1) return null;
    const p = this.hop(i).pts[0], A = this.a; this.scene.project(p[0], p[1], 0, A); if (A.z < 0.6) { A.x = w / 2; A.y = h * 0.67; } const live = n.widthAt(t), name = STOPS[(((this.first + i) % N) + N) % N].name, pw = s * 0.52 * name.length * 0.56 + s * 0.9, W = Math.min(w * 0.94, Math.max(live, pw) + s * 1.5), H = n.h + s * 2.02, m = Math.max(w * 0.03, s * 0.5), side = this.side(i), px = lerp(w / 2, A.x, 0.88) + side * (W / 2 - s * 1.15), py = lerp(h * 0.67, A.y, 0.9) - s * 1.62;
    const x = clamp(px - W / 2, m, Math.max(m, w - m - W)), y = clamp(py - H, Math.min(h * 0.06, s), Math.max(s * 0.4, h * 0.94 - H)); return { x, y, w: W, h: H, ax: A.x, ay: A.y, k: env.reduceMotion ? smooth(e / 0.25) : spring(e, 340, 24), e, fold, note: n, name, live };
  }
  private paint(c: Ctx, k: NonNullable<ReturnType<MapTheme['callout']>>, i: number, t: number) {
    const { env, s } = this, still = env.reduceMotion, r = s * 0.72, rtl = this.song!.lines[i].rtl, z = still ? 1 : lerp(0.45, 1, k.k) * lerp(1, 0.5, k.fold), ox = clamp(k.ax - k.x, r, k.w - r), oy = k.h; c.save(); c.globalAlpha = clamp(k.e / 0.09) * (1 - k.fold); c.translate(k.x + ox, k.y + oy); c.scale(z, z); if (!still) c.rotate((1 - k.k) * (i % 2 ? 0.07 : -0.07)); c.translate(-ox, -oy);
    const px = still || env.preview ? 0 : s * 0.13 * (1 - prog(k.e, 0.01, 0.14)) * env.dpr; const g = c.createLinearGradient(0, 0, 0, k.h); g.addColorStop(0, 'rgba(20,34,41,.93)'); g.addColorStop(1, 'rgba(9,17,22,.95)');
    if (!still) { const q = prog(k.e, 0.02, 0.5); if (q > 0 && q < 1) { const d = s * 0.7 * outCubic(q); rr(c, -d, -d, k.w + 2 * d, k.h + 2 * d, r + d); c.strokeStyle = `rgba(255,214,140,${0.55 * (1 - q) ** 1.5})`; c.lineWidth = Math.max(0.8, s * 0.045); c.stroke(); } }
    if (px > 0.5) c.filter = `blur(${(Math.ceil(px * 2) / 2).toFixed(1)}px)`; rr(c, 0, 0, k.w, k.h, r); c.fillStyle = g; c.fill(); c.filter = 'none'; const lw = Math.max(1, s * 0.028), b = c.createLinearGradient(0, 0, k.w * 0.3, k.h); b.addColorStop(0, 'rgba(170,225,230,.42)'); b.addColorStop(0.5, 'rgba(170,225,230,.1)'); b.addColorStop(1, 'rgba(255,196,107,.34)'); rr(c, lw / 2, lw / 2, k.w - lw, k.h - lw, r - lw / 2); c.strokeStyle = b; c.lineWidth = lw; c.stroke();
    k.note.draw(c, s * 0.75, s * 0.42, k.w - s * 1.5, t, '#ffffff'); const y = k.h - s * 0.74, a = still ? 1 : smooth((k.e - 0.12) / 0.22), ga = c.globalAlpha; c.globalAlpha = ga * a; const ix = rtl ? k.w - s * 0.75 - s * 0.2 : s * 0.95; this.balloon(c, ix, y + s * 0.27, s * 0.2, ga * a, 1); c.globalAlpha = ga * a; label(c, env, k.name, rtl ? ix - s * 0.42 : ix + s * 0.42 + (still ? 0 : (1 - a) * s * 0.3), y, s * 0.5, 560, SAND, rtl ? 'right' : 'left', k.w - s * 1.9); c.restore();
  }
  /** Small neighbourhood names, quiet and never under the callout. */
  private labels(c: Ctx, high: number, card: { x: number; y: number; w: number; h: number } | null, s: number) {
    const { env, scene } = this, { w, h } = env, A = this.a, v = scene.seen; if (env.preview) return; const z = Math.max(9, s * 0.25), taken: number[] = [];
    const put = (list: typeof AREAS, col: string, a: number, it: boolean) => { for (const l of list) { scene.project(l.at[0], l.at[1], 0, A); if (A.z < 1 || A.x < 0 || A.x > w || A.y < h * 0.02 || A.y > h) continue; const near = clamp(1 - (Math.hypot(l.at[0] - v.x, l.at[1] - v.y) - v.near) / (v.far - v.near)); let k = a * near; const hw = l.name.length * z * 0.42; if (card && A.x + hw > card.x && A.x - hw < card.x + card.w && A.y > card.y - z && A.y < card.y + card.h + s * 0.9) k = 0; for (let q = 0; q < taken.length; q += 3) if (Math.abs(taken[q] - A.x) < taken[q + 2] + hw + z && Math.abs(taken[q + 1] - A.y) < z * 1.7) k = 0; if (k < 0.03) continue; taken.push(A.x, A.y, hw); this.tag(c, it ? l.name : l.name.toUpperCase(), A.x, A.y, it ? z * 1.12 : z, col, k, it ? 0.04 : 0.14); } };
    put(SEAS, '#5fb0bb', 0.6 * lerp(0.8, 1, high), true); put(AREAS, '#a9bfc6', lerp(0.5, 0.62, high), false);
  }
  destroy() { this.scene.destroy(); this.glc.remove(); this.cv.remove(); this.hops.clear(); this.notes.clear(); }
}
export default { create: (h, e) => new MapTheme(h, e) } satisfies ThemeModule;
