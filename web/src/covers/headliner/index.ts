/** The cover on a stadium screen: square LED bulbs with hot centres, dark gaps, light spilling between them and panel seams. */
import { makeCover, type Ctx } from '../_shared/cover';

const pitch = (c: Ctx) => Math.max(5, Math.round(0.0071 * Math.max(c.w, c.h)));
const PX = 16, PY = 12; // bulbs per panel

export default makeCover(() => ({
  bake: c => (c.w / pitch(c)) * 3,
  pitch: c => [pitch(c), pitch(c)],
  bloom: true,
  cells: {
    size: c => { const p = pitch(c); return [Math.ceil(c.w / p) + 2, Math.ceil(c.h / p) + 2]; },
    glsl: `uniform float uPitch, uPulse, uBass, uCalm;
    void main(){
      ivec2 ij = ivec2(gl_FragCoord.xy); vec2 p = ((vec2(ij) + .5) * uPitch - vec2(uOff)) / uStage; float side = min(uStage.x, uStage.y), d = length((p - .5) * uStage) / side, h = h21(vec2(ij) + 3.);
      // a new cover is written panel by panel, top to bottom, like a controller refreshing the wall
      vec2 pan = floor(vec2(ij) / vec2(${PX}., ${PY}.)); float f = swap(clamp(p.y * .7 + .3 * h21(pan + 9.), 0., 1.), .9);
      vec3 c = artLod(p, f, 1.4), soft = artLod(p, f, 3.2); c = max(c + (c - soft) * .45, 0.); float y0 = lum(c); c = max(mix(vec3(y0), c, 1.22), 0.);
      c = pow(c, vec3(1.22)) * vig(p) * dimmer(p, y0) * 1.0; float e = rings(d, .13);
      c *= 1. + uPulse * .24 + uBass * .08 + e * .85; float M = max(c.r, max(c.g, c.b)); if (M > 1.) c = mix(c / M, vec3(1.), min(.35, (M - 1.) * .3));
      float row = float(ij.y) / (uStage.y / uPitch), scan = fract(row * .5 - uTime * .11 * uCalm), roll = exp(-pow((scan - .5) * 26., 2.));
      c *= .955 + .09 * h + .02 * sin(float(ij.y) * 1.7 + uTime * 31. * uCalm) * uCalm; c *= .975 + .05 * h21(pan); c *= 1. + roll * .11;
      if (h > .9988) c *= .45; // a tired bulb here and there
      oC = vec4(c, 1.); oX = vec4(c * c, 1.);
    }`,
  },
  show: `uniform sampler2D uCells, uExtra, uBloom; uniform float uPitch, uPulse; out vec4 o;
  void main(){
    vec2 q = uv * uStage + vec2(uOff), g = q / uPitch; ivec2 ij = ivec2(g); vec2 l = fract(g) - .5; vec3 c = texelFetch(uCells, ij, 0).rgb, glow = sqrt(texture(uBloom, g / vec2(textureSize(uBloom, 0))).rgb);
    float px = 1. / uPitch, M = max(c.r, max(c.g, c.b)); vec2 a = abs(l) - vec2(.245); float box = length(max(a, 0.)) + min(max(a.x, a.y), 0.) - .125; // 0.74 of the pitch, rounded corners
    float body = clamp(.5 - box / px, 0., 1.), r2 = dot(l, l), hot = exp(-r2 * 13.), lens = clamp(-box / .10, 0., 1.);
    vec3 bulb = c * (.60 + .20 * lens + .42 * hot); bulb += (vec3(1.) - bulb) * hot * M * M * .30; // white-hot in the middle when driven hard
    bulb += vec3(.016, .017, .020) * (1. - M) * (.5 + .5 * lens) * shade(uv) * step(.001, uMix.x + uMix.y); // the lens itself, barely visible when off
    vec3 gap = glow * (.115 + .10 * uPulse) * exp(-max(box, 0.) * 7.); vec2 pan = mod(floor(q / uPitch), vec2(${PX}., ${PY}.)); vec2 seam = step(vec2(.5) - 1.01 * px, -l) * step(pan, vec2(.5)); gap *= 1. - .8 * max(seam.x, seam.y);
    o = vec4(mix(gap, bulb, body) + glow * (.085 + .06 * uPulse) * (1. - .5 * body), 1.);
  }`,
  step: c => (!c.f.playing || c.env.reduceMotion ? 0 : c.rings.on || c.f.beat.pulse > 0.02 ? 60 : 30),
  uniforms(p, c) { const q = c.env.reduceMotion ? 0 : 1; p.f('uPitch', pitch(c)).f('uPulse', c.f.beat.pulse * q).f('uBass', c.f.beat.bass * q).f('uCalm', q); },
}));
