/** The song on a lock screen: big clock, and every line lands as a frosted notification or a little widget. Older ones fold into a stack. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { drawWord, fitCanvas, makeCanvas, shape, type Ctx } from '../../core/layout';
import { fontCss } from '../../core/fonts';
import { rgba } from '../../core/color';
import { clamp, inOutCubic, lerp, outCubic, prog, rng, smooth, spring } from '../../core/anim';
import { LineText, dateText, label, rr, sprite } from '../messages/kit';
import { APPS, DAYBOOK, RADIO, TIMER, WEATHER, appIcon, sky, type App, type Sky } from './apps';

const ENTER = 0.12;
type Form = 'note' | 'weather' | 'timer' | 'player' | 'day';
interface Card { line: Line; form: Form; app: App; text: LineText; h: number; enter: number; done: number; seed: number; sp: OffscreenCanvas | null; age: number }

class Notifications implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private forms: Form[] = []; private apps: App[] = []; private cards = new Map<number, Card>();
  private s = 38; private W = 700; private x0 = 700; private anchor = 800; private limit = 60; private wide = true; private clock: { key: string; cv: OffscreenCanvas; w: number; h: number } | null = null; private scratch = new OffscreenCanvas(8, 8); private sc = this.scratch.getContext('2d')!;
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) {
    this.song = s; this.cards.clear(); this.forms = []; this.apps = []; if (!s) return; const R = rng('n' + s.title + s.artist); let last = -1, next = 2 + Math.floor(R() * 3), kind = Math.floor(R() * 4); const kinds: Form[] = ['weather', 'timer', 'player', 'day'];
    s.lines.forEach((_, i) => { if (i === next) { const k = kinds[kind++ % 4]; this.forms.push(k); this.apps.push({ weather: WEATHER, timer: TIMER, player: RADIO, day: DAYBOOK }[k as 'weather']); next += 4 + Math.floor(R() * 4); return; } let a = Math.floor(R() * (APPS.length - 1)); if (a >= last && last >= 0) a++; last = a; this.forms.push('note'); this.apps.push(APPS[a]); });
  }
  restyle() {
    const { env } = this, { w, h } = env; fitCanvas(this.cv, env); this.cards.clear(); this.clock = null; this.wide = w > h * 1.15;
    if (this.wide) { this.s = Math.min(w * 0.0262, h * 0.042) * env.scale * (env.preview ? 1.15 : 1); this.W = w * 0.52; this.x0 = w * 0.962 - this.W; this.anchor = h * 0.91; this.limit = h * 0.075; }
    else { this.s = Math.min(w * 0.043, h * 0.03) * env.scale; this.W = Math.min(w * 0.92, this.s * 24); this.x0 = (w - this.W) / 2; this.anchor = h * 0.955; this.limit = h * 0.33; }
  }
  private card(i: number): Card {
    let k = this.cards.get(i); if (k) return k; const { env, s } = this, line = this.song!.lines[i], form = this.forms[i], R = rng(line.text + i), W = this.W, pad = s * 0.8;
    const side = form === 'weather' ? s * 4.2 : form === 'timer' ? s * 4.1 : form === 'player' ? s * 3.9 : form === 'day' ? s * 3.5 : s * 2.75, big = form !== 'note', text = new LineText(env, line, s * (big ? 1.08 : 1.02), W - pad * 2 - side, { weight: big ? 620 : 500, pitch: 1.26 });
    const h = form === 'note' ? Math.max(s * 3.3, s * 1.92 + text.h) : form === 'weather' ? Math.max(s * 3.5, s * 1.9 + text.h) + s * 2.75 : form === 'timer' ? Math.max(s * 4.5, s * 2.0 + text.h) : form === 'player' ? Math.max(s * 4.1, s * 1.9 + text.h) + s * 0.95 : Math.max(s * 4, s * 2.75 + text.h);
    k = { line, form, app: this.apps[i], text, h, enter: line.start - ENTER, done: Math.max(text.settled, line.end + 0.4), seed: R(), sp: null, age: -1 }; this.cards.set(i, k); if (this.cards.size > 40) for (const q of this.cards.keys()) if (Math.abs(q - i) > 20) this.cards.delete(q); return k;
  }
  private S(x: number) { return this.env.reduceMotion ? smooth(x / 0.3) : spring(x, 230, 25); }

  /** Frosted pane. The colours belong to a blurred wallpaper fixed to the screen, seen only through the glass. */
  private glass(c: Ctx, W: number, H: number, sx: number, sy: number, now: number, lift: number) {
    const { env, s } = this, r = Math.min(s * 1.15, H / 2), d = env.reduceMotion ? 0 : now * 0.05, w = env.w, h = env.h; rr(c, 0, 0, W, H, r); c.fillStyle = `rgba(58,56,72,${0.74 + lift * 0.1})`; c.fill();
    const blob = (x: number, y: number, R: number, col: string, a: number) => { const g = c.createRadialGradient(x - sx, y - sy, 0, x - sx, y - sy, R); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.55, rgba(col, a * 0.42)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fill(); };
    blob(w * (0.86 + 0.08 * Math.sin(d)), h * (0.2 + 0.1 * Math.cos(d * 1.3)), h * 0.62, '#b45a9a', 0.36); blob(w * (0.5 + 0.1 * Math.cos(d * 0.8)), h * (0.62 + 0.1 * Math.sin(d)), h * 0.66, '#5a56c8', 0.42); blob(w * (0.95 + 0.06 * Math.sin(d * 1.1 + 2)), h * (0.95 + 0.06 * Math.cos(d)), h * 0.5, '#d98a6a', 0.24);
    const l = Math.max(1, s * 0.03), g = c.createLinearGradient(0, 0, W * 0.25, H); g.addColorStop(0, `rgba(255,255,255,${0.36 + lift * 0.3})`); g.addColorStop(0.45, 'rgba(255,255,255,.07)'); g.addColorStop(1, `rgba(255,255,255,${0.14 + lift * 0.1})`); rr(c, l / 2, l / 2, W - l, H - l, r - l / 2); c.strokeStyle = g; c.lineWidth = l; c.stroke();
  }
  private ago(k: Card, t: number) { return Math.max(0, Math.floor((t - k.line.start) / 60)); }
  /** Everything on the pane except the glass itself. Origin = top left. */
  private inside(c: Ctx, k: Card, t: number, f: Frame | null) {
    const { s, env } = this, W = this.W, H = k.h, rtl = k.line.rtl, pad = s * 0.8, e = t - k.enter, still = env.reduceMotion, X = (x: number, w = 0) => (rtl ? W - x - w : x), al = rtl ? 'right' : 'left', ar = rtl ? 'left' : 'right', pop = still ? 1 : Math.max(0.01, spring(e - 0.06, 330, 17)), dim = 'rgba(236,232,248,.62)', m = this.ago(k, t), when = m ? `${m}m` : nowWord();
    const head = (x: number, y: number, name = k.app.name) => { label(c, env, name, X(x), y, s * 0.62, 600, 'rgba(244,240,255,.8)', al, W - x - pad - s * 2.4); label(c, env, when, X(W - pad), y, s * 0.56, 450, dim, ar); };
    if (k.form === 'note') {
      const z = s * 1.02; c.save(); c.translate(X(pad + z), H / 2); c.scale(pop, pop); appIcon(c, k.app, 0, 0, z); c.restore(); const x = pad + s * 2.75, top = (H - (s * 0.92 + k.text.h)) / 2; head(x, top + s * 0.36); k.text.draw(c, rtl ? pad : x, top + s * 0.92, W - pad - x, t, '#ffffff'); return;
    }
    const wide = W - pad * 2, p = clamp((t - k.line.start) / Math.max(0.5, k.line.end - k.line.start));
    if (k.form === 'weather') {
      const kinds: Sky[] = ['sun', 'cloud', 'rain', 'moon'], sk = kinds[Math.floor(k.seed * 4)], deg = 8 + Math.floor(k.seed * 1000) % 22, topH = H - s * 2.75, cx = X(pad + s * 1.55); c.save(); c.translate(cx, s * 1.42); c.scale(pop, pop); sky(c, sk, 0, 0, s, still ? 0 : t); c.restore(); label(c, env, `${deg}°`, cx + s * 0.1, s * 2.98, s * 0.98, 560, '#ffffff', 'center');
      const x = pad + s * 4.2; head(x, s * 1.02); k.text.draw(c, rtl ? pad : x, s * 1.5, W - pad - x, t, '#ffffff'); c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(pad, topH + s * 0.18, wide, 1); const hr = new Date().getHours();
      for (let i = 0; i < 6; i++) { const a = still ? 1 : smooth((e - 0.16 - i * 0.045) / 0.22), px = X(pad + (wide * (i + 0.5)) / 6), dy = (1 - a) * s * 0.5, H2 = (hr + i + 1) % 24, nk = i < 2 ? sk : H2 > 19 || H2 < 6 ? 'moon' : kinds[Math.floor(k.seed * 97 + i) % 3]; c.save(); c.globalAlpha *= a; label(c, env, hourText(H2), px, topH + s * 0.66 + dy, s * 0.48, 480, dim, 'center'); sky(c, nk, px, topH + s * 1.33 + dy, s * 0.4, still ? 0 : t + i); label(c, env, `${deg + [0, 1, 1, 0, -1, -2][i]}°`, px, topH + s * 2.08 + dy, s * 0.54, 560, '#ffffff', 'center'); c.restore(); }
      return;
    }
    if (k.form === 'timer') {
      const cx = X(pad + s * 1.62), cy = H / 2, r = s * 1.42, left = Math.max(0, k.line.end - t), x = pad + s * 4.1, th = s * 0.98 + k.text.h, top = (H - th) / 2; c.lineCap = 'round'; c.lineWidth = s * 0.24; c.strokeStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke(); const q = (1 - p) * Math.min(1, pop); if (q > 0.002) { c.strokeStyle = '#ffa63d'; c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (rtl ? -1 : 1) * Math.PI * 2 * q, rtl); c.stroke(); }
      if (p < 1) label(c, env, `0:${String(Math.ceil(left)).padStart(2, '0')}`, cx, cy, s * 0.92, 600, '#ffffff', 'center'); else { const j = still ? 0 : Math.sin((t - k.line.end) * 40) * Math.exp(-(t - k.line.end) * 3) * 0.3; c.save(); c.translate(cx, cy); c.rotate(j); c.fillStyle = '#ffa63d'; APPS[8].glyph(c, s * 0.85); c.restore(); }
      head(x, top + s * 0.36); k.text.draw(c, rtl ? pad : x, top + s * 0.98, W - pad - x, t, '#ffffff'); return;
    }
    if (k.form === 'player') {
      const z = s * 3.1, bodyH = H - s * 0.95, y = (bodyH - z) / 2 + s * 0.12, x = pad + s * 3.9, song = this.song!; c.save(); c.translate(X(pad, z) + z / 2, y + z / 2); c.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop); this.art(c, -z / 2, -z / 2, z, s * 0.5); c.restore(); const th = s * 0.98 + k.text.h, top = (bodyH - th) / 2 + s * 0.1; head(x, top + s * 0.36, `${song.title}${song.artist ? '  ·  ' + song.artist : ''}`); k.text.draw(c, rtl ? pad : x, top + s * 0.98, W - pad - x, t, '#ffffff');
      const by = H - s * 0.72, pp = clamp(t / Math.max(1, song.duration)), fw = wide * outCubic(clamp(e / 0.6)); rr(c, X(pad, wide), by, wide, s * 0.17, s); c.fillStyle = 'rgba(255,255,255,.18)'; c.fill(); rr(c, X(pad, fw * pp), by, Math.max(s * 0.17, fw * pp), s * 0.17, s); c.fillStyle = '#ffffff'; c.fill(); return;
    }
    const cx = X(pad, s * 2.7), d = new Date(), x = pad + s * 3.5; c.save(); c.translate(cx + s * 1.35, H / 2); c.scale(pop, pop); rr(c, -s * 1.35, -s * 1.42, s * 2.7, s * 2.84, s * 0.6); c.fillStyle = '#f7f4fb'; c.fill(); c.save(); c.clip(); c.fillStyle = '#e5504a'; c.fillRect(-s * 1.4, -s * 1.45, s * 2.8, s * 0.92); c.restore(); label(c, env, new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d), 0, -s * 0.96, s * 0.56, 660, '#ffffff', 'center', s * 2.4); label(c, env, String(d.getDate()), 0, s * 0.42, s * 1.4, 620, '#221d2b', 'center'); c.restore();
    const th = s * 0.98 + k.text.h + s * 0.82, top = (H - th) / 2; head(x, top + s * 0.36); c.fillStyle = '#ff7d72'; k.text.draw(c, rtl ? pad : x, top + s * 0.98, W - pad - x, t, '#ffffff'); const a = still ? 1 : smooth((e - 0.2) / 0.25); c.save(); c.globalAlpha *= a; const y = top + th - s * 0.32; c.fillStyle = '#ff7d72'; c.beginPath(); c.arc(X(x + s * 0.18), y, s * 0.16, 0, 7); c.fill(); label(c, env, `${clockText(d)} – ${clockText(new Date(+d + 1800000))}`, X(x + s * 0.55), y, s * 0.58, 480, dim, al); c.restore();
    void f;
  }
  private art(c: Ctx, x: number, y: number, z: number, r: number) { const sw = this.env.colors.swatches, a = sw[0] ?? '#7a4ac0', b = sw[1] ?? sw[0] ?? '#f0a8c8', g = c.createLinearGradient(x, y, x + z, y + z); g.addColorStop(0, a); g.addColorStop(1, b); rr(c, x, y, z, z, r); c.fillStyle = g; c.fill(); c.save(); c.clip(); c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(x + z * 0.72, y + z * 0.3, z * 0.3, 0, 7); c.fill(); c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.arc(x + z * 0.24, y + z * 0.96, z * 0.52, 0, 7); c.fill(); c.restore(); }

  /** 0 = nothing to show, clock centred; 1 = notifications on the right, clock moved aside. */
  private company(f: Frame) { const L = this.song?.lines; if (!L?.length) return 0; const n = f.cur.line, cur = L[n], next = L[n + 1]?.start ?? Infinity, stay = !cur ? 0 : next - cur.end > 9 ? 1 - inOutCubic((f.t - cur.end - 8) / 1.6) : 1; return Math.max(stay, inOutCubic((f.t - next + 0.85) / 0.85)); }
  private lockscreen(c: Ctx, f: Frame) {
    const { env } = this, { w, h } = env, d = new Date(), time = clockFace(d), date = dateText(d), key = time + date, cx = this.wide ? lerp(w / 2, (this.x0 + w * 0.02) / 2, this.company(f)) : w / 2, size = this.wide ? Math.min(h * 0.25, (this.x0 - w * 0.05) * 0.36) : Math.min(h * 0.125, w * 0.25), song = this.song;
    if (this.clock?.key !== key) { const cw = this.wide ? this.x0 : w, ch = size * 1.75; this.clock = { key, w: cw, h: ch, cv: sprite(env, cw, ch, g => { g.fillStyle = 'rgba(232,226,250,.8)'; const z = size * 0.17; lock(g, cw / 2, size * 0.08, size * 0.075); label(g, env, date, cw / 2, size * 0.4, z, 540, 'rgba(238,233,252,.86)', 'center', cw * 0.9); const q = shape(time, fontCss(env, size, 560), size), k = Math.min(1, (cw * 0.94) / q.w); g.save(); g.translate(cw / 2, size * 1.36); g.scale(k, k); const gr = g.createLinearGradient(0, -size * 0.75, 0, size * 0.05); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, 'rgba(206,196,240,.78)'); g.fillStyle = gr; drawWord(g, q, -q.w / 2, 0); g.restore(); }) }; }
    const dr = env.reduceMotion || env.preview ? 0 : 1, ox = Math.sin(f.now / 41) * this.s * 0.12 * dr, oy = Math.sin(f.now / 57 + 1) * this.s * 0.12 * dr, top = this.wide ? h * (song ? 0.45 : 0.5) - this.clock.h * 0.62 : h * 0.045, k = this.clock; c.drawImage(k.cv, cx - k.w / 2 + ox, top + oy, k.cv.width / env.dpr, k.cv.height / env.dpr);
    // What is playing, under the clock: cover tile, title, artist, live bars, progress.
    if (!song || !song.lines.length || env.preview) return; const s = Math.min(this.s, (this.wide ? this.x0 - w * 0.07 : w * 0.7) / 12.5), H = s * 2.9, W = Math.min(s * 12.5, this.wide ? this.x0 - w * 0.07 : w * 0.7), x = cx - W / 2 + ox, y = this.wide ? top + k.h + s * 0.75 + oy : top + k.h + s * 0.15 + oy; if (!this.wide && y + H > this.anchor - s * 3.5 * 4) return; const z = s * 1.95, bars = 5, bw = s * 0.15, bx = x + W - s * 0.75 - bars * bw * 1.9;
    c.save(); c.translate(x, y); this.glass(c, W, H, x, y, f.now, 0); this.art(c, s * 0.48, s * 0.38, z, s * 0.42); const tx = s * 0.48 + z + s * 0.55, tw = bx - x - tx - s * 0.3; label(c, env, song.title, tx, s * 0.96, s * 0.7, 620, '#ffffff', 'left', tw); label(c, env, song.artist, tx, s * 1.74, s * 0.58, 460, 'rgba(236,232,248,.66)', 'left', tw); const pp = clamp(f.t / Math.max(1, song.duration)); c.restore();
    for (let i = 0; i < bars; i++) { const b = f.beat.bands[[2, 9, 5, 15, 11][i]] ?? 0, bh = s * (0.18 + 1.05 * clamp(b * 1.1)); rr(c, bx + i * bw * 1.9, y + s * 1.35 - bh / 2, bw, bh, bw); c.fillStyle = 'rgba(255,255,255,.88)'; c.fill(); }
    rr(c, x + s * 0.75, y + H - s * 0.27, W - s * 1.5, s * 0.075, s); c.fillStyle = 'rgba(255,255,255,.16)'; c.fill(); rr(c, x + s * 0.75, y + H - s * 0.27, Math.max(s * 0.075, (W - s * 1.5) * pp), s * 0.075, s); c.fillStyle = 'rgba(255,255,255,.8)'; c.fill();
  }

  frame(f: Frame) {
    const { c, env, s, song } = this, { t } = f, dpr = env.dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, env.w, env.h); this.lockscreen(c, f); if (!song || !song.lines.length) return;
    const L = song.lines; let n = f.cur.line; if (n + 1 < L.length && L[n + 1].start - ENTER <= t) n++; if (n + 1 < L.length && L[n + 1].start - t < 1.2) this.card(n + 1); if (n < 0) return;
    const gap = s * 0.42, peek = s * 0.46, dt = 1 / 60, rest = (i: number) => (L[i + 1]?.start ?? Infinity) - L[i].end;
    // In a pause everything folds into one stack and stays folded; when the pause is long the stack fades out. The clock stays.
    const fold = rest(n) > 4.2 ? smooth((t - L[n].end - 2.2) / 0.9) : 0, gone = rest(n) > 9 ? smooth((t - L[n].end - 7) / 2.5) : 0; let shut = -1, dead = -1; for (let i = Math.max(0, n - 10); i < n; i++) { if (rest(i) > 4.2) shut = i; if (rest(i) > 9) dead = i; }
    const fits = (m: number) => { let y = this.anchor - this.card(m).h, k = 0; for (let i = m - 1; i >= 0; i--) { y -= gap + this.card(i).h; if (y < this.limit) break; k++; } return k; }, f1 = fits(n), f0 = n > 0 ? fits(n - 1) : 0;
    interface Row { i: number; top: number; h: number; sc: number; a: number; d: number }
    // Chain from the newest upward: each card sits above the one below it, or slides behind it once there is no room left.
    const lay = (tt: number, i0: number) => {
      const rows: Row[] = [], Sn = this.S(tt - this.card(n).enter); let bottom = this.anchor, prev: Row | null = null;
      for (let i = n; i >= i0; i--) {
        const k = this.card(i), a: number = !prev ? 0 : i < shut ? 1 : Math.max(clamp(lerp(clamp(n - 1 - i - f0), clamp(n - i - f1), clamp(Sn))), fold); let top = bottom - k.h, h = k.h, sc = 1, d = 0;
        if (prev) { top = lerp(top, prev.top - peek * 0.8 ** prev.d, a); h = lerp(h, prev.h, a); sc = prev.sc * lerp(1, 0.945, a); d = prev.d + a; } if (d > 3.2) break;
        prev = { i, top, h, sc, a, d }; rows.push(prev); bottom = i === n ? this.anchor - (k.h + gap) * Sn : top - gap; if (bottom < -s) break;
      }
      return rows;
    };
    const rows = lay(t, Math.max(0, n - 9)), old = n > 0 ? lay(t - dt, Math.max(0, n - 1)) : [], v = rows.length > 1 && old.length > 1 ? rows[1].top - old[1].top : 0;
    c.globalAlpha = 1;
    for (let q = rows.length - 1; q >= 0; q--) {
      const r = rows[q], k = this.card(r.i), isNew = r.i === n, front = rows[q - 1]; if (r.i <= dead) continue; let a = (1 - gone) * (isNew ? 1 : lerp(1, 0.88, clamp(this.S(t - this.card(n).enter)))) * clamp(3.2 - r.d) * (r.d > 0.01 ? lerp(1, 0.72, clamp(r.d)) : 1); if (a <= 0.004) continue; a *= smooth((r.top + r.h * 0.6) / (s * 2.2)); if (a <= 0.004) continue;
      const W = this.W, ce = 1 - clamp(r.a * 1.7) * (front ? 1 : 0), e = t - k.enter, still = env.reduceMotion;
      if (isNew) {
        const sp = still ? 1 : spring(e, 330, 25), op = still ? smooth((e - 0.14) / 0.2) : smooth(e / 0.1), z = 0.84 + 0.16 * sp, y = r.top + (1 - sp) * s * 4.2, bp = still || env.preview ? 0 : s * 0.15 * (1 - prog(e, 0.01, 0.14)) * dpr; c.save(); c.globalAlpha = a * op; c.translate(this.x0 + W / 2, y + r.h / 2); c.scale(z * r.sc, z * r.sc); c.translate(-W / 2, -r.h / 2);
        const g = still ? 0 : prog(e, 0.02, 0.55); if (g > 0 && g < 1) { const d = s * 0.85 * outCubic(g); c.strokeStyle = `rgba(226,210,255,${0.5 * (1 - g) ** 1.5})`; c.lineWidth = Math.max(0.8, s * 0.05); rr(c, -d, -d, W + 2 * d, r.h + 2 * d, s * 1.15 + d); c.stroke(); }
        const lift = 0.22 * (1 - fold) + (still ? 0 : 0.78 * Math.exp(-Math.max(0, e) * 2.2));
        if (bp > 0.5) { const m = s, w = Math.ceil((W + 2 * m) * dpr), h = Math.ceil((r.h + 2 * m) * dpr); this.rough(k, t, f, r.h, this.x0, y, lift, 1); c.filter = `blur(${(Math.ceil(bp * 2) / 2).toFixed(1)}px)`; c.drawImage(this.scratch, 0, 0, w, h, -m, -m, w / dpr, h / dpr); c.filter = 'none'; }
        else { this.glass(c, W, r.h, this.x0, y, f.now, lift); if (t > k.done && k.form !== 'weather') this.content(c, k, t, f, a * op); else this.inside(c, k, t, f); }
        c.restore(); continue;
      }
      const taps = r.a > 0.02 || still ? 1 : Math.min(7, 1 + Math.round((Math.abs(v) * dpr) / 2.6)), X = this.x0 + (W * (1 - r.sc)) / 2;
      if (taps > 1) { const m = s, w = Math.ceil((W + 2 * m) * dpr), h = Math.ceil((r.h + 2 * m) * dpr); this.rough(k, t, f, r.h, X, r.top, 0, ce); c.globalCompositeOperation = 'lighter'; c.globalAlpha = a / taps; for (let i = 0; i < taps; i++) c.drawImage(this.scratch, 0, 0, w, h, X - m, r.top - m - v * 1.1 * (i / (taps - 1) - 0.5), w / dpr, h / dpr); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; continue; }
      c.save(); c.globalAlpha = a;
      // Cut out the pane in front, so the glass there stays clean.
      if (r.a > 0.01 && front) { c.beginPath(); c.rect(0, -env.h, env.w, env.h * 3); c.roundRect(this.x0 + (W * (1 - front.sc)) / 2, front.top, W * front.sc, front.h * front.sc, Math.min(s * 1.15, front.h / 2) * front.sc); c.clip('evenodd'); }
      c.translate(X, Math.round(r.top * dpr) / dpr); c.scale(r.sc, r.sc);
      this.glass(c, W, r.h, X, r.top, f.now, 0); if (ce > 0.02) { c.globalAlpha = a * ce; if (t > k.done) this.content(c, k, t, f, a * ce); else this.inside(c, k, t, f); } c.restore();
    }
    c.globalAlpha = 1;
  }
  /** Settled card contents come from a cached picture. */
  private content(c: Ctx, k: Card, t: number, f: Frame, a: number) { const m = this.ago(k, t); if (!k.sp || k.age !== m) { k.sp = sprite(this.env, this.W, k.h, g => this.inside(g, k, t, f)); k.age = m; } c.globalAlpha = a; c.drawImage(k.sp, 0, 0, k.sp.width / this.env.dpr, k.sp.height / this.env.dpr); }
  private rough(k: Card, t: number, f: Frame, H: number, sx: number, sy: number, lift: number, ce: number) { const { s, env, sc } = this, m = s, w = Math.ceil((this.W + 2 * m) * env.dpr), h = Math.ceil((H + 2 * m) * env.dpr); if (this.scratch.width < w || this.scratch.height < h) { this.scratch.width = Math.max(w, this.scratch.width); this.scratch.height = Math.max(h, this.scratch.height); } sc.setTransform(1, 0, 0, 1, 0, 0); sc.globalAlpha = 1; sc.clearRect(0, 0, w + 2, h + 2); sc.setTransform(env.dpr, 0, 0, env.dpr, m * env.dpr, m * env.dpr); this.glass(sc, this.W, H, sx, sy, f.now, lift); sc.globalAlpha = ce; if (t > k.done) this.content(sc, k, t, f, ce); else this.inside(sc, k, t, f); sc.globalAlpha = 1; }
  destroy() { this.cards.clear(); this.clock = null; this.cv.remove(); this.scratch.width = this.scratch.height = 1; }
}
let cf: Intl.DateTimeFormat | null = null, hf: Intl.DateTimeFormat | null = null, nw = '';
const clockText = (d: Date) => (cf ??= new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })).format(d).replace(/\u202f/g, ' ');
/** The same without am/pm, in any language. */
const clockFace = (d: Date) => { clockText(d); return cf!.formatToParts(d).filter(p => p.type !== 'dayPeriod').map(p => p.value).join('').replace(/[\u200e\u200f\u061c]/g, '').trim(); };
const hourText = (h: number) => (hf ??= new Intl.DateTimeFormat(undefined, { hour: 'numeric' })).format(new Date(2024, 0, 1, h)).replace(/\u202f/g, ' ');
const nowWord = () => (nw ||= new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(0, 'second'));
function lock(c: Ctx, x: number, y: number, z: number) { c.save(); c.translate(x, y); rr(c, -z * 0.72, -z * 0.12, z * 1.44, z * 1.12, z * 0.26); c.fill(); c.strokeStyle = c.fillStyle; c.lineWidth = z * 0.24; c.beginPath(); c.arc(0, -z * 0.3, z * 0.44, Math.PI, 0); c.lineTo(z * 0.44, 0); c.moveTo(-z * 0.44, -z * 0.3); c.lineTo(-z * 0.44, 0); c.stroke(); c.restore(); }
export default { create: (h, e) => new Notifications(h, e) } satisfies ThemeModule;
