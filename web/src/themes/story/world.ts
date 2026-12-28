/** The place a song happens in: one of eighteen kinds of world, built from the song's own number so no two are alike. */
import type { Env, Frame, Song } from '../../core/types';
import { clamp, lerp, noise, rng, smooth } from '../../core/anim';
import { fromHsl, rgb, toHsl } from '../../core/color';
import type { Act, Reading, Section, World as Kind } from '../../core/meaning';
import { blend, mixc, push, type Palette, type Push, type RGBf } from './actor';
import type { Composer, Scene } from './compose';
import type { BitPass, ObjPass, Rig, View } from './gl';
import { Tile } from './type';

const PI = Math.PI, sin = Math.sin, cos = Math.cos, exp = Math.exp;
interface Air { a: RGBf; b: RGBf; /** camera: sway, roll, handheld shiver, answer to the beat, slow push during a line */ cam: [number, number, number, number, number] }
/** The light that belongs to each world before the cover's colours are mixed in, and how the camera breathes there. */
const AIR: Record<Kind, Air> = {
  night: { a: [0.62, 0.72, 1], b: [0.16, 0.22, 0.6], cam: [1, 0.4, 0, 0.3, 0.6] }, rain: { a: [0.5, 0.68, 0.95], b: [0.95, 0.55, 0.3], cam: [0.7, 0.2, 0, 0.2, 0.5] }, sea: { a: [0.5, 0.82, 0.95], b: [0.06, 0.26, 0.5], cam: [1.2, 1.5, 0, 0.2, 0.3] }, fire: { a: [1, 0.5, 0.16], b: [0.7, 0.1, 0.04], cam: [0.8, 0.4, 0.25, 0.7, 0.9] }, garden: { a: [1, 0.72, 0.78], b: [0.4, 0.7, 0.36], cam: [1.1, 0.6, 0, 0.2, 0.4] }, road: { a: [1, 0.78, 0.5], b: [0.24, 0.3, 0.72], cam: [0.6, 0.5, 0.2, 0.3, 1.2] },
  city: { a: [1, 0.78, 0.46], b: [0.36, 0.34, 0.9], cam: [0.9, 0.2, 0, 0.6, 0.6] }, winter: { a: [0.76, 0.9, 1], b: [0.24, 0.4, 0.7], cam: [0.9, 0.3, 0, 0.1, 0.4] }, sunlit: { a: [1, 0.84, 0.5], b: [1, 0.5, 0.26], cam: [1, 0.4, 0, 0.3, 0.5] }, storm: { a: [0.62, 0.66, 1], b: [0.22, 0.24, 0.5], cam: [1.2, 0.8, 0.5, 0.6, 0.8] }, space: { a: [0.68, 0.62, 1], b: [0.16, 0.4, 0.86], cam: [0.7, 2.2, 0, 0.2, 1.3] }, club: { a: [1, 0.24, 0.72], b: [0.2, 0.5, 1], cam: [0.7, 0.5, 0.15, 1.6, 0.7] },
  gold: { a: [1, 0.76, 0.34], b: [0.7, 0.36, 0.1], cam: [0.9, 0.3, 0, 0.5, 0.7] }, heart: { a: [1, 0.36, 0.46], b: [0.6, 0.1, 0.34], cam: [0.8, 0.3, 0, 0.6, 0.5] }, dream: { a: [0.76, 0.62, 1], b: [0.36, 0.72, 0.92], cam: [1.6, 1.4, 0, 0.1, 0.3] }, battle: { a: [1, 0.42, 0.18], b: [0.5, 0.42, 0.4], cam: [0.6, 0.5, 1, 1.1, 1.0] }, temple: { a: [1, 0.68, 0.28], b: [0.8, 0.26, 0.1], cam: [0.5, 0.1, 0, 0.1, 0.8] }, void: { a: [0.82, 0.86, 0.94], b: [0.3, 0.34, 0.44], cam: [0.4, 0.1, 0, 0.2, 0.9] },
};
/** Recurring images of a song leave a trace in its air, whatever its world. */
const TRACE: Partial<Record<Act, Kind>> = { rain: 'rain', cry: 'rain', star: 'night', moon: 'night', snow: 'winter', cold: 'winter', flower: 'garden', tree: 'garden', butterfly: 'garden', fire: 'fire', burn: 'fire', gold: 'gold', money: 'gold', dream: 'dream', love: 'heart', kiss: 'heart', storm: 'storm', war: 'battle', gun: 'battle' };
const vivid = (c: string): RGBf => { const [h, s, l] = toHsl(rgb(c)), v = fromHsl([h, Math.min(0.95, s * 1.15), clamp(l, 0.52, 0.68)]); return [v[0] / 255, v[1] / 255, v[2] / 255]; };

/** A world's light, turned some way toward the cover's hue. Mixing the two directly would only make grey. */
const leanTo = (own: RGBf, key: RGBf, q: number, more: number): RGBf => { const a = toHsl([own[0] * 255, own[1] * 255, own[2] * 255]), b = toHsl([key[0] * 255, key[1] * 255, key[2] * 255]), d = ((b[0] - a[0] + 540) % 360) - 180, c = fromHsl([a[0] + more + clamp(d, -70, 70) * q * Math.min(1, b[1] * 1.6), a[1] * lerp(1, Math.min(1.1, 0.35 + b[1]), q), a[2]]); return [c[0] / 255, c[1] / 255, c[2] / 255]; };

export class World {
  readonly kind: Kind; light: RGBf = [1, 1, 1]; deep: RGBf = [0.3, 0.3, 0.4]; private A: RGBf = [1, 1, 1]; private B: RGBf = [1, 1, 1]; private W: RGBf = [1, 1, 1];
  /** Twelve dice thrown once for the song. */
  private d: number[]; private seed: number; private side: 1 | -1; private trace: Kind[] = []; private H = 900; private Wd = 1480; private rig!: Rig; private T = 0; private e = 1; private beat = 0; private up = 0; private dens = 1; private hair = 1; private X = 0; private Y = 0; private bridge = 0;
  constructor(private env: Env, private song: Song, private r: Reading, force?: string) {
    this.kind = (force as Kind) in AIR ? (force as Kind) : r.world; this.seed = r.seed % 9973; const k = rng(r.seed ^ 0x2f6b); this.d = Array.from({ length: 14 }, () => k()); this.side = this.d[0] < 0.5 ? -1 : 1;
    for (const m of r.motifs.slice(0, 4)) { const w = TRACE[m]; if (w && w !== this.kind && !this.trace.includes(w) && this.trace.length < 2) this.trace.push(w); } if (force) this.trace = [];
  }
  tint(p: Palette) {
    const C = this.env.colors, a = AIR[this.kind], q = 0.3 + this.d[1] * 0.26, k1 = vivid(C.accent), k2 = vivid(this.d[2] < 0.5 ? C.rimB : C.rimA); this.A = leanTo(a.a, k1, q, (this.d[12] - 0.5) * 36); this.B = leanTo(a.b, k2, q + 0.12, (this.d[13] - 0.5) * 84); this.W = blend([1, 1, 1], this.A, 0.22);
    const m = Math.max(...this.A); this.light = [this.A[0] / m, this.A[1] / m, this.A[2] / m]; this.deep = this.B; p.deep = this.B;
  }
  /** What hangs in this sky for a word to call on. */
  get orb(): '' | 'moon' | 'sun' { return this.kind === 'night' || (this.kind === 'dream' && this.d[5] < 0.5) ? 'moon' : this.kind === 'sea' ? (this.sunny ? 'sun' : 'moon') : ''; }
  private get sunny() { return this.r.valence > 0.15 || this.d[8] > 0.82; }
  private P: Push = push();
  /** Moon (2) or sun (3) of radius R, drifting over to a word that names it. */
  private lamp(mode: 2 | 3, x: number, y: number, R: number, share: number, z: number): ObjPass { R *= Math.min(1, this.asp * 1.6); const { P, H } = this, q = smooth(P.orb), k = 1 - z * H / this.dist, o = this.obj(mode, x, y, R / share, R / share, z); if (q > 0) { o.x = lerp(o.x, P.ox * k, q); o.y = lerp(o.y, P.oy * k, q); const w = lerp(o.w, (P.oR / share) * k, q); o.box(w); } return o; }
  /* ---- small helpers in units of screen height from the middle, y down ---- */
  private glow(i: 0 | 1 | 2, x: number, y: number, r: number, squash: number, c: RGBf, a: number) { const s = this.rig.skyU, o = i * 8; s[o] = x + this.X * 0.35; s[o + 1] = y + this.Y * 0.35; s[o + 2] = r; s[o + 3] = squash; s[o + 4] = c[0]; s[o + 5] = c[1]; s[o + 6] = c[2]; s[o + 7] = a * this.e; }
  private horizon(y: number, upr: number, dn: number, c: RGBf, a: number, round = 0.4) { const s = this.rig.skyU; s[24] = y + this.Y * 0.3; s[25] = upr; s[26] = dn; s[27] = round; s[28] = c[0]; s[29] = c[1]; s[30] = c[2]; s[31] = a * this.e; }
  private mist(scale: number, speed: number, stretch: number, y: number, tall: number, over: number, a: RGBf, b: RGBf, k: number) { const s = this.rig.skyU, q = k * this.e; s[32] = scale; s[33] = speed; s[34] = stretch; s[35] = tall; s[36] = a[0] * q; s[37] = a[1] * q; s[38] = a[2] * q; s[39] = over; s[40] = b[0] * q; s[41] = b[1] * q; s[42] = b[2] * q; s[43] = y + this.Y * 0.3; }
  private rays(x: number, y: number, ang: number, spread: number, n: number, speed: number, fall: number, c: RGBf, a: number) { const s = this.rig.skyU; s[44] = x; s[45] = y; s[46] = ang; s[47] = spread; s[48] = n; s[49] = speed; s[50] = fall; s[51] = 0; s[52] = c[0]; s[53] = c[1]; s[54] = c[2]; s[55] = a * this.e; }
  /** Particles; `z` in screen heights, negative = far away, sizes and places already allow for it. */
  private bits(n: number, x: number, y: number, hw: number, hh: number, z = -0.6, hz = 0, layer: 1 | 3 = 1): BitPass { const b = this.rig.bits.next(), H = this.H, k = 1 - z * H / this.dist; b.layer = layer; b.n = n * this.dens; b.box((x + this.X * 0.4) * H * k, (y + this.Y * 0.4) * H * k, hw * H * k, hh * H * k, z * H, hz * H); return b; }
  private dist = 1600;
  private obj(mode: number, x: number, y: number, w: number, h: number, z = -1, layer: 0 | 1 = 1): ObjPass { const o = this.rig.objs.next(), H = this.H, k = 1 - z * H / this.dist; o.mode = mode; o.layer = layer; o.x = (x + this.X * 0.5) * H * k; o.y = (y + this.Y * 0.5) * H * k; o.z = z * H; o.box(w * H * k, h * H * k); o.t = this.T; o.seed = this.d[3]; return o; }
  private get asp() { return this.Wd / this.H / 2; }

  /** Section colour and level at song time t: verse calm, chorus wide open, bridge turned inside out. */
  private mood(t: number, comp: Composer) {
    const lvl = (s: Section | null) => (!s ? 0.72 : s.kind === 'chorus' ? 1.12 + Math.min(3, s.nth) * 0.13 : s.kind === 'bridge' ? 0.62 : s.kind === 'verse' ? 0.72 + 0.12 * (s.energy - 0.5) : 0.66), up = (s: Section | null) => (s?.kind === 'chorus' ? 1 + Math.min(3, s.nth) * 0.25 : 0), br = (s: Section | null) => (s?.kind === 'bridge' ? 1 : 0);
    let cur: Section | null = null, prev: Section | null = null; for (const s of this.r.sections) if (s.start - 0.35 <= t) { prev = cur; cur = s; } const p = cur ? smooth((t - cur.start + 0.35) / 1.3) : 1; void comp;
    this.e = lerp(lvl(prev), lvl(cur), p); this.up = lerp(up(prev), up(cur), p); this.bridge = lerp(br(prev), br(cur), p);
  }
  frame(rig: Rig, f: Frame, p: Push, comp: Composer, s: Scene | null, v: View, U: number) {
    const { env, d, seed } = this, still = env.reduceMotion, n = f.now, t = f.t; this.rig = rig; this.P = p; this.H = env.h; this.Wd = env.w; this.hair = Math.max(0.8, U / 1300); v.d = this.dist = U * 1.1; this.dens = (env.preview ? 0.4 : 1) * (still ? 0.5 : 1); this.beat = still ? 0 : f.beat.pulse; this.T = (still ? 20 : n + seed * 0.37) - p.held; this.mood(t, comp);
    // Each line looks at a slightly different part of the world; the chorus always comes back to the same spot.
    const li = f.cur.line, at = (i: number): [number, number] => { if (i < 0) return [0, 0]; const c = comp.section(i)?.kind === 'chorus', k = c ? (i - comp.section(i)!.from) * 7.7 + 3 : i * 3.1 + seed; return [sin(k * 1.7) * 0.11, sin(k * 2.9 + 1) * 0.045 - (c ? 0.03 : 0)]; };
    const nx = this.song.lines[li + 1], lv = li >= 0 ? comp.leaveAt(li)[0] : -9, turn = (i: number) => { const a = at(i - 1), b = at(i), q = smooth((t - (i > 0 ? comp.leaveAt(i - 1)[0] : -1) + 0.1) / 1.15); return [lerp(a[0], b[0], q), lerp(a[1], b[1], q)]; }; const moving = nx && t > lv - 0.1 && nx.start - lv < 2.4 ? turn(li + 1) : turn(Math.max(0, li)); this.X = still ? 0 : moving[0]; this.Y = still ? 0 : moving[1];
    // Between lines the world comes forward a little.
    const until = nx ? nx.start - t : 9, quiet = li < 0 ? smooth(until / 0.9) : (nx ? smooth((nx.start - lv - 1.6) / 1) * smooth((until - 0.1) / 0.8) : 1) * smooth((t - lv) / 1.1), end = !nx && li >= 0 ? 1 - 0.55 * smooth((t - lv - 2) / 5) : 1;
    const gain = (1 - 0.94 * p.dim) * end * (1 + 0.32 * quiet); this.e *= gain * (0.94 + 0.06 * this.beat);
    if (this.bridge > 0.01) { const a = this.A, b = this.B, k = this.bridge; this.SA = mixc(a, b, k * 0.8); this.SB = mixc(b, a, k * 0.8); } else { this.SA = this.A; this.SB = this.B; }
    rig.skyU.fill(0); rig.skyOn = true; rig.skySeed = d[4] * 7; rig.skyT = this.T; rig.grey = p.grey; this[this.kind](); for (const w of this.trace) this.wisp(w);
    // Light thrown by whatever is being acted out.
    const fl = p.fr + p.fg + p.fb; if (fl > 0.02) { const o = rig.objs.next(), g = 1 / Math.max(1, Math.max(p.fr, p.fg, p.fb) / 1.6); o.layer = 0; o.x = p.fx; o.y = p.fy; o.z = -this.H * 0.2; o.box(this.H * 1.35, this.H * 0.95).ink([p.fr * g, p.fg * g, p.fb * g], 0.24); }
    if (f.pointer.power > 0.01) { const o = rig.objs.next(); o.layer = 0; o.x = f.pointer.x - env.w / 2; o.y = f.pointer.y - env.h / 2; o.box(this.H * 0.42).ink(this.light, 0.32 * f.pointer.power); }
    // Camera: breathing, the push during a line, and everything the words ask for.
    const c = AIR[this.kind].cam, m = still ? 0 : 1, sh = p.shake * m, hh = c[2] * U * 0.0016 * m, px = f.pointer.power * m, ptx = (f.pointer.x / env.w - 0.5) * px, pty = (f.pointer.y / env.h - 0.5) * px, la = s ? clamp((t - s.start) / Math.max(0.8, s.leave - s.start), 0, 1.2) : 0, T = this.T;
    v.x = m * (-p.x + noise(T * 0.11, 1) * U * 0.007 * c[0] + noise(t * 31, 3.5) * sh + noise(T * 1.9, 13) * hh); v.y = m * (p.y + noise(T * 0.13, 5) * U * 0.005 * c[0] + noise(t * 33, 7.5) * sh + noise(T * 2.1, 17) * hh);
    v.z = m * (p.z + U * (0.02 * c[4] * (la - 0.5) + 0.0042 * c[3] * this.beat * (0.6 + this.up) - 0.012 * this.up)); v.rx = m * (p.rx + noise(T * 0.09, 9) * 0.018 * c[0] + pty * 0.16); v.ry = m * (p.ry + noise(T * 0.08, 12) * 0.026 * c[0] - ptx * 0.22); v.rz = m * (p.rz + noise(T * 0.07, 21) * 0.008 * c[1] + noise(t * 27, 1.5) * sh * 0.0004 + this.bridge * 0.02 * this.side);
  }
  private SA: RGBf = [1, 1, 1]; private SB: RGBf = [1, 1, 1];

  /* ---- shared pieces ---- */
  private stars(n: number, y0: number, y1: number, a = 1) { const e = this.e * a, hy = (y1 - y0) / 2, r = this.hair; this.bits(n, 0, (y0 + y1) / 2, this.asp * 1.08, hy, -1.4).fixed(this.T, 0.11).size(0.9 * r, 2.4 * r).ink(this.W, 0.85 * e, this.W, 0.6).look(Tile.Dot, 0, 0, this.seed); this.bits(n * 0.09, 0, (y0 + y1) / 2, this.asp * 1.05, hy, -1.2).fixed(this.T, 0.07).size(3.5 * r, 9 * r).ink(this.W, 0.9 * e, this.W, 0.75).look(Tile.Glint, 0, 0, this.seed + 7); }
  private streaks(n: number, slant: number, speed: number, a: number, z = -0.5) { const H = this.H, an = PI / 2 - slant; this.bits(n, slant * 0.5, -0.62, this.asp * 1.25, 0.08, z).flow(this.T, 1.5 / speed, 1.75 / speed).go(H * speed * (1 - z * 0.6), 0.2, an, 0.03).turn(0, 0, 0.016).size(0.9 * this.hair, 1.8 * this.hair).ink(mixc(this.SA, this.W, 0.4), a * this.e).look(Tile.Streak, 0.04, 0.05, this.seed); }
  private motes(n: number, c: RGBf, a: number, r0: number, r1: number, tile = Tile.Soft, rise = -0.02, z = -0.3, life = 9) { const H = this.H; this.bits(n, 0, 0, this.asp * 1.15, 0.58, z, 0.3).flow(this.T, life * 0.6, life).go(H * Math.abs(rise), 0.7, rise < 0 ? -PI / 2 : PI / 2, 1.4).wander(H * 0.035, 0.7).size(r0 * 1.3 * this.hair, r1 * 1.4 * this.hair).ink(c, a * this.e, c, 0.25).look(tile, 0.3, 0.4, this.seed + 3); }
  private discs(n: number, c: RGBf, c2: RGBf, a: number, r: number, y = 0, hy = 0.5, life = 12) { const H = this.H; this.bits(n, 0, y, this.asp * 1.15, hy, -0.9).flow(this.T, life * 0.7, life).go(H * 0.012, 0.6, -PI / 2, 3).wander(H * 0.02, 0.4).size(H * r * 0.35, H * r).ink(c, a * 1.35 * this.e, c2).look(Tile.Bokeh, 0.35, 0.45, this.seed + 5); }
  private ridge(y: number, h: number, c: RGBf, a: number, k: number, rough = 1, mist = 0.5) { this.obj(15, 0, y, this.asp * 1.35, h, -1.1 + k * 0.3).ink(c, a * this.e).set(this.d[5] * 4 + k * 1.7, rough, mist); }
  private trees(y: number, h: number, c: RGBf, a: number, k: number) { const o = this.obj(15, 0, y, this.asp * 1.35, h, -1.1 + k * 0.3).ink(c, a * this.e); o.set(this.d[5] * 4 + k * 1.7, 0.8, 0.8, 1); }
  /** A trace of another world: a few of its particles, low in the air. */
  private wisp(w: Kind) {
    const H = this.H, e = this.e; switch (w) {
      case 'rain': case 'storm': this.streaks(46, 0.05 * this.side, 1.9, 0.26, -0.8); break; case 'night': this.stars(40, -0.52, 0.1, 0.7); break; case 'winter': this.bits(40, 0, -0.6, this.asp * 1.2, 0.05, -0.6, 0.3).flow(this.T, 9, 15).go(H * 0.09, 0.4, PI / 2, 0.3).wander(H * 0.04, 0.9).size(1.4 * this.hair, 4 * this.hair).ink(this.W, 0.5 * e).look(Tile.Soft, 0.05, 0.1, 5); break;
      case 'garden': this.petals(14, 0.7); break; case 'fire': case 'battle': this.bits(34, 0, 0.56, this.asp, 0.04, -0.3, 0.3).flow(this.T, 3, 6).go(H * 0.14, 0.6, -PI / 2, 0.6).pull(0, -H * 0.03).wander(H * 0.02, 3).size(1.4 * this.hair, 3 * this.hair).ink([1, 0.62, 0.26], 0.8 * e, [1, 0.2, 0.05], 0.5).look(Tile.Ember, 0.1, 0.5, 6); break;
      case 'gold': this.motes(50, [1, 0.8, 0.42], 0.6, 1, 2.6, Tile.Soft, 0.03); break; case 'dream': case 'heart': this.discs(9, this.SA, this.W, 0.08, 0.05); break; default: break;
    }
  }
  private petals(n: number, a: number, tile = Tile.Petal, c: RGBf = this.SA) { const H = this.H, s = this.side, b = this.bits(n, -0.35 * s, -0.5, this.asp * 1.1, 0.16, -0.2, 0.45).flow(this.T, 9, 15).go(H * 0.075, 0.4, s > 0 ? 0.9 : PI - 0.9, 0.5).wander(H * 0.055, 0.85).turn(0.9, 1.4).size(H * 0.008, H * 0.024).ink(c, a * Math.min(1, this.e * 1.25), mixc(c, [1, 1, 1], 0.35)).look(tile, 0.08, 0.15, this.seed + 9); b.layer = 1; }

  /* ---- the worlds ---- */
  night() {
    const { d, side } = this, x = side * (0.28 + d[6] * 0.42) * this.asp / 0.8, y = -0.31 + d[7] * 0.13, R = 0.13 + d[8] * 0.1, up = this.up; this.stars(130 + 60 * up, -0.54, 0.34); this.glow(0, x, y, 0.62, 0.8, this.SA, 0.12); this.horizon(0.56, 0.24, 0.1, this.SB, 0.34, 0.25); this.mist(0.9 + d[9] * 0.5, 0.008, 2.6, y + 0.05, 0.3, 0.44, this.SB, this.SA, 0.16);
    this.lamp(2, x, y - 0.02 * up, R * (1 + 0.12 * up), 0.42, -2.2).ink(mixc(this.W, this.SA, 0.2), lerp(1.05, 0.5, this.P.orb) * Math.min(1, this.e)).ink2(this.SA).set(lerp(lerp(-0.85, 0.7, d[10]) * side, -0.62 * side, this.P.orb), -0.5 * side, 1.5, d[11] * 9).occ = 0.7; const g = Math.floor(d[5] * 5.99), far = mixc(this.SB, this.SA, 0.4), H = this.H; switch (g) {
      case 0: this.ridge(0.36, 0.17, far, 0.42, 0, 0.8); this.ridge(0.45, 0.13, this.SB, 0.6, 1, 1.2); break;
      case 1: { const hy = 0.28; this.obj(18, 0, hy + 0.17, this.asp * 1.35, 0.17, -0.4).ink(this.W, 1.2 * this.e).ink2(this.SB).set(1, 0.9 + 0.3 * up, (x + this.X * 0.5) * H * (1 + 0.4 * H / this.dist)); this.ridge(hy - 0.055, 0.06, far, 0.5, 0, 0.7); break; }
      case 2: this.trees(0.4, 0.12, far, 0.3, 0); this.trees(0.46, 0.13, this.SB, 0.55, 1); break;
      case 3: this.ridge(0.4, 0.13, far, 0.36, 0, 0.34, 0.8); this.ridge(0.47, 0.1, this.SB, 0.5, 1, 0.45, 0.8); this.bits(26, 0, 0.33, this.asp, 0.15, -0.3, 0.2).flow(this.T, 3, 6).go(H * 0.02, 0.5, 0, 6).wander(H * 0.035, 1.2).size(3 * this.hair, 6 * this.hair).ink([0.86, 1, 0.5], this.e, this.SA, 0.35).look(Tile.Ember, 0.35, 0.5, 21); break;
      case 4: this.ridge(0.42, 0.09, far, 0.4, 0, 0.5, 0.7); this.bits(70, 0, 0.42, this.asp * 1.05, 0.018, -0.9).fixed(this.T, 0.05).size(1.4 * this.hair, 3.6 * this.hair).ink([1, 0.78, 0.46], this.e, this.SA, 0.4).look(Tile.Ember, 0, 0, 23); break;
      default: this.discs(12, this.SB, this.SA, 0.12, 0.05, 0.35, 0.16); this.mist(1.5, 0.01, 2.2, 0.44, 0.16, 0.34, far, this.SB, 0.34); }
    const c = (this.T * 0.09 + d[3]) % 1; if (c < 0.09) { const u = c / 0.09, o = this.obj(5, lerp(-0.3, 0.35, u) * side * this.asp, -0.42 + 0.16 * u, 0.16, 0.012, -1.5); o.rz = (0.32 * side) + (side < 0 ? PI : 0); o.ink(this.W, 0.8 * sin(PI * u) * this.e).set(1.5 * this.hair, 1, 0.94); }
  }
  rain() {
    const { d, side } = this, up = this.up; this.horizon(0.12, 0.2, 0.42, this.SB, 0.2, 0.5); this.glow(0, side * 0.4, -0.2, 0.7, 0.7, this.SA, 0.12); this.mist(1.1, 0.02, 1.6, -0.3, 0.32, 0.46, this.SA, this.SB, 0.12);
    // Street lights out of focus, and their long wet reflections.
    const n = 13; for (let i = 0; i < n; i++) { const q = (i + 0.5) / n, x = (q * 2 - 1) * this.asp * 1.1 + sin(i * 7.3 + d[6] * 9) * 0.05, y = 0.02 + sin(i * 3.7 + d[7] * 9) * 0.075, c = i % 3 === 0 ? this.SB : i % 3 === 1 ? this.SA : mixc(this.SB, [1, 0.8, 0.5], 0.5), tw = 0.75 + 0.25 * sin(this.T * 0.6 + i * 2.1), r = 0.02 + 0.026 * Math.abs(sin(i * 5.1 + d[8] * 5)); const b = this.bits(1 / this.dens, x, y, 0, 0, -1); b.fixed(this.T, 0).size(this.H * r * 1.5, this.H * r * 1.5).ink(c, 0.62 * tw * this.e).look(Tile.Bokeh); const o = this.obj(0, x + sin(this.T * 0.9 + i) * 0.004, 0.36, r * 1.5, 0.3, -1); o.ink(c, 0.55 * tw * this.e); const g = this.obj(0, x, y, r * 4, r * 4, -1, 0); g.ink(c, 0.5 * tw * this.e); }
    this.streaks(170 + 60 * up, 0.045 * side, 2.1, 0.42); this.streaks(46, 0.05 * side, 2.9, 0.34, 0.1);
    for (let i = 0; i < 5; i++) { const c = this.T * 0.42 + i * 0.37, k = Math.floor(c), u = c - k, x = sin(k * 12.9 + i * 4.1) * this.asp * 0.95; this.obj(8, x, 0.38 + 0.09 * sin(k * 7.7 + i), 0.12, 0.02, -0.2).ink(this.W, 0.34 * this.e).set(u * 1.45); }
    // Beads on the pane, some of them running.
    const H = this.H; this.bits(46, 0, 0, this.asp, 0.5, 0.05).flow(this.T, 9, 16).size(H * 0.0022, H * 0.0062, 0.4, 1).ink(this.W, 0.42 * this.e).look(Tile.Bubble, 0.1, 0.05, 31); this.bits(9, 0, -0.35, this.asp, 0.25, 0.05).flow(this.T, 3.5, 6).go(H * 0.05, 0.6, PI / 2, 0).pull(0, H * 0.05).wander(H * 0.004, 2.6).turn(0, 0, 0.09).size(H * 0.0036, H * 0.0062).ink(this.W, 0.5 * this.e).look(Tile.Drop, 0.1, 0.1, 37);
  }
  sea() {
    const { d, side } = this, hy = 0.12 + d[6] * 0.12, x = side * (0.1 + d[7] * 0.5) * this.asp, sunny = this.sunny, up = this.up; this.horizon(hy, sunny ? 0.17 : 0.1, 0.22, mixc(this.SB, this.SA, 0.4), 0.3, 0.6); this.glow(0, x, hy - 0.03, 0.42, 0.7, sunny ? [1, 0.55, 0.3] : this.SA, 0.2);
    if (sunny) { const o = this.lamp(3, x, hy - 0.04 - 0.02 * up, 0.108, 0.3, -2); o.ink([1, 0.74, 0.42], 0.6 * Math.min(1.1, this.e)).ink2([1, 0.36, 0.2]).set(0.8, 0.3, 0, (hy + this.Y * 0.5) * this.H * (1 + 2 * this.H / this.dist) - o.y + 0.01); } else { this.stars(80, -0.54, hy - 0.05, 0.8); this.lamp(2, x, hy - 0.32 + 0.1 * d[9], 0.134, 0.42, -2.2).ink(this.W, lerp(1.05, 0.5, this.P.orb) * Math.min(1, this.e)).ink2(this.SA).set(lerp(lerp(-0.9, 0.35, d[10]) * side, -0.62 * side, this.P.orb), 0.4, 1.4, d[11] * 9).occ = 0.7; }
    const h = (0.62 - hy) / 2, o = this.obj(18, 0, hy + h, this.asp * 1.35, h, -0.4); o.ink(sunny ? [1, 0.8, 0.56] : this.W, 1.5 * this.e).ink2(this.SB).set(1, 0.95 + 0.3 * up + 0.25 * this.beat, (x + this.X * 0.5) * this.H * (1 + 0.4 * this.H / this.dist)); this.mist(0.8, 0.012, 3.4, hy - 0.12, 0.13, 0.42, this.SA, this.SB, 0.12);
    this.bits(60 + 40 * up, x, hy + 0.17, 0.2 + 0.18 * up, 0.14, -0.3).flow(this.T, 0.5, 1.5).size(1.6 * this.hair, 7 * this.hair).ink(this.W, 0.85 * this.e).look(Tile.Glint, 0.4, 0.5, 13); if (sunny) this.bits(5, 0, -0.2, this.asp * 0.8, 0.14, -1.2).flow(this.T, 14, 22).go(this.H * 0.05, 0.4, side > 0 ? -0.05 : PI + 0.05, 0.1).wander(this.H * 0.012, 1.4).size(this.H * 0.006, this.H * 0.013).ink(this.W, 0.5 * this.e).look(Tile.Bird, 0.15, 0.15, 3);
  }
  fire() {
    const H = this.H, up = this.up, b = this.beat; this.horizon(0.6, 0.2 + 0.07 * up, 0.1, [1, 0.36, 0.08], 0.62 * (0.9 + 0.1 * noise(this.T * 3, 1)) + 0.14 * b, 0.15); this.mist(1.3, 0.05, 0.8, 0.46, 0.3 + 0.08 * up, 0.42, [1, 0.34, 0.07], this.SB, 0.36); this.glow(0, this.side * 0.5, 0.5, 0.55, 0.8, this.SA, 0.2);
    this.bits(230 + 150 * up, 0, 0.6, this.asp * 1.1, 0.05, -0.4, 0.4).flow(this.T, 2.8, 6.4).go(H * 0.36, 0.75, -PI / 2, 0.7).pull(H * 0.03 * this.side, -H * 0.09, 0.45).wander(H * 0.026, 3.2).size(2.2 * this.hair, 7 * this.hair, 1, 0.4).ink([1, 0.66, 0.26], 1 * this.e, [1, 0.16, 0.04], 0.5).look(Tile.Ember, 0.06, 0.5, 11);
    this.bits(9, 0, 0.62, this.asp, 0.05, 0.25, 0.1, 1).flow(this.T, 2.6, 4.4).go(H * 0.3, 0.5, -PI / 2, 0.5).wander(H * 0.05, 1.6).size(H * 0.007, H * 0.015).ink([1, 0.45, 0.14], 0.26 * this.e, [1, 0.2, 0.05]).look(Tile.Soft, 0.2, 0.5, 23);
  }
  garden() {
    const { d, side } = this, t = d[5] < 0.62 ? Tile.Petal : d[5] < 0.86 ? Tile.Leaf : Tile.Feather, up = this.up; this.glow(0, side * 0.62, -0.36, 0.7, 0.8, this.SA, 0.22); this.glow(1, -side * 0.6, 0.45, 0.6, 0.6, this.SB, 0.2); this.rays(side * 0.95, -0.72, -side * 0.62, 0.62, 9, 0.5, 0.75, mixc(this.SA, [1, 0.94, 0.8], 0.5), 0.3 + 0.14 * up); this.mist(1, 0.012, 1.4, 0.42, 0.24, 0.42, this.SB, this.SA, 0.14);
    this.discs(20, this.SA, this.SB, 0.16, 0.055, 0.12, 0.4); this.petals(46 + 34 * up, 1, t); const b = this.bits(5, -0.3 * side, -0.4, this.asp, 0.3, 0.32, 0.05).flow(this.T, 7, 11).go(this.H * 0.12, 0.4, side > 0 ? 0.8 : PI - 0.8, 0.4).wander(this.H * 0.08, 0.7).turn(0.7, 1).size(this.H * 0.02, this.H * 0.036).ink(this.SA, 0.2 * this.e).look(Tile.Soft, 0.2, 0.3, 17); void b;
    this.bits(16, 0, 0.3, this.asp, 0.22, -0.4).flow(this.T, 3, 6).go(this.H * 0.02, 0.5, 0, 6).wander(this.H * 0.03, 1.1).size(2.6 * this.hair, 5.4 * this.hair).ink([1, 0.94, 0.62], 1 * this.e, this.SA).look(Tile.Ember, 0.4, 0.5, 19); for (const k of [0, 1]) this.ridge(0.46 + k * 0.05, 0.07, k ? this.SB : mixc(this.SB, this.SA, 0.3), 0.4, k, 1.7, 0.7);
  }
  road() {
    const { d, side } = this, hy = 0.05 + d[6] * 0.07, bend = side * (0.05 + 0.13 * d[7]) + 0.08 * sin(this.T * 0.11), up = this.up, H = this.H, v = 0.62 + 0.5 * this.r.energy + 0.25 * up; this.horizon(hy, 0.16, 0.1, this.SA, 0.36, 0.7); this.glow(0, bend * 1.2, hy, 0.4, 0.5, this.SA, 0.26); this.stars(60, -0.54, hy - 0.06, 0.7); this.ridge(hy - 0.055, 0.075, mixc(this.SB, this.SA, 0.3), 0.55, 0, 0.8);
    const h = (0.6 - hy) / 2; this.obj(11, 0, hy + h, this.asp * 1.25, h, -0.1).ink(mixc(this.W, this.SA, 0.4), 0.62 * this.e).set(this.T * v, 0.62, bend / 1.2);
    // Lamps come up out of the distance and pass on both sides.
    for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 6; i++) { const u = (this.T * v * 0.11 + i / 6 + (s > 0 ? 0.08 : 0)) % 1, k = 1 / (1 - u * 0.93), x = bend * (1 - u) + s * 0.10 * k, y = hy - 0.052 * k, r = 0.0042 * k; if (Math.abs(x) > this.asp + 0.1) continue; const o = this.obj(0, x, y, r * 6, r * 6, 0); o.ink(i % 2 ? this.SA : mixc(this.SA, this.SB, 0.4), 0.95 * Math.min(1, u * 5) * this.e); }
    for (const s of [-1, 1]) { const o = this.obj(0, bend * 0.9 + s * 0.006 - 0.014, hy + 0.012, 0.012, 0.009, 0); o.ink([1, 0.1, 0.06], 0.95 * this.e); } void H;
  }
  city() {
    const { d } = this, up = this.up, H = this.H, b = this.beat; this.horizon(0.3, 0.2 + 0.05 * up, 0.2, this.SB, 0.36 + 0.1 * b, 0.4); this.glow(0, this.side * 0.45, 0.2, 0.55, 0.7, this.SA, 0.18); this.mist(1.1, 0.012, 2, -0.2, 0.3, 0.46, this.SB, this.SA, 0.1); this.obj(12, 0, 0.27, this.asp * 1.2, 0.25, -0.9).ink([1, 0.8, 0.5], 1.15 * this.e).ink2(this.SB).set(0.55 + 0.2 * up, 0, this.T * 2.2);
    this.bits(26, 0, 0.485, this.asp * 1.1, 0.004, -0.5).flow(this.T, 5, 9).go(H * 0.17, 0.5, 0, 0).size(2.6 * this.hair, 4 * this.hair).ink([1, 0.93, 0.8], 0.85 * this.e).look(Tile.Ember, 0.1, 0.1, 5); this.bits(22, 0, 0.497, this.asp * 1.1, 0.004, -0.5).flow(this.T, 5, 9).go(H * 0.15, 0.5, PI, 0).size(2.6 * this.hair, 4 * this.hair).ink([1, 0.12, 0.08], 0.85 * this.e).look(Tile.Ember, 0.1, 0.1, 6);
    this.discs(9, this.SA, this.SB, 0.13, 0.05, 0.05, 0.36); if (d[5] < 0.4) this.streaks(50, 0.04, 2, 0.24); else this.stars(34, -0.54, -0.1, 0.55); const u = (this.T * 0.016 + d[8]) % 1, o = this.obj(0, lerp(-this.asp, this.asp, u) * 1.1, -0.34 + 0.05 * d[9], 0.012, 0.012, -1); o.ink([1, 0.2, 0.15], Math.max(0, sin(this.T * 4)) ** 6 * this.e);
  }
  winter() {
    const { d, side } = this, H = this.H, up = this.up, dr = side * 0.35; this.horizon(0.56, 0.34, 0.1, this.SB, 0.36, 0.2); this.glow(0, side * 0.4, -0.3, 0.7, 0.7, this.SA, 0.1); if (d[5] < 0.45) this.mist(0.85, 0.02, 0.34, -0.24, 0.26, 0.42, mixc([0.3, 1, 0.75], this.SA, 0.35), this.SB, 0.32 + 0.14 * up); else this.mist(0.9, 0.02, 2, 0.3, 0.34, 0.42, this.SA, this.SB, 0.18);
    this.ridge(0.4, 0.15, this.SA, 0.36, 0, 1.1, 0.8); this.ridge(0.47, 0.1, this.W, 0.4, 1, 0.7, 0.9); const go = (n: number, z: number, r0: number, r1: number, v: number, tile: Tile, a: number, sd: number) => this.bits(n, -dr * 0.6, -0.62, this.asp * 1.45, 0.08, z, 0.15).flow(this.T, 1.35 / v, 1.7 / v).go(H * v * (1 - z * 0.5), 0.35, PI / 2 - dr, 0.25).wander(H * 0.028, 0.9).turn(0.5).size(r0 * this.hair, r1 * this.hair).ink(this.W, a * this.e).look(tile, 0.03, 0.05, sd);
    go(170 + 80 * up, -1.1, 1.2, 2.8, 0.1, Tile.Dot, 0.7, 1); go(64, -0.3, 3.4, 8.5, 0.14, Tile.Flake, 0.62, 2); go(9, 0.35, 10, 26, 0.2, Tile.Soft, 0.2, 3);
  }
  sunlit() {
    const { d, side } = this, up = this.up, x = side * (0.55 + d[6] * 0.4) * this.asp / 0.8, warm: RGBf = mixc(this.SA, [1, 0.9, 0.62], 0.4); this.glow(0, x, -0.5, 0.75, 0.85, warm, 0.42 + 0.1 * up); this.glow(1, -x * 0.7, 0.55, 0.7, 0.6, this.SB, 0.14); this.rays(x * 1.12, -0.74, -side * (0.52 + 0.12 * d[7]), 0.85, 7 + Math.floor(d[8] * 7), 0.55, 0.5, warm, 0.34 + 0.16 * up); this.mist(1, 0.014, 1.2, -0.3, 0.4, 0.48, warm, this.SB, 0.1);
    this.motes(90 + 60 * up, warm, 0.8, 1.1, 3.6, Tile.Soft, -0.012); this.discs(13, warm, this.SB, 0.12, 0.07, 0, 0.45); if (d[5] < 0.35) this.petals(12, 0.6, Tile.Leaf, mixc(this.SB, warm, 0.4)); else if (d[5] < 0.55) this.bits(4, 0, -0.2, this.asp * 0.8, 0.12, -1.3).flow(this.T, 15, 24).go(this.H * 0.05, 0.4, side > 0 ? 0 : PI, 0.1).wander(this.H * 0.012, 1.4).size(this.H * 0.006, this.H * 0.012).ink(this.W, 0.5 * this.e).look(Tile.Bird, 0.15, 0.15, 3);
  }
  private bolt(period: number, power: number) { const c = this.T / period + this.d[4], k = Math.floor(c), a = (c - k) * period, on = Math.abs(sin(k * 91.7)) > 0.35 ? 1 : 0; const F = on * (exp(-a * 9) + (a > 0.13 ? 0.7 * exp(-(a - 0.13) * 11) : 0)); if (F > 0.01) { const x = sin(k * 47.3) * this.asp * 0.8; this.glow(2, x, -0.34, 0.8, 0.6, mixc([0.75, 0.8, 1], this.SA, 0.3), 0.75 * F * power); return [F, x, k] as const; } return [0, 0, k] as const; }
  storm() {
    const { side } = this, up = this.up, H = this.H; this.mist(1.25, 0.06, 1.5, -0.4, 0.34, 0.36, this.SB, this.SA, 0.34); this.horizon(0.58, 0.2, 0.1, this.SB, 0.24, 0.2); const [F, x, k] = this.bolt(5.2 - 1.6 * Math.min(1.5, up), 1); if (F > 0.01) this.obj(17, x, -0.27, 0.13, 0.26, -1.2).ink(this.W, Math.min(1, F * 1.2 * this.e)).set(1, (k * 1.37) % 9);
    this.streaks(170 + 90 * up, 0.32 * side, 2.5, 0.42); this.streaks(56, 0.34 * side, 3.3, 0.32, 0.15); this.ridge(0.45, 0.12, this.SB, 0.36 + F, 0, 0.8, 0.4); this.bits(18, 0, 0.1, this.asp, 0.45, -0.2).flow(this.T, 0.8, 1.7).go(H * 0.9, 0.5, side > 0 ? 0.12 : PI - 0.12, 0.3).wander(H * 0.06, 4).turn(4, 5).size(H * 0.004, H * 0.009).ink(this.SA, 0.5 * this.e).look(Tile.Leaf, 0.2, 0.3, 7);
  }
  space() {
    const { d, side } = this, up = this.up, H = this.H, z = 0.17 + 0.16 * up + 0.1 * this.r.energy; this.mist(0.75 + d[6] * 0.7, 0.006, 0.7 + d[7], side * 0.1, 0.46, 0.44, this.SA, this.SB, 0.36); this.glow(0, side * 0.5, -0.2, 0.55, 0.8, this.SB, 0.14); this.glow(1, -side * 0.6, 0.3, 0.5, 0.8, this.SA, 0.1); this.stars(90, -0.54, 0.54, 0.8);
    this.bits(210 + 120 * up, 0, 0, this.asp * 1.5, 0.9, -2.6, 1.6).flow(this.T, 5, 11).deep(H * z).size(1 * this.hair, 2.7 * this.hair).ink(this.W, 0.95 * this.e, this.W, 0.2).look(Tile.Dot, 0.25, 0.12, 5).e[13] = 0; const R = (0.34 + d[8] * 0.5) * Math.min(1, this.asp * 1.5), px = side * (0.62 + d[9] * 0.35) * this.asp / 0.8, py = 0.44 + d[10] * 0.24; if (d[5] < 0.75) this.obj(10, px, py + R * 0.4, R, R, -1.9).ink(mixc(this.SA, [0.7, 0.85, 1], 0.4), 0.82 * Math.min(1.1, this.e)).ink2(this.SB).set(-PI / 2 - side * 0.75).occ = 0.85; else { const o = this.obj(1, px, -0.24, 0.3, 0.3, -1.9); o.ink(this.SA, 0.4 * this.e).set(0.8, 14 * this.hair, 1, this.T * 0.12); o.rx = 1.15; this.obj(0, px, -0.24, 0.2, 0.2, -1.9, 0).ink(this.W, 0.7 * this.e); }
  }
  club() {
    const { d } = this, b = this.beat, up = this.up, H = this.H, T = this.T, c = Math.floor(T / 2) % 2 ? this.SA : this.SB; this.rays(this.side * 0.15, -0.78, 0, 1.0, 0, 0.75 + 0.3 * up, 0.72, mixc(this.SA, this.SB, 0.5 + 0.5 * sin(T * 0.7)), 0.4 + 0.45 * b + 0.12 * up); this.glow(0, -0.7, 0.56, 0.6, 0.55, this.SA, 0.18 + 0.32 * b); this.glow(1, 0.7, 0.56, 0.6, 0.55, this.SB, 0.18 + 0.32 * b); this.mist(1.2, 0.04, 1.4, 0.3, 0.42, 0.42, this.SA, this.SB, 0.16);
    // Specks from a mirror ball wander over the room.
    this.bits(54 + 30 * up, 0, 0, this.asp * 1.05, 0.5, -0.8).flow(T, 5, 8).go(H * 0.1, 0.2, 0, 0.1).size(H * 0.004, H * 0.012).ink(c, (0.2 + 0.36 * b) * this.e, this.W).look(Tile.Bokeh, 0.2, 0.2, 5); const p = d[5] < 0.5 ? 1 : 0; for (let i = -1; i <= 1; i++) { const o = this.obj(13, i * 0.62 + 0.1 * sin(T * 0.8 + i * 2), 0.02, 0.5, 0.56, -0.6, 0); o.rz = (p ? 0.35 : 0.5) * sin(T * (0.55 + 0.12 * i) + i * 2.4); o.ink(i ? this.SB : this.SA, (0.2 + 0.24 * b) * this.e).set(0.075); }
  }
  gold() {
    const { d, side } = this, up = this.up, H = this.H, g: RGBf = mixc([1, 0.78, 0.36], this.SA, 0.25); this.glow(0, side * 0.35, -0.35, 0.75, 0.75, g, 0.22 + 0.06 * up); this.horizon(0.6, 0.22, 0.1, this.SB, 0.34, 0.2); this.mist(0.7, 0.018, 0.3 + 0.2 * d[6], 0, 0.6, 0.46, g, this.SB, 0.2 + 0.08 * up); this.rays(side * 0.3, -0.8, -side * 0.14, 0.7, 6, 0.6, 0.75, g, 0.16 + 0.1 * up);
    this.bits(240 + 160 * up, 0, -0.1, this.asp * 1.15, 0.55, -0.4, 0.4).flow(this.T, 4, 8.5).go(H * 0.055, 0.7, PI / 2, 0.8).wander(H * 0.03, 0.9).size(1.5 * this.hair, 5 * this.hair).ink([1, 0.86, 0.52], 1 * this.e, g, 0.8).look(Tile.Soft, 0.2, 0.35, 5); this.bits(16, 0, 0, this.asp, 0.5, -0.4).flow(this.T, 0.9, 2.2).size(6 * this.hair, 20 * this.hair).ink([1, 0.95, 0.8], 0.8 * this.e).look(Tile.Glint, 0.4, 0.5, 8); this.discs(8, g, this.SB, 0.12, 0.06);
  }
  heart() {
    const p = (this.T % 1.06) / 1.06, lb = exp(-(((p - 0.08) / 0.07) ** 2)) + 0.6 * exp(-(((p - 0.31) / 0.09) ** 2)), up = this.up, { side, d } = this, H = this.H; this.glow(0, side * 0.12, 0.06 + 0.1 * (d[6] - 0.5), 0.52 + 0.08 * lb + 0.08 * up, 0.8, this.SA, 0.3 + 0.18 * lb); this.glow(1, -side * 0.75, 0.42, 0.55, 0.7, this.SB, 0.24); this.glow(2, side * 0.8, -0.4, 0.5, 0.7, this.SB, 0.18); this.mist(0.8, 0.012, 1, 0.1, 0.5, 0.46, this.SA, this.SB, 0.14);
    this.discs(20 + 8 * up, this.SA, mixc(this.SA, [1, 0.85, 0.7], 0.6), 0.15, 0.06, 0.1, 0.5, 10); this.motes(46 + 40 * up, mixc(this.SA, [1, 0.9, 0.8], 0.5), 0.7, 1.2, 3.8, Tile.Soft, -0.045); if (d[5] < 0.4) this.petals(12, 0.75); void H;
  }
  dream() {
    const { d, side } = this, up = this.up, T = this.T; this.mist(0.62 + 0.4 * d[6], 0.016, 0.42 + 0.3 * d[7], -0.08, 0.5, 0.38, this.SA, this.SB, 0.42 + 0.1 * up); this.glow(0, side * 0.5 + 0.1 * sin(T * 0.13), -0.25, 0.6, 0.8, this.SB, 0.2); this.glow(1, -side * 0.5, 0.35 + 0.06 * sin(T * 0.17), 0.6, 0.7, this.SA, 0.2); this.horizon(0.42, 0.05, 0.16, mixc(this.SA, this.SB, 0.5), 0.12, 0.6);
    this.discs(24 + 10 * up, this.SA, this.SB, 0.15, 0.085, 0, 0.5, 15); this.motes(54, this.W, 0.75, 1, 3.2, Tile.Soft, -0.02); if (d[5] < 0.5) this.lamp(2, -side * 0.52, -0.26, 0.176, 0.42, -2.4).ink(mixc(this.W, this.SA, 0.5), 0.34 * this.e).ink2(this.SB).set(-0.9, 0.3, 1.8, d[11] * 9).occ = 0.3; else this.stars(50, -0.54, 0.4, 0.6);
  }
  battle() {
    const { side } = this, up = this.up, H = this.H, T = this.T, sm: RGBf = mixc(this.SB, [0.5, 0.42, 0.38], 0.5); const [F] = this.bolt(3.4 - Math.min(1.4, up), 0.0), k = Math.floor(T / 3.4 + this.d[4]), fx = sin(k * 47.3) * this.asp * 0.8; this.glow(2, fx, 0.3, 0.55, 0.7, [1, 0.56, 0.24], 0.9 * F); this.horizon(0.42, 0.18, 0.14, this.SA, 0.34 + 0.16 * this.beat, 0.3); this.mist(1.4, 0.06 * side, 1.1, 0.1, 0.55, 0.4, sm, this.SA, 0.26);
    this.ridge(0.38, 0.12, this.SA, 0.42 + 0.6 * F, 0, 0.9, 0.35); this.ridge(0.46, 0.09, sm, 0.36, 1, 1.4, 0.4); this.bits(170 + 120 * up, -side * 0.3, 0.55, this.asp * 1.2, 0.1, -0.2, 0.4).flow(T, 1.4, 3.4).go(H * 0.36, 0.7, -PI / 2 + side * 0.6, 0.8).pull(side * H * 0.08, H * 0.02, 0.4).wander(H * 0.03, 4).turn(0, 0, 0.012).size(1.8 * this.hair, 4.4 * this.hair, 1, 0.4).ink([1, 0.7, 0.36], this.e, [1, 0.2, 0.06], 0.4).look(Tile.Ember, 0.05, 0.5, 5);
    this.bits(30, 0, 0.1, this.asp, 0.5, 0.1, 0.2).flow(T, 3, 6).go(H * 0.12, 0.6, side > 0 ? 0.3 : PI - 0.3, 0.6).wander(H * 0.04, 1.4).turn(2, 3).size(H * 0.002, H * 0.006).ink(sm, 0.6 * this.e).look(Tile.Scrap, 0.2, 0.3, 9);
  }
  temple() {
    const { d, side } = this, H = this.H, T = this.T, up = this.up, warm: RGBf = [1, 0.62, 0.22], n = 9 + 2 * Math.floor(d[6] * 3), arc = 0.03 + 0.05 * d[7]; this.horizon(0.5, 0.2 + 0.05 * up, 0.1, mixc(warm, this.SA, 0.4), 0.42, 0.5); this.glow(0, side * 0.2, -0.45, 0.6, 0.7, this.SB, 0.14); this.mist(0.8, 0.014, 0.5, 0.05, 0.5, 0.48, this.SA, this.SB, 0.14);
    for (let row = 0; row < 2; row++) for (let i = 0; i < n + row * 4; i++) {
      const m = n + row * 4, q = (i + 0.5) / m * 2 - 1, x = q * this.asp * (row ? 1.02 : 1.06), y = (row ? 0.33 : 0.425) + arc * (1 - q * q) * (row ? 0.6 : 1), k = row ? 0.55 : 1, fl = 1 + 0.1 * noise(T * 6, i * 3.7 + row * 50) + 0.05 * this.beat, r = 0.0145 * k * fl, b = this.bits(1 / this.dens, x + noise(T * 2.6, i * 5.1 + row * 9) * 0.0016, y - r, 0, 0, row ? -0.6 : -0.15); b.fixed(T, 0).size(H * r, H * r).ink([1, 0.84, 0.5], Math.min(1, 0.95 * this.e)).look(Tile.Flame); const o = this.obj(0, x, y - r * 0.6, 0.062 * k * fl, 0.062 * k * fl, row ? -0.6 : -0.15, 0); o.ink(warm, 0.62 * this.e);
      if (!row) { const w = this.obj(0, x, y + 0.03, 0.02, 0.045, -0.15, 0); w.ink(warm, 0.35 * this.e); } }
    this.bits(16, side * 0.55 * this.asp / 0.8, 0.44, 0.02, 0.01, -0.4).flow(T, 6, 11).go(H * 0.05, 0.4, -PI / 2, 0.2).wander(H * 0.03, 0.7).turn(0.3).size(H * 0.02, H * 0.05, 0.4, 2.4).ink(this.W, 0.05 * this.e).look(Tile.Puff, 0.2, 0.6, 5); if (d[5] < 0.55) this.petals(16 + 12 * up, 0.8, Tile.Petal, [1, 0.6, 0.16]); this.motes(30, warm, 0.7, 1, 2.8, Tile.Ember, -0.03);
  }
  void() {
    const { d, side } = this, T = this.T, up = this.up; if (d[5] < 0.5) { const x = side * 0.5 * this.asp / 0.8 + 0.1 * sin(T * 0.09), o = this.obj(5, x, 0, 0.62, 0.012, -0.8); o.rz = PI / 2 + (d[6] - 0.5) * 0.7; o.ink(this.W, 0.5 * this.e).set((1.1 + 0.8 * this.beat) * this.hair); this.glow(0, x, 0, 0.36, 1.6, this.SA, 0.16 + 0.08 * up); } else { const o = this.obj(1, 0, 0, 0.44 + 0.04 * up, 0.44 + 0.04 * up, -0.9); o.ink(this.W, 0.4 * this.e).set(0.94, 1.5 * this.hair, 0.96, T * 0.12 * side); this.glow(0, 0, 0, 0.5, 0.9, this.SA, 0.1 + 0.07 * up); }
    this.motes(46 + 30 * up, this.W, 0.55, 0.9, 2.4, Tile.Soft, -0.01); this.mist(0.7, 0.008, 1.4, 0.1, 0.5, 0.52, this.SB, this.SA, 0.1);
  }
}
