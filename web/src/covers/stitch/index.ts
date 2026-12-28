/** The cover embroidered in cross-stitch: two-ply cotton on black woven cloth, in about two dozen thread colours. */
import { makeCover, type Ctx } from '../_shared/cover';
import type { Target } from '../_shared/gl';
import { HEAD } from '../_shared/gl';
import { threads, THREADS } from './threads';

const pitch = (c: Ctx) => Math.max(7, Math.round(0.009 * Math.max(c.w, c.h)));
const VAR = 6; // different hand-made stitches per side of the pattern tile

/** One tile of real-looking stitches: r = thread light, g = sheen (above .5 upper strand, below .5 lower strand), b = thread cover, a = cloth light. */
const TILE = `${HEAD}
uniform float uPitch; out vec4 o;
float cap(vec2 p, vec2 a, vec2 b, out float t){ vec2 q = p - a, d = b - a; t = clamp(dot(q, d) / dot(d, d), 0., 1.); return length(q - d * t); }
/* one floss strand: x = cover, y = light, z = sheen, w = height */
vec4 strand(vec2 p, vec2 a, vec2 b, float seed){
  vec2 d = normalize(b - a), n = vec2(-d.y, d.x); float bend = (h21(vec2(seed, 1.)) - .5) * .05; vec4 best = vec4(0.);
  for (int k = 0; k < 2; k++) { // two plies lying side by side
    float s = k == 0 ? -1. : 1., t; vec2 mid = p - n * (s * .092); float dd = cap(mid, a, b, t); float belly = sin(3.14159 * clamp(t, 0., 1.)); vec2 q = mid - n * belly * (bend + s * .014);
    dd = cap(q, a, b, t); float w = .086 + .032 * belly + (h21(vec2(seed, 5. + s)) - .5) * .008; float across = dot(q - a, n) / w, z = sqrt(max(0., 1. - min(1., dd * dd / (w * w)))); if (dd > w) continue;
    float along = dot(q - a, d); float tw = sin((along * 7.2 + across * .62 * s) * 6.2832 + seed * 9.), fibre = sin((along * 23. + across * 2.3) * 6.2832 + seed * 31.);
    vec3 N = normalize(vec3(n * across * .95 + d * (.24 * tw), z + .22)); vec3 Ld = normalize(vec3(-.46, -.62, .78)); float dif = max(dot(N, Ld), 0.), hz = pow(max(dot(N, normalize(Ld + vec3(0, 0, 1.))), 0.), 22.);
    float li = (.30 + .82 * dif) * (.80 + .20 * tw) * (.95 + .05 * fibre) * (.55 + .45 * smoothstep(0., .16, t) * smoothstep(1., .84, t));
    if (z > best.w) best = vec4(1., li, hz * (.6 + .4 * tw) + .12 * z, z);
  } return best;
}
void main(){
  vec4 acc = vec4(0.);
  for (int sy = 0; sy < 4; sy++) for (int sx = 0; sx < 4; sx++) {
    vec2 g = (floor(gl_FragCoord.xy) + (vec2(sx, sy) + .5) / 4.) / uPitch, id = mod(floor(g), ${VAR}.), p = fract(g) - .5; float s = h21(id + .7) * 17.; vec2 j = (vec2(h21(id + 3.1), h21(id + 6.4)) - .5) * .05;
    float e = .415; vec4 lo = strand(p, vec2(-e, -e) + j, vec2(e, e) - j.yx, s), hi = strand(p, vec2(e, -e) + j.yx, vec2(-e, e) - j, s + 4.);
    float t, sh = cap(p - vec2(.035, .05), vec2(e, -e), vec2(-e, e), t), sl = cap(p - vec2(.04, .055), vec2(-e, -e), vec2(e, e), t);
    lo.y *= .42 + .58 * smoothstep(.10, .24, sh); // the upper strand shades the lower one
    float cover = max(lo.x, hi.x), li = hi.x > 0. ? hi.y : lo.y, she = hi.x > 0. ? .5 + .5 * clamp(hi.z, 0., 1.) : .5 - .5 * clamp(lo.z, 0., 1.) * lo.x;
    // cloth: over-under weave with a hole where four stitches meet
    vec2 w = g * 4., wf = fract(w) - .5; float over = mod(floor(w.x) + floor(w.y), 2.); float yarn = over > .5 ? cos(wf.y * 3.14159) * (.72 + .28 * cos(wf.x * 3.14159)) : cos(wf.x * 3.14159) * (.72 + .28 * cos(wf.y * 3.14159));
    vec2 c = .5 - abs(p); float hole = smoothstep(.05, .14, length(c)), cloth = (.25 + .75 * yarn) * hole * (.35 + .65 * smoothstep(.13, .27, min(sh, sl)));
    acc += vec4(li * cover, mix(.5, she, cover), cover, cloth);
  }
  acc /= 16.; o = vec4(acc.b > 0. ? acc.r / max(acc.b, .05) * .8 : 0., acc.gba);
}`;

export default makeCover(() => {
  let tile: Target | null = null;
  return {
    bake: c => (c.w / pitch(c)) * 3,
    pitch: c => [pitch(c), pitch(c)],
    derive: threads,
    layout(c) { const p = pitch(c), n = p * VAR; tile = c.G.target(n, n, 1, { filter: 'near' }); c.G.fill(c.G.prog(TILE).use().f('uPitch', p), tile); return () => { c.G.drop(tile); tile = null; }; },
    cells: {
      size: c => { const p = pitch(c); return [Math.ceil(c.w / p) + 2, Math.ceil(c.h / p) + 2]; },
      glsl: `uniform float uPitch, uPulse, uBass; uniform vec3 uOldT[${THREADS}], uNewT[${THREADS}];
      vec3 near(vec3 c, float n, bool fresh){ vec3 best = vec3(0.); float bd = 1e9; for (int i = 0; i < ${THREADS}; i++) { vec3 t = fresh ? uNewT[i] : uOldT[i], d = t - c; float l = lum(d), m = l * l * 2.2 + dot(d, d) + n * .0004; if (m < bd) { bd = m; best = t; } } return best; }
      void main(){
        ivec2 ij = ivec2(gl_FragCoord.xy); vec2 p = ((vec2(ij) + .5) * uPitch - vec2(uOff)) / uStage; float side = min(uStage.x, uStage.y), d = length((p - .5) * uStage) / side, h = h21(vec2(ij) + 11.);
        float f = swap(clamp(p.x * .55 + p.y * .25 + .2 * h, 0., 1.), 1.2); bool fresh = f > .5; float have = fresh ? uMix.y : uMix.x;
        vec3 c = artLod(p, fresh ? 1. : 0., 1.5), soft = artLod(p, fresh ? 1. : 0., 3.); c = clamp(c + (c - soft) * .4 + (h - .5) * .026, 0., 1.);
        float L = lum(c); vec3 t = near(c, h, fresh); t *= .96 + .08 * h21(vec2(ij) + 5.); float sh = vig(p) * dimmer(p, L) * mix(uMix.x, uMix.y, f);
        // the darkest parts are simply left unstitched: bare black cloth
        float cover = have * smoothstep(.012, .034, max(c.r, max(c.g, c.b)) * mix(1., sh, .5)) * smoothstep(0., .3, abs(f - .5) * 2.);
        float e = rings(d, .12), sweep = exp(-pow((p.x * .8 + p.y * .45 - fract(uTime * .045) * 1.9 + .3) / .11, 2.));
        oC = vec4(t * (1. + uPulse * .05), cover); oX = vec4(clamp(.26 + .24 * sweep + .85 * e + .14 * uPulse, 0., 1.), clamp(.22 + .30 * sweep + .6 * e, 0., 1.), sh, 1.);
      }`,
    },
    show: `uniform sampler2D uCells, uExtra, uTile; uniform int uP; out vec4 o;
    void main(){
      ivec2 q = ivec2(uv * uStage) + uOff, ij = q / uP; vec4 c = texelFetch(uCells, ij, 0), x = texelFetch(uExtra, ij, 0), t = texelFetch(uTile, q % (uP * ${VAR}), 0); float s = t.g * 2. - 1., up = max(s, 0.), lo = max(-s, 0.);
      vec3 yarn = c.rgb * t.r * 1.86 * (.88 + .42 * x.r); float shine = up * x.r + lo * x.g * .8; yarn += (c.rgb * .75 + .16) * shine * (.35 + lum(c.rgb));
      vec3 cloth = vec3(.062, .062, .070) * t.a * (.6 + .5 * x.r); o = vec4(mix(cloth, yarn, t.b * c.a) * x.b, 1.);
    }`,
    step: c => (!c.f.playing || c.env.reduceMotion ? 0 : c.rings.on || c.f.beat.pulse > 0.02 ? 60 : 30),
    uniforms(p, c, pass) {
      const q = c.env.reduceMotion ? 0 : 1;
      if (pass === 'cells') { p.f('uPitch', pitch(c)).f('uPulse', c.f.beat.pulse * q).f('uBass', c.f.beat.bass * q); if (c.old?.aux) p.v3('uOldT', c.old.aux); if (c.now?.aux) p.v3('uNewT', c.now.aux); }
      else p.i('uP', pitch(c)).tex('uTile', tile ? tile.tex[0] : null);
    },
  };
});
