/** Turns a cover into oil paint: colour drawn out along the shapes in the picture, and the ridges a brush would leave. Runs once per cover. */
import { HEAD, type GL, type Prog, type Target } from '../_shared/gl';
import { floats, GAUSS, type Plate } from '../relief/film';

/* Which way the picture runs at each spot (structure tensor); where nothing runs, a lazy swirl. */
const RUN = `${HEAD}
uniform sampler2D uPic; uniform vec2 uPx; out vec4 o; float L(vec2 d){ return lum(textureLod(uPic, uv + d * uPx, 1.).rgb); }
void main(){ float gx = L(vec2(1, -1)) + 2. * L(vec2(1, 0)) + L(vec2(1, 1)) - L(vec2(-1, -1)) - 2. * L(vec2(-1, 0)) - L(vec2(-1, 1)), gy = L(vec2(-1, 1)) + 2. * L(vec2(0, 1)) + L(vec2(1, 1)) - L(vec2(-1, -1)) - 2. * L(vec2(0, -1)) - L(vec2(1, -1));
  vec2 p = uv * vec2(uPx.y / uPx.x, 1.); float a = 6.2832 * (vnoise(p * 2.3 + 4.) + .5 * vnoise(p * 5.1 + 9.)); vec2 s = vec2(cos(a), sin(a)); o = vec4(vec3(gx * gx, gy * gy, gx * gy) + vec3(s.x * s.x, s.y * s.y, s.x * s.y) * .0025, 1.); }`;
/* rgb = paint, a = height of the brush marks */
const STROKE = `${HEAD}
uniform sampler2D uPic, uRun; uniform vec2 uPx; out vec4 o;
vec2 along(vec2 p, vec2 was){ vec3 t = textureLod(uRun, p, 0.).rgb; float a = .5 * atan(2. * t.z, t.x - t.y) + 1.5708; vec2 d = vec2(cos(a), sin(a)); return dot(d, was) < 0. ? -d : d; }
float hair(vec2 p){ vec2 q = p / uPx; return vnoise(q * .34) * .6 + vnoise(q * .13 + 40.) * .4; }
void main(){
  vec3 c = textureLod(uPic, uv, 0.).rgb * 1.6; float n = hair(uv), wc = 1.6, wn = 1.; vec2 d0 = along(uv, vec2(1, 0));
  vec3 t = textureLod(uRun, uv, 0.).rgb; float u = t.x + t.y, sure = sqrt((t.x - t.y) * (t.x - t.y) + 4. * t.z * t.z) / max(u, 1e-5), len = mix(.8, 2.6, smoothstep(.12, .55, sure)); // short dabs where the picture has no clear direction
  for (int s = 0; s < 2; s++) { vec2 p = uv, d = s == 0 ? d0 : -d0; for (int i = 1; i <= 8; i++) { p += d * uPx * len; d = along(p, d); float w = 1. - float(i) / 9.; c += textureLod(uPic, p, 0.).rgb * w * w; wc += w * w; n += hair(p) * w; wn += w; } }
  c /= wc; c = clamp(mix(vec3(lum(c)), c, 1.12), 0., 1.); n = (n / wn - .5) * 1.7 + .5; o = vec4(c, clamp(n, 0., 1.));
}`;
/* rg = slope of the paint's own surface: brush marks, and lighter paint lying a little thicker */
const RIDGE = `${HEAD}
uniform sampler2D uPaint, uSoft; uniform float uSide; out vec4 o; float h(int x, int y){ vec4 c = texelFetch(uPaint, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), textureSize(uPaint, 0) - 1), 0); return c.a * .0029; }
float s(vec2 d){ return lum(textureLod(uSoft, uv + d * 2. / vec2(textureSize(uPaint, 0)), 0.).rgb) * .011; }
void main(){ vec2 g = vec2(h(1, 0) - h(-1, 0), h(0, 1) - h(0, -1)) * .5 + vec2(s(vec2(1, 0)) - s(vec2(-1, 0)), s(vec2(0, 1)) - s(vec2(0, -1))) * .25; g *= uSide; o = vec4(clamp(g / (1. + length(g)) * .5 + .5, 0., 1.), 0., 1.); }`;

export class Painter {
  private run: Prog; private gau: Prog; private stroke: Prog; private ridge: Prog;
  constructor(private G: GL) { this.run = G.prog(RUN); this.gau = G.prog(HEAD + GAUSS); this.stroke = G.prog(STROKE); this.ridge = G.prog(RIDGE); }
  private blur(src: Target, sig: number) { const G = this.G, a = floats(G, src.w, src.h), b = floats(G, src.w, src.h); G.fill(this.gau.use().tex('uSrc', src.tex[0]).f('uDir', 1, 0).f('uSig', sig), a); G.fill(this.gau.use().tex('uSrc', a.tex[0]).f('uDir', 0, 1).f('uSig', sig), b); G.drop(a); return b; }
  /** [paint, ridges], both repeating as mirror images so paint can be pulled in from beyond the edges. */
  mix(p: Plate): Target[] {
    const G = this.G, w = p.pic.w, h = p.pic.h, side = Math.min(w, h), k = Math.min(1, 480 / Math.max(w, h)), t = floats(G, w * k, h * k); G.fill(this.run.use().tex('uPic', p.pic.tex[0]).f('uPx', 1.4 / t.w, 1.4 / t.h), t); const run = this.blur(t, 0.024 * Math.min(t.w, t.h));
    const paint = G.target(w, h, 1, { filter: 'mip', wrap: 'mirror' }), ridge = G.target(w, h, 1, { wrap: 'mirror' }); G.fill(this.stroke.use().tex('uPic', p.pic.tex[0]).tex('uRun', run.tex[0]).f('uPx', 1 / w, 1 / h), paint); G.mips(paint.tex[0]);
    const s = floats(G, w / 2, h / 2); G.fill(this.gau.use().tex('uSrc', paint.tex[0]).f('uDir', 1, 0).f('uSig', 1), s); const soft = this.blur(s, 0.0042 * side / 2);
    G.fill(this.ridge.use().tex('uPaint', paint.tex[0]).tex('uSoft', soft.tex[0]).f('uSide', side), ridge); G.drop(t, run, s, soft); return [paint, ridge];
  }
}
