import { describe, expect, it } from 'vitest';
import { read, type Act } from '../core/meaning';
import type { Env } from '../core/types';
import { FIXTURES } from '../dev/fixtures';
import { CHANNELS, RECIPES, WORLDS } from './acts';
import { gestureAt } from './gesture';
import { compose, sample } from './score';

const env = (opts: Record<string, string> = {}) => ({ w: 1480, h: 924, opts, reduceMotion: false }) as unknown as Env;
const at = (a: Float32Array, rate: number, t: number) => sample(a, t * rate), ix = (c: (typeof CHANNELS)[number]) => CHANNELS.indexOf(c);
const longest = (id: string, line: number) => FIXTURES[id]().lines[line].words.reduce((a, b) => (b.text.length > a.text.length ? b : a));

describe('scenery', () => {
  it('keeps every gesture small and brings the page back to rest', () => {
    for (const act of Object.keys(RECIPES)) for (const pre of ['', 'no-']) {
      const s = compose(FIXTURES.sense(), env({ act: pre + act }), {}); let rests = false, move = 0, scale = 0, rot = 0;
      for (let t = 0; t < 30; t += 1 / 60) { const g = gestureAt(s.moves, t, 924, 1); if (!g) { rests = true; continue; } move = Math.max(move, Math.abs(g.x), Math.abs(g.y)); scale = Math.max(scale, Math.abs(g.scale - 1)); rot = Math.max(rot, Math.abs(g.rot)); }
      expect(rests, act).toBe(true); expect(move, act).toBeLessThan(924 * 0.04); expect(scale, act).toBeLessThan(0.04); expect(rot, act).toBeLessThan((3 * Math.PI) / 180);
      // The last frame before rest is already as good as still.
      for (const m of s.moves.slice(0, 3)) { const g = gestureAt([m], m.t + m.dur - 1 / 240, 924, 1); if (g) { expect(Math.abs(g.x) + Math.abs(g.y), `${act} ${m.kind}`).toBeLessThan(0.6); expect(Math.abs(g.rot)).toBeLessThan(0.0008); expect(Math.abs(g.scale - 1)).toBeLessThan(0.0008); } }
    }
  });
  it('starts with the word, holds through the line and lets go', () => {
    const w = longest('sense', 5), s = compose(FIXTURES.sense(), env({ act: 'rain', world: 'gold' }), {}), v = (t: number) => at(s.now[ix('rain')], s.rate, t), quiet = compose(FIXTURES.sense(), env({ act: 'rain', world: 'gold' }), {});
    expect(v(w.start + 0.35)).toBeGreaterThan(0.8); const end = FIXTURES.sense().lines[5].end; expect(v(end)).toBeGreaterThan(0.8); expect(v(end + 1)).toBeGreaterThan(0.2); expect(v(end + 3.4)).toBeLessThan(0.15); expect(quiet.now[3]).toEqual(s.now[3]);
  });
  it('holds a negated thing back', () => {
    const w = longest('sense', 5), s = compose(FIXTURES.sense(), env({ act: 'no-rain', world: 'rain' }), {}), v = (c: (typeof CHANNELS)[number], t: number) => at(s.now[ix(c)], s.rate, t);
    let top = 0; for (let t = w.start; t < w.start + 3; t += 0.05) top = Math.max(top, v('rain', t)); expect(top).toBeLessThan(0.62); expect(v('rain', w.start + 3.4)).toBeLessThan(0.08); expect(v('dawn', w.start + 1.6)).toBeGreaterThan(0.2);
  });
  it('is the same every time, stays in range, and lets time run forward only', () => {
    for (const id of Object.keys(FIXTURES)) {
      const a = compose(FIXTURES[id](), env(), { rain: 1.4 }), b = compose(FIXTURES[id](), env(), { rain: 1.4 }); expect(a.tex).toEqual(b.tex); expect(a.events).toEqual(b.events); expect(a.tau.every((x, i) => Number.isFinite(x) && (!i || x > a.tau[i - 1]))).toBe(true);
      for (const n of a.now) expect(n.every(x => x >= 0 && x <= 1)).toBe(true); expect(a.events.every(e => Number.isFinite(e.tau))).toBe(true); expect(a.n).toBeLessThanOrEqual(4000);
      const f = a.events.filter(e => e.type === 'flash').map(e => e.t); expect(f.every((t, i) => !i || t - f[i - 1] >= 2)).toBe(true);
    }
  }, 30000); // every demo song twice: several seconds on a busy machine
  it('knows a recipe for every act the songs use, and a world for every reading', () => {
    for (const id of Object.keys(FIXTURES)) { const r = read(FIXTURES[id]()); for (const c of r.cues) if (c) expect(RECIPES[c.act as Act], c.act).toBeTruthy(); expect(WORLDS[r.world], r.world).toBeTruthy(); }
  });
});
