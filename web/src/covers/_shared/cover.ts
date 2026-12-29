/** Everything the five cover styles share: canvas, cross-fades, slow drift, darkening for lyrics, and drawing only when the picture changes. */
import { approach, clamp, smooth } from '../../core/anim';
import type { CoverInstance, CoverModule, Env, Frame } from '../../core/types';
import { Composer, type Comp } from './compose';
import { GL, HEAD, hostCanvas, type Prog, type Target } from './gl';

/** GLSL available to every style: `art(uv)` samples the cross-faded, drifting composition, `shade(uv)` is the darkening, `rings(d)` the beat waves. */
const LIB = `${HEAD}
uniform sampler2D uA, uB; uniform vec4 uMix, uDrift, uTone; uniform vec2 uVig, uStage; uniform float uTime; uniform vec4 uRing[4]; uniform ivec2 uOff;
vec2 moved(vec2 p){ return (p - .5 - uDrift.yz) / uDrift.x + .5; }
/* f = 0 old cover, 1 new cover */
vec3 artMix(vec2 p, float f){ p = moved(p); vec3 c = vec3(0.); if (f < 1. && uMix.x > 0.) c += texture(uA, p).rgb * (1. - f); if (f > 0. && uMix.y > 0.) c += texture(uB, p).rgb * f; return c; }
vec3 artLod(vec2 p, float f, float lod){ p = moved(p); vec3 c = vec3(0.); if (f < 1. && uMix.x > 0.) c += textureLod(uA, p, lod).rgb * (1. - f); if (f > 0. && uMix.y > 0.) c += textureLod(uB, p, lod).rgb * f; return c; }
/* per-cell cross-fade: cells switch at slightly different moments, h = 0..1 */
float swap(float h, float spread){ return clamp((uMix.z * (1. + spread) - h * spread), 0., 1.); }
/* edges and lower third fall away */
float vig(vec2 p){
  float b = smoothstep(.40, 1.05, p.y), s = 1. - .66 * b * (.55 + .45 * b); vec2 e = smoothstep(vec2(.46), vec2(1.08), abs(p - .5) * 2.);
  s *= 1. - uVig.x * e.x; s *= 1. - uVig.y * e.y; return s * (1. - .16 * smoothstep(.16, 0., p.y));
}
/* room for lyrics: darker through the middle, and bright shapes (L) are held back more than dark ones */
float dimmer(vec2 p, float L){ float y = (p.y - .5) / .34, band = exp(-y * y); return (1. - uTone.x * (.74 + .16 * band)) * uTone.y / (1. + uTone.x * 1.15 * L); }
float shade(vec2 p){ return vig(p) * dimmer(p, .35); }
/* waves running out from the middle, one per beat; d in units of the short side */
float rings(float d, float width){ float e = 0.; for (int i = 0; i < 4; i++) { float x = (d - uRing[i].x) / (width * uRing[i].z); e += uRing[i].y * exp(-x * x); } return e; }
`;

/** Beat waves. Two or three are usually on screen at once. */
export class Rings {
  readonly v = new Float32Array(16); private age = [9, 9, 9, 9]; private amp = [0, 0, 0, 0]; private n = 0; on = false;
  constructor(private speed = 0.95, private life = 1.35) { this.clear(); }
  step(f: Frame, strength = 1) {
    if (f.beat.onset && strength > 0) { this.n = (this.n + 1) % 4; this.age[this.n] = 0; this.amp[this.n] = strength * (0.55 + 0.45 * f.beat.bass); } this.on = false;
    for (let i = 0; i < 4; i++) { const a = (this.age[i] += f.dt), p = clamp(a / this.life); this.v[i * 4] = this.speed * a * (1.12 - 0.12 * p); this.v[i * 4 + 1] = p < 1 ? this.amp[i] * (1 - p) ** 1.4 * clamp(a / 0.05) : 0; this.v[i * 4 + 2] = 1 + p * 0.9; if (p < 1 && this.amp[i] > 0) this.on = true; }
  }
  /** Widths stay above zero: the shaders divide by them. */
  clear() { this.age.fill(9); this.on = false; for (let i = 0; i < 4; i++) { this.v[i * 4 + 1] = 0; this.v[i * 4 + 2] = this.v[i * 4 + 3] = 1; } }
}

export interface Ctx { G: GL; env: Env; /** device px */ w: number; h: number; f: Frame; rings: Rings; now: Comp | null; old: Comp | null; /** 0..1 cross-fade */ fade: number; /** whole-pixel offset of the grid; creeps by a pixel now and then so the same subpixels never stay dark for months */ ox: number; oy: number }
export interface Style {
  /** Width in px of the baked composition. */
  bake(c: Ctx): number;
  /** Cell pass: one texel per dot, letter, bulb or stitch. Writes oC and oX. */
  cells?: { glsl: string; size(c: Ctx): [number, number] };
  /** Screen pass: reads uCells / uExtra, or the art directly. Writes `o`. */
  show: string;
  /** Soft copy of the cells for glows, as uBloom. */
  bloom?: boolean;
  still?(env: Env): boolean;
  /** (Re)create textures that depend on size. Return a cleanup. */
  layout?(c: Ctx): () => void;
  /** Extra data derived from new art. */
  derive?(px: Uint8ClampedArray): Float32Array;
  /** Advance state; return redraws per second needed for anything beyond the slow drift (0 = nothing moves). */
  step?(c: Ctx): number;
  uniforms?(p: Prog, c: Ctx, pass: 'cells' | 'show'): void;
  pitch?(c: Ctx): [number, number];
}

const BLUR = `${HEAD}
uniform sampler2D uSrc; uniform vec2 uDir; out vec4 o;
void main(){ vec2 z = uDir / vec2(textureSize(uSrc, 0)); vec4 c = texture(uSrc, uv) * .1964; 
  c += (texture(uSrc, uv + z * 1.4117) + texture(uSrc, uv - z * 1.4117)) * .2969; c += (texture(uSrc, uv + z * 3.2941) + texture(uSrc, uv - z * 3.2941)) * .0945; c += (texture(uSrc, uv + z * 5.1765) + texture(uSrc, uv - z * 5.1765)) * .0104; o = c; }`;
const FADE = 0.9;

export const makeCover = (mk: () => Style): CoverModule => ({
  create(host, env) { try { return new Cover(host, env, mk()); } catch (e) { console.warn('cover style unavailable:', e); host.textContent = ''; return { setCover() {}, restyle() {}, frame() {}, destroy() {} }; } },
});

class Cover implements CoverInstance {
  private canvas: HTMLCanvasElement; private G!: GL; private comp!: Composer; private c: Ctx; private pCells: Prog | null = null; private pShow!: Prog; private pBlur: Prog | null = null;
  private cells: Target | null = null; private soft: Target[] = []; private undo?: () => void; private img: ImageBitmap | null = null;
  private w = 0; private h = 0; private dpr = 0; private go = 0; private phase = 0; private dim = -1; private exposure = 1; private dirty = true; private wait = 0; private drawn = false; private lost = false; private creep = 0; private creepN = 0;
  constructor(private host: HTMLElement, private env: Env, private s: Style) {
    this.canvas = hostCanvas(host);
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.G.reset(); this.c.now = this.c.old = null; this.cells = null; this.soft = []; this.undo = undefined; this.init(); const i = this.img; this.img = null; try { this.setCover(i); } catch { /* the bitmap was closed meanwhile; the next song brings a new one */ } this.c.fade = 1; });
    this.c = { G: null as unknown as GL, env, w: 1, h: 1, f: null as unknown as Frame, rings: new Rings(), now: null, old: null, fade: 1, ox: 0, oy: 0 };
    this.G = new GL(this.canvas, false); this.init();
  }
  private init() {
    const G = this.G; this.c.G = G; this.comp = new Composer(G); this.pShow = G.prog(`${LIB}${this.s.show}`); this.pCells = this.s.cells ? G.prog(`${LIB}layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oX;\n${this.s.cells.glsl}`) : null;
    if (this.s.bloom) this.pBlur = G.prog(BLUR); this.w = 0; this.restyle();
  }
  restyle() {
    const e = this.env, c = this.c; this.dirty = true; if (this.lost || (e.w === this.w && e.h === this.h && e.dpr === this.dpr)) return;
    this.w = e.w; this.h = e.h; this.dpr = e.dpr; c.w = this.canvas.width = Math.max(2, Math.round(e.w * e.dpr)); c.h = this.canvas.height = Math.max(2, Math.round(e.h * e.dpr));
    this.undo?.(); this.G.drop(this.cells, ...this.soft); this.cells = null; this.soft = [];
    if (this.s.cells) { const [a, b] = this.s.cells.size(c); this.cells = this.G.target(a, b, 2, { filter: this.s.bloom ? 'linear' : 'near' }); if (this.s.bloom) this.soft = [this.G.target(a, b, 1), this.G.target(a, b, 1)]; }
    this.undo = this.s.layout?.(c); for (const k of [c.now, c.old]) if (k) { this.G.drop(k.t); k.t = this.comp.bake(k.art, k.aspect, e.w, e.h, this.s.bake(c)); }
  }
  setCover(img: ImageBitmap | null) {
    if (img === this.img) return; this.img = img; if (this.lost) return; const c = this.c, G = this.G, p = smooth(c.fade); let next: Comp | null = null;
    if (img) { const a = this.comp.load(img); next = { t: this.comp.bake(a.art, a.aspect, this.env.w, this.env.h, this.s.bake(c)), art: a.art, aspect: a.aspect, lum: a.lum, aux: this.s.derive?.(a.px) }; }
    // A new cover arriving mid-fade: carry on from exactly what is on screen.
    if (c.fade < 1 && c.now && c.old) { const t = this.comp.blend(c.old.t.tex[0], c.now.t.tex[0], p, c.now.t); G.drop(c.now.t); c.now.t = t; }
    if (c.old) G.drop(c.old.t, c.old.art); c.old = c.now; c.now = next; c.fade = this.drawn ? 0 : 1; this.dirty = true;
  }
  frame(f: Frame, dim: number) {
    if (this.lost || !this.G) return; const c = this.c, e = this.env, still = this.s.still?.(e) ?? false; c.f = f;
    if (c.fade < 1) { c.fade = Math.min(1, c.fade + f.dt / FADE); this.dirty = true; }
    if (c.fade >= 1 && c.old) { this.G.drop(c.old.t, c.old.art); c.old = null; this.dirty = true; }
    this.go = approach(this.go, f.playing && !still && !e.reduceMotion ? 1 : 0, f.dt, 0.45); if (this.go < 0.004) this.go = 0; this.phase += f.dt * this.go;
    const d = this.dim < 0 ? dim : approach(this.dim, dim, f.dt, 0.11), dd = Math.abs(d - dim) < 0.002 ? dim : d; if (dd !== this.dim) this.dirty = true; this.dim = dd;
    // Bright, pale covers need more darkening under white lyrics than dark ones.
    const lumi = c.now ? c.now.lum : 0, want = 1 - dim * (1 - Math.min(1, 0.62 / Math.max(lumi, 0.05))), x = !this.drawn ? want : approach(this.exposure, want, f.dt, 0.25); if (Math.abs(x - this.exposure) > 0.0015) this.dirty = true; this.exposure = x;
    if (!still && !e.reduceMotion) c.rings.step(f); else c.rings.clear();
    if ((this.creep += f.dt) > 75) { this.creep = 0; this.creepN++; const [a, b] = this.s.pitch?.(c) ?? [1, 1]; c.ox = this.creepN % a; c.oy = Math.floor(this.creepN / a) % b; this.dirty = true; }
    const fps = Math.max(this.s.step?.(c) ?? 0, this.go > 0 ? 30 : 0); this.wait += f.dt;
    if (!this.dirty && (!fps || !c.now || this.wait < 1 / fps - 0.004)) return;
    this.dirty = false; this.wait = 0; this.draw();
  }
  private common(p: Prog) {
    const c = this.c, k = Math.sin((this.phase / 20) * Math.PI - Math.PI / 2) * 0.5 + 0.5, tall = this.h > this.w;
    p.use().tex('uA', c.old?.t.tex[0] ?? null).tex('uB', c.now?.t.tex[0] ?? null).f('uMix', c.old ? 1 : 0, c.now ? 1 : 0, c.fade < 1 ? smooth(c.fade) : 1, c.fade)
      .f('uDrift', 1.015 + 0.045 * k, -0.012 * k, -0.008 * k, k).f('uTone', this.dim, this.exposure, 0, 0).f('uVig', tall ? 0.18 : 0.52, tall ? 0.3 : 0).f('uStage', c.w, c.h).f('uTime', c.f.now).v4('uRing', c.rings.v).i('uOff', c.ox, c.oy); return p;
  }
  private draw() {
    const G = this.G, c = this.c; this.drawn = true;
    if (this.pCells && this.cells) {
      const p = this.common(this.pCells); this.s.uniforms?.(p, c, 'cells'); G.fill(p, this.cells);
      if (this.pBlur) { G.fill(this.pBlur.use().tex('uSrc', this.cells.tex[1]).f('uDir', 1, 0), this.soft[0]); G.fill(this.pBlur.use().tex('uSrc', this.soft[0].tex[0]).f('uDir', 0, 1), this.soft[1]); }
    }
    const p = this.common(this.pShow); if (this.cells) p.tex('uCells', this.cells.tex[0]).tex('uExtra', this.cells.tex[1]); if (this.soft[1]) p.tex('uBloom', this.soft[1].tex[0]); this.s.uniforms?.(p, c, 'show'); G.fill(p, null);
  }
  destroy() { if (!this.G) return; this.lost = true; this.G.destroy(); this.c.now = this.c.old = null; }
}
