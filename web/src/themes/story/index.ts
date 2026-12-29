/**
 * Story: every word acts out what it means, in a world made for this one song.
 * compose.ts sets each line like a title card, acts.ts holds the performances, world.ts the places, gl.ts and shaders.ts draw.
 * To review by hand: ?opts=act:fall makes the leading word of every line perform `fall`, act:none silences them all, neg:1 holds
 * them back, world:sea picks the place.
 */
import type { Env, Frame, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { clamp, lerp, smooth } from '../../core/anim';
import { rgb } from '../../core/color';
import { read, type Act } from '../../core/meaning';
import { ACTS, HELD } from './acts';
import { Actor, mixc, push, Q, type Palette, type RGBf } from './actor';
import { Composer, unitOf, type Cast, type Scene } from './compose';
import { Rig, type View } from './gl';
import { Tile, Type } from './type';
import { World } from './world';

const f3 = (c: string): RGBf => { const [r, g, b] = rgb(c); return [r / 255, g / 255, b / 255]; };
/** Acts whose own first moment is the entrance get it at once; the rest come on a breath early. */
const EARLY = 0.05;

class Story implements ThemeInstance {
  private rig: Rig; private type: Type; private comp: Composer | null = null; private world: World | null = null; private song: Song | null = null; private k = new Actor(); private pal!: Palette; private push = push(); private view: View = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, d: 1500 };
  constructor(host: HTMLElement, private env: Env) { this.rig = new Rig(host, env); this.type = new Type(env); this.restyle(); }
  setSong(song: Song | null) {
    this.song = song; this.comp = null; this.world = null; if (!song) return; const r = read(song), o = this.env.opts;
    this.comp = new Composer(this.env, this.type, song, r, o.act && o.act !== 'none' ? (o.act as Act) : null, !!o.neg, o.act === 'none'); this.world = new World(this.env, song, r, o.world); this.tint();
  }
  restyle() { this.rig.size(); this.rig.forget(); this.type.clear(); this.comp?.clear(); this.tint(); }
  private tint() { const C = this.env.colors, w = this.world; this.pal = { text: f3(C.text), bright: f3(C.bright), accent: f3(C.accent), light: f3(C.accent), deep: f3(C.bg), rimA: f3(C.rimA), rimB: f3(C.rimB), grey: [0.5, 0.52, 0.56] }; if (w) { w.tint(this.pal); this.pal.light = w.light; } }

  frame(f: Frame) {
    const { rig, env, comp, world, view } = this, U = unitOf(env), p = this.push; rig.begin(view); Object.assign(p, ZERO);
    if (comp && world && this.song) {
      const li = Math.min(f.cur.line, this.song.lines.length - 1); let now: Scene | null = null;
      for (let i = Math.max(0, li - 2); i <= Math.min(li + 1, this.song.lines.length - 1); i++) { const [, gone] = comp.leaveAt(i); if (i < li && f.t >= gone) continue; if (i > li && this.song.lines[i].start - f.t > EARLY) continue; const s = comp.scene(i); if (i <= li) now = s; if (f.t < s.gone) this.scene(s, f, U); }
      world.frame(rig, f, p, comp, now, view, U);
      // Paint words shortly before they are due, one a frame: the rest of this line first, then the next.
      for (let i = Math.max(0, li); i <= Math.min(li + 1, this.song.lines.length - 1) && rig.spare; i++) for (const c of comp.scene(i).casts) { if (!rig.spare) break; if (f.t < c.w.start) this.prints(c); }
    } else { view.x = view.y = view.z = view.rx = view.ry = view.rz = 0; view.d = U * 1.1; }
    rig.end();
  }
  private prints(c: Cast) { const act = c.quiet ? null : c.g.act; const p = this.rig.print(c.face, c.em * (act === 'big' || act === 'grow' || act === 'near' || act === 'loud' ? 1.25 : 1), !!act || c.big > 0); if (act && this.rig.spare) this.rig.ghost(c.face, c.em); return p; }
  private scene(s: Scene, f: Frame, U: number) {
    const { rig, env, k, pal } = this, p = this.push, t = f.t, e = clamp((t - s.leave) / Math.max(0.05, s.gone - s.leave)), n = s.casts.length; k.rig = rig; k.env = env; k.pal = pal; k.U = U; k.hair = Math.max(0.8, U / 1300); k.f = f; k.push = p; k.s = s; k.still = env.reduceMotion; k.orb = this.world?.orb ?? ''; k.dens = (env.preview ? 0.4 : 1) * (env.reduceMotion ? 0.35 : 1);
    const shX = p.sx, shY = p.sy; let nx = 0, ny = 0;
    // The frame follows the words as they come, so half a line never hangs in a corner; it is at rest once all are here.
    let ox = 0, oy = 0; if (n > 1 && !env.reduceMotion) { let x = s.mx[0], y = s.my[0]; for (let i = 1; i < n; i++) { const q = smooth((t - s.casts[i].w.start + 0.12) / 0.62); if (q <= 0) break; x += (s.mx[i] - s.mx[i - 1]) * q; y += (s.my[i] - s.my[i - 1]) * q; } ox = (s.mx[n - 1] - x) * 0.62; oy = (s.my[n - 1] - y) * 0.55; const mx = env.w * 0.05, my = env.h * 0.08, loX = -env.w / 2 + mx - s.x0, hiX = env.w / 2 - mx - s.x1, loY = -env.h / 2 + my - s.y0, hiY = env.h / 2 - my - s.y1; ox = loX <= hiX ? clamp(ox, loX, hiX) : 0; oy = loY <= hiY ? clamp(oy, loY, hiY) : 0; } for (const c of s.casts) { c.x = c.hx + ox; c.y = c.hy + oy; }
    for (let ci = 0; ci < n; ci++) {
      const c = s.casts[ci], w = c.w, act = c.quiet ? null : c.g.act, play = act ? ACTS[act] : null, a0 = t - w.start; if (a0 < (play?.own ? 0 : -EARLY)) continue;
      k.meet(c); const neg = !!play && c.g.neg; k.neg = neg; k.t = t; k.a = Math.max(0, a0); k.d = w.end - w.start; k.hold = Math.max(0.3, s.leave - w.start); k.rate = clamp(1.05 / k.hold, 1, 2.4) * lerp(0.95, 1.08, s.energy); k.out = e; k.q = c.g.q || 0.8; k.amt = 1;
      const wp = rig.words.next(); wp.face = c.face; wp.print = this.prints(c); k.w = wp; k.print = wp.print; wp.t = t; wp.seed = (c.seed % 97) / 97; wp.piv = play?.piv ?? (play ? -c.face.mid : 0);
      const still = env.reduceMotion, b = a0 + EARLY; let blur = false;
      const pose = (a: number, at: number) => { k.rest(); k.a = Math.max(0, a); if (neg) { k.enter(s.enter, at + EARLY, c.big); if (play!.n) play!.n(k, k.a); else if (play!.p) { const g = 0.4 * holdBack(k.a); this.still(k, play!.p, Math.min(k.a, 0.45), g); } } else if (play && !still) { if (!play.own) k.enter(s.enter, at + EARLY, c.big); play.p?.(k, k.a); } else { k.enter(s.enter, at + EARLY, c.big); if (c.big && !still && !c.face.solid) { const o = 0.045 * smooth(k.a / Math.max(1.2, k.hold)) * (s.seed % 2 ? 1 : -0.6); for (let i = 0; i < k.n; i++) k.add(i, Q.dx, (k.x(i) - k.cx) * o); } } };
      const moving = k.a < 1.4 || e > 0; if (!still && moving && !c.face.ribbon) { pose(a0 - 0.012, b - EARLY - 0.012); k.mark(); blur = true; } pose(a0, a0); if (neg) k.amt = holdBack(k.a);
      const ex = act ? (s.exit === 'wash' && act === 'fall' ? 'sink' : s.exit) : s.exit; k.exit(ex, e, n > 1 ? ci / (n - 1) : 0.5);
      const em = c.em; wp.px = k.cx; wp.py = -c.face.mid; const dx = k.ox * em, dy = k.oy * em, mx = k.cx * em, my = -c.face.mid * em;
      wp.x = c.x + mx + dx + (play ? 0 : shX); wp.y = c.y + my + dy + (play ? 0 : shY); wp.z = c.z + k.oz * em; wp.s = em * k.os; wp.rx = k.rx; wp.ry = k.ry; wp.rz = c.rot + k.rz; wp.soft = k.soft;
      const hot = 1 - smooth((t - c.until) / 0.3); if (play) wp.ink(pal.bright, k.alpha); else { const base = c.big ? pal.bright : mixc(pal.text, pal.bright, 0.12 + 0.88 * hot); wp.ink(c.tint ? mixc(base, k.tintOf(), 0.75) : base, k.alpha); }
      k.write(blur);
      if (s.exit === 'dust' && e > 0 && c.big) { wp.clip = 4; wp.k[0] = smooth(e * 1.1); wp.k[1] = 1.1; wp.k[2] = k.dir; wp.b[3] = 1; wp.swc.set(pal.light); k.shed('body', 160, 3).burst(t, 0.5, 1.1, s.leave, s.gone).go(em * 0.9, 0.7, k.dir > 0 ? -0.5 : Math.PI + 0.5, 1.2).pull(k.dir * em * 0.9, -em * 0.4, 1).wander(em * 0.12, 3).size(1, 3).ink(pal.text, 0.8, pal.light).look(Tile.Soft, 0.05, 0.7); }
      // Each time the chorus comes back its big words stand in a deeper glow of themselves.
      if (s.lift > 1.2 && c.big && !still && !c.g.neg) for (let j = 1; j <= (s.lift > 1.6 ? 3 : 2); j++) { const o = k.twin(1), a = smooth((k.a - 0.18 - j * 0.09) / 0.3); o.line = 1; o.z -= j * 0.42 * em; o.y -= j * 0.03 * em; o.ink(pal.light, (0.34 - j * 0.08) * a * k.alpha * (0.75 + 0.5 * f.beat.pulse)); }
      if (!play && c.big && !still) this.speak(k, s, c, f);
      if (play) { const g = c.g, key = !g.key || g.key === c, all = g.casts.length > 1 && g.row; k.key = key; k.gx = key && all ? g.cx + ox + k.ox * em : wp.x; const wide = k.wide; if (key && all) k.wide = k.span; if (!key) k.push = IDLE; if (still) this.quietShow(k, act!); else if (!neg || HELD.has(act!)) play.s?.(k, k.a); k.push = p; k.wide = wide; nx = p.sx; ny = p.sy; }
    }
    p.sx = nx; p.sy = ny;
  }
  /** The leading word of a line with nothing to act out: it is lit as it is sung, in one of a few quiet ways. */
  private speak(k: Actor, s: Scene, c: Cast, f: Frame) {
    const { pal } = this, w = k.w, a = k.a, d = clamp(k.d, 0.25, 1.6), live = 1 - smooth((a - d - 0.5) / 1.2), g = smooth(a / 0.35) * (1 - k.out), kind = s.seed % 5, em = c.em, L = pal.light;
    w.a[0] = 0.5 * g; w.ink2(mixc(pal.bright, L, 0.55)); k.gx = w.x; k.key = true;
    if (kind !== 3) { const q = a / d * 1.25 - 0.18; w.sw[0] = k.dir > 0 ? q : 1 - q; w.sw[1] = 0.16; w.sw[2] = -0.18; w.sw[3] = 1.5 * live * (a < d * 1.3 ? 1 : 0); w.swc.set(mixc(L, pal.bright, 0.35)); }
    k.halo(L, (0.2 + 0.5 * live + 0.25 * f.beat.pulse * s.energy) * g, 0.34);
    if (kind === 1 || kind === 4) { // a rule drawn from the word out to the edge of the page
      const o = k.obj(5, 1), e = 1 - (1 - clamp((a - 0.1) / 1.1)) ** 3, far = s.side * k.env.w * 0.5, x0 = w.x + s.side * (k.wide / 2 + 0.28) * em, len = Math.max(0, (far - x0) * s.side) * 0.86 * e; if (len > 30) { o.x = x0 + s.side * len / 2; o.y = k.py(c.face.mid); o.z = w.z; o.box(len / 2, 6).ink(mixc(pal.text, L, 0.5), 0.75 * g).set(1.3 * k.hair, 0, 0, 1); const t = k.obj(0, 1); t.x = x0 + s.side * len; t.y = o.y; t.box(em * 0.16).ink(L, 0.9 * live * g); }
    } else if (kind === 2) { for (let j = 1; j <= 3; j++) { const o = k.twin(1); o.line = 1; o.z -= em * 0.5 * j * smooth(a / 1.4); o.y -= em * 0.05 * j; o.ink(mixc(pal.text, L, 0.6), (0.34 - j * 0.08) * g * smooth(a / 0.7)); } }
    else if (kind === 0) k.shed('body', 26, 3).flow(k.t, 1.4, 2.6, c.w.start + 0.1, s.leave).go(em * 0.3, 0.6, -Math.PI / 2, 1.2).wander(em * 0.1, 1.6).size(1.6 * k.hair, 4 * k.hair).ink(L, 0.75 * g).look(Tile.Ember, 0.25, 0.6);
  }
  /** Reduced motion keeps what a word is made of and drops what it does. */
  private quietShow(k: Actor, act: Act) { const p = this.push, keep = { ...p }; ACTS[act].s?.(k, Math.max(1.2, k.a)); Object.assign(p, keep); }
  /** A pose blended part of the way in, over the word already standing there. */
  private still(k: Actor, f: NonNullable<(typeof ACTS)['fall']['p']>, a: number, g: number) { const P = k.P, n = k.n, base = SAVE; for (let i = 0; i < n * 12; i++) base[i] = P[i]; const al = k.alpha, so = k.soft, ox = k.ox, oy = k.oy, os = k.os; k.rest(); f(k, a); k.ease(g); for (let i = 0; i < n; i++) for (let j = 0; j < 12; j++) { const o = i * 12 + j; if (j === Q.al) P[o] = base[o]; else if (j === Q.s || j === Q.sx || j === Q.sy) P[o] *= base[o]; else P[o] += base[o]; } k.alpha = al; k.soft = so; k.ox += ox; k.oy += oy; k.os *= os; }
  destroy() { this.rig.destroy(); }
}
const ZERO = push(), IDLE = push(), SAVE = new Float64Array(96 * 12);
/** What was about to happen swells, hesitates, and is taken back. */
const holdBack = (a: number) => smooth(a / 0.34) * (1 - smooth((a - 0.5) / 0.55)) * 0.75;
export default { create: (h, e) => new Story(h, e) } satisfies ThemeModule;
