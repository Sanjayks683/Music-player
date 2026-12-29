/** The cover as thick wet paint. It melts, churns slowly, and every half minute or so gathers itself back into the picture. Bass pushes blobs out of the
 *  middle, a beat sends a ripple, and a finger or the pen drags the paint along.
 *  The paint is a small grid that remembers, for each spot on the glass, where on the cover its paint came from; the full-size picture is looked up through it. */
import { approach, clamp, smooth } from '../../core/anim';
import { HEAD, type Prog, type Target } from '../_shared/gl';
import { floats, makeFilm, ROOM, setRoom, type Film } from '../relief/film';
import { Painter } from './paint';

const BLOBS = 5, ROUND = 26;
const BASE = `uniform vec2 uStage; float side(){ return min(uStage.x, uStage.y); } vec2 pos(vec2 p){ return (p - .5) * uStage / side(); } vec2 back(vec2 P){ return P * side() / uStage; }`;

/* Pushes that linger: finger and blobs. xy = speed, in short sides per second */
const PUSH = `${HEAD}${BASE}
uniform sampler2D uVel; uniform vec4 uTouch, uBlob[${BLOBS}], uWay[${BLOBS}]; uniform float uDt; out vec4 o;
void main(){
  vec2 e = 1. / vec2(textureSize(uVel, 0)), v = textureLod(uVel, uv, 0.).xy; vec2 q = uv - back(v) * uDt; v = textureLod(uVel, q, 0.).xy * .6 + .1 * (textureLod(uVel, q + vec2(e.x, 0), 0.).xy + textureLod(uVel, q - vec2(e.x, 0), 0.).xy + textureLod(uVel, q + vec2(0, e.y), 0.).xy + textureLod(uVel, q - vec2(0, e.y), 0.).xy); v *= exp(-uDt * 1.7);
  vec2 P = pos(uv); vec2 d = P - uTouch.xy; v = mix(v, uTouch.zw, exp(-dot(d, d) / .0105) * (1. - exp(-uDt * 16.)) * min(1., length(uTouch.zw) * 12.));
  for (int i = 0; i < ${BLOBS}; i++) { vec2 b = P - uBlob[i].xy; float r = uBlob[i].z; v = mix(v, uWay[i].xy, exp(-dot(b, b) / (r * r)) * uWay[i].z * (1. - exp(-uDt * 9.))); }
  o = vec4(v, 0., 1.);
}`;
/* xy = how far the paint here has travelled, z = how thick it is piled up */
const FLOW = `${HEAD}${BASE}
uniform sampler2D uMap, uVel; uniform float uDt, uT, uChurn, uSag, uHold; out vec4 o;
vec2 churn(vec2 p){
  p += .13 * vec2(sin(2.3 * p.y + .21 * uT), sin(1.9 * p.x - .17 * uT + 1.3)); vec2 g = vec2(0.);
  g += vec2(.85, .52) * cos(dot(p, vec2(3.0, 1.8)) + .31 * uT); g += vec2(-.50, .82) * .95 * cos(dot(p, vec2(-2.4, 3.9)) - .27 * uT + 2.); g += vec2(.90, -.42) * .7 * cos(dot(p, vec2(5.6, -2.6)) + .23 * uT + 4.1); g += vec2(.2, -.98) * .6 * cos(dot(p, vec2(1.3, -6.4)) - .35 * uT + .7); g += vec2(.75, .66) * .38 * cos(dot(p, vec2(7.6, 6.7)) + .4 * uT + 5.); return vec2(g.y, -g.x);
}
void main(){
  vec2 P = pos(uv), e = 1. / vec2(textureSize(uMap, 0)); float x = P.x * 7. + 1.7 * sin(P.x * 3.1 + uT * .05), run = .5 + .5 * sin(x + .6 * sin(P.y * 2.)); vec2 v = churn(P) * uChurn + vec2(0., uSag * (run * run - .16)) + textureLod(uVel, uv, 0.).xy;
  vec2 q = uv - back(v) * uDt; vec3 m = textureLod(uMap, q, 0.).xyz, l = textureLod(uMap, q - vec2(e.x, 0), 0.).xyz, r = textureLod(uMap, q + vec2(e.x, 0), 0.).xyz, u = textureLod(uMap, q - vec2(0, e.y), 0.).xyz, d = textureLod(uMap, q + vec2(0, e.y), 0.).xyz;
  vec2 c = m.xy + ((l.xy + r.xy + u.xy + d.xy) * .25 - m.xy) * min(.5, uDt * 2.2); c = (c - v * uDt) * exp(-uHold * uDt); // the first term is what keeps it thick
  vec2 s = 2. * pos(e + .5), X = (r.xy - l.xy) / s.x, Y = (d.xy - u.xy) / s.y; float J = clamp((1. + X.x) * (1. + Y.y) - X.y * Y.x, .15, 6.); o = vec4(c, mix(m.z, .5 * log(J), min(1., uDt * 5.)), 1.);
}`;
/* The grid blown up smoothly: xy = travel, z = height of the surface, w = how far this spot is held back */
const LIE = `${HEAD}${BASE}${ROOM}
uniform sampler2D uMap; uniform vec4 uBlob[${BLOBS}], uRing[4], uTouch; uniform float uPress; out vec4 o;
vec4 cubic(vec2 p){ vec2 z = vec2(textureSize(uMap, 0)), q = p * z - .5, i = floor(q), f = q - i, f2 = f * f, f3 = f2 * f, w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, b = w2 + w3, s = (i - .5 + w1 / a) / z, t = (i + 1.5 + w3 / b) / z;
  return (textureLod(uMap, s, 0.) * a.x + textureLod(uMap, vec2(t.x, s.y), 0.) * b.x) * a.y + (textureLod(uMap, vec2(s.x, t.y), 0.) * a.x + textureLod(uMap, t, 0.) * b.x) * b.y; }
void main(){
  vec4 m = cubic(uv); vec2 P = pos(uv); float h = m.z / (1. + abs(m.z)) * .085, far = length(P);
  for (int i = 0; i < ${BLOBS}; i++) { vec2 d = P - uBlob[i].xy; float r = uBlob[i].z, k = max(0., 1. - dot(d, d) / (r * r)); h += uBlob[i].w * r * k * k * (1.5 - .5 * k); }
  for (int i = 0; i < 4; i++) { float x = (far - uRing[i].x) / (.075 * max(uRing[i].z, 1.)); h += uRing[i].y * .0125 * exp(-x * x) * cos(x * 1.9); }
  vec2 d = P - uTouch.xy; float t = dot(d, d) / .0042; h += uPress * .020 * (exp(-t * .5) * 1.25 - exp(-t) * 1.9); o = vec4(m.xy, h, vig(uv) * room(uv, .22));
}`;
/* What the wet surface does to the light. rgb = reflections, a = light falling on the paint (half scale) */
const GLOSS = `${HEAD}${BASE}
uniform sampler2D uLie, uRa, uRb; uniform vec2 uEye; uniform vec3 uLamp; uniform float uDim, uNew; out vec4 o;
void main(){
  vec2 e = 1.2 / vec2(textureSize(uLie, 0)); vec4 m = textureLod(uLie, uv, 0.), a = textureLod(uLie, uv + vec2(e.x, 0), 0.), b = textureLod(uLie, uv + vec2(0, e.y), 0.), a2 = textureLod(uLie, uv - vec2(e.x, 0), 0.), b2 = textureLod(uLie, uv - vec2(0, e.y), 0.); vec2 s = 2. * pos(e + .5); vec4 X = (a - a2) / s.x, Y = (b - b2) / s.y;
  vec2 q = uv + back(m.xy), r = uNew < .5 ? textureLod(uRa, q, 0.).rg : textureLod(uRb, q, 0.).rg; r = (r - .5) * 2.; r /= max(1. - length(r), .2); r /= 1. + max(m.z, 0.) * 22.; r = vec2(r.x * (1. + X.x) + r.y * X.y, r.x * Y.x + r.y * (1. + Y.y)); // marks stretch with the paint
  vec2 g = vec2(X.z, Y.z); g /= 1. + length(g) * .35; vec3 N = normalize(vec3(-g - r * .8, 1.)); vec2 P = pos(uv); vec3 V = normalize(vec3(uEye - P * .4, 1.)), R = reflect(-V, N), L = normalize(uLamp - vec3(P, 0.)), H = normalize(L + V);
  float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.), n2 = nh * nh, n8 = n2 * n2; n8 *= n8; float n64 = n8 * n8; n64 *= n64; n64 *= n64; float fr = 1. - max(dot(N, V), 0.); fr = .045 + .9 * fr * fr * fr;
  // two tall windows somewhere behind the viewer, and the glow of a room
  vec2 w = vec2(R.x * .94 + R.y * .34, R.y * .94 - R.x * .34) - vec2(-.40, -.36); vec2 k = smoothstep(vec2(.17, .27), vec2(.09, .16), abs(vec2(w.x, w.y))); float win = k.x * k.y * (1. - .55 * smoothstep(.022, .010, abs(w.x))); vec2 w2 = w - vec2(.95, .55); k = smoothstep(vec2(.20, .34), vec2(.05, .10), abs(w2)); float win2 = k.x * k.y;
  vec3 sp = vec3(1., .96, .90) * (win * (.17 + fr) + n64 * .26 + n8 * .035) + vec3(.66, .80, 1.) * win2 * (.06 + fr * .7) + vec3(.55, .60, .70) * fr * .22 * (1. - R.y * .6);
  float bent = clamp(1. + m.z * 5.5, .72, 1.25); o = vec4(sp * m.w * (1. - .45 * uDim) + (h21(gl_FragCoord.xy) - .5) / 255., clamp((.47 + .67 * nl) * bent * .5, 0., 1.));
}`;
const SHOW = `${HEAD}${BASE}
uniform sampler2D uPa, uPb, uLie, uGloss; uniform vec4 uMix; out vec4 o;
void main(){
  vec4 g = textureLod(uGloss, uv, 0.), m = textureLod(uLie, uv, 0.); vec2 from = uv + back(m.xy); if (uMix.z >= 1.) { vec3 c = textureLod(uPb, from, uMix.w).rgb * (g.a * 2.) * m.w; o = vec4((c + g.rgb * (1. - .6 * min(c, 1.))) * uMix.y, 1.); return; } // light paint has little room left for a highlight
  // new paint wells up in pools that spread and join
  vec2 p = uv * uStage / side(); float n = vnoise(p * 3.1 + (from - uv) * 2. + 5.) * .7 + .3 * vnoise(p * 8. + 1.), f = (uMix.z * 1.5 - .25 - n) * 13., k = clamp(f + .5, 0., 1.), lip = exp(-f * f * .8) * min(uMix.x, uMix.y); k = k * k * (3. - 2. * k); float have = mix(uMix.x, uMix.y, k);
  vec3 c = mix(textureLod(uPa, from, uMix.w).rgb * uMix.x, textureLod(uPb, from, uMix.w).rgb * uMix.y, k); c *= (g.a * 2. + lip * .3) * m.w; o = vec4(c + g.rgb * have * (1. - .6 * min(c, 1.)), 1.);
}`;

export default makeFilm(() => {
  let art: Painter, pPush: Prog, pFlow: Prog, pLie: Prog, pGloss: Prog, pShow: Prog, vel: Target[] = [], map: Target[] = [], lie: Target | null = null, gloss: Target | null = null;
  let clock = -2, flow = 0, melt = 0, due = 0, live = 0, level = 0.4, px = 0, py = 0, vx = 0, vy = 0, had = false, fast = 0, soft = 0;
  const blob = new Float32Array(BLOBS * 4), way = new Float32Array(BLOBS * 4), age = new Float32Array(BLOBS).fill(9), turn = new Float32Array(BLOBS), kick = new Float32Array(BLOBS); let nb = 0;
  /** 0 = the picture, 1 = loose paint. Holds, melts, churns, gathers. */
  const loose = (t: number) => { const x = ((t % ROUND) + ROUND) % ROUND; return smooth((x - 3) / 4) * (1 - smooth((x - 17.5) / 2.5)); };
  const swell = (c: Film, dt: number) => {
    const f = c.f; if (f.beat.onset && c.go > 0.5 && !c.env.preview) { const i = nb++ % BLOBS; age[i] = 0; turn[i] = nb * 2.39996 + 0.5 * Math.sin(nb * 1.7); kick[i] = 0.35 + 0.65 * f.beat.bass; }
    for (let i = 0; i < BLOBS; i++) {
      const a = (age[i] += dt), p = clamp(a / 2.6), out = 1 - (1 - p) ** 2.2, R = 0.05 + (0.34 + 0.16 * kick[i]) * out, wide = c.w / c.side, th = turn[i], sx = Math.cos(th) * (0.75 + 0.25 * wide), sy = Math.sin(th);
      blob[i * 4] = sx * R; blob[i * 4 + 1] = sy * R; blob[i * 4 + 2] = 0.075 + 0.085 * Math.sin(Math.min(1, p * 1.25) * Math.PI * 0.5) * (0.6 + 0.4 * kick[i]); blob[i * 4 + 3] = p < 1 ? (0.2 + 0.12 * melt) * kick[i] * smooth(a / 0.22) * (1 - p) ** 1.3 * c.go : 0;
      const sp = p < 1 ? 0.30 * (1 - p) ** 1.2 : 0; way[i * 4] = sx * sp; way[i * 4 + 1] = sy * sp; way[i * 4 + 2] = p < 1 ? (1 - p) * kick[i] * c.go * (0.12 + 0.78 * melt) : 0;
    }
  };
  const base = (p: Prog, c: Film) => p.use().f('uStage', c.w, c.h);
  return {
    fade: 2.1, res: 0.75,
    build(c) { const G = c.G; art = new Painter(G); pPush = G.prog(PUSH); pFlow = G.prog(FLOW); pLie = G.prog(LIE); pGloss = G.prog(GLOSS); pShow = G.prog(SHOW); vel = []; map = []; lie = gloss = null; },
    size(c) {
      const G = c.G, L = Math.max(c.w, c.h), fit = (long: number): [number, number] => { const k = Math.min(1, long / L); return [Math.max(8, Math.round(c.w * k)), Math.max(8, Math.round(c.h * k))]; }; G.drop(...vel, ...map, lie, gloss);
      vel = [0, 1].map(() => floats(G, ...fit(128))); map = [0, 1].map(() => floats(G, ...fit(256), { bits: 32 })); lie = floats(G, ...fit(Math.max(288, L * 0.33))); gloss = G.target(...fit(Math.max(440, L * 0.56)));
    },
    bake: () => 1400,
    derive(_, p) { p.made = art.mix(p); },
    // A new cover arrives whole, stays a few seconds, then melts.
    fresh() { clock = -4; },
    step(c) {
      const f = c.f, dt = f.dt, P = f.pointer, s = Math.min(c.env.w, c.env.h), x = (P.x - c.env.w / 2) / s, y = (P.y - c.env.h / 2) / s, on = P.power > 0.02 && P.down; level = approach(level, f.beat.level, dt, 0.8);
      if (on && had && dt > 0) { vx = approach(vx, clamp((x - px) / dt, -2.2, 2.2), dt, 0.03); vy = approach(vy, clamp((y - py) / dt, -2.2, 2.2), dt, 0.03); if (Math.hypot(vx, vy) > 0.02) { live = Math.max(live, 5); fast = 1.2; } } else { vx = approach(vx, 0, dt, 0.04); vy = approach(vy, 0, dt, 0.04); } had = on; px = x; py = y; if (P.power > 0.01) { fast = Math.max(fast, 0.15); live = Math.max(live, 0.5); }
      // Louder and denser passages run faster, but never fast.
      const pace = c.go * (0.62 + 0.75 * level); clock += dt * c.go * (0.85 + 0.3 * level); flow += dt * pace; melt = loose(clock) * c.go; if (c.go > 0) live = Math.max(live, 6); live = Math.max(0, live - dt); fast = Math.max(0, fast - dt); due += dt; swell(c, dt); soft = approach(soft, Math.max(0, melt * 1.9 - Math.max(0, Math.log2(1400 / Math.max(c.w, c.h)))), dt, 0.9); // colours run into each other while the paint is loose
      return fast > 0 ? 60 : live > 0 ? 30 : 0;
    },
    draw(c) {
      const G = c.G, f = c.f, k = c.env.tilt, dt = Math.min(due, 0.1), pace = 0.62 + 0.75 * level, s = Math.min(c.env.w, c.env.h), tx = (f.pointer.x - c.env.w / 2) / s, ty = (f.pointer.y - c.env.h / 2) / s; due = 0;
      if (dt > 0 && live > 0) {
        G.fill(base(pPush, c).tex('uVel', vel[0].tex[0]).f('uTouch', tx, ty, vx, vy).v4('uBlob', blob).v4('uWay', way).f('uDt', dt), vel[1]); vel.reverse();
        G.fill(base(pFlow, c).tex('uMap', map[0].tex[0]).tex('uVel', vel[0].tex[0]).f('uDt', dt).f('uT', flow * 1.5).f('uChurn', (0.05 * melt + 0.0035 * c.go) * pace).f('uSag', 0.09 * melt * pace).f('uHold', 0.85 - 0.76 * melt), map[1]); map.reverse();
      }
      G.fill(setRoom(base(pLie, c), c).tex('uMap', map[0].tex[0]).v4('uBlob', blob).v4('uRing', c.rings.v).f('uTouch', tx, ty, 0, 0).f('uPress', f.pointer.power), lie);
      const t = c.phase; G.fill(base(pGloss, c).tex('uLie', lie!.tex[0]).tex('uRa', c.old ? (c.old.made[1] as Target).tex[0] : null).tex('uRb', c.now ? (c.now.made[1] as Target).tex[0] : null).f('uEye', -k.x * 0.6 + 0.09 * Math.sin(t * 0.13), -k.y * 0.6 + 0.07 * Math.cos(t * 0.11)).f('uLamp', -0.55 - k.x * 0.7 + 0.25 * Math.sin(t * 0.1), -0.62 - k.y * 0.6, 0.62).f('uDim', c.dim).f('uNew', c.old ? c.fade : 1), gloss);
      G.fill(base(pShow, c).tex('uPa', c.old ? (c.old.made[0] as Target).tex[0] : null).tex('uPb', c.now ? (c.now.made[0] as Target).tex[0] : null).tex('uLie', lie!.tex[0]).tex('uGloss', gloss!.tex[0]).f('uMix', c.old ? 1 : 0, c.now ? 1 : 0, c.fade, soft), null);
    },
  };
});
