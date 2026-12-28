/** The cover as a hexagonal field of tiny round dots: size follows brightness, beats swell or draw through them. */
import { clamp, outCubic, rng } from '../../core/anim';
import { rgb } from '../../core/color';
import type { Env } from '../../core/types';
import { makeCover, type Ctx } from '../_shared/cover';

/** Dot pitch and row height in whole/half device pixels, so every dot is drawn alike and no moiré appears. */
const grid = (c: Ctx): [number, number] => { const p = Math.max(4, Math.round(0.00285 * Math.max(c.w, c.h))); return [p, Math.round(p * 0.866 * 2) / 2]; };
const mode = (e: Env) => e.opts.microdots || 'bloom';
const SEG = 7, FADE = 2.6, DRAW = 0.3;

export default makeCover(() => {
  const seg = new Float32Array(SEG * 4), info = new Float32Array(SEG * 4), pts: { x: number; y: number; age: number }[] = [], r = rng(41); let ac = [1, 1, 1], power = 0, kick = 0;
  /** Next stop for the travelling line: a fair hop away, inside the screen, not doubling back on itself. */
  const next = (asp: [number, number]) => {
    const a = pts[pts.length - 1], b = pts[pts.length - 2]; let best = { x: 0, y: 0, age: 0 }, score = -1e9;
    for (let i = 0; i < 9; i++) { const x = 0.09 + r() * 0.82, y = 0.1 + r() * 0.72, d = Math.hypot((x - a.x) * asp[0], (y - a.y) * asp[1]), back = b ? Math.hypot((x - b.x) * asp[0], (y - b.y) * asp[1]) : 1, s = -Math.abs(d - 0.42) + Math.min(back, 0.4) * 0.8 + r() * 0.12; if (s > score) { score = s; best = { x, y, age: 0 }; } }
    return best;
  };
  return {
    bake: c => (c.w / grid(c)[0]) * 2,
    pitch: c => { const [p, q] = grid(c); return [p, Math.round(q * 2)]; },
    still: e => mode(e) === 'off',
    cells: {
      size: c => { const [p, q] = grid(c); return [Math.ceil(c.w / p) + 3, Math.ceil(c.h / q) + 4]; },
      glsl: `uniform vec2 uPitch; uniform vec4 uSeg[${SEG}], uInfo[${SEG}], uFinger; uniform vec3 uInk; uniform float uKick, uBass; uniform int uMode;
      void main(){
        ivec2 ij = ivec2(gl_FragCoord.xy); vec2 px = (vec2(ij) - 1. + vec2((ij.y & 1) == 1 ? .5 : 0., 0.)) * uPitch - vec2(uOff), p = px / uStage;
        float side = min(uStage.x, uStage.y), d = length((p - vec2(.5, .47)) * uStage) / side; vec2 pp = p * uStage / side;
        float f = swap(clamp(d * .9, 0., 1.) * .8 + .2 * h21(vec2(ij)), .7);
        vec3 c = artLod(p, f, 1.), soft = artLod(p, f, 3.); c = max(c + (c - soft) * .34, 0.); c *= vig(p) * dimmer(p, lum(c));
        float e = 0., core = 0., halo = 0.;
        if (uMode == 0) { e = rings(d, .085); e += .10 * uKick * exp(-d * 2.2); }
        else if (uMode == 1) for (int i = 0; i < ${SEG}; i++) if (uInfo[i].x > 0.) {
          vec2 a = uSeg[i].xy, b = uSeg[i].zw, ab = b - a, q = pp - a; float t = clamp(dot(q, ab) / max(dot(ab, ab), 1e-5), 0., 1.), m = length(q - ab * t);
          float w = .0030 * (.6 + uInfo[i].x), near = mix(.55, 1., t); core = max(core, uInfo[i].x * near * smoothstep(w * 2.1, w * .5, m)); halo = max(halo, uInfo[i].x * near * exp(-m / .035));
          float n = length(pp - b), k = uInfo[i].y; core = max(core, k * smoothstep(.0125, .0085, n)); core = max(core, uInfo[i].z * smoothstep(.0045, .0015, abs(n - .012 - .06 * (1. - uInfo[i].z)))); halo = max(halo, k * exp(-n / .05));
        }
        e += .9 * uFinger.w * exp(-dot(pp - uFinger.xy, pp - uFinger.xy) / .012);
        float L = lum(c), v = pow(clamp(L, 0., 1.), .55);
        float r = mix(.235, .485, smoothstep(.0, .95, v)) + uBass * .012; r += e * (.05 + .07 * v) + halo * .09 * (.4 + v);
        c *= 1.32 - .30 * v; c *= 1. + (e * 1.0 + halo) * (1.15 - .75 * v); c += uInk * halo * (.10 + .22 * halo) + soft * shade(p) * e * .15;
        float M = max(c.r, max(c.g, c.b)); if (M > 1.) c = mix(c / M, vec3(1.), min(.45, (M - 1.) * .35)); // brighten without shifting the hue
        c = mix(c, uInk * 1.1, core); r = mix(r, .60, core);
        c *= smoothstep(.004, .03, max(c.r, max(c.g, c.b))); // true black stays off
        oC = vec4(c, clamp(r, 0., .625) * 1.6); oX = vec4(c * .055 + uInk * halo * halo * .05, 1.);
      }`,
    },
    show: `uniform sampler2D uCells, uExtra; uniform vec2 uPitch; out vec4 o;
    void main(){
      vec2 px = vec2(uv.x, uv.y) * uStage + vec2(uOff); float y = px.y / uPitch.y; int j = int(floor(y)) + 1; float ds = 1e9; ivec2 at = ivec2(0);
      for (int k = 0; k < 2; k++) { int row = j + k; float sh = (row & 1) == 1 ? .5 : 0.; float i = floor(px.x / uPitch.x - sh + .5); vec2 g = vec2(i + sh, float(row - 1)) * uPitch - px; float m = dot(g, g); if (m < ds) { ds = m; at = ivec2(int(i) + 1, row); } }
      vec4 c = texelFetch(uCells, at, 0); float r = c.a * .625 * uPitch.x, a = clamp(r - sqrt(ds) + .5, 0., 1.);
      o = vec4(mix(texelFetch(uExtra, at, 0).rgb, c.rgb, a), 1.);
    }`,
    step(c) {
      const f = c.f, b = f.beat, asp: [number, number] = [c.w / Math.min(c.w, c.h), c.h / Math.min(c.w, c.h)]; ac = rgb(c.env.colors.accent).map(v => v / 255); const M = Math.max(...ac, 0.01); ac = ac.map(v => 0.45 + 0.6 * (v / M)); kick = b.pulse; power = f.pointer.power;
      let busy = power > 0.01;
      if (mode(c.env) === 'nodes' && !c.env.reduceMotion) {
        if (!pts.length) pts.push({ x: 0.5, y: 0.45, age: 9 }); for (const p of pts) p.age += f.dt; if (b.onset) { pts.push(next(asp)); if (pts.length > SEG + 1) pts.shift(); }
        info.fill(0); for (let i = 1; i < pts.length; i++) { const p = pts[i], a = pts[i - 1], k = i - 1, q = outCubic(p.age / DRAW), v = clamp(1 - p.age / FADE) ** 1.5; seg[k * 4] = a.x * asp[0]; seg[k * 4 + 1] = a.y * asp[1]; seg[k * 4 + 2] = (a.x + (p.x - a.x) * q) * asp[0]; seg[k * 4 + 3] = (a.y + (p.y - a.y) * q) * asp[1]; info[k * 4] = v * Math.min(1, p.age / 0.03 + 0.2); info[k * 4 + 1] = v * (0.5 + 0.5 * q); info[k * 4 + 2] = p.age > DRAW * 0.7 ? clamp(1 - (p.age - DRAW * 0.7) / 0.5) : 0; busy ||= v > 0; }
      } else pts.length = 0;
      return mode(c.env) === 'off' ? (busy ? 60 : 0) : busy || c.rings.on || b.pulse > 0.02 ? 60 : 0;
    },
    uniforms(p, c) {
      const [a, b] = grid(c), s = Math.min(c.env.w, c.env.h), m = mode(c.env), P = c.f.pointer; p.f('uPitch', a, b);
      p.v4('uSeg', seg).v4('uInfo', info).f('uInk', ac[0], ac[1], ac[2]).f('uFinger', P.x / s, P.y / s, 0, power).i('uMode', m === 'nodes' ? 1 : m === 'off' || c.env.reduceMotion ? 2 : 0).f('uKick', m === 'off' ? 0 : kick).f('uBass', m === 'off' ? 0 : c.f.beat.bass);
    },
  };
});
