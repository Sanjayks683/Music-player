/** Turns a drawn word (any script, shaped as a whole) into neatly packed round dots that follow its strokes. */
export interface Packed { n: number; /** CSS px, relative to the raster's origin */ x: Float32Array; y: Float32Array }

const INF = 1e20;
let cv: OffscreenCanvas | null = null, cx: OffscreenCanvasRenderingContext2D | null = null;
let F = new Float64Array(0), V = new Int32Array(0), Z = new Float64Array(0), G = new Float64Array(0);

/** Lower envelope of parabolas along one row or column. */
function edt1(g: Float64Array, off: number, step: number, n: number) {
  for (let i = 0; i < n; i++) G[i] = g[off + i * step];
  let k = 0; V[0] = 0; Z[0] = -INF; Z[1] = INF;
  for (let i = 1; i < n; i++) {
    let s: number;
    do { const r = V[k]; s = (G[i] - G[r] + i * i - r * r) / (i - r) / 2; } while (s <= Z[k] && --k > -1);
    V[++k] = i; Z[k] = s; Z[k + 1] = INF;
  }
  for (let i = 0, j = 0; i < n; i++) { while (Z[j + 1] < i) j++; const r = V[j], d = i - r; g[off + i * step] = G[r] + d * d; }
}

export interface Field { w: number; h: number; /** raster px per CSS px */ q: number; /** raster origin, CSS px */ ox: number; oy: number; /** distance to the edge, in raster px, positive inside */ d: Float32Array }

/** Rasterise with `draw`, crop to the ink and measure how deep inside it every pixel is. */
export function field(wCss: number, hCss: number, q: number, draw: (c: OffscreenCanvasRenderingContext2D) => void): Field {
  const W = Math.max(4, Math.ceil(wCss * q)), H = Math.max(4, Math.ceil(hCss * q));
  if (!cv) { cv = new OffscreenCanvas(1024, 256); cx = cv.getContext('2d', { willReadFrequently: true })!; }
  if (cv.width < W || cv.height < H) { cv.width = Math.max(cv.width, W); cv.height = Math.max(cv.height, H); }
  const c = cx!; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W + 1, H + 1); c.setTransform(q, 0, 0, q, 0, 0); c.fillStyle = '#fff'; draw(c);
  const px = new Uint32Array(c.getImageData(0, 0, W, H).data.buffer); let x0 = W, x1 = -1, y0 = -1, y1 = -1;
  for (let y = 0, i = 0; y < H; y++) { let l = -1, r = -1; for (let x = 0; x < W; x++, i++) if (px[i] >>> 24) { if (l < 0) l = x; r = x; } if (l >= 0) { if (y0 < 0) y0 = y; y1 = y; if (l < x0) x0 = l; if (r > x1) x1 = r; } }
  if (x1 < 0) { x0 = y0 = 0; x1 = y1 = 1; }
  // One clear pixel all round keeps every outline closed.
  const w = x1 - x0 + 5, h = y1 - y0 + 5, n = w * h, m = Math.max(w, h) + 1, d = new Float32Array(n);
  if (F.length < n) F = new Float64Array(n); if (G.length < m) { G = new Float64Array(m); V = new Int32Array(m); Z = new Float64Array(m + 1); }
  F.fill(0, 0, n); d.fill(-0.5);
  // Sub-pixel edges: a grey pixel sits part-way across the outline.
  for (let y = y0; y <= y1; y++) for (let x = x0, i = (y - y0 + 2) * w + 2, k = y * W + x0; x <= x1; x++, i++, k++) { const a = px[k] >>> 24; if (!a) continue; const e = a / 255 - 0.5; F[i] = a > 253 ? INF : e > 0 ? e * e : 0; d[i] = e; }
  for (let x = 2; x < w - 2; x++) edt1(F, x, w, h); for (let y = 2; y < h - 2; y++) edt1(F, y * w, 1, w);
  for (let i = 0; i < n; i++) if (F[i] > 0) d[i] = Math.sqrt(F[i] > 1e6 ? 1e6 : F[i]);
  return { w, h, q, ox: (x0 - 2 + 0.5) / q, oy: (y0 - 2 + 0.5) / q, d };
}

/** Typical half stroke thickness in CSS px (0 when there is no ink). */
export function halfStroke(f: Field): number {
  const { w, h, d } = f, v: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) { const k = d[i]; if (k > 0.5 && k >= d[i - 1] && k >= d[i + 1] && k >= d[i - w] && k >= d[i + w] && (k > d[i - 1] || k > d[i - w])) v.push(k); }
  if (!v.length) return 0; v.sort((a, b) => a - b); return v[Math.floor(v.length * 0.5)] / f.q;
}

/**
 * Pack dots `pitch` CSS px apart into the ink: rows hug the outline first, then the inside fills up.
 * A generator, so the work can be spread over several frames; it yields after each small piece.
 */
export function* packing(f: Field, pitchCss: number): Generator<void, Packed> {
  const { w, h, d, q } = f, p = pitchCss * q, d0 = p * 0.5, X: number[] = [], Y: number[] = [], K: number[] = [];
  // Spatial hash of the dots placed so far.
  const hs = p * 1.12, hw = Math.ceil((w + 2) / hs) + 2, hh = Math.ceil((h + 2) / hs) + 2, hc = new Int32Array(hw * hh).fill(-1); let hn = new Int32Array(2048);
  const cell = (x: number, y: number) => ((y / hs) | 0) * hw + ((x / hs) | 0) + hw + 1;
  const add = (x: number, y: number, k: number) => { const i = X.length; X.push(x); Y.push(y); K.push(k); if (hn.length <= i) { const n = new Int32Array(i * 2); n.set(hn); hn = n; } const c = cell(x, y); hn[i] = hc[c]; hc[c] = i; };
  const rehash = () => { hc.fill(-1); for (let i = 0; i < X.length; i++) { const c = cell(X[i], Y[i]); hn[i] = hc[c]; hc[c] = i; } };
  /** Is any dot closer than r (r <= hash cell size)? */
  const near = (x: number, y: number, r: number) => { const c = cell(x, y), r2 = r * r; for (let j = -hw; j <= hw; j += hw) for (let i = -1; i <= 1; i++) for (let k = hc[c + i + j]; k >= 0; k = hn[k]) { const a = X[k] - x, b = Y[k] - y; if (a * a + b * b < r2) return true; } return false; };
  const at = (x: number, y: number) => { const xi = Math.min(w - 2, Math.max(0, x | 0)), yi = Math.min(h - 2, Math.max(0, y | 0)), fx = x - xi, fy = y - yi, i = yi * w + xi; return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + w] * (1 - fx) + d[i + w + 1] * fx) * fy; };
  const seen = new Uint8Array(w * h);
  // ---- outline rows: trace the curve where depth = d0, keep its corners, space dots evenly between them
  for (let y0 = 0; y0 < h - 1; y0++) for (let x0 = 0; x0 < w - 1; x0++) {
    const i0 = y0 * w + x0; if ((d[i0] >= d0) === (d[i0 + 1] >= d0) || d[i0] < d0 || seen[i0] & 1) continue; // start where the curve leaves through a top edge
    const lx: number[] = [], ly: number[] = []; let x = x0, y = y0, e = 0, guard = w * h;
    // Walk cell to cell; `e` is the edge we leave through (0 top 1 right 2 bottom 3 left), ink kept on the left.
    while (guard--) {
      const i = y * w + x; if (seen[i] & (1 << e)) break; seen[i] |= 1 << e;
      const a = d[i], b = d[i + 1], c = d[i + w + 1], g = d[i + w];
      if (e === 0) { lx.push(x + (d0 - a) / (b - a)); ly.push(y); y--; } else if (e === 1) { lx.push(x + 1); ly.push(y + (d0 - b) / (c - b)); x++; } else if (e === 2) { lx.push(x + (d0 - g) / (c - g)); ly.push(y + 1); y++; } else { lx.push(x); ly.push(y + (d0 - a) / (g - a)); x--; }
      if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) break;
      const j = y * w + x, A = d[j] >= d0, B = d[j + 1] >= d0, C = d[j + w + 1] >= d0, D = d[j + w] >= d0, from = (e + 2) & 3;
      const ex = [A && !B, B && !C, C && !D, D && !A], cnt = +ex[0] + +ex[1] + +ex[2] + +ex[3];
      if (!cnt) break;
      if (cnt === 1) e = ex.indexOf(true); else { const mid = (d[j] + d[j + 1] + d[j + w] + d[j + w + 1]) / 4 >= d0; e = A && C ? (mid ? (from === 1 ? 0 : 2) : from === 1 ? 2 : 0) : mid ? (from === 0 ? 3 : 1) : from === 0 ? 1 : 3; }
    }
    const m = lx.length; if (m < 3) continue;
    // even resampling
    let len = 0; for (let i = 0; i < m; i++) { const j = (i + 1) % m; len += Math.hypot(lx[j] - lx[i], ly[j] - ly[i]); }
    if (len < p * 0.8) { let sx = 0, sy = 0; for (let i = 0; i < m; i++) { sx += lx[i]; sy += ly[i]; } if (!near(sx / m, sy / m, p * 0.76)) add(sx / m, sy / m, 0); continue; }
    const N = Math.max(8, Math.round((len / p) * 7)), hst = len / N, rx = new Float64Array(N), ry = new Float64Array(N);
    for (let i = 0, k = 0, acc = 0, sg = Math.hypot(lx[1 % m] - lx[0], ly[1 % m] - ly[0]); i < N; i++) { const s = i * hst; while (acc + sg < s && k < m - 1) { acc += sg; k++; const j = (k + 1) % m; sg = Math.hypot(lx[j] - lx[k], ly[j] - ly[k]); } const j = (k + 1) % m, u = sg ? Math.min(1, (s - acc) / sg) : 0; rx[i] = lx[k] + (lx[j] - lx[k]) * u; ry[i] = ly[k] + (ly[j] - ly[k]) * u; }
    const W = 4, turn = new Float64Array(N), cor: number[] = [];
    if (N > W * 3) {
      for (let i = 0; i < N; i++) { const a = (i - W + N) % N, b = (i + W) % N, ax = rx[i] - rx[a], ay = ry[i] - ry[a], bx = rx[b] - rx[i], by = ry[b] - ry[i]; turn[i] = Math.atan2(ax * by - ay * bx, ax * bx + ay * by); }
      for (let i = 0; i < N; i++) { const v = -turn[i]; if (v < 0.8) continue; let top = true; for (let k = 1; k <= W && top; k++) if (-turn[(i + k) % N] > v || -turn[(i - k + N) % N] >= v) top = false; if (top) cor.push(i); }
      for (let i = cor.length - 1; i > 0; i--) if (cor[i] - cor[i - 1] < 4) cor.splice(i, 1);
      if (cor.length > 1 && cor[0] + N - cor[cor.length - 1] < 4) cor.pop();
    }
    if (!cor.length) cor.push(0);
    for (const i of cor) if (!near(rx[i], ry[i], p * 0.74)) add(rx[i], ry[i], 0);
    for (let k = 0; k < cor.length; k++) { const a = cor[k], b = k + 1 < cor.length ? cor[k + 1] : cor[0] + N, L = b - a, n = Math.max(1, Math.round((L * hst) / p)); for (let j = 1; j < n; j++) { const s = a + (L * j) / n, i = Math.floor(s), u = s - i, i1 = i % N, i2 = (i + 1) % N, xx = rx[i1] + (rx[i2] - rx[i1]) * u, yy = ry[i1] + (ry[i2] - ry[i1]) * u; if (!near(xx, yy, p * 0.76)) add(xx, yy, 0); } }
    yield;
  }
  // ---- strokes too narrow for two rows: slide their dots onto the centre line
  for (let i = 0; i < X.length; i++) {
    let x = X[i], y = Y[i], k = at(x, y), gx = at(x + 0.7, y) - at(x - 0.7, y), gy = at(x, y + 0.7) - at(x, y - 0.7); const g = Math.hypot(gx, gy); if (g < 0.2) continue; gx /= g; gy /= g; let s = 0;
    while (s < p * 0.45) { const nk = at(x + gx * 0.35, y + gy * 0.35); if (nk <= k + 0.02) break; x += gx * 0.35; y += gy * 0.35; k = nk; s += 0.35; }
    if (s < p * 0.37) { X[i] = x; Y[i] = y; K[i] = 2; }
  }
  rehash(); yield;
  // ---- inside: drop dots wherever there is room, then let them push each other into place
  const fill = (depth: number, gap: number, kind: number) => { for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) if (d[i] >= depth && !near(x, y, gap)) add(x, y, kind); };
  const relax = function* (n: number) {
    for (let it = 0; it < n; it++) {
      for (let i = 0; i < X.length; i++) {
        if (K[i] === 0) continue; const x = X[i], y = Y[i], c = cell(x, y); let fx = 0, fy = 0;
        for (let j = -hw; j <= hw; j += hw) for (let k = -1; k <= 1; k++) for (let o = hc[c + j + k]; o >= 0; o = hn[o]) if (o !== i) { const a = x - X[o], b = y - Y[o], r = Math.sqrt(a * a + b * b) || 1e-3, l = p * 1.08 - r; if (l > 0) { fx += (a / r) * l; fy += (b / r) * l; } }
        let nx = x + fx * 0.34, ny = y + fy * 0.34; const lim = K[i] === 2 ? d0 * 0.6 : d0, k = at(nx, ny);
        if (k < lim || K[i] === 2) { const gx = at(nx + 0.7, ny) - at(nx - 0.7, ny), gy = at(nx, ny + 0.7) - at(nx, ny - 0.7), g = Math.hypot(gx, gy) || 1, mv = Math.min(p * 0.3, Math.max(0, lim - k)) + (K[i] === 2 ? Math.min(0.25, g * 0.2) : 0); nx += (gx / g) * mv; ny += (gy / g) * mv; }
        if (nx > 1 && ny > 1 && nx < w - 2 && ny < h - 2 && at(nx, ny) > 0) { X[i] = nx; Y[i] = ny; }
      }
      rehash(); yield;
    }
  };
  fill(d0 * 0.96, p * 0.86, 1); yield; yield* relax(9); fill(d0 * 0.96, p * 0.86, 1); yield; yield* relax(5);
  // ---- hairlines, dots and tiny marks: at least one row along their spine
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) { const k = d[i]; if (k > 0.05 && k < d0 && k >= d[i - 1] && k >= d[i + 1] && k >= d[i - w] && k >= d[i + w] && !near(x, y, p * 0.86)) add(x, y, 2); }
  yield; yield* relax(3);
  let n = 0; const xs = new Float32Array(X.length), ys = new Float32Array(X.length);
  rehash(); for (let i = 0; i < X.length; i++) { const x = X[i], y = Y[i]; let ok = true; const c = cell(x, y); for (let j = -hw; j <= hw && ok; j += hw) for (let k = -1; k <= 1 && ok; k++) for (let o = hc[c + j + k]; o >= 0; o = hn[o]) if (o < i && K[o] >= 0) { const a = x - X[o], b = y - Y[o]; if (a * a + b * b < p * p * 0.36) { ok = false; break; } } if (!ok) { K[i] = -1; continue; } xs[n] = x / q + f.ox; ys[n++] = y / q + f.oy; }
  return { n, x: xs.subarray(0, n), y: ys.subarray(0, n) };
}
