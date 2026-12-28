/** Small WebGL2 helper shared by the cover styles and the rim light. All textures keep row 0 at the TOP of the picture. */
export type Args = number[] | Float32Array;
export interface Tex { t: WebGLTexture; w: number; h: number }
export interface Target { fb: WebGLFramebuffer; tex: Tex[]; w: number; h: number }
export interface TexOpts { filter?: 'near' | 'linear' | 'mip'; wrap?: 'clamp' | 'mirror' | 'repeat' }

const VS = `#version 300 es
uniform float uFlip; out vec2 uv;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = vec2(p.x, uFlip < 0. ? 1. - p.y : p.y); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 uv;
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
`;

export class Prog {
  private loc = new Map<string, WebGLUniformLocation | null>(); private unit = 0;
  constructor(private gl: WebGL2RenderingContext, readonly p: WebGLProgram) {}
  private at(n: string) { let l = this.loc.get(n); if (l === undefined) this.loc.set(n, (l = this.gl.getUniformLocation(this.p, n))); return l; }
  use() { this.gl.useProgram(this.p); this.unit = 0; return this; }
  f(n: string, a: number, b?: number, c?: number, d?: number) {
    const l = this.at(n), g = this.gl; if (!l) return this;
    if (d !== undefined) g.uniform4f(l, a, b!, c!, d); else if (c !== undefined) g.uniform3f(l, a, b!, c); else if (b !== undefined) g.uniform2f(l, a, b); else g.uniform1f(l, a); return this;
  }
  i(n: string, a: number, b?: number) { const l = this.at(n); if (l) b === undefined ? this.gl.uniform1i(l, a) : this.gl.uniform2i(l, a, b); return this; }
  v4(n: string, a: Float32Array) { const l = this.at(n); if (l) this.gl.uniform4fv(l, a); return this; }
  v3(n: string, a: Float32Array) { const l = this.at(n); if (l) this.gl.uniform3fv(l, a); return this; }
  tex(n: string, t: Tex | WebGLTexture | null) { const l = this.at(n), g = this.gl; g.activeTexture(g.TEXTURE0 + this.unit); g.bindTexture(g.TEXTURE_2D, t ? ('t' in t ? (t as Tex).t : (t as WebGLTexture)) : null); if (l) g.uniform1i(l, this.unit); this.unit++; return this; }
}

export class GL {
  readonly gl: WebGL2RenderingContext;
  constructor(readonly canvas: HTMLCanvasElement, alpha: boolean) {
    const gl = canvas.getContext('webgl2', { alpha, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL2 is not available'); this.gl = gl; this.reset();
  }
  /** Baseline state; call again after a lost context comes back. */
  reset() { this.gl.bindVertexArray(this.gl.createVertexArray()); this.gl.disable(this.gl.DITHER); }
  prog(fs: string, vs = VS): Prog {
    const g = this.gl, p = g.createProgram()!, sh = [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]].map(([k, src]) => { const s = g.createShader(k as number)!; g.shaderSource(s, src as string); g.compileShader(s); g.attachShader(p, s); return s; });
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw new Error('shader: ' + (g.getShaderInfoLog(sh[0]) || g.getShaderInfoLog(sh[1]) || g.getProgramInfoLog(p)));
    sh.forEach(s => g.deleteShader(s)); return new Prog(g, p);
  }
  private params(o: TexOpts) {
    const g = this.gl, T = g.TEXTURE_2D, w = o.wrap === 'mirror' ? g.MIRRORED_REPEAT : o.wrap === 'repeat' ? g.REPEAT : g.CLAMP_TO_EDGE;
    g.texParameteri(T, g.TEXTURE_WRAP_S, w); g.texParameteri(T, g.TEXTURE_WRAP_T, w); g.texParameteri(T, g.TEXTURE_MAG_FILTER, o.filter === 'near' ? g.NEAREST : g.LINEAR);
    g.texParameteri(T, g.TEXTURE_MIN_FILTER, o.filter === 'near' ? g.NEAREST : o.filter === 'mip' ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR);
  }
  /** Texture from an image, canvas or bytes. */
  image(src: TexImageSource, w: number, h: number, o: TexOpts = {}): Tex {
    const g = this.gl, t = g.createTexture()!; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, src); this.params(o); if (o.filter === 'mip') g.generateMipmap(g.TEXTURE_2D); return { t, w, h };
  }
  bytes(data: Uint8Array, w: number, h: number, ch: 1 | 4, o: TexOpts = {}): Tex {
    const g = this.gl, t = g.createTexture()!; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.texImage2D(g.TEXTURE_2D, 0, ch === 1 ? g.R8 : g.RGBA8, w, h, 0, ch === 1 ? g.RED : g.RGBA, g.UNSIGNED_BYTE, data); this.params(o); return { t, w, h };
  }
  target(w: number, h: number, n = 1, o: TexOpts = {}): Target {
    const g = this.gl, fb = g.createFramebuffer()!, tex: Tex[] = []; g.bindFramebuffer(g.FRAMEBUFFER, fb);
    for (let i = 0; i < n; i++) {
      const t = g.createTexture()!; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, o.filter === 'mip' ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, g.RGBA8, w, h); this.params(o);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, t, 0); tex.push({ t, w, h });
    }
    g.drawBuffers(tex.map((_, i) => g.COLOR_ATTACHMENT0 + i)); return { fb, tex, w, h };
  }
  mips(t: Tex) { const g = this.gl; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t.t); g.generateMipmap(g.TEXTURE_2D); }
  /** Point a program at a target (or the screen) and cover it with one triangle. */
  fill(p: Prog, to: Target | null) {
    const g = this.gl; g.bindFramebuffer(g.FRAMEBUFFER, to ? to.fb : null); g.viewport(0, 0, to ? to.w : this.canvas.width, to ? to.h : this.canvas.height); p.f('uFlip', to ? 1 : -1);
    if (to) g.invalidateFramebuffer(g.FRAMEBUFFER, to.tex.map((_, i) => g.COLOR_ATTACHMENT0 + i)); g.drawArrays(g.TRIANGLES, 0, 3);
  }
  drop(...x: (Tex | Target | null | undefined)[]) { for (const v of x) if (v) { if ('fb' in v) { this.gl.deleteFramebuffer(v.fb); v.tex.forEach(t => this.gl.deleteTexture(t.t)); } else this.gl.deleteTexture(v.t); } }
  /** Give the context back at once instead of waiting for the garbage collector. */
  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.width = this.canvas.height = 1; this.canvas.remove(); }
}

/** Canvas filling its host, sized in device pixels. */
export function hostCanvas(host: HTMLElement) { const c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none'; host.append(c); return c; }
