/** Draws thousands of round dots, each stretched into a dash along its motion, over an optional soft shade behind words. */
import { rgb } from '../../core/color';
export const STRIDE = 7;
const DOT_V = `#version 300 es
in vec2 q; in vec2 p; in vec2 d; in vec3 m; uniform vec2 res; uniform float px; out vec2 v; out vec3 k; out float w;
void main(){ float L=length(d); vec2 u=L>.01?d/L:vec2(1,0); float e=m.x+px; v=vec2(q.x*(L+e),q.y*e); k=vec3(m.x,L,m.y); w=m.z; vec2 s=p+u*v.x+vec2(-u.y,u.x)*v.y; gl_Position=vec4(s/res*vec2(2,-2)+vec2(-1,1),0,1); }`;
const DOT_F = `#version 300 es
precision mediump float; in highp vec2 v; in highp vec3 k; in float w; uniform highp float px; uniform vec3 c0; uniform vec3 c1; out vec4 o;
void main(){ highp float s=length(vec2(max(abs(v.x)-k.y,0.),v.y))-k.x; float a=clamp(.5-s/px,0.,1.)*k.z; if(a<.004) discard; o=vec4(mix(c0,c1,clamp(w,0.,1.))*a,a); }`;
const SH_V = `#version 300 es
in vec2 q; out vec2 v; uniform vec4 box; void main(){ vec2 s=mix(box.xy,box.zw,q*.5+.5); v=s; gl_Position=vec4(s*vec2(2,-2)+vec2(-1,1),0,1); }`;
const SH_F = `#version 300 es
precision mediump float; in vec2 v; uniform sampler2D t; uniform vec4 uv; uniform float k; out vec4 o; void main(){ float a=texture(t,v*uv.xy+uv.zw).r; o=vec4(0,0,0,a*k); }`;

export class DotGL {
  readonly gl: WebGL2RenderingContext; private dp: WebGLProgram; private sp: WebGLProgram; private vao: WebGLVertexArrayObject; private svao: WebGLVertexArrayObject; private buf: WebGLBuffer; private tex: WebGLTexture;
  private u: Record<string, WebGLUniformLocation | null> = {}; private cap = 0; private c0 = [1, 1, 1]; private c1 = [1, 1, 1]; private tw = 0; private th = 0;
  constructor(readonly cv: HTMLCanvasElement) {
    const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, desynchronized: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('WebGL2 unavailable'); this.gl = gl;
    const prog = (v: string, f: string) => { const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h) ?? 'shader'); gl.attachShader(p, h); gl.deleteShader(h); } gl.bindAttribLocation(p, 0, 'q'); gl.bindAttribLocation(p, 1, 'p'); gl.bindAttribLocation(p, 2, 'd'); gl.bindAttribLocation(p, 3, 'm'); gl.linkProgram(p); return p; };
    this.dp = prog(DOT_V, DOT_F); this.sp = prog(SH_V, SH_F);
    for (const n of ['res', 'px', 'c0', 'c1']) this.u[n] = gl.getUniformLocation(this.dp, n); for (const n of ['box', 'uv', 'k', 't']) this.u[n] = gl.getUniformLocation(this.sp, n);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const [i, n, o] of [[1, 2, 0], [2, 2, 8], [3, 3, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o); gl.vertexAttribDivisor(i, 1); }
    this.svao = gl.createVertexArray()!; gl.bindVertexArray(this.svao); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.tex); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
  }
  colors(rest: string, word: string) { this.c0 = rgb(rest).map(v => v / 255); this.c1 = rgb(word).map(v => v / 255); }
  /** Upload the coarse shade map (one byte per cell). */
  shade(px: Uint8Array, w: number, h: number) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.tex); if (w !== this.tw || h !== this.th) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, px); this.tw = w; this.th = h; } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RED, gl.UNSIGNED_BYTE, px); }
  /**
   * `data` holds `total` instances of [x,y, dashX,dashY, radius,alpha,tint]; the first `rest` are drawn, then the shade, then
   * the ones from `words` on. `box` (0..1) bounds the shade, `uv` maps screen 0..1 to the shade map.
   */
  draw(data: Float32Array, rest: number, words: number, total: number, w: number, h: number, dpr: number, shade: number, box: number[], uvx: number, uvy: number) {
    const gl = this.gl, u = this.u; gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); if (this.cap < data.byteLength) { this.cap = data.byteLength; }
    gl.bufferData(gl.ARRAY_BUFFER, this.cap, gl.STREAM_DRAW); if (rest) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, rest * STRIDE); if (total > words) gl.bufferSubData(gl.ARRAY_BUFFER, words * STRIDE * 4, data, words * STRIDE, (total - words) * STRIDE);
    const dots = (from: number, n: number) => { if (!n) return; gl.useProgram(this.dp); gl.uniform2f(u.res, w, h); gl.uniform1f(u.px, 1 / dpr); gl.uniform3f(u.c0, this.c0[0], this.c0[1], this.c0[2]); gl.uniform3f(u.c1, this.c1[0], this.c1[1], this.c1[2]); gl.bindVertexArray(this.vao); if (from) { gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); this.point(from); } gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); if (from) this.point(0); };
    dots(0, rest);
    if (shade > 0.01 && total > words) { gl.useProgram(this.sp); gl.uniform4f(u.box, box[0], box[1], box[2], box[3]); gl.uniform4f(u.uv, uvx, uvy, 0.5 / this.tw, 0.5 / this.th); gl.uniform1f(u.k, shade); gl.uniform1i(u.t, 0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.bindVertexArray(this.svao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    dots(words, total - words); gl.bindVertexArray(null);
  }
  private point(from: number) { const gl = this.gl, b = from * STRIDE * 4; gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE * 4, b); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE * 4, b + 8); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, STRIDE * 4, b + 16); }
  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.cv.remove(); }
}
