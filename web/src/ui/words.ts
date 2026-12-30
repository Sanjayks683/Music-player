/**
 * The whole song as a list. Tap a line and the music goes there.
 *
 * Costs next to nothing while it runs: nothing is asked "every frame". A timer sleeps until the next line begins, the
 * list is moved once and the way there is played by the compositor, as are the fill of the words and of the gaps.
 */
import './words.css';
import type { Player } from '../app/player';
import { store } from '../app/settings';
import { clamp, rng } from '../core/anim';
import { mix, rgba } from '../core/color';
import { fontById } from '../core/fonts';
import { read } from '../core/meaning';
import { canRomanize, romanize } from '../core/romanize';
import { lineBoost } from '../core/text';
import type { Line, Script, Song } from '../core/types';
import { button, h, icon } from './dom';

/** Instrumental stretches longer than this get a row of their own, in seconds. */
const GAP = 6;
/** Land a moment early, so the first syllable is not cut off. */
const LEAD = 0.2;
/** Where the line being sung rests, as a share of the list's height. */
const THIRD = 0.3;
/** How long a tapped line stays lit while the player is on its way, in ms. */
const PATIENCE = 2200;
/** Following comes back this long after the last touch while the music plays, in ms. */
const RETURN = 7000;

/** Scripts whose words run long: a little smaller, so most lines keep to one row. */
const WIDE = new Set<Script>(['tamil', 'malayalam', 'kannada', 'telugu', 'cyrillic']);

/** A line, or a long stretch without singing. */
export interface Row { start: number; end: number; line: Line | null }
export function rowsOf(song: Song): Row[] {
  const L = song.lines, out: Row[] = [], timed = song.sync === 'word' || song.sync === 'line';
  const gap = (a: number, b: number) => { if (timed && b - a > GAP) out.push({ start: a, end: b, line: null }); };
  // The end of a line is often a guess: let it ring out before the music takes over.
  L.forEach((l, i) => { gap(i ? L[i - 1].end + 0.5 : 0, l.start); out.push({ start: l.start, end: l.end, line: l }); });
  if (L.length) gap(L[L.length - 1].end + 0.5, song.duration); return out;
}
const latest = <T,>(a: T[], v: (x: T) => number, t: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v(a[m]) <= t) lo = m + 1; else hi = m; } return lo - 1; };
/** The latest row that has begun, -1 before the first. */
export const rowAt = (rows: Row[], t: number) => latest(rows, r => r.start, t);

export interface Part { name: string; /** line indexes, inclusive */ from: number; to: number; start: number }
/** Verse, chorus and the rest, but only where a chorus that comes back gives the names a meaning. Otherwise nothing. */
export function partsOf(song: Song): Part[] {
  const L = song.lines; if (song.sync === 'title' || L.length < 8) return [];
  const S: { kind: string; from: number; to: number }[] = [];
  // The reader also cuts long verses into handy pieces. Those are not new verses.
  for (const s of read(song).sections) { const p = S[S.length - 1]; if (p && p.kind === s.kind && L[s.from].start - L[p.to].end < GAP) p.to = s.to; else S.push({ kind: s.kind, from: s.from, to: s.to }); }
  const ch = S.filter(s => s.kind === 'chorus'), verses = S.filter(s => s.kind === 'verse').length; let v = 0;
  // One line that keeps coming back is a refrain, and a song that is nearly all chorus has no parts worth jumping to.
  const long = ch.map(s => s.to - s.from + 1); if (ch.length < 2 || S.length < 3 || S.length > 20 || Math.max(...long) < 2 || long.reduce((a, n) => a + n, 0) > L.length * 0.7) return [];
  return S.map(s => ({ name: { intro: 'Intro', chorus: 'Chorus', bridge: 'Bridge', outro: 'Ending' }[s.kind] ?? (verses > 1 ? `Verse ${++v}` : 'Verse'), from: s.from, to: s.to, start: L[s.from].start }));
}

export interface Touch { x: number; y: number; /** the list was still rolling, or was moved by this finger */ rolled: boolean; /** the row it came down on */ i: number }
/** A finger that moved, or that only stopped the rolling list, did not mean the line under it. */
export const meant = (a: Touch, b: { x: number; y: number }) => !a.rolled && Math.hypot(b.x - a.x, b.y - a.y) < 14;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Latin spelling of a line, or '' where there is none to give. */
export function spelled(l: Line): string { if (!l.words.some(w => canRomanize(w.script))) return ''; const s = l.words.map(w => romanize(w.text, w.script)); return s.every(x => x !== null) ? s.join(' ') : ''; }

interface Item extends Row { el: HTMLElement; tap: HTMLElement; said: HTMLElement | null; gloss: HTMLElement | null; head: HTMLElement | null; top: number; glide: Animation | null }

/** The rolling list of one song. A new song gets a new one. */
class Roll {
  readonly el = h('div', { class: 'wlist' }); readonly items: Item[]; k = -2; follow = true; rolling = false;
  private wall = h('div', { class: 'wall' }); private at = 0; private height = 0; private near = new Set<Item>(); private fills: { a: Animation; from: number; to: number }[] = []; private moving = 0; private ro: ResizeObserver; private still = 0; private hold: { i: number; dy: number } | null = null;
  constructor(readonly song: Song, readonly parts: Part[], private calm: boolean, private on: { pick(i: number): void; byHand(): void }) {
    const s = store.s, f = fontById(s.font), rtl = song.lines.filter(l => l.rtl).length * 2 > song.lines.length, heads = new Map(parts.map(p => [p.from, p.name]));
    this.wall.lang = song.lang || ''; this.wall.dir = rtl ? 'rtl' : 'ltr'; this.wall.style.cssText = `font-family:${f.family.replace(/"/g, "'")};font-weight:${f.weight};--wz:${(s.scale * (song.lines.filter(l => WIDE.has(l.script)).length * 2 > song.lines.length ? 0.88 : 1)).toFixed(3)}`;
    this.items = rowsOf(song).map((r): Item => {
      const l = r.line, tap = h('button', { type: 'button', class: l ? 'wl' : 'wl wgap', 'aria-label': l ? undefined : `Instrumental, ${clock(r.end - r.start)}` });
      const head = l && heads.has(l.i) ? h('div', { class: 'whead' }, heads.get(l.i)!) : null; let said: HTMLElement | null = null, gloss: HTMLElement | null = null;
      if (l) {
        said = h('span', { class: 'wsaid', dir: l.rtl ? 'rtl' : 'ltr', style: `line-height:${(1.2 * lineBoost(l.script)).toFixed(3)}` }, song.sync === 'word' ? l.words.map(w => w.text + (w.space ? ' ' : '')).join('') : l.text);
        const latin = s.sing ? spelled(l) : ''; gloss = h('span', { class: 'wsub wgloss', dir: 'auto' }); tap.append(said, ...(latin ? [h('span', { class: 'wsub', dir: 'ltr' }, latin)] : []), gloss);
      } else tap.append(h('span', { class: 'wbar' }, h('i')), h('span', { class: 'wlong' }, clock(r.end - r.start)));
      return { ...r, el: h('div', { class: 'wrow' }, head, tap), tap, said, gloss, head, top: 0, glide: null };
    });
    this.wall.append(...this.items.map(x => x.el)); this.el.append(this.wall);
    // The list may move on while the finger is down. What counts is the row it came down on.
    const under = (e: Event) => { const b = (e.target as Element).closest('.wl'); return b ? this.items.findIndex(x => x.tap === b) : -1; };
    this.el.addEventListener('pointerdown', e => { this.down = true; clearTimeout(this.later); this.touch = { x: e.clientX, y: e.clientY, rolled: this.rolling, i: under(e) }; }, { passive: true });
    for (const n of ['pointerup', 'pointercancel'] as const) this.el.addEventListener(n, () => { this.down = false; this.later = window.setTimeout(() => { if (this.late && this.follow) this.place(true); this.late = false; }, 60); }, { passive: true });
    this.el.addEventListener('click', e => { const t = e.detail ? this.touch : null, i = t ? t.i : under(e); if (i >= 0 && (!t || meant(t, { x: e.clientX, y: e.clientY }))) this.on.pick(i); });
    // Every scroll that did not come from here was somebody's hand: a finger, a wheel, a key, a screen reader.
    this.el.addEventListener('scroll', () => { const y = this.el.scrollTop; if (this.gone || Math.abs(y - this.at) < 2) return; this.at = y; this.rolling = true; if (this.touch) this.touch.rolled = true; clearTimeout(this.still); this.still = window.setTimeout(() => { this.rolling = false; }, 140); this.keep(); this.on.byHand(); }, { passive: true });
    this.ro = new ResizeObserver(() => this.measure()); this.ro.observe(this.el); this.ro.observe(this.wall);
  }
  private touch: Touch | null = null; private down = false; /** the row changed under a resting finger */ private late = false; private later = 0;

  /** Sizes changed: another width, a late font, a translation that arrived. What is being looked at stays where it is. */
  private measure() {
    this.height = this.el.clientHeight; for (const x of this.items) x.top = x.el.offsetTop + (x.head?.offsetHeight ?? 0); if (!this.height) return;
    if (this.follow) this.place(false); else if (this.hold) { this.el.scrollTop = this.items[this.hold.i].top + this.hold.dy; this.at = this.el.scrollTop; }
  }
  /** Remember the row in the middle of the view, for when sizes change under a reading eye. */
  private keep() { const i = Math.max(0, latest(this.items, x => x.top, this.at + this.height * THIRD)); this.hold = { i, dy: this.at - this.items[i].top }; }
  private mark(from: number, to: number) {
    const next = new Set<Item>(); for (const x of this.items) if (x.top > from - 160 && x.top < to) next.add(x);
    for (const x of this.near) if (!next.has(x)) x.el.classList.remove('near'); for (const x of next) if (!this.near.has(x)) x.el.classList.add('near'); this.near = next;
  }
  /** Bring the current row to its place. The list jumps there at once and the rows then glide in from where they were, each a moment after the one above it (only upwards: the other way they would run into each other). */
  place(glide: boolean) {
    if (!this.height) return; const i = Math.max(0, this.k), x = this.items[i], from = this.at; if (!x) return; const want = Math.max(0, x.top - this.height * THIRD);
    const d0 = want - from; if (Math.abs(d0) < 1) return this.mark(from, from + this.height);
    this.at = want; this.el.scrollTop = want; this.at = this.el.scrollTop; const d = clamp(this.at - from, -this.height * 0.6, this.height * 0.6), lo = this.at - Math.max(0, -d) - 60, hi = this.at + this.height + Math.abs(d);
    this.mark(lo, hi); if (!glide || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const now = performance.now(), busy = now < this.moving; this.moving = now + 1000;
    for (const n of this.near) {
      const rest = busy && n.glide?.playState === 'running' ? parseFloat(getComputedStyle(n.el).translate.split(' ')[1]) || 0 : 0, after = this.items.indexOf(n) - i; n.glide?.cancel();
      n.glide = n.el.animate([{ translate: `0 ${(d + rest).toFixed(1)}px` }, { translate: '0 0' }], { duration: this.calm ? 420 : 720, delay: this.calm || d0 < 0 || d0 > this.height ? 0 : clamp(after * 26, 0, 210), easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
    }
  }
  /** Row `k` is the one now. */
  go(k: number, glide = true) {
    if (k === this.k) return false; const old = this.items[this.k], x = this.items[k], a = Math.max(0, Math.min(k, this.k)), b = Math.max(k, this.k); this.k = k; this.clear();
    this.late = this.follow && this.down; if (this.follow && !this.down) this.place(glide); else this.mark(this.at, this.at + this.height);
    old?.el.classList.remove('now', 'fill'); old?.tap.removeAttribute('aria-current'); for (let i = a; i <= b && i < this.items.length; i++) this.items[i].el.classList.toggle('past', i < k);
    if (x) { x.el.classList.add('now'); x.tap.setAttribute('aria-current', 'true'); this.fill(x); } return true;
  }
  private clear() { for (const f of this.fills) f.a.cancel(); this.fills = []; }
  /** Set up the fill of the row now. It starts a while before its first word, because an animation cannot be told to wait at a time below zero. */
  private fill(x: Item) {
    const from = x.start - 5, run = (el: Element, k: Keyframe[], a: number, b: number) => { const an = el.animate(k, { delay: (a - from) * 1000, duration: Math.max(60, (b - a) * 1000), fill: 'both' }); an.pause(); this.fills.push({ a: an, from, to: b }); };
    if (!x.line) run(x.tap.querySelector('i')!, [{ transform: 'scaleX(0)' }, { transform: 'none' }], x.start, x.end);
    else if (this.song.sync === 'word' && x.line.words.length > 1) {
      if (!x.said!.firstElementChild) x.said!.replaceChildren(...x.line.words.flatMap(w => [h('span', {}, w.text), ...(w.space ? [' '] : [])])); x.el.classList.add('fill');
      x.line.words.forEach((w, i) => run(x.said!.children[i], [{ opacity: 0.4 }, { opacity: 1 }], w.start, Math.max(w.start + 0.12, w.end - 0.03)));
    }
  }
  /** Tie the fill to the music: called when a row begins and whenever the player reports something. */
  align(t: number, playing: boolean, speed: number) {
    for (const f of this.fills) { const at = Math.max(0, (t - f.from) * 1000), run = playing && t < f.to; if (f.a.playState !== (run ? 'running' : 'paused') || Math.abs(+(f.a.currentTime ?? 0) - at) > 120) { f.a.currentTime = at; f.a.playbackRate = speed; if (run) f.a.play(); else f.a.pause(); } }
  }
  say(lines: (string | null)[], on: boolean) {
    for (const x of this.items) { if (!x.line || !x.gloss) continue; const s = on ? (lines[x.line.i] ?? '') : ''; if (x.gloss.textContent === s) continue; x.gloss.textContent = s; if (s && this.near.has(x)) x.gloss.animate([{ opacity: 0 }, {}], 500); }
  }
  private gone = false;
  destroy() { this.gone = true; this.ro.disconnect(); clearTimeout(this.still); clearTimeout(this.later); this.clear(); const e = this.el; e.style.pointerEvents = 'none'; e.animate([{}, { opacity: 0 }], { duration: 200, fill: 'forwards' }); setTimeout(() => e.remove(), 210); }
}

/** While a list rolls, the browser takes the next touch anywhere as "stop" and gives no click. These buttons must work then too. */
const press = (b: HTMLElement, f: () => void) => { let at = -1e3; b.addEventListener('pointerup', e => { if (e.button > 0 || !b.contains(document.elementFromPoint(e.clientX, e.clientY))) return; at = e.timeStamp; f(); }); b.addEventListener('click', e => { if (e.timeStamp - at > 700) f(); }); return b; };

type State = 'idle' | 'loading' | 'none' | 'offline' | 'instrumental' | 'list';

export class WordsSheet {
  readonly el = h('div', { class: 'sheet words', role: 'dialog', 'aria-label': 'All lyrics' });
  private pic = h('div', { class: 'wpic' }); private title = h('div', { class: 'title', dir: 'auto' }); private artist = h('div', { class: 'artist', dir: 'auto' });
  private play = button('Play or pause', [icon('play')], () => this.p.send('toggle'), 'big'); private chips = h('div', { class: 'wchips', role: 'group', 'aria-label': 'Parts of the song' }); private note = h('p', { class: 'wnote' }); private msg = h('div', { class: 'wmsg', role: 'status' });
  private back = press(h('button', { type: 'button', class: 'btn wide wback' }, icon('crosshair-simple'), 'Back to now'), () => this.home()); private told = h('div', { class: 'wtold', role: 'status' });
  private roll: Roll | null = null; private state: State | null = null; private host: HTMLElement | null = null; private aim: { k: number; until: number } | null = null; private part = -1; private off: (() => void)[] = [];
  private next = 0; private returning = 0; private calmT = 0; private leaveT = 0; private tellT = 0; private coverT = 0; private closed = false; private paintedFor: unknown = undefined;
  private readonly lock = document.documentElement.dataset.mode !== 'app';

  constructor(protected p: Player, private onClose: () => void, /** opens a page of the settings, where there are any */ private settings?: (page: string) => void) {
    const top = h('div', { class: 'wsong' }, this.pic, h('div', { class: 'wnames' }, this.title, this.artist), h('div', { class: 'row wctl' }, button('Previous', [icon('rewind')], () => p.send('prev'), 'wside'), this.play, button('Next', [icon('fast-forward')], () => p.send('next'), 'wside')));
    this.el.append(h('div', { class: 'wback0' }), top, this.chips, press(button('Close', [icon('x')], () => {}, 'wclose'), () => this.close()), this.note, this.msg, this.back, this.told);
    // A quick pull down on the top puts the list away.
    let d: { x: number; y: number; t: number } | null = null;
    top.addEventListener('pointerdown', e => { d = (e.target as HTMLElement).closest('button') ? null : { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
    top.addEventListener('pointerup', e => { if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y, dt = e.timeStamp - d.t; d = null; if (dy > 60 && dy > Math.abs(dx) * 1.6 && dt < 500) this.close(); });
    for (const n of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'touchmove'] as const) this.el.addEventListener(n, () => this.touched(), { passive: true });
  }

  open(host: HTMLElement) {
    this.host = host; host.append(this.el); requestAnimationFrame(() => this.el.classList.add('on'));
    const p = this.p, on = (t: EventTarget, n: string, f: () => void) => { t.addEventListener(n, f); this.off.push(() => t.removeEventListener(n, f)); };
    on(p, 'change', () => this.sync()); on(p, 'art', () => this.paint()); on(p, 'colors', () => this.paint()); on(p.gloss, 'change', () => this.gloss()); on(document, 'visibilitychange', () => { this.tick(); this.align(); });
    this.off.push(store.on((_, ch) => { if (['font', 'scale', 'sing', 'reduceMotion'].some(k => ch.has(k as 'font'))) { this.state = null; this.sync(); } else if (ch.has('gloss')) this.gloss(); }));
    this.sync(); this.paint(); this.touched();
    // Once the list covers everything, the stage has nobody to draw for.
    this.coverT = window.setTimeout(() => { p.stage.held = true; p.stage.pause(); host.classList.add('covered'); }, 560);
  }
  close() {
    if (this.closed) return; this.closed = true; for (const t of [this.next, this.returning, this.calmT, this.leaveT, this.tellT, this.coverT]) clearTimeout(t); this.off.forEach(f => f());
    this.host?.classList.remove('covered'); this.p.stage.held = false; if (!document.hidden) this.p.stage.run(); this.el.classList.remove('on'); setTimeout(() => { this.roll?.destroy(); this.el.remove(); }, 320); this.onClose();
  }

  /** Song time, as the lines have it. */
  private get t() { const s = this.p.stage; return s.clock.get() + s.offset; }

  /** Somebody is here. Controls come back; the list stays open. */
  private touched() {
    this.el.classList.remove('calm'); clearTimeout(this.calmT); this.calmT = window.setTimeout(() => this.el.classList.add('calm'), 9000); this.arm(); if (this.returning) this.stray();
  }
  /** Nothing may stand still on the panel for hours: over the lock screen the list leaves after a minute alone, in the app once the music has been paused for a while. */
  private arm() { clearTimeout(this.leaveT); const ms = this.lock ? 60e3 : this.p.media?.playing ? 0 : 180e3; if (ms) this.leaveT = window.setTimeout(() => this.close(), ms); }
  private playing = false;

  private sync() {
    const p = this.p, m = p.media, s = p.song; this.title.textContent = m?.title ?? 'Nothing playing'; this.artist.textContent = m ? m.artist || m.appLabel : ''; this.el.classList.toggle('bare', !m);
    if (!!m?.playing !== this.playing) { this.playing = !!m?.playing; this.play.replaceChildren(icon(this.playing ? 'pause' : 'play')); this.arm(); if (!this.roll?.follow) this.stray(); }
    const st: State = !m ? 'idle' : p.status === 'loading' || p.status === 'idle' || !s ? 'loading' : s.sync === 'title' || !s.lines.length ? (p.status === 'offline' || p.status === 'instrumental' ? p.status : 'none') : 'list';
    if (st !== this.state || (st === 'list' && this.roll?.song !== s)) this.build(st, s);
    this.el.classList.toggle('fixed', !!m && !m.canSeek); this.tick(); this.align();
  }
  private build(st: State, s: Song | null) {
    this.state = st; this.roll?.destroy(); this.roll = null; this.aim = null; this.part = -1; this.browse(false); this.told.classList.remove('on');
    const parts = st === 'list' ? partsOf(s!) : []; this.chips.replaceChildren(...parts.map(q => h('button', { type: 'button', class: 'opt', onclick: () => { const r = this.roll; if (r) this.pick(r.items.findIndex(x => x.line?.i === q.from)); } }, q.name))); this.chips.scrollLeft = 0; this.el.classList.toggle('parts', parts.length > 0);
    this.note.textContent = st === 'list' && s!.sync === 'none' ? 'These lyrics came without times. The times here are estimates, so a tap lands close to the line.' : '';
    this.msg.className = 'wmsg'; this.msg.replaceChildren();
    if (st === 'list') { this.roll = new Roll(s!, parts, store.s.reduceMotion, { pick: i => this.pick(i), byHand: () => this.stray() }); this.el.insertBefore(this.roll.el, this.back); this.gloss(); this.roll.el.animate([{ opacity: 0 }, {}], { duration: 380, easing: 'ease-out' }); return; }
    const say = (a: string, b: string, ...btn: HTMLElement[]) => this.msg.replaceChildren(h('h3', {}, a), ...(b ? [h('p', {}, b)] : []), ...(btn.length ? [h('div', { class: 'row' }, btn)] : []));
    const go = (label: string, f: () => void) => h('button', { type: 'button', class: 'btn wide', onclick: f }, label), find = this.settings ? [go('Find or add lyrics', () => this.settings!('lyrics'))] : [], own = this.settings ? '' : ' You can add some in the app, under Settings, Lyrics and timing.';
    if (st === 'idle') say('Nothing playing', 'Start a song in any music app and its lyrics show up here.');
    else if (st === 'loading') { this.msg.classList.add('late'); say('Looking for lyrics…', ''); }
    else if (st === 'offline') say('Couldn’t reach the lyrics service', 'Check the internet connection, then try again.', go('Try again', () => this.p.retry()), ...find);
    else if (st === 'instrumental') say('An instrumental', `The lyrics service has no words for this one.${own}`, ...find);
    else say('No lyrics found', `The title and artist stand in for them on the stage.${own}`, ...find);
  }

  /** Which row is now. A row just tapped counts at once, while the player is still on its way. */
  private at(t: number) {
    const k = rowAt(this.roll!.items, t), a = this.aim; if (!a) return k; const s = this.roll!.items[a.k].start;
    if (k !== a.k && ((t < s && t > s - 0.8) || performance.now() < a.until)) return a.k; this.aim = null; return k;
  }
  /** Follow the song, then sleep until the next row begins. */
  private tick() {
    clearTimeout(this.next); const r = this.roll, c = this.p.stage.clock; if (!r || this.closed) return; const t = this.t, k = this.at(t);
    if (r.go(k, r.k !== -2)) { this.align(); const line = r.items[k]?.line ?? r.items[k + 1]?.line, i = line ? r.parts.findIndex(q => line.i >= q.from && line.i <= q.to) : -1; if (i !== this.part) this.mark(i); }
    if (document.hidden) return; const n = c.playing ? r.items[rowAt(r.items, t) + 1] : null, waits = c.playing ? [2000, n ? ((n.start - t) / c.speed) * 1000 + 3 : 2000] : [], left = (this.aim?.until ?? 0) - performance.now();
    // A tapped row that the player never reaches loses its light again.
    if (this.aim && left > 0) waits.push(left + 5); if (waits.length) this.next = window.setTimeout(() => this.tick(), Math.max(12, Math.min(...waits)));
  }
  private align() { const c = this.p.stage.clock; this.roll?.align(this.t, c.playing && !document.hidden, c.speed); }
  private mark(i: number) {
    this.chips.children[this.part]?.classList.remove('sel'); this.part = i; const e = this.chips.children[i] as HTMLElement | undefined; if (!e) return; e.classList.add('sel');
    if (this.chips.scrollWidth > this.chips.clientWidth) this.chips.scrollTo({ left: e.offsetLeft - this.chips.clientWidth / 2 + e.offsetWidth / 2, behavior: 'smooth' });
  }

  /** The music goes to a row, and starts if it was paused: whoever taps a line wants to hear it. */
  private pick(i: number) {
    const r = this.roll, p = this.p, m = p.media, x = r?.items[i]; if (!r || !m || !x) return;
    if (!m.canSeek) return this.tell(`${m.appLabel || 'This player'} doesn’t let other apps jump within a song.`);
    this.aim = { k: i, until: performance.now() + PATIENCE }; p.send('haptic'); this.browse(false); r.follow = true;
    // First where, then go: the other way round the old spot would be heard for a moment.
    p.seekTo(Math.max(0, x.start - (x.line ? LEAD : 0))); if (!m.playing) p.send('play');
    if (r.k === i) r.place(true); this.tick(); this.align();
  }

  /** The person moved the list: stop following, and come back when they have been still for a while. A paused song waits. */
  private stray() {
    const r = this.roll; if (!r) return; r.follow = false; this.browse(true); clearTimeout(this.returning); this.returning = this.p.media?.playing ? window.setTimeout(() => this.home(), RETURN) : -1;
  }
  private browse(on: boolean) { this.el.classList.toggle('browse', on); if (!on) { clearTimeout(this.returning); this.returning = 0; } }
  private home() { this.browse(false); if (this.roll) { this.roll.follow = true; this.roll.place(true); } this.tick(); }
  private tell(s: string) { this.told.textContent = s; this.told.classList.add('on'); clearTimeout(this.tellT); this.tellT = window.setTimeout(() => this.told.classList.remove('on'), 3600); }
  private gloss() { this.roll?.say(this.p.gloss.lines, store.s.gloss && this.p.gloss.song === this.roll.song); }

  /** Cover and colours. The back is the cover itself, melted into the dark. */
  private paint() {
    const { img, colors: c } = this.p, s = this.el.style; s.setProperty('--wt', mix(c.text, '#ffffff', 0.3)); s.setProperty('--wb', mix(c.bright, c.text, 0.12)); s.setProperty('--wa', mix(c.accent, c.text, 0.45));
    const key = img ?? c.rimA; if (key === this.paintedFor) return; this.paintedFor = key;
    const swap = (host: Element, e: HTMLElement | null, ms: number) => { const old = [...host.children]; if (e) { host.append(e); if (old.length) e.animate([{ opacity: 0 }, {}], { duration: ms, easing: 'ease' }); } setTimeout(() => old.forEach(o => o.remove()), e ? ms : 0); };
    const cv = (w: number, hh: number) => { const e = h('canvas', { width: w, height: hh }); return [e, e.getContext('2d')!] as const; };
    this.el.classList.toggle('nopic', !img); if (img) { const [e, x] = cv(720, 720), k = Math.min(img.width, img.height); x.drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, 720, 720); swap(this.pic, e, 500); } else swap(this.pic, null, 0);
    const [small, x] = cv(148, 92); x.fillStyle = '#000'; x.fillRect(0, 0, 148, 92);
    if (img) { x.filter = 'blur(13px) saturate(1.3)'; x.drawImage(img, 0, (img.height - img.width * 0.62) / 2, img.width, img.width * 0.62, -20, -20, 188, 132); x.filter = 'none'; } else for (const [k, px, py] of [[c.rimA, 20, 20], [c.rimB, 30, 88]] as const) { const g = x.createRadialGradient(px, py, 0, px, py, 90); g.addColorStop(0, rgba(k, 0.5)); g.addColorStop(1, rgba(k, 0)); x.fillStyle = g; x.fillRect(0, 0, 148, 92); }
    // A pale cover must not turn the page grey: bright backs are toned down until the words stand out.
    const px = x.getImageData(0, 0, 148, 92).data; let sum = 0; for (let i = 0; i < px.length; i += 4) sum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; const mean = sum / (px.length / 4); if (mean > 76) { x.fillStyle = `rgba(0,0,0,${1 - 76 / mean})`; x.fillRect(0, 0, 148, 92); }
    // Dark gradients show steps on this panel. A grain too fine to see hides them.
    const e = h('canvas', { width: 740, height: 460 }), y = e.getContext('2d', { willReadFrequently: true })!; y.imageSmoothingQuality = 'high'; y.drawImage(small, 0, 0, 740, 460); const d = y.getImageData(0, 0, 740, 460), r = rng(5);
    for (let i = 0; i < d.data.length; i += 4) { const n = (r() - 0.5) * 6; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } y.putImageData(d, 0, 0);
    swap(this.el.firstElementChild!, e, 900);
  }
}
