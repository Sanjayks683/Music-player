/** Universal kinetic word-actor overlay: acts out cue words literally across all themes (Story brings its own 3D actors). */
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

/** Maps every semantic Act to a distinct literal canvas word animation. */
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
  shatter: 1.4, heartsplit: 1.45, explode: 1.4, slash: 1.35, slice: 1.35,
  burn: 1.3, melt: 1.3, freeze: 1.3, lightning: 1.35, fly: 1.28, butterfly: 1.25,
  fall: 1.22, rise: 1.2, spin: 1.2, double: 1.2, echo: 1.2, sparkle: 1.18, rain: 1.16,
  drown: 1.16, tear: 1.15, party: 1.15, rainbow: 1.2, love: 1.15, ghost: 1.1,
};

interface EventFx {
  text: string;
  kind: FxKind;
  act: Act;
  t0: number;
  dur: number;
  seed: number;
  lane: number; // -1 left, 0 center, 1 right
  tint?: string;
  negated: boolean;
}

const FONT_FALLBACK = '"Inter Variable","Noto Sans Tamil Variable","Noto Sans Devanagari Variable","Noto Sans Gurmukhi Variable","Noto Sans Telugu Variable","Noto Sans Malayalam Variable","Noto Sans Kannada Variable","Noto Sans Bengali Variable","Noto Sans Arabic Variable","Noto Sans Thai Variable",system-ui,sans-serif';

export function buildWordFx(song: Song | null): EventFx[] {
  if (!song || !song.words.length) return [];
  const r = read(song);
  const out: EventFx[] = [];
  let lastT = -99;
  let lastLane = 0;

  for (const l of song.lines) {
    const seen = new Set<Cue>();
    const here: Cue[] = [];
    for (const w of l.words) {
      const c = r.cues[w.gi];
      if (!c || seen.has(c) || !WORD_FX[c.act]) continue;
      seen.add(c);
      here.push(c);
    }
    if (!here.length) continue;
    here.sort((a, b) => b.strength * (PRIORITY[WORD_FX[b.act]] ?? 1) - a.strength * (PRIORITY[WORD_FX[a.act]] ?? 1));

    // At most one hero literal word-act per line (spaced >= 1.15s) so it feels cinematic, never noisy.
    const c = here[0];
    const t0 = song.words[c.from]?.start ?? l.start;
    if (t0 - lastT < 1.15) continue;
    const raw = song.words.slice(c.from, c.to + 1).map(w => w.text.trim()).filter(Boolean).join(' ').replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
    if (!raw || raw.length > 22) continue;

    const kind = WORD_FX[c.act];
    const seed = ((r.seed >>> 0) ^ ((c.from + 1) * 2654435761)) >>> 0;
    const rand = rng(seed);
    const lanes = [-1, 0, 1].filter(x => x !== lastLane);
    const lane = lanes[Math.floor(rand() * lanes.length)];
    lastLane = lane;
    lastT = t0;

    const dur = kind === 'shatter' || kind === 'heartsplit' || kind === 'explode' ? 1.85
      : kind === 'burn' || kind === 'melt' || kind === 'freeze' || kind === 'rainbow' || kind === 'fly' || kind === 'butterfly' ? 1.9
        : kind === 'echo' || kind === 'star' || kind === 'moon' || kind === 'sun' ? 1.75
          : 1.55;

    out.push({ text: raw, kind, act: c.act, t0, dur, seed, lane, tint: c.tint, negated: c.negated });
  }
  return out;
}

const colorFor = (fx: EventFx, env: Env): string => {
  if (fx.tint) return fx.tint;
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
  ctx.moveTo(x - sz * 1.1, y + wing);
  ctx.quadraticCurveTo(x - sz * 0.4, y - sz * 0.42, x, y);
  ctx.quadraticCurveTo(x + sz * 0.4, y - sz * 0.42, x + sz * 1.1, y + wing);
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
    const w = this.env.w || 1, h = this.env.h || 1, d = Math.min(2, this.env.dpr || 1);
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
    for (let i = lo - 1; i >= 0 && t - this.events[i].t0 < 2.2 && live.length < 2; i--) {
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
    const inA = smooth(p / 0.14);
    const outA = 1 - smooth((p - 0.66) / 0.34);
    const alpha = clamp(inA * outA) * (fx.negated ? 0.56 : 0.94);
    if (alpha <= 0.01) return;

    const portrait = H > W;
    const cx = W * (0.5 + fx.lane * (portrait ? 0.14 : 0.22));
    const cy = Math.max(portrait ? 132 : 108, H * (portrait ? 0.21 : 0.195));
    const fontSize = Math.round(clamp(U * 0.072, 28, 62));
    const fontFamily = `${this.env.font.family}, ${FONT_FALLBACK}`;
    const col = colorFor(fx, this.env);
    const rand = rng(fx.seed ^ 0x9e37);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha;
    ctx.font = `750 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = fx.text;
    const metrics = ctx.measureText(text);
    const tw = Math.max(fontSize * 1.4, Math.min(W * 0.58, metrics.width + 24));
    const th = fontSize * 1.32;

    // Subtle dark feather halo so kinetic words remain crisp over every theme without a harsh box.
    const halo = ctx.createRadialGradient(0, 0, fontSize * 0.2, 0, 0, tw * 0.85);
    halo.addColorStop(0, 'rgba(0,0,0,0.46)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(0, 0, tw * 0.92, th * 1.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Whole-word stroke + fill helper (keeps Indic/Arabic shaping 100% intact).
    const paintText = (ox = 0, oy = 0, fill = '#fff', glow = col, blur = 14) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.shadowColor = glow;
      ctx.shadowBlur = blur;
      ctx.fillStyle = fill;
      ctx.fillText(text, 0, 0, W * 0.56);
      ctx.restore();
    };

    const drawHalves = (crackAt: number, sepX: number, sepY: number, rot: number, horizontal = false) => {
      // Jagged diagonal crack path across the whole shaped word via clipping polygons.
      const leftPoly: [number, number][] = horizontal
        ? [[-tw, -th], [tw, -th], [tw, -th * 0.04], [tw * 0.25, th * 0.05], [-tw * 0.2, -th * 0.05], [-tw, th * 0.04]]
        : [[-tw, -th], [tw * 0.06, -th], [-tw * 0.05, -th * 0.16], [tw * 0.07, th * 0.14], [-tw * 0.04, th], [-tw, th]];
      const rightPoly: [number, number][] = horizontal
        ? [[-tw, th * 0.04], [-tw * 0.2, -th * 0.05], [tw * 0.25, th * 0.05], [tw, -th * 0.04], [tw, th], [-tw, th]]
        : [[tw * 0.06, -th], [tw, -th], [tw, th], [-tw * 0.04, th], [tw * 0.07, th * 0.14], [-tw * 0.05, -th * 0.16]];
      for (const [poly, sgn] of [[leftPoly, -1], [rightPoly, 1]] as const) {
        ctx.save();
        ctx.translate(sgn * sepX, horizontal ? sgn * sepY : sepY * (sgn < 0 ? 0.55 : 1.0));
        ctx.rotate(sgn * rot);
        ctx.beginPath();
        poly.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.closePath();
        ctx.clip();
        paintText(0, 0, sgn < 0 ? '#ffffff' : col, col, 12);
        ctx.restore();
      }
      // Flash fracture line right at the split instant.
      if (crackAt > 0.02) {
        ctx.save();
        ctx.globalAlpha = alpha * crackAt;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.shadowColor = col;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(-tw * 0.62, th * 0.04); ctx.lineTo(-tw * 0.2, -th * 0.05); ctx.lineTo(tw * 0.25, th * 0.05); ctx.lineTo(tw * 0.62, -th * 0.04);
        } else {
          ctx.moveTo(tw * 0.06, -th * 0.62); ctx.lineTo(-tw * 0.05, -th * 0.16); ctx.lineTo(tw * 0.07, th * 0.14); ctx.lineTo(-tw * 0.04, th * 0.62);
        }
        ctx.stroke();
        ctx.restore();
      }
    };

    const shards = (count: number, sp: number, gravity = 140, color = col) => {
      for (let i = 0; i < count; i++) {
        const ang = (rand() - 0.5) * Math.PI * 1.9;
        const spd = (0.35 + rand() * 0.95) * U * 0.16;
        const sz = 3 + rand() * 8;
        const px = Math.cos(ang) * spd * sp;
        const py = Math.sin(ang) * spd * 0.72 * sp + gravity * sp * sp;
        const rt = (rand() - 0.5) * 6 * sp;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rt);
        ctx.globalAlpha = alpha * (1 - smooth(sp * 0.92));
        ctx.fillStyle = i % 3 === 0 ? '#ffffff' : color;
        ctx.beginPath();
        ctx.moveTo(-sz, -sz * 0.45);
        ctx.lineTo(sz * 0.9, -sz * 0.2);
        ctx.lineTo(sz * 0.1, sz * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    };

    switch (fx.kind) {
      case 'shatter': {
        const hit = smooth((p - 0.16) / 0.14);
        const drop = Math.pow(clamp((p - 0.16) / 0.84), 1.45);
        const crack = p >= 0.14 && p < 0.44 ? Math.sin(clamp((p - 0.14) / 0.3) * Math.PI) : 0;
        const jitter = p < 0.2 ? Math.sin(p * 190) * 3 * (p / 0.2) : 0;
        ctx.translate(jitter, 0);
        drawHalves(crack, hit * tw * 0.14 + drop * 26, drop * th * 0.85, hit * 0.11 + drop * 0.24);
        if (p > 0.16) shards(12, clamp((p - 0.16) / 0.84), 165, col);
        break;
      }
      case 'slice': {
        const cut = smooth((p - 0.16) / 0.28);
        const flash = p > 0.12 && p < 0.36 ? Math.sin(clamp((p - 0.12) / 0.24) * Math.PI) : 0;
        drawHalves(flash, cut * 18, cut * 10, cut * 0.06, true);
        break;
      }
      case 'slash': {
        const s = outCubic(clamp(p / 0.24));
        const split = smooth((p - 0.18) / 0.4);
        drawHalves(p < 0.38 ? 1 - p / 0.38 : 0, split * 18, split * 16, split * 0.1, true);
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.2 * (1 - p * 0.6);
        ctx.shadowColor = col;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.moveTo(-tw * 0.85, th * 0.5);
        ctx.lineTo(-tw * 0.85 + tw * 1.7 * s, th * 0.5 - th * 1.0 * s);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'heartsplit': {
        const sep = smooth((p - 0.2) / 0.65);
        const r = fontSize * 0.72;
        ctx.save();
        ctx.fillStyle = '#ff4b7f';
        ctx.shadowColor = '#ff2b68';
        ctx.shadowBlur = 22;
        ctx.globalAlpha = alpha * 0.72;
        ctx.save(); ctx.translate(-sep * 24, sep * 16); ctx.rotate(-sep * 0.28); drawHeart(ctx, 0, -4, r, -1); ctx.fill(); ctx.restore();
        ctx.save(); ctx.translate(sep * 24, sep * 22); ctx.rotate(sep * 0.3); drawHeart(ctx, 0, -4, r, 1); ctx.fill(); ctx.restore();
        ctx.restore();
        drawHalves(p > 0.18 && p < 0.46 ? 1 : 0, sep * 18, sep * 18, sep * 0.12);
        if (p > 0.2) shards(8, clamp((p - 0.2) / 0.8), 110, '#ff6d9a');
        break;
      }
      case 'explode': {
        const b = outCubic(clamp(p / 0.62));
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, 5 * (1 - b));
        ctx.globalAlpha = alpha * (1 - b);
        ctx.beginPath(); ctx.arc(0, 0, b * Math.max(tw, fontSize * 2.2) * 0.95, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        ctx.save();
        const sc = 1 + 0.35 * Math.sin(clamp(p / 0.3) * Math.PI) + 0.15 * b;
        ctx.scale(sc, sc);
        paintText(0, 0, '#fff', col, 22);
        ctx.restore();
        shards(16, b, 65, col);
        break;
      }
      case 'burn': {
        const flicker = Math.sin(p * 42) * 2.2;
        // Rising embers & flame tongues
        for (let i = 0; i < 14; i++) {
          const ph = (p * 1.4 + rand()) % 1;
          const ex = (rand() - 0.5) * tw * 0.95 + Math.sin(ph * 8 + i) * 7;
          const ey = th * 0.22 - ph * th * 1.85;
          const er = (1 - ph) * (2.5 + rand() * 5.5);
          ctx.save();
          ctx.fillStyle = i % 3 === 0 ? '#ffe680' : '#ff6a1a';
          ctx.globalAlpha = alpha * (1 - ph) * 0.9;
          ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        ctx.translate(flicker * 0.5, -smooth(p) * 8);
        paintText(0, 0, '#ffebd2', '#ff5414', 24 + Math.sin(p * 30) * 6);
        break;
      }
      case 'melt': {
        const m = smooth((p - 0.12) / 0.88);
        ctx.save();
        ctx.scale(1 + m * 0.12, 1 + m * 0.28);
        ctx.translate(0, m * th * 0.2);
        paintText(0, 0, col, col, 16);
        ctx.restore();
        // Glistening drips stretching downward from word baseline.
        for (let i = 0; i < 6; i++) {
          const dx = (i - 2.5) * (tw * 0.14) + (rand() - 0.5) * 6;
          const len = (0.3 + rand() * 0.9) * fontSize * 1.45 * m;
          ctx.save();
          ctx.fillStyle = col;
          ctx.globalAlpha = alpha * 0.82;
          ctx.beginPath();
          ctx.roundRect(dx - 2.6, fontSize * 0.22, 5.2, len, 3);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(dx, fontSize * 0.22 + len, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'freeze': {
        const cr = outCubic(clamp(p / 0.45));
        ctx.save();
        ctx.strokeStyle = '#c8f4ff';
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = alpha * 0.85;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + p * 0.18;
          const len = cr * Math.max(tw * 0.58, fontSize * 1.5);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len * 0.55); ctx.stroke();
        }
        ctx.restore();
        ctx.translate(p < 0.25 ? Math.sin(p * 120) * 1.8 : 0, 0);
        paintText(0, 0, '#eefbff', '#7adfff', 20);
        shards(8, cr * 0.85, 18, '#ccf7ff');
        break;
      }
      case 'fly': {
        const lift = outCubic(p);
        ctx.save();
        ctx.strokeStyle = '#eef5ff';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const side = i % 2 === 0 ? 1 : -1;
          const bx = side * (tw * 0.2 + i * 24) + (p * 150 - 30) * side;
          const by = -lift * 54 - i * 8 + Math.sin(p * 8 + i) * 7;
          ctx.globalAlpha = alpha * (1 - p * 0.35);
          drawBird(ctx, bx, by, 8 + (i % 3) * 4, p * 22 + i * 1.1);
        }
        ctx.restore();
        ctx.translate(0, -lift * 34);
        paintText(0, 0, '#fff', col, 16);
        break;
      }
      case 'butterfly': {
        ctx.save();
        for (let i = 0; i < 6; i++) {
          const side = i % 2 === 0 ? 1 : -1;
          const bx = side * (tw * 0.18 + rand() * 34) + Math.sin(p * 5 + i) * 26 + side * p * 110;
          const by = -p * (55 + i * 12) + Math.cos(p * 6 + i) * 10;
          ctx.fillStyle = i % 2 === 0 ? '#ffd0ec' : col;
          ctx.globalAlpha = alpha * (1 - p * 0.28);
          drawButterfly(ctx, bx, by, 8 + (i % 3) * 3, p * 28 + i * 1.5, side * 0.35);
        }
        ctx.restore();
        ctx.translate(0, -Math.sin(p * Math.PI) * 14);
        paintText(0, 0, '#fff', col, 16);
        break;
      }
      case 'fall': {
        const d = Math.pow(p, 1.55);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = alpha * 0.45;
        ctx.lineWidth = 2;
        for (let i = 0; i < 5; i++) {
          const lx = (i - 2) * tw * 0.2;
          ctx.beginPath(); ctx.moveTo(lx, -th * 1.1 + d * 24); ctx.lineTo(lx, -th * 0.3 + d * 24); ctx.stroke();
        }
        ctx.restore();
        ctx.translate(0, d * th * 1.15 - 12);
        ctx.rotate(d * 0.14);
        paintText(0, 0, '#fff', col, 12);
        break;
      }
      case 'rise': case 'jump': {
        const r = fx.kind === 'jump' ? Math.sin(clamp(p / 0.72) * Math.PI) : outCubic(p);
        ctx.translate(0, -r * (fx.kind === 'jump' ? 48 : 42));
        paintText(0, 0, '#fff', col, 18);
        break;
      }
      case 'spin': {
        const a = outCubic(clamp(p / 0.75)) * Math.PI * 2;
        ctx.rotate(a);
        paintText(0, 0, '#fff', col, 16);
        break;
      }
      case 'shake': case 'jolt': {
        const decay = Math.exp(-p * 3.8);
        ctx.translate(Math.sin(p * 115) * 10 * decay, Math.cos(p * 95) * 5 * decay);
        paintText(0, 0, '#fff', col, 18);
        break;
      }
      case 'echo': {
        for (let i = 3; i >= 1; i--) {
          const e = clamp((p - i * 0.08) / 0.72);
          if (e <= 0) continue;
          ctx.save();
          ctx.globalAlpha = alpha * (1 - e) * 0.45;
          const sc = 1 + e * (0.28 + i * 0.18);
          ctx.scale(sc, sc);
          paintText(0, 0, col, col, 10);
          ctx.restore();
        }
        paintText(0, 0, '#fff', col, 14);
        break;
      }
      case 'double': {
        const sp = Math.sin(clamp(p / 0.85) * Math.PI) * 28;
        ctx.save(); ctx.globalAlpha = alpha * 0.6; paintText(-sp, 0, col, col, 14); ctx.restore();
        ctx.save(); ctx.globalAlpha = alpha * 0.6; paintText(sp, 0, '#fff', col, 14); ctx.restore();
        paintText(0, 0, '#fff', col, 12);
        break;
      }
      case 'rain': case 'tear': {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = fx.kind === 'tear' ? 2.8 : 1.9;
        for (let i = 0; i < 12; i++) {
          const ph = (p * 1.6 + rand()) % 1;
          const rx = (rand() - 0.5) * tw * 1.1;
          const ry = -th * 0.8 + ph * th * 2.2;
          ctx.globalAlpha = alpha * (1 - ph * 0.6);
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - (fx.kind === 'rain' ? 6 : 0), ry + (fx.kind === 'rain' ? 16 : 11)); ctx.stroke();
        }
        ctx.restore();
        ctx.translate(0, fx.kind === 'tear' ? p * 12 : 0);
        paintText(0, 0, '#eef9ff', col, 15);
        break;
      }
      case 'lightning': {
        const flash = p < 0.25 || (p > 0.34 && p < 0.48) ? 1 : 0.25;
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.shadowColor = '#8fd4ff';
        ctx.shadowBlur = 22;
        ctx.lineWidth = 3 * flash;
        ctx.beginPath();
        ctx.moveTo(tw * 0.14, -th * 1.2);
        ctx.lineTo(-tw * 0.08, -th * 0.35);
        ctx.lineTo(tw * 0.12, -th * 0.1);
        ctx.lineTo(-tw * 0.14, th * 0.8);
        ctx.stroke();
        ctx.restore();
        paintText(0, 0, '#fff', '#8fd4ff', 22 * flash + 8);
        break;
      }
      case 'star': case 'moon': case 'sun': {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.globalAlpha = alpha * 0.72;
        if (fx.kind === 'sun') {
          for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6 + p * 0.6;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * fontSize * 0.6, Math.sin(a) * fontSize * 0.6);
            ctx.lineTo(Math.cos(a) * (fontSize * 1.45), Math.sin(a) * (fontSize * 1.45));
            ctx.stroke();
          }
        } else if (fx.kind === 'moon') {
          ctx.beginPath(); ctx.arc(tw * 0.44, -th * 0.4, fontSize * 0.34, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.85)';
          ctx.beginPath(); ctx.arc(tw * 0.53, -th * 0.46, fontSize * 0.28, 0, Math.PI * 2); ctx.fill();
        } else {
          for (let i = 0; i < 8; i++) {
            const a = p * 2.2 + (i * Math.PI) / 4;
            ctx.beginPath(); ctx.arc(Math.cos(a) * tw * 0.52, Math.sin(a) * th * 0.62, 2.5 + (i % 2) * 2, 0, Math.PI * 2); ctx.fill();
          }
        }
        ctx.restore();
        paintText(0, 0, '#fff', col, 18);
        break;
      }
      case 'rainbow': {
        const arc = outCubic(clamp(p / 0.55));
        const bands = ['#ff5566', '#ffa033', '#ffe044', '#4ce07a', '#4da8ff', '#b26bff'];
        ctx.save();
        ctx.globalAlpha = alpha * 0.55;
        ctx.lineWidth = 4;
        bands.forEach((b, i) => {
          ctx.strokeStyle = b;
          ctx.beginPath();
          ctx.arc(0, th * 0.28, Math.max(fontSize, tw * 0.45) + i * 5, Math.PI, Math.PI + Math.PI * arc);
          ctx.stroke();
        });
        ctx.restore();
        paintText(0, 0, '#fff', col, 16);
        break;
      }
      case 'petal': case 'leaf': {
        for (let i = 0; i < 10; i++) {
          const ph = (p * 1.1 + rand()) % 1;
          const px = (rand() - 0.5) * tw * 1.1 + Math.sin(ph * 7 + i) * 18;
          const py = -th * 0.7 + ph * th * 1.85;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ph * 4 + i);
          ctx.fillStyle = col;
          ctx.globalAlpha = alpha * 0.85 * (1 - ph * 0.4);
          ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        paintText(0, 0, '#fff', col, 14);
        break;
      }
      case 'sparkle': case 'party': {
        const sc = 1 + 0.14 * Math.sin(clamp(p / 0.35) * Math.PI);
        shards(fx.kind === 'party' ? 14 : 10, outCubic(p), fx.kind === 'party' ? 95 : 18, fx.kind === 'party' ? '#ffd659' : col);
        ctx.scale(sc, sc);
        paintText(0, 0, '#fff', col, 20);
        break;
      }
      case 'love': {
        ctx.save();
        ctx.fillStyle = col;
        ctx.globalAlpha = alpha * 0.65;
        for (let i = 0; i < 3; i++) {
          const hy = -p * 46 - i * 16;
          const hx = (i - 1) * tw * 0.34 + Math.sin(p * 6 + i) * 6;
          drawHeart(ctx, hx, hy, 8 + i * 2, 0);
          ctx.fill();
        }
        ctx.restore();
        ctx.scale(1 + 0.08 * Math.sin(p * Math.PI * 3), 1 + 0.08 * Math.sin(p * Math.PI * 3));
        paintText(0, 0, '#fff', col, 18);
        break;
      }
      case 'zoom': case 'back': {
        const sgn = fx.kind === 'zoom' ? 1 : -1;
        const x = sgn * (p - 0.35) * tw * 0.42;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = alpha * 0.5;
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const ly = (i - 1.5) * fontSize * 0.32;
          ctx.beginPath(); ctx.moveTo(x - sgn * 30, ly); ctx.lineTo(x - sgn * 96, ly); ctx.stroke();
        }
        ctx.restore();
        ctx.translate(x, 0);
        paintText(0, 0, '#fff', col, 16);
        break;
      }
      case 'grow': {
        ctx.scale(0.84 + outCubic(clamp(p / 0.55)) * 0.42, 0.84 + outCubic(clamp(p / 0.55)) * 0.42);
        paintText(0, 0, '#fff', col, 20);
        break;
      }
      case 'shrink': {
        ctx.scale(1.18 - outCubic(clamp(p / 0.7)) * 0.48, 1.18 - outCubic(clamp(p / 0.7)) * 0.48);
        paintText(0, 0, '#fff', col, 12);
        break;
      }
      case 'drown': case 'wave': {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.globalAlpha = alpha * 0.65;
        ctx.beginPath();
        for (let wx = -tw * 0.75; wx <= tw * 0.75; wx += 10) {
          const wy = fontSize * 0.42 + Math.sin(wx * 0.06 + p * 12) * 6;
          if (wx === -tw * 0.75) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
        }
        ctx.stroke();
        ctx.restore();
        ctx.translate(0, fx.kind === 'drown' ? p * 22 : Math.sin(p * 8) * 6);
        paintText(0, 0, '#e8f7ff', col, 16);
        break;
      }
      case 'clock': {
        const ang = p * Math.PI * 2;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.globalAlpha = alpha * 0.65;
        ctx.beginPath(); ctx.arc(tw * 0.52, 0, fontSize * 0.34, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(tw * 0.52, 0); ctx.lineTo(tw * 0.52 + Math.sin(ang) * fontSize * 0.24, -Math.cos(ang) * fontSize * 0.24); ctx.stroke();
        ctx.restore();
        paintText(0, 0, '#fff', col, 14);
        break;
      }
      case 'gate': {
        const open = outCubic(clamp(p / 0.55)) * 16;
        drawHalves(0, open, 0, 0);
        break;
      }
      case 'paper': {
        ctx.rotate(Math.sin(p * 6) * 0.14);
        ctx.translate(Math.sin(p * 5) * 14, -p * 18);
        paintText(0, 0, '#fff8e8', col, 12);
        break;
      }
      case 'smoke': case 'ghost': case 'fade': {
        ctx.globalAlpha = alpha * (fx.kind === 'fade' ? 1 - p * 0.65 : 0.72);
        ctx.translate(Math.sin(p * 4) * 10, -p * 26);
        paintText(0, 0, '#fff', col, 24);
        break;
      }
      case 'sway': {
        ctx.rotate(Math.sin(p * Math.PI * 2.5) * 0.12);
        ctx.translate(Math.sin(p * Math.PI * 2.5) * 14, 0);
        paintText(0, 0, '#fff', col, 14);
        break;
      }
      default: {
        paintText(0, 0, '#fff', col, 20);
        break;
      }
    }

    if (fx.negated) {
      const k = outCubic(clamp((p - 0.14) / 0.26));
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-tw * 0.45, 0);
      ctx.lineTo(-tw * 0.45 + tw * 0.9 * k, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  destroy() {
    this.canvas.remove();
  }
}
