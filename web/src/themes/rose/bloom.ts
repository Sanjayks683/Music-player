/** A rose built from curved petal, leaf and stem surfaces, lit once in software, then read off on a square dot grid. */
import { clamp, lerp, noise, smooth } from '../../core/anim';

/** Drawing units: the whole flower stands in a box about 640 wide and 900 tall. x is measured from the flower's middle. */
export const TALL = 900, WIDE = 640;
export const HEAD = { x: 0, y: 292 };
export const enum Part { Petal, LeafL, LeafR, Stem }
export interface Flower { n: number; pitch: number; x: Float32Array; y: Float32Array; /** brightness 0..1 */ b: Float32Array; /** 1 on outlines and petal lips */ rim: Float32Array; part: Uint8Array }

const cache = new Map<number, Flower>();
type P2 = [number, number];
const bez = (a: P2, b: P2, c: P2, d: P2, t: number): P2 => { const u = 1 - t, p = u * u * u, q = 3 * u * u * t, r = 3 * u * t * t, s = t * t * t; return [a[0] * p + b[0] * q + c[0] * r + d[0] * s, a[1] * p + b[1] * q + c[1] * r + d[1] * s]; };

export function flower(pitch: number): Flower {
  const hit = cache.get(pitch); if (hit) return hit;
  // Fine buffer: three samples per dot each way.
  const SS = 3, q = SS / pitch, X0 = -WIDE / 2, W = Math.ceil(WIDE * q), H = Math.ceil((TALL + 10) * q), depth = new Float32Array(W * H).fill(-1e9), lum = new Float32Array(W * H), id = new Uint8Array(W * H), prt = new Uint8Array(W * H).fill(255), lip = new Float32Array(W * H);
  const put = (x: number, y: number, z: number, l: number, k: number, part: number, e: number) => { const i = Math.round((x - X0) * q), j = Math.round(y * q); if (i < 0 || j < 0 || i >= W || j >= H) return; const o = j * W + i; if (z <= depth[o]) return; depth[o] = z; lum[o] = l; id[o] = k; prt[o] = part; lip[o] = e; };

  // ---- head: petals wound round the middle by the golden angle, tight inside, open and curled outside
  const N = 27, R = 326, el = 0.56, ce = Math.cos(el), se = Math.sin(el), roll = -0.1, cr = Math.cos(roll), sr = Math.sin(roll), LX = -0.42, LY = -0.5, LZ = 0.76;
  const MU = 60, MV = 44, mesh = new Float32Array((MU + 1) * (MV + 1) * 5), V = 64, prof = new Float32Array((V + 1) * 2);
  for (let k = 0; k < N; k++) {
    const s = k / (N - 1), az = k * 2.39996 + 0.7, wrap = lerp(2.05, 0.92, s ** 0.55), len = 0.8 + 0.27 * s, ab = 0.5 + 0.95 * s, am = -0.14 + 0.66 * s ** 1.7, curl = 0.5 + 1.5 * s ** 0.8, w1 = noise(k * 1.7, 4) * 0.5;
    let r = 0.03 + 0.07 * s, z = -0.1 * s; for (let v = 0; v <= V; v++) { const t = v / V, a = am + (ab - am) * (1 - t) ** 1.6 + curl * smooth((t - 0.66) / 0.34) ** 1.3; prof[v * 2] = r; prof[v * 2 + 1] = z; r += (Math.sin(a) * len) / V; z += (Math.cos(a) * len * 1.34) / V; }
    const pos = (u: number, t: number): [number, number, number] => {
      const top = 1 - 0.3 * Math.abs(u) ** 2.6 - 0.035 * Math.exp(-((u / 0.16) ** 2)) * s, vv = clamp(t * top) * V, i = Math.min(V - 1, vv | 0), f = vv - i; let pr = lerp(prof[i * 2], prof[i * 2 + 2], f), pz = lerp(prof[i * 2 + 1], prof[i * 2 + 3], f);
      const wd = wrap * (0.5 + 0.5 * Math.sin(Math.PI * (0.1 + 0.52 * t))), th = az + u * wd; pr += (0.05 + 0.05 * s) * u * t + 0.03 * s * Math.sin(u * 5 + k) * t * t; pz += (0.035 * Math.sin(u * 3.1 + w1 * 6) + 0.02 * Math.cos(u * 7 + k * 2)) * s * t * t;
      return [Math.cos(th) * pr, Math.sin(th) * pr, pz];
    };
    // Light a mesh of points, then fill between them.
    for (let a = 0, o = 0; a <= MU; a++) { const u = (a / MU) * 2 - 1; for (let b = 0; b <= MV; b++, o += 5) {
      const t = b / MV, p = pos(u, t), e = 0.012, fu = u + e > 1 ? -1 : 1, fv = t > 0.98 ? -1 : 1, pu = pos(u + e * fu, t), pv = pos(u, t + e * fv);
      const ax = (pu[0] - p[0]) * fu, ay = (pu[1] - p[1]) * fu, az2 = (pu[2] - p[2]) * fu, bx = (pv[0] - p[0]) * fv, by = (pv[1] - p[1]) * fv, bz = (pv[2] - p[2]) * fv; let nx = ay * bz - az2 * by, ny = az2 * bx - ax * bz, nz = ax * by - ay * bx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      // Turn to the viewer: x right, y up, z towards us.
      const sx = p[0], sy = p[2] * ce + p[1] * se; let mx = nx, my = nz * ce + ny * se, mz = -ny * ce + nz * se; if (mz < 0) { mx = -mx; my = -my; mz = -mz; }
      const dif = Math.max(0, mx * LX - my * LY + mz * LZ), deep = smooth(t / 0.75);
      mesh[o] = HEAD.x + 4 + (sx * cr - sy * sr) * R; mesh[o + 1] = HEAD.y + 166 - (sx * sr + sy * cr) * R; mesh[o + 2] = -p[1] * ce + p[2] * se; mesh[o + 3] = (0.1 + 0.8 * dif ** 1.4) * (0.18 + 0.82 * deep) + 0.1 * (1 - mz); mesh[o + 4] = Math.max(smooth((t - 0.9) / 0.1), smooth((Math.abs(u) - 0.93) / 0.07) * smooth(t * 2.2));
    } }
    const S = (MV + 1) * 5, len2 = (i: number, j: number) => Math.hypot(mesh[i] - mesh[j], mesh[i + 1] - mesh[j + 1]) * q;
    for (let a = 0; a < MU; a++) for (let b = 0; b < MV; b++) {
      const A = a * S + b * 5, B = A + S, C = A + 5, D = B + 5, m = Math.ceil(Math.max(len2(A, B), len2(C, D)) * 1.25) + 1, n = Math.ceil(Math.max(len2(A, C), len2(B, D)) * 1.25) + 1;
      for (let i = 0; i < m; i++) { const f = i / m, g = 1 - f; const x0 = mesh[A] * g + mesh[B] * f, x1 = mesh[C] * g + mesh[D] * f, y0 = mesh[A + 1] * g + mesh[B + 1] * f, y1 = mesh[C + 1] * g + mesh[D + 1] * f, z0 = mesh[A + 2] * g + mesh[B + 2] * f, z1 = mesh[C + 2] * g + mesh[D + 2] * f, l0 = mesh[A + 3] * g + mesh[B + 3] * f, l1 = mesh[C + 3] * g + mesh[D + 3] * f, e0 = mesh[A + 4] * g + mesh[B + 4] * f, e1 = mesh[C + 4] * g + mesh[D + 4] * f;
        for (let j = 0; j < n; j++) { const v = j / n; put(x0 + (x1 - x0) * v, y0 + (y1 - y0) * v, z0 + (z1 - z0) * v, l0 + (l1 - l0) * v, k + 1, Part.Petal, e0 + (e1 - e0) * v); } }
    }
  }

  // ---- stem, two leaves, sepals
  const S0: P2 = [-28, 470], S1: P2 = [-70, 640], S2: P2 = [-118, 700], S3: P2 = [-46, 915], stemAt = (t: number) => bez(S0, S1, S2, S3, t);
  const tube = (at: (t: number) => P2, w: (t: number) => number, z: number, n: number, k: number, part: number, gain: number) => { for (let a = 0; a <= n; a++) { const t = a / n, p = at(t), p2 = at(Math.min(1, t + 0.004)), p1 = at(Math.max(0, t - 0.004)), dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1, ww = w(t); for (let u = -1; u <= 1; u += 0.5 / (ww * q)) put(p[0] - (dy / l) * u * ww, p[1] + (dx / l) * u * ww, z, gain * (0.34 + 0.5 * Math.max(0, 0.35 - u * 0.75 + 0.3 * (1 - u * u))), k, part, 0); } };
  tube(stemAt, t => 10.5 + 4 * (1 - smooth(t * 7)) + 5 * Math.exp(-(((t - 0.52) / 0.05) ** 2)), -3, 1600, 60, Part.Stem, 0.95);
  const leaf = (at: (t: number) => P2, w: (t: number, side: number) => number, k: number, part: number, z: number, lit: number) => {
    const n = 900; for (let a = 0; a <= n; a++) { const t = a / n, p = at(t), p2 = at(Math.min(1, t + 0.01)), p1 = at(Math.max(0, t - 0.01)), dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1; for (const sd of [-1, 1]) { const ww = w(t, sd); for (let u = 0; u <= 1; u += 0.45 / Math.max(1, ww * q)) {
      const vein = Math.abs((((t * 7.5 - u * 1.05) % 1) + 1) % 1 - 0.5) * 2, mid = smooth(1 - (u * ww) / 5), half = sd * lit > 0 ? 0.64 : 0.4, sh = half + 0.2 * Math.sin(Math.PI * u) * (sd * lit > 0 ? 1 : -0.4) + 0.16 * (t - 0.4) - 0.17 * smooth((vein - 0.72) / 0.28) * smooth(u * 5) - 0.42 * mid * (1 - t * 0.8);
      put(p[0] - (dy / l) * u * ww * sd, p[1] + (dx / l) * u * ww * sd, z, sh, k, part, 0); } } }
  };
  const lw = (m: number, tip: number) => (t: number) => m * Math.sin(Math.PI * Math.min(1, t ** 0.72)) ** 0.85 * (1 - tip * t * t);
  leaf(t => bez([-92, 668], [-150, 640], [-236, 590], [-252, 474], t), (t, s) => lw(s > 0 ? 66 : 58, 0.12)(t), 61, Part.LeafL, -2, 1);
  tube(t => bez([-72, 810], [-62, 770], [-54, 752], [-36, 730], t), () => 5.5, -2.5, 300, 60, Part.Stem, 1);
  leaf(t => bez([-44, 738], [30, 720], [110, 600], [218, 588], t), (t, s) => lw(s > 0 ? 66 : 62, 0.1)(t), 62, Part.LeafR, -2, -1);
  const sepal = (a: P2, b: P2, c: P2, d: P2, m: number, k: number) => leaf(t => bez(a, b, c, d, t), t => m * Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * t)) ** 0.9, k, Part.Stem, -1.5, 1);
  sepal([-30, 474], [20, 470], [40, 548], [132, 528], 17, 63); sepal([-26, 470], [-60, 476], [-110, 490], [-138, 462], 14, 64); sepal([-28, 470], [10, 500], [-4, 520], [22, 552], 9, 65);

  // ---- read the picture off on the grid; edges of each surface shine, whatever lies just behind them falls dark
  const nx = Math.floor(WIDE / pitch), ny = Math.floor(TALL / pitch), xs: number[] = [], ys: number[] = [], bs: number[] = [], rs: number[] = [], ps: number[] = [];
  const top = new Int16Array(nx * ny).fill(-1), zz = new Float32Array(nx * ny), ll = new Float32Array(nx * ny), ee = new Float32Array(nx * ny), pp = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = i * SS + 1, cy = j * SS + 1; let sum = 0, e = 0, hitN = 0; const c = cy * W + cx; let zc = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const o = (cy + b) * W + cx + a; if (cy + b >= H || cx + a >= W || prt[o] === 255) continue; hitN++; sum += lum[o]; e = Math.max(e, lip[o]); zc += depth[o]; }
    if (hitN < 5) continue; const g = j * nx + i, o = prt[c] === 255 ? c + 1 : c; top[g] = id[o]; pp[g] = prt[o] === 255 ? Part.Petal : prt[o]; ll[g] = sum / hitN; ee[g] = e; zz[g] = zc / hitN;
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const g = j * nx + i; if (top[g] < 0) continue; let out = 0, over = 0, front = 0;
    for (const [a, b, w] of [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [0, 2, 0.6], [0, -2, 0.6], [-2, 0, 0.6], [2, 0, 0.6]]) { const x = i + a, y = j + b, n = x < 0 || y < 0 || x >= nx || y >= ny ? -1 : y * nx + x, near = w === 1; if (n < 0 || top[n] < 0) { if (near && !(j > ny - 4)) out = 1; continue; } if (top[n] !== top[g]) { const dz = zz[n] - zz[g]; if (dz > 0.035) over = Math.max(over, w * smooth(dz / 0.16)); else if (dz < -0.035 && near) front = Math.max(front, smooth(-dz / 0.14)); } }
    const petal = pp[g] === Part.Petal; let b = ll[g], rim = out; if (petal) { rim = Math.max(rim, front * 0.9, ee[g] * 0.75); b = lerp(b, Math.max(b, 0.94), rim) * (1 - 0.86 * over); } else b = lerp(b, 0.95, out * 0.92);
    const y = (j + 0.5) * pitch; b *= 1 - smooth((y - 838) / 62) * 0.94; if (b < 0.115) continue; xs.push(X0 + (i + 0.5) * pitch); ys.push(y); bs.push(Math.min(1, b)); rs.push(rim); ps.push(pp[g]);
  }
  const f: Flower = { n: xs.length, pitch, x: Float32Array.from(xs), y: Float32Array.from(ys), b: Float32Array.from(bs), rim: Float32Array.from(rs), part: Uint8Array.from(ps) }; cache.set(pitch, f); return f;
}
