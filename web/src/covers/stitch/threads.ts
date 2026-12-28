/** Picks the thread colours for a cover: k-means over a small copy of the art, seeded with its most distinct colours. */
export const THREADS = 24;
export function threads(px: Uint8ClampedArray): Float32Array {
  const n = px.length / 4, step = 1, P: number[][] = []; for (let i = 0; i < n; i += step) P.push([px[i * 4] / 255, px[i * 4 + 1] / 255, px[i * 4 + 2] / 255]);
  const d2 = (a: number[], b: number[]) => { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2], l = 0.2126 * x + 0.7152 * y + 0.0722 * z; return x * x + y * y + z * z + l * l * 2.2; };
  const C: number[][] = [P[P.length >> 1].slice()], far = P.map(p => d2(p, C[0]));
  while (C.length < THREADS) { let k = 0; for (let i = 1; i < P.length; i++) if (far[i] > far[k]) k = i; C.push(P[k].slice()); for (let i = 0; i < P.length; i++) far[i] = Math.min(far[i], d2(P[i], C[C.length - 1])); }
  for (let it = 0; it < 5; it++) {
    const s = C.map(() => [0, 0, 0, 0]); for (const p of P) { let b = 0, m = 9; for (let k = 0; k < THREADS; k++) { const d = d2(p, C[k]); if (d < m) { m = d; b = k; } } const q = s[b]; q[0] += p[0]; q[1] += p[1]; q[2] += p[2]; q[3]++; }
    s.forEach((q, k) => { if (q[3]) C[k] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
  }
  // Dyed cotton is a touch more saturated than a printed cover.
  return Float32Array.from(C.flatMap(c => { const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map(v => Math.min(1, Math.max(0, l + (v - l) * 1.18))); }));
}
