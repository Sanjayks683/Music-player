/** The song as a run of payments. Each line pays in or out; the note is the lyric, the amount counts up while it is sung. */
import type { Env, Frame, Line, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { fitCanvas, makeCanvas, type Ctx } from '../../core/layout';
import { clamp, inOutCubic, lerp, outCubic, prog, rng, smooth, spring } from '../../core/anim';
import { LineText, label, rr, sprite, timeText } from '../messages/kit';
import { Money } from './cash';

const MINT = '#4fe392', ENTER = 0.12;
const PEOPLE = ['Maya', 'Theo', 'Arjun', 'Lena', 'Kofi', 'Noor', 'Mateo', 'Yuki', 'Priya', 'Elif', 'Sam', 'Ines', 'Ravi', 'Mina', 'Omar', 'Zoe', 'Hana', 'Leo'];
const SKIN: [string, string][] = [['#e88a5a', '#b5503a'], ['#e2b04a', '#a8742a'], ['#5aa6c8', '#2f6a94'], ['#c77aa0', '#8a4170'], ['#7f9a58', '#4c6a34'], ['#8a86c9', '#56529a'], ['#4fb0a0', '#23776c']];
interface Pay { sent: boolean; who: number; amount: number; /** balance before this payment */ before: number }
interface Card { line: Line; text: LineText; p: Pay; full: number; slim: number; W: number; slimW: number; enter: number; paid: number; time: string; sp: OffscreenCanvas | null }

class MoneyTheme implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private pays: Pay[] = []; private cards = new Map<number, Card>(); private cash = new Money();
  private s = 38; private col = 800; private x0 = 0; private anchor = 780; private top = 220; private fade: CanvasGradient | null = null; private ys: number[] = []; private scratch = new OffscreenCanvas(8, 8); private sc = this.scratch.getContext('2d')!;
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) {
    this.song = s; this.cards.clear(); this.pays = []; if (!s) return; const R = rng('$' + s.title + s.artist), m = this.cash;
    let bal = m.nice(640 + R() * 1400), sent = R() < 0.5, left = 1, who = Math.floor(R() * PEOPLE.length);
    for (const l of s.lines) {
      if (left-- <= 0) { sent = !sent; left = R() < 0.3 ? 1 : 0; who = (who + 1 + Math.floor(R() * (PEOPLE.length - 2))) % PEOPLE.length; }
      let amount = m.nice(4 + R() ** 2 * 190 + l.words.length * 3.1); if (sent && bal - amount < 40 * m.unit) sent = false;
      this.pays.push({ sent, who, amount, before: bal }); bal += sent ? -amount : amount;
    }
  }
  restyle() {
    const { env } = this, { w, h } = env; fitCanvas(this.cv, env); this.cards.clear(); this.s = Math.min(w * 0.0415, h * 0.0415) * env.scale * (env.preview ? 1.32 : 1); this.col = Math.min(w * 0.92, this.s * 23.5); this.x0 = (w - this.col) / 2; this.anchor = h * 0.93; this.top = env.preview ? h * 0.05 : Math.min(h * 0.075, w * 0.1) + this.s * 2.9;
    const g = this.c.createLinearGradient(0, this.top - this.s * 0.5, 0, this.top + this.s * 2.4); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.3, 'rgba(0,0,0,.86)'); g.addColorStop(1, 'rgba(0,0,0,0)'); this.fade = g;
  }
  private card(i: number): Card {
    let k = this.cards.get(i); if (k) return k; const { s, env } = this, line = this.song!.lines[i], p = this.pays[i], W = Math.min(this.col * 0.87, s * 20), inner = W - s * (0.85 * 2 + 2.75), text = new LineText(env, line, s * 1.02, inner, { weight: 480, pitch: 1.27 });
    const amt = this.cash.draw(null, env, p.amount, 0, 0, s * 0.74, 620, '#fff', '+');
    k = { line, text, p, W, full: s * (0.75 + 0.95 + 2.75 + 0.2 + 1.3 + 0.55) + text.h, slim: s * (0.5 + 0.98 + 0.52) + text.h, slimW: Math.min(W, Math.max(text.w * 1.02, amt + s * 2.6) + s * (0.85 * 2 + 2.75)), enter: line.start - ENTER, paid: line.end + 0.12, time: timeText(), sp: null };
    this.cards.set(i, k); if (this.cards.size > 40) for (const q of this.cards.keys()) if (Math.abs(q - i) > 20) this.cards.delete(q); return k;
  }
  private S(x: number) { return this.env.reduceMotion ? smooth(x / 0.3) : spring(x, 210, 25); }

  /** Round badge that spins while pending, then fills and ticks. */
  private badge(c: Ctx, x: number, y: number, r: number, t: number, paid: number, sent: boolean) {
    const e = t - paid, still = this.env.reduceMotion; c.lineCap = 'round'; c.lineJoin = 'round';
    if (e < 0.2) { c.strokeStyle = sent ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.18)'; c.lineWidth = r * 0.26; c.beginPath(); c.arc(x, y, r * 0.8, 0, 7); c.stroke(); const a = still ? 0 : t * 5.4; c.strokeStyle = sent ? '#ffffff' : '#c9d2cc'; c.beginPath(); c.arc(x, y, r * 0.8, a, a + 1.5 + Math.sin(t * 3) * 0.5); c.stroke(); }
    if (e > 0) { const z = still ? 1 : Math.max(0, spring(e, 420, 19)); c.fillStyle = sent ? '#ffffff' : MINT; c.beginPath(); c.arc(x, y, r * z, 0, 7); c.fill(); const d = prog(e, 0.07, 0.27); if (d > 0) { c.strokeStyle = sent ? '#0b7a43' : '#06281a'; c.lineWidth = r * 0.27; const A: [number, number] = [x - r * 0.42, y + r * 0.03], B: [number, number] = [x - r * 0.1, y + r * 0.36], C: [number, number] = [x + r * 0.46, y - r * 0.34], q = d * 1.45; c.beginPath(); c.moveTo(...A); c.lineTo(lerp(A[0], B[0], Math.min(1, q / 0.45)), lerp(A[1], B[1], Math.min(1, q / 0.45))); if (q > 0.45) c.lineTo(lerp(B[0], C[0], Math.min(1, q - 0.45)), lerp(B[1], C[1], Math.min(1, q - 0.45))); c.stroke(); } }
  }
  private avatar(c: Ctx, who: number, x: number, y: number, r: number) {
    const [a, b] = SKIN[(who * 5 + 2) % SKIN.length], g = c.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); const n = PEOPLE[who]; label(c, this.env, n.slice(0, 1) + 'RSTKLMBN'[who % 8], x, y, r * 0.82, 680, 'rgba(255,255,255,.96)', 'center');
  }
  /** Card with its bottom-left corner at 0,0. `q` 0 = full, 1 = folded into a ledger row. */
  private paint(c: Ctx, k: Card, t: number, W: number, H: number, q: number) {
    const { s, env } = this, { p } = k, r = s * 1.18, rtl = k.line.rtl, sent = p.sent, still = env.reduceMotion, ga = c.globalAlpha;
    const bg = c.createLinearGradient(0, -H, W * 0.35, 0); if (sent) { bg.addColorStop(0, '#12965a'); bg.addColorStop(1, '#0a6f40'); } else { bg.addColorStop(0, '#1c221f'); bg.addColorStop(1, '#141917'); }
    rr(c, 0, -H, W, H, r); c.fillStyle = bg; c.fill(); const lw = Math.max(1, s * 0.03), rim = c.createLinearGradient(0, -H, 0, 0); rim.addColorStop(0, sent ? 'rgba(255,255,255,.3)' : 'rgba(210,255,230,.17)'); rim.addColorStop(0.5, sent ? 'rgba(255,255,255,.06)' : 'rgba(210,255,230,.05)'); rim.addColorStop(1, 'rgba(255,255,255,.03)'); rr(c, lw / 2, -H + lw / 2, W - lw, H - lw, r - lw / 2); c.strokeStyle = rim; c.lineWidth = lw; c.stroke();
    // A glint runs over the card when the payment lands.
    const gl = (t - k.paid) / 0.7; if (gl > 0 && gl < 1 && !still && q < 0.5) { c.save(); rr(c, 0, -H, W, H, r); c.clip(); const x = lerp(-W * 0.35, W * 1.2, outCubic(gl)), g = c.createLinearGradient(x, 0, x + W * 0.3, -H * 0.12); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(220,255,235,${(sent ? 0.2 : 0.12) * (1 - gl)})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, -H, W, H); c.restore(); }
    const pad = s * 0.85, ar = s * lerp(1.08, 0.98, q), ax = rtl ? W - pad - s * 1.08 : pad + s * 1.08, ay = -H + lerp(s * 0.8 + ar, s * 0.55 + ar, q); this.avatar(c, p.who, ax, ay, ar);
    const cx = rtl ? pad : pad + s * 2.75, cw = W - pad * 2 - s * 2.75, side = rtl ? cx + cw : cx, al = rtl ? 'right' : 'left', dim = sent ? 'rgba(255,255,255,.72)' : '#8f9a94', name = PEOPLE[p.who];
    if (q < 0.6) { c.globalAlpha = ga * (1 - smooth(q / 0.5)); const y = -H + s * 1.24; label(c, env, sent ? `You paid ${name}` : `${name} paid you`, side, y, s * 0.64, 560, sent ? '#eafff3' : '#dfe6e2', al, cw - s * 3.4); label(c, env, k.time, rtl ? cx : cx + cw, y, s * 0.54, 440, dim, rtl ? 'left' : 'right'); }
    // Amount: hero size while the line is sung, then shrinks up into the row's first line.
    const dur = Math.max(0.5, k.line.end - k.line.start), pr = still ? 1 : prog(t, k.line.start + 0.04, k.line.start + dur * 0.94), val = p.amount * (1 - (1 - pr) ** 2.4), az = s * lerp(2.15, 0.74, q), by = -H + lerp(s * 3.74, s * 1.26, q), sign = sent ? '−' : '+', colr = sent ? '#ffffff' : MINT; c.globalAlpha = ga;
    const cap = cw / Math.max(1, this.cash.draw(null, env, p.amount, 0, 0, s * 2.15, 640, '', sign)), hero = s * 2.15, sz = az * Math.min(1, lerp(cap, 1, q)), zoom = sz / hero, aw = this.cash.draw(null, env, val, 0, 0, hero, 640, '', sign) * zoom, pop = still ? 1 : 1 + 0.05 * Math.sin(prog(t, k.paid, k.paid + 0.3) * Math.PI);
    c.save(); c.translate(rtl ? cx + cw - aw * pop : cx, by); c.scale(pop * zoom, pop * zoom); this.cash.draw(c, env, val, 0, 0, hero, 640, colr, sign); c.restore();
    k.text.draw(c, cx, -H + lerp(s * 4.42, s * 1.5, q), cw, t, '#ffffff');
    // Status: pending ring → tick; once folded a small tick sits next to the amount instead.
    const fy = -s * 1.08, b1 = smooth(1 - q * 2.4), b2 = smooth(q * 2.4 - 1.4);
    if (b1 > 0.01) { c.globalAlpha = ga * b1; this.badge(c, rtl ? cx + cw - s * 0.36 : cx + s * 0.36, fy, s * 0.36, t, k.paid, sent); } if (b2 > 0.01) { c.globalAlpha = ga * b2; this.badge(c, rtl ? cx + cw - aw - s * 0.62 : cx + aw + s * 0.62, -H + s * 1.01, s * 0.27 * lerp(0.6, 1, b2), t, k.paid, sent); } c.globalAlpha = ga;
    if (q < 0.5) { const f = (1 - smooth(q / 0.4)) * ga, e = prog(t, k.paid, k.paid + 0.24), tx = rtl ? cx + cw - s * 1.0 : cx + s * 1.0, dy = still ? 0 : s * 0.42; if (e < 0.5) { c.globalAlpha = f * (1 - e * 2); label(c, env, 'Pending', tx, fy - e * dy, s * 0.62, 520, dim, al); } if (e > 0.35) { c.globalAlpha = f * prog(e, 0.35, 1); label(c, env, 'Completed', tx, fy + (1 - e) * dy, s * 0.62, 600, sent ? '#ffffff' : MINT, al); } c.globalAlpha = ga; }
  }
  private header(c: Ctx, t: number, n: number, a: number) {
    const { env, s } = this, w = env.w, y = this.top - s * 1.55; if (env.preview) return; const z = s * 1.95;
    let v = this.pays[Math.max(0, n - 1)].before; let hit = 0, delta = 0, sent = false;
    for (let i = Math.max(0, n - 1); i <= n; i++) { const p = this.pays[i], k = this.card(i), at = k.paid + (env.reduceMotion ? 0 : 0.42), e = clamp((t - at) / 0.75), to = p.before + (p.sent ? -p.amount : p.amount); if (e > 0) { v = lerp(p.before, to, inOutCubic(e)); if (t - at < 1.7) { hit = t - at; delta = p.amount; sent = p.sent; } } }
    c.globalAlpha = a; label(c, env, 'Balance', w / 2, y - s * 1.42, s * 0.6, 540, '#7d8a83', 'center');
    const bw = this.cash.draw(null, env, v, 0, 0, z, 620, ''), bump = env.reduceMotion ? 0 : Math.sin(clamp(hit / 0.5) * Math.PI) * 0.035; c.save(); c.translate(w / 2, y + z * 0.36); c.scale(1 + bump, 1 + bump); this.cash.draw(c, env, v, -bw / 2, 0, z, 620, '#f3f7f4'); c.restore();
    if (delta && hit > 0) { const o = smooth(hit / 0.16) * (1 - smooth((hit - 1.15) / 0.5)), dz = s * 0.74, dw = this.cash.draw(null, env, delta, 0, 0, dz, 620, '', '+'), dx = w / 2 + bw / 2 + s * 1.15, dy = y + (1 - spring(hit, 300, 22)) * s * 0.7; if (dx + dw + s < w) { c.globalAlpha = a * o; rr(c, dx - s * 0.45, dy - s * 0.62, dw + s * 0.9, s * 1.24, s * 0.62); c.fillStyle = sent ? 'rgba(255,255,255,.1)' : 'rgba(79,227,146,.16)'; c.fill(); this.cash.draw(c, env, delta, dx, dy + dz * 0.36, dz, 620, sent ? '#dfe6e2' : MINT, sent ? '−' : '+'); } }
    c.globalAlpha = 1;
  }
  /** Bright grains travelling between the card and the balance when money moves. */
  private stream(c: Ctx, k: Card, t: number, x: number, y: number, seed: number) {
    const e = t - k.paid; if (e < 0 || e > 1 || this.env.reduceMotion || this.env.preview) return; const { env, s } = this, R = rng(seed + 11), bx = env.w / 2, by = this.top - s * 1.5, n = 16;
    for (let i = 0; i < n; i++) { const d = i * 0.016 + R() * 0.05, p = clamp((e - d) / 0.52), sx = (R() - 0.5) * s * 4, bend = (R() - 0.5) * s * 7 + (x < bx ? -1 : 1) * s * 3; if (p <= 0 || p >= 1) continue; const q = inOutCubic(k.p.sent ? 1 - p : p), X = (1 - q) ** 2 * x + 2 * q * (1 - q) * ((x + bx) / 2 + bend) + q * q * (bx + sx * 0.6), Y = (1 - q) ** 2 * y + 2 * q * (1 - q) * lerp(y, by, 0.55) + q * q * by, a = Math.sin(p * Math.PI) ** 0.6; c.globalAlpha = a; c.fillStyle = i % 3 ? MINT : '#eafff3'; c.beginPath(); c.arc(X, Y, s * (0.05 + R() * 0.07), 0, 7); c.fill(); }
    c.globalAlpha = 1;
  }
  private pause(i: number): { on: number; off: number } | null { const L = this.song!.lines, next = L[i + 1], from = i < 0 ? Math.max(0, L[0].start - 40) : L[i].end + 1.1, off = next ? next.start - ENTER : Infinity; return off - from > (i < 0 ? 0.3 : 1.4) ? { on: from, off } : null; }
  /** Outline of the next payment while nobody sings. */
  private ghost(c: Ctx, t: number, k: number, out: number, sent: boolean) {
    const { s, env } = this, W = s * 11.5, H = s * 3.3, x = sent ? this.x0 + this.col - W : this.x0, y = this.anchor, z = env.reduceMotion ? 1 : lerp(0.72, 1, k); c.save(); c.globalAlpha = clamp(k * 1.4) * out; c.translate(x + W / 2, y - H / 2); c.scale(z, z); c.translate(-W / 2, H / 2);
    rr(c, 0, -H, W, H, s * 1.18); c.fillStyle = 'rgba(150,200,172,.045)'; c.fill(); c.setLineDash([s * 0.24, s * 0.2]); c.lineDashOffset = env.reduceMotion ? 0 : -t * s * 0.5; c.strokeStyle = 'rgba(150,220,180,.26)'; c.lineWidth = Math.max(1, s * 0.04); c.stroke(); c.setLineDash([]);
    const br = env.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.4), sh = env.reduceMotion ? -9 : ((t * 0.55) % 1.6) * W * 1.1 - W * 0.3, g = c.createLinearGradient(sh, 0, sh + W * 0.32, 0); g.addColorStop(0, 'rgba(160,214,184,.13)'); g.addColorStop(0.5, 'rgba(200,255,226,.36)'); g.addColorStop(1, 'rgba(160,214,184,.13)'); c.fillStyle = g;
    c.beginPath(); c.arc(s * 1.8, -H / 2, s * (0.86 + 0.06 * br), 0, 7); c.fill(); rr(c, s * 3.4, -H / 2 - s * 0.72, s * 3.2, s * 0.44, s); c.fill(); rr(c, s * 3.4, -H / 2 + s * 0.16, s * 6.6, s * 0.56, s); c.fill(); c.restore();
  }

  frame(f: Frame) {
    const { c, env, s, song } = this, { t } = f, dpr = env.dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, env.w, env.h); if (!song || !song.lines.length) return;
    const L = song.lines; let n = f.cur.line; if (n + 1 < L.length && L[n + 1].start - ENTER <= t) n++; if (n + 1 < L.length && L[n + 1].start - t < 1.2) this.card(n + 1);
    const after = this.pause(n), before = n >= 0 ? this.pause(n - 1) : null, gh = s * 3.3 + s * 0.5, gap = s * 0.42, dtB = 1 / 60, ys = this.ys;
    // Height of card i: full while newest, folding as the next one arrives.
    const fold = (i: number, tt: number) => (i === n ? 0 : i === n - 1 ? this.S(tt - this.card(n).enter) : 1), high = (i: number, tt: number) => { const k = this.card(i); return lerp(k.full, k.slim, fold(i, tt)); };
    const place = (tt: number, out: number[] | null) => { let y = this.anchor - (after ? gh * this.S(tt - after.on) : 0), i = n; if (n >= 0) { const over = this.card(n).full - (this.anchor - this.top - s); if (over > 0) y += Math.min(over, env.h * 0.06); } for (; i >= 0; i--) { if (out) out[i] = y; if (y < this.top - s) break; const k = this.card(i), adv = high(i, tt) + gap; y -= adv * this.S(tt - k.enter); if (i === n && before) y -= gh * (1 - this.S(tt - k.enter)) * clamp((before.off - before.on) / 0.3); } return { y, first: Math.max(0, i) }; };
    const now = place(t, ys), v = n > 0 ? ys[n - 1] - (() => { const o: number[] = []; place(t - dtB, o); return o[n - 1] ?? ys[n - 1]; })() : 0;
    const idle = n < 0 ? 0 : t - Math.max(L[n].end, L[n].start + 1), dim = (x: number) => 1 - 0.6 * smooth((x - 3) / 3) - 0.4 * smooth((x - 9) / 4), prev = n > 0 ? L[n].start - L[n - 1].end : 0, base = dim(idle), wake = n < 0 ? 1 : lerp(dim(prev), 1, smooth((t - this.card(n).enter) / 0.35));
    for (let i = now.first; i < n; i++) { const a = Math.min(base, wake); if (a < 0.004) break; const y = ys[i], q = clamp(fold(i, t), 0, 1.02), k = this.card(i), W = lerp(k.W, k.slimW, clamp(q)), H = high(i, t), x = k.p.sent ? this.x0 + this.col - W : this.x0; if (y < this.top - s) continue; this.older(c, k, t, x, y, W, H, q, i < n - 1 || t > this.card(n).enter + 0.7, v, a); }
    if (n >= 0 && base > 0.004) {
      const k = this.card(n), e = t - k.enter, W = k.W, H = k.full, x = k.p.sent ? this.x0 + this.col - W : this.x0, y = ys[n], still = env.reduceMotion;
      if (base < 1 && t > k.paid + 1) this.older(c, k, t, x, y, W, H, 0, false, 0, base);
      else {
        c.save(); const sp = still ? 1 : spring(e, 420, 31), dir = k.p.sent ? 1 : -1, rot = still ? 0 : dir * 4.5 * (1 - spring(e, 180, 13)); c.globalAlpha = still ? smooth((e - 0.14) / 0.2) : smooth(e / 0.09); c.translate(x + W / 2 + dir * W * 0.3, y - H / 2 + (1 - sp) * s * 3.4); c.rotate((rot * Math.PI) / 180); const z = 0.62 + 0.38 * sp; c.scale(z, z); c.translate(-W / 2 - dir * W * 0.3, H / 2);
        const ring = (q: number, a: number, col: string) => { if (q <= 0 || q >= 1 || still) return; const d = s * 0.95 * outCubic(q); c.strokeStyle = col + Math.round(255 * a * (1 - q) ** 1.5).toString(16).padStart(2, '0'); c.lineWidth = Math.max(0.8, s * 0.05); rr(c, -d, -H - d, W + 2 * d, H + 2 * d, s * 1.18 + d); c.stroke(); };
        ring((e - 0.03) / 0.46, 0.5, k.p.sent ? '#2fbf78' : '#c8d6cd'); ring((t - k.paid) / 0.6, 0.95, MINT);
        const bp = still || env.preview ? 0 : s * 0.15 * (1 - prog(e, 0.01, 0.14)) * dpr; if (bp > 0.5) { const m = s, r = this.rough(k, t, W, H, 0); c.filter = `blur(${(Math.ceil(bp * 2) / 2).toFixed(1)}px)`; c.drawImage(r, 0, 0, Math.ceil((W + 2 * m) * dpr), Math.ceil((H + 2 * m) * dpr), -m, -H - m, Math.ceil((W + 2 * m) * dpr) / dpr, Math.ceil((H + 2 * m) * dpr) / dpr); c.filter = 'none'; } else this.paint(c, k, t, W, H, 0);
        c.restore();
      }
    }
    if (after) { const k = env.reduceMotion ? smooth((t - after.on) / 0.3) : spring(t - after.on, 300, 25), last = n + 1 >= L.length; if (k > 0) this.ghost(c, t, k, last ? 1 - 0.6 * smooth((t - after.on - 8) / 6) : 1, last ? !this.pays[n].sent : this.pays[n + 1].sent); }
    if (before && n >= 0 && t - before.off < 0.16) this.ghost(c, t, 1, 1 - clamp((t - before.off) / 0.15), this.pays[n].sent);
    if (this.fade) { c.globalCompositeOperation = 'destination-out'; c.fillStyle = this.fade; c.fillRect(0, 0, env.w, this.top + s * 2.4); c.globalCompositeOperation = 'source-over'; }
    if (n >= 0) { const k = this.card(n); this.stream(c, k, t, k.p.sent ? this.x0 + this.col - k.W * 0.5 : this.x0 + k.W * 0.45, ys[n] - k.full * 0.72, n); if (n > 0) { const p = this.card(n - 1); this.stream(c, p, t, p.p.sent ? this.x0 + this.col - p.W * 0.5 : this.x0 + p.W * 0.45, ys[n - 1] - p.slim * 0.6, n - 1); } }
    this.header(c, t, n, (0.55 + 0.45 * base) * (n < 0 ? smooth(t / 0.5 + 0.3) : 1));
  }
  private rough(k: Card, t: number, W: number, H: number, q: number) { const { s, env, sc } = this, m = s, w = Math.ceil((W + 2 * m) * env.dpr), h = Math.ceil((H + 2 * m) * env.dpr); if (this.scratch.width < w || this.scratch.height < h) { this.scratch.width = Math.max(w, this.scratch.width); this.scratch.height = Math.max(h, this.scratch.height); } sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, w + 2, h + 2); sc.setTransform(env.dpr, 0, 0, env.dpr, m * env.dpr, (H + m) * env.dpr); sc.globalAlpha = 1; this.paint(sc, k, t, W, H, q); return this.scratch; }
  private older(c: Ctx, k: Card, t: number, x: number, y: number, W: number, H: number, q: number, rest: boolean, v: number, a: number) {
    const { env, s } = this, dpr = env.dpr, m = s; rest = rest && t > k.paid + 0.8 && t > k.text.settled; const n = env.reduceMotion ? 1 : Math.min(7, 1 + Math.round((Math.abs(v) * dpr) / 2.6)); let cv: OffscreenCanvas;
    if (rest) cv = k.sp ??= sprite(env, k.slimW + 2 * m, k.slim + 2 * m, g => { g.translate(m, k.slim + m); this.paint(g, k, t, k.slimW, k.slim, 1); }); else if (n < 2 && a >= 1) { c.save(); c.globalAlpha = 1; c.translate(x, y); this.paint(c, k, t, W, H, q); c.restore(); return; } else cv = this.rough(k, t, W, H, q);
    if (rest) { W = k.slimW; H = k.slim; x = k.p.sent ? this.x0 + this.col - W : this.x0; }
    const w = Math.ceil((W + 2 * m) * dpr), h = Math.ceil((H + 2 * m) * dpr), X = Math.round((x - m) * dpr) / dpr, sn = (yy: number) => (Math.abs(v) < 0.04 ? Math.round((yy - H - m) * dpr) / dpr : yy - H - m);
    if (n < 2) { c.globalAlpha = a; c.drawImage(cv, 0, 0, w, h, X, sn(y), w / dpr, h / dpr); } else { c.globalCompositeOperation = 'lighter'; c.globalAlpha = a / n; for (let i = 0; i < n; i++) c.drawImage(cv, 0, 0, w, h, X, sn(y - v * 1.1 * (i / (n - 1) - 0.5)), w / dpr, h / dpr); c.globalCompositeOperation = 'source-over'; } c.globalAlpha = 1;
  }
  destroy() { this.cards.clear(); this.cv.remove(); this.scratch.width = this.scratch.height = 1; }
}
export default { create: (h, e) => new MoneyTheme(h, e) } satisfies ThemeModule;
