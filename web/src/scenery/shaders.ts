/** GLSL for the scenery. Particles are stateless: each one's place follows from its number and the (warped) song time. */

const LIB = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
// uG0: width, height, unit, warped time.  uG1: track rate, 1/columns, 1/rows, wind travelled.  uG2: brightness in the middle, darkness, master, flash.  uG3: song size, eyelids, wind now, device pixels per px
uniform vec4 uG0, uG1, uG2, uG3;
#define SZ uG0.xy
#define U uG0.z
#define T uG0.w
const float TAU = 6.2831853;
vec3 h33(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return .55 * vn(p) + .28 * vn(p * 2.1 + 7.3) + .17 * vn(p * 4.3 + 3.1); }
// Words sit in the middle: full light near the edges, dimmed behind them.
float edge(vec2 P){ vec2 a = P / SZ * 2. - 1.; a *= a; return mix(uG2.x, 1., smoothstep(.2, .92, 1. - (1. - a.y) * (1. - a.x * a.x))); }
float swell(float x, float l){ return .56 * sin(x * (2.9 + l * .8) + T * (.5 + .12 * l) + l * 2.1) + .3 * sin(x * (6.1 - l * .7) - T * (.74 + .1 * l) + l * 4.) + .12 * sin(x * 13.7 + T * 1.4 + l); }
`;

/* ------------------------------------------------ particles ------------------------------------------------ */
/** Kinds, in the order of the switch below. */
export const K = { rain: 0, splash: 1, snow: 2, dust: 3, ember: 4, burst: 5, petal: 6, confetti: 7, star: 8, shoot: 9, plane: 10, bubble: 11, gold: 12, glint: 13, tear: 14, shard: 15, crack: 16, bolt: 17, ring: 18, slash: 19, bird: 20, butterfly: 21, city: 22, tower: 23, house: 24, car: 25, train: 26, lane: 27, ticks: 28, frost: 29, bokeh: 30, fly: 31, mote: 32, moon: 33, boat: 34, pop: 35, streak: 36, breeze: 37 } as const;
/** Shapes, in the order of the fragment switch. */
export const S = { disc: 0, line: 1, stroke: 2, glow: 3, petal: 4, leaf: 5, rect: 6, star: 7, bubble: 8, drop: 9, shard: 10, beam: 11, band: 12, bird: 13, butterfly: 14, house: 15, frost: 16, bokeh: 17, moon: 18, splash: 19, boat: 20 } as const;

export const SPRITE_VS = LIB + `
layout(location = 0) in vec4 aS;
uniform sampler2D uTrack;
uniform vec4 uD[5]; // kind, shape, row, count | four parameters | three colours (a = how solid)
uniform vec4 uSeed; // every song scatters things its own way
uniform vec4 uEv[8]; // events: age, seed, strength, side
out vec2 q; flat out vec4 vC, vP; flat out vec2 vPx; flat out int vS;
float amt(float tau){ return textureLod(uTrack, vec2((tau * uG1.x + .5) * uG1.y, (uD[0].z + .5) * uG1.z), 0.).r; }
float windAt(float tau){ return textureLod(uTrack, vec2((tau * uG1.x + .5) * uG1.y, 1. - .5 * uG1.z), 0.).r * 2. - 1.; }
vec2 rot2(float a){ return vec2(cos(a), sin(a)); }
void main(){
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  int kind = int(uD[0].x + .5), I = gl_InstanceID; vS = int(uD[0].y + .5);
  float N = uD[0].w, rank = (float(I) + .5) / N, a = 0., W = SZ.x, H = SZ.y, m = 40. * U; vec4 s = fract(aS + uSeed), A = uD[1];
  vec2 P = vec2(-1e4), X = vec2(1, 0), Z = vec2(1); vec4 C = uD[2]; vP = vec4(0); bool raw = false; float body = 1.;
  #define ON(x) smoothstep(rank * .94, rank * .94 + .06, x)
  switch(kind){
  case 0: { // rain: long streaks, near ones longer, faster and brighter
    float d = s.z * s.z, v = (980. + 1000. * d) * U, len = mix(30., 128., d) * U * uG3.x, L = H + len * 1.4, per = L / v, ph = T / per + s.x * 7.31, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xy * 91., n));
    float born = T - p * per, w = windAt(born); vec2 dir = normalize(vec2(w * .42, 1.)); float sl = dir.x / dir.y * L;
    P = vec2(r.x * (W + abs(sl)) - max(sl, 0.) + p * sl, -len * .7 + p * L); X = vec2(dir.y, -dir.x); Z = vec2(max(.62, mix(.6, 1.15, d) * U), len * .5);
    a = ON(amt(born)) * mix(.26, .78, d) * (.65 + .35 * r.y); break; }
  case 1: { // where the drops land: a small crown and a ring on wet ground
    float per = .36 + .22 * s.y, ph = T / per + s.x * 5.7, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xz * 57., n)); float z = r.y * r.y;
    P = vec2(r.x * W, H * (.997 - .085 * r.y)); float k = mix(1.25, .5, r.y) * U; Z = vec2(17., 13.) * k; P.y -= Z.y * .6; vP.x = p; vP.y = r.z; a = ON(amt(T - p * per - .55)) * .5 * mix(1., .45, r.y); break; }
  case 2: { // snow
    float d = s.z * s.z, k = mix(1.3, 4.2, d) * U * uG3.x, v = (30. + 88. * d) * U; bool big = s.w > .965; if(big){ k = (7. + 9. * s.y) * U; v = 130. * U; }
    P = vec2(mod(s.x * W + uG1.w * U * (.35 + .8 * d) + sin(T * (.4 + .7 * s.y) + s.w * 40.) * 22. * (.4 + d) * U, W + m) - m * .5, mod(s.y * (H + m) + v * T, H + m) - m * .5);
    Z = vec2(max(k, .9)); vP.x = big ? 0. : mix(.1, .45, d); a = ON(amt(T)) * (big ? .13 : mix(.45, 1.05, d)); break; }
  case 3: { // dust on the wind: grains stretched along their path, and a few long breaths of air
    float d = s.z, dirx = sign(uG3.z + 1e-4), v = (210. + 720. * d * d) * U, len = mix(1.2, 15., d * d) * U; 
    float ph = T * v / (W + len * 2.) + s.x * 9.7, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xy * 73., n)); if(dirx < 0.) p = 1. - p; float yy = r.y * H, x = p * (W + len * 2.) - len, f = x / U * .0052 + s.w * 40.;
    P = vec2(x, yy + sin(f) * 26. * U + cos(f * .37 + T * .3) * 30. * U); X = normalize(vec2(1., cos(f) * .13)); Z = vec2(len, mix(.7, 1.5, d) * U); a = ON(amt(T)) * mix(.22, .66, d); break; }
  case 4: { // embers: sparks climbing out of the bottom edge, cooling as they go
    float per = 1.5 + 2.6 * s.y, ph = T / per + s.x * 6.1, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xz * 83., n)); float born = T - p * per, xx = r.x * 2. - 1.; xx = sign(xx) * pow(abs(xx), .72);
    float up = 1. - pow(1. - p, 1.55), f = p * 6. + r.z * TAU; vec2 at = vec2(W * (.5 + .54 * xx) + (sin(f) * 34. + sin(f * 2.7 + 1.) * 11.) * p * U + windAt(born) * 190. * p * p * U, H + 6. * U - H * (.16 + .62 * r.y * r.y) * up);
    vec2 vel = vec2((cos(f) * 34. + cos(f * 2.7 + 1.) * 30.) * .35 * U, -H * (.16 + .62 * r.y * r.y) * 1.55 * pow(1. - p + .02, .55)); P = at; X = normalize(vec2(-vel.y, vel.x)); float k = mix(1., 2.7, s.z * s.z) * U * uG3.x; Z = vec2(k * 4.6, k * (4.6 + 5. * (1. - p))); vP = vec4(.2, .3, 0, 0);
    C = mix(mix(uD[2], uD[3], smoothstep(0., .4, p)), uD[4], smoothstep(.35, 1., p)); a = ON(amt(born)) * smoothstep(0., .04, p) * pow(1. - p, .8) * (.62 + .38 * sin(T * (17. + 11. * r.y) + r.z * 30.)); break; }
  case 5: { // burst: sparks thrown out from behind the words
    vec4 e = uEv[I / 64]; vec3 r = h33(vec3(s.xy * 61., e.y * 97.)); float g = e.x, th = r.x * TAU, R = (.18 + .62 * r.y) * length(SZ) * .62 * (1. - exp(-g * 3.1)), sp = exp(-g * 3.1);
    vec2 O = SZ * .5; if(abs(e.w) > 1.5){ th = -1.5708 + (r.x - .5) * .9; R *= .8; float ox = r.z * 2. - 1.; O = vec2(W * (.5 + .52 * sign(ox) * pow(abs(ox), .6)), H + 4. * U); } // catching fire: up from the ground instead of out from the middle
    vec2 d = rot2(th); P = O + d * R * vec2(1., .8) + vec2(0, 70. * g * g * U); X = vec2(d.y, -d.x); float k = mix(1., 2.4, r.z) * U; Z = vec2(k * 4., k * 4. + 90. * sp * r.y * U); vP = vec4(.2, .3, 0, 0);
    C = mix(mix(uD[2], uD[3], smoothstep(.05, .5, g)), uD[4], smoothstep(.5, 1.8, g)); a = e.z * exp(-g * 1.5 * (.6 + r.z)) * smoothstep(0., .03, g); break; }
  case 6: { // petals, leaves: tumbling and swaying; A = fall speed, size, flutter
    float d = s.z, v = A.x * (.55 + .8 * d) * U, f = T * (.5 + .7 * s.y) + s.w * 40., k = A.y * mix(.6, 1.6, d * d * d) * U * uG3.x;
    P = vec2(mod(s.x * (W + m) + uG1.w * U * (.5 + .7 * d) + sin(f) * A.z * U, W + m) - m * .5, mod(s.y * (H + m) + v * T + cos(f * 2.) * 7. * U, H + m) - m * .5);
    float fl = cos(T * (.9 + 1.2 * s.x) + s.w * 19.); X = rot2(s.w * TAU + T * (.35 + .5 * s.y) * (s.x < .5 ? -1. : 1.) + sin(f) * .7); Z = vec2(k * (.22 + .78 * abs(fl)), k); C = mix(uD[2], uD[3], s.w); if(s.y > .84) C = uD[4]; body = .62 + .38 * fl; vP = vec4(s.xyw, 0); a = ON(amt(T)) * mix(.7, 1.05, d); vP.w = 0.; break; }
  case 7: { // confetti and paper: A = fall speed, size, flutter, width/height
    float d = s.z, per = H * 1.12 / (A.x * (.6 + .9 * d) * U), ph = T / per + s.x * 5.3, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xy * 47., n)); float born = T - p * per, f = T * (1.3 + 1.6 * s.y) + s.w * 40., k = A.y * mix(.7, 1.35, d) * U;
    P = vec2(r.x * W * 1.05 + sin(f) * A.z * U + uG1.w * .0, -H * .06 + H * 1.12 * p); P.x += windAt(born) * 220. * p * U; float fl = cos(T * (3. + 4. * s.y) * A.w + s.w * 50.); X = rot2(s.w * TAU + sin(f) * .9 + T * .6); Z = vec2(k, k * .56 * (.12 + .88 * abs(fl)));
    C = r.y < .34 ? uD[2] : r.y < .67 ? uD[3] : uD[4]; body = .5 + .5 * abs(fl) + .35 * pow(abs(fl), 12.); a = max(ON(amt(born)), ON(amt(T)) * .85 * step(.2, p)); break; }
  case 8: { // stars
    float b = s.w; P = vec2(mod(s.x * W + T * 1.1 * U * (.4 + s.z), W), pow(s.y, 1.35) * H); float k = mix(.85, 2., s.z * s.z) * U, tw = .62 + .38 * sin(T * (.7 + 2.6 * s.w) + s.x * 50.); bool lead = s.z > .94; if(lead) k = (7. + 7. * s.w) * U * (.8 + .2 * tw); else k *= 2.2;
    Z = vec2(max(k, 1.4)); vP.x = lead ? 1. : 0.; C = mix(uD[2], uD[3], s.w * s.w); a = ON(amt(T)) * tw * (lead ? 1.3 : mix(.6, 1.35, s.z)); break; }
  case 9: { // shooting star
    vec4 e = uEv[I]; vec3 r = h33(vec3(e.y * 71., 3., 9.)); float g = e.x / (.95 + .4 * r.z), p = 1. - pow(1. - clamp(g, 0., 1.), 1.7); vec2 d = normalize(vec2(e.w, .17 + .16 * r.y)); vec2 p0 = vec2(W * (.5 - e.w * (.5 - .3 * r.x)), H * (.03 + .08 * r.z)); float L = W * .52;
    float tail = mix(30., 380., smoothstep(0., .35, g)) * U * (1. - .7 * smoothstep(.6, 1., g)); P = p0 + d * (L * p - tail * .5); X = vec2(d.y, -d.x); Z = vec2(3.4 * U, tail * .5); vP.x = 1.; a = 1.9 * e.z * smoothstep(0., .08, g) * (1. - smoothstep(.62, 1., g)); break; }
  case 10: { // a plane crossing high up: a thin trail, a steady light and two blinking ones
    vec4 e = uEv[I / 4]; int j = I % 4; float p = e.x / 7., x = p * 1.2 - .1; vec2 at = vec2(e.w > 0. ? x * W : W - x * W, H * (.17 - .09 * p)), d = normalize(vec2(e.w * W * 1.2, -H * .09)); float env = smoothstep(0., .06, p) * (1. - smoothstep(.86, 1., p));
    if(j == 0){ float len = min(W * 1.2 * p, 460. * U); P = at - d * (len * .5 + 6. * U); X = vec2(d.y, -d.x); Z = vec2(2.6 * U, len * .5); vS = 1; a = .55 * env; }
    else { P = at + d * (j == 1 ? 7. : j == 2 ? -8. : 0.) * U + vec2(0, j == 2 ? 1. : 0.); Z = vec2(j == 1 ? 15. : 12.) * U; vS = 3; vP = vec4(.2, .4, 0, 0); C = j == 1 ? vec4(1, .97, .9, .2) : j == 2 ? vec4(1, .22, .2, .2) : vec4(.35, 1, .6, .2); a = env * (j == 1 ? .95 : pow(max(0., sin(e.x * 6.3 + float(j) * 2.)), 8.)); } a *= e.z; break; }
  case 11: { // bubbles; A = size, speed, columns, how far up they may be born
    float per = (2.4 + 2.6 * s.y) / A.y, ph = T / per + s.x * 4.7, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xz * 67., n)); float born = T - p * per, y0 = H * (1.02 - A.w * r.y * r.y), k = A.x * mix(.3, 1., r.z * r.z) * U; float x = A.z > 0. ? (floor(r.x * A.z) + .5 + .12 * (r.y - .5)) / A.z : r.x;
    P = vec2(x * W + sin(p * 13. + r.x * 40.) * (3. + k * .7), y0 - H * (.5 + .55 * s.w) * p * (.7 + .3 * p)); Z = vec2(k * (1. + .06 * sin(T * 9. + s.x * 30.)), k); vP = vec4(.26, .45, 0, 0); a = ON(max(amt(born), amt(T) * (A.z > 0. ? .95 : .7))) * smoothstep(0., .06, p) * (1. - smoothstep(.72, 1., p)) * .95; break; }
  case 12: { // gold dust: slow, and only bright when a flake catches the light
    float d = s.z, f = T * (.3 + .5 * s.y) + s.w * 30., v = (16. + 40. * d) * U; P = vec2(mod(s.x * W + uG1.w * U * .3 + sin(f) * 34. * U, W), mod(s.y * (H + m) + v * T + cos(f * 1.3) * 14. * U, H + m) - m * .5); float tw = pow(max(0., sin(T * (1.4 + 3. * s.x) + s.w * 60.)), 5.);
    bool lead = s.w > .9; float k = lead ? (9. + 15. * s.y) * U * (.35 + .65 * tw) : mix(2.2, 4.8, d * d) * U; Z = vec2(k); vP.x = lead ? 1. : 0.; C = mix(uD[2], uD[3], s.w * .8 + .2 * tw); a = ON(amt(T)) * (lead ? tw * 1.5 : .42 + 1.7 * tw); break; }
  case 13: { // glints: one at a time, here and there, near the edges
    float per = 1. + 1.5 * s.y, ph = T / per + s.x * 3.9, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xw * 59., n)); vec2 e = r.xy * 2. - 1.; e = sign(e) * pow(abs(e), vec2(.62)); P = SZ * (.5 + .48 * e); float b = sin(p * 3.14159); b *= b;
    Z = vec2((9. + 24. * r.z * r.z) * U * (.4 + .6 * b)); X = rot2(.25 * (p - .5)); vP.x = 1.; C = mix(uD[2], uD[3], r.z); a = ON(amt(T)) * b; break; }
  case 14: { // tears: heavy glass drops that cling, then slip
    float per = 4.6 + 3.6 * s.y, ph = T / per + s.x * 3.3, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xz * 41., n)); float xx = r.x * 2. - 1.; xx = sign(xx) * pow(abs(xx), .6); float k = mix(6.5, 15., r.z * r.z) * U; float slip = p + .055 * sin(p * 21. + r.y * 9.) * smoothstep(0., .1, p);
    float y0 = H * (-.03 + .42 * r.y); P = vec2(W * (.5 + .485 * xx) + sin(p * 9. + r.y * 20.) * 3. * U, y0 + H * .62 * slip * slip * (.6 + .6 * s.w)); Z = vec2(k, k * 7.); P.y -= Z.y - k * 1.5; vP = vec4(k / Z.y, smoothstep(0., .3, p), 0, 0); a = ON(amt(T)) * smoothstep(0., .07, p) * (1. - smoothstep(.8, 1., p)); break; }
  case 15: { // broken glass: slivers jump apart, hang, turn and catch the light
    vec4 e = uEv[I / 40]; vec3 r = h33(vec3(s.xy * 53., e.y * 89.)), z = h33(vec3(s.zw * 37., e.y * 31.)); float g = e.x, th = r.x * TAU, R = (.1 + .42 * pow(r.y, .7)) * W * (1. - exp(-g * 4.2)); P = SZ * vec2(.5 + e.w * .1, .47) + rot2(th) * R * vec2(1., .74) + vec2(0, (24. * g + 46. * g * g) * (.4 + r.z) * U);
    float turn = T * (1. + 2.4 * z.x) + z.y * 20.; X = rot2(z.z * TAU + g * (z.x - .5) * 3.); float k = mix(9., 34., r.z * r.z) * U; Z = vec2(k * (.35 + .65 * abs(cos(turn))), k); vP = vec4(z, pow(abs(sin(turn)), 9.)); a = e.z * smoothstep(0., .04, g) * (1. - smoothstep(1.5, 3.2, g + r.y * .8)); break; }
  case 16: { // a crack running through the glass: 9 rays of 7 pieces, then two broken rings
    vec4 e = uEv[I / 81]; int j = I % 81; float g = e.x; vec2 O = SZ * vec2(.5 + e.w * .1, .47); vec2 p0, p1; float r0, r1;
    #define NODE(ray, k) (rot2(TAU * (mod(ray, 9.) + .55 * h11(mod(ray, 9.) * 7.1 + e.y * 91.)) / 9. + .3 * (h11(mod(ray, 9.) * 3.7 + (k) * 5.3 + e.y * 17.) - .5)) * (pow(k, 1.42) * 27. + 12. * h11(mod(ray, 9.) + (k) * 9.1)) * U * vec2(1.25, .95))
    if(j < 63){ float ray = float(j / 7), k = float(j % 7); p0 = NODE(ray, k); p1 = NODE(ray, k + 1.); if(k < .5) p0 *= .2; } else { int q9 = j - 63; float k = q9 < 9 ? 2. : 4., ray = float(q9 % 9); p0 = NODE(ray, k); p1 = NODE(ray + 1., k); if(h11(float(j) + e.y * 50.) < .35) p1 = p0; }
    r0 = length(p0); r1 = length(p1); float front = 2600. * U * g, reach = min(r0, r1); P = O + .5 * (p0 + p1); vec2 d = p1 - p0; float l = max(length(d), 1.); d /= l; X = vec2(d.y, -d.x); Z = vec2(3.4 * U, l * .5 + .6); vP = vec4(.2, .10, 0, 0);
    a = e.z * step(reach, front) * exp(-g * .95) * (1. - smoothstep(1.6, 2.6, g)) * (.45 + .55 * h11(float(j) * 3.3)) * (.55 + .9 * exp(-g * 7.)) * (1. - .55 * smoothstep(0., 520. * U, reach)); break; }
  case 17: { // lightning: one jagged trunk with side branches
    vec4 e = uEv[I / 46]; int j = I % 46; float g = e.x, sd = e.y * 61.; float x0 = W * (.5 + e.w * (.30 + .14 * h11(sd))), lean = -e.w * W * .05; float n; vec2 p0, p1; float w = 1.;
    #define TRUNK(k) vec2(x0 + lean * (k) / 24. + ((h11((k) * 1.7 + sd) - .5) * 44. + (mix(h11(floor((k) / 5.) + sd * 3.), h11(floor((k) / 5.) + 1. + sd * 3.), fract((k) / 5.)) - .5) * 190.) * U, -8. + H * .76 * (k) / 24.)
    if(j < 24){ n = float(j); p0 = TRUNK(n); p1 = TRUNK(n + 1.); w = 1. - .5 * n / 24.; } else { int b = (j - 24) / 7, k = (j - 24) % 7; if(b > 2) break; float r = float(4 + b * 5); vec2 o = TRUNK(r); float sg = h11(float(b) + sd) < .5 ? -1. : 1.;
      #define TWIG(k) (o + vec2(sg * (k) * (20. + 9. * h11(float(b) * 5. + sd)) + (h11((k) * 2.3 + float(b) * 9. + sd) - .5) * 20. * step(.5, (k)), (k) * 19. + (h11((k) * 4.1 + float(b) * 3. + sd) - .5) * 16. * step(.5, (k))) * U)
      p0 = TWIG(float(k)); p1 = TWIG(float(k) + 1.); w = .5 * (1. - float(k) / 7.5); }
    vec2 d = p1 - p0; float l = max(length(d), 1.); d /= l; P = .5 * (p0 + p1); X = vec2(d.y, -d.x); Z = vec2(13. * U * (.5 + .5 * w), l * .5 + 1.); vP = vec4(.14 * (.4 + .6 * w), .34, 0, 0); float fl = exp(-g * 15.) + .85 * exp(-abs(g - .13) * 30.) * step(.1, g) + .28 * exp(-g * 5.);
    a = step(.45, e.z) * e.z * w * min(1., fl) * (1. - smoothstep(.45, .7, g)); break; }
  case 18: { // rings: 0 shock, 1 sound, 2 call, 3 on water
    int k = I / 72; vec4 e = uEv[k]; float type = floor(e.w + .001), sd = e.y, g = e.x, i = float(I % 72), life = type < .5 ? 1. : type < 1.5 ? 2.3 : type < 2.5 ? 1.7 : 2.6, p = clamp(g / life, 0., 1.), D = length(SZ) * .5; vec2 O = SZ * vec2(.5, .5), sq = vec2(1); float R, w;
    if(type < .5){ R = D * 1.12 * (1. - pow(1. - p, 2.4)); w = mix(20., 64., sqrt(p)) * U; a = pow(1. - p, 1.7) * .85; } else if(type < 1.5){ R = 40. * U + D * .98 * (1. - pow(1. - p, 1.5)); w = mix(5., 3., p) * U; a = (1. - p) * smoothstep(0., .1, p) * .62; }
    else if(type < 2.5){ O = SZ * vec2(sd < .5 ? .06 : .94, .94); R = 24. * U + 470. * U * (1. - pow(1. - p, 1.5)); w = 3.4 * U; a = (1. - p) * smoothstep(0., .08, p) * .85; } else { O = vec2(W * (.18 + .64 * sd), H * .9); if(fract(sd * 7.) < .5) O.x = W * (sd < .5 ? .2 : .8); sq = vec2(1., .2); R = 10. * U + 400. * U * (1. - pow(1. - p, 1.6)); w = mix(5., 2.6, p) * U; a = (1. - p) * smoothstep(0., .06, p) * .8; }
    float th = TAU * (i + (c.x * .5 + .5)) / 72.; vec2 dir = rot2(th); float wy = type > 2.5 ? w * 1.6 : w; vec2 at = O + dir * R * sq + dir * sq * c.y * w * (type > 2.5 ? vec2(1, 2.6) : vec2(1)); P = at; raw = true; vP.x = type < .5 ? 1. : 0.; a *= e.z; Z = vec2(8., w); break; }
  case 19: { // a cut of light, or a slow gleam sliding over glass (side > 1)
    vec4 e = uEv[I]; float g = e.x, sg = e.w; bool gleam = abs(sg) > 1.5; sg = sign(sg); if(gleam){ float p = g / 1.15; X = rot2(.36); P = vec2(mix(-.15, 1.15, sg > 0. ? p : 1. - p) * W, H * .5); Z = vec2(74. * U, H * .72); vS = 2; vP.x = 1.; a = .17 * e.z * smoothstep(0., .1, p) * (1. - smoothstep(.85, 1., p)); }
    else { vec2 A0 = vec2(W * (.5 - sg * .46), H * .16), B0 = vec2(W * (.5 + sg * .47), H * (.8 + .08 * e.y)); float h = smoothstep(0., .13, g), t = smoothstep(.07, .5, g) * .8; vec2 p0 = mix(A0, B0, t), p1 = mix(A0, B0, h), d = normalize(B0 - A0); P = .5 * (p0 + p1); X = vec2(d.y, -d.x); Z = vec2(3. * U, max(1., length(p1 - p0) * .5)); vS = 2; a = 1.7 * e.z * (1. - smoothstep(.22, .8, g)); } break; }
  case 20: { // birds: a soaring flock crossing the sky
    vec4 e = uEv[I / 18]; int j = I % 18; vec3 r = h33(vec3(float(j) * 3.1, e.y * 77., 2.)); float g = e.x, lag = float(j) * .075 + r.x * .11, p = (g - lag * .45) / 5.4 + .04; float row = float((j + 1) / 2) * (j % 2 == 0 ? 1. : -1.);
    float x = mix(-.08, 1.14, p), y = .38 - .24 * p + .045 * sin(p * 5. + e.y * 9.); P = vec2(e.w > 0. ? x * W : W - x * W, y * H) + vec2(-e.w * abs(row) * 28. * (.8 + .45 * r.y), row * 14. + 16. * r.z - abs(row) * 3.5) * U + vec2(sin(T * 1.4 + r.x * 9.), cos(T * 1.2 + r.y * 9.)) * 6. * U;
    float k = mix(11., 18.5, r.z) * U * uG3.x; Z = vec2(k * 1.6, k * 1.08); X = rot2(-e.w * .1); float ph = T * (8.5 + 3. * r.y) + r.x * 20., glide = smoothstep(-.2, .5, sin(T * .9 + r.y * 6.)); vP = vec4(sin(ph) * glide + .25 * (1. - glide), 0, 0, 0); a = e.z * smoothstep(-.02, .06, p) * (1. - smoothstep(.9, 1.05, p)); break; }
  case 21: { // butterflies wandering along the edges
    float f = T * (.24 + .14 * s.y), ph = s.x * TAU; vec2 o = vec2(float(I & 1) * 2. - 1., (float((I >> 1) & 1) * 2. - 1.)); vec2 at = vec2(.5 + o.x * (.36 + .05 * s.z), .5 + o.y * (.2 + .1 * s.w)), wob = vec2(sin(f * 2.1 + ph) * .1 + sin(f * 5.3 + ph) * .022, cos(f * 2.7 + ph * 2.) * .12 + sin(T * 5. + ph) * .006); P = SZ * (at + wob);
    vec2 vel = vec2(cos(f * 2.1 + ph) * .21 + cos(f * 5.3 + ph) * .117, -sin(f * 2.7 + ph * 2.) * .324) * SZ; float hd = atan(vel.x, -vel.y); X = rot2(clamp(hd, -.9, .9)); float k = mix(22., 38., s.z) * U * uG3.x, rest = smoothstep(.55, .95, sin(T * .7 + ph * 3.)); Z = vec2(k * 1.02, k * 1.02); vP = vec4(mix(.2 + .8 * abs(sin(T * (7. + 3. * s.y) + ph)), .8 + .18 * sin(T * 2.), rest), s.w, 0, 0); C = mix(uD[2], uD[3], s.w); a = ON(amt(T)) * .95; break; }
  case 22: { // lit windows; buildings are set out by number so the lights sit in neat columns
    float B = 22., b = floor(s.x * B); vec3 r = h33(vec3(b, uD[1].x * 31., 5.)), z = h33(vec3(b * 3., uD[1].x * 17., 8.)); float bx = (b + .5 + .35 * (r.x - .5)) / B * W, e = abs(bx / W * 2. - 1.), bw = mix(30., 58., r.y) * U, bh = mix(46., 178., r.z) * (.5 + .62 * e) * U, gx = 9.5 * U, gy = 13. * U; float nx = max(2., floor(bw / gx)), ny = max(3., floor(bh / gy));
    float ix = floor(s.y * nx), iy = floor(s.z * ny); P = vec2(bx + (ix - (nx - 1.) * .5) * gx, H - 9. * U - (iy + .5) * gy); Z = vec2(2.1, 3.1) * U; vP.x = .12; float flick = step(.12, fract(s.w * 9. + floor(T * .13 + s.w * 40.) * .37)); C = s.w < .72 ? uD[2] : s.w < .93 ? uD[3] : uD[4]; a = ON(amt(T)) * (.35 + .6 * fract(s.w * 17.)) * flick; break; }
  case 23: { // the buildings themselves: darkness with a whisper of an outline
    float B = 22., b = float(I); vec3 r = h33(vec3(b, uD[1].x * 31., 5.)); float bx = (b + .5 + .35 * (r.x - .5)) / B * W, e = abs(bx / W * 2. - 1.), bw = mix(30., 58., r.y) * U, bh = mix(46., 178., r.z) * (.5 + .62 * e) * U, up = smoothstep(0., .5, amt(T)); P = vec2(bx, H - bh * .5 + (1. - up) * bh * .3); Z = vec2(bw * .5 + 6. * U, bh * .5 + 9. * U); a = up; vP.x = 2.; break; }
  case 24: { // small houses, lamps coming on one by one
    float n = float(I); vec3 r = h33(vec3(n * 3.7, uD[1].x * 13., 4.)); float sd = I % 2 == 0 ? -1. : 1., k = float(I / 2); P.x = W * (.5 + sd * (.455 - .095 * k - .02 * r.x)); float w = mix(46., 64., r.y) * U * (1. - .1 * k) * uG3.x; Z = vec2(w * 1.5, w * 1.5); P.y = H - Z.y + 3. * U; float v = amt(T); vP = vec4(smoothstep(rank * .8, rank * .8 + .12, v) * (.9 + .1 * sin(T * 3. + n * 4.)), r.z, r.x, step(.5, fract(r.y * 7.))); a = smoothstep(0., .25, v); break; }
  case 25: { // a car going by at the bottom: two lamps, their flare, and the wet road under them
    vec4 e = uEv[I / 6]; int j = I % 6; float p = e.x / (2.5 + .8 * e.y), x = mix(-.12, 1.12, p), dirx = e.w; float X0 = dirx > 0. ? x * W : W - x * W, y = H * .945; float env = smoothstep(0., .05, p) * (1. - smoothstep(.95, 1., p)) * e.z; float near = j % 2 == 0 ? 0. : 1.;
    if(j < 2){ P = vec2(X0 + near * 15. * dirx * U, y); Z = vec2(34. * U); vS = 3; vP = vec4(.13, .55, 0, 0); a = env; } else if(j < 4){ P = vec2(X0 + near * 15. * dirx * U, y); Z = vec2(130. * U, 2.2 * U); vS = 2; a = env * .55; } else if(j == 4){ P = vec2(X0 + 7. * dirx * U, y + 26. * U); Z = vec2(26. * U, 30. * U); vS = 0; a = env * .12; } else { P = vec2(X0 - 118. * dirx * U, y - 1. * U); Z = vec2(15. * U); vS = 3; vP = vec4(.16, .5, 0, 0); C = uD[3]; a = env * .85; } break; }
  case 26: { // a train: a row of lit windows rushing past, and its light on the ground
    vec4 e = uEv[I / 88]; int j = I % 88; bool refl = j >= 44; float i = float(j % 44), p = e.x / 2.7, car = floor(i / 6.), len = (i * 30. + car * 26.) * U, total = 44. * 30. * U + 7. * 26. * U; float x = mix(-total - 60. * U, W + 60. * U, p) + len; if(e.w < 0.) x = W - x; float y = H * .925; P = vec2(x, refl ? y + 30. * U : y); Z = vec2(10. * U, refl ? 13. * U : 7. * U); vS = refl ? 0 : 6; vP.x = refl ? 0. : .1; C = fract(i * .37 + e.y) < .14 ? uD[3] : uD[2]; a = e.z * (refl ? .12 : .82) * (.75 + .25 * h11(i + e.y * 9.)); break; }
  case 27: { // the road ahead: centre line and roadside posts coming toward us
    float z = fract(s.x + T * .30), zz = z * z * z, hz = .86; int side = I % 3; float y = mix(hz, 1.04, zz) * H, ex = side == 0 ? 0. : side == 1 ? -1. : 1.; float px = W * .5 + ex * mix(16. * U, W * .47, zz);
    P = vec2(px, y - (side == 0 ? 0. : mix(1.5, 26., zz) * U)); if(side == 0){ Z = vec2(mix(.5, 7., zz), mix(.7, 13., zz)) * U; vS = 6; vP.x = .25; C = uD[2]; a = .75; } else { float k = mix(3., 15., zz) * U; Z = vec2(k); vS = 3; vP = vec4(.22, .4, 0, 0); C = side == 1 ? uD[3] : uD[4]; a = .9; } a *= smoothstep(0., .5, amt(T)) * smoothstep(0., .12, z) * (1. - smoothstep(.93, 1., z)); break; }
  case 28: { // seconds passing: a fine scale along the bottom, light stepping from mark to mark
    float i = float(I), n = N - 1., five = mod(i, 5.) < .5 ? 1. : 0., hand = mod(T, n + 1.), whole = floor(hand), into = hand - whole, pos = whole + 1. - pow(1. - min(1., into * 3.4), 3.), d = i - pos; if(d > n * .5) d -= n + 1.; if(d < -n * .5) d += n + 1.; float lit = exp(-abs(d) * 1.5) + (d < 0. ? .42 * exp(d * .16) : 0.); float h = (five > .5 ? 20. : 11.) + 22. * exp(-d * d * 1.1); P = vec2(W * mix(.07, .93, i / n), H - 22. * U - h * .5 * U); Z = vec2(max(1., (1.1 + .7 * five) * U), h * .5 * U); vS = 6; vP.x = .3; C = mix(uD[2], uD[3], min(1., lit)); a = smoothstep(0., .5, amt(T)) * (.34 + .8 * min(1., lit)); break; }
  case 29: { // frost growing in from the edges
    float per = s.x * 2. * (W + H); vec2 at, n2; if(per < W){ at = vec2(per, 0); n2 = vec2(0, 1); } else if(per < W + H){ at = vec2(W, per - W); n2 = vec2(-1, 0); } else if(per < 2. * W + H){ at = vec2(per - W - H, H); n2 = vec2(0, -1); } else { at = vec2(0, per - 2. * W - H); n2 = vec2(1, 0); }
    float v = amt(T), gr = smoothstep(rank * .45, rank * .45 + .55, v), k = mix(34., 118., s.z * s.z) * U * uG3.x; vec2 co = abs(at / SZ * 2. - 1.); k *= .5 + .8 * co.x * co.y; float lean = (s.w - .5) * 2.7; X = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * n2; P = at + X * k * .86; Z = vec2(k, k * .62); vP = vec4(gr, s.w, s.y, 0); a = smoothstep(0., .15, gr) * mix(.8, .42, s.z); body = .8 + .2 * sin(T * .6 + s.w * 30.); break; }
  case 30: { // out-of-focus lights
    float f = T * (.1 + .12 * s.y); vec2 e = s.xy * 2. - 1.; e = sign(e) * pow(abs(e), vec2(.7)); P = SZ * (.5 + .5 * e) + vec2(sin(f + s.w * 30.) * 56., cos(f * 1.3 + s.z * 30.) * 40. - 12. * sin(T * .1)) * U; float k = mix(22., 74., s.z * s.z) * U * uG3.x; Z = vec2(k); C = s.w < .4 ? uD[2] : s.w < .75 ? uD[3] : uD[4]; vP.x = s.z; a = smoothstep(rank * .62, rank * .62 + .42, amt(T)) * mix(.40, .16, s.z) * (.72 + .28 * sin(T * (.4 + .5 * s.x) + s.w * 40.)); break; }
  case 31: { // fireflies
    float f = T * (.3 + .3 * s.y); P = vec2(s.x * W + (sin(f + s.w * 30.) * 60. + sin(f * 2.3 + s.z * 20.) * 22.) * U, H * (1. - pow(s.y, 1.25)) + (cos(f * 1.2 + s.x * 30.) * 42.) * U); float b = pow(max(0., .5 + .5 * sin(T * (.9 + s.z) + s.w * 50.)), 3.); Z = vec2(mix(7., 15., s.z) * U); vP = vec4(.16, .42, 0, 0); C = mix(uD[2], uD[3], s.w); a = ON(amt(T)) * (.08 + .92 * b); break; }
  case 32: { // air that goes somewhere; A.x: 0 up, 1 down, 2 round, 3 toward us, 4 away, 5 ash, 6 slow lights rising
    float md = A.x, d = s.z; if(md < 1.5){ float v = mix(150., 620., d * d) * U, L = H + 80. * U, y = mod(s.y * L + v * T, L) - 40. * U; if(md < .5) y = H - y; P = vec2(s.x * W + sin(T * .7 + s.w * 30.) * 9. * U, y); Z = vec2(mix(.8, 1.9, d * d) * U, (4. + 62. * d * d) * U); X = vec2(1, 0); if(md < .5) X = vec2(-1, 0); vS = 1; vP.x = 1.; a = ON(amt(T)) * mix(.35, .9, d); }
    else if(md < 2.5){ float R = mix(.62, 1.16, s.y), th = s.x * TAU + T * (1.5 - .7 * s.y) * A.y; vec2 dir = rot2(th); P = SZ * .5 + dir * R * SZ * .5; vec2 tg = normalize(vec2(-dir.y, dir.x) * SZ); X = tg; Z = vec2((5. + 44. * d) * U, mix(.7, 1.35, d) * U); vS = 2; a = ON(amt(T)) * mix(.4, .85, d); }
    else if(md < 4.5){ float z = fract(s.x * 3.7 + T * (.42 + .4 * s.y)), th = s.w * TAU; if(md > 3.5) z = 1. - z; vec2 dir = rot2(th); float R = mix(.4, 1.25, z * z); P = SZ * .5 + dir * R * SZ * .5; X = normalize(dir * SZ); Z = vec2((3. + 58. * z * z) * U, mix(.6, 1.5, z) * U); vS = 2; a = ON(amt(T)) * smoothstep(0., .25, z) * (1. - smoothstep(.85, 1., z)) * .85; }
    else if(md > 5.5){ float v = (26. + 74. * d) * U, L = H + 60. * U, f = T * (.4 + .5 * s.y) + s.w * 30.; P = vec2(s.x * W + (sin(f) * 26. + sin(f * 2.3) * 9.) * U, L - 30. * U - mod(s.y * L + v * T, L)); Z = vec2(mix(6., 17., d * d) * U * uG3.x); vS = 3; vP = vec4(.2, .4, 0, 0); a = ON(amt(T)) * mix(.4, .9, d) * (.6 + .4 * sin(T * (1. + s.x) + s.w * 40.)); }
    else { float v = (22. + 40. * d) * U, f = T * (.5 + s.y) + s.w * 30.; P = vec2(mod(s.x * W + uG1.w * U * .5 + sin(f) * 26. * U, W + m) - m * .5, mod(s.y * (H + m) + v * T, H + m) - m * .5); X = rot2(f); float k = mix(1.8, 5.6, d * d) * U; Z = vec2(k, k * (.35 + .5 * abs(sin(f * 1.7)))); vS = 0; vP.x = .4; a = ON(amt(T)) * mix(.55, 1.25, d); } break; }
  case 33: { // the moon
    float v = amt(T), up = smoothstep(0., .8, v), k = 40. * U * uG3.x; P = vec2(uD[1].z * W, uD[1].w * H + (1. - up) * 46. * U); Z = vec2(k * 1.06); vP = vec4(A.y, A.x, 0, 0); a = smoothstep(.02, .2, v) * mix(.9, 1., smoothstep(.15, .8, v)); break; }
  case 34: { // a little boat with a lantern, riding the first swell
    float v = amt(T), x = W * (.5 + .3 * A.x) + sin(T * .13) * 40. * U, u = x / (1000. * U), dx = .02; float lv = 1. - smoothstep(0., .6, v); float y = H * (.875 + .2 * lv) + swell(u, 0.) * 19. * U, sl = (swell(u + dx, 0.) - swell(u - dx, 0.)) * 19. / (2. * dx * 1000.); float k = 46. * U * uG3.x; P = vec2(x, y - k * .60); X = normalize(vec2(1., sl * 1.4)); Z = vec2(k, k); vP = vec4(.9 + .1 * sin(T * 5.) , 0, 0, 0); a = smoothstep(.05, .4, v); break; }
  case 35: { // confetti thrown up from both lower corners
    vec4 e = uEv[I / 90]; vec3 r = h33(vec3(s.xy * 43., e.y * 71.)), z = h33(vec3(s.zw * 29., e.y * 11.)); float g = e.x, sd = I % 2 == 0 ? -1. : 1., th = 1.5708 - sd * (.1 + .62 * r.x); float sp = (.55 + .75 * r.y) * H * 1.45, dr = (1. - exp(-g * 1.9)) / 1.9; P = vec2(W * (.5 + sd * .5), H * 1.02) + vec2(cos(th) * -1. * -1., -sin(th)) * vec2(1.15, 1.) * sp * dr + vec2(sin(g * 3. + z.x * 9.) * 14. * U, 150. * U * g * g * .7);
    float fl = cos(g * (7. + 8. * z.y) + z.x * 9.), k = mix(4., 8., r.z) * U; X = rot2(z.z * TAU + g * (z.x - .5) * 7.); Z = vec2(k, k * .56 * (.12 + .88 * abs(fl))); C = r.z < .34 ? uD[2] : r.z < .67 ? uD[3] : uD[4]; body = .5 + .5 * abs(fl); a = e.z * smoothstep(0., .04, g) * (1. - smoothstep(2.2, 3.6, g + z.y)); break; }
  case 36: { // speed: long thin lines along the top and bottom; A.x = direction
    float d = s.z, v = (1300. + 1900. * d) * U, len = mix(40., 210., d * d) * U, L = W + len * 2., ph = T * v / L + s.x * 7.7, n = floor(ph), p = ph - n; vec3 r = h33(vec3(s.xy * 39., n)); float yy = r.y * 2. - 1.; yy = sign(yy) * pow(abs(yy), .42); P = vec2((A.x > 0. ? p : 1. - p) * L - len, H * (.5 + .5 * yy)); X = vec2(0, -A.x); Z = vec2(mix(.6, 1.3, d) * U, len); vS = 1; a = ON(amt(T - p * L / v)) * mix(.25, .62, d); break; }
  case 37: { // breaths of wind: long ribbons that dip, rise and curl over themselves, drawn in short pieces
    int id = I / 44, j = I % 44; vec3 r0 = h33(vec3(float(id) * 7.3, 5., 1.)); float per = 1.5 + 1.3 * r0.x, ph = T / per + r0.y * 5., n = floor(ph), p = ph - n; vec3 r = h33(vec3(float(id) * 3.1, n, 2.)); float dirx = sign(uG3.z + 1e-4), rk = (float(id) + .5) / (N / 44.), y0 = r.x * 2. - 1.; y0 = H * (.5 + .46 * sign(y0) * pow(abs(y0), .6)); float curl = step(.62, r.z), at = .35 + .4 * r.y;
    vec2 e2[2]; for(int k = 0; k < 2; k++){ float u = p * 1.75 - float(j + k) * .0099 - .12, x = u * 1.05 - .05; float lp = clamp((u - at) / .13, 0., 1.), an = lp * TAU; vec2 w = vec2(x * W, y0 + (sin(u * 7. + r.y * 9.) * 26. + sin(u * 15. + r.z * 9.) * 7.) * U); if(curl > .5){ float R = (30. + 26. * r.y) * U; w += vec2(sin(an) * R - lp * .075 * W, -(1. - cos(an)) * R * .85); if(lp >= 1.) w.x += 0.; } if(dirx < 0.) w.x = W - w.x; e2[k] = w; }
    vec2 d = e2[0] - e2[1]; float l = max(length(d), .01); d /= l; P = .5 * (e2[0] + e2[1]); X = vec2(d.y, -d.x); float f = (float(j) + .5) / 44.; Z = vec2((1.5 + 1.5 * r.z) * U * (1.1 - f * .5), l * .5 + .4); vP = vec4(.36, .2, 0, 0); a = smoothstep(rk * .9, rk * .9 + .08, amt(T)) * sin(3.14159 * pow(f, .7)) * smoothstep(0., .1, p) * (1. - smoothstep(.8, 1., p)) * .62; break; }
  }
  if(uG3.y > .003){ vec2 z = P / SZ * 2. - 1.; a *= 1. - .92 * smoothstep(-.02, .1, abs(z.y) - 1. + uG3.y * .62 * (1. - .34 * z.x * z.x)); }
  a *= edge(P) * uG2.z * (1. + 1.4 * uG2.w); vec2 far = abs(P / SZ * 2. - 1.); a *= 1. - uG2.y * .6 * smoothstep(.25, 1.15, length(far * vec2(.8, .9)));
  if(a < .004){ gl_Position = vec4(2, 2, 2, 1); return; }
  Z = max(Z, vec2(.6)); vec2 at = raw ? P : P + X * c.x * Z.x + vec2(-X.y, X.x) * c.y * Z.y; q = c; vPx = Z * uG3.w; vC = vec4(C.rgb * body * a, C.a * a); gl_Position = vec4(at.x / W * 2. - 1., 1. - at.y / H * 2., 0, 1);
}`;

export const SPRITE_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 q; flat in vec4 vC, vP; flat in vec2 vPx; flat in int vS; out vec4 o;
float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
void main(){
  float a = 0., l = dot(q, q), aa = 1.4 / min(vPx.x, vPx.y); vec3 c = vC.rgb; float k = vC.a;
  switch(vS){
  case 0: a = smoothstep(1., vP.x, sqrt(l)); break;
  case 1: { float x = 1. - q.x * q.x, y = q.y * .5 + .5; a = x * mix(y * y, pow(y, 1.6), .5) * smoothstep(1., .9, q.y); if(vP.x > .5) a += .9 * x * x * exp(-(1. - y) * 26.) * smoothstep(1., .985, q.y); break; } // streak, bright at the head (+y)
  case 2: { float x = 1. - q.x * q.x, y = 1. - q.y * q.y; a = vP.x > .5 ? x * x * y : x * y * y; break; }
  case 3: { float r = sqrt(l); if(r >= 1.) discard; float f = 1. - r; a = smoothstep(vP.x + .1, vP.x - .02, r) + vP.y * f * f * f; c += vec3(.35) * vC.rgb * smoothstep(vP.x, 0., r); break; } // hot core, soft halo
  case 4: { float y = q.y, w = sqrt(max(0., 1. - y * y)) * (.56 + .3 * -y); a = smoothstep(aa, -aa, abs(q.x) - w) * smoothstep(-aa, aa, y + .98 - max(0., .3 - abs(q.x) * 1.1)); c *= mix(1.12, .55, smoothstep(-.9, 1., y)) * (1. - .16 * exp(-abs(q.x) * 14.)); a *= 1. - vP.w; break; }
  case 5: { float y = q.y, w = .5 * pow(max(0., 1. - y * y), 1.15) * (1. + .22 * y); a = smoothstep(aa, -aa, abs(q.x) - w); c *= (1. - .3 * smoothstep(.05, .0, abs(q.x))) * (.82 + .3 * step(0., q.x)); a = max(a, .8 * smoothstep(.06, .02, abs(q.x)) * step(.8, y)); a *= 1. - vP.w; break; }
  case 6: { if(vP.x > 1.5){ vec2 d = (1. - abs(q)) * vPx; float in1 = smoothstep(0., 1.5, min(d.x, d.y)), line = smoothstep(2.4, 0., min(d.x, q.y < 0. ? d.y : 99.)); o = vec4(vC.rgb * (.07 + .5 * line) * in1, .84 * in1 * min(1., vC.a * 4.)); return; } vec2 d = 1. - abs(q); a = smoothstep(0., max(vP.x, min(aa, .85)), min(d.x, d.y)); break; }
  case 7: { float r = sqrt(l); if(vP.x < .5){ a = exp(-l * 5.5) * smoothstep(1., .6, r); break; } vec2 w = abs(q); float f = smoothstep(1., .1, r); a = f * f * (.055 / (w.x + .045) * smoothstep(1., 0., w.y) + .055 / (w.y + .045) * smoothstep(1., 0., w.x)) * .62 + .5 * exp(-l * 60.); a = min(a, 1.4); break; } // four-point sparkle
  case 8: { float r = sqrt(l); if(r > 1.) discard; float rim = smoothstep(1., .93, r) * smoothstep(.55, .97, r); a = .7 * rim * (.55 + .45 * dot(q / max(r, .01), vec2(-.6, -.8))) + .12 * rim + .9 * smoothstep(.2, .04, length(q - vec2(-.38, -.42))) + .3 * smoothstep(.5, .1, length(q - vec2(.34, .46))) * .5; break; }
  case 9: { // glass drop with a wet trail; vP.x = drop width over quad height
    float y = (q.y - 1.) / vP.x + 1.5, x = q.x; vec2 p = vec2(x, y); float up = clamp(-y / 1.9, 0., 1.), w = y > 0. ? sqrt(max(0., 1. - y * y)) : pow(1. - up, 1.35) * (1. + .2 * up); float d = abs(x) - w * .8, e = fwidth(d) + .02, in1 = smoothstep(e, -e, d) * step(y, 1.) * step(-1.9, y);
    float body = .10 + .75 * smoothstep(.1, 1., y) * smoothstep(1., .4, abs(x) + max(0., y - .4)) + .4 * smoothstep(-.42, -.06, d) * (.5 + .5 * y), hi = smoothstep(.24, .1, length((p - vec2(-.28, -.18)) * vec2(1., .62))); float trail = (1. - smoothstep(.12, .3, abs(x))) * smoothstep(-1., .9, q.y) * step(y, -.8) * .2 * vP.y; a = in1 * (body + 1.1 * hi) + trail; k += in1 * .22 * vC.g; break; }
  case 10: { // sliver of glass
    vec2 A = vec2(-1. + .7 * vP.x, -1.), B = vec2(1., -.5 + 1.1 * vP.y), D = vec2(-.6 + 1.1 * vP.z, 1.); vec2 e0 = B - A, e1 = D - B, e2 = A - D; float s = sign(e0.x * e2.y - e0.y * e2.x), d0 = s * (q.x - A.x) * e0.y / length(e0) - s * (q.y - A.y) * e0.x / length(e0), d1 = s * ((q.x - B.x) * e1.y - (q.y - B.y) * e1.x) / length(e1), d2 = s * ((q.x - D.x) * e2.y - (q.y - D.y) * e2.x) / length(e2), d = max(d0, max(d1, d2)); d = min(d, max(-d0, max(-d1, -d2)));
    float in1 = smoothstep(aa, -aa, d); a = in1 * (.09 + .75 * smoothstep(-.15, 0., d) + 1.1 * vP.w * (.6 + .4 * q.y)); break; }
  case 11: { float r = abs(q.x), f = 1. - r; a = smoothstep(vP.x + .12, vP.x * .4, r) + vP.y * f * f * f; float cap = 1. - smoothstep(.985, 1., abs(q.y)); a *= mix(1., cap, .3); break; }
  case 12: { float y = q.y; float z = y * .5 + .5; a = vP.x > .5 ? (z * z * z * .55 + .75 * smoothstep(.86, .95, z)) * smoothstep(1., .95, z) : (1. - y * y) * (1. - y * y); break; }
  case 13: { // bird: two arcs beating from the shoulders
    float x = abs(q.x), lift = vP.x, y = -lift * (.75 * x - .35 * x * x) - .16 * sin(x * 3.1); float th = mix(.15, .015, x) + .04 * smoothstep(.2, 0., x); a = smoothstep(aa * 1.2, 0., abs(q.y - y) - th) * step(x, .98); a = max(a, smoothstep(aa, -aa, length((q - vec2(0, .02)) * vec2(2.4, 5.)) - .62) ); break; }
  case 14: { // butterfly seen from above
    vec2 p = vec2(abs(q.x) / max(vP.x, .06), q.y); float r = length(p), th = atan(p.x, -p.y), R = .97 * exp(-pow((th - .95) / .70, 2.)) + .68 * exp(-pow((th - 2.36) / .56, 2.)) + .06, d = r - R, e = max(fwidth(r) * 1.2, .02), in1 = smoothstep(e, -e, d);
    float vein = .86 + .14 * cos(th * 23.), edge1 = smoothstep(-.30, -.10, d), spot = smoothstep(.055, .025, abs(length(p - vec2(.60, -.56)) - .02)); a = in1; c *= mix(1.2 * vein, .38, edge1) * (.7 + .5 * smoothstep(.0, .6, r)); c += vC.rgb * (.9 * spot + .5 * smoothstep(.05, .02, length(p - vec2(.42, .44)))) * in1; float b = smoothstep(.02, -.02, length(q * vec2(1., .13)) - .055) * step(abs(q.y + .02), .46); a = max(a, b); c = mix(c, vC.rgb * .16, b); break; }
  case 15: { // little house: dark body, lit windows; vP: lamp, roof pitch, seed, chimney
    vec2 p = q * 1.5; float lamp = vP.x, roofY = .15, h = .95; float body = box(p - vec2(0, .82), vec2(.7, .68)); float ro = max(abs(p.x) * mix(.62, .85, vP.y) + (p.y + .0) * 1. - .16 + .0, -(p.y + 10.)); ro = max(ro - .32 + .0, p.y - .2) ; ro = max(-p.y - .62 + abs(p.x) * mix(.62, .85, vP.y), p.y - .2); float ch = vP.w > .5 ? box(p - vec2(.38, -.32), vec2(.08, .26)) : 9.; float d = min(min(body, ro), ch), e = 1.5 / vPx.x * 1.5; float in1 = smoothstep(e, -e, d); k = in1 * .9 * min(1., vC.a * 4.);
    float rim = in1 * smoothstep(-.05, 0., d) * .16; vec2 w1 = p - vec2(-.3, .72), w2 = p - vec2(.32, .72); float win = min(box(w1, vec2(.15, .19)), box(w2, vec2(.15, .19))); float bars = min(min(abs(w1.x), abs(w1.y)), min(abs(w2.x), abs(w2.y))); float pane = smoothstep(e, -e, win) * mix(.35, 1., smoothstep(.012, .012 + e, bars)); float halo = exp(-max(win, 0.) * 4.2) * .34 * smoothstep(1.5, .7, length(p - vec2(0, .7))); o = vec4(vC.rgb * (rim + lamp * (pane * 1.05 + halo)), k); return; }
  case 16: { // frost: a feather of ice, side branches at sixty degrees, each with its own finer barbs
    float g = vP.x, x = q.x * .5 + .5, y = q.y * .62 * .5 + (vP.y - .5) * .28 * x * x, ay = abs(y), px = 1. / (2. * vPx.x), sp = .062, sd = y < 0. ? 3. : 11.; float u = ay / .866, s0 = (x - ay * .577) / sp, id = floor(s0), v = (fract(s0) - .5) * sp * .866, rn = fract(sin((id + sd) * 12.9898 + vP.z * 78.) * 43758.5), at = (id + .5) * sp, L = .36 * (1. - at) * (.45 + .55 * rn) * smoothstep(0., .1, at) * step(0., at);
    float grown = smoothstep(at, at + .3, g * 1.3), t = u / max(L * grown, .001), lw = px * 1.1; float a1 = smoothstep(lw * 2., lw * .4, abs(v)) * step(t, 1.) * (1. - .6 * t); float s1 = fract(u / .021 + sign(v) * .25) - .5, bar = (.021 * 1.2) * (1. - t); a1 = max(a1, .55 * smoothstep(.36, .1, abs(s1 + abs(v) * 26.)) * step(abs(v), bar) * step(t, 1.)); float stem = smoothstep(lw * 2.4, lw * .5, ay) * step(x, g) * step(0., x); a = max(a1 * .8, stem) * (1. - .75 * x) * smoothstep(1., .9, abs(q.y)) + .05 * smoothstep(L + .05, 0., ay) * (1. - x); break; }
  case 17: { float r = sqrt(l), e = .14 + .3 * (1. - vP.x); if(r > 1.) discard; a = smoothstep(1., 1. - e, r) * (.68 + .32 * smoothstep(.3, .9 - e * .5, r)); break; }
  case 18: { // moon: a lit sphere with a soft terminator and faint seas
    vec2 p = q * 1.06; float r = length(p), e = 1.8 / vPx.x; if(r > 1.05) discard; vec3 n = vec3(p, sqrt(max(0., 1. - r * r))), L = normalize(vec3(sin(vP.x) * vP.y, -.22, cos(vP.x))); float lit = smoothstep(-.02, .17, dot(n, L));
    float sea = smoothstep(.62, .1, length((p - vec2(-.30, -.28)) * vec2(1., 1.2))) * .8 + smoothstep(.40, .08, length(p - vec2(.30, -.12))) * .6 + smoothstep(.46, .1, length((p - vec2(-.12, .38)) * vec2(.8, 1.3))) * .5; float tex = sin(p.x * 21. + sin(p.y * 17.) * 1.4) * sin(p.y * 19. + sin(p.x * 13.)) * .03; a = smoothstep(1., 1. - e, r); c *= lit * (1. - .20 * min(1., sea) + tex) * mix(.8, 1., n.z) + .02; k = vC.a * mix(.12, .97, smoothstep(0., .35, lit)); break; }
  case 19: { // splash: ring on the ground, a few beads flung up; vP.x = age
    float p = vP.x; vec2 g = (q - vec2(0, .6)) * vec2(1., 2.9); float R = .2 + .72 * p, d = abs(length(g) - R); a = smoothstep(.13, 0., d) * (1. - p) * .8; for(int i = 0; i < 3; i++){ float z = float(i) - 1. + (vP.y - .5) * .6; vec2 at = vec2(z * .5 * p * 1.5, .6 - (1.5 + .3 * z) * p + 1.7 * p * p); a += smoothstep(.12, .03, length((q - at) * vec2(1.3, 1.))) * (1. - p); } break; }
  case 20: { // paper boat with a lantern light
    vec2 p = q * 1.; float hull = max(max(abs(p.x) - .74 + (p.y - .42) * .75, .42 - p.y), p.y - .74); float sail = max(max(p.y - .34, -(p.y + .72) + abs(p.x - .04) * 1.75), 0. - 9.); float d = min(hull, sail), e = 1.6 / vPx.x, in1 = smoothstep(e, -e, d); float side = p.x > .04 ? .55 : 1.; float lamp = exp(-length(p - vec2(-.36, .3)) * 3.6) * smoothstep(1., .5, length(p)); c = vC.rgb * (.46 * side * in1 + (lamp * .9 + smoothstep(.09, .04, length(p - vec2(-.36, .3)))) * vP.x); a = 1.; k = in1 * .9 * min(1., vC.a * 4.); c *= step(max(abs(q.x), abs(q.y)), .995); break; }
  }
  if(vS == 15) return; o = vec4(c * a, clamp(vS == 18 || vS == 20 ? k * (vS == 18 ? a : 1.) : k * a, 0., 1.));
}`;

/* ------------------------------------------------ light and air (drawn small, then enlarged) ------------------------------------------------ */
const FULL_VS = `#version 300 es
uniform float uFlip; out vec2 uv; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = vec2(p.x, uFlip < 0. ? 1. - p.y : p.y); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
export const AIR_VS = FULL_VS;
/** Order of the strengths in uM. */
export const AIR = ['heat', 'beam', 'dawn', 'moon', 'flash', 'fog', 'smoke', 'aurora', 'wash', 'pulse', 'red', 'spot', 'gate', 'shaft', 'arc', 'pane', 'sheen', 'dark', 'lids', 'sweep', 'cityglow', 'beat', 'blast'] as const;
export const AIR_FS = LIB + `
in vec2 uv; out vec4 o; uniform vec4 uM[6]; uniform vec4 uPos; /* moon x, moon y, side, flash x */ uniform vec4 uSw; /* headlights: x, direction, y, - */ uniform vec3 uWash, uC1, uC2, uAir;
#define HEAT uM[0].x
#define BEAM uM[0].y
#define DAWN uM[0].z
#define MOON uM[0].w
#define FLASH uM[1].x
#define FOG uM[1].y
#define SMOKE uM[1].z
#define AURORA uM[1].w
#define WASH uM[2].x
#define PULSE uM[2].y
#define RED uM[2].z
#define SPOT uM[2].w
#define GATE uM[3].x
#define SHAFT uM[3].y
#define ARC uM[3].z
#define PANE uM[3].w
#define SHEEN uM[4].x
#define DARK uM[4].y
#define LIDS uM[4].z
#define SWEEP uM[4].w
#define CITY uM[5].x
#define BEAT uM[5].y
#define BLAST uM[5].z
vec3 spectrum(float h){ return clamp(vec3(1.5 - abs(h * 4. - 1.) , 1.55 - abs(h * 4. - 2.), 1.5 - abs(h * 4. - 3.1)), 0., 1.) + vec3(.35, 0, 0) * smoothstep(.12, 0., h) * 0. + vec3(.3, 0., .1) * smoothstep(.8, 1., h); }
void main(){
  vec2 e = uv * 2. - 1.; float asp = SZ.x / SZ.y, y = 1. - uv.y, ex2 = e.x * e.x, rim = sqrt(1. - (1. - e.y * e.y) * (1. - ex2 * ex2)), K = 0.; vec2 p = vec2(uv.x * asp, uv.y); vec3 L = vec3(0);
  if(HEAT > .003){ float n = fbm(vec2(uv.x * asp * 2.6, uv.y * 2.2 + T * .55)), n2 = vn(vec2(uv.x * asp * 5. + 9., T * 1.7)); float w = .55 + .5 * e.x * e.x, f = exp(-y * (6.6 - 3. * n) / w) * (.5 + .75 * n) * (.86 + .14 * n2); L += (vec3(1., .19, .025) * f + vec3(1., .5, .12) * f * f * .75) * HEAT * .56; }
  if(BEAM > .003){ vec2 s = vec2((uPos.z > 0. ? 1.02 : -.02) * asp, -.14), d = p - s; float r = length(d), an = atan(abs(d.x), d.y), ray = vn(vec2(an * 9. + T * .06, 1.5)) * .6 + vn(vec2(an * 23. - T * .09, 7.)) * .4; ray = smoothstep(.3, .85, ray); L += vec3(1., .82, .52) * BEAM * (exp(-r * 3.4) * .5 + ray * exp(-r * 1.15) * .30); }
  if(DAWN > .003){ float h = .5 + .8 * DAWN, w = 1. - .55 * ex2, z = y / h; vec3 g = vec3(1., .74, .40) * exp(-z * 17.) * .42 + vec3(1., .40, .12) * exp(-z * 7.5) * .40 + vec3(.84, .17, .32) * exp(-z * 3.7) * .15 + vec3(.24, .20, .66) * exp(-z * 2.) * .11; L += g * DAWN * w * (.9 + .2 * vn(vec2(p.x * 1.4 + T * .04, y * 5.))); }
  if(MOON > .003){ float r = length(p - vec2(uPos.x * asp, uPos.y)), c = fbm(vec2(p.x * 2.4 + uG1.w * .0004, p.y * 5.)); L += vec3(.62, .74, 1.) * MOON * (.30 * exp(-r * 7.5) + .13 * exp(-r * 2.2) * (.5 + c)); }
  if(FLASH > .003){ float r = length((p - vec2(uPos.w * asp, -.02)) * vec2(.75, 1.)), c = fbm(p * 2.3 + 11.); L += vec3(.70, .78, 1.) * FLASH * (exp(-r * 2.6) * (.25 + 1.0 * c) * .85 + .05 * (.4 + c)); }
  if(BLAST > .003){ float r = length((p - vec2(.5 * asp, .52)) * vec2(.8, 1.)), c = fbm(p * 1.9 + T * .2); L += (vec3(1., .72, .42) * exp(-r * 3.2) * .75 + vec3(1., .36, .12) * exp(-r * 1.3) * (.3 + c) * .30) * BLAST; }
  if(FOG > .003){ float a = fbm(vec2(p.x * 1.25 - uG1.w * .0011, p.y * 2.3 + T * .012)), b = fbm(vec2(p.x * 2.1 - uG1.w * .0019 + 5., p.y * 3.4 - T * .02)), d = smoothstep(.36, .84, a * .62 + b * .42) * mix(.35, 1., rim); L += uAir * d * FOG * .27; K = max(K, d * FOG * .3); }
  if(SMOKE > .003){ vec2 z = vec2(p.x * 1.9 - uG1.w * .001, p.y * 1.7 + T * .11); float w = fbm(z + 1.7 * vec2(fbm(z * .9 + T * .03), fbm(z * .9 + 8.))), d = smoothstep(.3, .8, w) * mix(.2, 1., smoothstep(.95, .0, y)) * mix(.5, 1., rim); L += vec3(.46, .45, .47) * d * SMOKE * .52; K = max(K, d * SMOKE * .42); }
  if(AURORA > .003){ for(int i = 0; i < 2; i++){ float f = float(i), x = p.x + .26 * vn(vec2(p.x * 1.6 + f * 7., T * .09)), base = .30 + .1 * f + .14 * sin(x * 2.1 + T * .13 + f * 2.4) + .05 * sin(x * 5.3 - T * .21), d = base - uv.y, up = d > 0. ? exp(-d * (5.4 + 2. * f)) : exp(d * 34.), ray = .45 + .55 * vn(vec2(x * 17. + f * 30., T * .3)); L += mix(uC1, uC2, clamp(d * 3.2 + f * .3, 0., 1.)) * up * ray * AURORA * .5 * (.72 + .5 * vn(vec2(x * 1.3 - T * .11, f + 3.))); } }
  if(WASH > .003){ float n = fbm(p * 1.3 + vec2(T * .05, -T * .03)); float m = fbm(p * .8 + vec2(-T * .04, T * .05) + 9.); L += uWash * WASH * (.05 + (.42 * pow(rim, 5.) + .75 * ex2 * e.y * e.y + .35 * exp(-y * 3.4)) * smoothstep(.12, .85, n * .55 + m * .6)); }
  if(PULSE > .003){ float n = .75 + .5 * vn(p * 1.4 + T * .12), c = ex2 * e.y * e.y; vec2 z = (uv - vec2(.5, 1.12)) * vec2(asp * .5, 1.); float g = exp(-length(z) * (4.3 - 1.1 * BEAT)); L += (vec3(1., .27, .30) * (.55 + .60 * BEAT) * g + vec3(.95, .13, .28) * (.09 + .19 * BEAT) * (c * .8 + .22 * pow(rim, 6.))) * n * PULSE; }
  if(RED > .003){ float n = fbm(p * 1.9 + vec2(0, -T * .3)), n2 = fbm(vec2(p.x * 3.1 + 4., p.y * 2.2 - T * .5)); L += vec3(.86, .045, .03) * RED * pow(rim, 5.5) * (.07 + 1.15 * n * n2) * (.74 + .26 * sin(T * 3.1)); }
  if(SPOT > .003){ for(int i = 0; i < 4; i++){ float f = float(i), x0 = (.12 + .253 * f) * asp, an = sin(T * (.62 + .17 * f) + f * 2.1) * .55; vec2 d = p - vec2(x0, -.1); float al = d.x * cos(an) - d.y * sin(an), dn = d.x * sin(an) + d.y * cos(an), w = .035 + .13 * dn; L += (i % 2 == 0 ? uC1 : uC2) * SPOT * exp(-al * al / (w * w)) * step(0., dn) * exp(-dn * 1.6) * .5 * (.7 + .5 * BEAT); } }
  if(GATE > .003){ float sx = uPos.z > 0. ? uv.x : 1. - uv.x, hx = .958, w = .003 + .012 * GATE, dx = sx - hx, tall = smoothstep(.14, .24, uv.y) * smoothstep(.90, .84, uv.y); float slit = exp(-dx * dx / (w * w)) * tall, air = exp(-abs(dx) * (17. - 6. * GATE)) * smoothstep(.02, .4, uv.y); float f = clamp((uv.y - .84) / .16, 0., 1.), lx = hx - f * (.10 + .66 * GATE), beam = smoothstep(-.02, .10 + .1 * f, sx - lx) * smoothstep(hx + .03 + .05 * f, hx - .03, sx) * smoothstep(0., .12, f) * exp(-(hx - sx) * 2.6); L += vec3(1., .82, .55) * GATE * (slit * .75 + beam * .34 + air * .20); }
  if(SHAFT > .003){ float c = .5 + .02 * sin(T * .1), w = .05 + .17 * uv.y, d = (uv.x - c) * asp, n = .7 + .3 * vn(vec2(d * 26. / (.4 + uv.y), T * .17)); L += vec3(1., .88, .62) * SHAFT * exp(-d * d / (w * w * 2.)) * n * (.55 * exp(-uv.y * 2.3) + .07) ; L += vec3(1., .74, .40) * SHAFT * .2 * exp(-y * 7.) * exp(-d * d * 2.); }
  if(ARC > .003){ vec2 z = (uv - vec2(.5, 1.36)) * vec2(asp * .70, 1.); float r = length(z), h = (r - 1.10) / .17; float b = smoothstep(0., .45, h) * smoothstep(1., .6, h); L += (spectrum(1. - h) * .85 + .15) * b * ARC * .27 * (.25 + .75 * ex2) * smoothstep(-.1, .75, y) * (.55 + .75 * vn(p * 2.2 + T * .08)); L += vec3(.8, .85, 1.) * .035 * ARC * smoothstep(.2, -.8, h) * ex2; }
  if(PANE > .003){ vec2 z = vec2(uPos.z > 0. ? 1. - uv.x : uv.x, uv.y); z.x -= (1. - z.y) * .14; vec2 w = (z - vec2(.045, .55)) / vec2(.2, .38); vec2 g = fract(w * vec2(2., 3.)), in2 = smoothstep(vec2(-.03), vec2(.05), w) * smoothstep(vec2(1.03), vec2(.95), w); float bar = smoothstep(.03, .10, g.x) * smoothstep(.97, .9, g.x) * smoothstep(.03, .1, g.y) * smoothstep(.97, .9, g.y); L += mix(vec3(.62, .74, 1.), vec3(1., .85, .6), 0.) * PANE * in2.x * in2.y * bar * (.2 + .16 * w.y) * (.85 + .3 * vn(p * 4. + vec2(T * .3, 0))); }
  if(SHEEN > .003){ float n = vn(vec2(uv.x * asp * 26., y * 9. + T * .4)) * .35 + vn(vec2(uv.x * asp * 6., 5. - T * .2)) * .75; L += uAir * SHEEN * exp(-y * 14.) * (.10 + .26 * n); }
  if(CITY > .003) L += vec3(1., .62, .30) * CITY * exp(-y * 7.) * .13 * (.7 + .5 * vn(vec2(uv.x * 5., 1.)));
  if(SWEEP > .003){ vec2 d = (uv - uSw.xz) * vec2(asp * uSw.y, 1.); float r = max(d.x, .0), w = .012 + r * .16; L += vec3(1., .93, .78) * SWEEP * (step(0., d.x) * exp(-(d.y * d.y) / (w * w)) * exp(-r * 2.) * .34 * smoothstep(0., .05, d.x) + .16 * exp(-length(d) * 7.)); }
  L /= 1. + .5 * max(L.r, max(L.g, L.b)); // several lights at once never burn out
  L *= mix(uG2.x + .1, 1., smoothstep(.3, .95, rim)) * uG2.z;
  if(DARK > .003){ float r = length(e * vec2(.86, .98)), hole = mix(1.35, .5, DARK); K = max(K, smoothstep(hole - .45, hole + .5, r) * .94 * min(1., DARK * 1.6) * uG2.z); L *= 1. - .7 * DARK * smoothstep(.2, 1.2, r); float n = fbm(p * 2.1 + vec2(T * .05, T * .03)); L += uAir * .065 * min(1., DARK * 1.4) * uG2.z * smoothstep(hole + .3, hole - .5, r + (n - .5) * .5) * smoothstep(-.1, .5, r) * (.5 + n); }
  if(LIDS > .003){ float lid = 1. - LIDS * .62 * (1. - .34 * e.x * e.x), d = abs(e.y) - lid; K = max(K, smoothstep(-.02, .10, d) * .93); L *= 1. - .9 * smoothstep(-.02, .1, d); L += uAir * .22 * exp(-abs(d) * 46.) * min(1., LIDS * 2.) * uG2.z; }
  o = vec4(L, K);
}`;
export const LIFT_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uAirTex;
void main(){ vec4 c = texture(uAirTex, uv); float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; vec3 g = c.rgb + n / 255. * smoothstep(.0008, .004, max(c.r, max(c.g, c.b))); o = vec4(max(g, 0.), clamp(c.a + n / 255. * step(.003, c.a), 0., 1.)); }`;

/* ------------------------------------------------ the ground: sea, ridges, rising water ------------------------------------------------ */
export const GROUND_VS = `#version 300 es
uniform vec4 uBox, uG0; out vec2 px; void main(){ vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); px = mix(uBox.xy, uBox.zw, c); gl_Position = vec4(px.x / uG0.x * 2. - 1., 1. - px.y / uG0.y * 2., 0, 1); }`;
export const GROUND_FS = LIB + `
in vec2 px; out vec4 o; uniform vec4 uN; /* mode, amount, moonlight x, moonlight */ uniform vec3 uDeep, uCrest;
float ridge(float x, float l){ x = x * (1.5 + l * .7) + l * 13.7 + uN.z * 9.; float h = 0., k = .6; for(int i = 0; i < 4; i++){ float n = vn(vec2(x, l + 3.)); h += k * (1. - abs(n * 2. - 1.)); x = x * 2.03 + 1.7; k *= .46; } return h; }
void main(){
  float x = px.x / (1000. * U), Y = px.y, H = SZ.y, A = uN.y, m = uG2.z; vec4 c = vec4(0);
  if(uN.x < .5){ // swell: four rows of waves, nearest in front
    float lv = 1. - smoothstep(0., .6, A), fade = smoothstep(0., .4, A); for(int i = 0; i < 4; i++){ float l = float(i), b = H * (.875 + l * .036 + .2 * lv) + swell(x, l) * (19. + 3. * l) * U, d = (Y - b) / U; if(d < -2.) continue; float in1 = smoothstep(-1., 1., d), sl = swell(x + .004, l) - swell(x - .004, l);
      float cr = exp(-max(d, 0.) * .42) * (.55 + .45 * smoothstep(-.02, .03, sl)) + .34 * exp(-d * .065); float g1 = vn(vec2(x * (30. - 3. * l) + T * .35 + l * 9., d * .62 - T * 1.1)), g2 = vn(vec2(x * 7. - T * .25 + l * 5., d * .05 + T * .13)); float gl = smoothstep(.62, .95, g1) * smoothstep(.45, .85, g2) * .85 * exp(-d * .03); float mo = uN.w * exp(-abs(px.x - uN.z) / (70. * U + d * .9)) * (.4 + 2.2 * pow(vn(vec2(x * 46., d * .22 - T * 1.1 + l * 5.)), 3.));
      vec3 w = uDeep * (.55 + .16 * l) + uCrest * (cr * (.62 - .07 * l) + gl * .5) + vec3(.8, .88, 1.) * mo * .55; c = mix(c, vec4(w * m * fade * (1. - .7 * uG2.y), .9 * fade), in1); }
  } else if(uN.x < 1.5){ // three ridges in haze
    float lv = 1. - smoothstep(0., .55, A), fade = smoothstep(0., .35, A); for(int i = 0; i < 3; i++){ float l = float(i), b = H * (1.01 - (.23 - l * .055) * ridge(x, l) + .12 * lv * (1. + l)), d = (Y - b) / U; float in1 = smoothstep(-.9, .9, d); vec3 w = uDeep * (.75 - .2 * l) * (1. - smoothstep(0., 190., d) * .5) + uCrest * (exp(-max(d, 0.) * .5) * .34 + exp(-max(d, 0.) * .035) * .11) * (1. - .22 * l); c = mix(c, vec4(w * m * fade * (1. - .6 * uG2.y), .92 * fade), in1); }
  } else { // the water closes over: a bright line climbs, everything under it turns blue
    float b = H * (1.03 - .84 * smoothstep(0., 1., A)) + swell(x * 1.2, 1.) * 13. * U, d = (Y - b) / U; float in1 = smoothstep(-1.2, 1.2, d); if(in1 <= 0.) { o = vec4(0); return; } float ca = pow(vn(vec2(x * 9. + sin(d * .011 + T * .5) * 1.1 + T * .22, d * .006 - T * .16)) * .5 + .5 * vn(vec2(x * 17. - T * .3 - d * .004, 4.)), 3.);
    float ed = mix(uG2.x, 1., smoothstep(.35, 1., abs(px.x / SZ.x * 2. - 1.))); vec3 w = uDeep * (1.05 - .5 * smoothstep(0., 700., d)) + uCrest * (exp(-max(d, 0.) * .5) * .8 + exp(-max(d, 0.) * .05) * .22 + ca * .34 * exp(-d * .0032) * ed); c = vec4(w * m, .5) * in1 * smoothstep(0., .15, A); }
  o = c;
}`;
