/** The edge light: a glowing band hugging the glass, rippling with the music, flowing around the camera notch.
 *  The ripple and the colours live in a small table around the perimeter (computed here); the shader turns it into light
 *  using the distance to the real outline (rounded screen minus notch), so corners and notch never show a seam. */
import { approach, clamp, rng, smooth } from '../core/anim';
import { rgb } from '../core/color';
import type { Env, Frame, RimInstance } from '../core/types';
import { GL, hostCanvas, type Prog } from '../covers/_shared/gl';

const N = 256, TAU = Math.PI * 2;
const VS = `#version 300 es
in vec2 aP; uniform vec2 uR; out vec2 px; void main(){ px = aP; gl_Position = vec4(aP.x / uR.x * 2. - 1., 1. - aP.y / uR.y * 2., 0., 1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 px; out vec4 o;
uniform sampler2D uTab; uniform vec2 uR; uniform vec4 uNotch; uniform vec3 uA, uB; uniform float uCorner, uL, uGlow, uVis, uNr, uSoft, uSeed;
float smin(float a, float b, float k){ float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
void main(){
  float dl = px.x, dr = uR.x - px.x, dt = px.y, db = uR.y - px.y, dx = min(dl, dr), dy = min(dt, db), P = 2. * (uR.x + uR.y);
  // position along the perimeter, clockwise from the top left, as seen from the nearest upright and the nearest level side
  float sx = dl < dr ? P - px.y : uR.x + px.y, sy = dt < db ? px.x : 2. * uR.x + uR.y - px.x, m = min(dx, dy), w = 5. + .8 * m;
  vec4 v = mix(texture(uTab, vec2(sx / P, .5)), texture(uTab, vec2(sy / P, .5)), smoothstep(-w, w, dx - dy));
  vec2 q = uCorner - vec2(dx, dy); float D = uCorner - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
  if (uNotch.z > 0.) { vec2 n = abs(px - uNotch.xy) - uNotch.zw + uNr; D = smin(D, length(max(n, 0.)) + min(max(n.x, n.y), 0.) - uNr, 1.6 * uNr); }
  float e = D - v.x, core = smoothstep(uSoft, -uSoft, e), x = max(e, 0.) / uL, r = mix(.62, 1., uGlow);
  // falloff measured from the reference: a tight bright halo plus a long soft one, gone at 6 % of the width
  float g = (.47 * exp(-x / (.0046 * r)) + .25 * exp(-x / (.0195 * r))) * uGlow * smoothstep(0., .55, 1. - x / (.0625 * r)) * v.y, I = core + (1. - core) * min(g, .9);
  vec2 z = v.zw;
  vec3 c = mix(uA, uB, z.x); float M = max(c.r, max(c.g, c.b)), want = mix(max(uA.r, max(uA.g, uA.b)), max(uB.r, max(uB.g, uB.b)), z.x); c *= want / max(M, .01);
  I *= uVis * z.y; float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uSeed, vec2(.06711056, .00583715)))) - .5; I = I > .002 ? max(I + n / 255. * (1. - core), 0.) : 0.;
  o = vec4(c * I, I * max(want, .02));
}`;

export function createRim(host: HTMLElement, env: Env): RimInstance {
  try { return build(host, env); } catch (e) { console.warn('edge light unavailable:', e); host.textContent = ''; return { restyle() {}, frame() {}, destroy() {} }; }
}

function build(host: HTMLElement, env: Env): RimInstance {
  const canvas = hostCanvas(host), G = new GL(canvas, true), gl = G.gl, tab = new Float32Array(N * 4), r = rng(23);
  let p!: Prog, tex: WebGLTexture | null = null, buf: WebGLBuffer | null = null, count = 0, W = 0, H = 0, L = 1, notch = { x: 0, y: 0, hw: 0, hh: 0, r: 0 }, lost = false, dead = false;
  let a = rgb(env.colors.rimA).map(v => v / 255), b = rgb(env.colors.rimB).map(v => v / 255), vis = 0, flow = 3.1, rot = 0.1, bass = 0, level = 0, one = env.rim.gradient === 1 ? 1 : 0, wait = 0, dirty = true, hidden = false;
  const bumps = Array.from({ length: 4 }, () => ({ s: 0, age: 9, amp: 0 })); let bi = 0;
  // Ripples: a few waves of different length running round at different speeds, some of them backwards.
  const waves = [[2, 0.55, 1], [3, 0.6, -0.7], [5, 0.8, 1.15], [7, 0.55, -0.9], [11, 0.3, 1.4]].map(([k, amp, v]) => ({ k, amp, v, ph: r() * TAU }));

  const boot = () => {
    p = G.prog(FS, VS); tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, N, 1);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); const at = gl.getAttribLocation(p.p, 'aP'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0); gl.clearColor(0, 0, 0, 0); W = 0;
  };
  /** Four strips along the edges plus one patch under the notch; the middle of the screen is never touched. */
  const layout = () => {
    dirty = true; if (lost) return; const n = env.notch, dpr = Math.min(env.dpr, 1.5), cw = Math.max(2, Math.round(env.w * dpr)), ch = Math.max(2, Math.round(env.h * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; } W = env.w; H = env.h; L = Math.max(W, H);
    const S = Math.min(L * 0.086, W / 2, H / 2), q: number[] = [], quad = (x0: number, y0: number, x1: number, y1: number) => { x0 = clamp(x0, 0, W); x1 = clamp(x1, 0, W); y0 = clamp(y0, 0, H); y1 = clamp(y1, 0, H); if (x1 > x0 && y1 > y0) q.push(x0, y0, x1, y0, x0, y1, x0, y1, x1, y0, x1, y1); };
    quad(0, 0, W, S); quad(0, H - S, W, H); quad(0, S, S, H - S); quad(W - S, S, W, H - S); notch = { x: 0, y: 0, hw: 0, hh: 0, r: 0 };
    if (n && n.w > 0 && n.h > 0) {
      // Stretch the notch out through the edge it sits on, so only its inner outline counts.
      const gaps = [n.y, W - n.x - n.w, H - n.y - n.h, n.x], side = gaps.indexOf(Math.min(...gaps)), far = L; let x0 = n.x, y0 = n.y, x1 = n.x + n.w, y1 = n.y + n.h; const deep = side % 2 ? (side === 1 ? W - x0 : x1) : side === 2 ? H - y0 : y1;
      if (side === 0) { quad(x0 - S, S, x1 + S, S + deep); y0 -= far; } else if (side === 2) { quad(x0 - S, H - S - deep, x1 + S, H - S); y1 += far; } else if (side === 3) { quad(S, y0 - S, S + deep, y1 + S); x0 -= far; } else { quad(W - S - deep, y0 - S, W - S, y1 + S); x1 += far; }
      notch = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, r: Math.min(deep * 0.5, L * 0.0085) };
    }
    count = q.length / 2; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q), gl.STATIC_DRAW);
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { if (dead) return; lost = false; G.reset(); boot(); layout(); });
  boot(); layout();

  return {
    restyle: layout,
    frame(f: Frame) {
      if (lost || dead) return; const o = env.rim, dt = f.dt, mode = o.mode, lazy = mode === 'idle' || mode === 'still', calm = env.reduceMotion ? 0.25 : 1, sync = (mode === 'sync' ? 1 : mode === 'default' ? 0.45 : 0) * calm;
      const goal = f.playing ? 1 : lazy ? 0.55 : 0, was = vis; vis += clamp(goal - vis, -dt / 1.2, dt / 0.7);
      if (vis <= 0) { if (!hidden) { hidden = true; canvas.style.visibility = 'hidden'; } return; } if (hidden) { hidden = false; canvas.style.visibility = ''; dirty = true; }
      // Even the still mode creeps: one lap of colour in five minutes and a slow breath, so no pixel holds the same light for hours.
      const run = mode === 'sync' ? 0.075 + 0.20 * level : mode === 'default' ? 0.05 + 0.06 * level : mode === 'idle' ? 0.028 : 0.0022, turn = mode === 'sync' ? 0.05 + 0.09 * level : mode === 'default' ? 0.04 : mode === 'idle' ? 0.022 : 0.0034;
      flow += dt * run * calm; rot = (rot + dt * turn * calm) % 1; bass = approach(bass, f.beat.bass, dt, f.beat.bass > bass ? 0.004 : 0.085); level = approach(level, f.beat.level, dt, f.beat.level > level ? 0.02 : 0.14);
      if (f.seeked) for (const k of bumps) k.age = 9;
      if (f.beat.onset && sync > 0.2 && f.playing) { const k = bumps[(bi = (bi + 1) % bumps.length)]; k.s = r(); k.age = 0; k.amp = (0.65 + 0.65 * f.beat.bass) * sync; }
      for (const k of bumps) k.age += dt;
      const A = rgb(env.colors.rimA), B = rgb(env.colors.rimB); for (let i = 0; i < 3; i++) { const x = approach(a[i], A[i] / 255, dt, 0.28), y = approach(b[i], B[i] / 255, dt, 0.28); if (Math.abs(x - a[i]) + Math.abs(y - b[i]) > 0.002) dirty = true; a[i] = x; b[i] = y; }
      one = approach(one, o.gradient === 1 ? 1 : 0, dt, 0.2);
      wait += dt; if (!dirty && vis === was && wait < (mode === 'still' ? 1 / 12 : mode === 'idle' ? 1 / 60 - 0.004 : 0)) return; wait = 0; dirty = false;

      const mean = L * (0.0010 + 0.0056 * clamp(o.thickness)), top = L * 0.02, breath = mode === 'still' || !f.playing ? 0.86 + 0.14 * Math.sin((f.now * TAU) / 47) : 1, wake = 0.35 + 0.65 * smooth(vis), glowUp = 1 + 0.42 * bass * sync + 0.34 * f.beat.pulse * sync;
      for (let i = 0; i < N; i++) {
        const s = i / N; let n = 0; for (const w of waves) n += w.amp * Math.sin(TAU * (w.k * (s - flow * w.v)) + w.ph + 0.8 * Math.sin(flow * TAU * 0.21 * w.k));
        let h = 0.10 + 1.62 * smooth(0.5 + n * 0.31) ** 1.25;
        if (!sync) h *= 1.22; else {
          h *= 1 + 0.55 * bass * sync + 0.22 * f.beat.pulse * sync; const x = Math.abs(((s * 2) % 2) - 1) * 31, j = Math.floor(x), q = x - j; h += sync * 0.46 * Math.max(0, f.beat.bands[j] * (1 - q) + f.beat.bands[Math.min(31, j + 1)] * q - 0.16); // spectrum wrapped round the frame
          for (const k of bumps) if (k.age < 1.2) { let d = Math.abs(s - k.s); d = Math.min(d, 1 - d); const z = (d - 0.18 * k.age) / (0.024 + 0.03 * k.age); h += k.amp * 1.25 * Math.exp(-z * z) * Math.exp(-k.age / 0.36) * clamp(k.age / 0.008); }
        }
        const t = Math.min(mean * h * wake, top), c = 0.5 - 0.5 * Math.cos(TAU * (s - rot + 0.035 * Math.sin(TAU * (2 * s + flow * 0.7))));
        tab[i * 4] = t; tab[i * 4 + 1] = (0.72 + 0.34 * Math.min(1.8, t / mean)) * glowUp; tab[i * 4 + 2] = smooth(c * 1.3 - 0.15) * (1 - one); tab[i * 4 + 3] = breath * (one ? 1 - one * 0.32 * (1 - smooth(c)) : 1);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT); p.use().tex('uTab', tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, 1, gl.RGBA, gl.FLOAT, tab);
      p.f('uR', W, H).f('uNotch', notch.x, notch.y, notch.hw, notch.hh).f('uNr', notch.r).f('uA', a[0], a[1], a[2]).f('uB', b[0], b[1], b[2]).f('uCorner', L * 0.0105).f('uL', L).f('uGlow', clamp(o.glow)).f('uVis', smooth(vis)).f('uSoft', Math.max(0.55, L * 0.0006)).f('uSeed', Math.floor(f.now * 30) % 64);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
    destroy() { dead = lost = true; G.destroy(); host.textContent = ''; },
  };
}
