/** Little drawn maps for the thread's place cards: a street walk, an island, a waterfront district. All invented artwork; only the place names are real. */
import type { Env } from '../../core/types';
import { lerp, noise, rng } from '../../core/anim';
import { sprite } from './kit';

export type Kind = 'walk' | 'island' | 'district';
export interface MapArt { kind: Kind; place: string; img: OffscreenCanvas; /** drawn size incl. margin, CSS px */ w: number; h: number; /** route or focus points in map px */ path: [number, number][]; len: number[]; heading: number }

const PLACES: Record<Kind, [string, string][]> = {
  walk: [['Shibuya Crossing, Tokyo', ''], ['La Rambla, Barcelona', ''], ['T. Nagar, Chennai', ''], ['Brick Lane, London', ''], ['Hongdae, Seoul', ''], ['Bandra West, Mumbai', ''], ['Bourbon Street, New Orleans', ''], ['Khan el-Khalili, Cairo', ''], ['Rue de Rivoli, Paris', ''], ['Istiklal Avenue, Istanbul', ''], ['Yaowarat Road, Bangkok', ''], ['Queen Street, Toronto', '']],
  island: [['Liberty Island, New York', 'Upper Bay'], ['Alcatraz Island, San Francisco', 'San Francisco Bay'], ['Elephanta Island, Mumbai', 'Thane Creek'], ['Suomenlinna, Helsinki', 'Gulf of Finland'], ['Burano, Venice', 'Venetian Lagoon'], ['Nami Island, Chuncheon', 'Bukhan River'], ['Enoshima, Fujisawa', 'Sagami Bay'], ['Robben Island, Cape Town', 'Table Bay']],
  district: [['Marina Beach, Chennai', 'Bay of Bengal'], ['Marina Bay, Singapore', 'Marina Reservoir'], ['Cubbon Park, Bengaluru', ''], ['Southbank, London', 'River Thames'], ['Yeouido, Seoul', 'Han River'], ['The Bund, Shanghai', 'Huangpu River'], ['Battery Park, New York', 'Hudson River'], ['Golden Horn, Istanbul', 'Golden Horn'], ['Hussain Sagar, Hyderabad', 'Hussain Sagar']],
};
type P = [number, number]; type C2 = OffscreenCanvasRenderingContext2D;
const poly = (c: C2, p: P[], close = true) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (close) c.closePath(); };
/** Smooth closed or open curve through points. */
const curve = (c: C2, p: P[], close: boolean) => { const n = p.length, m = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; c.beginPath(); if (close) { const s = m(p[n - 1], p[0]); c.moveTo(...s); for (let i = 0; i < n; i++) c.quadraticCurveTo(...p[i], ...m(p[i], p[(i + 1) % n])); c.closePath(); } else { c.moveTo(...p[0]); for (let i = 1; i < n - 1; i++) c.quadraticCurveTo(...p[i], ...m(p[i], p[i + 1])); c.lineTo(...p[n - 1]); } };
const word = (c: C2, env: Env, s: string, x: number, y: number, size: number, col: string, rot = 0, italic = false) => { c.save(); c.translate(x, y); c.rotate(rot); c.font = `${italic ? 'italic ' : ''}560 ${size}px ${env.font.family}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = size * 0.24; c.lineJoin = 'round'; c.strokeStyle = 'rgba(20,24,60,.55)'; c.strokeText(s, 0, 0); c.fillStyle = col; c.fillText(s, 0, 0); c.restore(); };

/** A block of houses with a hint of height: dark side first, lit roof on top. */
function block(c: C2, q: P[], R: () => number, u: number, roofs: string[]) {
  const [a, b, d, e] = q, at = (s: number, t: number): P => { const x1 = lerp(a[0], b[0], s), y1 = lerp(a[1], b[1], s), x2 = lerp(e[0], d[0], s), y2 = lerp(e[1], d[1], s); return [lerp(x1, x2, t), lerp(y1, y2, t)]; };
  const n = 2 + Math.floor(R() * 3), m = 1 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    if (R() < 0.1) continue; const g = 0.05, s0 = i / n + g * R(), s1 = (i + 1) / n - g * R() - 0.02, t0 = j / m + g * R(), t1 = (j + 1) / m - g * R() - 0.03, base = [at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)];
    const hgt = u * (0.05 + R() * R() * 0.34), top = base.map(([x, y]) => [x - hgt * 0.22, y - hgt] as P);
    c.fillStyle = 'rgba(24,24,56,.75)'; for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; poly(c, [base[k], base[k2], top[k2], top[k]]); c.fill(); }
    poly(c, top); c.fillStyle = roofs[Math.floor(R() * roofs.length)]; c.fill();
  }
}

function walk(env: Env, c: C2, W: number, H: number, u: number, R: () => number): P[] {
  c.fillStyle = '#4d668f'; c.fillRect(0, 0, W, H);
  const rot = (R() - 0.5) * 0.7, cs = u * 1.35, cols = Math.ceil(W / cs) + 5, rows = Math.ceil(H / (cs * 0.72)) + 6, seed = R() * 90;
  const pt = (i: number, j: number): P => { const x = (i - cols / 2 + 0.5) * cs + noise(i * 0.45 + seed, j * 0.5) * cs * 0.55, y = (j - rows / 2 + 0.5) * cs * 0.72 + noise(i * 0.5, j * 0.45 + seed) * cs * 0.5; return [W / 2 + x * Math.cos(rot) - y * Math.sin(rot), H / 2 + x * Math.sin(rot) + y * Math.cos(rot)]; };
  const avenue = 2 + Math.floor(R() * 3), roofs = ['#3e3c66', '#46406c', '#3a4a74', '#39436e', '#4a4673', '#35506f'];
  const inset = (q: P[], a: number, b: number): P[] => { const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4; return q.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; const k = 1 - (a + b) / d; return [cx + (x - cx) * k, cy + (y - cy) * k]; }); };
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)]; const qq = inset(q, u * 0.12, i % avenue === 0 ? u * 0.08 : 0); if (R() < 0.05) { poly(c, qq); c.fillStyle = '#2f6a63'; c.fill(); } else { poly(c, qq); c.fillStyle = '#34406a'; c.fill(); block(c, qq, R, u, roofs); } }
  // Rail line and road markings.
  c.lineCap = 'round'; const ra: P[] = Array.from({ length: 9 }, (_, k) => [W * (0.12 + 0.5 * (k / 8)) + noise(k * 0.4, seed) * u, -u + (H + 2 * u) * (k / 8)]); curve(c, ra, false); c.strokeStyle = 'rgba(16,18,44,.6)'; c.lineWidth = u * 0.3; c.stroke(); c.strokeStyle = 'rgba(190,200,235,.38)'; c.lineWidth = u * 0.035; c.stroke(); c.setLineDash([u * 0.05, u * 0.09]); c.lineWidth = u * 0.14; c.strokeStyle = 'rgba(190,200,235,.2)'; c.stroke(); c.setLineDash([]);
  for (let k = 0; k < 34; k++) word(c, env, String(1 + Math.floor(R() * 38)), R() * W, R() * H, u * 0.17, 'rgba(214,222,250,.62)');
  // The walk: along the streets from left to right.
  const path: P[] = []; let i = 0, j = Math.floor(rows / 2); const cells: [number, number][] = []; for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) { const p = pt(a, b); if (Math.hypot((p[0] - W * 0.16) / W, (p[1] - H * 0.52) / H) < Math.hypot((pt(i, j)[0] - W * 0.16) / W, (pt(i, j)[1] - H * 0.52) / H)) { i = a; j = b; } }
  let dir = 0; for (let s = 0; s < 40; s++) { cells.push([i, j]); const p = pt(i, j); path.push(p); if (p[0] > W * 0.8) break; const y = p[1] / H, up = pt(i, j - 1), dn = pt(i, j + 1); const turn = s > 0 && dir === 0 && R() < 0.62; if (turn && (y > 0.68 || (R() < 0.5 && up[1] > H * 0.36))) { j--; dir = 1; } else if (turn && dn[1] < H * 0.8 && y < 0.72) { j++; dir = 1; } else { i++; dir = 0; } }
  return path;
}
function ring(cx: number, cy: number, r: number, n: number, amp: number, seed: number, sx = 1, sy = 1, rot = 0): P[] { return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = r * (1 + noise(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3 + seed) * amp), x = Math.cos(a) * k * sx, y = Math.sin(a) * k * sy; return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]; }); }
function trees(c: C2, u: number, n: number, R: () => number, at: () => P, col: string) { for (let i = 0; i < n; i++) { const [x, y] = at(); c.fillStyle = 'rgba(6,24,30,.4)'; c.beginPath(); c.arc(x + u * 0.03, y + u * 0.04, u * 0.07, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(x, y, u * (0.045 + R() * 0.035), 0, 7); c.fill(); } }
function island(env: Env, c: C2, W: number, H: number, u: number, R: () => number, water: string): P[] {
  const g = c.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, '#18256e'); g.addColorStop(1, '#1c2c80'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const seed = R() * 90, cx = W * 0.5, cy = H * 0.5, rot = (R() - 0.5) * 1.6; c.lineJoin = 'round';
  // Far shore on one side, soundings as thin depth lines.
  const side = R() < 0.5 ? 1 : -1, shore: P[] = Array.from({ length: 12 }, (_, i) => [cx + side * W * (0.36 + 0.09 * noise(i * 0.5, seed)) + side * i * u * 0.06, -u + (H + 2 * u) * (i / 11)]);
  for (let k = 5; k >= 1; k--) { curve(c, ring(cx, cy, u * (1.35 + k * 0.62), 26, 0.34, seed, 1.25, 0.85, rot), true); c.strokeStyle = `rgba(110,150,255,${0.13 - k * 0.018})`; c.lineWidth = u * 0.03; c.stroke(); c.fillStyle = 'rgba(52,86,190,.055)'; c.fill(); }
  curve(c, shore, false); c.lineTo(side > 0 ? W + u : -u, H + u); c.lineTo(side > 0 ? W + u : -u, -u); c.closePath(); c.fillStyle = '#20314f'; c.fill(); c.strokeStyle = '#33507c'; c.lineWidth = u * 0.05; c.stroke();
  const ferry: P[] = [[cx - side * W * 0.55, H * 0.82], [cx - side * W * 0.25, H * 0.7], [cx - side * u * 1.1, cy + u * 0.35], [cx, cy]]; c.setLineDash([u * 0.12, u * 0.14]); curve(c, ferry, false); c.strokeStyle = 'rgba(150,180,255,.38)'; c.lineWidth = u * 0.035; c.stroke(); c.setLineDash([]);
  const sh = (r: number) => ring(cx, cy, u * r, 26, 0.36, seed, 1.25, 0.85, rot);
  curve(c, sh(1.5), true); c.fillStyle = '#8c8a6a'; c.fill(); curve(c, sh(1.43), true); c.fillStyle = '#1f6f5f'; c.fill(); curve(c, sh(0.95), true); c.fillStyle = '#268070'; c.fill(); curve(c, sh(1.18), true); c.strokeStyle = 'rgba(214,226,200,.4)'; c.lineWidth = u * 0.04; c.stroke();
  trees(c, u, 46, R, () => { const a = R() * 6.28, r = u * (0.4 + R() * 0.72); const x = Math.cos(a) * r * 1.2, y = Math.sin(a) * r * 0.75; return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]; }, '#3f9c7f');
  for (let i = 0; i < 4; i++) { const a = R() * 6.28, q = ring(cx + Math.cos(a) * u * 0.85, cy + Math.sin(a) * u * 0.5, u * 0.16, 4, 0.05, i, 1.3, 0.8, rot + 0.78); poly(c, q.map(([x, y]) => [x, y + u * 0.05])); c.fillStyle = 'rgba(10,20,40,.6)'; c.fill(); poly(c, q); c.fillStyle = '#b9bccb'; c.fill(); }
  if (water) water.split(' ').forEach((s, i, a) => word(c, env, s, cx - side * W * 0.27, H * 0.7 + (i - (a.length - 1) / 2) * u * 0.32, u * 0.27, 'rgba(120,170,255,.85)', 0, true));
  return [[cx, cy]];
}
function district(env: Env, c: C2, W: number, H: number, u: number, R: () => number, water: string): P[] {
  c.fillStyle = '#23485a'; c.fillRect(0, 0, W, H); const seed = R() * 90, cx = W * 0.5, cy = H * 0.52, tilt = -0.18 - R() * 0.25;
  const along = (d: number, wob: number): P[] => Array.from({ length: 12 }, (_, i) => { const x = -W * 0.62 + W * 1.24 * (i / 11), y = d + noise(i * 0.42 + seed, d * 0.01) * wob; return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]; });
  // Park bands, then water, then the city on the far side.
  for (let i = 0; i < 9; i++) { const q = ring(R() * W, R() * H, u * (0.7 + R() * 1.3), 9, 0.5, R() * 50, 1.3, 0.8, R() * 3); curve(c, q, true); c.fillStyle = ['#2a6b4e', '#256247', '#2f7556'][i % 3]; c.fill(); }
  const w1 = along(u * 1.15, u * 0.7), w2 = along(u * 2.6, u * 0.9); c.beginPath(); w1.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); [...w2].reverse().forEach(p => c.lineTo(...p)); c.closePath(); c.fillStyle = '#20308a'; c.fill(); c.strokeStyle = '#4c63c4'; c.lineWidth = u * 0.045; c.stroke();
  for (let i = 0; i < 24; i++) { const x = (i / 24 - 0.5) * W * 1.15, y = -u * (1.45 + (i % 3) * 0.62) + noise(i, seed) * u * 0.2, r = u * 0.27, q = [[-r, -r * 0.7], [r, -r * 0.7], [r, r * 0.7], [-r, r * 0.7]].map(([a, b]) => { const X = x + a, Y = y + b; return [cx + X * Math.cos(tilt) - Y * Math.sin(tilt), cy + X * Math.sin(tilt) + Y * Math.cos(tilt)] as P; }); poly(c, q.map(([a, b]) => [a - u * 0.05, b - u * 0.03])); c.fillStyle = '#263a58'; c.fill(); block(c, q, R, u * 0.9, ['#4a4775', '#54507f', '#40608a', '#5b5a86']); }
  const road = (p: P[], w: number, col: string, mark: string) => { curve(c, p, false); c.lineCap = 'butt'; c.strokeStyle = 'rgba(12,20,40,.55)'; c.lineWidth = w * 1.35; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke(); c.strokeStyle = mark; c.lineWidth = w * 0.07; c.setLineDash([w * 0.5, w * 0.5]); c.stroke(); c.setLineDash([]); };
  for (let i = 0; i < 3; i++) { const x = W * (0.16 + i * 0.34) + R() * u; road([[x - u, -u], [x - u * 0.2, H * 0.3], [x + u * 0.5, H * 0.6], [x + u * 0.8, H + u]], u * 0.15, '#6c84a4', 'rgba(255,255,255,.1)'); }
  road(along(u * 0.72, u * 0.5), u * 0.34, '#8398b4', 'rgba(255,255,255,.35)'); road(along(-u * 0.9, u * 0.5), u * 0.2, '#768cab', 'rgba(255,255,255,.2)');
  for (let i = 0; i < 4; i++) { curve(c, ring(R() * W, cy - u * (0.2 + R() * 0.4), u * (0.4 + R() * 0.3), 9, 0.3, i, 1.3, 0.7, tilt), true); c.strokeStyle = 'rgba(196,216,190,.32)'; c.lineWidth = u * 0.035; c.stroke(); }
  trees(c, u, 60, R, () => { const x = (R() - 0.5) * W * 1.1, y = (R() - 0.55) * u * 1.3; return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]; }, '#3d9068');
  if (water) { const p = along(u * 1.75, u * 0.3)[3]; word(c, env, water, p[0], p[1], u * 0.26, 'rgba(140,170,255,.9)', tilt, true); }
  return [[cx, cy + u * 0.1]];
}

/** `w`,`h` = visible window. The picture is a little bigger so it can glide and zoom. */
export function mapArt(env: Env, seed: number | string, nth: number, w: number, h: number): MapArt {
  const R = rng(seed), kinds: Kind[] = ['walk', 'island', 'district'], kind = kinds[nth % 3], list = PLACES[kind], [place, water] = list[Math.floor(R() * list.length)], W = w * 1.12, H = h * 1.2, u = h * 0.24; let path: P[] = [];
  const img = sprite(env, W, H, c => { path = kind === 'walk' ? walk(env, c, W, H, u, R) : kind === 'island' ? island(env, c, W, H, u, R, water) : district(env, c, W, H, u, R, water); }, Math.min(2, env.dpr * 1.15));
  const len = [0]; for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  return { kind, place, img, w: W, h: H, path, len, heading: R() * 6.28 };
}
