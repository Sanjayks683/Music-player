/** The cover as it is: art in the middle, mirrored outward, edges melting away, drifting very slowly. */
import { makeCover } from '../_shared/cover';
export default makeCover(() => ({
  bake: c => Math.min(c.w, 2600),
  show: `out vec4 o;
  void main(){ vec3 c = artMix(uv, uMix.z); c *= vig(uv) * dimmer(uv, lum(c)); float n = h21(gl_FragCoord.xy + fract(uTime) * 61.) + h21(gl_FragCoord.yx + 17.3) - 1.; o = vec4(c + n / 255., 1.); }`,
}));
