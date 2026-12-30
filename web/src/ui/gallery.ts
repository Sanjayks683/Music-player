/** Style browser: large live preview on top, every style as a tile below. */
import { THEMES, type ThemeInfo } from '../core/catalog';
import { Stage } from '../core/stage';
import { DEFAULT_COLORS } from '../core/color';
import { fontById } from '../core/fonts';
import { FIXTURES } from '../dev/fixtures';
import { store } from '../app/settings';
import type { Player } from '../app/player';
import { button, h, icon } from './dom';

const grain = 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.1 -.15"/></filter><rect width="220" height="220" filter="url(#n)"/></svg>') + '")';
export const tintCss = (t: ThemeInfo['tint']) => `${grain},radial-gradient(60% 70% at 98% 62%, ${t[2]} 0%, transparent 70%),radial-gradient(75% 90% at 48% 45%, ${t[1]} 0%, transparent 78%),radial-gradient(60% 45% at 55% 0%, ${t[0]} 0%, transparent 80%),linear-gradient(120deg, ${t[0]} 0%, ${t[1]} 95%)`;
const thumbs = import.meta.glob<string>('../assets/thumbs/*.webp', { eager: true, query: '?url', import: 'default' });
const thumb = (id: string) => thumbs[`../assets/thumbs/${id}.webp`];
const DEMO_FOR: Record<string, string> = { tamil: 'ta', devanagari: 'hi', telugu: 'te', malayalam: 'ml', kannada: 'kn', bengali: 'bn', gurmukhi: 'pa', arabic: 'ar', hebrew: 'he', kana: 'ja', hangul: 'ko', han: 'zh', thai: 'th', cyrillic: 'ru' };

export class Gallery {
  readonly el = h('div', { class: 'gallery', role: 'dialog', 'aria-label': 'Styles' }); private stage: Stage | null = null; private i = 0; private t0 = 0; private off: () => void;
  private bg = h('div', { class: 'herobg' }); private host = h('div', { class: 'herostage' }); private group = h('div', { class: 'grp' }); private name = h('h1'); private blurb = h('p'); private sel = h('button', { type: 'button', class: 'select' }); private pin = button('Pin', [icon('push-pin')], () => this.togglePin(), 'pinb'); private dots = h('div', { class: 'dots' }); private grid = h('div', { class: 'grid' }); private modes = h('div', { class: 'seg gmodes', role: 'radiogroup', 'aria-label': 'Theme mode' });
  constructor(private p: Player, private onClose: () => void) {
    this.sel.addEventListener('click', () => { store.set({ theme: this.cur.id, lyricsOn: true }); this.close(); });
    const hero = h('section', { class: 'hero' }, this.bg, this.host, h('div', { class: 'herofade' }), h('div', { class: 'info' }, this.group, this.name, this.blurb, h('div', { class: 'row' }, this.sel, this.pin)), button('Previous style', [icon('caret-left')], () => this.show(this.i - 1), 'side left'), button('Next style', [icon('caret-right')], () => this.show(this.i + 1), 'side right'), this.dots, button('Close', [icon('x')], () => this.close(), 'closeb'));
    let x0 = 0; hero.addEventListener('pointerdown', e => (x0 = e.clientX)); hero.addEventListener('pointerup', e => { const d = e.clientX - x0; if (Math.abs(d) > 70) this.show(this.i + (d < 0 ? 1 : -1)); });
    const groups = [...new Set(THEMES.map(t => t.group))]; this.grid.append(...groups.map(g => h('section', {}, h('h3', {}, g), h('div', { class: 'tiles' }, THEMES.filter(t => t.group === g).map(t => this.tile(t))))));
    this.el.append(hero, h('div', { class: 'all' }, h('div', { class: 'allhead' }, h('h2', {}, 'All styles'), this.modes), this.grid)); this.off = store.on(() => this.el.isConnected && this.mark());
  }
  private get cur() { return THEMES[this.i]; }
  private tile(t: ThemeInfo) { const pic = thumb(t.id); return h('button', { type: 'button', class: 'tile', 'data-id': t.id, style: `background:${tintCss(t.tint)}`, onclick: () => { this.show(THEMES.indexOf(t)); this.el.scrollTo({ top: 0, behavior: 'smooth' }); } }, pic ? h('img', { src: pic, alt: '', loading: 'lazy' }) : null, h('span', { class: 'badge pinbadge' }, icon('push-pin')), h('span', { class: 'badge selbadge' }, icon('check'), 'Selected'), h('span', { class: 'tname' }, t.name)); }
  open(host: HTMLElement) {
    host.append(this.el); requestAnimationFrame(() => this.el.classList.add('on')); this.p.stage.held = true; this.p.stage.pause(); const s = store.s;
    this.stage = new Stage(this.host, { font: fontById(s.font), scale: s.scale, colors: s.matchCover ? { ...DEFAULT_COLORS } : { ...this.p.colors }, opts: { ...this.p.stage.env.opts }, reduceMotion: s.reduceMotion }); this.stage.setScenery(s.scenery);
    const live = this.p.song && this.p.song.sync !== 'title' && this.p.media?.playing, script = this.p.song?.lines[0]?.script ?? 'latin', song = live ? this.p.song! : FIXTURES[DEMO_FOR[script] ?? 'en']();
    void this.stage.setSong(song); const c = this.stage.clock; if (live) { this.stage.offset = this.p.stage.offset; const main = this.p.stage, mc = main.clock; c.sync(mc.get(), true, mc.speed, 0, true); this.stage.onFrame = () => { if (main.song && this.stage && this.stage.want !== main.song) void this.stage.setSong(main.song); const diff = Math.abs(mc.get() - c.get()); if (mc.playing !== c.playing || diff > 0.35) c.sync(mc.get(), mc.playing, mc.speed, 0, mc.playing !== c.playing || diff > 1.2); }; } else { c.sync(0.6, true); this.stage.onFrame = f => { if (f.t > song.lines[Math.min(6, song.lines.length) - 1].end + 1) c.sync(0.6, true); }; }
    this.stage.run(); this.show(Math.max(0, THEMES.findIndex(t => t.id === s.theme))); this.mark();
  }
  show(i: number) { this.i = (i + THEMES.length) % THEMES.length; const t = this.cur; this.bg.style.background = tintCss(t.tint); this.group.textContent = t.group; this.name.textContent = t.name; this.blurb.textContent = t.blurb; void this.stage?.setTheme(t.id).catch(console.error); this.mark(); this.el.querySelector('.info')!.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.22,1,.36,1)' }); }
  private togglePin() { const p = store.s.pinned, id = this.cur.id; store.set({ pinned: p.includes(id) ? p.filter(x => x !== id) : [...p, id] }); }
  private mark() {
    const s = store.s, on = s.theme === this.cur.id;
    const modeOpts: [typeof s.rotate, string][] = [['song', 'Smart shuffle'], ['off', 'Manual']];
    this.modes.replaceChildren(...modeOpts.map(([v, n]) => h('button', { type: 'button', role: 'radio', 'aria-checked': s.rotate === v, class: s.rotate === v ? 'opt sel' : 'opt', onclick: () => { store.set({ rotate: v, lyricsOn: true }); if (v === 'song') this.close(); } }, n)));
    this.sel.replaceChildren(...(on ? [icon('check'), 'Selected'] : ['Select'])); this.sel.classList.toggle('done', on); this.pin.classList.toggle('sel', s.pinned.includes(this.cur.id)); this.dots.replaceChildren(...THEMES.map((_, k) => h('i', { class: k === this.i ? 'on' : '' }))); this.grid.querySelectorAll<HTMLElement>('.tile').forEach(t => { t.classList.toggle('selected', t.dataset.id === s.theme); t.classList.toggle('pinned', s.pinned.includes(t.dataset.id!)); });
  }
  close() { this.off(); this.el.classList.remove('on'); this.p.stage.held = false; this.p.stage.run(); setTimeout(() => { this.el.remove(); this.stage?.destroy(); this.stage = null; }, 320); this.onClose(); }
}
