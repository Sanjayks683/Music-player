/** Wall: the whole song set in capitals on one rising wall. Thin grey until sung, then each word pops bold letter by letter. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule, Word } from '../../core/types';
import { fitCanvas, makeCanvas, shape, type Placed, type Shape } from '../../core/layout';
import { isCased, isUnspaced, lineBoost, upper } from '../../core/text';
import { fontCss } from '../../core/fonts';
import { clamp, lerp, rng, smooth, spring } from '../../core/anim';
import { mix } from '../../core/color';
import { applyLang, blit, Budget, drawTight, hasLight, lastWhere, raster, setLang, trackOf, wordBox, wrap, type Sprite } from './kit';

const THIN = 190, STEPS = 10;
/** Letters whose strokes touch their neighbours along a headline: stretch to fill the cell instead of centring in it. */
const HEADLINE = new Set(['devanagari', 'bengali', 'gurmukhi']);
interface Item { w: Word; s: Shape; x: number; em: number; /** extra px between letters (CJK justification) */ open: number; seed: number; cx?: number[]; bold?: Sprite; thin?: Sprite }
interface Row { y: number; line: Line; items: Item[]; size: number; start: number; end: number; pitch: number; /** when the first long pause after this row begins */ hush: number }
interface Move { a: number; b: number; from: number; dy: number }
/** Slow start, slow stop, no corners in the speed. */
const glide = (p: number) => { p = clamp(p); return p * p * p * (p * (p * 6 - 15) + 10); };

class Wall implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null;
  private rows: Row[] = []; private moves: Move[] = []; private size = 40; private focus = 0; private endAt = Infinity;
  private fonts = new Map<number, string[]>(); private grey = '#999'; private toBright: string[] = []; private toSung: string[] = []; private budget = new Budget(5); private sc: number[] = [];
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; setLang(s?.lang ?? ''); this.build(); }
  restyle() { fitCanvas(this.cv, this.env); const k = this.env.colors, sung = mix(k.text, k.bright, 0.72); this.grey = mix(k.text, k.bright, 0.3); this.toBright = Array.from({ length: 9 }, (_, i) => mix(this.grey, k.bright, i / 8)); this.toSung = Array.from({ length: 9 }, (_, i) => mix(k.bright, sung, i / 8)); this.build(); }
  destroy() { this.drop(); this.cv.remove(); }

  private drop() { for (const r of this.rows) this.free(r); this.rows = []; this.moves = []; this.fonts.clear(); }
  private free(r: Row) { for (const it of r.items) { it.bold?.img.close(); it.thin?.img.close(); it.bold = it.thin = undefined; } }

  private build() {
    this.drop(); const { env, song } = this; if (!song) return;
    const { w, h } = env, wide = w > h, u = Math.min(w, h * 1.6), base = u * (env.preview ? 0.058 : wide ? 0.037 : 0.054) * env.scale, col = Math.min(w * 0.92, w * (wide ? 0.71 : 0.86) * Math.max(1, env.scale * 0.94)), left = (w - col) / 2;
    this.size = base; this.focus = h * 0.665; const r = rng(song.id + song.lines.length); let y = 0, last = '', verse = 0, len = 3 + Math.floor(r() * 2);
    song.lines.forEach((l, li) => {
      const next = song.lines[li + 1], pause = (next?.start ?? Infinity) - l.end, em = trackOf(l.words);
      const map = (s: string) => (l.words.some(x => x.text === s && isCased(x.script)) ? upper(s, song.lang) : s);
      const opt = { rtl: l.rtl, align: 'left' as const, track: em, gap: 1.22, map }; let b = wrap(env, l.words, base, 1e6, opt);
      // A line that only just misses the column is set a hair smaller instead of leaving one word over.
      b = wrap(env, l.words, b.w > col && b.w < col * 1.09 ? (base * col * 0.998) / b.w : base, col, opt); const pitch = b.size * 1.235 * Math.max(...l.words.map(x => lineBoost(x.script)));
      b.rows.forEach((br, ri) => {
        const its = b.items.slice(br.from, br.to), vis = [...its].sort((p, q) => p.x - q.x), n = its.length, free = Math.max(0, col - br.w), full = br.w / col;
        const spaced = its.slice(0, -1).every(i => i.word.space), letters = its.reduce((a, i) => a + i.s.cl.length, 0), cjk = l.words.every(x => x.script === 'han' || x.script === 'kana');
        const can = { justify: (spaced && n >= 3 && full > 0.4) || (cjk && letters > 6 && full > 0.62), indent: full < 0.62, left: true, right: true } as Record<string, boolean>;
        // First row of a verse likes to run the full width; after that no arrangement repeats twice in a row.
        const odds: [string, number][] = [['justify', verse === 0 && ri === 0 ? 6 : ri === 0 ? 3.4 : 0.8], ['left', 1.5], ['right', 1.6], ['indent', 1.7]];
        const pool = odds.filter(([m]) => can[m] && m !== last); let pick = r() * pool.reduce((a, [, p]) => a + p, 0), mode = pool[0][0]; for (const [m, p] of pool) { mode = m; if ((pick -= p) <= 0) break; }
        last = mode; let open = 0, gap = 0, x0 = 0;
        if (mode === 'justify') { if (cjk) open = free / Math.max(1, letters - 1); else gap = free / Math.max(1, n - 1); } else if (mode === 'right') x0 = free; else if (mode === 'indent') { const at = [0.24, 0.36, 0.476][Math.floor(r() * 3)]; x0 = Math.min(free, col * (l.rtl ? Math.max(0, 1 - at - full) : at)); }
        const above = this.rows[this.rows.length - 1]; if (above && b.size > above.size) y += (b.size - above.size) * 1.1;
        const shift = vis[0].x - (l.rtl ? 0 : vis[0].lead); let k = 0;
        const place = new Map<Placed, number>(); vis.forEach((it, i) => { place.set(it, left + x0 + it.x - shift + gap * i + open * k); k += it.s.cl.length; });
        this.rows.push({ y, line: l, size: b.size, pitch, start: its[0].word.start, end: its[n - 1].word.end, hush: ri === b.rows.length - 1 && pause > 3 && next ? l.end : Infinity, items: its.map(it => ({ w: it.word, s: it.s, x: place.get(it)!, em, open, seed: Math.floor(r() * 997) })) });
        y += pitch;
      });
      if (next && (pause > 3 || ++verse >= len)) { y += pitch * 0.98; verse = 0; len = 3 + Math.floor(r() * 2); last = ''; }
    });
    for (let i = this.rows.length - 2; i >= 0; i--) this.rows[i].hush = Math.min(this.rows[i].hush, this.rows[i + 1].hush);
    // The wall climbs one glide per row. Overlapping glides simply add up, so fast songs rise without a jerk.
    this.rows.forEach((q, i) => {
      const p = this.rows[i - 1]; if (!p) return; const quiet = q.start - p.end, slow = quiet > 2.4, a = slow ? p.end + 0.5 : q.start - 0.46, b = slow ? q.start + 0.1 : q.start + 0.44;
      this.moves.push({ a, b, from: p.y, dy: q.y - p.y });
    });
    const z = this.rows[this.rows.length - 1]; this.endAt = z ? z.end + 1.4 : Infinity;
  }

  /** How far the wall has risen at time t. Pure, so a seek lands exactly where playing would have. */
  private rise(t: number) {
    const m = this.moves; if (!this.rows.length) return 0; let i = lastWhere(m, x => x.b <= t), y = i < 0 ? 0 : m[i].from + m[i].dy;
    for (let k = i + 1; k < m.length && m[k].a < t; k++) y += m[k].dy * glide((t - m[k].a) / (m[k].b - m[k].a));
    const first = this.rows[0]; if (t < first.start) y -= this.rows[0].pitch * 2.2 * smooth((first.start - t) / 9);
    if (t > this.endAt) { const e = t - this.endAt; y += this.env.h * 0.05 * (e * e) / (e + 2.5); }
    return y;
  }

  private fontsAt(size: number) { let f = this.fonts.get(size); if (!f) { const W = this.env.font.weight; f = Array.from({ length: STEPS + 1 }, (_, i) => fontCss(this.env, size, Math.round(lerp(THIN, W, i / STEPS)))); this.fonts.set(size, f); } return f; }
  /** Centre of each letter as the resting word draws it (kerning included), so nothing shifts when a letter lands. */
  private centres(it: Item) { return (it.cx ??= it.s.cl.map((k, i) => { const adv = shape(k.text, it.s.font, it.s.size).w; return (it.s.rtl || HEADLINE.has(it.s.script) ? k.x + k.w / 2 : k.x + k.w - it.em * it.s.size - adv / 2) + it.open * i; })); }
  private drawThin(c: OffscreenCanvasRenderingContext2D, it: Item, light: boolean) {
    const s = it.s, f = this.fontsAt(s.size)[0]; c.textBaseline = 'alphabetic'; c.direction = s.rtl ? 'rtl' : 'ltr';
    const each = (fn: (text: string, x: number) => void) => {
      if (s.cursive || HEADLINE.has(s.script)) { const q = shape(s.text, f, s.size); c.textAlign = 'left'; c.save(); c.scale(s.w / q.w, 1); fn(s.text, 0); c.restore(); }
      else { c.textAlign = 'center'; const cx = this.centres(it); s.cl.forEach((k, i) => fn(k.text, cx[i])); }
    };
    c.font = f; each((x, at) => c.fillText(x, at, 0));
    // No light cut for this script: shave the edges of the regular one.
    if (!light) { c.globalCompositeOperation = 'destination-out'; c.lineWidth = s.size * 0.018; c.lineJoin = 'round'; each((x, at) => c.strokeText(x, at, 0)); }
  }
  private sprite(it: Item, bold: boolean) {
    const s = it.s, box = wordBox(s, s.size * 0.3); box.w += it.open * s.cl.length; const res = this.env.dpr;
    return raster(box, res, c => {
      if (bold) { c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = s.size * 0.16 * res; c.fillStyle = this.toSung[8]; if (it.open) { c.font = s.font; c.textAlign = 'center'; this.centres(it).forEach((x, i) => c.fillText(s.cl[i].text, x, 0)); } else drawTight(c, s, 0, 0, it.em); }
      else { c.fillStyle = this.grey; this.drawThin(c, it, hasLight(this.env, s.script, s.text, THIN)); }
    });
  }

  /** The word being sung: letters swell to bold, then jump and light up one after another, then settle together. */
  private live(it: Item, x: number, y: number, t: number, dim: number, low: number, pulse: number) {
    const { c, env } = this, s = it.s, w = it.w, n = s.cl.length, f = this.fontsAt(s.size), dur = clamp(w.end - w.start, 0.08, 1.6), step = Math.min(0.095, (dur * 0.72) / n), lead = w.start - 0.1, calm = env.reduceMotion, up = calm ? 0.05 : Math.min(0.185, (1.7 * s.size) / s.w);
    const land = (i: number) => w.start + i * step, off = Math.max(land(n - 1) + 0.13, w.end - 0.03);
    c.textBaseline = 'alphabetic'; c.direction = s.rtl ? 'rtl' : 'ltr';
    if (s.cursive) {
      const p = clamp((t - lead) / 0.16), fi = Math.round(smooth(p) * STEPS), q = shape(s.text, f[fi], s.size), k = spring(t - w.start, 420, 20), rel = spring(t - off, 260, 24), sc = 1 + (up * 0.6 + pulse * 0.02) * k * (1 - rel), edge = s.w * (1 - smooth(clamp((t - w.start) / Math.max(0.12, dur * 0.75)))), soft = s.size * 0.5;
      c.save(); c.translate(x + s.w / 2, y); c.scale(sc, sc); c.translate(-s.w / 2, 0); c.scale(s.w / q.w, 1); c.font = f[fi]; c.textAlign = 'left';
      // Colour washes across the joined word from right to left.
      const g = c.createLinearGradient(edge - soft, 0, edge + soft * 0.2, 0), dimC = this.mixAlpha(low * dim), hi = this.mixAlpha(dim, 1); g.addColorStop(0, dimC); g.addColorStop(1, hi); c.fillStyle = g; c.fillText(s.text, 0, 0); c.restore(); return;
    }
    const cx = this.centres(it), head = HEADLINE.has(s.script), S = this.sc; let total = 0, run = 0; c.textAlign = 'center';
    for (let i = 0; i < n; i++) { const k = spring(t - land(i), 560, 19), rel = spring(t - off - i * Math.min(0.012, 0.1 / n), 280, 23); S[i] = (up + pulse * 0.025) * k * (1 - rel); total += S[i] * s.cl[i].w; }
    for (let j = 0; j < n; j++) {
      const i = s.rtl ? n - 1 - j : j, sc = 1 + S[i], grow = S[i] * s.cl[i].w, dx = (run + grow / 2 - total / 2) * 0.62; run += grow; // letters make room for the ones that have jumped
      const fat = smooth((t - lead - i * Math.min(0.022, step * 0.4)) / 0.12), rel = spring(t - off - i * Math.min(0.012, 0.1 / n), 280, 23), lit = smooth((t - land(i) + 0.015) / 0.075), fi = Math.round(fat * STEPS), tilt = calm ? 0 : (((it.seed + i * 5) % 7) - 3) * 0.09 * S[i];
      c.save(); c.globalAlpha = dim * lerp(low, 1, lit); c.fillStyle = rel > 0.02 ? this.toSung[Math.round(clamp(rel) * 8)] : this.toBright[Math.round(lit * 8)];
      c.translate(x + cx[i] + dx, y); if (tilt) c.rotate(tilt); c.font = f[fi];
      if (head) c.scale((sc * s.cl[i].w) / shape(s.cl[i].text, f[fi], s.size).w, sc); else c.scale(sc, sc);
      c.fillText(s.cl[i].text, 0, 0); c.restore();
    }
  }
  private mixAlpha(a: number, bright = 0) { const h = bright ? this.env.colors.bright : this.grey; return h + Math.round(clamp(a) * 255).toString(16).padStart(2, '0'); }
  /** Extra half-width a word takes while it is enlarged; its neighbours lean away by this much. */
  private swell(it: Item, t: number) { const w = it.w; if (t < w.start || this.env.reduceMotion) return 0; const end = this.settled(it) - 0.52; return Math.min(it.s.w * 0.055, it.s.size * 0.5) * (it.w.space ? 0.8 : 1) * smooth((t - w.start) / clamp((w.end - w.start) * 0.7, 0.1, 0.4)) * (1 - smooth((t - end) / 0.2)); }
  private settled(it: Item) { const w = it.w, n = it.s.cl.length, dur = clamp(w.end - w.start, 0.08, 1.6); return Math.max(w.start + Math.min(0.095, (dur * 0.72) / n) * (n - 1) + 0.13, w.end - 0.03) + 0.1 + 0.42; }

  frame(f: Frame) {
    const { c, env } = this, { w, h, dpr } = env; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); if (!this.rows.length) return;
    const t = f.t, top = this.focus - this.rise(t), S = this.size, seekFill = f.seeked; this.budget.frame(seekFill); applyLang(c);
    // A soft light wanders along the thin rows while nobody sings.
    const idle = env.reduceMotion ? 0 : f.cur.gap || t < this.rows[0].start ? 1 : 0, sweep = ((f.now * 0.22) % 1.6) * w * 1.25 - w * 0.4;
    const from = Math.max(0, lastWhere(this.rows, r => r.y + top < -r.pitch * 0.6)), near = env.preview ? 2 : 6; let cur = this.rows[Math.max(0, lastWhere(this.rows, r => r.start <= t))].y;
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i], y = top + r.y;
      if (i < from - near || y > h + r.pitch * near) { if (r.items[0].bold || r.items[0].thin) this.free(r); if (y > h + r.pitch * near) break; continue; }
      if (y < -r.pitch * 0.5) continue;
      if (y > h + r.pitch) { if (this.budget.left > 0) for (const it of r.items) if (!it.thin && this.budget.take()) it.thin = this.sprite(it, false); continue; }
      const past = r.start <= t;
      // Sung rows stay full strength near the singer, then dim on the way up and melt into the top edge. Upcoming rows fade toward the bottom.
      const up = smooth((h * 0.45 - y) / (h * 0.36)), edge = smooth((y - S * 0.2) / (h * 0.15)), down = smooth((y - cur - top - r.pitch * 1.2) / (h * 0.32));
      let dim = lerp(1, 0.34, up) * edge;
      const low = lerp(0.7, 0.28, down);
      if (past) { // long pauses let the sung wall go quiet
        dim *= 1 - 0.55 * Math.max(smooth((t - r.hush - 0.9) / 1.6), smooth((t - this.endAt) / 3));
      }
      let push = 0; const busy = t > r.start && t < r.end + 0.6; if (busy) for (const it of r.items) if (t < this.settled(it)) push -= this.swell(it, t);
      for (const it of r.line.rtl ? [...r.items].reverse() : r.items) {
        const a = it.w.start - 0.1, own = busy && t < this.settled(it) ? this.swell(it, t) : 0; push += own;
        if (t < a) { let al = low * edge; if (idle) { const d = (it.x + it.s.w / 2 - sweep + (y - this.focus) * 0.5) / (w * 0.13); al = Math.min(1, al * (1 + 0.55 * Math.exp(-d * d))); }
          if (!it.thin && this.budget.take()) it.thin = this.sprite(it, false); if (it.thin) { c.globalAlpha = al; blit(c, it.thin, it.x + push, y); } else { c.save(); c.translate(it.x + push, y); c.globalAlpha = al; c.fillStyle = this.grey; this.drawThin(c as unknown as OffscreenCanvasRenderingContext2D, it, true); c.restore(); }
        } else if (t < this.settled(it)) { if (!it.bold && this.budget.take()) it.bold = this.sprite(it, true); this.live(it, it.x + push, y, t, dim, low, env.reduceMotion ? 0 : f.beat.pulse); }
        else { if (!it.bold && this.budget.take()) it.bold = this.sprite(it, true); c.globalAlpha = dim; if (it.bold) blit(c, it.bold, it.x + push, y); else { c.fillStyle = this.toSung[8]; drawTight(c, it.s, it.x + push, y, it.em); } }
        push += own;
      }
    }
    c.globalAlpha = 1;
  }
}
export default { create: (h, e) => new Wall(h, e) } satisfies ThemeModule;
