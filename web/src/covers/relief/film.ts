/** Shared by Relief and Liquid: a canvas that keeps the current and the leaving cover, fades between them, eases the darkening for lyrics,
 *  and asks its look to draw only when something on screen can have changed. */
import { approach, smooth } from '../../core/anim';
import type { CoverInstance, CoverModule, Env, Frame } from '../../core/types';
import { artSpan, Composer } from '../_shared/compose';
import { Rings } from '../_shared/cover';
import { GL, hostCanvas, type Prog, type Target, type Tex } from '../_shared/gl';

/** One cover on the bench: the edge-to-edge picture plus whatever the look worked out from it. */
export interface Plate { pic: Target; art: Tex; aspect: number; /** average brightness 0..1 */ lum: number; /** 48 x 48 thumbnail */ px: Uint8ClampedArray; made: (Target | Tex)[] }
export interface Film {
  G: GL; env: Env; /** device px */ w: number; h: number; /** short side in device px */ side: number; f: Frame; rings: Rings; now: Plate | null; old: Plate | null; /** 0..1 */ fade: number; dim: number;
  /** Eases 0..1 with playing; 0 in reduced motion. */ go: number; /** Seconds of playing so far. */ phase: number; 
}
export interface Look {
  /** Seconds a new cover takes to replace the old one. */
  fade: number;
  /** Share of the panel's resolution worth drawing: 1, or less for soft pictures. */
  res: number;
  /** Compile programs and make textures that do not depend on size. Runs again after a lost context. */
  build(c: Film): void;
  /** Make (or remake) textures that depend on size. */
  size?(c: Film): void;
  /** Longest side in px of the baked picture. */
  bake(c: Film): number;
  /** Fill plate.made. */
  derive(c: Film, p: Plate): void;
  /** A different cover (or none) has just been set. */
  fresh?(c: Film): void;
  /** Advance state; return redraws per second needed right now, 0 when nothing moves. */
  step(c: Film): number;
  draw(c: Film): void;
}

/** Float render target. Falls back to 8 bits where float rendering is missing (no known tablet, but it must not go black). */
export function floats(G: GL, w: number, h: number, o: { bits?: 16 | 32; near?: boolean; mirror?: boolean } = {}): Target {
  const g = G.gl, full = !!g.getExtension('EXT_color_buffer_float'), half = full || !!g.getExtension('EXT_color_buffer_half_float'), deep = o.bits === 32 && full && (o.near || !!g.getExtension('OES_texture_float_linear')); w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
  const fb = g.createFramebuffer()!, t = g.createTexture()!, T = g.TEXTURE_2D, k = o.near ? g.NEAREST : g.LINEAR, m = o.mirror ? g.MIRRORED_REPEAT : g.CLAMP_TO_EDGE; g.bindFramebuffer(g.FRAMEBUFFER, fb); g.activeTexture(g.TEXTURE0); g.bindTexture(T, t);
  g.texStorage2D(T, 1, deep ? g.RGBA32F : half ? g.RGBA16F : g.RGBA8, w, h); g.texParameteri(T, g.TEXTURE_MIN_FILTER, k); g.texParameteri(T, g.TEXTURE_MAG_FILTER, k); g.texParameteri(T, g.TEXTURE_WRAP_S, m); g.texParameteri(T, g.TEXTURE_WRAP_T, m);
  g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, T, t, 0); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); return { fb, tex: [{ t, w, h }], w, h };
}

/** Where the art sits in the baked picture, for shaders that need to go back to art coordinates (see ART in this file). */
export const placeArt = (p: Prog, c: Film, aspect: number) => { const s = artSpan(c.env.w, c.env.h, aspect); return p.f('uSpan', s.sx, s.sy).f('uCrop', s.crop > 1 ? 1 / s.crop : 1, s.crop > 1 ? 1 : s.crop); };
export const ART = `uniform vec2 uSpan, uCrop; vec2 toArt(vec2 p){ vec2 q = abs(mod((p - .5) * uSpan + 1.5, 2.) - 1.); return (q - .5) * uCrop + .5; }`;
/** One direction of a Gaussian blur; uSig in texels of the source. */
export const GAUSS = `uniform sampler2D uSrc; uniform vec2 uDir; uniform float uSig; out vec4 o;
void main(){ vec2 z = uDir / vec2(textureSize(uSrc, 0)); vec4 c = vec4(0.); float w = 0., st = max(uSig * .42, .75); for (int i = -7; i <= 7; i++) { float d = float(i) * st, g = exp(-.5 * d * d / (uSig * uSig)); c += textureLod(uSrc, uv + z * d, 0.) * g; w += g; } o = c / w; }`;
/** The way every style falls away toward the edges and makes room for lyrics. L = brightness of what is there, 0..1. */
export const ROOM = `uniform vec2 uVig; uniform float uDim, uExpo;
float vig(vec2 p){ float b = smoothstep(.42, 1.06, p.y), s = 1. - .6 * b * (.55 + .45 * b); vec2 e = smoothstep(vec2(.46), vec2(1.08), abs(p - .5) * 2.); return s * (1. - uVig.x * e.x) * (1. - uVig.y * e.y) * (1. - .14 * smoothstep(.16, 0., p.y)); }
float room(vec2 p, float L){ float y = (p.y - .5) / .34; return (1. - uDim * (.72 + .17 * exp(-y * y))) * uExpo / (1. + uDim * 1.3 * L); }`;

const SPARE = 3;
export const makeFilm = (mk: () => Look): CoverModule => ({
  create(host, env) { try { return new Projector(host, env, mk()); } catch (e) { console.warn('cover style unavailable:', e); host.textContent = ''; return { setCover() {}, restyle() {}, frame() {}, destroy() {} }; } },
});

class Projector implements CoverInstance {
  private canvas: HTMLCanvasElement; private comp!: Composer; private c: Film; private img: ImageBitmap | null = null; private queue: (Plate | null)[] = []; private lost = false; private dirty = true; private drawn = false; private wait = 0; private creep = 0; private creepN = 0; private sw = 0; private sh = 0; private sd = 0; private tx = 0; private ty = 0;
  constructor(host: HTMLElement, private env: Env, private look: Look) {
    this.canvas = hostCanvas(host); const G = new GL(this.canvas, false);
    this.c = { G, env, w: 1, h: 1, side: 1, f: null as unknown as Frame, rings: new Rings(), now: null, old: null, fade: 1, dim: -1, go: 0, phase: 0 };
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; G.reset(); this.c.now = this.c.old = null; this.queue = []; this.init(); const i = this.img; this.img = null; try { this.setCover(i); } catch { /* the bitmap was closed meanwhile; the next song brings a new one */ } this.c.fade = 1; });
    this.init();
  }
  private init() { this.comp = new Composer(this.c.G); this.look.build(this.c); this.sw = 0; this.restyle(); }
  restyle() {
    const e = this.env, c = this.c; this.dirty = true; if (this.lost || (e.w === this.sw && e.h === this.sh && e.dpr === this.sd)) return;
    this.sw = e.w; this.sh = e.h; this.sd = e.dpr; const st = this.canvas.style, k = this.look.res, w = Math.round(e.w * e.dpr) + 2 * SPARE, h = Math.round(e.h * e.dpr) + 2 * SPARE;
    // A few spare px all round, so the picture can creep without showing an edge.
    st.inset = 'auto'; st.left = st.top = `${-SPARE / e.dpr}px`; st.width = `${w / e.dpr}px`; st.height = `${h / e.dpr}px`; c.w = this.canvas.width = Math.max(2, Math.round(w * k)); c.h = this.canvas.height = Math.max(2, Math.round(h * k)); c.side = Math.min(c.w, c.h);
    this.look.size?.(c); for (const p of [c.now, c.old, ...this.queue]) if (p) { c.G.drop(p.pic, ...p.made); p.made = []; p.pic = this.bake(p.art, p.aspect); this.look.derive(c, p); }
  }
  private bake(art: Tex, aspect: number) { const c = this.c, k = Math.min(1, this.look.bake(c) / Math.max(c.w, c.h)); return this.comp.bake(art, aspect, this.env.w, this.env.h, c.w * k); }
  private drop(p: Plate | null) { if (p) this.c.G.drop(p.pic, p.art, ...p.made); }
  setCover(img: ImageBitmap | null) {
    if (img === this.img) return; this.img = img; if (this.lost) return; const c = this.c; let next: Plate | null = null;
    if (img) { const a = this.comp.load(img); next = { ...a, pic: this.bake(a.art, a.aspect), made: [] }; this.look.derive(c, next); }
    this.queue.forEach(p => this.drop(p)); this.queue = [next]; if (c.fade >= 1) this.advance(); this.dirty = true;
  }
  /** Bring on the cover that is waiting. One that arrives during a fade lets it finish quickly first, so nothing ever jumps. */
  private advance() { const c = this.c; if (!this.queue.length) return; const p = this.queue.pop()!; this.drop(c.old); c.old = c.now; c.now = p; c.fade = this.drawn && (c.old || p) ? 0 : 1; this.look.fresh?.(c); }
  frame(f: Frame, dim: number) {
    if (this.lost) return; const c = this.c, e = this.env, calm = e.reduceMotion; c.f = f;
    if (c.fade < 1) { c.fade = Math.min(1, c.fade + (f.dt / this.look.fade) * (this.queue.length ? 5 : 1)); this.dirty = true; }
    if (c.fade >= 1) { if (c.old) { this.drop(c.old); c.old = null; this.dirty = true; } this.advance(); }
    c.go = approach(c.go, f.playing && !calm ? 1 : 0, f.dt, 0.4); if (c.go < 0.004) c.go = 0; c.phase += f.dt * c.go;
    let d = c.dim < 0 ? dim : approach(c.dim, dim, f.dt, 0.11); if (Math.abs(d - dim) < 0.002) d = dim; if (d !== c.dim) this.dirty = true; c.dim = d;
    if (calm) { c.rings.clear(); c.rings.v.fill(0); } else c.rings.step(f);
    // Every minute or so everything moves over by one pixel, around a small loop.
    if ((this.creep += f.dt) > 70) { this.creep = 0; const a = (++this.creepN % 16) * (Math.PI / 8), d = e.dpr; this.canvas.style.translate = `${Math.round(2.4 * Math.sin(a)) / d}px ${Math.round(2.4 * (1 - Math.cos(a)) * 0.5) / d}px`; }
    const t = e.tilt; if (Math.abs(t.x - this.tx) + Math.abs(t.y - this.ty) > 0.0015) { this.tx = t.x; this.ty = t.y; this.dirty = true; }
    const fps = c.now || c.old ? this.look.step(c) : 0; this.wait += f.dt; if (!this.dirty && (!fps || this.wait < 1 / fps - 0.004)) return;
    this.dirty = false; this.wait = 0; this.drawn = true; this.look.draw(c);
  }
  destroy() { this.lost = true; this.c.G.destroy(); this.c.now = this.c.old = null; this.queue = []; }
}
/** Uniforms for ROOM. Pale covers are held back a little more under lyrics. */
export const setRoom = (p: Prog, c: Film) => { const tall = c.h > c.w, k = faded(c), L = (c.now?.lum ?? 0) * k + (c.old?.lum ?? 0) * (1 - k); return p.f('uVig', tall ? 0.18 : 0.5, tall ? 0.3 : 0).f('uDim', c.dim).f('uExpo', 1 - c.dim * (1 - Math.min(1, 0.6 / Math.max(L, 0.05)))); };
/** Cross-fade weight, eased. */
export const faded = (c: Film) => (c.fade < 1 ? smooth(c.fade) : 1);
