/** GLSL for Story. Lengths inside words are in em; everything is premultiplied so the page stays see-through. */
const H = `#version 300 es
precision highp float; precision highp int;
`;
const TOOLS = `
uniform sampler2D uNoise;
vec4 nz(vec2 p) { return textureLod(uNoise, p, 0.); }
float hs(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec2 hs2(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.xx + p.yx) * p.yx + vec2(p.y, p.x) * 7.7); }
vec3 heat(float t) { return vec3(smoothstep(0., .5, t), smoothstep(.2, .95, t) * .94, smoothstep(.62, 1.2, t) * .92); }
vec3 hue(float h) { return clamp(abs(fract(h + vec3(0., 2. / 3., 1. / 3.)) * 6. - 3.) - 1., 0., 1.); }
`;
const PROJ = `uniform mat3 uM; uniform vec3 uO; uniform vec4 uPj; vec4 proj(vec3 w) { return vec4(w.x * uPj.x, -w.y * uPj.y, 0., max(.04, 1. - w.z * uPj.z)); }
`;

export const WORD_V = H + `
layout(location=0) in vec2 a; layout(location=1) in vec4 iR; layout(location=2) in vec4 iU; layout(location=3) in vec4 iP; layout(location=4) in vec4 iQ; layout(location=5) in vec4 iS; layout(location=6) in vec4 iV;
${PROJ}uniform vec4 uG; out vec2 vL; out vec2 vT; out float vA; flat out vec4 vB; flat out vec2 vV; flat out float vP;
vec3 turn(vec3 p, vec3 r) { vec3 c = cos(r), s = sin(r); p.yz = vec2(p.y * c.x - p.z * s.x, p.y * s.x + p.z * c.x); p.xz = vec2(p.x * c.y + p.z * s.y, -p.x * s.y + p.z * c.y); p.xy = vec2(p.x * c.z - p.y * s.z, p.x * s.z + p.y * c.z); return p; }
void main() {
  vec2 p; vec3 q; float g = uG.x;
  if (uG.z > .5) { p = iR.xy + a * iR.zw; p.x += (a.x < .5 ? -iS.x : iS.y) * g; p.y += (a.y * 2. - 1.) * g; vec3 d = mix(iP.xyz, iV.xyz, a.x); q = vec3(p, 0.) + d; vA = mix(iP.w, iV.w, a.x); vV = vec2(0.); }
  else { vec2 m = vec2(g) + abs(iV.xy); p = iR.xy - m + a * (iR.zw + 2. * m); vec2 c = vec2(iV.z, uG.y); vec2 l = (p - c) * iS.xy * iQ.w; l.x -= l.y * iS.z; q = turn(vec3(l, 0.), iQ.xyz) + vec3(c, 0.) + iP.xyz; vA = iP.w; vV = iV.xy; }
  vL = p; vT = iU.xy + (p - iR.xy) / iR.zw * iU.zw; vB = vec4(iU.xy, iU.xy + iU.zw); vP = iS.w; gl_Position = proj(uM * q + uO);
}`;

export const WORD_F = H + TOOLS + `
in vec2 vL; in vec2 vT; in float vA; flat in vec4 vB; flat in vec2 vV; flat in float vP; out vec4 o;
uniform sampler2D uTex; uniform vec4 uG, uPer, uCol, uA, uB, uK, uSw, uF, uD; uniform vec3 uCol2, uSwC; uniform int uMode, uClip; uniform float uEmo;
vec2 tap(vec2 uv, float lod) { if (uG.z < .5) { vec2 s = step(vB.xy, uv) * step(uv, vB.zw); return s.x * s.y * textureLod(uTex, uv, lod).rg; } return textureLod(uTex, uv, lod).rg; }
vec2 ink(vec2 uv, float lod, vec2 dx, vec2 dy) {
  float bl = uF.x, vl = length(vV) * uPer.z;
  if (bl > .004) { vec2 s = vec2(0.); float W = 0., L = max(lod, log2(max(1., bl * uPer.z * .5))); for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5) / 14.), g = exp(-2.1 * r * r), k = float(i) * 2.399963; s += tap(uv + vec2(cos(k), sin(k)) * r * bl * uPer.xy, L) * g; W += g; } return s / W; }
  if (vl > 3.) { vec2 s = vec2(0.); float W = 0., L = max(lod, log2(max(1., vl / 11.))); for (int i = 0; i < 9; i++) { float t = float(i) / 8., g = 1. - t * .72; s += tap(uv + vV * t * uPer.xy, L) * g; W += g; } return min(vec2(1.), s / W * 1.25); }
  return .25 * (tap(uv + dx * .125 + dy * .375, lod - 1.) + tap(uv - dx * .125 - dy * .375, lod - 1.) + tap(uv + dx * .375 - dy * .125, lod - 1.) + tap(uv - dx * .375 + dy * .125, lod - 1.));
}
/** Coverage softened over R em: 1 deep inside a stroke, .5 at its edge. */
float body(vec2 uv, float R) { float L = log2(max(1., R * uPer.z * .8)); vec2 r = R * uPer.xy * .7; return .2 * (tap(uv, L).r + tap(uv + r, L).r + tap(uv - r, L).r + tap(uv + vec2(r.x, -r.y), L).r + tap(uv + vec2(-r.x, r.y), L).r); }
vec2 slope(vec2 uv, float R) { float L = log2(max(1., R * uPer.z * .6)); vec2 r = R * uPer.xy; return vec2(tap(uv - vec2(r.x, 0.), L).r - tap(uv + vec2(r.x, 0.), L).r, tap(uv - vec2(0., r.y), L).r - tap(uv + vec2(0., r.y), L).r); }
float tri(float x) { return abs(fract(x) * 2. - 1.) * 2. - 1.; }
void main() {
  vec2 uv = vT, dx = dFdx(vT), dy = dFdy(vT), fx = dx / uPer.xy, fy = dy / uPer.xy; float lod = .5 * log2(max(1e-6, max(dot(fx, fx), dot(fy, fy)))) + log2(uPer.z), fw = max(length(fx), length(fy)), T = uF.z; vec2 L = vL;
  float yy = clamp((L.y + uD.y) / max(.1, uD.y + uD.z), 0., 1.), xx = (L.x - uD.w) / max(.1, uD.x);
  if (uMode == 3) { float w = L.y - uA.x - sin(L.x * 3.1 + T * 2.6) * .03 - sin(L.x * 7.3 - T * 3.7) * .014, in1 = smoothstep(-.02, .1, w); uv.x += (sin(L.y * 13. + T * 5.) * .02 + sin(L.y * 7. - T * 3.4) * .024) * uA.y * in1 * uPer.x; }
  if (uMode == 9) { vec2 c = vec2(uA.x); vec2 q = (floor(L / c) + .5) * c; uv += (q - L) * uPer.xy; }
  if (uMode == 11) { float k = floor(L.y * 9.), j = floor(T * 22.); float r = hs(k * 3.7 + j * 17.3); uv.x += (r > .62 ? (hs(k + j * 5.1) - .5) * uA.x : 0.) * uPer.x; }
  vec2 s = uMode == 9 ? vec2(smoothstep(.35, .5, tap(uv, log2(max(1., uA.x * uPer.z * .5))).r)) : ink(uv, lod, dx, dy);
  if (uEmo > .5) { vec4 c = tap(uv, lod).rgrg; c = textureLod(uTex, uv, max(lod, log2(max(1., uF.x * uPer.z * .8)))); o = c * uCol.a * vA; return; }
  float cv = s.r, a = mix(cv, s.g, uF.y); vec3 c = uCol.rgb;
  if (uMode == 0) c = mix(c, uCol2, uA.x * clamp(uA.y > .5 ? xx : yy, 0., 1.));
  else if (uMode == 1) { // hot: x heat, y eaten 0..1, z direction, w ash that stays
    float n = nz(L * .33 + vec2(uF.w, T * .22)).r, m = nz(L * vec2(.9, .7) + vec2(3.1, T * .5)).g, e = nz(L * .55 + uF.w * 1.7).r * .62 + nz(L * 1.9 + uF.w).g * .2 + mix(1. - yy, uA.z > 0. ? xx : 1. - xx, abs(uA.z)) * .42, p = uA.y * 1.45 - .1, gone = smoothstep(p + .012, p - .012, e), rim = exp(-abs(e - p) * 17.) * step(.001, uA.y);
    float t = .66 + .34 * yy + (n - .5) * .62 + (m - .5) * .3; vec3 hot = heat(t); c = mix(c, hot, uA.x); c = mix(c, heat(.95 + m * .3), rim);
    float ember = smoothstep(.5, .8, nz(L * 1.3 + vec2(T * .05, -T * .1)).b + m * .35) * .8; vec3 ash = heat(.16 + .5 * s.g * (.55 + .6 * m) + ember * .45); a = mix(a, max(s.g * (.5 + .5 * m), cv * uA.w * .42), gone * (1. - rim)); c = mix(c, ash, gone * (1. - rim)); }
  else if (uMode == 2) { // frost: x frozen 0..1, y glassiness
    float n = nz(L * .6 + uF.w).r, v = nz(L * .85 + uF.w * 2.).b, v2 = nz(L * 2.1 + 5.).b, e = (1. - yy) * .55 + n * .5, f = smoothstep(e - .09, e + .05, uA.x * 1.25 - .06), edge = exp(-abs(uA.x * 1.25 - .06 - e) * 14.) * step(.002, uA.x) * step(uA.x, .998); vec2 g = slope(uv, .035);
    float lit = clamp(dot(g, vec2(-.6, -.8)) * 1.6, -1., 1.); vec3 ice = mix(vec3(.30, .52, .82), vec3(.80, .93, 1.), clamp(yy * .75 + v * .55 + n * .2, 0., 1.)); ice += vec3(.8, .9, 1.) * max(0., lit) * .85 + v2 * v * .5; ice *= 1. - max(0., -lit) * .35; float sp = step(.985, hs2(floor(L * 60.)).x) * (0.5 + .5 * sin(T * 6. + L.x * 90.)); ice += sp;
    c = mix(c, ice, f * uA.y) + edge * vec3(.7, .9, 1.) * .7; a = mix(a, max(cv * (.74 + .26 * v), s.g * .95), f * uA.y); }
  else if (uMode == 3) { // under water: x level, y wobble, z murk
    float w = L.y - uA.x - sin(L.x * 3.1 + T * 2.6) * .03 - sin(L.x * 7.3 - T * 3.7) * .014, un = smoothstep(-fw, fw, w), ca = nz(vec2(L.x * .5 + T * .03, L.y * .5 - T * .05)).b * nz(vec2(L.x * .43 - T * .05, L.y * .6)).b, d = clamp(w * uA.z, 0., 1.);
    vec3 deep = mix(uCol2, uCol2 * .22, d) + uCol2 * ca * 2.2 * (1. - d); c = mix(c, deep, un); c += vec3(.8, .95, 1.) * exp(-abs(w) * 46.) * .9; a *= mix(1., 1. - d * .45, un); }
  else if (uMode == 4) { // filling with liquid: x level, y tilt, z glow of the rest
    float w = L.y - uA.x - (L.x - uD.x * .5) * uA.y - sin(L.x * 5. + T * 4.) * .022 - sin(L.x * 11. - T * 5.3) * .01, un = smoothstep(-fw, fw, w), b = nz(vec2(L.x * .7, L.y * .7 + T * .12)).b; vec3 liq = uCol2 * (.72 + .5 * exp(-w * 2.6)) + uCol2 * b * .35 + exp(-abs(w) * 50.) * .55; a = mix(max(s.g * .75, cv * uA.z), a, un); c = mix(c, liq, un); }
  else if (uMode == 5) { // polished metal: x amount, y sweep position 0..1, z second light
    vec2 g = slope(uv, .045); vec3 n = normalize(vec3(g * 2.1, 1.)); float e = n.y * .62 + (yy - .5) * .9 + .5, b = .5 + .5 * sin(e * 9.2 + n.x * 2.2 + uF.w), h = smoothstep(.46, .5, yy + n.y * .2) * .55; float l = clamp(.44 + .42 * b * (1. - h) + n.y * -.5 + n.x * -.32, 0., 1.3);
    vec3 m = mix(uCol2 * .22, uCol2, smoothstep(.0, .62, l)); m = mix(m, vec3(1., .985, .93), smoothstep(.68, 1.1, l)); float q = xx + (yy - .5) * -.16 - uA.y, sw = exp(-q * q * 90.) + .45 * exp(-(q + .11) * (q + .11) * 900.); m += sw * vec3(1., .96, .84) * (1.1 + 1.6 * max(0., dot(n.xy, vec2(-.6, -.7)))); c = mix(c, m, uA.x); }
  else if (uMode == 6) { // night inside: x amount, y moon side, z stars
    vec2 q = L * 8.5, id = floor(q), h = hs2(id + uF.w * 31.), f = fract(q) - .5 - (h - .5) * .6; float tw = .55 + .45 * sin(T * (1.5 + h.y * 4.) + h.x * 40.), st = smoothstep(.17 * h.y + .05, 0., length(f)) * step(1. - uA.z * .62, h.x) * tw, q2 = nz(L * .5 + uF.w).r; vec2 g = slope(uv, .03); float lit = clamp(dot(g, vec2(uA.y, -.75)) * 1.5, 0., 1.);
    vec3 sky = mix(uCol2 * .13, uCol2 * .5, clamp(yy * .8 + q2 * .5 - .2, 0., 1.)); vec3 nt = sky + st * vec3(1., .98, .92) * 1.5; nt = mix(nt, uCol.rgb, clamp(s.g * (.3 + lit * 1.1) + lit * cv * .55, 0., 1.)); c = mix(c, nt, uA.x); a = mix(a, max(cv * .92, s.g * (.45 + .6 * lit)), uA.x); }
  else if (uMode == 7) { float h = xx * .82 - uA.y + (yy - .5) * .1; vec3 r = mix(vec3(1.), hue(clamp(h, 0., .82)), .8) * (1.05 - .15 * yy); c = mix(c, r, uA.x * smoothstep(-.05, .02, uA.z * 1.1 - xx)); }
  else if (uMode == 8) { // wet: x amount, y speed
    float col = floor(L.x * 17.), h = hs(col + uF.w), sp = T * uA.y * (.35 + h * .7) + h * 9., y = L.y * .9 - sp, k = fract(y), wob = sin(L.y * 9. + h * 20.) * .22, across = abs(fract(L.x * 17.) - .5 - wob), tr = smoothstep(.36, .05, across) * smoothstep(.0, .75, k) * smoothstep(1., .97, k) * step(.42, hs(floor(y) + col * 7.)), bead = smoothstep(.3, .1, length(vec2(across * .9, (k - .93) * 7.))) * step(.42, hs(floor(y) + col * 7.));
    vec2 g = slope(uv, .03); vec3 w = mix(uCol2, uCol.rgb, .30 + .45 * (1. - yy)) + max(0., dot(g, vec2(-.4, -.9))) * .7; w += tr * vec3(.55, .7, .85) * .8 + bead; c = mix(c, w, uA.x); }
  else if (uMode == 9) { vec2 q = fract(L / uA.x) - .5; float e = max(abs(q.x), abs(q.y)), f = hs2(floor(L / uA.x)).x; a *= smoothstep(.47, .43, e); c = mix(c, uCol2, step(.78, f) * .7) * (.86 + .28 * f); }
  else if (uMode == 10) { // lit from a point: xy where (em), z reach, w amount
    float d = length((L - uA.xy) * vec2(1., 1.1)) / max(.1, uA.z), l = exp(-d * d * 1.4); vec2 g = slope(uv, .04), to = normalize(uA.xy - L + 1e-4); float r = max(0., dot(g, to)); vec3 k = mix(uCol2 * (.16 + .5 * l), mix(uCol2, vec3(1., .98, .93), clamp(l * 1.3, 0., 1.)), clamp(l * 1.25 + r * .9, 0., 1.)); c = mix(c, k, uA.w); }
  else if (uMode == 11) { float r = tap(uv + vec2(uA.y, 0.) * uPer.xy, lod).r, b = tap(uv - vec2(uA.y, 0.) * uPer.xy, lod).r; c = vec3(mix(cv, r, .9), cv, mix(cv, b, .9)) * uCol.rgb; a = max(cv, max(r, b)); c = c / max(a, .001); c = mix(c, vec3(1.), uA.z); }
  else if (uMode == 12) { // cloud: x amount, y billow
    float b = body(uv, .075), n = nz(L * .42 + vec2(T * .022, uF.w)).r, m = nz(L * 1.05 + vec2(-T * .03, 2.)).g, k = smoothstep(.30, .62, b * 1.3 + (n - .5) * uA.y * .62 + (m - .5) * uA.y * .5); vec3 cl = mix(uCol2, uCol.rgb, clamp(1.15 - yy * .9 + (n - .5) * .8, 0., 1.)); c = mix(c, cl, uA.x); a = mix(a, k, uA.x); }
  else if (uMode == 13) { // moon phase over the word: x terminator -1..1, y amount, z softness
    float d = (xx * 2. - 1.) - uA.x + (yy - .5) * .3 - sin(yy * 3.1416) * .16 * uB.x, l = smoothstep(-uA.z, uA.z, d * uB.x), pock = nz(L * .55 + 3.).r * .6 + nz(L * 1.6).g * .4; vec3 m = uCol.rgb * (.78 + .42 * pock); c = mix(c, mix(uCol2 * .22, m, l), uA.y); a = mix(a, mix(max(cv * .55, s.g * .8), cv, l), uA.y); }
  if (uSw.w > 0.) { float q = (xx + (yy - .5) * uSw.z - uSw.x) / uSw.y, k = exp(-q * q); c = mix(c, uSwC, k * min(1., uSw.w)); c += uSwC * k * max(0., uSw.w - 1.); }
  float cl = 1.;
  if (uClip == 1) { float b = uK.x + uK.y * L.y + uK.z * (tri(L.y * 2.3 + uF.w) + .55 * tri(L.y * 5.1 + uF.w * 3.) + .3 * tri(L.y * 11.7)); float d = (L.x - b) * uK.w; cl = smoothstep(-fw, fw, d); c += vec3(1.) * exp(-d * 34.) * uB.w; }
  else if (uClip == 2) { float d = dot(L - uK.xy, uK.zw); cl = smoothstep(-fw, fw, d); c += exp(-d * 30.) * uB.w * uSwC; }
  else if (uClip == 3) { float q = (L.x - uK.x) / uK.z, lid = uK.w * (1. - q * q); cl = smoothstep(-fw * 1.5, fw * 1.5, lid - abs(L.y - uK.y)); }
  else if (uClip == 4) { float n = nz(L * uK.y + uF.w).r * .7 + nz(L * uK.y * 3.1).g * .3, e = n * .7 + .3 * (uK.z > 0. ? xx : uK.z < 0. ? 1. - xx : uK.w > 0. ? yy : uK.w < 0. ? 1. - yy : .5), p = uK.x * 1.2 - .1; cl = smoothstep(p - .03, p + .03, e); c += uSwC * exp(-abs(e - p) * 22.) * uB.w * step(.001, uK.x); }
  else if (uClip == 5) { vec2 q = L - uK.xy; float an = atan(q.y, q.x) + .16 * tri(length(q) * 1.7 + uF.w), m = .5 * (uK.z + uK.w), d = abs(mod(an - m + 3.14159265, 6.2831853) - 3.14159265), h = .5 * (uK.w - uK.z), e = (h - d) * length(q); cl = smoothstep(-fw, fw, e); c += vec3(1.) * exp(-max(0., e) * 40.) * uB.w; }
  else if (uClip == 6) cl = smoothstep(-fw, fw, L.y - uK.x) * smoothstep(-fw, fw, uK.y - L.y) * smoothstep(-fw, fw, L.x - uK.z) * smoothstep(-fw, fw, uK.w - L.x);
  else if (uClip == 7) { vec2 q = L - uK.xy; float an = mod(atan(q.x, -q.y), 6.2831853); cl = smoothstep(0., .02, uK.z - an) ; c += uSwC * exp(-abs(uK.z - an) * 9.) * uB.w; }
  a *= cl * uCol.a * vA; if (a < .003) discard; o = vec4(max(vec3(0.), c) * a, a);
}`;

export const AURA_V = H + `layout(location=0) in vec2 a; uniform vec4 uR; ${PROJ}out vec2 vL; void main() { vL = uR.xy + a * uR.zw; gl_Position = proj(uM * vec3(vL, 0.) + uO); }`;
export const AURA_F = H + TOOLS + `
in vec2 vL; out vec4 o; uniform sampler2D uTex; uniform vec4 uX, uCol, uA, uF, uD; uniform vec3 uB; uniform vec3 uCol2; uniform int uMode; uniform float uOcc;
float cv(vec2 p, float lod) { vec2 uv = (p - uX.xy) / uX.zw; vec2 s = step(vec2(0.), uv) * step(uv, vec2(1.)); return s.x * s.y * textureLod(uTex, uv, lod).r; }
void main() {
  vec2 p = vL; float T = uF.z, per = uF.x, a = 0.; vec3 c = uCol.rgb;
  if (uMode == 0) { float R = uA.x, W = 0., L = log2(max(1., R * per * .42)); for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + .5) / 16.), g = exp(-1.7 * r * r), k = float(i) * 2.399963; a += cv(p + vec2(cos(k), sin(k)) * r * R, L) * g; W += g; } a /= W; a = 1. - exp(-a * uA.y); }
  else if (uMode == 1) { // flames: x amount, y height, z wind
    float S = 1., j = nz(gl_FragCoord.xy / 128.).a, n1 = nz(vec2(p.x * .42, p.y * .30 + T * .62) + uF.w).r - .5, n2 = nz(vec2(p.x * 1.05, p.y * .72 + T * 1.15) + 4.).g - .5; vec2 sway = vec2((n1 * 1.1 + n2 * .5) * 1.05 - uA.z, 1.);
    for (int i = 0; i < 20; i++) { float k = (float(i) + .25 + j * .5) / 20., v = cv(p + sway * k * uA.y, 3.1 + k * 1.8) * (1. - k); S *= 1. - .27 * v * v * (3. - 2. * v); } S = min(1., (1. - S) * 1.22);
    float lick = nz(vec2(p.x * 1.15, p.y * .40 + T * .95) + uF.w * 3.).r, low = smoothstep(-uD.y * .98, -uD.y * .55, p.y), f = S * 1.75 - (.30 + 1.05 * lick) * (1. - .2 * S) + (uA.x - 1.) * .9 - low * .42; f = clamp(f, 0., 1.); a = smoothstep(.0, .5, f); c = heat(.20 + f * .72); a *= uA.x > .02 ? 1. : 0.; }
  else if (uMode == 2) { // light through the letters: xy source, z reach, w steps falloff
    float j = nz(gl_FragCoord.xy / 128.).a, s = 0.; for (int i = 0; i < 18; i++) { float k = (float(i) + j) / 18.; s += cv(mix(p, uA.xy, k * uA.z), 1.6 + k * 1.2) * (1. - k * .75); } s /= 11.; float an = atan(p.y - uA.y, p.x - uA.x), sh = .62 + .75 * nz(vec2(an * .5, T * .035 + uF.w)).r; a = s * sh; }
  else if (uMode == 3) { // drips: x length, y how many, z sharpness of the tips
    float n = nz(vec2(p.x * uA.y * .5, uF.w)).r * .8 + nz(vec2(p.x * uA.y * 1.3, uF.w * 2.)).g * .2, l = uA.x * smoothstep(.40, .92, n) * 1.15, s = 0., hit = 0.; for (int i = 0; i <= 16; i++) { float k = float(i) / 16.; float v = cv(p - vec2(0., k * l), 1.2) * (1. - .12 * k); if (v > s + .02) { s = v; hit = k; } } float w = fwidth(s) + .02; a = smoothstep(.5 - w, .5 + w, s); c = mix(uCol.rgb, uCol2, clamp(hit * l * 1.3 + .12, 0., 1.)); c += .16 * smoothstep(.6, 1., hit) * smoothstep(.15, .4, l); }
  else if (uMode == 4) { // reflection: x mirror line, y ripple, z depth of fade, w lag
    float d = p.y - uA.x; if (d < 0.) discard; float rp = (nz(vec2(p.x * .10, d * 1.1 / (1. + d * .8) - T * .16)).r - .5) * uA.y * (0.25 + d) + sin(d * 26. / (1. + d) - T * 3.2) * .02 * uA.y * (.3 + d); vec2 q = vec2(p.x + rp, uA.x - d * 1.12 - abs(rp) * .3); float s = cv(q, .4 + d * 2.2), br = .5 + .5 * smoothstep(.32, .62, nz(vec2(p.x * .22 + T * .02, d * 2.4 - T * .10)).g); a = s * br * exp(-d / uA.z) ; }
  else if (uMode == 5) { // long shadow: xy direction and length
    float s = 0., j = nz(gl_FragCoord.xy / 128.).a; for (int i = 0; i < 26; i++) { float k = (float(i) + j) / 26.; float v = cv(p - uA.xy * k, 2.2 + k * 2.6) * (1. - k * uA.z); s = max(s, v); } a = smoothstep(.12, .8, s); }
  else if (uMode == 6) { // smoke: x amount, y height, z wind
    float S = 0., n1 = nz(vec2(p.x * .22, p.y * .16 + T * .10) + uF.w).r - .5, n2 = nz(vec2(p.x * .5, p.y * .36 + T * .21) + 2.).g - .5; float j = nz(gl_FragCoord.xy / 128.).a; for (int i = 0; i < 12; i++) { float k = (float(i) + j) / 12., d = k * uA.y; vec2 q = p + vec2((n1 * 1.7 + n2 * .8) * d - uA.z * d, d); S += cv(q, 2.2 + k * 1.8) * (1. - k) * .22; } float w = nz(vec2(p.x * .34, p.y * .22 + T * .15) + uF.w).g; a = S * smoothstep(.22, .85, w + S * .28) * uA.x; c = mix(uCol2, uCol.rgb, clamp(S + w * .4 - .2, 0., 1.)); }
  if (uB.y != 0.) a *= smoothstep(.12, -.18, (p.x - uB.x) * uB.y); a = clamp(a * uCol.a, 0., 1.); if (a < .003) discard; o = vec4(c * a, a * uOcc);
}`;

export const OBJ_V = H + `layout(location=0) in vec2 a; uniform vec4 uR; ${PROJ}out vec2 vQ; void main() { vQ = a * 2. - 1.; gl_Position = proj(uM * vec3(vQ * uR.xy, 0.) + uO); }`;
export const OBJ_F = H + TOOLS + `
in vec2 vQ; out vec4 o; uniform vec4 uR, uCol, uA, uF; uniform vec3 uCol2; uniform int uMode; uniform float uOcc;
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / max(1e-5, dot(d, d)), 0., 1.)); }
float heartD(vec2 p) { p.x = sqrt(p.x * p.x + .0012); p.y = -p.y + .5; if (p.y + p.x > 1.) return length(p - vec2(.25, .75)) - .35355; vec2 q = p - vec2(0., 1.); vec2 r = p - .5 * max(p.x + p.y, 0.); return sqrt(min(dot(q, q), dot(r, r))) * sign(p.x - p.y); }
void main() {
  vec2 p = vQ * uR.xy; float T = uF.z, R = min(uR.x, uR.y), r = length(p), fw = fwidth(p.x) + fwidth(p.y) * .2, a = 0.; vec3 c = uCol.rgb;
  if (uMode == 0) { float d = length(vQ); a = pow(max(0., 1. - d), 2.2) ; }
  else if (uMode == 1) { // ring: x radius, y width px, z tail, w angle
    float d = abs(r - uA.x * R); a = exp(-pow(d / uA.y, 2.) * 1.6) * smoothstep(0., .06, 1. - r / R); if (uA.z > 1.) { float g = abs(mod(atan(p.y, p.x) - uA.w + 3.14159265, 6.2831853) - 3.14159265); a *= smoothstep(uA.z - 1., (uA.z - 1.) * .35, g); } else if (uA.z > 0.) { float g = fract((atan(p.y, p.x) - uA.w) / 6.2831853); a *= mix(1., pow(g, 1.6), uA.z); } }
  else if (uMode == 2) { // moon: x phase -1..1, y tilt, z halo, w seed
    float M = R * .42, d = r / M; vec2 q = p / M; float ct = cos(uA.y), st = sin(uA.y); vec2 m = vec2(q.x * ct + q.y * st, -q.x * st + q.y * ct); float z = sqrt(max(0., 1. - dot(q, q))), edge = smoothstep(1. + fw / M, 1. - fw / M, d);
    float ph = m.x - uA.x * sqrt(max(0., 1. - m.y * m.y)), lit = smoothstep(-.10, .16, ph); vec2 sp = q / (1. + z * .75); float mare = smoothstep(.36, .68, nz(sp * .30 + uA.w).r) , pit = nz(sp * 1.1 + uA.w * 2.).g; vec3 mo = uCol.rgb * (1. - .36 * mare) * (.80 + .34 * pit) * (.55 + .5 * z);
    float side = smoothstep(-1.1, .9, (ph + uA.x * .5) / max(1., d)), hal = exp(-(d - 1.) * 2.1) * step(1., d) * .24 * side + exp(-abs(d - 1.) * 9.) * .2 * side * side; hal *= smoothstep(1., .55, r / R) * uA.z; a = edge; c = mo * mix(.035, 1., lit); vec3 g = mix(uCol2, uCol.rgb, .4) * hal * (1. - edge * .85); a = edge * uCol.a; o = vec4((c * edge + g) * uCol.a, edge * min(1., uCol.a) * mix(.3, 1., lit)); return; }
  else if (uMode == 3) { // sun: x rays, y size, z heat shimmer
    float M = R * uA.y, d = r / M, an = atan(p.y, p.x), n = nz(vec2(an * .32, T * .03)).r * .6 + nz(vec2(an * .8, -T * .045)).g * .4, ray = pow(n, 2.) * 2.4, disc = smoothstep(1. + fw * 2. / M, 1. - fw * 2. / M, d), cor = exp(-(max(d, 1.) - 1.) * 2.4) * .55 + exp(-(max(d, 1.) - 1.) * 9.) * .5, rr = ray * exp(-(max(d, 1.) - 1.) * 1.15) * uA.x * step(1., d); float lim = sqrt(max(0., 1. - d * d)); vec3 sun = mix(uCol2, uCol.rgb, .35 + .65 * lim) * disc; vec3 g = mix(uCol2, uCol.rgb, .3) * (cor * (1. - disc) + rr * .5) * smoothstep(1., .5, r / R); float cut = uA.w != 0. ? smoothstep(uA.w + 1.5, uA.w - 1.5, p.y) : 1.; o = vec4((sun + g) * uCol.a * cut, disc * uCol.a * uOcc * cut); return; }
  else if (uMode == 4) { // impact lines: x progress, y inner radius, z count
    float an = atan(p.y, p.x) / 6.2831853, k = floor(an * uA.z), h = hs(k + uF.w * 7.), f = abs(fract(an * uA.z) - .5), q = r / R, i = uA.y + uA.x * (.25 + .5 * h), e = i + (.12 + .4 * hs(k * 3.1)) * (1. - uA.x); a = smoothstep(.32 * h + .05, 0., f / max(.15, 1. - q * .4)) * smoothstep(i, i + .03, q) * smoothstep(e, e - .08, q) * step(.35, h) * (1. - uA.x); }
  else if (uMode == 5) { float d = abs(p.y) / uA.x; a = exp(-d * d) * (uA.w > .5 ? 1. : smoothstep(1., .55, abs(vQ.x))); if (uA.y > 0.) a *= smoothstep(uA.z - .06, uA.z, (vQ.x * uA.y + 1.) * .5 > uA.z ? 0. : uA.z); }
  else if (uMode == 6) { // clock: x hand, y drawn, z minute hand
    float q = r / R, an = mod(atan(p.x, -p.y), 6.2831853), k = abs(fract(an / 6.2831853 * 60. + .5) - .5) / 60. * 6.2831853 * r, big = step(abs(fract(an / 6.2831853 * 12. + .5) - .5) / 12., .0045), on = smoothstep(0., .05, uA.y * 6.6 - an); float tk = smoothstep(1.1 + big * 1.1, .2 + big * .9, k) * smoothstep(mix(.945, .9, big) - .004, mix(.945, .9, big), q) * smoothstep(.985, .98, q) * mix(.45, 1., big) * on;
    vec2 h = vec2(sin(uA.x), -cos(uA.x)), m = vec2(sin(uA.z), -cos(uA.z)); float tr = mod(uA.x - an, 6.2831853); float hd = smoothstep(1.6, .4, seg(p, -h * R * .1, h * R * .88)), md = smoothstep(2.6, 1.2, seg(p, vec2(0.), m * R * .6)); a = max(tk, max(hd, md * .55)) ; a = max(a, exp(-tr * 3.2) * .16 * smoothstep(.9, .86, q)); }
  else if (uMode == 7) { // call: arcs leaving both sides; x phase, y from
    float q = r / R, an = abs(atan(p.y, abs(p.x))), k = fract(q * 3.2 - uA.x); a = smoothstep(.0, .05, k) * smoothstep(.16, .07, k) * smoothstep(.62, .5, an) * smoothstep(uA.y, uA.y + .12, q) * smoothstep(1., .55, q); }
  else if (uMode == 8) { // rings on water: x progress
    vec2 q = vQ; float d = length(q); for (int i = 0; i < 4; i++) { float s = uA.x - float(i) * .16; if (s > 0. && s < 1.) a += exp(-pow((d - s * .96) / (.012 + .02 * s), 2.)) * (1. - s) * (1. - s); } a *= .55 + .45 * smoothstep(-1., 1., q.y); }
  else if (uMode == 9) { // window: x glow
    vec2 q = abs(p); float w = uA.y; float fr = max(smoothstep(w, w * .6, abs(q.x - uR.x + w * 2.)) * step(q.y, uR.y - w), smoothstep(w, w * .6, abs(q.y - uR.y + w * 2.)) * step(q.x, uR.x - w)); float cr = uA.w > .5 ? 0. : max(smoothstep(w * .7, w * .3, q.x) * step(p.y, uR.y * uA.z), smoothstep(w * .7, w * .3, abs(p.y - uR.y * uA.z))) * step(q.x, uR.x - w) * step(q.y, uR.y - w); a = max(fr, cr) ; }
  else if (uMode == 10) { // planet: a lit limb; x light angle
    float M = R * .93, d = r / M; vec2 l = vec2(cos(uA.x), sin(uA.x)); float f = dot(p / M, l), in1 = smoothstep(1.003, .997, d), z = sqrt(max(0., 1. - d * d)); float day = in1 * pow(clamp(f * .8 + z * .28 - .28, 0., 1.), 1.5), n = nz(p / M * vec2(.35, .9) + uF.w).r; float at = exp(-abs(d - 1.) * 34.) * smoothstep(-.2, .9, f); c = mix(uCol2, uCol.rgb, .3 + .7 * n) * day * .75 + uCol.rgb * at; o = vec4(c * uCol.a, in1 * uCol.a * uOcc * smoothstep(-.6, .4, f)); return; }
  else if (uMode == 11) { // road seen from the car: x travel, y half width at the bottom, z bend
    float y = (vQ.y + 1.) * .5; if (y < .004) discard; float z = 1. / y, cx = uA.z * (1. - y) * (1. - y) * uR.x, x = (p.x - cx) / (y * uR.x * uA.y), w = fw / (y * uR.x * uA.y), d = fract(z * .32 + uA.x), dash = smoothstep(.0, .04, d) * smoothstep(.46, .42, d); float l = smoothstep(.030 + w, .024, abs(x)) * dash, e = smoothstep(.022 + w, .016, abs(abs(x) - 1.)); float fd = smoothstep(.0, .22, y); a = (l + e * .75) * fd * (.35 + .65 * y); float sheen = exp(-abs(x) * 1.6) * .06 * fd * y; a += sheen; }
  else if (uMode == 12) { // city: x density, y time of night, z scroll
    float A = 0.; vec3 S = vec3(0.); float occ = 0.; for (int i = 0; i < 3; i++) { float f = float(i), k = 1. - f * .28, bw = 78. * uR.w * (1. - f * .22), x = p.x + uA.z * (1. - f * .3) + f * 377. + uF.w * 91., b = floor(x / bw), h = hs(b * 1.7 + f * 13. + uF.w), top = uR.y * (1. - 2. * (.30 + .62 * h * h) * (.7 + .3 * f)); float u = fract(x / bw) * bw, v = p.y - top; if (v > 0. && u > 3. * uR.w && u < bw - 3. * uR.w && occ < .5) { vec2 cs = vec2(9., 12.) * uR.w * (1. - f * .18), q = vec2(u, v) / cs, id = floor(q); vec2 g = fract(q); float on = step(1. - uA.x * (.35 + .5 * hs(b + f * 3.)), hs(id.x * 7.3 + id.y * 13.7 + b * 3.1 + f)), tw = .7 + .3 * sin(T * .7 + (id.x + id.y * 3. + b) * 2.4); float win = smoothstep(.2, .3, g.x) * smoothstep(.8, .7, g.x) * smoothstep(.22, .32, g.y) * smoothstep(.74, .64, g.y) * step(1., id.y); vec3 lc = mix(uCol.rgb, uCol2, step(.72, hs(id.x * 3.1 + id.y * 5.7 + b))); S += lc * win * on * tw * k * (.35 + .65 * hs(id.y * 1.3 + id.x)); S += uCol2 * exp(-v * .12) * .10 * k; occ = 1.; } } c = S; float fd = smoothstep(1., .45, abs(vQ.x)) ; o = vec4(c * uCol.a * fd * smoothstep(-1., -.7, vQ.y), 0.); return; }
  else if (uMode == 13) { float y = (vQ.y + 1.) * .5, x = vQ.x * uR.x / (uR.y * 2. * uA.x * (.06 + y)); a = exp(-x * x * 3.) * pow(1. - y, 1.4) * smoothstep(0., .03, y); a *= .75 + .5 * (nz(vec2(vQ.x * .4 + T * .02, y * .4 - T * .05)).r - .5) ; }
  else if (uMode == 14) { // rainbow: x drawn, y width
    float d = (length(vQ) - (1. - uA.y)) / uA.y, an = (atan(-vQ.y, vQ.x)) / 3.14159265; if (an < 0.) discard; float in1 = smoothstep(0., .22, d) * smoothstep(1., .72, d); c = mix(vec3(1.), hue(.82 * (1. - clamp(d, 0., 1.))), .86); a = in1 * smoothstep(0., .03, uA.x - (1. - an)) * smoothstep(0., .16, an) * smoothstep(1., .84, an); }
  else if (uMode == 15) { // hills: x seed, y roughness, z how much mist lies under the edge
    float x = p.x * .0011 * uA.y + uA.x, hgt = nz(vec2(x, .13)).r * .7 + nz(vec2(x * 2.7, .4)).g * .22 + nz(vec2(x * 7., .7)).r * .08; if (uA.w > .5) { hgt = .12 + hgt * .3; for (int i = 0; i < 2; i++) { float tw = (84. + 47. * float(i)) * uR.w, tx = p.x / tw + float(i) * 7.3 + uA.x * 5., k = floor(tx), h = hs(k + float(i) * 31.), u = abs(fract(tx) - .5) * 2.; float t = 1. - u * 1.12; t -= abs(fract(t * 7.) - .5) * .13; hgt = max(hgt, hgt * .5 + t * (.30 + .42 * h)); } } float y = (vQ.y + 1.) * .5 - (1. - hgt); float px = y * uR.y * 2.; a = smoothstep(-1.2, .6, px) * (exp(-max(0., px) * .11) * .75 + exp(-max(0., px) / (uR.y * uA.z)) * .22) * smoothstep(1., .6, abs(vQ.x)); }
  else if (uMode == 16) { // staff: x drawn, y phase, z gap px
    float x = (vQ.x + 1.) * .5, w = sin(x * 7. + uA.y) * uA.w + sin(x * 3.1 - uA.y * .7) * uA.w * .6, y = p.y - w, k = round(y / uA.z); if (abs(k) < 2.5) a = smoothstep(1.4, .5, abs(y - k * uA.z)); a *= smoothstep(uA.x, uA.x - .08, x) * smoothstep(0., .12, x) * smoothstep(1., .85, x); }
  else if (uMode == 17) { // lightning: x flicker, y seed
    float y = (vQ.y + 1.) * .5, j = uA.y, x0 = (nz(vec2(y * .32 + j, j * .7)).r - .5) * 1.1 + (nz(vec2(y * 1.4 + j, .3)).g - .5) * .42 + (nz(vec2(y * 5.3, j)).r - .5) * .13; float d = abs(p.x - x0 * uR.x * .8) , b = smoothstep(2.6, .4, d * (1. + y)) + exp(-d * .085) * .34; float y1 = clamp((y - .34) / .5, 0., 1.), x1 = x0 + (y > .34 ? (y1 * .55 * (hs(j) > .5 ? 1. : -1.) + (nz(vec2(y * 2.1 + 5., j)).g - .5) * .5 * min(1., y1 * 6.)) : 9.), d1 = abs(p.x - x1 * uR.x * .8); b += (smoothstep(1.7, .3, d1) + exp(-d1 * .14) * .18) * (1. - y1); a = b * uA.x * smoothstep(0., .02, y) * smoothstep(1., .9, y); }
  else if (uMode == 18) { // sea to the horizon: x swell, y brightness of the light path, z path centre
    float y = (vQ.y + 1.) * .5 + 1e-3, z = 1. / (y * 6. + .06), w = nz(vec2(p.x * .0016 * z * 1.6 + T * .008, z * 1.05 + T * .030)).r * .6 + nz(vec2(p.x * .0042 * z * 1.6 - T * .012, z * 2.7 + T * .045)).g * .4, l = smoothstep(.56, .80, w + y * .05); float path = exp(-pow((p.x - uA.z) / (uR.x * (.05 + .30 * y)), 2.)); a = l * (.10 + path * uA.y) * smoothstep(0., .02, y) * smoothstep(1., .25, y) * smoothstep(1., .5, abs(vQ.x)); a += exp(-y * 90.) * (.16 + .5 * path) * smoothstep(1., .3, abs(vQ.x)); c = mix(uCol2, uCol.rgb, clamp(path * 1.4, 0., 1.)); }
  else if (uMode == 19) { // a heart made of light: x size, y softness
    vec2 q = p / (R * uA.x); float d = heartD(vec2(q.x, q.y) * .62 + vec2(0., .03)); a = smoothstep(uA.y, -uA.y * 1.6, d) * .5 * (.45 + .55 * smoothstep(-.45, 0., d)) + exp(-pow(d / (uA.y * .5), 2.)) * .5; }
  else if (uMode == 20) { // eyelids: x open 0..1
    float q = vQ.x, y = uA.x * (1. - q * q) * uR.y * .92, up = abs(-y - p.y), dn = abs(y - p.y); float w = 1.7 * (1. - q * q * .8); a = max(smoothstep(w * 1.7 + 1., w * .5, up), smoothstep(w + 1., w * .4, dn) * .55) * smoothstep(1., .9, abs(q)); float lash = 0.; a += lash; }
  else if (uMode == 21) { // still circle of light on the floor
    a = pow(max(0., 1. - length(vQ)), 1.3); }
  else if (uMode == 22) { // roof over a home: x drawn
    vec2 q = vec2(abs(p.x), p.y); float d = seg(q, vec2(0., -uR.y * .9), vec2(uR.x * .96, uR.y * .8)); a = smoothstep(uA.y + .8, uA.y - .6, d) * smoothstep(0., .1, uA.x - q.x / uR.x); }
  else if (uMode == 23) { // bracket corners closing in, x progress
    vec2 q = uR.xy - abs(p); float l = uR.y * .32; a = max(step(q.x, uA.y) * step(q.y, l), step(q.y, uA.y) * step(q.x, l)); }
  a = clamp(a * uCol.a, 0., 1.); if (a < .003) discard; o = vec4(c * a, a * uOcc);
}`;

/** The far background, painted small and stretched: light, mist, beams, curtains. */
export const FULL_V = H + `layout(location=0) in vec2 a; out vec2 vU; void main() { vU = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0., 1.); }`;
export const SKY_F = H + TOOLS + `
in vec2 vU; out vec4 o; uniform vec4 uS[14]; uniform vec4 uF; uniform vec2 uAsp;
void main() {
  vec2 p = (vU - .5) * uAsp; float T = uF.z; vec3 c = vec3(0.);
  for (int i = 0; i < 3; i++) { vec4 g = uS[i * 2], k = uS[i * 2 + 1]; if (k.a > 0.) { vec2 d = (p - g.xy) / vec2(g.z, g.z * g.w); c += k.rgb * k.a * exp(-dot(d, d)); } }
  vec4 hz = uS[6], hc = uS[7]; if (hc.a > 0.) { float d = p.y - hz.x; c += hc.rgb * hc.a * (d < 0. ? exp(d / hz.y) : exp(-d / hz.z)) * mix(1., exp(-p.x * p.x * 1.6), hz.w); }
  vec4 fg = uS[8], fa = uS[9], fb = uS[10]; if (fa.a > 0.) { vec2 q = p * vec2(fg.x, fg.x * fg.z); vec4 w = nz(q * .35 + vec2(T * fg.y * .5, uF.w)); float n = nz(q + (w.xy - .5) * .55 + vec2(T * fg.y, -T * fg.y * .3) + uF.w).r * .65 + nz(q * 2.3 + (w.yx - .5) * .4 - vec2(T * fg.y * .7, 0.)).g * .35, m = smoothstep(fa.a, fa.a + .42, n), y = (p.y - fb.a) / fg.w; c += mix(fa.rgb, fb.rgb, clamp(w.r * 1.5 - .25, 0., 1.)) * m * exp(-y * y); }
  vec4 sh = uS[11], sk = uS[12], sc = uS[13]; if (sc.a > 0.) { vec2 d = p - sh.xy; float an = atan(d.x, d.y) - sh.z, r = length(d), x = an / sh.w, ray = 0.; if (sk.x > .5) { float n = sk.x, f = x * n * .5; ray = nz(vec2(f * .21 + T * sk.y * .05, .3 + uF.w)).r * .6 + nz(vec2(f * .53 - T * sk.y * .08, .7)).g * .4; ray = smoothstep(.42, .82, ray); } else { for (int i = 0; i < 4; i++) { float q = x - sin(T * sk.y * (.7 + .23 * float(i)) + float(i) * 1.9 + uF.w * 9.) * .8; ray += exp(-q * q * 160.); } } float dust = .7 + .6 * (nz(p * .55 + vec2(T * .012, T * .02)).r - .5); c += sc.rgb * sc.a * ray * exp(-x * x * 1.4) * exp(-r * sk.z) * dust; }
  o = vec4(c + (nz(gl_FragCoord.xy / 128.).a - .5) / 255., 1.);
}`;
export const JOIN_F = H + TOOLS + `in vec2 vU; out vec4 o; uniform sampler2D uTex; uniform vec4 uA; void main() { vec3 c = textureLod(uTex, vec2(vU.x, 1. - vU.y), 0.).rgb; c = mix(c, vec3(dot(c, vec3(.3, .55, .15))) * .7, uA.y); c = max(vec3(0.), c - .007); c *= 1. + .007 / max(.02, max(c.r, max(c.g, c.b))); c = max(vec3(0.), c + (nz(gl_FragCoord.xy / 128.).a - .5) * 1.6 / 255. * step(.0015, max(c.r, max(c.g, c.b)))); o = vec4(c, max(c.r, max(c.g, c.b)) * uA.x); }`;

/** Everything that flies: each particle's whole path is worked out from the clock, so seeking lands on the same picture. */
export const BIT_V = H + `
layout(location=0) in vec2 a; layout(location=1) in vec4 iPt; ${PROJ}uniform mat3 uV; uniform vec3 uVO; uniform vec4 E[11]; uniform float uSrc; uniform vec2 uTilt; out vec2 vT; flat out vec4 vC; flat out float vLod;
vec4 h4(float n) { vec4 p = fract(vec4(n * .1031, n * .1030, n * .0973, n * .1099)); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
void main() {
  float id = float(gl_InstanceID), seed = E[9].w, L = E[2].w, T = E[1].z, k = 0., ag, birth; vec4 h = h4(id * 1.37 + seed * 7.13 + 1.7);
  if (E[1].w < .5) { float tau = T / L - h.x; k = floor(tau); ag = (tau - k) * L; birth = T - ag; } else { birth = E[2].x + h.x * (E[2].y - E[2].x); ag = T - birth; }
  h = h4(id * 3.11 + mod(k, 512.) * 17.3 + seed * 3.7 + .5); vec4 g = h4(id * 5.77 + mod(k, 512.) * 9.1 + seed + 11.);
  float life = mix(E[2].z, E[2].w, h.y), q = ag / life; gl_Position = vec4(2., 2., 2., 1.); if (ag < 0. || q > 1. || birth < E[2].x - 1e-3 || birth > E[2].y + 1e-3) return;
  vec3 c0; if (uSrc > .5) c0 = uM * vec3(iPt.xy + (h.zw - .5) * E[0].xy, 0.) + uO; else c0 = uV * vec3(E[0].x + (h.z * 2. - 1.) * E[0].z, E[0].y + (h.w * 2. - 1.) * E[0].w, E[1].x + (g.x * 2. - 1.) * E[1].y) + uVO;
  float an = E[3].z + (g.y - .5) * E[3].w, sp = E[3].x * mix(1. - E[3].y, 1., g.z), dr = max(.02, E[4].z), e = (1. - exp(-dr * ag)) / dr; vec2 v0 = vec2(cos(an), sin(an)) * sp, gr = E[4].xy, m = v0 * e + gr * (ag - e) / dr, v = v0 * exp(-dr * ag) + gr * (1. - exp(-dr * ag)) / dr;
  float tf = E[5].x, ph = g.w * 6.283; vec2 tb = vec2(sin(ag * tf + ph) + .5 * sin(ag * tf * 2.3 + ph * 3.), cos(ag * tf * .8 + ph * 1.7) * .6) * E[4].w * min(1., ag * 1.5); if (E[10].x != 0.) { float w = E[10].x * ag; vec2 r = c0.xy + m - E[10].yz; m = E[10].yz + vec2(r.x * cos(w) - r.y * sin(w), r.x * sin(w) + r.y * cos(w)) - c0.xy; }
  vec3 w = c0 + vec3(m + tb, E[10].w * ag); float z = 1. - w.z * uPj.z; if (z < .06) return;
  float s = mix(E[6].x, E[6].y, h.x * h.x) * mix(E[6].z, E[6].w, q), stretch = E[5].w, flip = E[5].z > 0. ? cos(ag * E[5].z * (.6 + g.x * .8) + ph) : 1., rot = E[5].y * (g.x - .5) * 2. * ag + (E[5].y != 0. ? ph : 0.) + uTilt.x;
  vec2 l = (a * 2. - 1.) * s; l.x *= flip; if (stretch > 0.) { vec2 d = length(v) > 1. ? normalize(v) : vec2(0., 1.); l.y *= 1. + length(v) * stretch / max(1., s); l = vec2(l.x * d.y + l.y * d.x, -l.x * d.x + l.y * d.y); } else l = vec2(l.x * cos(rot) - l.y * sin(rot), l.x * sin(rot) + l.y * cos(rot));
  float al = E[7].w * smoothstep(0., E[9].y, q) * (1. - smoothstep(1. - E[9].z, 1., q)); al *= mix(1., .5 + .5 * sin(ag * (9. + 14. * g.x) * uTilt.y + ph), E[8].w); vec3 c = mix(E[7].rgb, E[8].rgb, q); c *= E[5].z > 0. ? .62 + .38 * abs(flip) + (flip > .9 ? .5 * E[8].w : 0.) : 1.;
  vC = vec4(c, al); vec2 tl = vec2(mod(E[9].x, 8.), floor(E[9].x / 8.)); vT = (tl + a) / vec2(8., 3.); vLod = max(0., log2(64. / max(1., s / z * uPj.w))); gl_Position = proj(w + vec3(l, 0.));
}`;
export const BIT_F = H + `in vec2 vT; flat in vec4 vC; flat in float vLod; out vec4 o; uniform sampler2D uTex; uniform float uOcc; void main() { float a = textureLod(uTex, vT, vLod).a * vC.a; if (a < .004) discard; o = vec4(vC.rgb * a, a * uOcc); }`;
