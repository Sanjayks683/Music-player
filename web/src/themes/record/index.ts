/** Record: thousands of dots spin as a vinyl record and snap into each word as it is sung. */
import type { Env, Frame, ThemeModule } from '../../core/types';
import { approach, noise, rng } from '../../core/anim';
import { Magnet, type Formation } from './magnet';

/** Rows of grooves between gaps, from the rim inward. */
const BANDS = [6, 3, 3, 4, 3, 5, 3, 4];
/** Two fixed glints the grooves turn under. */
const GX = Math.cos(-0.82), GY = Math.sin(-0.82);

function record(env: Env): Formation {
  const { w, h } = env, port = h > w * 1.1, R = Math.min(w, h) * 0.475, k = R / 428, cx = w / 2, cy = port ? h * 0.47 : h / 2, r = rng(33);
  const gap = Math.max(env.preview ? 3.1 : 4.6, 7.3 * k), rowGap = gap * 1.06, dot = gap / 7.3;
  const X: number[] = [], Y: number[] = [], Q: number[] = [], S: number[] = [], O: number[] = [], G: number[] = [], U: number[] = [];
  let ring = 0; const row = (rad: number, step: number, size: number, op: (th: number) => number, lend: boolean) => { const n = Math.max(6, Math.round((Math.PI * 2 * rad) / step)), o = r() * 6.283; for (let i = 0; i < n; i++) { const th = o + (i / n) * Math.PI * 2; X.push(Math.cos(th)); Y.push(Math.sin(th)); Q.push(rad); S.push(size * dot); O.push(op(th)); G.push(ring); U.push(lend && r() < 0.5 ? 1 : 0); } ring++; };
  row(R, 7.4 * dot, 1.55, () => 0.62, false);
  let rad = R * 0.945; const inner = R * 0.36;
  BANDS.concat(BANDS).some((rows, b) => {
    for (let j = 0; j < rows && rad > inner; j++, rad -= rowGap) {
      const t = (rad / R - 0.36) / 0.585, edge = j === 0 || j === rows - 1, lvl = b === 0 ? 0.3 + 0.06 * j : 0.8 - 0.16 * Math.abs(t - 0.5), sz = b === 0 ? 1.2 + 0.07 * j : 1.72;
      row(rad, gap, sz, th => {
        // Broken arcs and slow light-dark drift along each band make the turning visible.
        const cut = b > 0 && noise(Math.cos(th) * 3.4 + b * 7.3, Math.sin(th) * 3.4 + j * 1.9) + noise(th * 9, ring * 3.7) * 0.34 < (edge ? -0.12 : -0.42), tone = 0.78 + 0.6 * noise(Math.cos(th) * 1.5 + b * 3.1, Math.sin(th) * 1.5 - b);
        return cut ? 0 : lvl * tone * (0.92 + r() * 0.16);
      }, true);
    }
    rad -= rowGap * (b === 0 ? 1.1 : 0.95); return rad <= inner;
  });
  // Label: a bright ring, printed arcs, and the spindle.
  const L = R * 0.312; row(L, 6.1 * dot, 2.05, () => 1, false); for (let q = L - rowGap * 1.7, j = 0; q > R * 0.075; q -= rowGap, j++) { const jj = j; row(q, gap, 1.35, th => { const a = Math.sin(th), print = (jj === 2 || jj === 3 || jj === 4) && Math.abs(Math.abs(a) - 0.93) < 0.12, dash = noise(th * 7, jj * 5.1) > -0.2; return print && dash ? 0.85 : 0.2 + 0.1 * noise(th * 2, jj); }, true); } row(R * 0.045, 6 * dot, 1.7, () => 0.8, false);
  // Unseen spares resting in the grooves: they supply most of the letters, so lending thins the record instead of tearing holes in it.
  const seen = X.length, first = Math.round((2 * Math.PI * R) / (7.4 * dot)); for (let i = first; i < seen; i++) if (r() < 0.6 && Q[i] > R * 0.33) { X.push(X[i]); Y.push(Y[i]); Q.push(Q[i]); S.push(S[i]); O.push(0); G.push(G[i]); U.push(1); }
  const n = X.length, ux = Float32Array.from(X), uy = Float32Array.from(Y), q = Float32Array.from(Q), sz = Float32Array.from(S), op = Float32Array.from(O), gi = Uint8Array.from(G), gain = new Float32Array(ring), push = new Float32Array(ring), rr = new Float32Array(ring); for (let i = 0; i < n; i++) rr[gi[i]] = q[i] / R;
  let ang = 0, speed = 0, wave = 9;
  return {
    n, supply: Uint8Array.from(U), clear: 27 * k, swell: 0.42, mid: { x: cx, y: cy }, text: { cx, cy, w0: Math.min(w * 0.9, R * 1.95), w: Math.min(w * 0.9, R * 2.3), h: port ? R * 1.5 : R * 1.36, rows: port ? 4 : 3 },
    pose(f: Frame, busy, x, y, ra, a) {
      // 8 turns a minute; it runs down gently when the music stops.
      const goal = env.reduceMotion ? 0 : f.playing ? 0.84 : 0; speed = f.seeked ? goal : approach(speed, goal, f.dt, goal ? 0.3 : 0.9); ang = (ang + speed * f.dt) % (Math.PI * 2);
      const b = f.beat; if (b.onset) wave = 0; wave += f.dt; const c = Math.cos(ang), s = Math.sin(ang), wr = 0.2 + wave * 1.9, amp = env.reduceMotion ? 0 : Math.exp(-wave * 2.6);
      for (let g = 0; g < ring; g++) { const d = (rr[g] - wr) / 0.11, z = Math.exp(-d * d) * amp; gain[g] = 1.06 - 0.12 * busy + 0.16 * b.pulse + 0.55 * z; push[g] = 1 + (z * 2.4 * k) / Math.max(1, rr[g] * R); }
      for (let i = 0; i < n; i++) { const g = gi[i], wx = ux[i] * c - uy[i] * s, wy = ux[i] * s + uy[i] * c, d = wx * GX + wy * GY; let l = d * d; l *= l; l *= l; const rad = q[i] * push[g]; x[i] = cx + wx * rad; y[i] = cy + wy * rad; const o = op[i] * (0.84 + 0.66 * l) * gain[g]; a[i] = o > 1 ? 1 : o; ra[i] = sz[i] * (0.94 + 0.24 * l); }
    },
  };
}
export default { create: (h, e) => new Magnet(h, e, record) } satisfies ThemeModule;
