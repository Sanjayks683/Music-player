/**
 * The water: a small stable-fluids simulation (half floats, about 160 cells wide) with a finer sheet of dye on top and a map
 * of how far the letters have been pushed. The map springs back to nothing, so words at rest are never moved by it. Pure
 * decoration: it is emptied after a jump, and left out where half-float targets are missing.
 */
import type { Env } from '../../core/types';
import { PASS_V, type Pane, type Target } from '../neon/kit';

const HEAD = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec2 uE;`;
export const WATER: Record<string, [string, string]> = {
  /** Carry a field along the current. uK: seconds, keep, swell, time */
  carry: [PASS_V, `${HEAD} uniform sampler2D uV; uniform sampler2D uX; uniform vec4 uK; uniform vec2 uA; void main(){ vec2 u=texture(uV,v).xy; o=texture(uX,v-u*uK.x*uA)*uK.y; o.y+=uK.z*sin(v.x*5.+uK.w)*smoothstep(0.,.3,v.y)*smoothstep(1.,.7,v.y); }`],
  /** Dye also drifts on slow eddies that are always there. uK: seconds, keep, eddy strength, time */
  dye: [PASS_V, `${HEAD} uniform sampler2D uV; uniform sampler2D uX; uniform sampler2D uN; uniform vec4 uK; uniform vec2 uA; void main(){ vec2 p=vec2(v.x/uA.x,v.y), n=(texture(uN,p*.6+vec2(uK.w*.006,-uK.w*.009)).xy+texture(uN,p*1.5+vec2(-uK.w*.012,uK.w*.007)).zw*.6)*uK.z; vec2 u=texture(uV,v).xy+n, q=v-u*uK.x*uA*.5; u=texture(uV,q).xy+n; vec4 c=texture(uX,v-u*uK.x*uA); o=max(c*uK.y-.0006,vec4(0)); }`],
  /** How far the letters are pushed: carried, added to, sprung back. */
  push: [PASS_V, `${HEAD} uniform sampler2D uV; uniform sampler2D uX; uniform vec4 uK; uniform vec2 uA; void main(){ vec2 u=texture(uV,v).xy; vec2 d=texture(uX,v-u*uK.x*uA).xy*uK.y+u*uK.x*uK.z; float l=length(d); o=vec4(l>uK.w?d*uK.w/l:d,0,1); }`],
  div: [PASS_V, `${HEAD} uniform sampler2D uV; void main(){ o=vec4(.5*(texture(uV,v+vec2(uE.x,0)).x-texture(uV,v-vec2(uE.x,0)).x+texture(uV,v+vec2(0,uE.y)).y-texture(uV,v-vec2(0,uE.y)).y),0,0,1); }`],
  press: [PASS_V, `${HEAD} uniform sampler2D uV; uniform sampler2D uX; void main(){ o=vec4((texture(uX,v+vec2(uE.x,0)).x+texture(uX,v-vec2(uE.x,0)).x+texture(uX,v+vec2(0,uE.y)).x+texture(uX,v-vec2(0,uE.y)).x-texture(uV,v).x)*.25,0,0,1); }`],
  free: [PASS_V, `${HEAD} uniform sampler2D uV; uniform sampler2D uX; void main(){ vec2 e=min(v,1.-v); o=vec4((texture(uV,v).xy-.5*vec2(texture(uX,v+vec2(uE.x,0)).x-texture(uX,v-vec2(uE.x,0)).x,texture(uX,v+vec2(0,uE.y)).x-texture(uX,v-vec2(0,uE.y)).x))*smoothstep(0.,.02,min(e.x,e.y)),0,1); }`],
  /** A soft dab of force or colour. uB: centre and size in 0..1 of the stage, y up */
  dab: [`#version 300 es
layout(location=0) in vec2 q; out vec2 v; uniform vec4 uB; void main(){ v=q*2.-1.; gl_Position=vec4((uB.xy+v*uB.zw)*2.-1.,0,1); }`, `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec4 uK; uniform float uR; void main(){ float d=dot(v,v),g=exp(-d*4.5)*smoothstep(1.,.7,d); o=uR>0.?vec4(v*uR*exp(-d*4.5),0,0):uK*g; }`],
};

export class Water {
  readonly on: boolean; private flip = new Map<string, number>();
  constructor(private pane: Pane, private env: Env) { this.on = pane.core.half; }
  private grid(small: boolean) { const { env } = this, n = small ? (env.preview ? 72 : 136) : Math.round(env.preview ? 180 : Math.min(500, env.w * 0.31)), a = env.w / env.h; return a > 1 ? [n, Math.max(8, Math.round(n / a))] : [Math.max(8, Math.round(n * a)), n]; }
  private t(name: string, side: number): Target { const small = name !== 'dye', [w, h] = this.grid(small); return this.pane.core.target(`${this.pane.id}${name}${side}`, w, h, true, name === 'dye' ? 'rgba' : 'rg'); }
  private read(name: string) { return this.t(name, this.flip.get(name) ?? 0); }
  private write(name: string) { return this.t(name, 1 - (this.flip.get(name) ?? 0)); }
  private swap(name: string) { this.flip.set(name, 1 - (this.flip.get(name) ?? 0)); }
  get dye() { return this.read('dye').tex; } get push() { return this.read('push').tex; }
  clear() { if (!this.on) return; const { gl } = this.pane; for (const n of ['vel', 'dye', 'push', 'prs']) for (const s of [0, 1]) { this.pane.to(this.t(n, s)); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } }
  /** Add colour or force around a point; page px, radius px. Force is in stage heights a second, y down. */
  dab(to: 'vel' | 'dye', x: number, y: number, r: number, a: number, b: number, c = 0, d = 0, burst = 0) {
    if (!this.on) return; const { pane, env } = this, { gl, core } = pane, u = core.use('dab'); pane.to(this.read(to)); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform4f(u.uB, x / env.w, 1 - y / env.h, r / env.w, r / env.h); if (to === 'vel') gl.uniform4f(u.uK, a, -b, 0, 0); else gl.uniform4f(u.uK, a, b, c, d); gl.uniform1f(u.uR, burst); pane.fill(); gl.disable(gl.BLEND);
  }
  /** Draw straight into the dye with your own program; leaves blending set to add. */
  paint(draw: () => void) { if (!this.on) return; const { gl } = this.pane; this.pane.to(this.read('dye')); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); draw(); gl.disable(gl.BLEND); }
  step(dt: number, now: number, eddy: number, swell: number, keep: number, noise: WebGLTexture, give: number) {
    if (!this.on || dt <= 0) return; const { pane, env } = this, { gl, core } = pane, a = env.h / env.w, [w, h] = this.grid(true); dt = Math.min(dt, 1 / 14); gl.disable(gl.BLEND);
    const run = (prog: string, out: Target, ...tex: (WebGLTexture | null)[]) => { const u = core.use(prog); if (u.uE) gl.uniform2f(u.uE, 1 / w, 1 / h); if (u.uA) gl.uniform2f(u.uA, a, 1); pane.to(out); pane.bind(...tex); return u; }; let u = run('carry', this.write('vel'), this.read('vel').tex, this.read('vel').tex); gl.uniform4f(u.uK, dt, Math.exp(-dt * 0.9), swell * dt, now * 0.7); pane.fill(); this.swap('vel');
    run('div', this.t('dvg', 0), this.read('vel').tex); pane.fill(); for (let i = 0, n = env.preview ? 4 : 5; i < n; i++) { run('press', this.write('prs'), this.t('dvg', 0).tex, this.read('prs').tex); pane.fill(); this.swap('prs'); } run('free', this.write('vel'), this.read('vel').tex, this.read('prs').tex); pane.fill(); this.swap('vel');
    if (give >= 0) { u = run('push', this.write('push'), this.read('vel').tex, this.read('push').tex); gl.uniform4f(u.uK, dt, Math.exp(-dt / 0.42), give, 0.09); pane.fill(); this.swap('push'); }
    u = run('dye', this.write('dye'), this.read('vel').tex, this.read('dye').tex, noise); gl.uniform4f(u.uK, dt, Math.exp(-dt * keep), eddy, now); pane.fill(); this.swap('dye');
  }
}
