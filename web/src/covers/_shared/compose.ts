/** Bakes the edge-to-edge composition once per cover: square art in the middle, mirrored outward, edges melting into blur. */
import { GL, HEAD, type Prog, type Target, type Tex } from './gl';

export interface Comp { t: Target; art: Tex; aspect: number; /** average brightness 0..1 */ lum: number; /** extra data a style derived from the art, e.g. thread colours */ aux?: Float32Array }

/** Art rectangle in screen fractions. Landscape: 1.15x the height; portrait: the full width. */
export function artSpan(w: number, h: number, aspect: number): { sx: number; sy: number; crop: number } {
  if (w >= h) { const S = 1.15 * h, a = Math.min(1.9, Math.max(1, aspect)); return { sx: w / (S * a), sy: h / S, crop: aspect / a }; }
  const S = 1.04 * w; return { sx: w / S, sy: h / S, crop: aspect };
}

const FS = `${HEAD}
uniform sampler2D uSrc; uniform vec2 uSpan, uCrop, uDir, uSize; uniform float uH, uArt, uEdge; uniform int uFirst, uTall; out vec4 o;
/* Blur grows from the seam between the real art and its mirror image out to the edge of the screen; the bottom softens a little too. */
float sigma(vec2 p){
  vec2 a = abs(p - .5) * uSize / uH; float x = uTall == 1 ? a.y : a.x;
  float k = clamp((x - uArt) / max(uEdge - uArt, 1e-3), 0., 1.), s = .034 * pow(k, 1.55);
  s = max(s, .011 * smoothstep(.80, 1.04, p.y)); return s * uH;
}
vec2 toArt(vec2 p){ vec2 q = abs(mod((p - .5) * uSpan + 1.5, 2.) - 1.); return (q - .5) * uCrop + .5; }
vec4 src(vec2 p, float lod){ return uFirst == 1 ? textureLod(uSrc, toArt(p), lod) : textureLod(uSrc, p, 0.); }
/* Player artwork is often only 300-600 px: enlarge it with a Catmull-Rom filter so it stays crisp, not blocky or mushy. */
vec4 crisp(vec2 p){
  vec2 z = vec2(textureSize(uSrc, 0)), q = toArt(p) * z, c = floor(q - .5) + .5, f = q - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2;
  vec2 a = (c - 1.) / z, b = (c + w2 / w12) / z, d = (c + 2.) / z; vec4 r = vec4(0.);
  r += textureLod(uSrc, vec2(a.x, a.y), 0.) * w0.x * w0.y + textureLod(uSrc, vec2(b.x, a.y), 0.) * w12.x * w0.y + textureLod(uSrc, vec2(d.x, a.y), 0.) * w3.x * w0.y;
  r += textureLod(uSrc, vec2(a.x, b.y), 0.) * w0.x * w12.y + textureLod(uSrc, vec2(b.x, b.y), 0.) * w12.x * w12.y + textureLod(uSrc, vec2(d.x, b.y), 0.) * w3.x * w12.y;
  r += textureLod(uSrc, vec2(a.x, d.y), 0.) * w0.x * w3.y + textureLod(uSrc, vec2(b.x, d.y), 0.) * w12.x * w3.y + textureLod(uSrc, vec2(d.x, d.y), 0.) * w3.x * w3.y;
  return clamp(r, 0., 1.);
}
void main(){
  float s = sigma(uv);
  float base = uFirst == 1 ? log2(max(1., float(textureSize(uSrc, 0).x) * uCrop.x * uSpan.x / uSize.x)) : 0.;
  if (s < .35) { o = uFirst == 1 && base == 0. ? crisp(uv) : src(uv, base); return; }
  const int N = 14; float st = s * 2.6 / float(N); vec3 c = vec3(0.); float w = 0., lod = base + (uFirst == 1 ? log2(max(1., st)) : 0.);
  for (int i = -N; i <= N; i++) { float d = float(i) * st, g = exp(-.5 * d * d / (s * s)); vec3 v = src(uv + uDir * d / uSize, lod).rgb; c += v * sqrt(v) * g; w += g; }
  o = vec4(pow(c / w, vec3(2. / 3.)), 1.); // highlights bloom a little, like real defocus
}`;
const COPY = `${HEAD}
uniform sampler2D uA, uB; uniform vec3 uMix; out vec4 o; void main(){ o = vec4(mix(texture(uA, uv).rgb * uMix.x, texture(uB, uv).rgb * uMix.y, uMix.z), 1.); }`;

export class Composer {
  private p: Prog; private copy: Prog;
  constructor(private G: GL) { this.p = G.prog(FS); this.copy = G.prog(COPY); }

  /** Upload the picture and measure it. */
  load(img: ImageBitmap): { art: Tex; aspect: number; lum: number; px: Uint8ClampedArray } {
    const c = new OffscreenCanvas(48, 48), x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, 48, 48); const px = x.getImageData(0, 0, 48, 48).data;
    let s = 0; for (let i = 0; i < px.length; i += 4) s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    const max = 2048, k = Math.min(1, max / Math.max(img.width, img.height)); let src: TexImageSource = img, w = img.width, h = img.height;
    if (k < 1) { w = Math.round(w * k); h = Math.round(h * k); const o = new OffscreenCanvas(w, h); const y = o.getContext('2d')!; y.imageSmoothingQuality = 'high'; y.drawImage(img, 0, 0, w, h); src = o; }
    return { art: this.G.image(src, w, h, { filter: 'mip' }), aspect: w / h, lum: s / (px.length / 4) / 255, px };
  }

  /** `w` x `h` is the stage in CSS px, `cw` the width of the baked picture. */
  bake(art: Tex, aspect: number, w: number, h: number, cw: number): Target {
    const G = this.G, tw = Math.max(16, Math.round(cw)), th = Math.max(16, Math.round((cw * h) / w)), sp = artSpan(w, h, aspect), tall = h > w, short = tall ? tw : th;
    const crop: [number, number] = sp.crop > 1 ? [1 / sp.crop, 1] : [1, sp.crop];
    const a = G.target(tw, th), b = G.target(tw, th, 1, { filter: 'mip' }), half = tall ? 0.52 : 0.575 * Math.min(1.9, Math.max(1, aspect)), edge = Math.max(w, h) / Math.min(w, h) / 2, from = Math.min(half * 0.985, edge * 0.9);
    const go = (src: Tex, to: Target, first: number, dx: number, dy: number) => G.fill(this.p.use().tex('uSrc', src).f('uSpan', sp.sx, sp.sy).f('uCrop', crop[0], crop[1]).f('uDir', dx, dy).f('uSize', tw, th).f('uH', short).f('uArt', from).f('uEdge', edge).i('uFirst', first).i('uTall', tall ? 1 : 0), to);
    go(art, a, 1, 1, 0); go(a.tex[0], b, 0, 0, 1); G.mips(b.tex[0]); G.drop(a); return b;
  }
  /** Freeze a half-finished cross-fade into one picture. */
  blend(a: Tex | null, b: Tex | null, p: number, like: Target): Target { const t = this.G.target(like.w, like.h, 1, { filter: 'mip' }); this.G.fill(this.copy.use().tex('uA', a).tex('uB', b).f('uMix', a ? 1 : 0, b ? 1 : 0, p), t); this.G.mips(t.tex[0]); return t; }
}
