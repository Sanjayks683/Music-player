/** Story's stage machinery: words as letters in 3D, soft light behind them, shapes, and clockwork particles. One WebGL2 context. */
import type { Env } from '../../core/types';
import { AURA_F, AURA_V, BIT_F, BIT_V, FULL_V, JOIN_F, OBJ_F, OBJ_V, SKY_F, WORD_F, WORD_V } from './shaders';
import { BODY, POINTS, paint, paintAura, paintNoise, paintSprites, type Aura, type Face, type Print } from './type';

export type V3 = [number, number, number];
/** Where a pass is drawn: 0 = into the soft light behind everything, 1 = behind the words, 2 = with them, 3 = in front. */
export type Layer = 0 | 1 | 2 | 3;
export const SIZE = 24, MAXL = 1600;
export interface View { x: number; y: number; z: number; rx: number; ry: number; rz: number; d: number }
/** Everything needed to place a flat thing in the scene. `s` = px per unit of its own space, `px,py` = the point that lands on x,y. */
class Placed { layer: Layer = 1; x = 0; y = 0; z = 0; s = 1; rx = 0; ry = 0; rz = 0; px = 0; py = 0; mode = 0; readonly col = new Float32Array(4); readonly col2 = new Float32Array(3); readonly a = new Float32Array(4); t = 0; seed = 0;
  protected base() { this.layer = 1; this.x = this.y = this.z = this.rx = this.ry = this.rz = this.px = this.py = this.t = this.seed = 0; this.s = 1; this.mode = 0; this.col.fill(1); this.col2.fill(1); this.a.fill(0); }
  ink(c: ArrayLike<number>, a = 1) { this.col[0] = c[0]; this.col[1] = c[1]; this.col[2] = c[2]; this.col[3] = a; return this; }
  ink2(c: ArrayLike<number>) { this.col2[0] = c[0]; this.col2[1] = c[1]; this.col2[2] = c[2]; return this; }
  set(a = 0, b = 0, c = 0, d = 0) { this.a[0] = a; this.a[1] = b; this.a[2] = c; this.a[3] = d; return this; }
  at(x: number, y: number, z = 0) { this.x = x; this.y = y; this.z = z; return this; }
}
export class WordPass extends Placed {
  print!: Print; face!: Face; first = 0; n = 0; readonly b = new Float32Array(4); readonly k = new Float32Array(4); clip = 0; readonly sw = new Float32Array(4); readonly swc = new Float32Array(3); soft = 0; line = 0; piv = 0; hide = false;
  reset() { this.base(); this.layer = 2; this.b.fill(0); this.k.fill(0); this.clip = 0; this.sw.fill(0); this.swc.fill(1); this.soft = this.line = 0; this.hide = false; return this; }
  copy(o: WordPass) { this.layer = o.layer; this.x = o.x; this.y = o.y; this.z = o.z; this.s = o.s; this.rx = o.rx; this.ry = o.ry; this.rz = o.rz; this.px = o.px; this.py = o.py; this.mode = o.mode; this.col.set(o.col); this.col2.set(o.col2); this.a.set(o.a); this.t = o.t; this.seed = o.seed; this.print = o.print; this.face = o.face; this.first = o.first; this.n = o.n; this.b.set(o.b); this.k.set(o.k); this.clip = o.clip; this.sw.set(o.sw); this.swc.set(o.swc); this.soft = o.soft; this.line = o.line; this.piv = o.piv; this.hide = false; return this; }
}
export class AuraPass extends Placed { aura!: Aura; asc = 0.7; occ = 0; /** only the part of the word that has arrived: up to `edge` em, reading rightward (1) or leftward (-1) */ edge = 0; way = 0; reset() { this.base(); this.occ = this.edge = this.way = 0; return this; } }
export class ObjPass extends Placed { w = 100; h = 100; occ = 0; reset() { this.base(); this.occ = 0; this.w = this.h = 100; return this; } box(w: number, h = w) { this.w = w; this.h = h; return this; } }
/** One stream or burst of particles. See the numbered slots in BIT_V. */
export class BitPass {
  tilt = 0; blink = 1; layer: Layer = 3; n = 0; occ = 0; aura: Aura | null = null; from = 0; src: Placed | null = null; readonly e = new Float32Array(44); readonly m = new Float32Array(9); readonly o = new Float32Array(3);
  reset() { this.tilt = 0; this.blink = 1; this.layer = 3; this.n = 0; this.occ = 0; this.aura = null; this.src = null; this.from = 0; this.e.fill(0); const e = this.e; e[8] = -1e6; e[9] = 1e6; e[10] = e[11] = 1; e[18] = 0.02; e[26] = e[27] = 1; e[28] = e[29] = e[30] = e[31] = e[32] = e[33] = e[34] = 1; e[37] = 0.12; e[38] = 0.4; return this; }
  /** Box to be born in: centre and half sizes, px from the middle of the stage. */
  box(x: number, y: number, hw: number, hh: number, z = 0, hz = 0) { const e = this.e; e[0] = x; e[1] = y; e[2] = hw; e[3] = hh; e[4] = z; e[5] = hz; return this; }
  /** Endless stream; only those born between `on` and `off` are seen. */
  flow(t: number, life0: number, life1: number, on = -1e6, off = 1e6) { const e = this.e; e[6] = t; e[7] = 0; e[8] = on; e[9] = off; e[10] = life0; e[11] = life1; return this; }
  /** Always there, each in its own place, twinkling. */
  fixed(t: number, blink = 0.12) { this.flow(t + 9, 1e6, 1e6, 0, 0); this.e[7] = 1; this.e[37] = 1e-7; this.blink = blink; return this; }
  /** All of them once, born between `on` and `off`. */
  burst(t: number, life0: number, life1: number, on: number, off: number) { this.flow(t, life0, life1, on, off); this.e[7] = 1; return this; }
  /** speed px/s, how much it varies 0..1, heading (0 = right, down = +), cone width */
  go(speed: number, vary: number, angle: number, cone: number) { const e = this.e; e[12] = speed; e[13] = vary; e[14] = angle; e[15] = cone; return this; }
  pull(gx: number, gy: number, drag = 0.02) { const e = this.e; e[16] = gx; e[17] = gy; e[18] = drag; return this; }
  wander(px: number, freq: number) { this.e[19] = px; this.e[20] = freq; return this; }
  /** spin rad/s, tumble rad/s, stretch along the motion */
  turn(spin: number, tumble = 0, stretch = 0) { this.e[21] = spin; this.e[22] = tumble; this.e[23] = stretch; return this; }
  size(a: number, b: number, born = 1, die = 1) { const e = this.e; e[24] = a; e[25] = b; e[26] = born; e[27] = die; return this; }
  ink(c: ArrayLike<number>, a: number, c2: ArrayLike<number> = c, twinkle = 0) { const e = this.e; e[28] = c[0]; e[29] = c[1]; e[30] = c[2]; e[31] = a; e[32] = c2[0]; e[33] = c2[1]; e[34] = c2[2]; e[35] = twinkle; return this; }
  look(tile: number, fadeIn = 0.12, fadeOut = 0.4, seed = 0) { const e = this.e; e[36] = tile; if (e[11] < 1e5) e[37] = fadeIn; e[38] = fadeOut; e[39] = seed; return this; }
  swirl(w: number, x: number, y: number) { this.e[40] = w; this.e[41] = x; this.e[42] = y; return this; }
  /** Hold every particle at one angle (sets a spin of zero with a starting turn). */
  angle(r: number) { this.tilt = r; return this; }
  deep(vz: number) { this.e[43] = vz; return this; }
}
class Pool<T extends { reset(): T }> { list: T[] = []; n = 0; constructor(private mk: () => T, private cap: number) {} next(): T { if (this.n < this.cap) { const o = (this.list[this.n] ??= this.mk()); this.n++; return o.reset(); } return this.list[this.cap - 1].reset(); } }

type GL = WebGL2RenderingContext; type U = Record<string, WebGLUniformLocation | null>;
interface Prog { p: WebGLProgram; u: U }

/** Rotation Z·X·Y, row-major. */
function turn(o: Float64Array, rx: number, ry: number, rz: number) {
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
  o[0] = e * c - f * b * d; o[1] = -f * a; o[2] = e * d + f * b * c; o[3] = f * c + e * b * d; o[4] = e * a; o[5] = f * d - e * b * c; o[6] = -a * d; o[7] = b; o[8] = a * c;
}

export class Rig {
  readonly cv: HTMLCanvasElement; private gl: GL; private word!: Prog; private aura!: Prog; private obj!: Prog; private sky!: Prog; private join!: Prog; private bit!: Prog;
  private quad!: WebGLVertexArrayObject; private letV!: WebGLVertexArrayObject; private bitV!: WebGLVertexArrayObject; private letB!: WebGLBuffer; private noise!: WebGLTexture; private sprites!: WebGLTexture; private fbo: WebGLFramebuffer | null = null; private fTex: WebGLTexture | null = null; private fw = 0; private fh = 0; private half = false;
  private prints = new Map<string, Print>(); private auras = new Map<string, Aura>(); private tick = 0; private made = 0; private lost = false;
  /** One row of SIZE floats per letter, for every word on stage. */
  readonly letters = new Float32Array(MAXL * SIZE); used = 0;
  readonly words = new Pool(() => new WordPass(), 120); readonly glow = new Pool(() => new AuraPass(), 24); readonly objs = new Pool(() => new ObjPass(), 48); readonly bits = new Pool(() => new BitPass(), 48);
  /** Fourteen vec4 for the far background, see SKY_F. */
  readonly skyU = new Float32Array(56); skyOn = false; skySeed = 0; skyT = 0; occ = 0.35; grey = 0;
  private V = new Float64Array(9); private M = new Float64Array(9); private vm = new Float32Array(9); private mm = new Float32Array(9); private oo = new Float32Array(3); private vo = new Float32Array(3); private view: View = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, d: 1500 };
  count = 0;
  constructor(host: HTMLElement, private env: Env) {
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(this.cv);
    const gl = this.cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }) as GL | null; if (!gl) throw new Error('WebGL2 is not available'); this.gl = gl; this.build();
    this.cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); this.cv.addEventListener('webglcontextrestored', () => { this.prints.clear(); this.auras.clear(); this.fbo = this.fTex = null; this.build(); this.lost = false; this.size(); }); this.size();
  }
  private build() {
    const gl = this.gl, sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const start = (v: string, f: string) => { const p = gl.createProgram()!, a = sh(gl.VERTEX_SHADER, v), b = sh(gl.FRAGMENT_SHADER, f); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return { p, a, b }; };
    // Start every link before asking for any result, so the driver can work on them side by side.
    const all = [start(WORD_V, WORD_F), start(AURA_V, AURA_F), start(OBJ_V, OBJ_F), start(FULL_V, SKY_F), start(FULL_V, JOIN_F), start(BIT_V, BIT_F)];
    const done = all.map(({ p, a, b }): Prog => { if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`story shader: ${gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p)}`); const u: U = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0; for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); } gl.useProgram(p); if (u.uTex) gl.uniform1i(u.uTex, 0); if (u.uNoise) gl.uniform1i(u.uNoise, 1); return { p, u }; });
    [this.word, this.aura, this.obj, this.sky, this.join, this.bit] = done;
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const vao = () => { const v = gl.createVertexArray()!; gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); return v; };
    this.quad = vao(); this.letV = vao(); this.letB = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.letB); gl.bufferData(gl.ARRAY_BUFFER, this.letters.byteLength, gl.DYNAMIC_DRAW); for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, SIZE * 4, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
    this.bitV = vao(); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(null);
    this.noise = paintNoise(gl); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); this.sprites = paintSprites(gl); this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.enable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
  }
  size() {
    const { env, cv, gl } = this, w = Math.max(1, Math.round(env.w * env.dpr)), h = Math.max(1, Math.round(env.h * env.dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const fw = Math.max(8, Math.ceil(w / 4)), fh = Math.max(8, Math.ceil(h / 4)); if (this.fbo && fw === this.fw && fh === this.fh) return; if (this.fTex) gl.deleteTexture(this.fTex); if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.fw = fw; this.fh = fh; const make = (half: boolean) => { this.fTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.fTex); if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, fw, fh, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fTex, 0); };
    make(this.half); if (this.half && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteTexture(this.fTex); gl.deleteFramebuffer(this.fbo); this.half = false; make(false); } gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  forget() { const gl = this.gl; for (const p of this.prints.values()) gl.deleteTexture(p.tex); for (const a of this.auras.values()) { gl.deleteTexture(a.tex); gl.deleteBuffer(a.buf); } this.prints.clear(); this.auras.clear(); }
  /** The texture of a word at `em` px. */
  print(f: Face, em: number, rich: boolean): Print { const per = Math.min(em * this.env.dpr * 1.12, 520), key = `${f.key}|${Math.round(per)}|${rich ? 1 : 0}`; let p = this.prints.get(key); if (!p) { this.prints.set(key, (p = paint(this.gl, f, per, rich))); this.made++; } p.used = this.tick; return p; }
  ghost(f: Face, em: number): Aura { const key = `${f.key}|${Math.round(em)}`; let a = this.auras.get(key); if (!a) { this.auras.set(key, (a = paintAura(this.gl, f, em, f.n * 7 + 3))); this.made++; } a.used = this.tick; return a; }
  /** True while there is still room this frame to paint something ahead of time. */
  get spare() { return this.made < 1; }

  begin(v: View) { this.tick++; this.made = 0; this.view = v; this.used = this.words.n = this.glow.n = this.objs.n = this.bits.n = 0; this.skyOn = false; turn(this.V, v.rx, v.ry, v.rz); const V = this.V; for (let i = 0; i < 3; i++) { this.vm[i] = V[i * 3]; this.vm[i + 3] = V[i * 3 + 1]; this.vm[i + 6] = V[i * 3 + 2]; } this.vo[0] = v.x; this.vo[1] = v.y; this.vo[2] = v.z; }
  private pose(o: Placed) {
    const { V, M, mm, oo, view } = this, k = o.s; turn(M, o.rx, o.ry, o.rz); const vv = [view.x, view.y, view.z];
    for (let i = 0; i < 3; i++) { const a = V[i * 3], b = V[i * 3 + 1], c = V[i * 3 + 2], X = (a * M[0] + b * M[3] + c * M[6]) * k, Y = (a * M[1] + b * M[4] + c * M[7]) * k; mm[i] = X; mm[i + 3] = Y; mm[i + 6] = (a * M[2] + b * M[5] + c * M[8]) * k; oo[i] = a * o.x + b * o.y + c * o.z - X * o.px - Y * o.py + (i === 0 ? view.x : i === 1 ? view.y : view.z); } void vv;
  }
  private place(p: Prog, o: Placed) { this.pose(o); const gl = this.gl; gl.uniformMatrix3fv(p.u.uM, false, this.mm); gl.uniform3fv(p.u.uO, this.oo); }
  private use(p: Prog) { const { gl, env, view } = this; gl.useProgram(p.p); if (p.u.uPj) gl.uniform4f(p.u.uPj, 2 / env.w, 2 / env.h, 1 / view.d, env.dpr); }
  private drawWord(w: WordPass) {
    const { gl } = this, u = this.word.u, f = w.face, p = w.print; this.place(this.word, w); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, p.tex); p.used = this.tick;
    gl.uniform4f(u.uG, w.soft > 0.004 ? w.soft : 0, w.piv, f.ribbon ? 1 : 0, 0); gl.uniform4f(u.uPer, p.per / p.tw, p.per / p.th, p.per, 0);
    gl.uniform4fv(u.uCol, w.col); gl.uniform3fv(u.uCol2, w.col2); gl.uniform4fv(u.uA, w.a); gl.uniform4fv(u.uB, w.b); gl.uniform4fv(u.uK, w.k); gl.uniform4fv(u.uSw, w.sw); gl.uniform3fv(u.uSwC, w.swc);
    gl.uniform4f(u.uF, w.soft, w.line, w.t, w.seed); gl.uniform4f(u.uD, f.x1 - f.x0, f.asc, f.desc, f.x0); gl.uniform1i(u.uMode, w.mode); gl.uniform1i(u.uClip, w.clip); gl.uniform1f(u.uEmo, f.emoji ? 1 : 0);
    const max = f.solid && (w.col[3] < 0.995 || f.ribbon); if (max) gl.blendEquation(gl.MAX);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.letB); const b = w.first * SIZE * 4; for (let i = 0; i < 6; i++) gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, SIZE * 4, b + i * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, w.n); if (max) gl.blendEquation(gl.FUNC_ADD);
  }
  private drawAura(o: AuraPass) {
    const { gl } = this, u = this.aura.u, a = o.aura; a.used = this.tick; this.place(this.aura, o); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex); const m = o.mode === 2 ? 2.6 : o.mode === 5 ? 1.6 : o.mode === 1 || o.mode === 6 ? 0.9 : 0.2, dn = o.mode === 4 ? 1.4 : m, up = o.mode === 6 ? 1.6 : m;
    gl.uniform4f(u.uR, a.x - m, a.y - up, a.w + m * 2, a.h + up + dn); gl.uniform4f(u.uX, a.x, a.y, a.w, a.h); gl.uniform4fv(u.uCol, o.col); gl.uniform3fv(u.uCol2, o.col2); gl.uniform4fv(u.uA, o.a); gl.uniform4f(u.uF, a.per, 0, o.t, o.seed); gl.uniform4f(u.uD, 0, o.asc, 0, 0); gl.uniform3f(u.uB, o.edge, o.way, 0); gl.uniform1i(u.uMode, o.mode); gl.uniform1f(u.uOcc, o.occ); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  private drawObj(o: ObjPass) { const { gl, env } = this, u = this.obj.u; this.place(this.obj, o); gl.uniform4f(u.uR, o.w, o.h, 0, Math.max(0.35, env.h / 924)); gl.uniform4fv(u.uCol, o.col); gl.uniform3fv(u.uCol2, o.col2); gl.uniform4fv(u.uA, o.a); gl.uniform4f(u.uF, 0, 0, o.t, o.seed); gl.uniform1i(u.uMode, o.mode); gl.uniform1f(u.uOcc, o.occ); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  private drawBits(b: BitPass) {
    const { gl } = this, u = this.bit.u; let n = Math.floor(b.n); if (n <= 0) return; gl.uniformMatrix3fv(u.uV, false, this.vm); gl.uniform3fv(u.uVO, this.vo);
    if (b.aura && b.src) { this.place(this.bit, b.src); b.aura.used = this.tick; n = Math.min(n, b.from >= POINTS * 2 ? BODY : POINTS); gl.enableVertexAttribArray(1); gl.bindBuffer(gl.ARRAY_BUFFER, b.aura.buf); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, b.from * 16); } else { gl.disableVertexAttribArray(1); gl.uniformMatrix3fv(u.uM, false, this.vm); gl.uniform3fv(u.uO, this.vo); }
    n = Math.min(n, (this.env.preview ? 1200 : 4000) - this.count); if (n <= 0) return; this.count += n; gl.uniform1f(u.uSrc, b.aura ? 1 : 0); gl.uniform1f(u.uOcc, b.occ); gl.uniform2f(u.uTilt, b.tilt, b.blink); gl.uniform4fv(u.E, b.e); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  private layer(l: Layer) {
    const { gl } = this; let on = false;
    for (let i = 0; i < this.objs.n; i++) { const o = this.objs.list[i]; if (o.layer !== l || o.col[3] < 0.004) continue; if (!on) { this.use(this.obj); gl.bindVertexArray(this.quad); on = true; } this.drawObj(o); } on = false;
    for (let i = 0; i < this.glow.n; i++) { const o = this.glow.list[i]; if (o.layer !== l || o.col[3] < 0.004) continue; if (!on) { this.use(this.aura); gl.bindVertexArray(this.quad); on = true; } this.drawAura(o); } on = false;
    for (let i = 0; i < this.words.n; i++) { const w = this.words.list[i]; if (w.col[3] < 0.004 || w.layer !== l || w.hide) continue; if (!on) { this.use(this.word); gl.bindVertexArray(this.letV); on = true; } this.drawWord(w); } on = false;
    for (let i = 0; i < this.bits.n; i++) { const b = this.bits.list[i]; if (b.layer !== l) continue; if (!on) { this.use(this.bit); gl.bindVertexArray(this.bitV); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sprites); on = true; } this.drawBits(b); }
  }
  end() {
    if (this.lost) return; const { gl, env } = this; this.count = 0;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.activeTexture(gl.TEXTURE0);
    if (this.used) { gl.bindBuffer(gl.ARRAY_BUFFER, this.letB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.letters, 0, this.used * SIZE); }
    let soft = this.skyOn; for (let i = 0; i < this.glow.n && !soft; i++) soft = this.glow.list[i].layer === 0; for (let i = 0; i < this.objs.n && !soft; i++) soft = this.objs.list[i].layer === 0;
    if (soft) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, this.fw, this.fh); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendFunc(gl.ONE, gl.ONE);
      if (this.skyOn) { gl.useProgram(this.sky.p); gl.bindVertexArray(this.quad); gl.uniform4fv(this.sky.u.uS, this.skyU); gl.uniform4f(this.sky.u.uF, 0, 0, this.skyT, this.skySeed); gl.uniform2f(this.sky.u.uAsp, env.w / env.h, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      this.layer(0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (soft) { gl.useProgram(this.join.p); gl.bindVertexArray(this.quad); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fTex); gl.uniform4f(this.join.u.uA, this.occ, this.grey, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    this.layer(1); this.layer(2); this.layer(3); gl.bindVertexArray(null);
    // Words long gone give their textures back; they are painted again if the song returns to them.
    if (this.tick % 90 === 0) { for (const [k, p] of this.prints) if (this.tick - p.used > 900) { gl.deleteTexture(p.tex); this.prints.delete(k); } for (const [k, a] of this.auras) if (this.tick - a.used > 900) { gl.deleteTexture(a.tex); gl.deleteBuffer(a.buf); this.auras.delete(k); } }
  }
  destroy() { this.forget(); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.cv.remove(); }
}
