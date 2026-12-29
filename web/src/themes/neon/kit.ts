/** Small WebGL2 bench shared by Neon and Ink: one context per style on stage, one common context for all preview tiles. */
import type { Env } from '../../core/types';

export type GL = WebGL2RenderingContext;
export interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
export interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number; key: string }
/** Two targets that swap, for fields that feed on themselves. */
export interface Pair { a: Target; b: Target }

/** Covers the clip square; `v` runs 0..1 with y DOWN, like the page. */
export const FULL_V = `#version 300 es
layout(location=0) in vec2 q; out vec2 v; uniform vec4 uBox; void main(){ vec2 s=mix(uBox.xy,uBox.zw,q); v=s; gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0,1); }`;
/** The same for offscreen targets: `v` is the texture coordinate, y up. */
export const PASS_V = `#version 300 es
layout(location=0) in vec2 q; out vec2 v; void main(){ v=q; gl_Position=vec4(q*2.-1.,0,1); }`;

class Core {
  gl: GL; refs = 0; gen = 0; lost = false; half = false; quad!: WebGLVertexArrayObject; quadB!: WebGLBuffer; private progs = new Map<string, Prog>(); private targets = new Map<string, Target>(); readonly store = new Map<string, WebGLTexture>();
  constructor(readonly cv: HTMLCanvasElement | OffscreenCanvas, depth = false) {
    const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth, stencil: false, powerPreference: 'high-performance' }) as GL | null; if (!gl) throw new Error('WebGL2 is not available'); this.gl = gl; this.fresh();
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); cv.addEventListener('webglcontextrestored', () => { this.progs.clear(); this.targets.clear(); this.store.clear(); this.fresh(); this.lost = false; this.gen++; });
  }
  private fresh() {
    const gl = this.gl; this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.quadB = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.quadB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.quad = gl.createVertexArray()!; gl.bindVertexArray(this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); gl.clearColor(0, 0, 0, 0); gl.disable(gl.DEPTH_TEST);
  }
  /** Compile a set of programs side by side. Samplers are bound to units in the order they are named in `units`. */
  compile(set: Record<string, [string, string]>, units: Record<string, number>) {
    const gl = this.gl, sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const jobs = Object.entries(set).filter(([k]) => !this.progs.has(k)).map(([k, [v, f]]) => { const p = gl.createProgram()!, a = sh(gl.VERTEX_SHADER, v), b = sh(gl.FRAGMENT_SHADER, f); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return { k, p, a, b }; });
    for (const { k, p, a, b } of jobs) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${k} shader: ${gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p)}`);
      const u: Prog['u'] = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0; gl.useProgram(p); for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); if (name in units) gl.uniform1i(u[name], units[name]); } this.progs.set(k, { p, u }); gl.deleteShader(a); gl.deleteShader(b);
    }
  }
  use(k: string) { const p = this.progs.get(k)!; this.gl.useProgram(p.p); return p.u; }
  /** A drawable texture, made on first use and remade when its size changes. `soft` asks for half floats. */
  target(key: string, w: number, h: number, soft = true, fmt: 'rgba' | 'rg' = 'rgba', linear = true): Target {
    let t = this.targets.get(key); if (t && t.w === w && t.h === h) return t; const gl = this.gl; if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    const make = (half: boolean): Target => {
      const tex = gl.createTexture()!, fbo = gl.createFramebuffer()!; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tex);
      if (half) gl.texImage2D(gl.TEXTURE_2D, 0, fmt === 'rg' ? gl.RG16F : gl.RGBA16F, w, h, 0, fmt === 'rg' ? gl.RG : gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const f = linear ? gl.LINEAR : gl.NEAREST; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fbo, w, h, key };
    };
    t = make(soft && this.half); if (soft && this.half && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); this.half = false; t = make(false); }
    gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.targets.set(key, t); return t;
  }
  drop(prefix: string) { for (const [k, t] of this.targets) if (k.startsWith(prefix)) { this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fbo); this.targets.delete(k); } }
  lose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
export type { Core };

const shared = new Map<string, Core>(); let ids = 0;
/** The visible canvas of one style. In preview tiles it is a plain picture frame filled from the shared context. */
export class Pane {
  readonly core: Core; readonly gl: GL; readonly el: HTMLCanvasElement; readonly id = `p${ids++}:`; private flat: ImageBitmapRenderingContext | null = null;
  constructor(host: HTMLElement, readonly env: Env, private name: string, depth = false) {
    this.el = document.createElement('canvas'); this.el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(this.el);
    if (env.preview) { let c = shared.get(name); if (!c) shared.set(name, (c = new Core(new OffscreenCanvas(320, 200), depth))); this.core = c; this.flat = this.el.getContext('bitmaprenderer')!; } else this.core = new Core(this.el, depth);
    this.core.refs++; this.gl = this.core.gl; this.size();
  }
  get w() { return this.el.width; } get h() { return this.el.height; }
  size() { const { env, el } = this, w = Math.max(1, Math.round(env.w * env.dpr)), h = Math.max(1, Math.round(env.h * env.dpr)); if (el.width !== w || el.height !== h) { el.width = w; el.height = h; } }
  /** Draw into a target, or onto the page. */
  to(t: Target | null) { const { gl, core, el } = this; if (t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h); } else { if (this.flat && (core.cv.width !== el.width || core.cv.height !== el.height)) { core.cv.width = el.width; core.cv.height = el.height; } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, el.width, el.height); } }
  /** Bind textures to units 0, 1, 2 … */
  bind(...t: (WebGLTexture | null)[]) { const gl = this.gl; t.forEach((x, i) => { if (!x) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); }); }
  fill() { const gl = this.gl; gl.bindVertexArray(this.core.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  show() { this.flat?.transferFromImageBitmap((this.core.cv as OffscreenCanvas).transferToImageBitmap()); }
  destroy() { this.core.drop(this.id); if (--this.core.refs <= 0) { this.core.lose(); if (shared.get(this.name) === this.core) shared.delete(this.name); } this.el.remove(); }
}

/** Work that can be done a little at a time before it is needed. `finish` runs it to the end at once. */
export class Chores {
  private list: { key: string; g: Generator<void, void>; }[] = [];
  add(key: string, g: Generator<void, void>) { if (!this.list.some(x => x.key === key)) this.list.push({ key, g }); }
  has(key: string) { return this.list.some(x => x.key === key); }
  /** Spend about `ms` on whatever comes first. */
  spend(ms: number) { const end = performance.now() + ms; while (this.list.length) { if (this.list[0].g.next().done) this.list.shift(); if (performance.now() >= end) return; } }
  finish(key: string) { const i = this.list.findIndex(x => x.key === key); if (i < 0) return; while (!this.list[i].g.next().done); this.list.splice(i, 1); }
  clear() { this.list.length = 0; }
}
