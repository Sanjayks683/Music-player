/**
 * Neon: every line is a sign bent from glass, hung on a dark wall over a wet street. The view travels along the wall from
 * sign to sign; each word strikes as it is sung. phrase.ts cuts the song into signs, sign.ts designs one, bend.ts makes the
 * tubes from the letters, shaders.ts lights them. Everything follows song time, so any jump lands on the right picture.
 */
import type { Env, Frame, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { clamp, lerp, noise, rng, smooth } from '../../core/anim';
import { fromHsl, rgb, toHsl, type RGB } from '../../core/color';
import { iconFor, type Icon } from '../../core/icons';
import { ICONS } from '../../core/icons/data';
import { read, type Reading } from '../../core/meaning';
import { bendIcon, bendWord, type Bent } from './bend';
import { Chores, FULL_V, PASS_V, Pane } from './kit';
import { unitAt, unitsOf, type Unit } from './phrase';
import { BACK_F, DOWN_F, EMIT_F, LEAN_F, METAL_F, NOISE_F, PIECE_V, POOL_F, STREET_F, TUBE_F, UP_F, WALLTEX_F, WALL_F } from './shaders';
import { assemble, LIGHTS, planMark, planSign, room, STRIDE, unitSize, type Parts, type Plan } from './sign';

interface Sign { u: Unit; plan: Plan; parts: Parts | null; buf: WebGLBuffer | null; vao: WebGLVertexArrayObject | null; used: number; /** the letter that will not stay lit, or -1 */ bad: number; gen: number }
const SETS: Record<string, [string, string]> = { emit: [PIECE_V, EMIT_F], tube: [PIECE_V, TUBE_F], metal: [PIECE_V, METAL_F], down: [PASS_V, DOWN_F], up: [PASS_V, UP_F], walltex: [PASS_V, WALLTEX_F], noise: [PASS_V, NOISE_F], pool: [PASS_V, POOL_F], lean: [PASS_V, LEAN_F], back: [FULL_V, BACK_F], wall: [FULL_V, WALL_F], street: [FULL_V, STREET_F] };
const UNITS = { uN: 0, uF: 1, uW: 2, uZ: 2, uA: 3 };
/** Pictures that make a handsome sign on their own. */
const MARKS = new Set('sun moon moon-stars star shooting-star sparkle planet lightning snowflake umbrella drop fire waves cloud-rain rainbow tree-palm island flower flower-tulip flower-lotus clover leaf cactus hourglass clock infinity eye heart heartbeat heart-break crown sword anchor boat sailboat rocket-launch airplane-tilt car train music-note music-notes microphone-stage headphones guitar vinyl-record bell key gem martini wine champagne beer-stein coffee ice-cream cherries bird butterfly cat fish rabbit feather ghost alien dice-five cards-three disco-ball balloon lamp lightbulb house lighthouse mountains smiley skull boot high-heel phone hand-heart peace yin-yang spiral'.split(' '));
const BROKEN = new Set<string>('break heartbreak death fade dark bleed pain ghost'.split(' '));
const h01 = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** How brightly a tube burns `t` seconds after the current reaches it: a weak catch, a dropout, a shiver, a surge, then steady. Only the tube itself flickers; its light on the wall just rises, so the room never flashes. */
function strike(t: number, seed: number, quick: boolean) {
  if (t <= 0) return 0; if (quick) return Math.min(1, t / 0.035) * (1 + 0.5 * Math.exp(-t / 0.13));
  const a = 0.035 + 0.03 * h01(seed), b = a + 0.035 + 0.03 * h01(seed + 1), c = b + 0.03 + 0.025 * h01(seed + 2), d = c + 0.025 + 0.035 * h01(seed + 3);
  return t < a ? 0.5 : t < b ? 0.2 : t < c ? 0.78 : t < d ? 0.52 : 1 + 0.6 * Math.exp(-(t - d) / 0.2);
}
/** And how it goes out: one dip, a last try, a fade. */
function die(t: number, seed: number) { if (t <= 0) return 1; const o = 0.09 * h01(seed + 5); t -= o; return t <= 0 ? 1 : t < 0.05 ? 0.3 : t < 0.1 ? 0.72 : 0.72 * Math.exp(-(t - 0.1) / 0.085); }
const glide = (p: number) => { p = clamp(p); return 1 - (1 - p ** 1.6) ** 3.2; };

class Neon implements ThemeInstance {
  private pane: Pane; private song: Song | null = null; private r: Reading | null = null; private units: Unit[] = []; private looks: string[] = []; private signs = new Map<number, Sign>(); private bent = new Map<string, Bent>(); private chores = new Chores(); private hues: number[][] = [[1, 0, 0.4], [0, 0.8, 1]]; private L = new Float32Array(LIGHTS * 4); private tick = 0; private gen = 0; private markIcon!: Icon; private wall = 0; private pos: [number, number][] = []; private idle: Unit;
  constructor(host: HTMLElement, private env: Env) { this.idle = { i: 0, line: -1, words: [], rtl: false, start: -1e9, end: 1e9, arrive: -1e9, leave: 1e9, seed: 5 }; this.pane = new Pane(host, env, 'neon', true); this.pane.core.compile(SETS, UNITS); this.gen = this.pane.core.gen; this.setSong(null); }

  setSong(s: Song | null) { this.song = s; this.r = s ? read(s) : null; this.plan(); }
  restyle() { this.pane.size(); this.bent.clear(); this.plan(); }
  private plan() {
    this.chores.clear(); this.drop(); this.looks = []; const { env, song, r } = this; this.units = song && song.lines.length ? unitsOf(song, env, env.h > env.w ? 18 : 21, 0.4) : [this.idle];
    // Where each sign hangs. The street runs sideways; now and then the next sign is a floor up or down, and the rest of a long line always hangs just below its beginning.
    const q = rng((r?.seed ?? 3) ^ 0x51ed), way = this.units[0]?.rtl ? -1 : 1; let x = 0, y = 0; this.pos = this.units.map((u, i) => { if (i) { const tall = env.h > env.w, z = q(); if (u.words.length && u.line === this.units[i - 1].line) y += env.h * 0.84; else if (z < (tall ? 0.7 : 0.26)) y += (q() < 0.5 ? -1 : 1) * env.h * 0.86; else x += way * env.w * 1.02; } return [x, y]; });
    this.wall = Math.floor((r?.seed ?? 0) / 13) % 3; this.colours(); this.markIcon = this.pickIcon();
  }
  private colours() {
    const C = this.env.colors, seed = this.r?.seed ?? 0, base = [C.rimA, C.rimB, C.accent].map(c => { const [h, s, l] = toHsl(rgb(c)); return s < 0.3 ? ([h, s * 0.8, 0.86] as RGB) : ([h, 1, clamp(l, 0.52, 0.6)] as RGB); }), pairs = [[0, 1], [1, 0], [2, 1], [1, 2]][seed % 4]; let a = base[pairs[0]], b = base[pairs[1]];
    const far = Math.abs(((a[0] - b[0] + 540) % 360) - 180); if (a[1] >= 0.3 && far < 32) b = [a[0] + (b[0] >= a[0] ? 46 : -46), 1, 0.58]; if (a[1] < 0.3 && b[1] < 0.3) b = [38, 0.55, 0.72];
    // Pure blue and violet look weak beside the rest at the same strength.
    const out = (c: RGB) => { const d = Math.abs(((c[0] - 245 + 540) % 360) - 180); return fromHsl([c[0], c[1], c[2] + (d < 40 && c[1] > 0.3 ? 0.08 * (1 - d / 40) : 0)]).map(v => v / 255); }; this.hues = [out(a), out(b)];
  }
  private colour = (hue: 0 | 1, tint: string | null) => { if (!tint) return this.hues[hue]; const [h, s, l] = toHsl(rgb(tint)); return fromHsl([h, Math.min(1, s * 1.15), clamp(l, 0.55, 0.85)]).map(v => v / 255); };
  /** The song's own picture for the quiet signs: whatever it sings about most. */
  private pickIcon(): Icon {
    const n = new Map<string, { i: Icon; k: number }>(); this.r?.cues.forEach(c => { const i = c && !c.negated ? c.icon : null; if (i && MARKS.has(i.id)) { const e = n.get(i.id) ?? { i, k: 0 }; e.k += c!.strength; n.set(i.id, e); } }); const top = [...n.values()].sort((a, b) => b.k - a.k)[0]; if (top) return top.i; 
    const d = ICONS.find(x => x[0] === 'music-note') ?? ICONS[0]; return { id: d[0], d: d[1] };
  }

  private sign(i: number): Sign {
    let s = this.signs.get(i); if (s) return s; const u = this.units[i]; let plan: Plan;
    if (u.words.length) { for (let k = this.looks.length; k < i; k++) this.looks[k] ??= ''; const p = planSign(this.env, u, this.r!, this.looks[i - 1] ?? ''); this.looks[i] = p.look; plan = p.plan; } else plan = planMark(this.env, u, this.markIcon);
    // In a sad song, or on a word that breaks, one letter will not stay lit.
    const sad = (this.r?.valence ?? 0) < -0.12 || (u.line >= 0 && (this.r?.lines[u.line]?.valence ?? 0) < -0.35), q = rng(u.seed + 99), odd = q(), long = plan.cells.filter(c => !c.icon && c.n > 2), hurt = long.find(c => { const k = this.r?.cues[c.w!.gi]; return !!k && !k.negated && BROKEN.has(k.act); }), c = hurt ?? (long.length && plan.ids > 6 && (sad ? odd < 0.62 : odd < 0.06) ? long[Math.floor(q() * long.length)] : null), bad = c ? c.id + Math.floor(q() * c.n) : -1;
    this.signs.set(i, (s = { u, plan, parts: null, buf: null, vao: null, used: this.tick, bad, gen: this.gen })); return s;
  }
  /** Small words need fewer bends to look round. */
  private tol(c: Plan['cells'][number]) { const q = c.em * this.env.dpr; return q > 260 ? 0.0012 : q > 150 ? 0.002 : q > 80 ? 0.0032 : 0.005; }
  private key(c: Plan['cells'][number]) { return `${this.tol(c)}${c.icon ? `#${c.icon.id}` : `${c.font}|${c.text}`}`; }
  /** Line up the glass a sign still needs. */
  private order(s: Sign) { for (const c of s.plan.cells) { const k = this.key(c); if (!this.bent.has(k) && !this.chores.has(k)) { const self = this; this.chores.add(k, (function* () { const b = yield* c.icon ? bendIcon(c.icon, self.tol(c)) : bendWord(c.text, c.font, self.tol(c)); self.bent.set(k, b); })()); } } }
  private ready(s: Sign, now: boolean): boolean {
    if (s.vao && s.gen === this.gen) return true; this.order(s); const { gl } = this.pane; for (const c of s.plan.cells) { const k = this.key(c); if (!this.bent.has(k)) { if (!now) return false; this.chores.finish(k); } }
    if (!s.parts) { s.parts = assemble(s.plan, s.plan.cells.map(c => this.bent.get(this.key(c))!), this.colour, this.env); if (!now) return false; }
    const v = gl.createVertexArray()!, b = gl.createBuffer()!; gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, this.pane.core.quadB); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, s.parts.data, gl.STATIC_DRAW); for (let i = 1; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); s.vao = v; s.buf = b; s.gen = this.gen; return true;
  }
  private drop(keep?: (s: Sign) => boolean) { const gl = this.pane.gl; for (const [k, s] of this.signs) if (!keep?.(s)) { if (s.vao && s.gen === this.gen) { gl.deleteVertexArray(s.vao); gl.deleteBuffer(s.buf); } this.signs.delete(k); } }

  /** Fill the light table for one sign: [brightness, how far along the tube is lit, how white, share of light on the wall]. */
  private light(s: Sign, f: Frame) {
    const { L, env } = this, { u, plan } = s, t = f.t, still = env.reduceMotion, b = f.beat, E = u.line >= 0 ? this.r?.lines[u.line]?.energy ?? 0.5 : 0.4, pump = still ? 1 : 1 + (0.05 + 0.09 * E) * b.pulse * (0.4 + 0.6 * b.level), swell = still ? 1 : 1 + 0.16 * b.bass, out = t - u.leave; L.fill(0);
    const put = (id: number, on: number, front: number, hot: number, wall: number) => { if (id >= LIGHTS) return; const o = id * 4; L[o] = on; L[o + 1] = front; L[o + 2] = hot; L[o + 3] = wall; }, gone = (id: number) => (still ? 1 - smooth(out / 0.2) : die(out, id * 3.7 + u.seed % 97)), sink = 1 - smooth(out / 0.45);
    if (!u.words.length) { const come = t - Math.max(u.arrive + 0.45, u.arrive > -1e8 ? u.arrive + 0.45 : -1e9), k = come > 1e8 ? 1 : strike(come, 3, still), br = still ? 0.8 : 0.72 + 0.14 * Math.sin(f.now * 1.3) + 0.2 * b.pulse, fade = u.leave < 1e8 ? 1 - smooth((t - u.leave + 0.1) / 0.45) : 1; for (const c of plan.cells) put(c.id, k * br * fade, 2, 0.35, k * br * 0.8 * fade); for (const d of plan.decos) { const p = still ? 0.6 : ((d.at * 2 - f.now * 0.42) % 1 + 1) % 1, v = 0.14 + 0.86 * smooth((p - 0.35) / 0.5) * smooth((1 - p) / 0.12), c = strike(come - d.at * 0.5, d.id, true); put(d.id, v * c * fade, 2, 0.2 * v, v * c * fade * 0.7); } return; }
    const first = u.words[0].start;
    for (const c of plan.cells) {
      const w = c.w!, dur = Math.max(0.08, w.end - w.start), quick = still || dur < 0.24, run = Math.min(dur * 0.6, 0.06 * c.n, 0.42), now = 1 - smooth((t - Math.max(w.end, w.start + 0.32)) / 0.4), hot = t < w.start ? 0 : now;
      for (let i = 0; i < c.n; i++) {
        const id = c.id + i, at = w.start - 0.02 + (c.icon ? 0 : (i / c.n) * run), a = t - at; if (a <= 0) continue; let on = strike(a, id * 1.7 + (u.seed % 31), quick);
        const hum = still ? 1 : 1 + 0.018 * Math.sin(f.now * 47 + id) * Math.sin(f.now * 5.3 + id * 2.1), rest = lerp(0.84, 1.16, hot); on *= rest * hum * pump; let wall = smooth(a / 0.16) * lerp(0.7, 1.15, hot) * swell, k = clamp(0.38 + 0.62 * hot + (on > 1.3 ? 0.3 : 0));
        if (id === s.bad && t > w.end + 0.25) { const n = still ? -1 : noise(t * 1.7 + u.seed % 50, 4.2), z = still ? 0.34 : n > 0.16 ? 0.95 : n > 0.04 ? 0.2 + 0.5 * h01(Math.floor(t * 11)) : 0.2 + 0.1 * h01(Math.floor(t * 7)); on *= z; wall *= 0.25; k *= z; }
        const g = gone(id); put(id, on * g, 2, k * g, wall * sink);
      }
    }
    const lead = Math.max(...plan.cells.map(c => (c.w ? c.w.start : 0)));
    for (const d of plan.decos) {
      const g = gone(d.id), early = Math.max(first - 0.7, u.arrive + 0.22), at = d.kind === 'frame' || d.kind === 'bar' ? early : d.kind === 'arrow' ? early + 0.05 + d.at * 0.6 : d.kind === 'under' ? lead + 0.12 + d.at * 0.5 : lead + 0.1 + d.at * 0.12, a = t - at; if (a <= 0) continue; const len = d.kind === 'frame' ? 0.75 : d.kind === 'under' ? 0.5 : d.kind === 'arrow' && !d.at ? 0.6 : 0.12, front = still ? 2 : (a / len) * 1.06, br = d.kind === 'spark' && !still ? 0.55 + 0.45 * b.pulse : 0.82;
      put(d.id, br * (still ? 1 : 1 + 0.4 * Math.exp(-Math.max(0, a - len) / 0.2)) * pump * g, front, 0.3, br * smooth(a / 0.3) * swell * sink * 0.75);
    }
  }

  frame(f: Frame) {
    const { pane, env, units } = this, { gl, core } = pane; if (core.lost) return; if (core.gen !== this.gen) { this.gen = core.gen; core.compile(SETS, UNITS); } this.tick++;
    const li = clamp(unitAt(units, f.t), 0, units.length - 1), still = env.reduceMotion, W = env.w, H = env.h, U = unitSize(env), tall = H > W;
    // The view glides from sign to sign.
    const span = (i: number) => Math.min(0.72, Math.max(0.3, (units[i].leave - units[i].arrive) * 0.6)); let cx = this.pos[Math.max(0, li - 2)][0], cy = this.pos[Math.max(0, li - 2)][1]; for (let i = Math.max(1, li - 1); i <= li; i++) { const p = still ? (f.t >= units[i].arrive ? 1 : 0) : glide((f.t - units[i].arrive) / span(i)); cx += (this.pos[i][0] - this.pos[i - 1][0]) * p; cy += (this.pos[i][1] - this.pos[i - 1][1]) * p; }
    const see: Sign[] = []; for (let i = Math.max(0, li - 1); i <= li; i++) if (i === li || Math.abs(this.pos[i][0] - cx) < W * 1.05 && Math.abs(this.pos[i][1] - cy) < H * 0.95 && f.t < units[i].leave + span(i + 1) + 0.05) { const s = this.sign(i); s.used = this.tick; this.ready(s, true); see.push(s); }
    // Tilt and a slow drift: glass, light on the wall and the wall itself slide by different amounts.
    const d = still ? 0 : 1, tx = env.tilt.x + d * 0.22 * Math.sin(f.now * 0.23), ty = env.tilt.y + d * 0.18 * Math.sin(f.now * 0.31 + 1), k = U * 0.0125, gx = tx * k, gy = ty * k * 0.8, wx = -tx * k * 0.7, wy = -ty * k * 0.6 + U * 0.004, mid = room(env).y;
    const core4 = Math.max(24, Math.round(W / 4)), ch = Math.max(16, Math.round(H / 4)), half = (n: number, q: number) => Math.max(2, Math.ceil(n / 2 ** q)), A = core.target('A', core4, ch), lv = [1, 2, 3, 4].map(q => core.target(`B${q}`, half(core4, q), half(ch, q))), up = [0, 1, 2].map(q => core.target(`U${q}`, lv[q].w, lv[q].h));
    if (!core.store.has(`wall${this.wall}`)) this.paint('walltex', `wall${this.wall}`, 1024, this.wall); if (!core.store.has('noise')) this.paint('noise', 'noise', 256, 0);

    gl.enable(gl.BLEND); pane.to(A); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); const tables: Float32Array[] = [];
    see.forEach((s, i) => { this.light(s, f); tables[i] = (TAB[i] ??= new Float32Array(LIGHTS * 4)); tables[i].set(this.L); const e = core.use('emit'), o = this.pos[s.u.i] ?? [0, 0]; this.place(e, s, tables[i], W / 2 + o[0] - cx + gx, mid + o[1] - cy + gy, 1.5, 0, (W / core4) * 0.62); this.pieces(s, 0, s.parts!.glass); });
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); let src = A; lv.forEach(t => { const u = core.use('down'); pane.to(t); pane.bind(src.tex); gl.uniform2f(u.uE, 0.5 / t.w * 0.9, 0.5 / t.h * 0.9); pane.fill(); src = t; });
    for (let q = 2; q >= 0; q--) { const u = core.use('up'), lo = q === 2 ? lv[3] : up[q + 1]; pane.to(up[q]); pane.bind(lv[q].tex, lo.tex); gl.uniform2f(u.uE, 1.15 / lo.w, 1.15 / lo.h); gl.uniform2f(u.uM, [0.95, 0.9, 1][q], [0.8, 0.9, 1.15][q]); pane.fill(); }

    const pool = core.target('L', lv[0].w, lv[0].h, false), lean = core.target('G', lv[1].w, lv[1].h, false), back = core.target('W', Math.max(8, Math.ceil(pane.w / 2)), Math.max(8, Math.ceil(pane.h / 2)), false);
    core.use('pool'); pane.to(pool); pane.bind(up[0].tex, up[2].tex); pane.fill(); { const u = core.use('lean'); pane.to(lean); gl.uniform2f(u.uE, 0.028, (0.028 * W) / H); pane.fill(); }

    // Wall and street, then the hardware, then glass over it.
    const ground = tall ? 0.87 : 0.85, tile = 1 / (U * 0.66), wrap = (v: number) => v - Math.floor(v * tile) / tile, wallTex = core.store.get(`wall${this.wall}`)!, bass = still ? 0 : f.beat.bass; pane.to(back);
    { const u = core.use('wall'); pane.bind(pool.tex, lean.tex, wallTex); gl.uniform4f(u.uBox, 0, 0, 1, ground + 0.004); gl.uniform4f(u.uP, W, H, tile, ground); gl.uniform4f(u.uC, wrap(cx - tx * k * 0.5), wrap(cy - ty * k * 0.4), (gx - wx) / W, -(gy - wy) / H); gl.uniform4f(u.uK, 0.92 + 0.1 * bass, 0.13, 0, 0); pane.fill(); }
    { const u = core.use('street'); pane.bind(up[0].tex, up[2].tex, core.store.get('noise')!, A.tex); gl.uniform4f(u.uBox, 0, ground, 1, 1); gl.uniform4f(u.uP, W, H, 1 / U, ground); gl.uniform4f(u.uC, cx * 0.9 % (U * 40), 0, -gx * 1.6 / W, 0); gl.uniform4f(u.uK, 1.05 + 0.1 * bass, 0, tall ? 4.6 : 2.9, still ? 0 : f.now % 600); pane.fill(); }
    // Cable hangs on the wall, so it goes in with it.
    const la = -0.5 - tx * 0.35, lb = -0.86 - ty * 0.25, ll = Math.hypot(la, lb), at = (s: Sign) => { const o = this.pos[s.u.i] ?? [0, 0]; return [W / 2 + o[0] - cx, mid + o[1] - cy]; }; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); pane.bind(up[0].tex);
    see.forEach((s, i) => { const P = s.parts!; if (!P.wire[1]) return; const [X, Y] = at(s), u = core.use('metal'); gl.uniform4f(u.uK, la / ll, lb / ll, 1, 0); this.place(u, s, tables[i], X + wx * 0.6, Y + wy * 0.6, 1, 1, W / back.w * 0.6); this.pieces(s, P.wire[0], P.wire[1]); }); gl.disable(gl.BLEND);
    pane.to(null); gl.clear(gl.DEPTH_BUFFER_BIT); { const u = core.use('back'); pane.bind(back.tex); gl.uniform4f(u.uBox, 0, 0, 1, 1); gl.uniform4f(u.uP, pane.w, pane.h, 0, 0); pane.fill(); }
    gl.enable(gl.DEPTH_TEST); pane.bind(up[0].tex, null, back.tex, A.tex); see.forEach((s, i) => { const [X, Y] = at(s), u = core.use('tube'); gl.uniform4f(u.uK, la / ll, lb / ll, 1, 0); this.place(u, s, tables[i], X + gx, Y + gy, 1.8, 0, 0.75); this.pieces(s, 0, s.parts!.glass); }); gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); see.forEach((s, i) => { const P = s.parts!; if (!P.metal[1]) return; const [X, Y] = at(s), u = core.use('metal'); gl.uniform4f(u.uK, la / ll, lb / ll, 1, 0); this.place(u, s, tables[i], X + gx * 0.92, Y + gy * 0.92, 1, 1, 0.5); this.pieces(s, P.metal[0], P.metal[1]); });
    gl.disable(gl.BLEND); pane.show();
    // Bend the next signs' glass in the quiet moments.
    if (!f.seeked) { for (let i = li + 1; i <= Math.min(li + 2, units.length - 1); i++) { const s = this.sign(i); s.used = this.tick; this.order(s); if (!this.ready(s, false)) break; } this.chores.spend(env.preview ? 0.6 : 1.1); }
    if (this.tick % 120 === 0) { this.drop(s => this.tick - s.used < 200); if (this.bent.size > 600) this.bent.clear(); }
  }
  private place(u: Record<string, WebGLUniformLocation | null>, s: Sign, L: Float32Array, x: number, y: number, grow: number, extra: number, min: number) { const { gl } = this.pane, { env } = this; gl.uniform4f(u.uS, 2 / env.w, 2 / env.h, x, y); gl.uniform4f(u.uR, Math.cos(s.plan.rot), Math.sin(s.plan.rot), 1, 0); gl.uniform4f(u.uG, grow, extra, min, 0); gl.uniform4fv(u.uL, L); }
  private pieces(s: Sign, from: number, n: number) { if (!n) return; const { gl } = this.pane; gl.bindVertexArray(s.vao); gl.bindBuffer(gl.ARRAY_BUFFER, s.buf); for (let i = 0; i < 3; i++) gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, STRIDE * 4, from * STRIDE * 4 + i * 16); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
  /** Paint a tileable texture once and keep it for as long as the context lives. */
  private paint(prog: string, key: string, size: number, kind: number) {
    const { gl, core } = this.pane, t = gl.createTexture()!, fb = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, size, size); gl.disable(gl.BLEND); const u = core.use(prog); if (u.uKind) gl.uniform1f(u.uKind, kind); this.pane.fill(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); core.store.set(key, t);
  }
  destroy() { this.chores.clear(); this.drop(); this.pane.destroy(); }
}
const TAB: Float32Array[] = [];
export default { create: (h, e) => new Neon(h, e) } satisfies ThemeModule;
