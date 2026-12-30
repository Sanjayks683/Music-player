/** Controls that float over the stage and fade away: now-playing bar, lock-screen player, clock, idle screen. */
import { COVERS, THEMES } from '../core/catalog';
import type { Player } from '../app/player';
import { store } from '../app/settings';
import { canRomanize, romanize } from '../core/romanize';
import type { Frame } from '../core/types';
import { button, h, icon, skipIcon } from './dom';
import { GlossLine } from './gloss';
import { spotifyMark } from './spotify';
import { LyricSeek } from './lyricSeek';
import './deck.css';

export type Mode = 'app' | 'lock' | 'dream';
export interface ChromeActions { /** the whole song as a list */ words(): void; gallery(): void; settings(page?: string): void; library(): void; spotify(): void }

export class Chrome {
  readonly el = h('div', { class: 'chrome' }); private shown = false; private timer = 0; private drawnPills = ''; private pausedAt = Date.now(); private toastT = 0;
  private title = h('div', { class: 'title', dir: 'auto' }); private artist = h('div', { class: 'artist', dir: 'auto' }); private toastEl = h('div', { class: 'toast', role: 'status' });
  private playB = button('Play or pause', [icon('play')], () => this.p.send('toggle'), 'big');
  private seek?: LyricSeek;
  private jumps = [
    button('Back 15 seconds', [skipIcon(-1)], () => this.p.send('skip', { by: -15 })),
    button('Forward 15 seconds', [skipIcon(1)], () => this.p.send('skip', { by: 15 })),
  ];
  private sleeve = h('canvas', { width: 180, height: 180 });
  private drawnCover?: ImageBitmap | null;
  private meters = [0, 1, 2, 3, 4].map(() => h('i'));
  private lastMeter = 0;
  private clock = h('div', { class: 'clock' }, h('div', { class: 'date' }), h('div', { class: 'time' }), h('div', { class: 'batt' })); private card = h('div', { class: 'card' }); private hint = h('div', { class: 'hint' }); private styleName = h('span', { class: 'stylename' }); private pins = h('div', { class: 'pins' });
  private coverPill = h('div', { class: 'pill covers' }); private volFill = h('div', { class: 'fill' }); private lyricB!: HTMLElement; private rimB!: HTMLElement; private animB!: HTMLElement; private cupB!: HTMLElement; private glossB!: HTMLElement; private gloss: GlossLine; private tellUntil = 0; private cardKey = '';
  private spLive = h('span', { class: 'sp-live', hidden: true });
  private spTopLive = h('span', { class: 'sp-live', hidden: true });
  private modeChip = h('button', { type: 'button', class: 'modechip', title: 'Toggle Smart shuffle or Manual style', onclick: () => { const next = store.s.rotate === 'song' ? 'off' : 'song'; store.set({ rotate: next }); this.toast(next === 'song' ? 'Smart shuffle on' : 'Manual style locked'); this.poke(); } }, h('span', { class: 'dot' }), h('span', { class: 'lbl' }, 'Smart'));
  private spIdle = h('button', { type: 'button', class: 'sp-trigger sp-idle', 'aria-label': 'Search Spotify', onclick: () => this.act.spotify() }, spotifyMark(), h('span', { class: 'sp-ph' }, 'Search Spotify to play…'), this.spLive, icon('magnifying-glass'));

  constructor(private p: Player, private mode: Mode, private act: ChromeActions) {
    this.el.classList.add(mode === 'app' ? 'app' : 'lock'); this.gloss = new GlossLine(p, this.glossEl); this.build(); p.addEventListener('change', () => this.sync()); p.addEventListener('art', () => { this.cardKey = ''; this.sync(); }); p.addEventListener('spotify', () => this.sync()); store.on(() => this.sync()); this.sync(); p.onTick = f => {
      this.sing(f);
      this.gloss.frame(f);
      if (this.mode !== 'app' || !this.shown || !p.media?.playing || store.s.reduceMotion || f.now - this.lastMeter < 0.06) return;
      this.lastMeter = f.now;
      const { bass, mid, high, pulse, level } = f.beat;
      [mid, bass, pulse, level, high].forEach((value, i) => {
        this.meters[i].style.transform = 'scaleY(' + Math.min(1, 0.26 + value) + ')';
      });
    };
    // What the translator does next is news for a few seconds after switching it on.
    p.gloss.addEventListener('state', () => { if (Date.now() < this.tellUntil) this.toast(p.gloss.note()); });
    setInterval(() => this.tick(), 250); this.tick();
    this.el.addEventListener('pointerdown', () => clearTimeout(this.timer));
    this.el.addEventListener('pointerup', () => this.poke(false));
    this.el.addEventListener('pointercancel', () => this.poke(false));
  }
  private transport(vertical: boolean) {
    return h('div', { class: vertical ? 'col' : 'row transport' },
      this.jumps[0], button('Previous', [icon('rewind')], () => this.p.send('prev')),
      this.playB, button('Next', [icon('fast-forward')], () => this.p.send('next')), this.jumps[1]);
  }
  private build() {
    this.lyricB = button('Lyrics on or off', [icon('subtitles')], () => store.set({ lyricsOn: !store.s.lyricsOn })); this.rimB = button('Edge light on or off', [icon('lightbulb')], () => store.rim({ on: !store.s.rim.on }));
    this.animB = button('Edge light movement', [icon('waveform')], () => { const m = ['sync', 'default', 'idle', 'still'] as const, n = m[(m.indexOf(store.s.rim.mode) + 1) % 4]; store.rim({ mode: n, on: true }); this.toast({ sync: 'Light follows the music', default: 'Light moves gently', idle: 'Light drifts slowly', still: 'Light holds still' }[n]); });
    this.glossB = button('Translation on or off', [icon('translate')], () => { const on = !store.s.gloss; this.tellUntil = on ? Date.now() + 5000 : 0; store.set({ gloss: on }); this.toast(on ? this.p.gloss.note() : 'Translation off'); this.poke(); }); const wordsB = button('All lyrics', [icon('list-dashes')], () => this.act.words());
    const paletteB = button('Cover style', [icon('palette')], () => { this.coverPill.classList.toggle('open'); this.poke(); }); this.coverPill.append(h('div', { class: 'opts' }), paletteB);
    const spTop = h('button', { type: 'button', class: 'sp-trigger', 'aria-label': 'Search and control Spotify', onclick: () => { this.hide(); this.act.spotify(); } }, spotifyMark(), h('span', { class: 'sp-ph' }, 'Spotify'), this.spTopLive, icon('magnifying-glass'));
    if (this.mode === 'app') {
      this.seek = new LyricSeek(this.p, () => this.poke());
      const brand = h('div', { class: 'brand' }, h('span', { class: 'beat-meter', 'aria-hidden': 'true' }, this.meters), 'Afterglow');
      const styles = button('Browse styles', [icon('squares-four'), this.styleName], () => this.act.gallery(), 'styles');
      const jacket = h('div', { class: 'jacket', 'aria-hidden': 'true' },
        h('div', { class: 'vinyl' }), h('div', { class: 'sleeve' }, icon('music-notes'), this.sleeve));
      this.el.append(
        h('div', { class: 'topbar' }, brand, h('div', { class: 'presets' }, this.modeChip, this.pins),
          h('div', { class: 'row shortcuts' }, spTop, button('Library', [icon('playlist')], () => this.act.library()),
            button('Settings', [icon('gear-six')], () => this.act.settings()))),
        h('div', { class: 'dock' },
          h('div', { class: 'track-info' }, jacket, h('div', { class: 'names' }, this.title, this.artist)),
          this.transport(false),
          h('div', { class: 'row lyric-tools' }, wordsB, this.glossB, this.lyricB),
          this.seek.el),
        h('div', { class: 'row effects' }, styles, this.coverPill, this.animB, this.rimB),
      button('Previous style', [icon('caret-left')], () => this.step(-1), 'side left'), button('Next style', [icon('caret-right')], () => this.step(1), 'side right'));
    } else {
      const vol = h('div', { class: 'vol', role: 'slider', 'aria-label': 'Volume', tabindex: 0 }, this.volFill, icon('speaker-high')); const drag = (e: PointerEvent) => { const r = vol.getBoundingClientRect(), v = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)); this.volFill.style.height = v * 100 + '%'; this.p.send('volume', { v }); this.poke(); };
      vol.addEventListener('pointerdown', e => { e.stopPropagation(); vol.setPointerCapture(e.pointerId); drag(e); }); vol.addEventListener('pointermove', e => { if (vol.hasPointerCapture(e.pointerId)) drag(e); });
      this.cupB = button('Keep the screen on', [icon('coffee')], () => store.set({ keepAwake: !store.s.keepAwake }));
      this.el.append(h('div', { class: 'locker' }, this.transport(true), h('div', { class: 'col' }, vol, this.cupB, wordsB, button('Next style', [icon('squares-four')], () => this.step(1)), button('Close', [icon('arrows-in-simple')], () => this.p.send('exit')))), h('div', { class: 'lockname' }, this.title, this.artist));
    }
  }
  /** Always-visible layer: clock, cover card, idle hint. Lives outside the fading controls. */
  /** Sky behind the big clock. Sits under the clock and over the stage; loaded only when first needed. */
  readonly skyHost = h('div', { class: 'skyhost' }); private sky: { setOn(on: boolean): void } | null = null; private skyWant = false; private skyLoading = false;
  private setSky(on: boolean) { if (on === this.skyWant) return; this.skyWant = on; if (this.sky) return this.sky.setOn(on); if (on && !this.skyLoading) { this.skyLoading = true; void import('./sky').then(m => { this.sky = new m.Sky(this.skyHost); this.sky.setOn(this.skyWant); }).catch(e => { this.skyLoading = false; console.warn('sky', e); }); } }
  private singEl = h('div', { class: 'sing', 'aria-hidden': 'true' }); private glossEl = h('div', { class: 'gloss' }); private singLine = -1; private singWord = -1; private singSong: unknown = null;
  readonly ambient = h('div', { class: 'ambient' }, this.card, h('div', { class: 'captions' }, this.singEl, this.glossEl), this.clock, this.spIdle, this.hint, this.toastEl);
  /** The line being sung, spelled in Latin letters with the current word lit. Nothing for lyrics already in Latin script. */
  private sing(f: Frame) {
    const song = this.p.stage.song, line = store.s.sing && song && song.sync !== 'title' && !f.cur.gap ? song.lines[f.cur.line] : undefined, id = line ? line.i : -1;
    if (id !== this.singLine || song !== this.singSong) { this.singLine = id; this.singSong = song; this.singWord = -2; const said = line?.words.map(w => romanize(w.text, w.script)), ok = !!line && line.words.some(w => canRomanize(w.script)) && said!.every(x => x !== null); this.singEl.classList.toggle('on', ok); if (ok) this.singEl.replaceChildren(...said!.flatMap((x, i) => [...(i ? [' '] : []), h('span', {}, x!)])); else return; }
    if (id >= 0 && f.cur.word !== this.singWord && this.singEl.classList.contains('on')) { this.singWord = f.cur.word; [...this.singEl.children].forEach((e, i) => { e.className = i === f.cur.word ? 'now' : i < f.cur.word ? 'done' : ''; }); }
  }

  step(d: number) { const ids = THEMES.map(t => t.id), i = (ids.indexOf(this.p.themeNow) + d + ids.length) % ids.length; store.set({ theme: ids[i], lyricsOn: true }); this.toast(THEMES[i].name); this.poke(false); }
  toast(s: string) { this.toastEl.textContent = s; this.toastEl.classList.add('on'); clearTimeout(this.toastT); this.toastT = window.setTimeout(() => this.toastEl.classList.remove('on'), 1800); }
  poke(show = true) { if (show && !this.shown) { this.shown = true; this.el.classList.add('on'); this.ambient.classList.add('under'); if (this.mode === 'app') this.p.stage.setLift(true); } clearTimeout(this.timer); this.timer = window.setTimeout(() => this.hide(), 6000); }
  hide() { this.seek?.cancel(); this.shown = false; this.el.classList.remove('on'); this.ambient.classList.remove('under'); this.p.stage.setLift(false); this.coverPill.classList.remove('open'); clearTimeout(this.timer); }
  toggle() { this.shown ? this.hide() : this.poke(); } get open() { return this.shown; }

  private sync() {
    const m = this.p.media, s = store.s; this.title.textContent = m?.title ?? 'Nothing playing'; this.artist.textContent = m ? m.artist || m.appLabel : 'Start a song in Spotify'; this.playB.replaceChildren(icon(m?.playing ? 'pause' : 'play'));
    for (const jump of this.jumps) jump.disabled = !m?.canSeek;
    this.el.classList.toggle('playing', !!m?.playing);
    this.el.classList.toggle('still', s.reduceMotion);
    if (this.mode === 'app' && this.drawnCover !== this.p.img) {
      this.drawnCover = this.p.img;
      this.sleeve.hidden = !this.drawnCover;
      if (this.drawnCover) this.sleeve.getContext('2d')?.drawImage(this.drawnCover, 0, 0, 180, 180);
    }
    const smart = s.rotate === 'song';
    this.modeChip.classList.toggle('on', smart);
    (this.modeChip.lastElementChild as HTMLElement).textContent = smart ? 'Smart' : 'Manual';
    this.spLive.hidden = this.spTopLive.hidden = !this.p.spotifyState.connected;
    const th = THEMES.find(t => t.id === this.p.themeNow); this.styleName.textContent = th?.name ?? 'Styles'; this.lyricB.classList.toggle('sel', s.lyricsOn); this.lyricB.replaceChildren(icon(s.lyricsOn ? 'subtitles' : 'subtitles-slash')); this.rimB.classList.toggle('sel', s.rim.on); this.glossB.classList.toggle('sel', s.gloss); this.cupB?.classList.toggle('sel', s.keepAwake); if (m) this.volFill.style.height = m.volume * 100 + '%';
    const pills = JSON.stringify([s.cover, s.pinned, this.p.themeNow, s.lyricsOn]); if (pills !== this.drawnPills) { this.drawnPills = pills; this.coverPill.firstElementChild!.replaceChildren(...[{ id: '', name: 'Black' }, ...COVERS].map(c => h('button', { type: 'button', class: s.cover === c.id ? 'opt sel' : 'opt', onclick: () => { store.set({ cover: c.id }); this.poke(); } }, c.name)));
    this.pins.replaceChildren(...s.pinned.map(id => THEMES.find(t => t.id === id)).filter(t => !!t).map(t => h('button', { type: 'button', class: this.p.themeNow === t.id && s.lyricsOn ? 'opt sel' : 'opt', onclick: () => { store.set({ theme: t.id, lyricsOn: true }); this.poke(); } }, t.name))); }
    const showCard = !!m && !s.lyricsOn && !s.cover; this.card.classList.toggle('on', showCard);
    if (showCard) {
      const ck = `${m!.key}|${this.p.img ? 1 : 0}`;
      if (ck !== this.cardKey) {
        this.cardKey = ck;
        if (this.p.img) { const c = h('canvas', { width: 720, height: 720 }); c.getContext('2d')!.drawImage(this.p.img, 0, 0, 720, 720); this.card.replaceChildren(h('div', { class: 'frame' }, c), h('div', { class: 'ct', dir: 'auto' }, m!.title), h('div', { class: 'ca', dir: 'auto' }, m!.artist)); }
        else this.card.replaceChildren(h('div', { class: 'ct', dir: 'auto' }, m!.title), h('div', { class: 'ca', dir: 'auto' }, m!.artist));
      }
    }
    this.tick();
  }
  private tick() {
    const m = this.p.media, s = store.s, now = new Date(), idle = !m, resting = idle || (!m.playing && (this.mode !== 'app' || Date.now() - this.pausedAt > 180e3)); if (!m || m.playing) this.pausedAt = Date.now();
    const on = (this.p.themeNow === 'notifications' && s.lyricsOn && !resting) ? false : s.clock === 'always' || (s.clock === 'auto' && (this.mode !== 'app' || resting)); this.clock.classList.toggle('on', on); this.clock.classList.toggle('large', resting); this.setSky(s.sky && resting && on && !this.p.stage.held); this.ambient.classList.toggle('idle', idle); this.ambient.classList.toggle('resting', resting); this.spIdle.classList.toggle('on', idle && this.mode === 'app' && (!this.p.source.native || this.p.perms.listener)); this.p.stage.setResting(!idle && resting);
    const [d, t, b] = this.clock.children as unknown as HTMLElement[]; d.textContent = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); t.textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: !s.hour24 }).replace(/\s?[AP]M/, '');
    b.textContent = this.p.battery.level >= 0 && resting ? `${this.p.battery.level}%${this.p.battery.charging ? ' · charging' : ''}` : ''; this.hint.textContent = idle ? (this.p.source.native && !this.p.perms.listener ? 'Tap to connect Spotify' : 'Play something in Spotify') : resting ? `Paused · ${m.title}` : '';
    this.seek?.sync();
    // Move everything a few pixels now and then so nothing burns into the OLED panel.
const k = Date.now() / 60000, x = s.shift ? Math.round(6 * Math.sin(k * 0.13)) : 0, y = s.shift ? Math.round(5 * Math.sin(k * 0.083 + 1)) : 0; this.p.stage.setShift(x, y); document.documentElement.style.setProperty('--sx', x + 'px'); document.documentElement.style.setProperty('--sy', y + 'px');
  }
}
