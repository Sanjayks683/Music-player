/** Universal kinetic effect overlay: acts out cue words purely visually (never duplicates lyric text) with zero shadowBlur for 4K 120Hz performance. */
import { clamp, outCubic, rng, smooth } from './anim';
import { read, type Act, type Cue } from './meaning';
import type { Env, Frame, Song } from './types';

export type FxKind =
  | 'shatter' | 'slice' | 'heartsplit' | 'explode' | 'slash'
  | 'burn' | 'melt' | 'freeze' | 'rain' | 'tear' | 'drown' | 'smoke'
  | 'fly' | 'butterfly' | 'fall' | 'rise' | 'jump' | 'spin' | 'shake' | 'jolt' | 'sway' | 'zoom' | 'back'
  | 'grow' | 'shrink' | 'fade' | 'double' | 'echo' | 'ghost'
  | 'lightning' | 'star' | 'moon' | 'sun' | 'rainbow' | 'petal' | 'leaf' | 'sparkle' | 'party' | 'wave'
  | 'clock' | 'love' | 'gate' | 'paper' | 'bolt' | 'glow';

/** Maps every semantic Act to a distinct literal canvas visual effect. */
export const WORD_FX: Record<Act, FxKind> = {
  // motion
  fall: 'fall', rise: 'rise', jump: 'jump', run: 'zoom', walk: 'sway', fly: 'fly', float: 'sway',
  sink: 'drown', spin: 'spin', turn: 'spin', swing: 'sway', shake: 'shake', dance: 'party', hit: 'jolt',
  push: 'grow', pull: 'shrink', break: 'shatter', melt: 'melt', bend: 'sway', climb: 'rise', slide: 'zoom',
  chase: 'zoom', crawl: 'fade',
  // change
  grow: 'grow', shrink: 'shrink', appear: 'glow', fade: 'fade', open: 'gate', close: 'shrink',
  stop: 'jolt', wait: 'clock', hold: 'glow', leave: 'back', return: 'zoom', burn: 'burn',
  freeze: 'freeze', wake: 'sun', sleep: 'moon', hide: 'ghost', explode: 'explode', drown: 'drown', bleed: 'tear',
  // nature and light
  fire: 'burn', water: 'wave', sea: 'wave', rain: 'rain', snow: 'freeze', ice: 'freeze', wind: 'zoom',
  storm: 'lightning', lightning: 'lightning', sun: 'sun', moon: 'moon', star: 'star', sky: 'fly',
  cloud: 'smoke', flower: 'petal', tree: 'leaf', mountain: 'rise', earth: 'jolt', rainbow: 'rainbow',
  smoke: 'smoke', light: 'glow', dark: 'ghost', night: 'moon', morning: 'sun', shadow: 'ghost',
  // feeling
  love: 'love', kiss: 'love', heartbreak: 'heartsplit', cry: 'tear', laugh: 'party', smile: 'sun',
  anger: 'burn', fear: 'shake', lonely: 'fade', pain: 'shatter', peace: 'petal', dream: 'star',
  crazy: 'spin', drunk: 'sway', pray: 'glow', hope: 'rise', death: 'fade', life: 'petal',
  soul: 'glow', beauty: 'sparkle',
  // sound
  loud: 'explode', whisper: 'ghost', sing: 'wave', silence: 'fade', echo: 'echo', call: 'wave',
  beat: 'jolt', bell: 'echo',
  // things and places
  time: 'clock', clock: 'clock', money: 'sparkle', gold: 'sparkle', gem: 'sparkle', crown: 'sparkle',
  road: 'zoom', car: 'zoom', train: 'zoom', plane: 'fly', boat: 'wave', home: 'glow', city: 'sparkle',
  door: 'gate', key: 'sparkle', window: 'gate', eyes: 'glow', hand: 'love', bird: 'fly',
  butterfly: 'butterfly', gun: 'explode', knife: 'slash', phone: 'echo', letter: 'paper', party: 'party',
  drink: 'melt', game: 'party', war: 'explode', ghost: 'ghost', god: 'sun', mirror: 'double',
  // size, number, direction, speed, temperature, colour
  big: 'grow', small: 'shrink', long: 'zoom', high: 'rise', low: 'fall', deep: 'drown', many: 'double',
  one: 'glow', zero: 'fade', half: 'slice', double: 'double', forever: 'star', up: 'rise', down: 'fall',
  left: 'back', right: 'zoom', away: 'back', near: 'grow', around: 'spin', back: 'back', fast: 'zoom',
  slow: 'sway', hot: 'burn', cold: 'freeze', heavy: 'fall', sharp: 'slash', colour: 'rainbow',
};

const PRIORITY: Partial<Record<FxKind, number>> = {
  heartsplit: 1.5, shatter: 1.44, explode: 1.42, slash: 1.38, slice: 1.36,
  lightning: 1.36, burn: 1.34, freeze: 1.32, melt: 1.3, fly: 1.3, butterfly: 1.28,
  rainbow: 1.24, moon: 1.22, sun: 1.22, love: 1.2, sparkle: 1.2, rain: 1.18, tear: 1.18,
  clock: 1.18, paper: 1.18, gate: 1.16, star: 1.16, drown: 1.16, party: 1.16,
  fall: 1.15, rise: 1.15, jump: 1.16, spin: 1.14, double: 1.14, echo: 1.14,
  wave: 1.12, smoke: 1.1, petal: 1.12, leaf: 1.12, shake: 1.1, jolt: 1.1,
  grow: 0.94, shrink: 0.94, zoom: 0.95, back: 0.92, sway: 0.92, ghost: 0.96, glow: 0.92, fade: 0.85,
};

const ACT_BOOST: Partial<Record<Act, number>> = {
  forever: 1.22, crown: 1.2, gem: 1.18, key: 1.16, eyes: 1.16, home: 1.14,
  bird: 1.18, plane: 1.18, boat: 1.18, flower: 1.16, bell: 1.15, mirror: 1.16,
  beat: 1.14, snow: 1.12, kiss: 1.14, silence: 1.08,
};

export interface EventFx {
  kind: FxKind;
  act: Act;
  t0: number;
  dur: number;
  seed: number;
  lane: number; // -1 left, 0 center, 1 right
  tint?: string;
  negated: boolean;
}

export function buildWordFx(song: Song | null): EventFx[] {
  if (!song || !song.words.length) return [];
  const r = read(song);
  const out: EventFx[] = [];
  let lastT = -99;
  let lastLane = 0;

  for (const l of song.lines) {
    const seen = new Set<Cue>();
    const here: { cue: Cue; t0: number; score: number }[] = [];
    for (const w of l.words) {
      const c = r.cues[w.gi];
      if (!c || seen.has(c) || !WORD_FX[c.act]) continue;
      seen.add(c);
      const kind = WORD_FX[c.act];
      const score = c.strength * (PRIORITY[kind] ?? 1) * (ACT_BOOST[c.act] ?? 1);
      here.push({ cue: c, t0: song.words[c.from]?.start ?? l.start, score });
    }
    if (!here.length) continue;

    // Pick strongest cues first, allowing multiple distinct moments inside longer lines if spaced >= 1.25s apart.
    here.sort((a, b) => b.score - a.score);
    const chosen: typeof here = [];
    for (const item of here) {
      if (item.t0 - lastT < 1.25 && !chosen.length) continue;
      if (chosen.some(x => Math.abs(x.t0 - item.t0) < 1.25)) continue;
      if (item.t0 - lastT >= 1.25 || chosen.length > 0) chosen.push(item);
      if (chosen.length >= 2) break;
    }
    chosen.sort((a, b) => a.t0 - b.t0);

    for (const item of chosen) {
      if (item.t0 - lastT < 1.25) continue;
      const c = item.cue;
      const kind = WORD_FX[c.act];
      const seed = ((r.seed >>> 0) ^ ((c.from + 1) * 2654435761)) >>> 0;
      const rand = rng(seed);
      const lanes = [-1, 0, 1].filter(x => x !== lastLane);
      const lane = lanes[Math.floor(rand() * lanes.length)];
      lastLane = lane;
      lastT = item.t0;

      const dur = kind === 'shatter' || kind === 'heartsplit' || kind === 'explode' ? 1.65
        : kind === 'burn' || kind === 'melt' || kind === 'freeze' || kind === 'rainbow' || kind === 'fly' || kind === 'butterfly' ? 1.85
          : kind === 'echo' || kind === 'star' || kind === 'moon' || kind === 'sun' || kind === 'gate' || kind === 'paper' ? 1.65
            : 1.42;

      out.push({ kind, act: c.act, t0: item.t0, dur, seed, lane, tint: c.tint, negated: c.negated });
    }
  }
  return out;
}

const colorFor = (fx: EventFx, env: Env): string => {
  if (fx.tint) return fx.tint;
  if (fx.act === 'bleed') return '#ff3855';
  if (fx.act === 'crown' || fx.act === 'gold' || fx.act === 'money' || fx.act === 'key' || fx.act === 'bell') return '#ffd35a';
  if (fx.act === 'gem') return '#7ce8ff';
  if (fx.act === 'flower') return '#ff9ec2';
  if (fx.act === 'home') return '#ffca7a';
  if (fx.act === 'kiss') return '#ff5c8a';
  if (fx.act === 'anger') return '#ff4229';
  if (fx.act === 'hot') return '#ff8b33';
  if (fx.act === 'cold' || fx.act === 'snow' || fx.act === 'ice') return '#a5ecff';
  if (fx.act === 'god' || fx.act === 'morning' || fx.act === 'wake' || fx.act === 'smile') return '#ffe07a';
  if (fx.act === 'boat') return '#e8f3ff';
  switch (fx.kind) {
    case 'burn': return '#ff7a2a';
    case 'freeze': return '#9be8ff';
    case 'lightning': return '#d9f0ff';
    case 'love': case 'heartsplit': return '#ff5c8a';
    case 'tear': case 'rain': case 'drown': case 'wave': return '#6fc3ff';
    case 'sparkle': case 'sun': return '#ffd35a';
    case 'petal': return '#ff9ec2';
    case 'leaf': return '#7be08a';
    case 'moon': case 'star': return '#dce9ff';
    case 'shatter': case 'slice': case 'slash': return '#eaf6ff';
    case 'explode': return '#ff9944';
    case 'smoke': return '#cfd9e8';
    case 'ghost': return '#b8d4ff';
    default: return env.colors.accent || env.colors.bright || '#ffffff';
  }
};

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, side: -1 | 0 | 1) {
  ctx.beginPath();
  if (side <= 0) {
    ctx.moveTo(x, y + r * 0.9);
    ctx.bezierCurveTo(x - r * 1.4, y + r * 0.1, x - r * 1.15, y - r * 0.95, x, y - r * 0.35);
    if (side < 0) ctx.lineTo(x + r * 0.08, y + r * 0.15);
  }
  if (side >= 0) {
    if (side > 0) {
      ctx.moveTo(x, y - r * 0.35);
      ctx.bezierCurveTo(x + r * 1.15, y - r * 0.95, x + r * 1.4, y + r * 0.1, x, y + r * 0.9);
      ctx.lineTo(x - r * 0.06, y + r * 0.15);
    } else {
      ctx.bezierCurveTo(x + r * 1.15, y - r * 0.95, x + r * 1.4, y + r * 0.1, x, y + r * 0.9);
    }
  }
  ctx.closePath();
}

function drawBird(ctx: CanvasRenderingContext2D, x: number, y: number, sz: number, flap: number) {
  const wing = Math.sin(flap) * sz * 0.65;
  ctx.beginPath();
  ctx.moveTo(x - sz * 1.2, y + wing);
  ctx.quadraticCurveTo(x - sz * 0.42, y - sz * 0.48, x, y);
  ctx.quadraticCurveTo(x + sz * 0.42, y - sz * 0.48, x + sz * 1.2, y + wing);
  ctx.stroke();
}

function drawButterfly(ctx: CanvasRenderingContext2D, x: number, y: number, sz: number, flap: number, angle: number) {
  const w = Math.max(0.22, Math.abs(Math.cos(flap)));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.ellipse(-sz * 0.48 * w, -sz * 0.18, sz * 0.56 * w, sz * 0.4, -0.35, 0, Math.PI * 2);
  ctx.ellipse(sz * 0.48 * w, -sz * 0.18, sz * 0.56 * w, sz * 0.4, 0.35, 0, Math.PI * 2);
  ctx.ellipse(-sz * 0.32 * w, sz * 0.28, sz * 0.34 * w, sz * 0.28, 0.25, 0, Math.PI * 2);
  ctx.ellipse(sz * 0.32 * w, sz * 0.28, sz * 0.34 * w, sz * 0.28, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot = 0) {
  const k = r * 0.22;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(k, -k, r, 0);
  ctx.quadraticCurveTo(k, k, 0, r);
  ctx.quadraticCurveTo(-k, k, -r, 0);
  ctx.quadraticCurveTo(-k, -k, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFlame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, sway: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x - w, y - h * 0.18, x - w * 0.85, y - h * 0.7, x + sway, y - h);
  ctx.bezierCurveTo(x + w * 0.85, y - h * 0.7, x + w, y - h * 0.18, x, y);
  ctx.closePath();
  ctx.fill();
}

/** Fast zero-shadowBlur dual-pass glow stroke for 4K 120Hz performance. */
function glowStroke(ctx: CanvasRenderingContext2D, col: string, w: number, alpha: number, pathFn: () => void) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = col;
  ctx.globalAlpha = alpha * 0.32;
  ctx.lineWidth = w * 3.2;
  pathFn();
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = alpha;
  ctx.lineWidth = w;
  pathFn();
  ctx.stroke();
  ctx.restore();
}

export class WordFX {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private events: EventFx[] = [];
  private drawn = false;
  private lw = 0;
  private lh = 0;
  private dpr = 1;

  constructor(host: HTMLElement, private env: Env) {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    host.append(this.canvas);
    this.resize();
  }

  setSong(song: Song | null) {
    this.events = buildWordFx(song);
    this.clear();
  }

  resize() {
    const w = this.env.w || 1, h = this.env.h || 1, d = Math.min(3.5, this.env.dpr || 1);
    if (w === this.lw && h === this.lh && d === this.dpr) return;
    this.lw = w; this.lh = h; this.dpr = d;
    this.canvas.width = Math.max(1, Math.round(w * d));
    this.canvas.height = Math.max(1, Math.round(h * d));
    this.drawn = false;
  }

  private clear() {
    if (!this.drawn) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawn = false;
  }

  frame(f: Frame, active: boolean) {
    if (!active || !this.events.length || this.env.preview || this.env.reduceMotion) {
      this.clear();
      return;
    }
    this.resize();
    const t = f.t;
    let lo = 0, hi = this.events.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.events[m].t0 <= t) lo = m + 1; else hi = m; }

    const live: EventFx[] = [];
    for (let i = lo - 1; i >= 0 && t - this.events[i].t0 < 2.1 && live.length < 2; i--) {
      const e = this.events[i];
      if (t >= e.t0 && t < e.t0 + e.dur) live.push(e);
    }
    if (!live.length) { this.clear(); return; }

    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.lw, this.lh);
    this.drawn = true;

    for (let i = live.length - 1; i >= 0; i--) this.renderOne(ctx, live[i], t);
  }

  private renderOne(ctx: CanvasRenderingContext2D, fx: EventFx, t: number) {
    const W = this.lw, H = this.lh, U = Math.min(W, H);
    const p = clamp((t - fx.t0) / fx.dur);
    const inA = smooth(p / 0.12);
    const outA = 1 - smooth((p - 0.62) / 0.38);
    const alpha = clamp(inA * outA) * (fx.negated ? 0.34 : 0.9);
    if (alpha <= 0.01) return;

    const portrait = H > W;
    const cx = W * (0.5 + fx.lane * (portrait ? 0.16 : 0.24));
    const cy = Math.max(portrait ? 132 : 112, H * (portrait ? 0.22 : 0.21));
    const sz = clamp(U * 0.08, 36, 74) * (fx.negated ? 0.78 : 1);
    const col = colorFor(fx, this.env);
    const rand = rng(fx.seed ^ 0x9e37);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha;

    const shards = (count: number, sp: number, gravity = 150, color = col) => {
      for (let i = 0; i < count; i++) {
        const ang = (rand() - 0.5) * Math.PI * 1.95;
        const spd = (0.35 + rand() * 0.95) * U * 0.17;
        const s = 3.2 + rand() * 8.5;
        const px = Math.cos(ang) * spd * sp;
        const py = Math.sin(ang) * spd * 0.72 * sp + gravity * sp * sp;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate((rand() - 0.5) * 6 * sp);
        ctx.globalAlpha = alpha * (1 - smooth(sp * 0.92));
        ctx.fillStyle = i % 3 === 0 ? '#ffffff' : color;
        ctx.beginPath();
        ctx.moveTo(-s, -s * 0.45);
        ctx.lineTo(s * 0.9, -s * 0.2);
        ctx.lineTo(s * 0.1, s * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    };

    const drawBrackets = (dist: number, arm: number) => {
      ctx.beginPath();
      ctx.moveTo(-dist, -dist + arm); ctx.lineTo(-dist, -dist); ctx.lineTo(-dist + arm, -dist);
      ctx.moveTo(dist - arm, -dist); ctx.lineTo(dist, -dist); ctx.lineTo(dist, -dist + arm);
      ctx.moveTo(-dist, dist - arm); ctx.lineTo(-dist, dist); ctx.lineTo(-dist + arm, dist);
      ctx.moveTo(dist - arm, dist); ctx.lineTo(dist, dist); ctx.lineTo(dist, dist - arm);
    };

    switch (fx.kind) {
      case 'shatter': {
        const crack = smooth(p / 0.28);
        glowStroke(ctx, col, 2.5, alpha * (1 - smooth((p - 0.3) / 0.7)), () => {
          ctx.beginPath();
          ctx.moveTo(0, -sz * 0.95 * crack);
          ctx.lineTo(-sz * 0.22, -sz * 0.3);
          ctx.lineTo(sz * 0.24, sz * 0.15);
          ctx.lineTo(-sz * 0.14, sz * 0.9 * crack);
          ctx.moveTo(-sz * 0.22, -sz * 0.3);
          ctx.lineTo(-sz * 0.85 * crack, -sz * 0.52 * crack);
          ctx.moveTo(sz * 0.24, sz * 0.15);
          ctx.lineTo(sz * 0.9 * crack, sz * 0.38 * crack);
        });
        shards(14, outCubic(p), 165, col);
        break;
      }
      case 'slice': {
        const s = outCubic(clamp(p / 0.32));
        const sep = smooth((p - 0.16) / 0.84) * sz * 0.32;
        ctx.fillStyle = col;
        ctx.globalAlpha = alpha * 0.26 * (1 - smooth((p - 0.45) / 0.55));
        ctx.fillRect(-sz * 0.58, -sz * 0.42 - sep, sz * 1.16, sz * 0.38);
        ctx.fillRect(-sz * 0.58, sz * 0.04 + sep, sz * 1.16, sz * 0.38);
        glowStroke(ctx, col, 2.8, alpha * (1 - p * 0.45), () => {
          ctx.beginPath();
          ctx.moveTo(-sz * 1.45 * s, 0); ctx.lineTo(sz * 1.45 * s, 0);
        });
        break;
      }
      case 'gate': {
        const open = outCubic(clamp(p / 0.65));
        const hw = sz * 0.62, hh = sz * 0.72;
        // Soft sunbeam shaft escaping through the opening door/window.
        ctx.fillStyle = fx.tint || '#ffe7a3';
        ctx.globalAlpha = alpha * 0.22 * open;
        ctx.beginPath();
        ctx.moveTo(-hw * 0.15 * open, -hh);
        ctx.lineTo(hw * 0.15 * open, -hh);
        ctx.lineTo(hw * 1.1 * open, hh * 1.25);
        ctx.lineTo(-hw * 1.1 * open, hh * 1.25);
        ctx.closePath();
        ctx.fill();
        glowStroke(ctx, col, 2.2, alpha, () => {
          ctx.beginPath();
          ctx.rect(-hw, -hh, hw * 2, hh * 2);
          if (fx.act === 'window') {
            ctx.moveTo(-hw, 0); ctx.lineTo(hw, 0);
            ctx.moveTo(0, -hh); ctx.lineTo(0, hh);
          } else {
            const dx = hw * (1 - open * 0.78);
            ctx.moveTo(-hw, -hh); ctx.lineTo(-hw + dx, -hh + open * 7); ctx.lineTo(-hw + dx, hh - open * 7); ctx.lineTo(-hw, hh);
            ctx.moveTo(hw, -hh); ctx.lineTo(hw - dx, -hh + open * 7); ctx.lineTo(hw - dx, hh - open * 7); ctx.lineTo(hw, hh);
          }
        });
        break;
      }
      case 'slash': {
        const s = outCubic(clamp(p / 0.24));
        const x1 = -sz * 1.4, y1 = sz * 0.72;
        const x2 = x1 + sz * 2.8 * s, y2 = y1 - sz * 1.44 * s;
        glowStroke(ctx, col, 3.2 * (1 - p * 0.5), alpha, () => {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        });
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = alpha * (1 - p * 0.5);
        drawSpark(ctx, x2, y2, sz * 0.24 * (1 - p * 0.35), Math.PI / 4);
        break;
      }
      case 'heartsplit': {
        const sep = smooth((p - 0.14) / 0.72);
        const r = sz * 0.74;
        ctx.fillStyle = '#ff4b7f';
        ctx.save(); ctx.translate(-sep * 28, sep * 18); ctx.rotate(-sep * 0.34); drawHeart(ctx, 0, 0, r, -1); ctx.fill(); ctx.restore();
        ctx.save(); ctx.translate(sep * 28, sep * 24); ctx.rotate(sep * 0.36); drawHeart(ctx, 0, 0, r, 1); ctx.fill(); ctx.restore();
        if (p > 0.14) shards(9, clamp((p - 0.14) / 0.86), 115, '#ff8cb0');
        break;
      }
      case 'explode': {
        const b = outCubic(clamp(p / 0.65));
        if (fx.act === 'loud') {
          for (let i = -1; i <= 1; i += 2) {
            for (let k = 0; k < 3; k++) {
              const e = clamp((p - k * 0.12) / 0.7);
              if (e <= 0) continue;
              ctx.strokeStyle = col;
              ctx.lineWidth = Math.max(1, 3.2 * (1 - e));
              ctx.globalAlpha = alpha * (1 - e);
              ctx.beginPath();
              ctx.arc(0, 0, sz * (0.35 + e * 1.4), i < 0 ? Math.PI * 0.66 : -Math.PI * 0.34, i < 0 ? Math.PI * 1.34 : Math.PI * 0.34);
              ctx.stroke();
            }
          }
        } else {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1, 4.5 * (1 - b));
          ctx.globalAlpha = alpha * (1 - b);
          ctx.beginPath(); ctx.arc(0, 0, b * sz * 2.1, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = alpha * (1 - b) * 0.55;
          ctx.lineWidth = Math.max(1, 2.2 * (1 - b));
          ctx.beginPath(); ctx.arc(0, 0, b * sz * 1.38, 0, Math.PI * 2); ctx.stroke();
          shards(14, b, 65, col);
        }
        break;
      }
      case 'burn': {
        // Curved multi-tone flame tongues with rising golden embers (zero shadowBlur, zero duplicate text).
        const pulse = 0.85 + Math.sin(p * 18) * 0.14;
        for (let i = -1; i <= 1; i++) {
          const h = sz * (i === 0 ? 1.55 : 1.05) * pulse;
          const w = sz * (i === 0 ? 0.52 : 0.34);
          const x = i * sz * 0.42;
          const sway = Math.sin(p * 14 + i * 2.1) * sz * 0.16;
          ctx.fillStyle = fx.act === 'anger' ? '#ff2b1a' : '#ff5516';
          ctx.globalAlpha = alpha * 0.62;
          drawFlame(ctx, x, sz * 0.55, w, h, sway);
          ctx.fillStyle = '#ff9c2a';
          ctx.globalAlpha = alpha * 0.82;
          drawFlame(ctx, x, sz * 0.55, w * 0.68, h * 0.72, sway * 0.75);
          ctx.fillStyle = '#fff0a0';
          ctx.globalAlpha = alpha * 0.9;
          drawFlame(ctx, x, sz * 0.55, w * 0.34, h * 0.42, sway * 0.45);
        }
        for (let i = 0; i < 8; i++) {
          const ph = (p * 1.45 + rand()) % 1;
          const ex = (rand() - 0.5) * sz * 2.2 + Math.sin(ph * 9 + i) * 8;
          const ey = sz * 0.35 - ph * sz * 2.2;
          ctx.fillStyle = i % 2 === 0 ? '#ffe680' : '#ff8628';
          ctx.globalAlpha = alpha * (1 - ph) * 0.9;
          ctx.beginPath(); ctx.arc(ex, ey, (1 - ph) * (2.6 + rand() * 3.5), 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'melt': {
        const m = smooth((p - 0.06) / 0.94);
        for (let i = 0; i < 6; i++) {
          const dx = (i - 2.5) * (sz * 0.34);
          const len = (0.35 + rand() * 0.95) * sz * 1.38 * m;
          const tipY = -sz * 0.3 + len;
          ctx.fillStyle = col;
          ctx.globalAlpha = alpha * 0.82;
          ctx.beginPath();
          ctx.roundRect(dx - 2.8, -sz * 0.3, 5.6, len, 3);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(dx, tipY, 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = alpha * 0.55;
          ctx.beginPath();
          ctx.arc(dx - 1.5, tipY - 1.5, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'freeze': {
        if (fx.act === 'snow') {
          for (let i = 0; i < 11; i++) {
            const ph = (p * 1.15 + rand()) % 1;
            const sx = (rand() - 0.5) * sz * 2.8 + Math.sin(ph * 6 + i) * 14;
            const sy = -sz * 0.95 + ph * sz * 2.25;
            const sr = 3.2 + (i % 3) * 1.8;
            ctx.strokeStyle = '#e6f9ff';
            ctx.lineWidth = 1.6;
            ctx.globalAlpha = alpha * (1 - ph * 0.35);
            ctx.beginPath();
            for (let k = 0; k < 3; k++) {
              const a = (k * Math.PI) / 3 + ph * 2.5;
              ctx.moveTo(sx - Math.cos(a) * sr, sy - Math.sin(a) * sr);
              ctx.lineTo(sx + Math.cos(a) * sr, sy + Math.sin(a) * sr);
            }
            ctx.stroke();
          }
        } else if (fx.act === 'cold') {
          ctx.strokeStyle = '#bdefff';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          for (let i = 0; i < 3; i++) {
            const wy = (i - 1) * sz * 0.34;
            const ox = (p - 0.5) * sz * 0.9;
            ctx.globalAlpha = alpha * 0.6;
            ctx.beginPath();
            ctx.moveTo(-sz * 1.1 + ox, wy);
            ctx.bezierCurveTo(-sz * 0.3 + ox, wy - 10, sz * 0.3 + ox, wy + 10, sz * 1.1 + ox, wy);
            ctx.stroke();
          }
          shards(6, outCubic(p) * 0.7, 14, '#e0faff');
        } else {
          const cr = outCubic(clamp(p / 0.5));
          glowStroke(ctx, '#9be8ff', 1.8, alpha, () => {
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
              const a = (i * Math.PI) / 3 + p * 0.16;
              const len = cr * sz * 1.25;
              const x = Math.cos(a) * len, y = Math.sin(a) * len;
              ctx.moveTo(0, 0); ctx.lineTo(x, y);
              ctx.moveTo(x * 0.6, y * 0.6); ctx.lineTo(x * 0.6 + Math.cos(a + 0.6) * len * 0.28, y * 0.6 + Math.sin(a + 0.6) * len * 0.28);
              ctx.moveTo(x * 0.6, y * 0.6); ctx.lineTo(x * 0.6 + Math.cos(a - 0.6) * len * 0.28, y * 0.6 + Math.sin(a - 0.6) * len * 0.28);
            }
          });
          shards(8, cr * 0.85, 16, '#ccf7ff');
        }
        break;
      }
      case 'fly': {
        if (fx.act === 'plane') {
          const x = -sz * 1.55 + outCubic(p) * sz * 3.1;
          const y = sz * 0.32 - outCubic(p) * sz * 0.75;
          // Graceful contrail
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.globalAlpha = alpha * 0.42;
          ctx.beginPath();
          ctx.moveTo(-sz * 1.75, sz * 0.42);
          ctx.quadraticCurveTo((x - sz * 1.75) * 0.5, y + sz * 0.16, x - sz * 0.22, y + 4);
          ctx.stroke();
          // Minimalist paper/jet silhouette
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(-0.24);
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.moveTo(sz * 0.46, 0);
          ctx.lineTo(-sz * 0.38, -sz * 0.22);
          ctx.lineTo(-sz * 0.2, 0);
          ctx.lineTo(-sz * 0.38, sz * 0.22);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          ctx.strokeStyle = '#eef5ff';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          for (let i = 0; i < 7; i++) {
            const side = i % 2 === 0 ? 1 : -1;
            const bx = side * (sz * 0.2 + i * 24) + (p * 170 - 30) * side;
            const by = -outCubic(p) * 58 - i * 8 + Math.sin(p * 8 + i) * 7;
            ctx.globalAlpha = alpha * (1 - p * 0.35);
            drawBird(ctx, bx, by, 8.5 + (i % 3) * 4.5, p * 22 + i * 1.1);
          }
        }
        break;
      }
      case 'butterfly': {
        for (let i = 0; i < 7; i++) {
          const side = i % 2 === 0 ? 1 : -1;
          const bx = side * (sz * 0.25 + rand() * 34) + Math.sin(p * 5 + i) * 26 + side * p * 120;
          const by = -p * (58 + i * 12) + Math.cos(p * 6 + i) * 10;
          ctx.fillStyle = i % 3 === 0 ? '#ffd0ec' : i % 3 === 1 ? '#b8e8ff' : col;
          ctx.globalAlpha = alpha * (1 - p * 0.28);
          drawButterfly(ctx, bx, by, 8 + (i % 3) * 3.5, p * 28 + i * 1.5, side * 0.35);
        }
        break;
      }
      case 'fall': case 'rise': case 'jump': {
        if (fx.kind === 'jump') {
          const px = (p - 0.5) * sz * 2.1;
          const py = -Math.sin(p * Math.PI) * sz * 1.15 + sz * 0.35;
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.2;
          ctx.globalAlpha = alpha * 0.45;
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          ctx.moveTo(-sz * 1.05, sz * 0.35);
          ctx.quadraticCurveTo(0, -sz * 1.95, sz * 1.05, sz * 0.35);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = alpha;
          ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
        } else {
          const dir = fx.kind === 'fall' ? 1 : -1;
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.3;
          ctx.lineCap = 'round';
          for (let i = 0; i < 6; i++) {
            const lx = (i - 2.5) * sz * 0.38;
            const off = ((p * 1.55 + i * 0.14) % 1) * sz * 1.55 * dir;
            ctx.globalAlpha = alpha * 0.72;
            if (dir < 0) {
              // Rising chevrons
              ctx.beginPath();
              ctx.moveTo(lx - 6, off + 6);
              ctx.lineTo(lx, off - 5);
              ctx.lineTo(lx + 6, off + 6);
              ctx.stroke();
            } else {
              ctx.beginPath();
              ctx.moveTo(lx, off - 18);
              ctx.lineTo(lx, off + 14);
              ctx.stroke();
            }
          }
        }
        break;
      }
      case 'spin': {
        const a0 = p * Math.PI * 2.4;
        glowStroke(ctx, col, 2.4, alpha, () => {
          ctx.beginPath();
          ctx.arc(0, 0, sz * 0.9, a0, a0 + Math.PI * 0.85);
          ctx.moveTo(Math.cos(a0 + Math.PI) * sz * 0.54, Math.sin(a0 + Math.PI) * sz * 0.54);
          ctx.arc(0, 0, sz * 0.54, a0 + Math.PI, a0 + Math.PI * 1.85);
        });
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(Math.cos(a0 + Math.PI * 0.85) * sz * 0.9, Math.sin(a0 + Math.PI * 0.85) * sz * 0.9, 3.8, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'shake': case 'jolt': {
        if (fx.act === 'beat') {
          ctx.fillStyle = col;
          for (let i = -2; i <= 2; i++) {
            const h = (0.28 + 0.72 * Math.abs(Math.sin(p * 11 + i * 0.9))) * sz * 1.05;
            ctx.globalAlpha = alpha * (i === 0 ? 0.95 : 0.72);
            ctx.beginPath();
            ctx.roundRect(i * sz * 0.34 - 4, -h / 2, 8, h, 4);
            ctx.fill();
          }
        } else if (fx.act === 'hit' || fx.act === 'stop' || fx.act === 'earth') {
          const b = outCubic(clamp(p / 0.55));
          glowStroke(ctx, col, 2.6 * (1 - p * 0.4), alpha, () => {
            drawBrackets(sz * (0.45 + b * 0.7), sz * 0.28);
          });
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = alpha * (1 - b);
          drawSpark(ctx, 0, 0, sz * 0.55 * (1 + b * 0.35), 0);
        } else {
          const r = outCubic(p) * sz * 1.45;
          const j = Math.sin(p * 90) * 6.5 * (1 - p);
          glowStroke(ctx, col, 2.4, alpha * (1 - p * 0.55), () => {
            ctx.beginPath();
            ctx.moveTo(-r + j, -sz * 0.35); ctx.lineTo(-r + 12 + j, 0); ctx.lineTo(-r + j, sz * 0.35);
            ctx.moveTo(r + j, -sz * 0.35); ctx.lineTo(r - 12 + j, 0); ctx.lineTo(r + j, sz * 0.35);
          });
        }
        break;
      }
      case 'echo': {
        if (fx.act === 'bell') {
          ctx.save();
          ctx.rotate(Math.sin(p * 18) * 0.22 * (1 - p));
          glowStroke(ctx, col, 2.4, alpha, () => {
            ctx.beginPath();
            ctx.moveTo(-sz * 0.42, sz * 0.3);
            ctx.quadraticCurveTo(-sz * 0.34, -sz * 0.46, 0, -sz * 0.46);
            ctx.quadraticCurveTo(sz * 0.34, -sz * 0.46, sz * 0.42, sz * 0.3);
            ctx.closePath();
          });
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(0, sz * 0.38, 5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        for (let i = 0; i < 3; i++) {
          const e = clamp((p - i * 0.14) / 0.72);
          if (e <= 0) continue;
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1, 2.8 * (1 - e));
          ctx.globalAlpha = alpha * (1 - e);
          ctx.beginPath(); ctx.arc(0, 0, e * sz * 1.9, 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      case 'wave': {
        if (fx.act === 'sing' || fx.act === 'call') {
          ctx.lineCap = 'round';
          for (let k = 0; k < 2; k++) {
            ctx.strokeStyle = k === 0 ? col : '#ffffff';
            ctx.lineWidth = k === 0 ? 3 : 1.6;
            ctx.globalAlpha = alpha * (k === 0 ? 0.7 : 0.9);
            ctx.beginPath();
            for (let wx = -sz * 1.5; wx <= sz * 1.5; wx += 8) {
              const envW = Math.cos((wx / (sz * 1.5)) * (Math.PI / 2));
              const wy = Math.sin(wx * 0.09 + p * (10 + k * 4) + k) * sz * 0.36 * envW;
              if (wx === -sz * 1.5) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
            }
            ctx.stroke();
          }
        } else {
          // Rolling double sea/water crests + tiny bobbing sailboat for 'boat'.
          for (let k = 0; k < 2; k++) {
            ctx.strokeStyle = k === 0 ? col : '#d8f2ff';
            ctx.lineWidth = 2.6 - k * 0.8;
            ctx.globalAlpha = alpha * (0.85 - k * 0.3);
            ctx.beginPath();
            for (let wx = -sz * 1.5; wx <= sz * 1.5; wx += 9) {
              const wy = sz * 0.22 + k * 11 + Math.sin(wx * 0.07 + p * 9 + k * 1.8) * 7.5;
              if (wx === -sz * 1.5) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
            }
            ctx.stroke();
          }
          if (fx.act === 'boat') {
            const bx = (p - 0.5) * sz * 1.2;
            const by = sz * 0.14 + Math.sin(bx * 0.07 + p * 9) * 7;
            ctx.save();
            ctx.translate(bx, by);
            ctx.rotate(Math.cos(bx * 0.07 + p * 9) * 0.14);
            ctx.fillStyle = '#fff5dc';
            ctx.globalAlpha = alpha;
            ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.lineTo(12, 9); ctx.lineTo(-12, 9); ctx.closePath(); ctx.fill();
            ctx.beginPath(); ctx.moveTo(-2, -1); ctx.lineTo(-2, -28); ctx.lineTo(14, -4); ctx.closePath(); ctx.fill();
            ctx.restore();
          }
        }
        break;
      }
      case 'rain': case 'tear': {
        ctx.strokeStyle = col;
        ctx.lineWidth = fx.kind === 'tear' ? 2.6 : 2;
        ctx.lineCap = 'round';
        if (fx.kind === 'tear') {
          for (let i = 0; i < 6; i++) {
            const ph = (p * 1.35 + i * 0.17) % 1;
            const rx = (i - 2.5) * sz * 0.42;
            const ry = -sz * 0.8 + ph * sz * 1.9;
            ctx.fillStyle = col;
            ctx.globalAlpha = alpha * (1 - ph * 0.45);
            ctx.beginPath();
            ctx.moveTo(rx, ry - 9);
            ctx.quadraticCurveTo(rx + 6.5, ry + 3, rx, ry + 7);
            ctx.quadraticCurveTo(rx - 6.5, ry + 3, rx, ry - 9);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          for (let i = 0; i < 11; i++) {
            const ph = (p * 1.7 + rand()) % 1;
            const rx = (rand() - 0.5) * sz * 2.6;
            const ry = -sz + ph * sz * 2.3;
            ctx.globalAlpha = alpha * (1 - ph * 0.55);
            ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 6, ry + 18); ctx.stroke();
          }
        }
        break;
      }
      case 'lightning': {
        const flash = p < 0.24 || (p > 0.36 && p < 0.5) ? 1 : 0.28;
        glowStroke(ctx, '#8fd4ff', 3 * flash, alpha, () => {
          ctx.beginPath();
          ctx.moveTo(sz * 0.32, -sz * 1.35);
          ctx.lineTo(-sz * 0.18, -sz * 0.35);
          ctx.lineTo(sz * 0.22, -sz * 0.05);
          ctx.lineTo(-sz * 0.34, sz * 1.0);
          ctx.moveTo(-sz * 0.04, -sz * 0.22);
          ctx.lineTo(-sz * 0.58, sz * 0.22);
        });
        break;
      }
      case 'sun': {
        ctx.fillStyle = col;
        ctx.globalAlpha = alpha * 0.26;
        ctx.beginPath(); ctx.arc(0, 0, sz * 0.44, 0, Math.PI * 2); ctx.fill();
        glowStroke(ctx, col, 2.2, alpha * 0.9, () => {
          ctx.beginPath();
          ctx.arc(0, 0, sz * 0.36, 0, Math.PI * 2);
          for (let i = 0; i < 10; i++) {
            const a = (i * Math.PI) / 5 + p * 0.5;
            ctx.moveTo(Math.cos(a) * sz * 0.52, Math.sin(a) * sz * 0.52);
            ctx.lineTo(Math.cos(a) * sz * 1.24, Math.sin(a) * sz * 1.24);
          }
        });
        break;
      }
      case 'moon': {
        ctx.fillStyle = '#e6eeff';
        ctx.beginPath(); ctx.arc(0, 0, sz * 0.58, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath(); ctx.arc(sz * 0.24, -sz * 0.18, sz * 0.48, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#ffffff';
        drawSpark(ctx, sz * 0.72, -sz * 0.44, sz * (0.14 + Math.sin(p * 7) * 0.04), 0);
        drawSpark(ctx, -sz * 0.78, sz * 0.22, sz * 0.1, Math.PI / 4);
        break;
      }
      case 'star': {
        if (fx.act === 'forever') {
          // Glowing lemniscate (infinity symbol) with travelling bright spark.
          const sc = sz * 0.92;
          glowStroke(ctx, col, 2.2, alpha, () => {
            ctx.beginPath();
            for (let i = 0; i <= 48; i++) {
              const a = (i / 48) * Math.PI * 2;
              const d = 1 + Math.sin(a) * Math.sin(a);
              const px = (sc * Math.cos(a)) / d;
              const py = (sc * Math.sin(a) * Math.cos(a)) / d;
              if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
          });
          const headA = p * Math.PI * 2.2;
          const hd = 1 + Math.sin(headA) * Math.sin(headA);
          ctx.fillStyle = '#ffffff';
          drawSpark(ctx, (sc * Math.cos(headA)) / hd, (sc * Math.sin(headA) * Math.cos(headA)) / hd, 7, 0);
        } else {
          for (let i = 0; i < 6; i++) {
            const a = p * 1.4 + (i * Math.PI) / 3;
            const r = sz * (0.45 + (i % 2) * 0.52);
            ctx.fillStyle = i % 2 === 0 ? '#ffffff' : col;
            drawSpark(ctx, Math.cos(a) * r, Math.sin(a) * r * 0.7, (i % 2 === 0 ? 8 : 5.5) * (0.7 + Math.sin(p * 9 + i) * 0.3), p * 0.8);
          }
        }
        break;
      }
      case 'rainbow': {
        const arc = outCubic(clamp(p / 0.55));
        const bands = ['#ff5566', '#ffa033', '#ffe044', '#4ce07a', '#4da8ff', '#b26bff'];
        ctx.lineWidth = 4;
        ctx.globalAlpha = alpha * 0.68;
        bands.forEach((b, i) => {
          ctx.strokeStyle = b;
          ctx.beginPath();
          ctx.arc(0, sz * 0.35, sz * 0.92 + i * 5.2, Math.PI, Math.PI + Math.PI * arc);
          ctx.stroke();
        });
        break;
      }
      case 'petal': case 'leaf': {
        if (fx.act === 'flower') {
          const bloom = outCubic(clamp(p / 0.55));
          ctx.save();
          ctx.rotate(p * 0.5);
          for (let i = 0; i < 5; i++) {
            const a = (i * Math.PI * 2) / 5;
            ctx.save();
            ctx.rotate(a);
            ctx.fillStyle = col;
            ctx.globalAlpha = alpha * 0.75;
            ctx.beginPath();
            ctx.ellipse(0, -sz * 0.38 * bloom, sz * 0.2 * bloom, sz * 0.34 * bloom, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#ffe27a';
          ctx.globalAlpha = alpha;
          ctx.beginPath(); ctx.arc(0, 0, sz * 0.14 * bloom, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        for (let i = 0; i < 9; i++) {
          const ph = (p * 1.15 + rand()) % 1;
          const px = (rand() - 0.5) * sz * 2.6 + Math.sin(ph * 7 + i) * 18;
          const py = -sz * 0.7 + ph * sz * 2.05;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ph * 4 + i);
          ctx.fillStyle = col;
          ctx.globalAlpha = alpha * 0.85 * (1 - ph * 0.4);
          if (fx.kind === 'leaf') {
            ctx.beginPath();
            ctx.moveTo(-9, 0);
            ctx.quadraticCurveTo(0, -5.5, 9, 0);
            ctx.quadraticCurveTo(0, 5.5, -9, 0);
            ctx.fill();
          } else {
            ctx.beginPath(); ctx.ellipse(0, 0, 7, 3.6, 0, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
        break;
      }
      case 'sparkle': {
        if (fx.act === 'crown') {
          const y = -Math.sin(p * Math.PI) * 8;
          glowStroke(ctx, col, 2.4, alpha, () => {
            ctx.beginPath();
            ctx.moveTo(-sz * 0.68, sz * 0.32 + y);
            ctx.lineTo(-sz * 0.78, -sz * 0.28 + y);
            ctx.lineTo(-sz * 0.28, sz * 0.02 + y);
            ctx.lineTo(0, -sz * 0.48 + y);
            ctx.lineTo(sz * 0.28, sz * 0.02 + y);
            ctx.lineTo(sz * 0.78, -sz * 0.28 + y);
            ctx.lineTo(sz * 0.68, sz * 0.32 + y);
            ctx.closePath();
          });
          ctx.fillStyle = '#fff5bd';
          ctx.beginPath(); ctx.arc(0, -sz * 0.56 + y, 3.5, 0, Math.PI * 2); ctx.fill();
        } else if (fx.act === 'gem') {
          const s = 0.82 + Math.sin(p * Math.PI) * 0.25;
          glowStroke(ctx, col, 2.2, alpha, () => {
            ctx.beginPath();
            ctx.moveTo(-sz * 0.38 * s, -sz * 0.36 * s);
            ctx.lineTo(sz * 0.38 * s, -sz * 0.36 * s);
            ctx.lineTo(sz * 0.64 * s, -sz * 0.02);
            ctx.lineTo(0, sz * 0.64 * s);
            ctx.lineTo(-sz * 0.64 * s, -sz * 0.02);
            ctx.closePath();
            ctx.moveTo(-sz * 0.64 * s, -sz * 0.02); ctx.lineTo(sz * 0.64 * s, -sz * 0.02);
          });
          ctx.fillStyle = '#ffffff';
          drawSpark(ctx, sz * 0.48, -sz * 0.42, 8 * (1 - p * 0.3), p);
        } else if (fx.act === 'key') {
          ctx.save();
          ctx.rotate(Math.sin(p * 5) * 0.14);
          glowStroke(ctx, col, 2.4, alpha, () => {
            ctx.beginPath();
            ctx.arc(-sz * 0.38, 0, sz * 0.28, 0, Math.PI * 2);
            ctx.moveTo(-sz * 0.1, 0); ctx.lineTo(sz * 0.68, 0);
            ctx.moveTo(sz * 0.42, 0); ctx.lineTo(sz * 0.42, sz * 0.24);
            ctx.moveTo(sz * 0.6, 0); ctx.lineTo(sz * 0.6, sz * 0.18);
          });
          ctx.restore();
        } else if (fx.act === 'city') {
          const bars = [0.45, 0.9, 0.65, 1.1, 0.55, 0.85, 0.4];
          ctx.fillStyle = col;
          bars.forEach((bh, i) => {
            const x = (i - 3) * sz * 0.28;
            const h = bh * sz * 0.82 * outCubic(clamp(p / 0.4));
            ctx.globalAlpha = alpha * (0.45 + (i % 2) * 0.35);
            ctx.fillRect(x - sz * 0.09, sz * 0.45 - h, sz * 0.18, h);
          });
        } else {
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2 + p * 0.4;
            const d = outCubic(p) * sz * (0.45 + (i % 3) * 0.42);
            ctx.fillStyle = i % 2 === 0 ? '#ffffff' : col;
            ctx.globalAlpha = alpha * (1 - p * 0.4);
            drawSpark(ctx, Math.cos(ang) * d, Math.sin(ang) * d * 0.78, (i % 2 === 0 ? 9 : 6) * (1 - p * 0.25), p * 1.4);
          }
        }
        break;
      }
      case 'party': {
        shards(14, outCubic(p), 95, '#ffd659');
        ctx.strokeStyle = '#ff6aa8';
        ctx.lineWidth = 2.4;
        ctx.globalAlpha = alpha * 0.72;
        ctx.beginPath();
        for (let wx = -sz; wx <= sz; wx += 10) {
          const wy = -sz * 0.45 + Math.sin(wx * 0.12 + p * 12) * 10 + p * sz * 0.7;
          if (wx === -sz) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
        }
        ctx.stroke();
        break;
      }
      case 'love': {
        ctx.fillStyle = col;
        for (let i = 0; i < 3; i++) {
          const hy = -p * 56 - i * 14;
          const hx = (i - 1) * sz * 0.72 + Math.sin(p * 6 + i) * 6;
          drawHeart(ctx, hx, hy, 9.5 + i * 2.5, 0);
          ctx.fill();
        }
        break;
      }
      case 'zoom': case 'back': {
        const sgn = fx.kind === 'zoom' ? 1 : -1;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.3;
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const ly = (i - 2.5) * sz * 0.25;
          const x = sgn * ((p - 0.35) * sz * 1.55 + (rand() - 0.5) * 32);
          ctx.globalAlpha = alpha * 0.7;
          ctx.beginPath(); ctx.moveTo(x - sgn * 34, ly); ctx.lineTo(x + sgn * 34, ly); ctx.stroke();
        }
        break;
      }
      case 'drown': {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let wx = -sz * 1.45; wx <= sz * 1.45; wx += 10) {
          const wy = sz * 0.22 + Math.sin(wx * 0.08 + p * 12) * 7;
          if (wx === -sz * 1.45) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
        }
        ctx.stroke();
        // Rising bubbles under the water line
        for (let i = 0; i < 6; i++) {
          const bx = (i - 2.5) * sz * 0.38 + Math.sin(p * 7 + i) * 5;
          const by = sz * 0.55 - ((p * 1.2 + i * 0.16) % 1) * sz * 1.05;
          ctx.globalAlpha = alpha * 0.72;
          ctx.beginPath(); ctx.arc(bx, by, 3 + (i % 3) * 1.6, 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      case 'clock': {
        const ang = p * Math.PI * 2;
        glowStroke(ctx, col, 2.0, alpha * 0.85, () => {
          ctx.beginPath();
          ctx.arc(0, 0, sz * 0.56, 0, Math.PI * 2);
          for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2;
            ctx.moveTo(Math.cos(a) * sz * 0.44, Math.sin(a) * sz * 0.44);
            ctx.lineTo(Math.cos(a) * sz * 0.54, Math.sin(a) * sz * 0.54);
          }
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.sin(ang) * sz * 0.4, -Math.cos(ang) * sz * 0.4);
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.sin(ang * 0.18) * sz * 0.25, -Math.cos(ang * 0.18) * sz * 0.25);
        });
        break;
      }
      case 'paper': {
        ctx.rotate(Math.sin(p * 6) * 0.14);
        ctx.translate(Math.sin(p * 5) * 14, -p * 24);
        ctx.strokeStyle = '#fff5dc';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(-sz * 0.44, -sz * 0.3, sz * 0.88, sz * 0.6);
        ctx.beginPath(); ctx.moveTo(-sz * 0.44, -sz * 0.3); ctx.lineTo(0, sz * 0.08); ctx.lineTo(sz * 0.44, -sz * 0.3); ctx.stroke();
        break;
      }
      case 'smoke': {
        for (let i = 0; i < 6; i++) {
          const ph = (p * 0.9 + i * 0.16) % 1;
          const sx = (i - 2.5) * sz * 0.28 + Math.sin(p * 3 + i) * 10;
          const sy = sz * 0.18 - ph * sz * 0.85;
          const r = sz * (0.28 + ph * 0.32);
          ctx.fillStyle = col;
          ctx.globalAlpha = alpha * 0.22 * (1 - ph * 0.6);
          ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'grow': case 'shrink': {
        const sc = fx.kind === 'grow' ? 0.45 + outCubic(p) * 0.72 : 1.18 - outCubic(p) * 0.72;
        glowStroke(ctx, col, 2.2, alpha * 0.85, () => {
          drawBrackets(sz * sc, sz * 0.28);
        });
        break;
      }
      case 'double': {
        const off = outCubic(p) * sz * 0.56;
        glowStroke(ctx, col, 2.0, alpha * 0.85, () => {
          ctx.beginPath();
          ctx.moveTo(0, -sz * 0.7); ctx.lineTo(0, sz * 0.7);
          for (const sgn of [-1, 1]) {
            const x = sgn * off;
            ctx.moveTo(x, -sz * 0.36);
            ctx.lineTo(x + sgn * sz * 0.28, 0);
            ctx.lineTo(x, sz * 0.36);
            ctx.lineTo(x - sgn * sz * 0.28, 0);
            ctx.closePath();
          }
        });
        break;
      }
      case 'ghost': {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const y0 = sz * 0.35 - p * sz * 0.8 + i * 12;
          ctx.globalAlpha = alpha * (0.55 - i * 0.14);
          ctx.beginPath();
          ctx.moveTo(-sz * 0.85, y0);
          ctx.bezierCurveTo(-sz * 0.25, y0 - 18, sz * 0.25, y0 + 18, sz * 0.85, y0);
          ctx.stroke();
        }
        break;
      }
      case 'fade': {
        if (fx.act === 'silence' || fx.act === 'zero') {
          const len = sz * 1.15 * (1 - p * 0.55);
          glowStroke(ctx, col, 2.0, alpha * 0.75, () => {
            ctx.beginPath();
            ctx.moveTo(-len, 0); ctx.lineTo(len, 0);
          });
        } else {
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2 + rand() * 0.4;
            const d = outCubic(p) * sz * (0.4 + rand() * 1.1);
            ctx.fillStyle = col;
            ctx.globalAlpha = alpha * (1 - p) * 0.75;
            ctx.beginPath(); ctx.arc(Math.cos(ang) * d, Math.sin(ang) * d, 2 + rand() * 2.5, 0, Math.PI * 2); ctx.fill();
          }
        }
        break;
      }
      case 'sway': {
        const ang = Math.sin(p * Math.PI * 2) * 0.55;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, -sz * 0.6);
        ctx.lineTo(Math.sin(ang) * sz * 0.95, -sz * 0.6 + Math.cos(ang) * sz * 0.95);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(Math.sin(ang) * sz * 0.95, -sz * 0.6 + Math.cos(ang) * sz * 0.95, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      default: {
        // 'glow' acts: bespoke almond eye, cozy home roof, or luminous 4-point star flare.
        if (fx.act === 'eyes') {
          const open = Math.sin(p * Math.PI);
          glowStroke(ctx, col, 2.2, alpha, () => {
            ctx.beginPath();
            ctx.moveTo(-sz * 0.78, 0);
            ctx.quadraticCurveTo(0, -sz * 0.58 * open, sz * 0.78, 0);
            ctx.quadraticCurveTo(0, sz * 0.58 * open, -sz * 0.78, 0);
          });
          if (open > 0.25) {
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(0, 0, sz * 0.16 * open, 0, Math.PI * 2); ctx.fill();
          }
        } else if (fx.act === 'home') {
          glowStroke(ctx, col, 2.2, alpha, () => {
            ctx.beginPath();
            ctx.moveTo(-sz * 0.68, -sz * 0.04); ctx.lineTo(0, -sz * 0.58); ctx.lineTo(sz * 0.68, -sz * 0.04);
            ctx.moveTo(-sz * 0.48, -sz * 0.14); ctx.lineTo(-sz * 0.48, sz * 0.5); ctx.lineTo(sz * 0.48, sz * 0.5); ctx.lineTo(sz * 0.48, -sz * 0.14);
            ctx.rect(-sz * 0.14, sz * 0.08, sz * 0.28, sz * 0.28);
          });
        } else {
          const r = sz * (0.58 + Math.sin(p * Math.PI) * 0.36);
          ctx.fillStyle = col;
          ctx.globalAlpha = alpha * 0.55;
          drawSpark(ctx, 0, 0, r, p * 0.22);
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = alpha * 0.9;
          drawSpark(ctx, 0, 0, r * 0.52, p * 0.22);
        }
        break;
      }
    }

    ctx.restore();
  }

  destroy() {
    this.canvas.remove();
  }
}
