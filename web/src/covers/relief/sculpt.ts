/** Turns a cover into a carved surface: what stands out from the background rises, light parts stand above dark ones, and only edges that
 *  matter are kept, so faces and lettering read as sculpture instead of noise. Runs once per cover. */
import type { GL, Prog, Target } from '../_shared/gl';
import { HEAD } from '../_shared/gl';
import { ART, floats, GAUSS, placeArt, type Film, type Plate } from './film';

const N = 32, T = 48;
/** The background, guessed from the rim of the picture: each point takes the colours of the border nearest to it, so a sky that changes from top
 *  to bottom still counts as sky. */
function backdrop(px: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(N * N * 4), rim: number[] = []; for (let i = 0; i < T; i++) for (const [x, y] of [[i, 0], [i, T - 1], [0, i], [T - 1, i]]) rim.push(x, y);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * T - 0.5, y = ((j + 0.5) / N) * T - 0.5; let r = 0, g = 0, b = 0, w = 0;
    // The bottom edge counts for less: people and buildings usually stand on it.
    for (let k = 0; k < rim.length; k += 2) { const dx = rim[k] - x, dy = rim[k + 1] - y, q = (rim[k + 1] === T - 1 ? 0.35 : 1) / (dx * dx + dy * dy + 6) ** 1.6, p = (rim[k + 1] * T + rim[k]) * 4; r += px[p] * q; g += px[p + 1] * q; b += px[p + 2] * q; w += q; }
    const o = (j * N + i) * 4; out[o] = r / w; out[o + 1] = g / w; out[o + 2] = b / w; out[o + 3] = 255;
  } return out;
}
/** Darkest and lightest tones worth stretching to the full height. */
function range(px: Uint8ClampedArray): [number, number] {
  const l = new Float32Array(T * T); for (let i = 0; i < l.length; i++) l[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255; l.sort();
  const a = l[(l.length * 0.03) | 0], b = l[(l.length * 0.97) | 0], m = (a + b) / 2, h = Math.max(0.2, (b - a) / 2); return [m - h, m + h];
}

/* r = height signal, g = brightness */
const SIGNAL = `${HEAD}${ART}
uniform sampler2D uPic, uBack; uniform vec2 uRange; out vec4 o;
void main(){
  vec3 c = textureLod(uPic, uv, 0.).rgb, b = textureLod(uBack, toArt(uv), 0.).rgb, d = textureLod(uPic, uv, 1.6).rgb - b; float L = clamp((lum(c) - uRange.x) / (uRange.y - uRange.x), -.1, 1.1);
  float q = dot(d * d, vec3(.9, 1.2, .8)), M = 1. - exp(-q / .055); // how much this stands out from the background
  o = vec4(.50 * M + .62 * L, L, M, 1.);
}`;
/* How busy each neighbourhood is, at the two finest levels. */
const BUSY = `${HEAD} uniform sampler2D u0, u1, u2; out vec4 o; void main(){ float a = texture(u0, uv).r, b = texture(u1, uv).r, c = texture(u2, uv).r; o = vec4(abs(a - b), abs(b - c), 0., 1.); }`;
/* Levels of a pyramid, fine to coarse. Small differences are dropped (grain, JPEG blocks, 8-bit steps), big ones are held back,
   and where everything is busy (leaves, gravel, crowds) the detail calms down so shapes win over texture. */
const HEIGHT = `${HEAD}${ART}
uniform sampler2D u0, u1, u2, u3, uBusy; uniform vec4 uKeep; out vec4 o;
float core(float d, float t){ return d * d * d / (d * d + t * t); } float soft(float d, float k){ return d / (1. + abs(d) * k); }
void main(){
  float a = texture(u0, uv).r, b = texture(u1, uv).r, c = texture(u2, uv).r, d = texture(u3, uv).r; vec2 e = texture(uBusy, uv).rg;
  float h = soft(core(c - d, .008), 1.3) * uKeep.z + soft(core(b - c, .014), 1.6) * uKeep.y / (1. + pow(e.g * 26., 2.)) + soft(core(a - b, .024), 2.4) * uKeep.x / (1. + pow(e.r * 44., 2.));
  // past the edge of the real cover the mirrored part sinks back into the plain sheet
  vec2 m = abs((uv - .5) * uSpan) * 2.; o = vec4(d * uKeep.w + h * (1. - .92 * smoothstep(1., 1.26, max(m.x, m.y))), a, 0., 1.);
}`;
/* rg = slope per short side, b = height, a = how open the spot is (0 deep in a groove, .5 flat, 1 on a ridge) */
const SLOPE = `${HEAD}
uniform sampler2D uH, uSoft, uSkin; uniform float uSide; uniform vec2 uWave; out vec4 o; float at(int x, int y){ return texelFetch(uH, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), textureSize(uH, 0) - 1), 0).r; }
void main(){
  float a = at(-1, -1), b = at(0, -1), c = at(1, -1), d = at(-1, 0), e = at(1, 0), f = at(-1, 1), g = at(0, 1), h = at(1, 1), m = at(0, 0);
  o = vec4((texture(uSkin, uv * uWave + .37).rg - .5) * 5.2 + vec2(3. * (c - a) + 10. * (e - d) + 3. * (h - f), 3. * (f - a) + 10. * (g - b) + 3. * (h - c)) / 32. * uSide, m, .5 + (m - texture(uSoft, uv).r) * 2.6);
}`;

export class Sculptor {
  private sig: Prog; private gau: Prog; private bus: Prog; private hei: Prog; private slo: Prog;
  constructor(private G: GL) { this.sig = G.prog(SIGNAL); this.gau = G.prog(HEAD + GAUSS); this.bus = G.prog(BUSY); this.hei = G.prog(HEIGHT); this.slo = G.prog(SLOPE); }
  /** Blurred copy; `sigma` in units of the short side. Works at whatever smaller size is enough for that much blur. */
  blur(src: Target, sigma: number): Target {
    const G = this.G, px = sigma * Math.min(src.w, src.h), k = Math.min(1, 3 / px), w = Math.max(8, src.w * k), h = Math.max(8, src.h * k), a = floats(G, w, src.h), b = floats(G, w, h);
    G.fill(this.gau.use().tex('uSrc', src.tex[0]).f('uDir', 1, 0).f('uSig', px), a); G.fill(this.gau.use().tex('uSrc', a.tex[0]).f('uDir', 0, 1).f('uSig', px), b); G.drop(a); return b;
  }
  /** `keep` = share of each level, fine to coarse. `skin` is a repeating bump texture; enlarged, it makes the sheet gently uneven, as cast metal is. */
  carve(c: Film, p: Plate, keep: [number, number, number, number], skin: Target): Target {
    const G = this.G, back = G.bytes(backdrop(p.px), N, N, 4, { filter: 'linear' }), [lo, hi] = range(p.px), w = p.pic.w, h = p.pic.h, s = floats(G, w, h);
    G.fill(placeArt(this.sig.use(), c, p.aspect).tex('uPic', p.pic.tex[0]).tex('uBack', back).f('uRange', lo, hi), s);
    const l = [0.0013, 0.0046, 0.016, 0.058].map(q => this.blur(s, q)), e0 = floats(G, w / 2, h / 2), H = floats(G, w, h); G.fill(this.bus.use().tex('u0', l[0].tex[0]).tex('u1', l[1].tex[0]).tex('u2', l[2].tex[0]), e0); const e1 = this.blur(e0, 0.035);
    G.fill(placeArt(this.hei.use(), c, p.aspect).tex('u0', l[0].tex[0]).tex('u1', l[1].tex[0]).tex('u2', l[2].tex[0]).tex('u3', l[3].tex[0]).tex('uBusy', e1.tex[0]).f('uKeep', ...keep), H);
    const soft = this.blur(H, 0.02), out = floats(G, w, h); G.fill(this.slo.use().tex('uH', H.tex[0]).tex('uSoft', soft.tex[0]).tex('uSkin', skin.tex[0]).f('uWave', (w / Math.min(w, h)) * 0.4, (h / Math.min(w, h)) * 0.4).f('uSide', Math.min(w, h)), out); G.drop(back, s, ...l, e0, e1, H, soft); return out;
  }
}
