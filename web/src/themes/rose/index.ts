/** Magnetic Rose: a dotted rose sways on its stem while its petals snap into each word as it is sung. */
import type { Env, Frame, ThemeModule } from '../../core/types';
import { noise, rng } from '../../core/anim';
import { Magnet, type Formation } from '../record/magnet';
import { flower, HEAD, Part, TALL, WIDE } from './bloom';

function rose(env: Env): Formation {
  const { w, h } = env, port = h > w * 1.1, k = Math.min(h / TALL, (w / WIDE) * 0.96), fl = flower(env.preview ? 10.5 : 4.9), r = rng(12), top = port ? (h - TALL * k) * 0.42 : 0, cx = w / 2 - 4 * k;
  // Petals keep a hidden twin for most dots, so the bloom thins out but never falls apart when words borrow from it.
  const src: number[] = [], hid: number[] = [], sup: number[] = []; for (let i = 0; i < fl.n; i++) { src.push(i); hid.push(0); sup.push(fl.part[i] === Part.Petal && r() < 0.55 ? 1 : 0); } for (let pass = 0; pass < (env.preview ? 2 : 1); pass++) for (let i = 0; i < fl.n; i++) if (fl.part[i] === Part.Petal && r() < 0.6) { src.push(i); hid.push(1); sup.push(1); }
  const n = src.length, X = new Float32Array(n), Y = new Float32Array(n), O = new Float32Array(n), S = new Float32Array(n), bend = new Float32Array(n), mx = new Float32Array(n), my = new Float32Array(n), part = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const j = src[i], b = fl.b[j], x = fl.x[j], y = fl.y[j], p = fl.part[j]; X[i] = cx + x * k; Y[i] = top + y * k; O[i] = hid[i] ? 0 : Math.min(1, 0.16 + 0.9 * b); S[i] = fl.pitch * k * (0.2 + 0.24 * Math.min(1, b * 1.05)); part[i] = p; const up = (TALL - y) / TALL; bend[i] = up * up * 1.25;
    // Leaves turn about the point where they join the stem; the head nods about its base.
    const [ax, ay] = p === Part.LeafL ? [-92, 668] : p === Part.LeafR ? [-44, 738] : p === Part.Petal ? [-28, 480] : [x, y]; mx[i] = -(y - ay) * k; my[i] = (x - ax) * k;
  }
  let wave = 9; const nod = new Float32Array(4);
  return {
    n, supply: Uint8Array.from(sup), clear: 18 * k, swell: 0.12, mid: { x: cx + HEAD.x * k, y: top + HEAD.y * k }, text: { cx: w / 2, cy: top + 312 * k, w0: Math.min(w * 0.92, 660 * k), w: Math.min(w * 0.92, 980 * k), h: 515 * k, rows: 3 },
    pose(f: Frame, busy, x, y, ra, a) {
      const t = f.now, calm = env.reduceMotion, b = f.beat; if (b.onset) wave = 0; wave += f.dt; const wind = calm ? 0 : (Math.sin(t * 0.62) * 0.7 + noise(t * 0.23, 5) * 0.9) * 15 * k;
      nod[0] = calm ? 0 : Math.sin(t * 0.62 - 0.5) * 0.016 + noise(t * 0.31, 9) * 0.014; nod[1] = calm ? 0 : Math.sin(t * 0.9 + 1) * 0.022 + noise(t * 0.4, 2) * 0.02; nod[2] = calm ? 0 : Math.sin(t * 0.83 + 2.4) * 0.024 + noise(t * 0.37, 7) * 0.02;
      // Each beat sends a faint ring of light through the petals; a slow gleam drifts across the whole flower.
      const wr = (30 + wave * 760) * k, ww = 1 / (70 * k), amp = calm ? 0 : Math.exp(-wave * 2.8) * 0.5, lift = 1 + 0.12 * b.pulse, hush = 1 - 0.42 * busy, gx = cx + (Math.sin(t * 0.27) * 260) * k, gw = 1 / (150 * k), hx = cx + HEAD.x * k, hy = top + HEAD.y * k;
      for (let i = 0; i < n; i++) {
        const p = part[i], nd = nod[p], px = X[i] + bend[i] * wind + mx[i] * nd, py = Y[i] + my[i] * nd; x[i] = px; y[i] = py; const o = O[i]; if (o === 0) { a[i] = 0; ra[i] = S[i]; continue; }
        const dx = X[i] - hx, dy = Y[i] - hy, d = (Math.sqrt(dx * dx + dy * dy) - wr) * ww, g = (X[i] + (Y[i] - hy) * 0.4 - gx) * gw, z = d > -2 && d < 2 ? amp * (1 - d * d * 0.25) : 0, s = g > -1 && g < 1 ? (1 - g * g) * 0.22 : 0, v = o * (0.9 + s + z) * lift * (p === Part.Petal ? hush : 1); a[i] = v > 1 ? 1 : v; ra[i] = S[i] * (1 + 0.12 * z);
      }
    },
  };
}
export default { create: (h, e) => new Magnet(h, e, rose) } satisfies ThemeModule;
