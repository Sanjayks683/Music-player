/** Connects music, lyrics, artwork and settings to the stage. */
import { Stage } from '../core/stage';
import { DEFAULT_COLORS, fromHsl, hex, paletteOf } from '../core/color';
import { fontById } from '../core/fonts';
import { preloadTheme, THEMES, warmThemePool } from '../core/catalog';
import { fallbackSong, findLyrics, hydrateHit, lyricsFor, save, songFromHit, songFromText, trackKey, type Found, type LrcHit, type Saved, type TrackInfo } from '../core/lyrics';
import { read } from '../core/meaning';
import { amend } from '../core/saved';
import { signatureOf } from '../core/signature';
import type { Colors, Frame, Song } from '../core/types';
import { Gloss } from './gloss';
import { Offline } from './offline';
import { loadRecentThemes, planSmartTimeline, recordRecentThemes, smartSlotAt, type SmartTimeline } from './director';
import { store, type Settings } from './settings';
import { loadRecents, recordRecent, updateRecentArt, type RecentTrack } from './recents';
import {
  makeSource,
  type Media,
  type Perms,
  type RemoteState,
  type SpotifyAccountState,
  type SpotifyCollection,
  type SpotifyDevice,
  type SpotifyHome,
  type SpotifyMutation,
  type SpotifyPlaybackState,
  type SpotifyQueueState,
  type SpotifyResults,
  type Track,
} from './source';

export type LyricStatus = 'idle' | 'loading' | 'found' | 'none' | 'offline' | 'instrumental';
const emptyPlayback = (): SpotifyPlaybackState => ({
  shuffle: false, repeat: 'off', liked: false, trackId: '', deviceId: '', deviceName: '', volume: -1,
});
export class Player extends EventTarget {
  readonly source = makeSource(); media: Media | null = null; song: Song | null = null; status: LyricStatus = 'idle'; hit?: LrcHit; offset = 0; bt = false;
  perms: Perms = { listener: false, overlay: false, audio: false, library: false, notifications: false, battery: false }; battery = { level: -1, charging: false }; library: Track[] = []; img: ImageBitmap | null = null; colors: Colors = DEFAULT_COLORS;
  spotifyState: SpotifyAccountState = { connected: false, clientId: '', redirectUri: 'afterglow-spotify://callback', displayName: '', busy: false, error: '' };
  spotifyHome: SpotifyHome | null = null; spotifyHomeAt = 0; spotifyResults: SpotifyResults | null = null;
  spotifyPlayback = emptyPlayback();
  spotifyQueue: SpotifyQueueState | null = null;
  spotifyDevices: SpotifyDevice[] = [];
  spotifyCollection: SpotifyCollection | null = null;
  spotifySavedIds = new Set<string>();
  lastMutation: SpotifyMutation | null = null;
  remoteState: RemoteState = { running: false, url: '', pin: '' };
  recents: RecentTrack[] = loadRecents();
  sleepUntil = 0;
  sleepEndTrack = false;
  private sleepTimer = 0;
  private trackId = ''; private album = ''; private triedAt = 0; private artId = ''; private ctl?: AbortController; private lookedUpWith = 0;
  private selection = 0;
  private artwork = 0;
  private activeLookups = 0;
  get isLookingUp() { return this.activeLookups > 0; }
  /** Smart shuffle timeline for this song; null while the person's manual pick rules. */
  smartPlan: SmartTimeline | null = null; private onStage = ''; reason = ''; private prefetched = ''; private lastRemoteLine = '';
  /** What each line means, in the person's language. */
  readonly gloss = new Gloss(this);
  /** Lyrics saved ahead of time. */
  readonly offline = new Offline(this);
  /** Called for every drawn frame. */
  onTick?: (f: Frame) => void;
  /** The style showing now, which may be Smart shuffle's choice. */
  get themeNow() { return this.onStage || store.s.theme; }
  constructor(readonly stage: Stage) { super(); store.on((s, ch) => this.apply(s, ch)); }
  private say(n = 'change') { this.dispatchEvent(new Event(n)); }

  /** Sets a bedside sleep timer (`minutes > 0`), `'track'` (pause when current track ends), or `0` to cancel. */
  setSleepTimer(mode: number | 'track') {
    clearTimeout(this.sleepTimer);
    this.sleepTimer = 0;
    this.sleepUntil = 0;
    this.sleepEndTrack = false;
    if (mode === 'track') {
      this.sleepEndTrack = true;
    } else if (mode > 0) {
      this.sleepUntil = Date.now() + mode * 60_000;
      this.sleepTimer = window.setTimeout(() => {
        this.sleepUntil = 0;
        this.sleepTimer = 0;
        this.send('pause');
        this.say('sleepTimer');
      }, mode * 60_000);
    }
    this.say('sleepTimer');
  }

  start() {
    this.apply(store.s, null);
    let last = 0; this.stage.onFrame = f => {
      this.onTick?.(f);
      if (f.now - last > 0.2 || f.seeked) {
        last = f.now;
        this.direct(f.t);
        if (this.remoteState.running) {
          const line = this.song && f.cur.line >= 0 ? this.song.lines[f.cur.line]?.text ?? '' : '';
          if (line !== this.lastRemoteLine) {
            this.lastRemoteLine = line;
            this.send('remoteSync', { line, theme: this.themeNow, smart: store.s.rotate === 'song' });
          }
        }
      }
    };
    this.source.start({
      media: m => void this.onMedia(m), spectrum: b => this.stage.beats.feed(b), perms: p => { this.perms = p; this.say(); }, battery: b => { this.battery = b; this.say(); }, library: t => { this.library = t; this.say('library'); }, notch: n => { this.stage.setNotch(n); const r = document.documentElement.style; r.setProperty('--nt', n && n.y < 4 && n.w > n.h ? n.h + 'px' : '0px'); r.setProperty('--nl', n && n.x < 4 && n.h > n.w ? n.w + 'px' : '0px'); r.setProperty('--nr', n && n.x >= 4 && n.h > n.w ? n.w + 'px' : '0px'); r.setProperty('--nb', n && n.y >= 4 && n.w > n.h ? n.h + 'px' : '0px'); },
      translated: t => this.gloss.answer(t), translator: t => this.gloss.tongues(t), queue: q => this.offline.queue(q.tracks), shared: s => this.offline.shared(s.text, s.name),
      spotify: s => {
        const wasConnected = this.spotifyState.connected;
        this.spotifyState = s;
        if (!s.connected) {
          this.spotifyHome = this.spotifyQueue = this.spotifyCollection = this.spotifyResults = null;
          this.spotifyHomeAt = 0;
          this.spotifyDevices = [];
          this.spotifySavedIds.clear();
          this.spotifyPlayback = emptyPlayback();
          this.offline.queue([], true);
        }
        this.say('spotify');
        if (s.connected && !wasConnected) {
          this.send('spotifyHome');
          this.send('spotifyPlayback');
          this.send('spotifyQueue');
        }
      },
      spotifyHome: h => {
        if (!this.spotifyState.connected) return;
        this.spotifyHome = h;
        if (h.ok) {
          this.spotifyHomeAt = Date.now();
          for (const t of h.savedTracks ?? []) if (t.id) this.spotifySavedIds.add(t.id);
        }
        this.say('spotifyHome');
      },
      spotifyTop: top => {
        if (!this.spotifyState.connected || !top.ok) return;
        this.spotifyHome = { ...(this.spotifyHome ?? { ok: true }), timeRange: top.timeRange, topTracks: top.topTracks, topArtists: top.topArtists };
        this.say('spotifyTop');
      },
      spotifySavedMap: ({ map }) => {
        if (!this.spotifyState.connected || !map) return;
        for (const [id, liked] of Object.entries(map)) {
          if (liked) this.spotifySavedIds.add(id);
          else this.spotifySavedIds.delete(id);
          if (this.spotifyPlayback.trackId === id) this.spotifyPlayback.liked = liked;
        }
        this.say('spotifySavedMap');
      },
      spotifyResults: r => { if (!this.spotifyState.connected) return; this.spotifyResults = r; this.say('spotifyResults'); },
      spotifyPlayback: pb => {
        if (!this.spotifyState.connected) return;
        this.spotifyPlayback = { ...this.spotifyPlayback, ...pb };
        if (pb.trackId !== undefined && pb.liked === undefined) {
          this.spotifyPlayback.liked = this.spotifySavedIds.has(pb.trackId);
        }
        if (pb.trackId && pb.liked !== undefined) {
          if (pb.liked) this.spotifySavedIds.add(pb.trackId);
          else this.spotifySavedIds.delete(pb.trackId);
        }
        this.say('spotifyPlayback');
      },
      spotifyQueue: q => {
        if (!this.spotifyState.connected) return;
        this.spotifyQueue = q;
        if (q.ok && q.queue?.length) this.offline.queue(q.queue.map(t => ({ title: t.title, artist: t.artist, duration: t.duration })), true);
        this.say('spotifyQueue');
      },
      spotifyDevices: d => { if (!this.spotifyState.connected) return; this.spotifyDevices = d.devices ?? []; this.say('spotifyDevices'); },
      spotifyCollection: col => { if (!this.spotifyState.connected) return; this.spotifyCollection = col; this.say('spotifyCollection'); },
      spotifyMutated: m => { if (!this.spotifyState.connected) return; this.lastMutation = m; this.say('spotifyMutated'); },
      remoteState: st => { this.remoteState = st; this.lastRemoteLine = ''; this.say('remoteState'); },
      remoteCmd: c => {
        if (c.cmd === 'theme' && c.theme) store.set({ theme: c.theme, rotate: 'off', lyricsOn: true });
        else if (c.cmd === 'rotate' && (c.mode === 'song' || c.mode === 'off')) store.set({ rotate: c.mode });
      },
      clipSaved: r => {
        const cb = this.clipWaiters.get(r.id);
        if (cb) { this.clipWaiters.delete(r.id); cb({ ok: r.ok, msg: r.msg }); }
      },
      visible: on => { this.offline.visible(on); if (on) store.reload(); on ? this.stage.run() : this.stage.pause(); this.say(); },
    });
    this.stage.run();
    // Silently pre-download pinned & popular themes during idle frames so switching never stalls.
    warmThemePool([...store.s.pinned, 'story', 'neon', 'ink', 'constellation', 'silk', 'butter', 'wall', 'codestyle', 'record', 'rose', 'messages', 'map', 'fisheye-visual', 'slot', ...THEMES.map(t => t.id)]);
  }
  private clipSeq = 0;
  private clipWaiters = new Map<number, (r: { ok: boolean; msg: string }) => void>();
  /** Streams a recorded WebM clip to Android MediaStore (Movies/Afterglow) and optionally opens Share sheet. */
  async saveClip(blob: Blob, name: string, mime: string, share: boolean): Promise<{ ok: boolean; msg: string }> {
    const id = ++this.clipSeq;
    const done = new Promise<{ ok: boolean; msg: string }>(resolve => {
      const timer = window.setTimeout(() => {
        if (this.clipWaiters.delete(id)) resolve({ ok: false, msg: 'Timed out saving clip.' });
      }, 30_000);
      this.clipWaiters.set(id, r => { clearTimeout(timer); resolve(r); });
    });
    this.send('clipStart', { id, name, mime, share });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const STEP = 192 * 1024;
    for (let o = 0; o < bytes.length; o += STEP) {
      const slice = bytes.subarray(o, Math.min(o + STEP, bytes.length));
      let bin = '';
      for (let i = 0; i < slice.length; i += 0x8000) bin += String.fromCharCode(...slice.subarray(i, Math.min(i + 0x8000, slice.length)));
      this.send('clipChunk', { id, data: btoa(bin) });
      if (o + STEP < bytes.length) await new Promise(r => setTimeout(r, 0));
    }
    this.send('clipEnd', { id });
    return done;
  }
  send(name: string, data?: object) { this.source.send(name, data); }
  /** Go to a moment of the lyrics. `t` is song time as the lines have it. */
  seekTo(t: number) { this.send('seek', { pos: Math.max(0, t - this.stage.offset), key: this.media?.key }); }
  get track(): TrackInfo | null { const m = this.media; return m ? { title: m.title, artist: m.artist, album: m.album, duration: m.duration } : null; }

  private syncBeatDelay() {
    const s = store.s, use = s.lightDelay === 'match' || (s.lightDelay === 'auto' && this.bt);
    this.stage.beats.setDelay(use && s.latency < 0 ? -s.latency : 0);
  }
  private plan(s: Song | null) {
    this.smartPlan = null; this.reason = ''; this.prefetched = '';
    if (!s || !s.lines.length || store.s.rotate !== 'song') return;
    const pal = this.img ? this.colors : null;
    this.smartPlan = planSmartTimeline(s, read(s), pal, loadRecentThemes(), new Set(store.s.excludedThemes));
    recordRecentThemes(this.smartPlan.slots.map(x => x.theme));
    const first = this.smartPlan.slots[0]?.theme;
    const second = this.smartPlan.slots[1]?.theme;
    if (first) preloadTheme(first);
    if (second) preloadTheme(second);
  }

  private async onMedia(m: Media | null) {
    if (m && !m.title) m = m.artist ? { ...m, title: m.artist, artist: m.appLabel } : null;
    this.media = m; this.bt = !!m?.bt; this.syncBeatDelay();
    if (!m) {
      this.selection++;
      this.artwork++;
      this.trackId = this.album = this.artId = '';
      this.img = null;
      this.stage.setCover(null);
      this.recolor();
      this.ctl?.abort();
      this.stage.setTrack(null);
      this.stage.clock.sync(0, false, 1, 0, true);
      this.hit = undefined;
      this.offset = 0;
      this.stage.offset = store.s.latency;
      this.song = this.smartPlan = null;
      this.reason = '';
      this.status = 'idle';
      this.gloss.follow(null);
      void this.stage.setSong(null);
      this.say();
      return;
    }
    // The album often comes late; that is still the same song.
    const id = JSON.stringify([m.key, m.title, m.artist]);
    const hadTrack = !!this.trackId;
    const fresh = id !== this.trackId || (!!m.album && !!this.album && m.album !== this.album);
    if (fresh && hadTrack && this.sleepEndTrack) {
      this.sleepEndTrack = false;
      this.send('pause');
      this.say('sleepTimer');
    }
    this.trackId = id;
    this.album = m.album || (fresh ? '' : this.album);
    if (fresh) {
      this.selection++;
      this.img = null;
      this.stage.setCover(null);
      this.recolor();
    }
    if (fresh && m.title) {
      this.recents = recordRecent({ title: m.title, artist: m.artist, album: m.album, duration: m.duration, art: m.art });
      if (this.source.native && this.spotifyState.connected) {
        this.send('spotifyPlayback');
        this.send('spotifyQueue');
      }
    }
    const force = fresh || (m.snap ?? (m.playing !== this.stage.clock.playing || Math.abs((m.speed || 1) - this.stage.clock.speed) > 0.01));
    this.stage.clock.sync(m.pos, m.playing, m.speed || 1, (m.ageMs || 0) / 1000, force);
    this.stage.setTrack({ title: m.title, artist: m.artist, album: m.album, duration: m.duration });
    // Some apps report the length late: look again once it is known.
    if (fresh) void this.lookup(m); else if (!m.song && ((!this.lookedUpWith && m.duration > 0) || (this.status === 'offline' && Date.now() - this.triedAt > 20e3))) void this.lookup(m, true);
    if (m.art !== this.artId || fresh) void this.loadArt(m);
    this.say();
  }
  /** `quiet`: look again without taking away what is on screen. `fresh`: ask the service, whatever is saved. */
  private async lookup(m: Media, quiet = false, fresh = false) {
    quiet &&= this.status !== 'loading'; this.ctl?.abort(); const ctl = (this.ctl = new AbortController()), t = this.track!; this.lookedUpWith = m.duration; this.triedAt = Date.now(); if (!quiet) { this.hit = undefined; this.offset = 0; }
    if (m.song) return this.setSong(m.song, 'found');
    if (!quiet) { this.status = 'loading'; this.song = null; this.smartPlan = null; this.reason = ''; this.gloss.follow(null); void this.stage.setSong(null); this.say(); }
    // Keep the screen alive immediately if the lookup takes more than a moment.
    const wait = setTimeout(() => { if (this.status === 'loading' && !ctl.signal.aborted) void this.stage.setSong(fallbackSong(t)); }, 350);
    // The same lyrics once more, from the service or for the length that is known now: leave the stage alone.
    const show = (r: Found) => {
      const same = r.status === 'found' && this.status === 'found' && !!r.hit &&
        r.hit.id === this.hit?.id && r.song.sync !== 'none' && r.song.sync === this.song?.sync &&
        r.song.title === this.song.title && r.song.duration === this.song.duration;
      this.hit = r.hit;
      this.offset = r.offset;
      if (same) this.stage.offset = this.offset + store.s.latency;
      else this.setSong(r.song, r.status);
    };
    this.activeLookups++;
    try { const r = await lyricsFor(t, store.s.script, ctl.signal, { fresh, early: r => { if (!ctl.signal.aborted && !quiet) show(r); } }); if (ctl.signal.aborted || (quiet && r.status !== 'found' && this.status !== 'offline')) return; show(r); } catch { /* a newer track took over */ } finally { this.activeLookups--; clearTimeout(wait); }
  }
  private setSong(s: Song, st: LyricStatus) { this.song = s; this.status = st; this.plan(s); this.stage.offset = this.offset + store.s.latency; this.direct(); this.gloss.follow(st === 'found' ? s : null); void this.stage.setSong(s); this.say(); }
  /** Search again, forgetting what was found or pasted. `keepOwn` keeps lyrics chosen by hand (after a change of script). */
  retry(keepOwn = false) {
    const t = this.track;
    if (!t || this.media?.song) return;
    const choice = ++this.selection;
    void amend('lyr:' + trackKey(t), v => v?.none ? { ...v, none: undefined } : undefined).then(() => {
      if (choice === this.selection && this.media) void this.lookup(this.media, false, !keepOwn);
    });
  }
  candidates() { return findLyrics(this.track!, store.s.script); }
  async choose(h: LrcHit) {
    const t = this.track;
    if (!t) return;
    const choice = ++this.selection;
    const hit = await hydrateHit(h);
    if (choice !== this.selection) return;
    const song = songFromHit(hit, t);
    if (song) await this.useLyrics(t, song, { hit, own: true }, choice);
  }
  async paste(text: string) {
    const t = this.track;
    if (!t) return false;
    const song = songFromText(text, t);
    if (!song) return false;
    await this.useLyrics(t, song, { text }, ++this.selection);
    return true;
  }
  private async useLyrics(t: TrackInfo, song: Song, data: Saved, choice: number) {
    this.ctl?.abort();
    await save('lyr:' + trackKey(t), { ...data, offset: 0, title: t.title, artist: t.artist, at: Date.now() });
    if (choice !== this.selection) return;
    this.hit = data.hit;
    this.offset = 0;
    this.setSong(song, 'found');
  }
  async nudge(d: number) { this.offset = Math.round((this.offset + d) * 10) / 10; this.stage.offset = this.offset + store.s.latency; this.say(); const t = this.track; if (!t || this.media?.song) return; const offset = this.offset; await amend('lyr:' + trackKey(t), v => ({ ...v, offset })); }

  private async loadArt(m: Media) {
    const request = ++this.artwork;
    this.artId = m.art;
    let img: ImageBitmap | null = null;
    try { img = m.image ? await m.image() : m.art ? await createImageBitmap(await (await fetch(m.art)).blob()) : null; } catch { img = null; }
    if (request !== this.artwork) {
      img?.close();
      return;
    }
    this.img = img;
    this.stage.setCover(img);
    this.recolor();
    if (img && m.title) {
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = 96;
        cv.getContext('2d')!.drawImage(img, 0, 0, 96, 96);
        const thumb = cv.toDataURL('image/jpeg', 0.72);
        this.recents = updateRecentArt(m.title, m.artist, thumb);
      } catch { /* tainted canvas */ }
    }
    this.say('art');
  }
  /** Follow Smart shuffle's lyric-matched style timeline, switching smoothly just before a line/section starts. */
  private direct(t = this.stage.clock.get() + this.stage.offset) {
    const s = store.s; let want = s.theme, reason = '';
    if (this.smartPlan) {
      const slot = smartSlotAt(this.smartPlan, t + 0.35);
      if (slot) {
        want = slot.theme;
        const sig = signatureOf(this.song);
        reason = sig ? `${sig.label} · ${slot.reason}` : slot.reason;
      }
      const ahead = smartSlotAt(this.smartPlan, t + 5.5);
      if (ahead && ahead.theme !== want && ahead.theme !== this.prefetched) { this.prefetched = ahead.theme; preloadTheme(ahead.theme); }
    }
    const reasonChanged = reason !== this.reason;
    this.reason = reason;
    this.show(s.lyricsOn ? want : '');
    if (reasonChanged) this.say();
  }
  private show(id: string) {
    if (this.onStage === id && this.stage.themeId === id) return; this.onStage = id; const info = THEMES.find(t => t.id === id); this.stage.env.opts.scenery = info?.fixed ? 'soft' : 'full';
    this.stage.setTheme(id).catch(e => { console.error(e); if (store.s.theme !== 'silk') store.set({ theme: 'silk' }); }); this.say();
  }
  recolor() {
    const s = store.s; let c: Colors;
    if (this.img) c = paletteOf(this.img); else if (this.media) { let h = 0; for (const ch of this.media.title + this.media.artist) h = (h * 31 + ch.codePointAt(0)!) % 360; c = { text: hex(fromHsl([h, 0.4, 0.72])), accent: hex(fromHsl([h, 0.5, 0.5])), bright: '#ffffff', bg: '#07080b', rimA: hex(fromHsl([h, 0.9, 0.6])), rimB: hex(fromHsl([h + 55, 0.9, 0.62])), swatches: [] }; } else c = { ...DEFAULT_COLORS };
    if (!s.matchCover) c = { ...c, text: s.text, accent: s.accent, bright: s.bright };
    if (s.rimOverride) c = { ...c, rimA: s.rimA, rimB: s.rimB };
    this.colors = c; this.stage.setColors(c);
    const root = document.documentElement.style;
    root.setProperty('--accent', c.accent || '#8db4ff');
    root.setProperty('--accent-soft', c.accent?.startsWith('#') && c.accent.length === 7 ? `${c.accent}38` : 'rgba(141,180,255,0.22)');
    this.say('colors');
  }

  private apply(s: Settings, ch: Set<keyof Settings> | null) {
    const has = (...k: (keyof Settings)[]) => !ch || k.some(x => ch.has(x)), st = this.stage;
    if (has('microdots')) { st.env.opts.microdots = s.microdots; } if (has('reduceMotion')) st.env.reduceMotion = s.reduceMotion; if (has('scale')) st.env.scale = s.scale;
    if (has('scale', 'microdots', 'reduceMotion')) st.restyle();
    if (has('font')) void st.setFont(fontById(s.font));
    if (has('quality') && st.quality !== s.quality) st.setQuality(s.quality);
    if (has('fps')) st.fps = s.fps;
    if (has('dim')) st.coverDim = s.dim; if (has('latency')) st.offset = this.offset + s.latency;
    if (has('latency', 'lightDelay')) this.syncBeatDelay();
    // Picking a style by hand wins until the next song.
    if (ch?.has('theme')) { this.smartPlan = null; this.reason = ''; this.prefetched = ''; }
    if (ch?.has('rotate') || ch?.has('excludedThemes')) this.plan(this.song);
    if (has('theme', 'lyricsOn', 'rotate', 'excludedThemes')) this.direct(); if (has('scenery')) st.setScenery(s.scenery); if (has('titles')) st.titlesOn = s.titles; if (has('pen')) st.penOn = s.pen; if (has('saveDoodles')) st.pen.saveOn = s.saveDoodles; if (has('camera')) st.cameraOn = s.camera; if (has('depth')) st.setDepth(s.depth);
    if (has('cover')) st.setCoverStyle(s.cover).catch(console.error);
    if (has('rim')) void st.setRim(s.rim); if (has('matchCover', 'text', 'accent', 'bright', 'rimOverride', 'rimA', 'rimB')) this.recolor();
    if (has('native')) this.send('config', s.native); if (has('keepAwake')) this.send('keepAwake', { on: s.keepAwake }); if (has('brightness')) this.send('brightness', { v: s.brightness }); if (has('orientation')) this.send('orientation', { mode: s.orientation });
    if (ch && (ch.has('gloss') || ch.has('glossTo') || ch.has('glossCell'))) this.gloss.changed(); if (ch?.has('ahead')) this.offline.changed();
    if (ch?.has('script')) this.retry(true);
  }
}
