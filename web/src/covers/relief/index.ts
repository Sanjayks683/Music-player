/** The cover carved and cast in dark metal, lit by a lamp that wanders over it. Tilting the tablet moves the light, the reflections and the depth. */
import { approach } from '../../core/anim';
import { rgb } from '../../core/color';
import { HEAD, type Prog, type Target } from '../_shared/gl';
import { faded, GAUSS, makeFilm, ROOM, setRoom, type Film } from './film';
import { Sculptor } from './sculpt';

const TILE = 256;
/* Sand-cast skin that repeats without a seam: rg = tiny bumps, b = which way this grain faces, a = slow mottling */
const GRAIN = `${HEAD} out vec4 o;
float cell(vec2 i, float n, float s){ return h21(mod(i, n) + s); } float vn(vec2 p, float n, float s){ p *= n; vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(cell(i, n, s), cell(i + vec2(1, 0), n, s), f.x), mix(cell(i + vec2(0, 1), n, s), cell(i + vec2(1, 1), n, s), f.x), f.y); }
float skin(vec2 p){ return vn(p, 128., 3.) * .42 + vn(p, 64., 7.) * .55 + vn(p, 28., 11.) * .7 + vn(p, 11., 17.) * .5; }
void main(){ vec2 e = vec2(1. / ${TILE}., 0.); float x = skin(uv + e.xy) - skin(uv - e.xy), y = skin(uv + e.yx) - skin(uv - e.yx); o = vec4(vec2(x, y) * .62 + .5, h21(floor(gl_FragCoord.xy) + 41.), vn(uv, 5., 23.) * .5 + vn(uv, 13., 29.) * .3 + vn(uv, 37., 31.) * .2); }`;

/* The surface, shared by both passes. Lengths in units of the short side, x right, y down, z toward the viewer. */
const METAL = `${ROOM}
uniform sampler2D uRa, uRb; uniform vec3 uMix; uniform vec2 uStage, uEye; uniform vec3 uLamp; uniform float uDeep;
vec4 surf(vec2 p){ vec4 c = vec4(0., 0., .0, .5); if (uMix.x > 0.) c = mix(c, textureLod(uRa, p, 0.), uMix.x); if (uMix.z > 0.) c = mix(c, uMix.y > 0. ? textureLod(uRb, p, 0.) : vec4(0., 0., 0., .5), uMix.z); return c; }
float side(){ return min(uStage.x, uStage.y); }
/* the rounded-off height: following every sharp edge would tear the picture */
float tall(vec4 s){ return s.z - (s.w - .5) * .3; }
/* where the eye lands on the relief when it looks at p: raised parts slide against sunken ones */
vec2 seen(vec2 p, vec3 V){ return p + V.xy / V.z * uDeep * side() / uStage * (tall(surf(p)) - .45); }`;

/* Small pass: r = what glows, g = waves of light running out from the lamp on the beat, b = how far this spot is held back, a = shadow thrown by the lamp */
const DIM = `${HEAD}${METAL} uniform vec4 uRing[4]; out vec4 o;
void main(){
  vec2 P = (uv - .5) * uStage / side(); vec3 V = normalize(vec3(uEye - P * .42, 1.)); vec4 s = surf(uv); float h = s.z * uDeep;
  vec3 D = uLamp - vec3(P, h), L = normalize(D), N = normalize(vec3(-s.xy * uDeep, 1.)), H = normalize(L + V); float far = length(D.xy), run = min(far, .13) / max(far, 1e-4) / 6., sh = 0., j = h21(gl_FragCoord.xy) * .7 + .3;
  vec2 st = D.xy * run * side() / uStage; float up = D.z * run; for (int i = 0; i < 6; i++) { float k = float(i) + j; sh = max(sh, (surf(uv + st * k).z * uDeep - h - up * k) / (.0035 + .0024 * k)); }
  sh = clamp(sh, 0., 1.); float e = 0.; for (int i = 0; i < 4; i++) { float x = (far - uRing[i].x) / (.13 * max(uRing[i].z, 1.)); e += uRing[i].y * exp(-x * x); }
  o = vec4(pow(max(dot(N, H), 0.), 90.) * max(dot(N, L), 0.) * (1. - sh) / (1. + dot(D, D) * 1.6), min(e, 1.), vig(uv) * room(uv, 0.), sh);
}`;

/* Everything that is smooth: metal, enamel, lamp, reflections. Drawn at about half the panel's resolution, which is still finer than most covers. a = how ready the spot is to sparkle */
const LIGHT = `${HEAD}${METAL}
uniform sampler2D uPa, uPb, uLow, uGlow; uniform vec4 uTouch; uniform vec3 uTint; uniform float uPulse, uPower; out vec4 o;
float ggx(float n, float a){ a *= a; float d = n * n * (a - 1.) + 1.; return a / (3.14159 * d * d); }
/* a dark studio: two soft strips of light and a faint horizon */
vec3 studio(vec3 R){ vec2 k = (vec2(R.x * .80 - R.y * .60, R.x * .80 - R.y * .60) + vec2(.34, -.52)) * vec2(7.7, 14.); k = 1. / (1. + k * k); k *= k; return vec3(.92, .84, .74) * k.x * .55 + vec3(.42, .60, .95) * k.y * .5 + vec3(.030, .034, .044) * (1. - .6 * R.y); }
void main(){
  vec2 P = (uv - .5) * uStage / side(); vec3 V = normalize(vec3(uEye - P * .42, 1.)); vec2 q = seen(uv, V); vec4 s = surf(q);
  vec3 c = vec3(0.); if (uMix.x > 0.) c += textureLod(uPa, q, 0.).rgb * uMix.x * (1. - uMix.z); if (uMix.y > 0.) c += textureLod(uPb, q, 0.).rgb * uMix.y * uMix.z; float have = uMix.x * (1. - uMix.z) + uMix.y * uMix.z;
  vec4 low = textureLod(uLow, uv, 0.); vec2 slope = s.xy * uDeep; float steep = length(slope); slope /= 1. + steep * .22;
  float L0 = lum(c), M = max(c.r, max(c.g, c.b)), chroma = M - min(c.r, min(c.g, c.b)), open = clamp(s.w, 0., 1.), worn = smoothstep(.44, .84, open), edge = worn * smoothstep(.5, 1.6, steep);
  float enamel = smoothstep(.08, .36, chroma) * (1. - .85 * edge); vec3 N = normalize(vec3(-slope, 1.));
  // bare metal is worn bright on the ridges and black in the grooves; strong colours of the cover are fused into it like enamel
  vec3 hue = c * c / max(M * M, .02), steel = mix(vec3(.62, .54, .45), vec3(.56, .57, .60), clamp(1. - chroma * 7., 0., 1.)), F0 = mix(steel * (.085 + .40 * L0 * L0 + .34 * worn + .5 * edge), hue * (.4 + .6 * hue) * (.05 + .50 * L0), enamel * .9);
  float cav = mix(.10, 1., smoothstep(.04, .50, open)), rough = mix(.36, .20, worn), sh = 1. - low.a * .93;
  // the lamp
  vec3 D = uLamp - vec3(P, s.z * uDeep); float d2 = dot(D, D); vec3 L = D * inversesqrt(d2), H = normalize(L + V); float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.), fall = uPower / (1. + d2 * 3.) * sh;
  vec3 warm = vec3(1., .85, .66), lit = (F0 * (mix(.16, .55, enamel) + 2.3 * ggx(nh, .56)) * 1.9 + mix(F0, vec3(1.), .06) * ggx(nh, rough) * mix(.20, .5, worn) + enamel * .06 * ggx(nh, .17)) * nl * warm * fall;
  // cool light grazing in from the other side, and the room around
  float gz = max(dot(N, normalize(vec3(-uLamp.xy * 1.2 + vec2(.0, .55), .24))), 0.); lit += (F0 + .05) * vec3(.26, .50, 1.) * gz * gz * 1.6 * steep * steep / (.30 + steep * steep);
  float fr = 1. - max(dot(N, V), 0.); fr *= fr; lit += studio(reflect(-V, N)) * (F0 + (.07 * enamel + .4 * fr * fr));
  if (uTouch.w > 0.) { vec3 T = vec3(uTouch.xy, .17) - vec3(P, s.z * uDeep); float t2 = dot(T, T); vec3 l = T * inversesqrt(t2); float n2 = max(dot(N, l), 0.), h2 = max(dot(N, normalize(l + V)), 0.); lit += (F0 * (.5 + 1.4 * ggx(h2, .5)) + .22 * ggx(h2, rough)) * n2 * uTint * uTouch.w * 1.7 / (1. + t2 * 26.); }
  lit = lit * cav * (1. + low.g * (.22 + 1.5 * steep / (.5 + steep))) + textureLod(uGlow, uv, 0.).r * warm * (.16 + .5 * uPulse) * uPower;
  float keep = low.b * have / (1. + uDim * .45 * min(lum(lit) * 1.6, 1.)); lit = 1. - exp(-lit * keep * 2.2); lit = sqrt(lit) * (.68 + .32 * lit);
  float fire = max(0., 1. - length(H.xy / H.z + slope) * (2.6 - 1.1 * uPulse)); o = vec4(lit + (h21(gl_FragCoord.xy) - .5) / 255., fire * fire * fall * keep);
}`;

/* Full resolution: the sand-cast skin, lit from the lamp's side, and the grains that happen to face the eye and catch fire on the beat */
const SKIN_VS = `#version 300 es
uniform vec2 uStage, uAim; uniform float uTile; out vec2 uv, vGrain, vPos, vAim;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = vec2(p.x, 1. - p.y); vGrain = uv * uStage / uTile; vPos = (uv - .5) * uStage / min(uStage.x, uStage.y); vAim = (uAim - vPos) * 1.6; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const SKIN = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv, vGrain, vPos, vAim; uniform sampler2D uLit, uGrain; uniform vec4 uTouch; uniform float uPulse, uTwinkle; out vec4 o;
void main(){
  vec4 c = textureLod(uLit, uv, 0.), g = textureLod(uGrain, vGrain, 0.); vec2 d = clamp(vAim, -.8, .8); if (uTouch.w > 0.) { vec2 t = uTouch.xy - vPos; d += t * uTouch.w / (.06 + dot(t, t) * 3.); }
  o = vec4(c.rgb * (1. + dot(g.rg - .5, d) * (.82 - .3 * c.g)), 1.); if (g.b > .955 - .06 * uPulse) o.rgb += vec3(1., .88, .70) * c.a * fract(g.b * 57. + uTwinkle) * (.35 + 2.2 * uPulse);
}`;

export default makeFilm(() => {
  let art: Sculptor, pDim: Prog, pLight: Prog, pSkin: Prog, pBlur: Prog, grain: Target, low: Target | null = null, glow: Target[] = [], lit: Target | null = null, power = 1, pulse = 0, bass = 0, at = { x: 9, y: 9 }, moving = 0, tx = 0, ty = 0;
  /** It hangs a little above the middle and strays; tilting swings it far across. */
  const lamp = (c: Film) => { const t = c.phase, k = c.env.tilt, a = c.w / c.side, b = c.h / c.side; return [Math.sin(t * 0.155 + 3.9) * 0.36 * a - k.x * 0.7, -0.13 * b + Math.sin(t * 0.113 + 0.4) * 0.24 * b - k.y * 0.6, 0.42 + 0.07 * Math.sin(t * 0.09)] as const; };
  const common = (p: Prog, c: Film) => {
    const l = lamp(c), k = c.env.tilt; p.use().tex('uRa', c.old ? (c.old.made[0] as Target).tex[0] : null).tex('uRb', c.now ? (c.now.made[0] as Target).tex[0] : null);
    return setRoom(p, c).f('uMix', c.old ? 1 : 0, c.now ? 1 : 0, faded(c)).f('uStage', c.w, c.h).f('uEye', -k.x * 0.62 + 0.05 * Math.sin(c.phase * 0.12), -k.y * 0.62 + 0.04 * Math.cos(c.phase * 0.1)).f('uLamp', l[0], l[1], l[2]).f('uDeep', 0.038 * (1 + 0.1 * bass));
  };
  return {
    fade: 1.3, res: 0.86,
    build(c) { const G = c.G; art = new Sculptor(G); pDim = G.prog(DIM); pLight = G.prog(LIGHT); pSkin = G.prog(SKIN, SKIN_VS); pBlur = G.prog(HEAD + GAUSS); grain = G.target(TILE, TILE, 1, { wrap: 'repeat' }); G.fill(G.prog(GRAIN).use(), grain); low = lit = null; glow = []; },
    size(c) {
      const G = c.G, L = Math.max(c.w, c.h), mk = (long: number) => { const k = Math.min(1, long / L); return G.target(Math.max(2, Math.round(c.w * k)), Math.max(2, Math.round(c.h * k))); };
      G.drop(low, lit, ...glow); lit = mk(Math.max(460, L * 0.49)); low = mk(Math.max(240, L * 0.17)); glow = [mk(150), mk(150)];
    },
    bake: () => 1400,
    derive(c, p) { p.made = [art.carve(c, p, [0.55, 0.85, 1, 0.45], grain)]; },
    step(c) {
      const f = c.f, q = c.env.reduceMotion ? 0 : 1, P = f.pointer, k = c.env.tilt; pulse = f.beat.pulse * q * c.go; bass = approach(bass, f.beat.bass * q * c.go, f.dt, 0.05); power = approach(power, 0.92 + 0.22 * f.beat.level * c.go * q, f.dt, 0.4);
      if (P.power > 0.01 && (P.power < 0.99 || Math.abs(P.x - at.x) + Math.abs(P.y - at.y) > 0.5)) moving = 0.2; at.x = P.x; at.y = P.y; if (Math.abs(k.x - tx) + Math.abs(k.y - ty) > 0.0008) moving = 0.2; tx = k.x; ty = k.y; moving = Math.max(0, moving - f.dt);
      return moving > 0 ? 60 : c.go > 0 || c.rings.on || pulse > 0.02 || bass > 0.004 ? 30 : 0;
    },
    draw(c) {
      const G = c.G, f = c.f, e = c.env, s = Math.min(e.w, e.h), l = lamp(c), touch = [(f.pointer.x - e.w / 2) / s, (f.pointer.y - e.h / 2) / s, 0, f.pointer.power > 0.01 ? f.pointer.power : 0] as const, tile = TILE * Math.max(1, e.dpr * Math.min(1, s / 800)); G.fill(common(pDim, c).v4('uRing', c.rings.v), low);
      G.fill(pBlur.use().tex('uSrc', low!.tex[0]).f('uDir', 1, 0).f('uSig', low!.w / 85), glow[0]); G.fill(pBlur.use().tex('uSrc', glow[0].tex[0]).f('uDir', 0, 1).f('uSig', glow[0].w / 85), glow[1]);
      const p = common(pLight, c), [r, g, b] = rgb(e.colors.accent).map(v => (v / 255) ** 1.6); p.tex('uPa', c.old?.pic.tex[0] ?? null).tex('uPb', c.now?.pic.tex[0] ?? null).tex('uLow', low!.tex[0]).tex('uGlow', glow[1].tex[0]);
      G.fill(p.f('uTouch', ...touch).f('uTint', 0.45 + 0.55 * r, 0.45 + 0.55 * g, 0.45 + 0.55 * b).f('uPulse', pulse).f('uPower', power + pulse * 0.32), lit);
      G.fill(pSkin.use().tex('uLit', lit!.tex[0]).tex('uGrain', grain.tex[0]).f('uStage', c.w, c.h).f('uAim', l[0], l[1]).f('uTouch', ...touch).f('uTile', tile).f('uPulse', pulse).f('uTwinkle', (l[0] + l[1]) * 2.3), null);
    },
  };
});
