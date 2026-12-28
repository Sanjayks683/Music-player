/** Reads a song once and writes down everything the scenery will do, second by second. Playing and seeking then simply
 *  look the moment up, so both show the same picture and a frame costs next to nothing. */
import { clamp, noise, rng, smooth } from '../core/anim';
import { rgb } from '../core/color';
import { read, type Act, type Cue, type Reading, type World } from '../core/meaning';
import type { Env, Song } from '../core/types';
import { CHANNELS, GLOOM, GLOW, RECIPES, WORLDS, type Ch, type Ev } from './acts';
import { movesFor, type Move } from './gesture';

export interface Happening { type: Ev; t: number; /** warped time */ tau: number; k: number; seed: number; side: number }
export interface Tint { t: number; until: number; c: [number, number, number] }
/** What makes this song's air its own: fixed by the song, never by chance. */
export interface Look { wind: number; size: number; near: number; side: number; hue: number; pace: number; scatter: Float32Array }
export interface Score {
  /** samples per second, sample count */
  rate: number; n: number;
  /** per channel: strength at song time i / rate */
  now: Float32Array[];
  /** per channel: strongest it was within its own memory (how many particles can still be in the air), by warped time */
  live: Float32Array[];
  /** warped time (slows down when the song holds its breath), wind travelled so far, wind now */
  tau: Float32Array; drift: Float32Array; wind: Float32Array;
  /** channels plus wind over warped time, one byte each */
  tex: Uint8Array; rows: number;
  events: Happening[]; tints: Tint[]; moves: Move[]; look: Look; world: World; end: number;
}
export const WIND_ROW = CHANNELS.length;
const IX = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Ch, number>;
interface Seg { t0: number; t1: number; v: number; a: number; r: number }
const RANK = [1, 0.85, 0.6, 0.4, 0.28];

/** Developer override: env.opts.act = 'rain' (or 'no-rain') puts that act on the longest word of every line. */
function cuesOf(song: Song, r: Reading, env: Env): (Cue | null)[] {
  const o = env.opts.act; if (!o) return r.cues; const negated = o.startsWith('no-'), act = (negated ? o.slice(3) : o) as Act, out: (Cue | null)[] = song.words.map(() => null);
  for (const l of song.lines) { const w = l.words.reduce((a, b) => (b.text.length > a.text.length ? b : a)); out[w.gi] = { act, family: 'nature', strength: 0.9, negated, from: w.gi, to: w.gi, icon: null, tint: act === 'colour' ? env.opts.tint ? '#' + env.opts.tint : '#2f6bff' : undefined }; }
  return out;
}

export function compose(song: Song, env: Env, memory: Partial<Record<Ch, number>>): Score {
  const r = read(song), cues = cuesOf(song, r, env), rand = rng(r.seed ^ 0x5ce9e), pick = rng(r.seed ^ 0x1007), world = (env.opts.world as World) || r.world, lastEnd = song.lines.at(-1)?.end ?? 0;
  const end = Math.max(song.duration || 0, lastEnd + 6), n = Math.min(4000, Math.ceil((end + 8) * 12.5)), rate = n / (end + 8), dt = 1 / rate;
  const segs = CHANNELS.map((): Seg[] => []), mutes = CHANNELS.map((): Seg[] => []), stills = CHANNELS.map((): Seg[] => []);
  const events: Omit<Happening, 'tau'>[] = [], tints: Tint[] = [], lastEv = new Map<Ev, number>(), titled = song.sync === 'title' ? 0.7 : 1;
  const add = (c: Ch, s: Seg) => { segs[IX[c]].push(s); };

  // 1. Every cue becomes sustained channels, one-off events and a few seconds of quiet for whatever contradicts it.
  for (const l of song.lines) {
    const here = [...new Set(l.words.map(w => cues[w.gi]).filter((c): c is Cue => !!c && !!RECIPES[c.act]))], order = [...here].sort((a, b) => b.strength - a.strength);
    here.forEach((c, i) => {
      const rec = RECIPES[c.act]!, t0 = Math.max(song.words[c.from]?.start ?? l.start, l.start), t1 = Math.min(Math.max(l.end, t0 + 0.9), t0 + 8), next = here[i + 1] ? song.words[here[i + 1].from]?.start ?? t1 : t1;
      const w = RANK[Math.min(order.indexOf(c), 4)] * (0.4 + 0.6 * clamp(c.strength)) * titled;
      if (c.negated) {
        // Shown for a breath, then held back: it thins out and is gone, and stays away for a while.
        for (const [ch, v] of Object.entries(rec.on) as [Ch, number][]) { add(ch, { t0, t1: t0 + 0.4, v: v * w * 0.55, a: 0.3, r: 1.5 }); stills[IX[ch]].push({ t0: t0 + 0.4, t1: t1 + 5, v: 1, a: 0.6, r: 4 }); }
        if (GLOOM.has(c.act)) { add('dawn', { t0: t0 + 0.5, t1: t1 + 0.8, v: 0.55 * w, a: 1.4, r: 4 }); add('beam', { t0: t0 + 0.6, t1: t1 + 0.6, v: 0.4 * w, a: 1.6, r: 4 }); add('motes', { t0: t0 + 0.6, t1: t1 + 0.4, v: 0.5 * w, a: 1.2, r: 3 }); }
        else if (GLOW.has(c.act)) add('dark', { t0: t0 + 0.3, t1, v: 0.55 * w, a: 0.9, r: 3 });
        return;
      }
      for (const [ch, v] of Object.entries(rec.on) as [Ch, number][]) { const a = rec.a, r0 = rec.r; if (next < t1 - 0.05) { add(ch, { t0, t1: next, v: v * w, a, r: r0 }); add(ch, { t0: next, t1, v: v * w * 0.62, a, r: r0 }); } else add(ch, { t0, t1, v: v * w, a, r: r0 }); }
      for (const ch of rec.mute) if (rec.on[ch] === undefined) mutes[IX[ch]].push({ t0, t1, v: Math.min(1, w * 1.25), a: 0.7, r: 3.4 });
      if (c.tint) { const k = rgb(c.tint); tints.push({ t: t0, until: t1 + 4, c: [k[0] / 255, k[1] / 255, k[2] / 255] }); if (c.act !== 'colour') add('wash', { t0, t1, v: 0.5 * w, a: 0.4, r: 3 }); }
      const types = new Set(rec.ev.map(e => e[0])); for (const y of types) if (t0 - (lastEv.get(y) ?? -99) < (y === 'flash' || y === 'blast' ? 2.4 : y === 'shard' || y === 'crack' ? 1.6 : 1.1)) types.delete(y);
      for (const y of types) lastEv.set(y, t0); for (const [y, off, k] of rec.ev) if (types.has(y)) events.push({ type: y, t: t0 + off, k: k * w, seed: rand(), side: rand() < 0.5 ? -1 : 1 });
    });
  }

  // 2. The air of the whole song: its world's own voice, plus one or two more picked by the song's number.
  const W = WORLDS[world] ?? WORLDS.night, base = new Float32Array(CHANNELS.length), pool = [...W.pool]; for (const [ch, v] of W.main) base[IX[ch]] = v * (0.8 + 0.45 * pick());
  for (let k = pick() < 0.45 ? 2 : 1; k > 0 && pool.length; k--) { const [[ch, v]] = pool.splice(Math.floor(pick() * pool.length), 1); base[IX[ch]] = Math.max(base[IX[ch]], v * (0.6 + 0.6 * pick())); }
  const look: Look = { wind: (pick() < 0.5 ? -1 : 1) * (0.5 + pick()), size: 0.88 + 0.32 * pick(), near: pick(), side: pick() < 0.5 ? -1 : 1, hue: pick() * 2 - 1, pace: 0.86 + 0.3 * clamp(r.energy), scatter: Float32Array.from({ length: 4 }, pick) };
  for (const [y, every, k] of W.now ?? []) for (let t = every * (0.35 + 0.5 * pick()); t < end - 3; t += every * (0.65 + 0.8 * pick())) if (!events.some(e => e.type === y && Math.abs(e.t - t) < 5)) events.push({ type: y, t, k: k * (0.8 + 0.4 * pick()), seed: pick(), side: pick() < 0.5 ? -1 : 1 });
  events.sort((a, b) => a.t - b.t);
  const KIND = { intro: 0.72, verse: 0.58, chorus: 1, bridge: 0.74, outro: 0.62 }, curve = new Float32Array(n); let q = 0.72, si = 0, li = 0;
  for (let i = 0; i < n; i++) {
    const t = i * dt; while (si < r.sections.length - 1 && r.sections[si + 1].start <= t + 0.4) si++; while (li < song.lines.length - 1 && song.lines[li + 1].start <= t) li++;
    const s = r.sections[si], l = song.lines[li], nx = song.lines[li + 1]?.start ?? Infinity, quiet = l ? t > l.end + 0.6 && (nx - l.end > 2.6 && nx - t > 0.7) : true, away = t > lastEnd + 5;
    const goal = (s ? KIND[s.kind] * (0.82 + 0.36 * clamp(s.energy)) : 0.72) + (quiet && !away ? 0.34 : 0); q += ((away ? 0.45 : goal) - q) * (1 - Math.exp(-dt / 0.9)); curve[i] = q * smooth((end - t) / 3 + 0.001);
  }

  // 3. Play it all through once.
  const play = (list: Seg[], out: Float32Array, muted?: Float32Array, still?: Float32Array, b = 0) => {
    list.sort((x, y) => x.t0 - y.t0); let x = 0, j = 0, rel = 2.4; const on: Seg[] = [];
    for (let i = 0; i < n; i++) {
      const t = i * dt; while (j < list.length && list[j].t0 < t) on.push(list[j++]); let goal = 0, a = 0.3, since = dt;
      for (let k = on.length - 1; k >= 0; k--) { const s = on[k]; if (s.t1 <= t - dt) { on.splice(k, 1); continue; } if (s.v > goal) { goal = s.v; a = s.a; since = Math.min(dt, t - s.t0); rel = s.r; } }
      if (goal > x) x += (goal - x) * (1 - Math.exp((-since * 2.6) / a)); else x += (goal - x) * (1 - Math.exp((-dt * 2.4) / rel));
      const m = muted ? muted[i] : 0, s = still ? still[i] : 0; if (m > 0.01) x *= Math.exp(-dt * m * 1.6); if (x < 0.004) x = 0;
      out[i] = b || x ? 1 - (1 - clamp(x)) * (1 - b * curve[i] * (1 - 0.9 * m) * (1 - s)) : 0;
    }
  };
  const now = CHANNELS.map((_, c) => { const o = new Float32Array(n); if (!segs[c].length && !base[c]) return o; const side = (l: Seg[]) => { if (!l.length) return undefined; const m = new Float32Array(n); play(l, m); return m; }; play(segs[c], o, side(mutes[c]), side(stills[c]), base[c]); return o; });

  // 4. Warped time and wind.
  const tau = new Float32Array(n), drift = new Float32Array(n), wind = new Float32Array(n), hush = now[IX.hush], gust = now[IX.gust];
  for (let i = 0; i < n; i++) { const t = i * dt, sp = look.pace * (env.reduceMotion ? 0.35 : 1) * (1 - 0.965 * smooth(hush[i])); wind[i] = Math.sign(look.wind) * clamp(0.1 * Math.abs(look.wind) + 0.05 * noise(t * 0.21, 4) + gust[i] * (0.72 + 0.28 * noise(t * 0.9, 9)), -1, 1); if (i) { tau[i] = tau[i - 1] + dt * sp; drift[i] = drift[i - 1] + dt * sp * wind[i] * 300; } }

  // 5. The same tracks over warped time, for particles that remember when they were born.
  const rows = CHANNELS.length + 1, tex = new Uint8Array(rows * n), live = now.map(() => new Float32Array(n)); let k = 0;
  const srcOf = new Float32Array(n); for (let i = 0; i < n; i++) { const w = i * dt; while (k < n - 2 && tau[k + 1] < w) k++; srcOf[i] = Math.min(n - 1, k + clamp((w - tau[k]) / Math.max(1e-6, tau[k + 1] - tau[k]))); }
  const put = (row: number, src: Float32Array, f: (x: number) => number) => { for (let i = 0; i < n; i++) { const p = srcOf[i], a = Math.floor(p), b = Math.min(n - 1, a + 1); tex[row * n + i] = Math.round(255 * clamp(f(src[a] + (src[b] - src[a]) * (p - a)))); } };
  now.forEach((src, c) => { if (!segs[c].length && !base[c]) return; put(c, src, x => x); const L = Math.ceil((memory[CHANNELS[c]] ?? 0) * rate) + 2, o = live[c], row = c * n; let hi = 0; for (let i = 0; i < n; i++) { const v = tex[row + i] / 255; if (v >= hi) hi = v; else if (i >= L && tex[row + i - L] / 255 >= hi) { hi = 0; for (let j = Math.max(0, i - L + 1); j <= i; j++) hi = Math.max(hi, tex[row + j] / 255); } o[i] = hi; } });
  put(WIND_ROW, wind, x => 0.5 + 0.5 * x);
  const at = (a: Float32Array, t: number) => sample(a, t * rate);
  return { rate, n, now, live, tau, drift, wind, tex, rows, events: events.map(e => ({ ...e, tau: at(tau, e.t) })), tints, moves: movesFor(song, cues, r), look, world, end };
}
/** Linear look-up in a sampled track. */
export function sample(a: Float32Array, p: number) { const m = a.length - 1; if (!(p > 0)) return a[0]; if (p >= m) return a[m]; const i = Math.floor(p); return a[i] + (a[i + 1] - a[i]) * (p - i); }
