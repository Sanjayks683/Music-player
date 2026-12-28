/** Words and icons as textured sheets in 3D, optionally seen through a barrel lens. Shared by Ship, Fisheye, Visual. */
import type { Env, Script } from '../../core/types';
import { rgb } from '../../core/color';
import { fontCss } from '../../core/fonts';
import { drawIcon, type Icon } from '../../core/icons';
import { drawWord, measurer, shape } from '../../core/layout';
import { isCased } from '../../core/text';

/** One word or icon. Positions are CSS px from its own origin (left end of the baseline), y down. */
export interface Sheet { key: string; w: number; h: number; x: number; y: number; res: number; em: number; emoji: boolean; paint: (c: OffscreenCanvasRenderingContext2D) => void; tex: WebGLTexture | null; used: number }
/** Measurements of a word at the size it will be drawn. */
export interface Metric { sheet: Sheet; em: number; /** ink edges */ x0: number; x1: number; asc: number; desc: number; /** row extents: never less than capital height, so rows keep a rhythm */ A: number; D: number; /** height of the optical middle above the baseline */ mid: number }
export interface Put {
  x: number; y: number; z?: number; s?: number; rx?: number; ry?: number; rz?: number;
  /** Point of the sheet that lands on x,y and that it scales and turns around. */
  px?: number; py?: number;
  color: string; alpha?: number; blur?: number;
  /** Highlight box behind the ink; `from`..`to` (0..1, left to right) is the part showing. */
  box?: { x0: number; y0: number; x1: number; y1: number; from: number; to: number; color: string; shade: string; ink: string };
  shadow?: number;
}
export interface View { x: number; y: number; z: number; rx: number; ry: number; rz: number; /** viewing distance */ d: number; /** lens centre and strength (1/px) */ lens?: { x: number; y: number; kx: number; ky: number } }

const VS = `#version 300 es
precision highp float;
in vec2 a; uniform vec4 uRect; uniform mat3 uR; uniform vec3 uO; uniform vec3 uS; uniform vec4 uLens; out vec2 vL;
void main() {
  vL = uRect.xy + a * uRect.zw;
  vec3 p = uR * vec3(vL, 1.) + uO; float w = max(.04, 1. - p.z * uS.z); vec2 q = p.xy / w;
  if (uLens.w > 0.) { vec2 d = q - uLens.xy; float r = length(d * uLens.zw); if (r > 1e-4) q = uLens.xy + d * (1.1547005 * sinh(asinh(2.5980762 * r) / 3.) / r); }
  gl_Position = vec4(q.x * uS.x * w, -q.y * uS.y * w, 0., w);
}`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec4 uT; uniform vec4 uCol; uniform vec3 uInk, uBoxA, uBoxB; uniform vec4 uBox; uniform vec2 uBoxY; uniform vec4 uFx;
in vec2 vL; out vec4 o;
vec4 soft(vec2 uv, float R, float per) {
  float lod = log2(max(1., R * per * .47)); vec4 t = vec4(0.); float W = 0.;
  for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5) / 14.), g = exp(-2.2 * r * r), k = float(i) * 2.399963; t += textureLod(uTex, uv + vec2(cos(k), sin(k)) * r * R / uT.zw, lod) * g; W += g; }
  return t / W;
}
/** Coverage for a drop shadow: five reads from a level that is blurred already. Runs on every pixel of every word. */
float veil(vec2 uv, float R, float per) {
  float lod = log2(max(1., R * per * .62)); vec2 k = R * .5 / uT.zw, m = exp2(lod) * 1.6 / vec2(textureSize(uTex, 0)), in2 = smoothstep(vec2(0.), m, uv) * smoothstep(vec2(0.), m, 1. - uv); // small levels smear ink into their border: fade it out there
  return in2.x * in2.y * (textureLod(uTex, uv, lod).a * .32 + .17 * (textureLod(uTex, uv + k * vec2(.9, .4), lod).a + textureLod(uTex, uv + k * vec2(-.4, .9), lod).a + textureLod(uTex, uv + k * vec2(-.9, -.4), lod).a + textureLod(uTex, uv + k * vec2(.4, -.9), lod).a));
}
void main() {
  vec2 uv = (vL - uT.xy) / uT.zw, dx = dFdx(uv), dy = dFdy(uv), fw = fwidth(vL); float per = float(textureSize(uTex, 0).x) / uT.z; vec4 t;
  if (uFx.x > .25) t = soft(uv, uFx.x, per);
  else t = .25 * (texture(uTex, uv + dx * .125 + dy * .375, -1.) + texture(uTex, uv - dx * .125 - dy * .375, -1.) + texture(uTex, uv + dx * .375 - dy * .125, -1.) + texture(uTex, uv - dx * .375 + dy * .125, -1.));
  vec2 e = clamp(min(vL - uBox.xy, uBox.zw - vL) / (fw + uFx.x * 1.1) + .5, 0., 1.); float b = uBox.z > uBox.x ? e.x * e.y : 0.;
  float v = clamp((vL.y - uBoxY.x) / max(1., uBoxY.y - uBoxY.x), 0., 1.), sh = smoothstep(0., .64, v) * (1. - .5 * smoothstep(.64, 1., v));
  vec3 ink = mix(uCol.rgb, uInk, b);
  vec3 c = ink * t.a; if (uFx.z > 0.) { float s = max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b)); c = mix(c, t.rgb, smoothstep(.02, .12, s)); }
  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.; // keeps the gradient free of bands
  o = vec4(c, t.a) + vec4((mix(uBoxA, uBoxB, sh) + grain) * b, b) * (1. - t.a);
  if (uFx.y > 0. && o.a < .99) { float g = uFx.w; vec2 q = vL - vec2(0., g * .5); vec2 z = smoothstep(-g, g, min(q - uBox.xy, uBox.zw - q)); float s = max(veil((q - uT.xy) / uT.zw, g, per) * .8, uBox.z > uBox.x ? z.x * z.y : 0.); o.a += s * uFx.y * (1. - o.a); }
  o *= uCol.a;
}`;

const NX = 40, NY = 14, UNI = ['uRect', 'uR', 'uO', 'uS', 'uLens', 'uTex', 'uT', 'uCol', 'uInk', 'uBoxA', 'uBoxB', 'uBox', 'uBoxY', 'uFx'] as const;
type GL = WebGL2RenderingContext;
/** A context with the program and grid ready. Gallery tiles share one, since browsers allow only a few at a time. */
class Glass {
  gl: GL; u!: Record<(typeof UNI)[number], WebGLUniformLocation | null>; count = 0; aniso = 0; ext: EXT_texture_filter_anisotropic | null = null; refs = 0; gen = 0;
  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }) as GL | null;
    if (!gl) throw new Error('WebGL2 is not available'); this.gl = gl; this.build();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { this.build(); this.gen++; });
  }
  private build() {
    const gl = this.gl, mk = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
    const p = gl.createProgram()!; gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); gl.useProgram(p);
    this.u = Object.fromEntries(UNI.map(n => [n, gl.getUniformLocation(p, n)])) as Glass['u']; gl.uniform1i(this.u.uTex, 0);
    const v = new Float32Array((NX + 1) * (NY + 1) * 2), ix = new Uint16Array(NX * NY * 6); let k = 0;
    for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) { v[k++] = x / NX; v[k++] = y / NY; } k = 0;
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const i = y * (NX + 1) + x; ix.set([i, i + 1, i + NX + 1, i + 1, i + NX + 2, i + NX + 1], k); k += 6; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); this.count = ix.length;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.ext = gl.getExtension('EXT_texture_filter_anisotropic'); this.aniso = this.ext ? Math.min(8, gl.getParameter(this.ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;
  }
  lose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
let shared: Glass | null = null;
let paper: OffscreenCanvasRenderingContext2D | null = null;

const rgbs = new Map<string, [number, number, number]>();
const col = (c: string) => { let v = rgbs.get(c); if (!v) { const [r, g, b] = rgb(c); if (rgbs.size > 400) rgbs.clear(); rgbs.set(c, (v = [r / 255, g / 255, b / 255])); } return v; };
/** Rotation Z·X·Y, row-major. */
function turn(o: Float64Array, rx: number, ry: number, rz: number) {
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
  o[0] = e * c - f * b * d; o[1] = -f * a; o[2] = e * d + f * b * c; o[3] = f * c + e * b * d; o[4] = e * a; o[5] = f * d - e * b * c; o[6] = -a * d; o[7] = b; o[8] = a * c;
}
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;
/** Ideographs fill their square and Tamil/Malayalam run wide, so they look bigger than Latin at the same size. */
const OPTICAL: Partial<Record<Script, number>> = { han: 0.9, kana: 0.88, hangul: 0.92, tamil: 0.86, malayalam: 0.86 };

export class Kit {
  private g: Glass; private el: HTMLCanvasElement; private flat: ImageBitmapRenderingContext | null = null; private sheets = new Map<string, Sheet>(); private tick = 0; private gen = 0; private made = 0;
  private v = new Float64Array(9); private m = new Float64Array(9); private r = new Float32Array(9); private view: View = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, d: 1000 };
  constructor(host: HTMLElement, private env: Env) {
    this.el = document.createElement('canvas'); this.el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(this.el);
    if (env.preview) { this.g = shared ??= new Glass(new OffscreenCanvas(320, 200)); this.flat = this.el.getContext('bitmaprenderer')!; } else this.g = new Glass(this.el);
    this.g.refs++; this.gen = this.g.gen; this.restyle();
  }
  /** Size, colours or font changed: forget every texture. */
  restyle() {
    const { env, el } = this, w = Math.max(1, Math.round(env.w * env.dpr)), h = Math.max(1, Math.round(env.h * env.dpr)); if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    this.forget();
  }
  /** Drop every sheet. Call when the words change (new song); measurements taken before this are void. */
  forget() { for (const s of this.sheets.values()) if (s.tex) this.g.gl.deleteTexture(s.tex); this.sheets.clear(); }

  /** Measure a word at `size`, shrunk if needed so that it is at most maxW wide and maxH tall. */
  word(text: string, script: Script, size: number, maxW: number, maxH: number, sharp = 1.1): Metric {
    const { env } = this, opt = size * (OPTICAL[script] ?? 1), probe = shape(text, fontCss(env, opt), opt), em = opt * Math.min(1, maxW / Math.max(1, probe.w), maxH / Math.max(1, probe.asc + probe.desc));
    const font = fontCss(env, em), s = shape(text, font, em), c = measurer(); c.font = font; c.direction = s.rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const b = c.measureText(text), x0 = -b.actualBoundingBoxLeft, x1 = b.actualBoundingBoxRight, cased = isCased(script) || script === 'other';
    const A = Math.max(s.asc, em * (cased ? 0.72 : 0.62)), D = Math.max(0, s.desc), pad = em * 0.09 + 2, key = `w${font}\u0000${text}`;
    let sheet = this.sheets.get(key);
    if (!sheet) this.sheets.set(key, (sheet = { key, x: x0 - pad, y: -s.asc - pad, w: x1 - x0 + pad * 2, h: s.asc + s.desc + pad * 2, em, res: env.dpr * sharp, emoji: EMOJI.test(text), paint: k => drawWord(k, s, 0, 0), tex: null, used: this.tick }));
    return { sheet, em, x0, x1, asc: s.asc, desc: s.desc, A, D, mid: cased ? em * 0.365 : (A - D) / 2 };
  }
  /** An icon in a square of `size`, origin at its centre. */
  icon(i: Icon, size: number): Sheet { return this.shapeSheet(`i${i.id}|${size.toFixed(1)}`, size, k => drawIcon(k, i, -size / 2, -size / 2, size)); }
  disc(size: number): Sheet { return this.shapeSheet(`disc|${size.toFixed(1)}`, size, k => { k.beginPath(); k.arc(0, 0, size / 2, 0, 7); k.fill(); }); }
  private shapeSheet(key: string, size: number, paint: Sheet['paint']) { let s = this.sheets.get(key); if (!s) this.sheets.set(key, (s = { key, x: -size / 2 - 3, y: -size / 2 - 3, w: size + 6, h: size + 6, em: size, res: this.env.dpr * 1.2, emoji: false, paint, tex: null, used: this.tick })); return s; }
  /** Paint ahead of time so a new word costs nothing on the frame it lands. One per frame. */
  warm(s: Sheet) { s.used = this.tick; if (!s.tex && !this.made) this.upload(s); }
  private upload(s: Sheet) {
    const { gl, ext, aniso } = this.g, res = Math.min(s.res, 4000 / Math.max(s.w, s.h)), w = Math.max(2, Math.ceil(s.w * res)), h = Math.max(2, Math.ceil(s.h * res)); this.made++;
    paper ??= new OffscreenCanvas(w, h).getContext('2d')!; paper.canvas.width = w; paper.canvas.height = h; paper.fillStyle = '#fff'; paper.setTransform(w / s.w, 0, 0, h / s.h, (-s.x * w) / s.w, (-s.y * h) / s.h); s.paint(paper);
    s.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, paper.canvas); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (ext && aniso) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
  }

  begin(view: View) {
    const { gl, canvas, u } = this.g, { el, env } = this; this.tick++; this.made = 0; this.view = view;
    if (this.gen !== this.g.gen) { this.gen = this.g.gen; this.sheets.forEach(s => (s.tex = null)); }
    if (this.flat && (canvas.width !== el.width || canvas.height !== el.height)) { canvas.width = el.width; canvas.height = el.height; }
    gl.viewport(0, 0, el.width, el.height); gl.clear(gl.COLOR_BUFFER_BIT); turn(this.v, view.rx, view.ry, view.rz);
    gl.uniform3f(u.uS, 2 / env.w, 2 / env.h, 1 / view.d); const l = view.lens; gl.uniform4f(u.uLens, l?.x ?? 0, l?.y ?? 0, l?.kx ?? 0, l?.ky ?? 0);
  }
  put(s: Sheet, o: Put) {
    const alpha = o.alpha ?? 1; if (alpha <= 0.004) return; const { gl, u } = this.g, { v, m, r, view: w } = this; s.used = this.tick; if (!s.tex) this.upload(s); else gl.bindTexture(gl.TEXTURE_2D, s.tex);
    const k = o.s ?? 1, px = o.px ?? 0, py = o.py ?? 0, z = o.z ?? 0, b = o.box, blur = o.blur ?? 0, hug = s.em * 0.16;
    // Sheet → wall → camera, folded into one matrix.
    turn(m, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    for (let i = 0; i < 3; i++) { const a = v[i * 3], c = v[i * 3 + 1], d = v[i * 3 + 2], X = (a * m[0] + c * m[3] + d * m[6]) * k, Y = (a * m[1] + c * m[4] + d * m[7]) * k; r[i] = X; r[i + 3] = Y; r[i + 6] = a * o.x + c * o.y + d * z - X * px - Y * py; }
    let x0 = s.x, y0 = s.y, x1 = s.x + s.w, y1 = s.y + s.h; if (b) { x0 = Math.min(x0, b.x0 - 2); y0 = Math.min(y0, b.y0 - 2); x1 = Math.max(x1, b.x1 + 2); y1 = Math.max(y1, b.y1 + 2); }
    const g = blur * 1.3 + (o.shadow ? hug * 2 : 0); gl.uniform4f(u.uRect, x0 - g, y0 - g, x1 - x0 + g * 2, y1 - y0 + g * 2); gl.uniformMatrix3fv(u.uR, false, r); gl.uniform3f(u.uO, w.x, w.y, w.z);
    gl.uniform4f(u.uT, s.x, s.y, s.w, s.h); const c = col(o.color); gl.uniform4f(u.uCol, c[0], c[1], c[2], Math.min(1, alpha)); gl.uniform4f(u.uFx, blur, o.shadow ?? 0, s.emoji ? 1 : 0, hug);
    if (b && b.to > b.from) { const W = b.x1 - b.x0; gl.uniform4f(u.uBox, b.x0 + W * b.from, b.y0, b.x0 + W * b.to, b.y1); gl.uniform2f(u.uBoxY, b.y0, b.y1); gl.uniform3fv(u.uInk, col(b.ink)); gl.uniform3fv(u.uBoxA, col(b.color)); gl.uniform3fv(u.uBoxB, col(b.shade)); } else gl.uniform4f(u.uBox, 0, 0, -1, 0);
    gl.drawElements(gl.TRIANGLES, this.g.count, gl.UNSIGNED_SHORT, 0);
  }
  end() {
    this.flat?.transferFromImageBitmap((this.g.canvas as OffscreenCanvas).transferToImageBitmap());
    // Words long gone give their texture back; it is painted again if the song returns to them.
    if (this.tick % 60 === 0) for (const s of this.sheets.values()) if (s.tex && this.tick - s.used > 400) { this.g.gl.deleteTexture(s.tex); s.tex = null; }
  }
  destroy() { this.forget(); if (--this.g.refs <= 0) { this.g.lose(); if (this.g === shared) shared = null; } this.el.remove(); }
}
