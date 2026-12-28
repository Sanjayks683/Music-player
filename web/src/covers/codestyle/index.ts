/** The cover drawn in monospaced text: a brightness ramp for tone, slashes and bars along edges, and code crawling through the mid-tones. */
import { rng } from '../../core/anim';
import { MONO } from '../../core/fonts';
import { makeCover, type Ctx } from '../_shared/cover';
import type { Tex } from '../_shared/gl';

const grid = (c: Ctx): [number, number] => { const L = Math.max(c.w, c.h), w = Math.max(4, Math.round(0.0038 * L)); return [w, Math.max(7, Math.round((w * 9.5) / 5.7))]; };
const CW = 256, CH = 61;
/** Everyday-looking code, written for this. */
const SNIPS = ['let glow = 0.85', 'const beat = bands[2] * gain;', 'if (moon > 0.4) { hold(); }', 'for (let i = 0; i < 32; i++)', 'return mix(a, b, t);', 'await rain.settle(120);', 'phase += dt * 0.18;', 'fn sway(x: f32) -> f32 {', 'while (night) { sing(); }', 'draw(lines, { size: 64 })', 'ring.push([x, y, age]);', '// keep the last word lit', 'export const hum = 60;', 'val next = queue.peek()', 'self.level = max(lo, hi)', 'grid[row][col] ?? " "', 'clamp(v, 0.0, 1.0)', 'light.color = warm(0.7);', 'def drift(p, q):', 'yield from chorus(3)', 'case .quiet: fade(1.2)', 'switch (mode) { default: }', 'smoothstep(.2, .9, r)', 'onBeat(() => ripple(4));', 'let words = line.split(" ")', 'type Star = { x: number }', 'canvas.save(); rotate(8);', 'sum += abs(wave[k]);', 'echo "$verse" >> tape', 'SELECT line FROM night', 'x = (x * 31 + 7) % 255;', 'try { play(song) } catch {}', 'struct Lamp { on: bool }', 'delay(16).then(tick);'];
const code = () => { const r = rng(9), b = new Uint8Array(CW * CH); for (let y = 0; y < CH; y++) { let s = ''; while (s.length < CW) s += SNIPS[Math.floor(r() * SNIPS.length)] + ' '.repeat(1 + Math.floor(r() * 4)); for (let x = 0; x < CW; x++) b[y * CW + x] = Math.min(94, Math.max(0, s.charCodeAt(x) - 32)); } return b; };

export default makeCover(() => {
  let atlas: Tex | null = null, text: Tex | null = null, ready = document.fonts.check(`600 12px ${MONO}`), redraw = false;
  if (!ready) document.fonts.load(`600 12px ${MONO}`, 'Aa@#/').then(() => { ready = redraw = true; }, () => {});
  const glyphs = (c: Ctx) => {
    const [w, h] = grid(c), cv = new OffscreenCanvas(w * 16, h * 6), x = cv.getContext('2d', { alpha: false })!; x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.font = `600 ${(w / 0.6).toFixed(2)}px ${MONO}`; const up = Math.round(h * 0.77);
    for (let i = 1; i < 95; i++) { const a = (i % 16) * w, b = (i >> 4) * h; x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.fillText(String.fromCharCode(32 + i), a + w / 2, b + up); x.restore(); }
    return c.G.image(cv, cv.width, cv.height, { filter: 'near' });
  };
  return {
    bake: c => (c.w / grid(c)[0]) * 3,
    pitch: grid,
    layout(c) { atlas = glyphs(c); text = c.G.bytes(code(), CW, CH, 1, { filter: 'near' }); redraw = false; return () => { c.G.drop(atlas, text); atlas = text = null; }; },
    cells: {
      size: c => { const [w, h] = grid(c); return [Math.ceil(c.w / w) + 2, Math.ceil(c.h / h) + 2]; },
      glsl: `uniform vec2 uCell; uniform sampler2D uCode; uniform float uPulse;
      const int RAMP[10] = int[10](0, 14, 26, 13, 29, 11, 10, 79, 3, 32); // space . : - = + * o # @
      float at(vec2 p, vec2 d, float f){ return lum(artLod(p + d * uCell.y * .62 / uStage, f, 1.6)); }
      void main(){
        ivec2 ij = ivec2(gl_FragCoord.xy); vec2 p = ((vec2(ij) + .5) * uCell - vec2(uOff)) / uStage; float side = min(uStage.x, uStage.y), d = length((p - .5) * uStage) / side, h = h21(vec2(ij));
        float f = swap(h * .75 + .25 * p.y, .8), turn = 4. * f * (1. - f), sh = vig(p);
        vec3 c = artLod(p, f, 1.5); float L0 = lum(c), L = L0 * sh, dk = dimmer(p, L0), e = rings(d, .07);
        float a = at(p, vec2(-1, -1), f), b = at(p, vec2(0, -1), f), k = at(p, vec2(1, -1), f), l = at(p, vec2(-1, 0), f), r = at(p, vec2(1, 0), f), m = at(p, vec2(-1, 1), f), n = at(p, vec2(0, 1), f), o = at(p, vec2(1, 1), f);
        vec2 g = vec2(k + 2. * r + o - a - 2. * l - m, m + 2. * n + o - a - 2. * b - k) * .25; float G = length(g), rel = G / (L0 + .10);
        float v = pow(clamp(L, 0., 1.), .58) + e * .22; int t = L < .006 && e < .05 ? 0 : RAMP[clamp(int(v * 8.9 + .6 + (h - .5) * .9 + (vnoise(vec2(ij) * vec2(.13, .31) + uTime * vec2(.21, -.13)) - .5) * 2.2), 1, 9)];
        // code drifts through dim, calm patches; every row crawls at its own pace
        float row = h21(vec2(ij.y, 3.7)), patches = vnoise(vec2(ij) * vec2(.045, .15) + vec2(uTime * .035, -uTime * .05)); bool dim = L > .012 && L < .5;
        int cx = ij.x + int(floor(uTime * mix(-3.5, 3.5, row) + row * 977.)); cx = ((cx % ${CW}) + ${CW}) % ${CW}; int word = int(texelFetch(uCode, ivec2(cx, (ij.y * 7 + 3) % ${CH}), 0).r * 255. + .5);
        bool talk = dim && patches > .70 - uPulse * .015 && rel < .40; if (talk) t = word;
        bool edge = !talk && rel > .20 && G * sh > .010; if (edge) { vec2 q = abs(g); t = q.x < .40 * q.y ? (abs(n - L0) > 2.2 * abs(L0 - b) && g.y > 0. ? 63 : 13) : q.y < .40 * q.x ? 92 : g.x * g.y > 0. ? 15 : 60; }
        if ((turn > .02 && h21(vec2(ij) + floor(uTime * 24.)) < turn) || (e > .28 && h21(vec2(ij) + floor(uTime * 12.)) < (e - .25) * .35)) t = L > .006 && word > 0 ? word : t;
        vec3 hue = c / max(max(c.r, max(c.g, c.b)), .02); float up = pow(clamp(L, 0., 1.), .50) * (edge ? 1.34 : 1.20) + (talk ? .05 : 0.); up *= (1. + e * .85 + uPulse * .06) * pow(dk, .88);
        hue = mix(hue, vec3(1.), .12 * smoothstep(.1, .8, L) + min(.3, e * .25)); c = min(hue * up, 1.);
        oC = vec4(c, float(t) / 255.); oX = vec4(artLod(p, f, 2.5) * sh * dk * (.05 + .13 * L + e * .08), 1.);
      }`,
    },
    show: `uniform sampler2D uCells, uExtra, uAtlas; uniform ivec2 uSize; out vec4 o;
    void main(){ ivec2 q = ivec2(uv * uStage) + uOff, ce = q / uSize, lp = q - ce * uSize; vec4 c = texelFetch(uCells, ce, 0); int g = int(c.a * 255. + .5); float a = texelFetch(uAtlas, ivec2(g & 15, g >> 4) * uSize + lp, 0).r; o = vec4(texelFetch(uExtra, ce, 0).rgb + c.rgb * a, 1.); }`,
    step(c) { if (redraw && atlas) { c.G.drop(atlas); atlas = glyphs(c); redraw = false; return 999; } return !c.f.playing || c.env.reduceMotion ? 0 : c.rings.on || c.f.beat.pulse > 0.02 ? 60 : 30; },
    uniforms(p, c, pass) { const [w, h] = grid(c); if (pass === 'cells') p.f('uCell', w, h).tex('uCode', text).f('uPulse', c.env.reduceMotion ? 0 : c.f.beat.pulse); else p.i('uSize', w, h).tex('uAtlas', atlas); },
  };
});
