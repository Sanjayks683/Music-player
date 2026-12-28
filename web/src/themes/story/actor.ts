/** One word on stage this frame: where its letters are, what it is made of, and what it does to the world around it. */
import type { Env, Frame } from '../../core/types';
import { clamp, lerp, outCubic, smooth, spring } from '../../core/anim';
import { rgb } from '../../core/color';
import type { Cast, Enter, Exit, Group, Scene } from './compose';
import { BitPass, ObjPass, SIZE, type AuraPass, type Rig, type WordPass } from './gl';
import { POINTS, type Aura, type Face, type Print } from './type';

export type RGBf = readonly [number, number, number];
export interface Palette { text: RGBf; bright: RGBf; accent: RGBf; /** the world's own light and its partner */ light: RGBf; deep: RGBf; rimA: RGBf; rimB: RGBf; grey: RGBf }
/** What performing words ask of camera and world; added up over everyone on stage. */
export interface Push { x: number; y: number; z: number; rx: number; ry: number; rz: number; /** px of tremble */ shake: number; /** light thrown on the world */ fr: number; fg: number; fb: number; fx: number; fy: number; /** 0..1 how far the world is turned down */ dim: number; /** seconds the world's clock is held back */ held: number; /** 0..1 drain colour from everything */ grey: number; /** shift of the other words of the line, px */ sx: number; sy: number; /** the world's own moon or sun is called over to a word: how far 0..1, where, how big */ orb: number; ox: number; oy: number; oR: number }
export const push = (): Push => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, shake: 0, fr: 0, fg: 0, fb: 0, fx: 0, fy: 0, dim: 0, held: 0, grey: 0, sx: 0, sy: 0, orb: 0, ox: 0, oy: 0, oR: 0 });

export const enum Q { dx, dy, dz, al, rx, ry, rz, s, sx, sy, sk, ph }
const PN = 12, MAX = 96;
const fr = (x: number) => x - Math.floor(x);
/** Blend two lights, to keep. */
export const blend = (a: RGBf, b: RGBf, p: number): RGBf => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];
const ring = Array.from({ length: 1024 }, (): [number, number, number] => [0, 0, 0]); let at = 0;
/** Blend two lights for use within this frame only: the results are handed out from a ring, so drawing makes no garbage. */
export const mixc = (a: RGBf, b: RGBf, p: number): RGBf => { const o = ring[(at = (at + 1) & 1023)]; o[0] = a[0] + (b[0] - a[0]) * p; o[1] = a[1] + (b[1] - a[1]) * p; o[2] = a[2] + (b[2] - a[2]) * p; return o; };

export class Actor {
  /** what already hangs in this world's sky */ orb: '' | 'moon' | 'sun' = '';
  rig!: Rig; env!: Env; pal!: Palette; U = 1000; f!: Frame; push!: Push; s!: Scene; c!: Cast; g!: Group; face!: Face; w!: WordPass; print!: Print;
  /** song time, seconds since the word was sung, its sung length, how long it stays, and how much faster than normal it has to act */
  t = 0; a = 0; d = 0; hold = 1; rate = 1; out = 0; q = 0.8; neg = false; still = false; dens = 1;
  /** strength of the material part of an act, 0..1; for held-back acts it swells and dies again */
  amt = 1;
  /** size of a letter's em in px, width of the word in em, its middle, letters or ribbon points */
  em = 100; wide = 1; cx = 0; n = 1; seed = 0; dir = 1; /** thinnest line that still reads on this screen, px */ hair = 1; /** how much of the word is visible by now, and how much has arrived */ seen = 1; come = 1;
  /** whole-word offset in em, turn and scale */
  ox = 0; oy = 0; oz = 0; os = 1; rx = 0; ry = 0; rz = 0;
  soft = 0; alpha = 1;
  readonly P = new Float64Array(MAX * PN); private prev = new Float64Array(MAX * 2 + 4); private X = new Float64Array(MAX); private Uu = new Float64Array(MAX);

  meet(c: Cast) { this.litOf = null;
    const f = c.face; this.c = c; this.g = c.g; this.face = f; this.em = c.em; this.wide = f.x1 - f.x0; this.cx = (f.x0 + f.x1) / 2; this.seed = c.seed; this.dir = c.w.rtl ? -1 : 1; const X = this.X, u = this.Uu;
    if (f.ribbon) { const m = clamp(Math.round(this.wide * 4), 8, 28); this.n = m + 1; for (let i = 0; i <= m; i++) { X[i] = f.rtl ? f.x1 - (i / m) * this.wide : f.x0 + (i / m) * this.wide; u[i] = i / m; } }
    else { this.n = Math.min(f.n, MAX); for (let i = 0; i < this.n; i++) { X[i] = (f.l[i] + f.r[i]) / 2; u[i] = this.n > 1 ? i / (this.n - 1) : 0.5; } }
  }
  /** Seconds until the last word of this word's phrase is sung, counted from this word; the phrase's middle and half width in this word's em. */
  get last() { const g = this.g.casts; return g[g.length - 1].w.start - this.c.w.start; }
  get mid() { return this.g.casts.length > 1 ? (this.g.cx - this.c.hx) / this.em : this.cx; }
  get span() { return this.g.casts.length > 1 ? Math.max(this.wide, (this.g.x1 - this.g.x0) / this.em) : this.wide; }
  /** middle of letter i, em from the word's left end; and measured from the middle of the word, -1..1 */
  x(i: number) { return this.X[i]; }
  u(i: number) { return this.Uu[i]; }
  v(i: number) { return (this.X[i] - this.cx) / (this.wide / 2 || 1); }
  /** Steady dice for letter i: neighbours differ, except along a ribbon where they must agree. */
  r(i: number, k = 0) { if (this.face.ribbon) { const p = this.Uu[i] * 2.6 + this.seed * 0.37 + k * 3.1; return 0.5 + 0.5 * Math.sin(p) * Math.cos(p * 0.6 + 1.3 + k); } const x = Math.sin((i + 1) * 127.1 + this.seed * 3.17 + k * 269.5) * 43758.5453; return fr(x); }
  rest() { const { P, n } = this;  for (let i = 0; i < n; i++) { const o = i * PN; P[o] = P[o + 1] = P[o + 2] = P[o + 4] = P[o + 5] = P[o + 6] = P[o + 10] = P[o + 11] = 0; P[o + 3] = P[o + 7] = P[o + 8] = P[o + 9] = 1; } this.ox = this.oy = this.oz = this.rx = this.ry = this.rz = 0; this.os = this.alpha = 1; this.soft = 0; }
  set(i: number, k: Q, v: number) { this.P[i * PN + k] = v; }
  add(i: number, k: Q, v: number) { this.P[i * PN + k] += v; }
  mul(i: number, k: Q, v: number) { this.P[i * PN + k] *= v; }
  get(i: number, k: Q) { return this.P[i * PN + k]; }
  /** Draw every pose part of the way back to rest. */
  ease(p: number) { const { P, n } = this; for (let i = 0; i < n; i++) for (let k = 0; k < PN; k++) { const o = i * PN + k, r = k === 3 || k === 7 || k === 8 || k === 9 ? 1 : 0; P[o] = r + (P[o] - r) * p; } this.ox *= p; this.oy *= p; this.oz *= p; this.rx *= p; this.ry *= p; this.rz *= p; this.os = 1 + (this.os - 1) * p; this.alpha = 1 + (this.alpha - 1) * p; this.soft *= p; }

  /** Remember where the letters are, to compare with a moment later. */
  mark() { const { P, n, prev } = this; for (let i = 0; i < n; i++) { prev[i * 2] = P[i * PN] + this.ox + (this.os - 1) * (this.X[i] - this.cx); prev[i * 2 + 1] = P[i * PN + 1] + this.oy; } }
  /** Bend along the line's own curve, then write the letters for the renderer. `blur` = shutter smear from mark(). */
  write(blur: boolean) {
    const { P, n, rig, face, print, em, c } = this, L = rig.letters, first = rig.used, k = c.curve * em; if (first + n >= L.length / SIZE) { this.w.n = 0; return; }
    if (k) for (let i = 0; i < n; i++) { const an = (this.X[i] - this.cx) * k; P[i * PN + Q.dy] += (1 - Math.cos(an)) / k; P[i * PN + Q.dx] += Math.sin(an) / k - (this.X[i] - this.cx); if (!face.ribbon) P[i * PN + Q.rz] += an; }
    this.w.first = first; let o = first * SIZE; { let q = 0, far = 0; for (let i = 0; i < n; i++) { q += P[i * PN + Q.al]; far += Math.abs(P[i * PN]) + Math.abs(P[i * PN + 1]); } this.come = clamp(q / n); this.seen = this.come * Math.exp(-Math.max(0, far / n - 0.18) * 3); }
    if (face.ribbon) {
      let rz = 0, s = 0, sx = 0, sy = 0, sk = 0, ry = 0, rx = 0; for (let i = 0; i < n; i++) { const q = i * PN; rz += P[q + Q.rz]; s += P[q + Q.s]; sx += P[q + Q.sx]; sy += P[q + Q.sy]; sk += P[q + Q.sk]; ry += P[q + Q.ry]; rx += P[q + Q.rx]; } rz /= n; s /= n; sx /= n; sy /= n; sk /= n;
      this.w.rz += rz; this.w.rx += rx / n; this.w.ry += ry / n; this.w.s *= s; const m = n - 1, b = print.box, u = print.uv, x0 = face.x0 - 0.07, W = b[2], xs = (x: number) => (x - this.cx) * (sx - 1);
      for (let j = 0; j < m; j++) { const i0 = face.rtl ? m - j : j, i1 = face.rtl ? m - j - 1 : j + 1, a = i0 * PN, z = i1 * PN, l = x0 + (j / m) * W, w = W / m; L[o++] = l; L[o++] = b[1] * sy; L[o++] = w; L[o++] = b[3] * sy; L[o++] = u[0] + (u[2] * j) / m; L[o++] = u[1]; L[o++] = u[2] / m; L[o++] = u[3]; L[o++] = P[a] + xs(l); L[o++] = P[a + 1]; L[o++] = P[a + 2]; L[o++] = P[a + 3]; L[o++] = 0; L[o++] = 0; L[o++] = 0; L[o++] = 1; L[o++] = j === 0 ? 1 : 0; L[o++] = j === m - 1 ? 1 : 0; L[o++] = 0; L[o++] = 0; L[o++] = P[z] + xs(l + w); L[o++] = P[z + 1]; L[o++] = P[z + 2]; L[o++] = P[z + 3]; }
      rig.used += m; this.w.n = m; return;
    }
    const b = print.box, u = print.uv, pv = this.prev; for (let i = 0; i < n; i++) {
      const q = i * PN, j = i * 4; let vx = 0, vy = 0; if (blur) { vx = pv[i * 2] - (P[q] + this.ox + (this.os - 1) * (this.X[i] - this.cx)); vy = pv[i * 2 + 1] - (P[q + 1] + this.oy); const v = Math.hypot(vx, vy); if (v > 1.1) { vx *= 1.1 / v; vy *= 1.1 / v; } else if (v < 0.012) vx = vy = 0; const cs = Math.cos(-P[q + Q.rz] - this.rz), sn = Math.sin(-P[q + Q.rz] - this.rz), xx = vx * cs - vy * sn; vy = vx * sn + vy * cs; vx = xx; }
      L[o++] = b[j]; L[o++] = b[j + 1]; L[o++] = b[j + 2]; L[o++] = b[j + 3]; L[o++] = u[j]; L[o++] = u[j + 1]; L[o++] = u[j + 2]; L[o++] = u[j + 3]; L[o++] = P[q]; L[o++] = P[q + 1]; L[o++] = P[q + 2]; L[o++] = P[q + 3]; L[o++] = P[q + 4]; L[o++] = P[q + 5]; L[o++] = P[q + 6]; L[o++] = P[q + 7]; L[o++] = P[q + 8]; L[o++] = P[q + 9]; L[o++] = P[q + 10]; L[o++] = P[q + 11]; L[o++] = vx; L[o++] = vy; L[o++] = this.X[i]; L[o++] = 0;
    }
    rig.used += n; this.w.n = n;
  }

  /** Topple backwards about the baseline by `r` radians. */
  fallBack(r: number) { this.rx = r; const m = this.face.mid; this.oy += m - m * Math.cos(r); this.oz -= m * Math.sin(r); }
  private tc: RGBf = [1, 1, 1]; private tk = '';
  tintOf(): RGBf { const k = this.c.tint!; if (k !== this.tk) { this.tk = k; const c = rgb(k); this.tc = [c[0] / 255, c[1] / 255, c[2] / 255]; } return this.tc; }

  /** How far the word may still widen on each side before it leaves the page, em. */
  get room() { const W = this.env.w * 0.488; return Math.max(0, Math.min(this.c.hx + this.face.x0 * this.em + W, W - this.c.hx - this.face.x1 * this.em) / this.em); }

  /** Shrink the whole word so that `need` em stay free on both sides of it. */
  spare(need: number, W = this.env.w * 0.96) { const k = Math.min(1, W / 2 / ((this.wide / 2 + need) * this.em + Math.abs(this.c.hx + this.cx * this.em) * 0.6)); this.os *= Math.max(0.5, k); }

  /* ---- things a performance can call for ---- */
  get ghost(): Aura { return this.rig.ghost(this.face, this.em); }
  /** Light, flames, smoke, drips … made from the word's own shape. */
  aura(mode: number, layer: 0 | 1 | 2 | 3 = 1): AuraPass { const o = this.rig.glow.next(), w = this.w; o.aura = this.ghost; o.asc = this.face.asc; o.mode = mode; o.layer = layer; o.x = w.x; o.y = w.y; o.z = w.z; o.s = w.s; o.rx = w.rx; o.ry = w.ry; o.rz = w.rz; o.px = w.px; o.py = w.py; o.t = this.t; o.seed = (this.seed % 97) / 97; if (this.come < 0.97) { o.way = this.dir; o.edge = this.dir > 0 ? this.face.x0 + this.come * this.wide : this.face.x1 - this.come * this.wide; } return o; }
  /** Another pass over the same letters, behind (1), level with (2) or in front (3). */
  twin(layer: 1 | 2 | 3 = 1): WordPass { const o = this.rig.words.next().copy(this.w); o.layer = layer; return o; }
  /** Particles born on the word: its tops, its undersides, or anywhere in it. */
  shed(part: 'top' | 'foot' | 'body', n: number, layer: 1 | 2 | 3 = 3): BitPass { const b = this.rig.bits.next(); b.layer = layer; b.aura = this.ghost; b.src = this.w; b.from = part === 'top' ? 0 : part === 'foot' ? POINTS : POINTS * 2; b.n = n * this.dens; b.e[39] = this.seed % 211; return b; }
  /** Particles born in a box, px from the middle of the stage. */
  spray(n: number, layer: 1 | 2 | 3 = 3): BitPass { const b = this.key ? this.rig.bits.next() : this.idleB.reset(); b.layer = layer; b.n = n * this.dens; b.e[39] = this.seed % 211; return b; }
  /** In a phrase only the word that carries it calls up shapes and weather, once, around the middle of them all. */
  key = true; gx = 0; private idleO = new ObjPass(); private idleB = new BitPass();
  obj(mode: number, layer: 0 | 1 | 2 | 3 = 1): ObjPass { return this.key ? this.raw(mode, layer) : this.idleO.reset(); }
  none(): ObjPass { return this.idleO.reset(); }
  raw(mode: number, layer: 0 | 1 | 2 | 3 = 1): ObjPass { const o = this.rig.objs.next(); o.mode = mode; o.layer = layer; o.x = this.gx; o.y = this.w.y; o.z = this.w.z; o.t = this.t; o.seed = (this.seed % 97) / 97; return o; }
  private lit: AuraPass | null = null; private litOf: WordPass | null = null;
  /** Soft light around the word, in its own shape. The brightest request of the frame wins. */
  halo(c: RGBf, a: number, r = 0.3) { if (a < 0.01) return; if (this.litOf !== this.w) { this.lit = null; this.litOf = this.w; } const o = this.lit; if (o && o.a[1] >= a) return; const h = o ?? this.aura(0, 0); this.lit = h; h.ink(c, 0.85 * this.w.col[3] * Math.min(1, this.seen * 1.6)).set(r, a); }
  flash(c: RGBf, a: number) { const p = this.push; p.fr += c[0] * a; p.fg += c[1] * a; p.fb += c[2] * a; p.fx = this.gx; p.fy = this.w.y; }
  /** px position of a place on the word: u across 0..1, em above the baseline */
  px(u: number) { return this.gx + (u - 0.5) * this.wide * this.w.s; }
  py(up: number) { return this.w.y + (this.face.mid - up) * this.w.s; }

  /** How a word without a part to play comes on. `b` = seconds since it was due. */
  enter(style: Enter, b: number, big: number) {
    const { n } = this, still = this.still, st = clamp(0.26 / Math.max(4, n), 0.008, 0.045) * (big ? 1.25 : 0.8), rate = this.rate; if (still) { this.alpha *= smooth(b / 0.25); return; }
    for (let i = 0; i < n; i++) {
      const p = (b * rate - this.u(i) * (n - 1) * st), al = smooth(p / 0.13), e = spring(p, 260, 26), r = 1 - e;
      switch (style) {
        case 'rise': this.add(i, Q.dy, 0.62 * r); this.add(i, Q.rx, -0.5 * r); break; case 'drop': this.add(i, Q.dy, -0.5 * (1 - spring(p, 320, 20))); break; case 'gather': this.add(i, Q.dx, (this.x(i) - this.cx) * 0.28 * (1 - outCubic(p / 0.55)) + 0); break; case 'drift': this.add(i, Q.dx, 0.42 * this.dir * (1 - outCubic(p / 0.6))); break;
        case 'swing': this.add(i, Q.rx, 1.5 * (1 - spring(p, 190, 15))); this.add(i, Q.dy, -0.16 * r); break; case 'near': this.add(i, Q.dz, 1.5 * (1 - outCubic(p / 0.32))); break; case 'wash': this.add(i, Q.dy, -0.34 * (1 - outCubic(p / 0.45))); break; case 'type': break; case 'focus': this.add(i, Q.dz, -0.4 * (1 - outCubic(p / 0.6))); break;
      }
      this.mul(i, Q.al, style === 'type' ? (p > 0 ? 1 : 0) : al);
    }
    const s = 1 - smooth((b * rate) / 0.3); if (style === 'focus') this.soft = Math.max(this.soft, 0.17 * s); else if (style === 'gather' || style === 'wash' || style === 'near') this.soft = Math.max(this.soft, 0.08 * s);
  }
  /** How words go when their line is over; `e` = 0..1. */
  exit(style: Exit, e: number, order: number) {
    if (e <= 0) return; const p = clamp(e * 1.35 - order * 0.35), k = p * p, s = this.s.side, em = this.U / this.em; if (this.still) { this.alpha *= 1 - smooth(p); return; } let al = 1 - smooth(p * 1.15);
    switch (style) {
      case 'depth': this.oz -= 6 * k; this.soft += 0.1 * p; break; case 'past': this.oz += 7 * k; this.soft += 0.14 * p; al = 1 - smooth(p * 1.3); break; case 'glide': this.ox -= s * 0.28 * em * k; this.soft += 0.05 * p; break; case 'sink': this.oy += 0.16 * em * k; this.rz += s * 0.05 * k * (order - 0.5); break; case 'lift': this.oy -= 0.15 * em * k; break;
      case 'dust': case 'melt': case 'blow': break; case 'wash': this.oy += 0.1 * em * k; for (let i = 0; i < this.n; i++) this.add(i, Q.dy, this.r(i, 9) * 0.7 * k); this.soft += 0.07 * p; break; case 'fold': this.rx -= 1.5 * k; break; case 'cut': al = p > 0.12 ? 0 : 1; break;
    }
    if (style === 'blow') for (let i = 0; i < this.n; i++) { const q = clamp(p * 1.6 - this.u(i) * 0.6); this.add(i, Q.dx, this.dir * q * q * (1.6 + this.r(i, 3))); this.add(i, Q.dy, -q * q * (0.3 + this.r(i, 4) * 0.7)); this.add(i, Q.rz, (this.r(i, 5) - 0.3) * q * 1.3); this.mul(i, Q.al, 1 - smooth(q * 1.2)); }
    else if (style === 'dust') al = this.c.big ? 1 - smooth((p - 0.7) / 0.3) : 1 - smooth(p * 1.15); else if (style === 'melt') { this.oy += 0.5 * k; this.soft += 0.12 * p; for (let i = 0; i < this.n; i++) this.mul(i, Q.sy, 1 + k * 0.8); }
    this.alpha *= al;
  }
}
