/** Settings: a page list on the left, one page at a time on the right. The stage keeps playing behind it. */
import { COVERS, THEMES } from '../core/catalog';
import { DEFAULT_COLORS } from '../core/color';
import { FONTS } from '../core/fonts';
import type { LrcHit } from '../core/lyrics';
import { canExportClip, exportStageClip } from '../app/clipExport';
import type { Player } from '../app/player';
import { DEFAULTS, store, type Settings } from '../app/settings';
import { button, h, icon } from './dom';
import { glossPage } from './gloss';
import { savedPage } from './offline';

type Kid = HTMLElement | null | false;
const row = (label: string, note: string, ...ctl: Kid[]) => h('div', { class: 'srow' }, h('div', { class: 'sl' }, h('div', {}, label), note ? h('small', {}, note) : null), h('div', { class: 'sc' }, ctl));
const toggle = (label: string, note: string, get: () => boolean, set: (v: boolean) => void) => { const b = h('button', { type: 'button', role: 'switch', class: 'sw', 'aria-label': label, 'aria-checked': get(), onclick: () => { const v = !get(); set(v); b.setAttribute('aria-checked', String(v)); } }, h('i')); return row(label, note, b); };
const slider = (label: string, note: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, fmt: (v: number) => string) => { const out = h('output', {}, fmt(get())), i = h('input', { type: 'range', min, max, step, value: get(), 'aria-label': label }); const paint = () => i.style.setProperty('--p', `${((+i.value - min) / (max - min)) * 100}%`); i.addEventListener('input', () => { set(+i.value); out.textContent = fmt(+i.value); paint(); }); paint(); return h('div', { class: 'srow tall' }, h('div', { class: 'sl' }, h('div', {}, label), note ? h('small', {}, note) : null, i), out); };
const choice = <T extends string | number>(label: string, note: string, opts: [T, string][], get: () => T, set: (v: T) => void) => { const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }); const draw = () => seg.replaceChildren(...opts.map(([v, n]) => h('button', { type: 'button', role: 'radio', 'aria-checked': get() === v, class: get() === v ? 'opt sel' : 'opt', onclick: () => { set(v); draw(); } }, n))); draw(); return h('div', { class: 'srow wrap' }, h('div', { class: 'sl' }, h('div', {}, label), note ? h('small', {}, note) : null), seg); };
const color = (label: string, get: () => string, set: (v: string) => void) => { const i = h('input', { type: 'color', value: get(), 'aria-label': label }); i.addEventListener('input', () => set(i.value)); return row(label, '', i); };
const head = (t: string) => h('h3', {}, t);
const S = () => store.s, set = (p: Partial<Settings>) => store.set(p);

export class SettingsSheet {
  readonly el = h('div', { class: 'sheet settings', role: 'dialog', 'aria-label': 'Settings' }); private nav = h('nav'); private body = h('div', { class: 'page' }); private page = 'look'; private off = () => {}; private drawn = ''; private res = h('div', { class: 'hits' }); private ta = h('textarea', { rows: 5, dir: 'auto', placeholder: '[00:12.30] Timed lines (LRC) or plain text', 'aria-label': 'Lyrics text' }); private forSong = ''; private recording = false; private recMsg = '';
  /** What the live pages show. Scoped per page so Smart shuffle transitions never interrupt typing or scrolling elsewhere. */
  private sig() {
    const p = this.p, m = p.media;
    if (this.page === 'look') return JSON.stringify([m?.title, p.themeNow, p.reason, store.s.rotate, store.s.excludedThemes.length]);
    if (this.page === 'lyrics') return JSON.stringify([m?.title, m?.artist, p.status, p.song?.id, p.song?.sync, p.offset, p.bt]);
    if (this.page === 'extras') return JSON.stringify([p.remoteState.running, p.remoteState.url, p.remoteState.pin, this.recording, this.recMsg]);
    return JSON.stringify([m?.title, m?.artist, m?.appLabel, p.status, p.song?.sync, p.perms]);
  }
  private pages: [string, string, () => Kid[]][] = [
    ['look', 'Lyrics look', () => this.look()], ['cover', 'Cover', () => this.cover()], ['light', 'Edge light', () => this.light()], ['aod', 'Always-on', () => this.aod()], ['lyrics', 'Lyrics and timing', () => this.lyrics()], ['meaning', 'Translation', () => [glossPage(this.p)]], ['saved', 'Saved lyrics', () => [savedPage(this.p)]], ['extras', 'Extras', () => this.extras()], ['player', 'Player status', () => this.status()], ['screen', 'Screen and power', () => this.screen()]];
  constructor(private p: Player, private act: { gallery(): void; close(): void }) { this.el.append(h('header', {}, h('h2', {}, 'Settings'), button('Close', [icon('x')], () => this.close())), h('div', { class: 'cols' }, this.nav, this.body)); }
  open(host: HTMLElement, page = this.page) { host.append(this.el); requestAnimationFrame(() => this.el.classList.add('on')); this.go(page); const f = () => { if ((this.page === 'player' || this.page === 'lyrics' || this.page === 'look' || this.page === 'extras') && this.sig() !== this.drawn && !(this.body.contains(document.activeElement) && document.activeElement?.matches('input,textarea'))) this.draw(); }; this.p.addEventListener('change', f); this.p.addEventListener('remoteState', f); this.off = () => { this.p.removeEventListener('change', f); this.p.removeEventListener('remoteState', f); }; }
  close() { this.off(); this.el.classList.remove('on'); setTimeout(() => this.el.remove(), 300); this.act.close(); }
  private go(id: string) { this.page = id; this.nav.replaceChildren(...this.pages.map(([k, n]) => h('button', { type: 'button', class: k === id ? 'on' : '', onclick: () => this.go(k) }, n))); this.draw(); this.body.scrollTop = 0; }
  private draw() { this.drawn = this.sig(); const m = this.p.media, id = `${m?.title}|${m?.artist}`; if (id !== this.forSong) { this.forSong = id; this.res.replaceChildren(); } const pg = this.pages.find(x => x[0] === this.page)!; this.body.replaceChildren(h('h2', {}, pg[1]), ...(pg[2]().filter(Boolean) as HTMLElement[])); }

  private look(): Kid[] {
    const modeNote = S().rotate === 'song'
      ? `Smart shuffle · switches smoothly between fitting styles as the lyrics and mood change${this.p.reason ? ` (${this.p.reason})` : ''}. Pick any style manually to override this song.`
      : 'Manual · stays on the style you pick.';
    const excluded = new Set(S().excludedThemes);
    const togglePool = (id: string) => {
      const next = new Set(S().excludedThemes);
      if (next.has(id)) next.delete(id);
      else if (THEMES.length - next.size > 3) next.add(id);
      set({ excludedThemes: [...next] });
      this.draw();
    };
    return [
    row('Style', 'Browse all of them with a live preview.', h('button', { type: 'button', class: 'btn wide', onclick: () => { this.close(); this.act.gallery(); } }, 'Open styles')),
    choice('Theme mode', modeNote, [['song', 'Smart shuffle'], ['off', 'Manual']], () => S().rotate, v => { set({ rotate: v }); this.draw(); }),
    head('Smart Shuffle pool'),
    h('p', { class: 'note', style: 'margin-top:0' }, 'Tap a style to include or skip it during Smart shuffle (at least 3 stay active).'),
    h('div', { class: 'poolgrid' }, ...THEMES.map(t => {
      const off = excluded.has(t.id);
      return h('button', { type: 'button', class: off ? 'poolchip off' : 'poolchip', style: `--sb-c:${t.tint[2]}`, onclick: () => togglePool(t.id) }, h('i'), t.name);
    })),
    slider('Size', '', 0.6, 1.6, 0.05, () => S().scale, v => set({ scale: v }), v => Math.round(v * 100) + '%'),
    head('Font'), h('div', { class: 'fonts' }, FONTS.map(f => h('button', { type: 'button', class: S().font === f.id ? 'on' : '', style: `font-family:${f.family.replace(/"/g, "'")};font-weight:${f.weight}`, onclick: () => { set({ font: f.id }); this.draw(); } }, h('span', {}, f.label), S().font === f.id ? icon('check') : null))),
    head('Colours'), toggle('Match the album cover', 'Colours follow whatever is playing.', () => S().matchCover, v => { set({ matchCover: v }); this.draw(); }),
    ...(S().matchCover ? [] : [color('Lyric text', () => S().text, v => set({ text: v })), color('Highlight', () => S().accent, v => set({ accent: v })), color('Word being sung', () => S().bright, v => set({ bright: v })), row('', '', h('button', { type: 'button', class: 'btn wide', onclick: () => { set({ text: DEFAULT_COLORS.text, accent: DEFAULT_COLORS.accent, bright: DEFAULT_COLORS.bright }); this.draw(); } }, 'Reset colours'))]),
    h('p', { class: 'note' }, 'Messages, Money, Map and Notifications always keep their own colours.'),
    toggle('Act out the words', 'Words act out their meaning (break splits apart, fire burns, birds fly, rain falls) across every style and language.', () => S().scenery, v => set({ scenery: v }))]; }
  private cover(): Kid[] { return [
    choice('Behind the lyrics', '', [['', 'Black'], ...COVERS.map(c => [c.id, c.name] as [string, string])], () => S().cover, v => { set({ cover: v }); this.draw(); }), h('p', { class: 'note' }, S().cover ? COVERS.find(c => c.id === S().cover)!.blurb : 'True black. Uses the least power and is kindest to the panel.'),
    S().cover === 'microdots' && choice('Dots react with', '', [['bloom', 'Bloom'], ['nodes', 'Nodes'], ['off', 'Still']], () => S().microdots, v => set({ microdots: v })),
    !!S().cover && slider('Dim behind lyrics', '', 0, 0.9, 0.02, () => S().dim, v => set({ dim: v }), v => Math.round(v * 100) + '%')]; }
  private light(): Kid[] { return [
    toggle('Edge light', 'Glows around the screen and its camera notch.', () => S().rim.on, v => { store.rim({ on: v }); this.draw(); }),
    ...(!S().rim.on ? [] : [choice('Movement', '', [['sync', 'Music'], ['default', 'Gentle'], ['idle', 'Slow drift'], ['still', 'Still']], () => S().rim.mode, v => store.rim({ mode: v })), choice('Bluetooth light sync', 'Holds live beat flashes to match a negative global delay slider (Bluetooth audio lag).', [['auto', 'Auto (Bluetooth)'], ['match', 'Always match shift'], ['off', 'Zero delay']], () => S().lightDelay, v => set({ lightDelay: v })), choice('Colours', '', [[2, 'Two'], [1, 'One']], () => S().rim.gradient, v => store.rim({ gradient: v })), slider('Thickness', '', 0, 1, 0.02, () => S().rim.thickness, v => store.rim({ thickness: v }), v => Math.round(v * 100) + '%'), slider('Glow', '', 0, 1, 0.02, () => S().rim.glow, v => store.rim({ glow: v }), v => Math.round(v * 100) + '%'),
      toggle('Pick my own colours', 'Otherwise they come from the album cover.', () => S().rimOverride, v => { set({ rimOverride: v }); this.draw(); }), ...(S().rimOverride ? [color('First colour', () => S().rimA, v => set({ rimA: v })), color('Second colour', () => S().rimB, v => set({ rimB: v }))] : [])])]; }
  private aod(): Kid[] { const n = () => S().native, nat = this.p.source.native; return [
    !nat && h('p', { class: 'note' }, 'These work in the tablet app.'),
    toggle('Show when the screen turns off', 'With music playing, lyrics take over instead of a dark screen. Press the power button again to really turn it off.', () => n().autoAod, v => store.native({ autoAod: v })), toggle('Only while charging', '', () => n().aodOnlyCharging, v => store.native({ aodOnlyCharging: v })), toggle('Wake when music starts', 'Turns the screen on when a song begins.', () => n().wakeOnPlay, v => store.native({ wakeOnPlay: v })),
    choice('After a pause, sleep in', '', [[1, '1 min'], [5, '5 min'], [15, '15 min'], [0, 'Never']], () => n().stopAfterPauseMin, v => store.native({ stopAfterPauseMin: v })), toggle('Keep the screen awake', 'While Afterglow is showing and music plays.', () => S().keepAwake, v => set({ keepAwake: v })),
    choice('Clock', '', [['auto', 'On lock screen'], ['always', 'Always'], ['off', 'Off']], () => S().clock, v => set({ clock: v })), toggle('24-hour clock', '', () => S().hour24, v => set({ hour24: v })), toggle('Protect the panel', 'Shifts the picture a few pixels every minute so nothing burns in.', () => S().shift, v => set({ shift: v })),
    nat && row('Screensaver', 'Shows lyrics while the tablet charges or sits in a dock.', h('button', { type: 'button', class: 'btn wide', onclick: () => this.p.send('openSetting', { id: 'dream' }) }, 'Choose Afterglow'))]; }
  private lyrics(): Kid[] {
    const p = this.p, st = { idle: 'Nothing is playing.', loading: 'Looking for lyrics…', found: p.song?.sync === 'word' ? 'Found, timed word by word.' : p.song?.sync === 'line' ? 'Found, timed line by line. Word timing inside each line is estimated.' : 'Found without timing, so the lines are spread evenly.', none: 'No lyrics found. The title and artist stand in.', offline: 'Couldn’t reach the lyrics service. Check the internet connection, then try again.', instrumental: 'Marked as instrumental.' }[p.status], res = this.res, ta = this.ta;
    const list = async () => { res.replaceChildren(h('p', { class: 'note' }, 'Searching…')); try { const hs = (await p.candidates()).slice(0, 14); res.replaceChildren(...(hs.length ? hs.map(({ hit }) => this.hit(hit)) : [h('p', { class: 'note' }, 'No matches. You can paste lyrics or import an .lrc file below.')])); } catch { res.replaceChildren(h('p', { class: 'note' }, 'Couldn’t reach the lyrics service. Check the internet connection, then try again.')); } };
    const importLrc = () => {
      const fi = h('input', { type: 'file', accept: '.lrc,.txt,text/plain' }) as HTMLInputElement;
      fi.onchange = async () => {
        const file = fi.files?.[0];
        if (!file) return;
        const txt = await file.text();
        ta.value = txt;
        await p.paste(txt);
      };
      fi.click();
    };
    return [row(p.media?.title ?? 'No song', st, p.media && !p.media.song && h('button', { type: 'button', class: 'btn wide', onclick: () => p.retry() }, 'Search again')),
      p.bt && h('p', { class: 'note' }, 'Bluetooth audio detected. If sound trails behind the lyrics or edge light, slide Shift every song slightly negative (for example -0.15 s to -0.25 s).'),
      row('Shift this song', 'Plus shows words earlier, minus later.', button('Later', [icon('minus')], () => void p.nudge(-0.1)), h('output', {}, `${p.offset > 0 ? '+' : ''}${p.offset.toFixed(1)} s`), button('Earlier', [icon('plus')], () => void p.nudge(0.1))),
      slider('Shift every song', 'For Bluetooth delay. Also aligns the edge light in Auto mode.', -2, 2, 0.05, () => S().latency, v => set({ latency: v }), v => `${v > 0 ? '+' : ''}${v.toFixed(2)} s`),
      choice('Preferred script', 'Many Indian, Arabic, Korean and Japanese songs exist both in their own script and in Latin letters.', [['auto', 'Best match'], ['native', 'Original script'], ['latin', 'Latin letters']], () => S().script, v => set({ script: v })),
      !!p.media && !p.media.song && h('div', {}, head('Other versions'), h('button', { type: 'button', class: 'btn wide', onclick: () => void list() }, 'Show matches'), res),
      !!p.media && h('div', {}, head('Use my own'), ta, h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn wide', onclick: async (e: Event) => { const ok = await p.paste(ta.value); (e.target as HTMLElement).textContent = ok ? 'Saved' : 'Nothing to use'; } }, 'Use these lyrics'),
        h('button', { type: 'button', class: 'btn wide', onclick: importLrc }, 'Import .lrc file'),
      ))];
  }
  private hit(x: LrcHit) { const used = this.p.hit?.id === x.id; return h('button', { type: 'button', class: used ? 'hit on' : 'hit', onclick: () => void this.p.choose(x) }, h('b', { dir: 'auto' }, x.trackName), h('span', { dir: 'auto' }, `${x.artistName} · ${Math.floor(x.duration / 60)}:${String(Math.round(x.duration % 60)).padStart(2, '0')} · ${x.hasWordSync ? 'word by word' : x.syncedLyrics ? 'line by line' : 'no timing'}`), h('small', { dir: 'auto' }, (x.plainLyrics ?? x.syncedLyrics ?? '').replace(/\[[\d:.]+\]\s*/g, '').split('\n').filter(Boolean).slice(0, 2).join(' / '))); }
  private status(): Kid[] {
    const p = this.p, P = p.perms, line = (ok: boolean, t: string, why: string, id?: string) => h('div', { class: ok ? 'chk ok' : 'chk' }, icon(ok ? 'check-circle' : 'warning-circle'), h('div', {}, h('b', { dir: 'auto' }, t), h('small', { dir: 'auto' }, why)), !ok && id && p.source.native ? h('button', { type: 'button', class: 'btn wide', onclick: () => p.send('openSetting', { id }) }, 'Allow') : null);
    return [h('p', { class: 'note' }, 'Everything that has to be true before lyrics appear.'),
      line(P.listener, 'Can see what’s playing', 'Notification access. Afterglow connects only to Spotify to read title, artist, cover and position.', 'listener'), P.listener ? null : row('Greyed out?', 'Android blocks this for apps installed from a file. Open App info, tap ⋮, then “Allow restricted settings”.', p.source.native && h('button', { type: 'button', class: 'btn wide', onclick: () => p.send('openSetting', { id: 'appinfo' }) }, 'App info')),
      line(!!p.media, p.media ? `${p.media.title}` : 'Nothing is playing', p.media ? `${p.media.artist} · ${p.media.appLabel}` : 'Start a song in Spotify.'),
      line(p.spotifyState.connected, p.spotifyState.connected ? `Spotify account connected${p.spotifyState.displayName ? ` · ${p.spotifyState.displayName}` : ''}` : 'Spotify Home & Recents account', p.spotifyState.connected ? 'Showing your real Spotify Recently Played, Top Tracks, Artists, Saved Albums, Followed Artists, Liked Songs & Playlists.' : 'Optional. Open the Spotify search bar to connect your account, or use automatic tablet Recents.'),
      line(p.status === 'found', 'Lyrics', { idle: 'Waiting for a song.', loading: 'Looking…', found: p.song?.sync === 'word' ? 'Timed word by word.' : p.song?.sync === 'line' ? 'Timed line by line.' : 'Found, without timing.', none: 'None found for this song.', offline: 'No internet connection.', instrumental: 'Instrumental.' }[p.status]),
      head('Extras'), line(P.overlay, 'Can appear over the lock screen', '“Display over other apps” lets lyrics come up by themselves.', 'overlay'), line(P.audio, 'Can feel the beat', 'Reads the sound the tablet is playing so the light can move with it. Nothing is recorded or sent.', 'audio'), line(P.library, 'Can play music on this tablet', 'Lets the Library open your own files.', 'library'), line(P.battery, 'Won’t be put to sleep', 'Stops One UI from pausing Afterglow in the background.', 'battery')];
  }
  private extras(): Kid[] {
    const rs = this.p.remoteState;
    const startClip = async () => {
      if (this.recording) return;
      this.recording = true; this.recMsg = 'Recording 0%…'; this.draw();
      const res = await exportStageClip({ root: this.p.stage.root, title: this.p.media?.title || 'afterglow', durationSec: 10, onProgress: pct => { this.recMsg = `Recording ${Math.round(pct * 100)}%…`; const el = this.body.querySelector('.rec-msg'); if (el) el.textContent = this.recMsg; } });
      this.recording = false; this.recMsg = res.msg; this.draw();
    };
    return [
    toggle('Beat camera choreography', 'Subtle bass-drop zoom punch and breathing tailored to each song’s animation DNA.', () => S().camera, v => set({ camera: v })),
    toggle('Opening titles', 'Songs with an intro begin like a film. Others get a small caption.', () => S().titles, v => set({ titles: v })),
    toggle('Light pen', 'The S Pen paints with light, even while it hovers. A finger works too.', () => S().pen, v => set({ pen: v })),
    toggle('Save doodles per song', 'Replays your glowing S Pen strokes at the exact moment in the song you drew them.', () => S().saveDoodles, v => set({ saveDoodles: v })),
    !!this.p.song && row('Song doodles', 'Clear saved S Pen strokes for the current track.', h('button', { type: 'button', class: 'btn wide', onclick: () => { this.p.stage.pen.clearSong(); } }, 'Clear')),
    toggle('Depth', 'Tilt the tablet and the layers move behind each other, like looking through a window.', () => S().depth, v => set({ depth: v })),
    toggle('Living sky', 'Behind the clock: the sky of this moment, with the real phase of the moon.', () => S().sky, v => set({ sky: v })),
    toggle('Sing-along line', 'Spells the line in Latin letters. For Indian languages, Korean, Russian and Greek.', () => S().sing, v => set({ sing: v })),
    head('Create & Share'),
    canExportClip() && row('Animated lyric clip', this.recMsg || 'Capture a 10-second WebM clip of the live stage.', h('button', { type: 'button', class: 'btn wide', disabled: this.recording, onclick: () => void startClip() }, h('span', { class: 'rec-msg' }, this.recording ? this.recMsg : 'Record 10 s'))),
    this.p.source.native && head('Party Remote (Phone ↔ Tablet)'),
    this.p.source.native && toggle('Enable local Wi-Fi remote', 'Off by default. Open the URL below on your phone (same Wi-Fi) and enter the 6-digit PIN.', () => rs.running, v => this.p.send('remoteToggle', { on: v })),
    this.p.source.native && rs.running && h('div', { class: 'remote-card' }, h('div', {}, h('small', {}, 'Open on phone'), h('code', {}, rs.url || 'http://…:8787')), h('div', {}, h('small', {}, 'Pairing PIN'), h('b', { class: 'pin-num' }, rs.pin))),
  ]; }
  private screen(): Kid[] { return [
    choice('Sharpness', '4K Ultra renders up to 3840 px across lyrics, scenery, and effects.', [['4k', '4K Ultra'], ['high', 'High'], ['auto', 'Automatic'], ['save', 'Save power']], () => S().quality, v => set({ quality: v })), choice('Frame rate', 'Highest matches your screen’s max refresh rate (120 Hz+ on Tab S9 Ultra).', [[0, 'Highest'], [60, '60'], [30, '30']], () => S().fps, v => set({ fps: v })), toggle('Calmer motion', 'Keeps the word timing, drops drifting and bouncing.', () => S().reduceMotion, v => set({ reduceMotion: v })),
    toggle('Use the tablet’s brightness', '', () => S().brightness < 0, v => { set({ brightness: v ? -1 : 0.5 }); this.draw(); }), S().brightness >= 0 && slider('Brightness here', '', 0.02, 1, 0.02, () => Math.max(0.02, S().brightness), v => set({ brightness: v }), v => Math.round(v * 100) + '%'), choice('Orientation', '', [['auto', 'Automatic'], ['landscape', 'Landscape'], ['portrait', 'Portrait']], () => S().orientation, v => set({ orientation: v })),
    row('', '', h('button', { type: 'button', class: 'btn wide', onclick: () => { set({ ...DEFAULTS, welcomed: true }); this.draw(); } }, 'Reset all settings'))]; }
}

export class LibrarySheet {
  readonly el = h('div', { class: 'sheet library', role: 'dialog', 'aria-label': 'Library' }); private q = h('input', { type: 'search', placeholder: 'Search songs, artists, albums', 'aria-label': 'Search library' }); private list = h('div', { class: 'tracks' }); private f = () => this.draw(); private shown = 80;
  constructor(private p: Player, private onClose: () => void) { this.el.append(h('header', {}, h('h2', {}, 'On this tablet'), this.q, button('Close', [icon('x')], () => this.close())), this.list); this.q.addEventListener('input', () => { this.shown = 80; this.draw(); }); this.list.addEventListener('scroll', () => { if (this.list.scrollTop + this.list.clientHeight > this.list.scrollHeight - 600 && this.shown < this.p.library.length) { this.shown += 80; this.draw(); } }); }
  open(host: HTMLElement) { host.append(this.el); requestAnimationFrame(() => this.el.classList.add('on')); this.p.addEventListener('library', this.f); this.p.addEventListener('change', this.f); this.p.send('scanLibrary'); this.draw(); }
  close() { this.p.removeEventListener('library', this.f); this.p.removeEventListener('change', this.f); this.el.classList.remove('on'); setTimeout(() => this.el.remove(), 300); this.onClose(); }
  private draw() {
    const p = this.p; if (!p.source.native) return this.list.replaceChildren(h('p', { class: 'note' }, 'In the tablet app this lists the music files stored on your tablet.')); if (!p.perms.library) return this.list.replaceChildren(h('p', { class: 'note' }, 'Allow access to audio files to play the songs stored on this tablet.'), h('button', { type: 'button', class: 'btn wide', onclick: () => p.send('openSetting', { id: 'library' }) }, 'Allow access'));
    const q = this.q.value.trim().toLowerCase(), all = p.library.filter(t => !q || `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q)); if (!all.length) return this.list.replaceChildren(h('p', { class: 'note' }, q ? 'No songs match.' : 'No music files on this tablet. Songs from streaming apps show up by themselves when you play them there.')); const top = this.list.scrollTop;
    this.list.replaceChildren(...all.slice(0, this.shown).map((t, i) => h('button', { type: 'button', class: p.media?.title === t.title && p.media.artist === t.artist ? 'track on' : 'track', onclick: () => { p.send('playLocal', { ids: all.map(x => x.id), index: i }); this.close(); } }, t.art ? h('img', { src: t.art, alt: '', loading: 'lazy' }) : h('span', { class: 'noart' }, icon('music-notes')), h('span', { class: 'tt', dir: 'auto' }, t.title), h('span', { class: 'ta', dir: 'auto' }, t.artist), h('span', { class: 'td' }, `${Math.floor(t.duration / 60)}:${String(Math.floor(t.duration % 60)).padStart(2, '0')}`)))); this.list.scrollTop = top;
  }
}
