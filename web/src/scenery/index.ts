/** Scenery: a quiet layer between the cover and the words that acts out what is being sung, whatever the lyric style.
 *  score.ts writes the whole song's weather down in advance, acts.ts says what each word brings, shaders.ts draws it. */
import { approach, clamp, rng } from '../core/anim';
import { mix, rgb } from '../core/color';
import type { Env, Frame, Song } from '../core/types';
import { GL, hostCanvas, Prog } from '../covers/_shared/gl';
import { CHANNELS, type Ch, type Ev } from './acts';
import { gestureAt } from './gesture';
import { compose, sample, type Happening, type Score } from './score';
import { AIR, AIR_FS, AIR_VS, GROUND_FS, GROUND_VS, K, LIFT_FS, S, SPRITE_FS, SPRITE_VS } from './shaders';

/** A push on the whole lyric layer, applied with CSS translate/rotate/scale so any style reacts. */
export interface Gesture { x: number; y: number; rot: number; scale: number; alpha: number }
export interface SceneryInstance { setSong(s: Song | null): void; restyle(): void; frame(f: Frame): Gesture | null; destroy(): void }

/** Colour, how solid it is (0 = pure light), how much of the song's own colour goes in. */
type Dye = [string, number, number?];
interface Spec { ch: Ch; kind: number; shape: number; /** particles at full strength */ n: number; /** seconds a particle remembers its birth */ life?: number; a?: [number, number, number, number]; c: [Dye, Dye?, Dye?]; swatch?: boolean }
const CAP = 3000, CAP_PREVIEW = 600, IX = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Ch, number>;
const mote = (ch: Ch, a: [number, number, number, number], n: number, c: Dye, d?: Dye): Spec => ({ ch, kind: K.mote, shape: S.stroke, n, a, c: [c, d ?? c] });
/** Back to front. 'sea' and 'ridge' mark where the ground is drawn. */
const ORDER: (Spec | 'sea' | 'ridge')[] = [
  { ch: 'star', kind: K.star, shape: S.star, n: 420, c: [['#ffffff', 0.2], ['#a9c1ff', 0.2, 0.2]] },
  { ch: 'moon', kind: K.moon, shape: S.moon, n: 1, a: [1, 0.6, 0, 0], c: [['#f4f1e6', 0.95, 0.06]] },
  { ch: 'bokeh', kind: K.bokeh, shape: S.bokeh, n: 26, c: [['#ffb27a', 0.1, 0.45], ['#ff8d9c', 0.1, 0.45], ['#9db8ff', 0.1, 0.45]], swatch: true },
  'ridge',
  { ch: 'city', kind: K.tower, shape: S.rect, n: 22, c: [['#8fa3c8', 0.9, 0.2]] },
  { ch: 'city', kind: K.city, shape: S.rect, n: 440, c: [['#ffcf8a', 0.7, 0.1], ['#dfe9ff', 0.7, 0.1], ['#ff9f5c', 0.7, 0.2]] },
  { ch: 'home', kind: K.house, shape: S.house, n: 8, c: [['#ffb764', 1, 0.08]] },
  { ch: 'lane', kind: K.lane, shape: S.rect, n: 45, c: [['#f3ead2', 0.5, 0.1], ['#ffc46b', 0.3], ['#ff5b4a', 0.3]] },
  'sea',
  { ch: 'boat', kind: K.boat, shape: S.boat, n: 1, c: [['#ffd9a0', 1, 0.05]] },
  { ch: 'frost', kind: K.frost, shape: S.frost, n: 150, c: [['#d9efff', 0.3, 0.1]] },
  { ch: 'tear', kind: K.tear, shape: S.drop, n: 26, c: [['#cfe2f5', 0.3, 0.15]] },
  { ch: 'rain', kind: K.rain, shape: S.line, n: 900, life: 1.4, c: [['#b9cce0', 0.35, 0.18]] },
  { ch: 'rain', kind: K.splash, shape: S.splash, n: 170, life: 1.4, c: [['#c4d6e8', 0.35, 0.15]] },
  { ch: 'snow', kind: K.snow, shape: S.disc, n: 640, c: [['#f2f7ff', 0.7, 0.06]] },
  { ch: 'dust', kind: K.dust, shape: S.stroke, n: 300, c: [['#d8c3a0', 0.35, 0.3]] },
  { ch: 'dust', kind: K.breeze, shape: S.beam, n: 484, c: [['#dfe6ee', 0.35, 0.3]] },
  { ch: 'ash', kind: K.mote, shape: S.disc, n: 190, a: [5, 0, 0, 0], c: [['#a5a7ad', 0.6, 0.08]] },
  { ch: 'ember', kind: K.ember, shape: S.glow, n: 300, life: 4.2, c: [['#ffe2a0', 0.2], ['#ff8a2a', 0.2], ['#b3200c', 0.25]] },
  { ch: 'gold', kind: K.gold, shape: S.star, n: 460, c: [['#ffcf6a', 0.3], ['#fff0c4', 0.3]] },
  { ch: 'glint', kind: K.glint, shape: S.star, n: 48, c: [['#ffffff', 0.28], ['#bcd7ff', 0.28, 0.3]] },
  { ch: 'fly', kind: K.fly, shape: S.glow, n: 58, c: [['#ffd98a', 0.24, 0.15], ['#d8ff9c', 0.24, 0.2]] },
  { ch: 'bubble', kind: K.bubble, shape: S.bubble, n: 128, life: 5.1, a: [12, 1, 0, 0.75], c: [['#c8e8ff', 0.28, 0.15]] },
  { ch: 'fizz', kind: K.bubble, shape: S.glow, n: 190, life: 3.7, a: [11, 1.3, 17, 0.95], c: [['#ffdf9a', 0.25, 0.15]] },
  { ch: 'motes', kind: K.mote, shape: S.glow, n: 110, a: [6, 0, 0, 0], c: [['#ffdf9c', 0.22, 0.2]] },
  mote('lift', [0, 0, 0, 0], 250, ['#fff1d2', 0.25, 0.3]), mote('sink', [1, 0, 0, 0], 270, ['#cfd9ea', 0.3, 0.3]), mote('swirl', [2, 1, 0, 0], 320, ['#e8ecff', 0.3, 0.45]), mote('warp', [3, 0, 0, 0], 260, ['#ffffff', 0.3, 0.3]), mote('draw', [4, 0, 0, 0], 240, ['#dfe6f5', 0.3, 0.35]),
  { ch: 'rush', kind: K.streak, shape: S.line, n: 130, life: 1.5, a: [1, 0, 0, 0], c: [['#eef3ff', 0.3, 0.35]] }, { ch: 'back', kind: K.streak, shape: S.line, n: 130, life: 1.5, a: [-1, 0, 0, 0], c: [['#eef3ff', 0.3, 0.35]] },
  { ch: 'petal', kind: K.petal, shape: S.petal, n: 96, a: [62, 12.5, 46, 0], c: [['#ffc4d3', 0.94, 0.1], ['#ffe6ea', 0.94, 0.1], ['#f590ad', 0.94, 0.15]] },
  { ch: 'leaf', kind: K.petal, shape: S.leaf, n: 72, a: [78, 17, 66, 0], c: [['#d9822b', 0.95], ['#b8452a', 0.95], ['#93a34a', 0.95]] },
  { ch: 'paper', kind: K.confetti, shape: S.rect, n: 28, life: 9, a: [105, 19, 70, 0.22], c: [['#f3efe4', 0.95, 0.06], ['#e6e2d8', 0.95, 0.1], ['#fffdf6', 0.95]] },
  { ch: 'confetti', kind: K.confetti, shape: S.rect, n: 190, life: 8, a: [215, 7.6, 26, 1], c: [['#ff5d7a', 0.95, 0.3], ['#ffd257', 0.95, 0.15], ['#59c8ff', 0.95, 0.3]], swatch: true },
  { ch: 'butterfly', kind: K.butterfly, shape: S.butterfly, n: 16, c: [['#ff9d3c', 0.94, 0.14], ['#6f9dff', 0.94, 0.14]] },
  { ch: 'ticks', kind: K.ticks, shape: S.rect, n: 61, c: [['#7d828c', 0.5, 0.3], ['#ffffff', 0.5, 0.1]] },
];
interface EvSpec { of: Ev[]; kind: number; shape: number; /** pieces per event */ n: number; life: number; c: [Dye, Dye?, Dye?]; swatch?: boolean }
const EVENTS: EvSpec[] = [
  { of: ['shoot'], kind: K.shoot, shape: S.line, n: 1, life: 1.4, c: [['#f3f7ff', 0.38]] }, { of: ['plane'], kind: K.plane, shape: S.line, n: 4, life: 7, c: [['#e6eefb', 0.42, 0.18]] }, { of: ['flock'], kind: K.bird, shape: S.bird, n: 18, life: 6.8, c: [['#e2eaf6', 0.96, 0.35]] },
  { of: ['train'], kind: K.train, shape: S.rect, n: 88, life: 2.8, c: [['#ffd9a0', 0.7, 0.08], ['#ff9f5c', 0.7]] }, { of: ['car'], kind: K.car, shape: S.glow, n: 6, life: 3.4, c: [['#fff3dc', 0.3], ['#ff3a2e', 0.3]] },
  { of: ['shock', 'ripple', 'call', 'pool'], kind: K.ring, shape: S.band, n: 72, life: 2.7, c: [['#f2f5ff', 0.25, 0.35]] }, { of: ['crack'], kind: K.crack, shape: S.beam, n: 81, life: 2.7, c: [['#e6f1ff', 0.35, 0.1]] }, { of: ['shard'], kind: K.shard, shape: S.shard, n: 40, life: 3.3, c: [['#dcecff', 0.4, 0.15]] },
  { of: ['flash'], kind: K.bolt, shape: S.beam, n: 46, life: 0.75, c: [['#e9efff', 0.4]] }, { of: ['burst', 'ignite'], kind: K.burst, shape: S.glow, n: 64, life: 2.8, c: [['#fff0c4', 0.2], ['#ff9a35', 0.2], ['#a81d0b', 0.2]] },
  { of: ['pop'], kind: K.pop, shape: S.rect, n: 90, life: 4.6, c: [['#ff5d7a', 0.95, 0.3], ['#ffd257', 0.95, 0.15], ['#59c8ff', 0.95, 0.3]], swatch: true }, { of: ['slash', 'gleam'], kind: K.slash, shape: S.stroke, n: 1, life: 1.2, c: [['#ffffff', 0.35, 0.1]] },
];
const MEMORY: Partial<Record<Ch, number>> = {}; for (const s of ORDER) if (typeof s === 'object' && s.life) MEMORY[s.ch] = Math.max(MEMORY[s.ch] ?? 0, s.life);
const RING: Partial<Record<Ev, number>> = { shock: 0, ripple: 1, call: 2, pool: 3 };
const bump = (p: number) => (p < 0 ? 0 : (1 - Math.exp(-p * 42)) * Math.exp(-p * 7));

export function createScenery(host: HTMLElement, env: Env): SceneryInstance {
  try { return build(host, env); } catch (e) {
    console.warn('scenery unavailable:', e); host.textContent = ''; let sc: Score | null = null;
    return { setSong(s) { sc = s && compose(s, env, MEMORY); }, restyle() {}, frame: f => (sc && !env.reduceMotion ? gestureAt(sc.moves, f.t, env.h, env.opts.scenery === 'soft' ? 0.5 : 1) : null), destroy() { host.textContent = ''; } };
  }
}

function build(host: HTMLElement, env: Env): SceneryInstance {
  const canvas = hostCanvas(host), G = new GL(canvas, true), gl = G.gl, C = CHANNELS.length;
  let song: Song | null = null, score: Score | null = null, key = '', lost = false, dead = false, blank = true, gain = 1, first = true, lastT = NaN, lastGain = -1, music = 0, stale = true, gone = 0;
  let ready = false, half = false, par: { COMPLETION_STATUS_KHR: number } | null = null, progs: { sprite: Prog; air: Prog; lift: Prog; ground: Prog }, pend: [string, WebGLProgram, WebGLShader[]][] = [];
  let vao: WebGLVertexArrayObject | null = null, bare: WebGLVertexArrayObject | null = null, track: WebGLTexture | null = null, airTex: WebGLTexture | null = null, airFb: WebGLFramebuffer | null = null, aw = 0, ah = 0;
  const g0 = new Float32Array(4), g1 = new Float32Array(4), g2 = new Float32Array(4), g3 = new Float32Array(4), uD = new Float32Array(20), ev = new Float32Array(32), airM = new Float32Array(24), v = new Float32Array(C), alive = new Float32Array(C);
  const dyes = new Map<Spec | EvSpec, Float32Array>(), col = { c1: [0, 0, 0], c2: [0, 0, 0], air: [0, 0, 0], deep: [0, 0, 0], crest: [0, 0, 0], ridgeA: [0, 0, 0], ridgeB: [0, 0, 0], wash: [0, 0, 0] };
  const unit = (c: string) => rgb(c).map(x => x / 255);

  const boot = () => {
    ready = false; par = gl.getExtension('KHR_parallel_shader_compile'); half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    // Hand all programs to the driver at once and pick them up when it is done, so switching this on never stalls a frame.
    pend = ([['sprite', SPRITE_VS, SPRITE_FS], ['air', AIR_VS, AIR_FS], ['lift', AIR_VS, LIFT_FS], ['ground', GROUND_VS, GROUND_FS]] as const).map(([n, vs, fs]) => { const p = gl.createProgram()!, sh = ([[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const).map(([k, src]) => { const s = gl.createShader(k)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; }); gl.linkProgram(p); return [n, p, sh]; });
    const r = rng(9176), N = CAP, seeds = new Float32Array(N * 4); for (let i = 0; i < seeds.length; i++) seeds[i] = r();
    vao = gl.createVertexArray(); bare = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1);
    track = gl.createTexture(); airTex = null; airFb = gl.createFramebuffer(); aw = ah = 0; gl.clearColor(0, 0, 0, 0); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); stale = true;
  };
  const settle = () => {
    if (ready) return true; if (par && pend.some(p => !gl.getProgramParameter(p[1], par!.COMPLETION_STATUS_KHR))) return false;
    const out: Record<string, Prog> = {}; for (const [n, p, sh] of pend) { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (gl.isContextLost()) return false; dead = true; console.warn(`scenery ${n}:`, sh.map(s => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(p)); return false; } sh.forEach(s => gl.deleteShader(s)); out[n] = new Prog(gl, p); }
    progs = out as unknown as typeof progs; pend = []; return (ready = true);
  };
  const upload = () => {
    stale = false; if (!score) return; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, track); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, score.n, score.rows, 0, gl.RED, gl.UNSIGNED_BYTE, score.tex);
    for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
  };
  const dye = () => {
    const c = env.colors, sw = c.swatches.length ? c.swatches : [c.accent];
    for (const s of [...ORDER.filter((x): x is Spec => typeof x === 'object'), ...EVENTS]) { const o = new Float32Array(12); for (let i = 0; i < 3; i++) { const d = s.c[i] ?? s.c[0], tint = s.swatch ? (i === 0 ? c.rimA : i === 1 ? c.rimB : sw[Math.min(2, sw.length - 1)]) : c.text; o.set([...unit(mix(d[0], tint, d[2] ?? 0)), d[1]], i * 4); } dyes.set(s, o); }
    col.c1 = unit(mix('#48e0b0', c.rimA, 0.6)); col.c2 = unit(mix('#7d6bff', c.rimB, 0.6)); col.air = unit(mix('#93a5bd', c.text, 0.25)); col.deep = unit(mix('#06182a', c.bg, 0.2)); col.crest = unit(mix('#7fb4d6', c.text, 0.25)); col.ridgeA = unit(mix('#0a0f18', c.bg, 0.4)); col.ridgeB = unit(mix('#7f93b5', c.text, 0.35));
  };
  const write = () => { key = `${env.reduceMotion}|${env.opts.act}|${env.opts.world}|${env.opts.tint}`; score = song && compose(song, env, MEMORY); stale = true; lastT = NaN; };
  const size = () => {
    const d = Math.min(env.dpr, env.preview ? 1 : 3.0), w = Math.max(2, Math.round(env.w * d)), h = Math.max(2, Math.round(env.h * d)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; blank = true; } lastT = NaN;
    // Air pass is purely smooth low-frequency atmosphere (aurora, fog, beams); 480px looks identical while eliminating fill-rate stalls at 120Hz.
    const k = (env.preview ? 200 : 480) / Math.max(env.w, env.h), nw = Math.max(8, Math.round(env.w * k)), nh = Math.max(8, Math.round(env.h * k)); if (nw !== aw || nh !== ah) { aw = nw; ah = nh; if (airTex) gl.deleteTexture(airTex); airTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, airTex); gl.texStorage2D(gl.TEXTURE_2D, 1, half ? gl.RGBA16F : gl.RGBA8, aw, ah); for (const [q, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, q, x); gl.bindFramebuffer(gl.FRAMEBUFFER, airFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, airTex, 0); }
  };
  const wipe = () => { if (blank || lost) return; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clear(gl.COLOR_BUFFER_BIT); blank = true; canvas.style.visibility = 'hidden'; };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { if (dead) return; lost = false; G.reset(); boot(); size(); });
  boot(); dye(); size();

  /** Which events are in the air right now; fills `ev` and returns how many. */
  const gather = (sc: Score, spec: EvSpec, t: number, tau: number, most: number) => {
    let n = 0; for (let i = most; i >= 0 && n < 8; i--) { const e = sc.events[i]; if (t - e.t > 60) break; if (!spec.of.includes(e.type)) continue; const age = e.type === 'flash' ? t - e.t : tau - e.tau; if (age < 0 || age > spec.life) continue; ev[n * 4] = age; ev[n * 4 + 1] = e.seed; ev[n * 4 + 2] = e.k; ev[n * 4 + 3] = RING[e.type] ?? (e.type === 'gleam' || e.type === 'ignite' ? 2 * e.side : e.side); n++; } return n;
  };

  return {
    setSong(s) { song = s; write(); gone = 0; canvas.style.transition = s ? '' : 'opacity .6s ease'; canvas.style.opacity = s ? '1' : '0'; if (s) { gain = first ? 1 : 0; first = false; } },
    restyle() { if (lost || dead) return; dye(); size(); if (key !== `${env.reduceMotion}|${env.opts.act}|${env.opts.world}|${env.opts.tint}`) write(); },
    frame(f: Frame) {
      const sc = score; if (!sc) { gone += f.dt; if (gone > 0.65) wipe(); return null; }
      const t = Math.max(0, f.t), softly = env.opts.scenery === 'soft' ? 0.5 : 1, push = env.reduceMotion ? null : gestureAt(sc.moves, t, env.h, softly); if (lost || dead || !settle()) return push; if (stale) upload();
      gain += clamp((f.playing ? 1 : 0.45) - gain, -f.dt / 1.6, f.dt / 0.8); music = approach(music, f.beat.pulse, f.dt, f.beat.pulse > music ? 0.01 : 0.08);
      // Paused and faded down: the picture on screen is already the right one.
      if (!f.playing && Math.abs(t - lastT) < 1e-4 && Math.abs(gain - lastGain) < 1e-3) return push; lastT = t; lastGain = gain;
      const p = t * sc.rate, tau = sample(sc.tau, p), q = tau * sc.rate; let any = 0; for (let i = 0; i < C; i++) { v[i] = sample(sc.now[i], p); alive[i] = sample(sc.live[i], q); any += v[i] + alive[i]; }
      let lo = 0, hi = sc.events.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sc.events[m].t <= t) lo = m + 1; else hi = m; } const last = lo - 1; let busy = false; for (let i = last; i >= 0 && !busy && t - sc.events[i].t < 40; i--) busy = tau - sc.events[i].tau < 7.1;
      if (any < 0.004 && !busy) { wipe(); return push; } if (blank) { blank = false; canvas.style.visibility = ''; }

      const W = env.w, H = env.h, U = Math.sqrt(W * H) / 1170, look = sc.look, master = gain * (softly < 1 ? 0.68 : 1) * (1 - 0.42 * v[IX.hush]), still = env.reduceMotion;
      let flash = 0, flashX = 0.5, blast = 0; for (let i = last; i >= 0 && t - sc.events[i].t < 2.4; i--) { const e = sc.events[i], g = t - e.t; if (e.type === 'blast') { blast = Math.max(blast, e.k * Math.exp(-g * (still ? 1.6 : 4.2)) * Math.min(1, g * (still ? 4 : 60) + 0.2)); continue; } if (e.type !== 'flash') continue; const far = e.k < 0.45, x = still ? 0.35 * Math.exp(-g * 2.2) * Math.min(1, g * 6) : (far ? 0.8 * Math.exp(-Math.abs(g - 0.07) * 9) : Math.exp(-g * 15) + (g > 0.1 ? 0.8 * Math.exp(-Math.abs(g - 0.13) * 28) : 0)) + 0.3 * Math.exp(-g * 2.4); if (x * e.k > flash) { flash = x * e.k; flashX = 0.5 + e.side * (0.3 + 0.14 * e.seed); } }
      g0.set([W, H, U, tau]); g1.set([sc.rate, 1 / sc.n, 1 / sc.rows, sample(sc.drift, p)]); g2.set([0.36, v[IX.dark], master, flash]); g3.set([look.size, v[IX.lids], sample(sc.wind, p), canvas.width / W]);
      // The moon travels a little way across the sky in the course of the song.
      const way = clamp(t / sc.end) - 0.5, moonX = 0.5 + (0.27 + 0.1 * look.near) * look.side + 0.07 * way, moonY = (H > W ? 0.085 : 0.13) + 0.05 * Math.abs(look.hue) + 0.12 * way * way, globals = (P: Prog) => P.use().v4('uG0', g0).v4('uG1', g1).v4('uG2', g2).v4('uG3', g3);

      // Light and air, drawn small.
      const beatP = (tau % 1.02 + 1.02) % 1.02, thump = Math.min(1, 1.5 * bump(beatP) + 1.1 * bump(beatP - 0.24) + 0.25 * music); let sweep = 0, sx = 0, sd = 1; for (let i = last; i >= 0 && t - sc.events[i].t < 40; i--) { const e = sc.events[i]; if (e.type !== 'car') continue; const a = (tau - e.tau) / (2.5 + 0.8 * e.seed); if (a >= 0 && a < 1) { sweep = e.k * clamp(a / 0.06) * clamp((1 - a) / 0.06); sx = -0.12 + 1.24 * a; sd = e.side; if (sd < 0) sx = 1 - sx; } break; }
      const own: Record<string, number> = { flash, sweep, cityglow: v[IX.city], beat: thump, blast }; let lit = 0; AIR.forEach((n, i) => { const x = own[n] ?? v[IX[n as Ch]] ?? 0; airM[i] = x; if (n !== 'beat') lit += x; });
      gl.disable(gl.BLEND); gl.bindVertexArray(bare);
      if (lit > 0.004) {
        col.wash = [0, 0, 0]; let near = -1; for (const x of sc.tints) if (x.t <= t && x.until > t) near = Math.max(near, x.t); for (const x of sc.tints) if (x.t === near) col.wash = x.c;
        const prev = sc.tints.filter(x => x.t < near && x.until > near).at(-1); if (prev) { const k = clamp((t - near) / 0.5); col.wash = col.wash.map((c, i) => prev.c[i] + (c - prev.c[i]) * k); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, airFb); gl.viewport(0, 0, aw, ah); const P = globals(progs.air); P.v4('uM', airM).f('uPos', moonX, moonY, look.side, flashX).f('uSw', sx, sd, 0.945, 0).f('uFlip', 1); for (const [n, c] of [['uWash', col.wash], ['uC1', col.c1], ['uC2', col.c2], ['uAir', col.air]] as const) P.f(n, c[0], c[1], c[2]); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); progs.lift.use().tex('uAirTex', airTex).f('uFlip', -1); gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT); }

      gl.enable(gl.BLEND);
      const ground = (mode: number, a: number, top: number, seed: number, moon: number, A: number[], B: number[]) => { gl.bindVertexArray(bare); globals(progs.ground).f('uBox', 0, H * top, W, H).f('uN', mode, a, seed, moon).f('uDeep', A[0], A[1], A[2]).f('uCrest', B[0], B[1], B[2]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(vao); on = false; };
      let on = false; const sprites = () => { if (on) return; on = true; globals(progs.sprite).tex('uTrack', track).v4('uSeed', sc.look.scatter); }; gl.bindVertexArray(vao);

      // Never more than the fill-rate-safe cap in the air at once (preserves full 4K DPR and 120Hz without lag).
      let sum = 0; for (const s of ORDER) if (typeof s === 'object') sum += s.n * Math.min(1, Math.max(v[IX[s.ch]], s.life ? alive[IX[s.ch]] : 0) * 1.07); const cap = env.preview ? CAP_PREVIEW : 1450, fewer = (env.preview ? 0.4 : 1) * (softly < 1 ? 0.72 : 1) * (still ? 0.6 : 1), thin = fewer * Math.min(1, cap / Math.max(1, sum * fewer));
      for (const s of ORDER) {
        if (s === 'sea') { const a = v[IX.sea], d = v[IX.drown]; if (a > 0.004) ground(0, a, 0.8, moonX * W, v[IX.moon], col.deep, col.crest); if (d > 0.004) ground(2, d, clamp(1 - 0.92 * d, 0, 1), 0, 0, col.deep, col.crest); continue; }
        if (s === 'ridge') { const a = v[IX.ridge]; if (a > 0.004) ground(1, a, 0.62, (look.hue + 1) * 3, 0, col.ridgeA, col.ridgeB); continue; }
        const x = Math.max(v[IX[s.ch]], s.life ? alive[IX[s.ch]] : 0); if (x < 0.004) continue; const fixed = s.kind === K.breeze || s.n <= 61 && s.kind !== K.bokeh && s.kind !== K.petal && s.kind !== K.glint && s.kind !== K.fly && s.kind !== K.confetti && s.kind !== K.tear && s.kind !== K.frost, N = fixed ? s.n : Math.max(1, Math.round(s.n * thin)), all = s.kind === K.ticks || s.kind === K.tower || s.kind === K.lane || s.kind === K.house || s.kind === K.moon || s.kind === K.boat || s.kind === K.bokeh || s.kind === K.breeze || s.kind === K.frost;
        sprites(); uD[0] = s.kind; uD[1] = s.shape; uD[2] = IX[s.ch]; uD[3] = N; for (let i = 0; i < 4; i++) uD[4 + i] = s.a?.[i] ?? 0;
        if (s.kind === K.moon) { uD[4] = look.side; uD[5] = 1.75 + 0.55 * Math.abs(look.hue); uD[6] = moonX; uD[7] = moonY; } else if (s.kind === K.boat) uD[4] = -look.side; else if (s.kind === K.city || s.kind === K.tower || s.kind === K.house) uD[4] = look.hue + 1.3; else if (s.ch === 'swirl') uD[5] = look.side;
        uD.set(dyes.get(s)!, 8); progs.sprite.v4('uD', uD); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all ? N : Math.min(N, Math.ceil(N * x * 1.07) + 1));
      }
      if (busy) for (const s of EVENTS) { if (still && (s.kind === K.bolt || s.kind === K.crack || s.kind === K.burst || s.kind === K.slash)) continue; const n = gather(sc, s, t, tau, last); if (!n) continue; sprites(); uD.fill(0, 0, 8); uD[0] = s.kind; uD[1] = s.shape; uD[3] = n * s.n; uD.set(dyes.get(s)!, 8); progs.sprite.v4('uEv', ev).v4('uD', uD); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n * s.n); }
      return push;
    },
    destroy() { dead = lost = true; score = null; song = null; G.destroy(); host.textContent = ''; },
  };
}
