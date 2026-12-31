/** Authentic zero-lag Spotify tablet hub: Home, Recents, Search, Library, Collections, Queue, Devices, Shuffle/Repeat/Like. */
import './spotify.css';
import { searchCatalog, type LrcHit } from '../core/lyrics';
import { mostPlayedRecents, type RecentTrack } from '../app/recents';
import type { SpotifyAlbum, SpotifyArtist, SpotifyCollection, SpotifyPlaylist, SpotifyTrack } from '../app/source';
import type { Player } from '../app/player';
import { button, h, icon } from './dom';

const RECENT_KEY = 'afterglow.spotifyRecent';
const MAX_RECENT = 8;

type Tab = 'home' | 'recents' | 'library' | 'queue' | 'devices' | 'collection';
type SearchFilter = 'all' | 'tracks' | 'artists' | 'albums' | 'playlists';

const fmt = (s: number) => {
  s = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(s / 60), x = String(s % 60).padStart(2, '0');
  return `${m}:${x}`;
};

const greeting = () => {
  const hr = new Date().getHours();
  if (hr < 5) return 'Late night listening';
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
};

const svgIcon = (path: string, viewBox = '0 0 24 24', fill = 'currentColor', stroke = 'none') => {
  const s = h('span', { 'aria-hidden': 'true', style: 'display:inline-flex;align-items:center;justify-content:center' });
  s.innerHTML = `<svg class="sp-svg" viewBox="${viewBox}" fill="${fill}" stroke="${stroke}" stroke-width="${stroke === 'none' ? 0 : 2}" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  return s;
};

const ICONS = {
  home: () => svgIcon('<path d="M12.5 3.247a1 1 0 0 0-1 0L4 7.577V20h4.5v-6a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6H20V7.577l-7.5-4.33z"/>'),
  search: () => svgIcon('<path d="M10.533 1.279c-5.18 0-9.407 4.14-9.407 9.279s4.226 9.279 9.407 9.279c2.234 0 4.29-.77 5.907-2.058l4.353 4.353a1 1 0 1 0 1.414-1.414l-4.344-4.344a9.157 9.157 0 0 0 2.077-5.816c0-5.14-4.226-9.28-9.407-9.28zM3.126 10.558c0-4.026 3.314-7.279 7.407-7.279 4.093 0 7.407 3.253 7.407 7.279 0 4.026-3.314 7.279-7.407 7.279-4.093 0-7.407-3.253-7.407-7.279z"/>'),
  library: () => svgIcon('<path d="M3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1zM15.5 2.134A1 1 0 0 0 14 3v18a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6.464a1 1 0 0 0-.5-.866l-6-3.464zM9 2a1 1 0 0 0-1 1v18a1 1 0 1 0 2 0V3a1 1 0 0 0-1-1z"/>'),
  queue: () => svgIcon('<path d="M4 6h16M4 12h10M4 18h10M18 14v6M15 17h6"/>', '0 0 24 24', 'none', 'currentColor'),
  heart: (filled = false) => svgIcon('<path d="M12 20.6s-7.4-4.5-9.2-8.8C1.2 8 3.6 4.5 7.3 4.5c2 0 3.7 1.1 4.7 2.8 1-1.7 2.7-2.8 4.7-2.8 3.7 0 6.1 3.5 4.5 7.3-1.8 4.3-9.2 8.8-9.2 8.8z"/>', '0 0 24 24', filled ? 'currentColor' : 'none', 'currentColor'),
  shuffle: () => svgIcon('<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>', '0 0 24 24', 'none', 'currentColor'),
  repeat: (one = false) => svgIcon(one ? '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3M11 10h1v4"/>' : '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>', '0 0 24 24', 'none', 'currentColor'),
  plus: () => svgIcon('<path d="M12 5v14M5 12h14"/>', '0 0 24 24', 'none', 'currentColor'),
  devices: () => svgIcon('<rect x="3" y="4" width="12" height="9" rx="1.5"/><path d="M6 17h6M17 8h4v12h-4z"/>', '0 0 24 24', 'none', 'currentColor'),
  back: () => svgIcon('<path d="M15 18l-6-6 6-6"/>', '0 0 24 24', 'none', 'currentColor'),
  vol: () => svgIcon('<path d="M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>', '0 0 24 24', 'none', 'currentColor'),
};

export function spotifyMark() {
  const s = h('span', { class: 'sp-mark', 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.59 14.42a.62.62 0 0 1-.86.21c-2.35-1.44-5.31-1.76-8.8-.96a.62.62 0 1 1-.28-1.22c3.82-.87 7.1-.5 9.73 1.11.3.18.39.56.21.86Zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 0 1-.45-1.49c3.64-1.1 8.15-.57 11.24 1.33.36.22.48.7.25 1.07Zm.11-2.83C14.7 8.95 9.38 8.77 6.3 9.7a.93.93 0 0 1-.54-1.78c3.54-1.07 9.41-.86 13.11 1.33a.93.93 0 0 1-.95 1.62Z"/></svg>`;
  return s;
}

export function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(q: string) {
  const clean = q.trim();
  if (!clean) return;
  try {
    const next = [clean, ...loadRecentSearches().filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch { /* storage blocked */ }
}

const thumbEl = (art: string, cls: string) =>
  h('span', { class: cls }, art && (/^https:/.test(art) || /^data:image\//.test(art)) ? h('img', { src: art, alt: '', loading: 'lazy' }) : icon('music-notes'));

const playFab = () => h('span', { class: 'sp-fab', 'aria-hidden': 'true' }, icon('play'));

const eqBars = () => h('span', { class: 'sp-eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));

export class SpotifySheet {
  readonly el = h('div', { class: 'sheet sp-sheet', role: 'dialog', 'aria-label': 'Spotify Home, Recents, Search, and Library' });
  private ambient = h('div', { class: 'sp-ambient' });
  private backB = h('button', { type: 'button', class: 'sp-back', 'aria-label': 'Back', onclick: () => { this.tab = this.prevTab; this.renderNav(); this.renderPills(); this.renderBody(); } }, ICONS.back());
  private input = h('input', { type: 'search', placeholder: 'What do you want to play?', 'aria-label': 'Search Spotify', autocomplete: 'off', enterkeyhint: 'play' });
  private clearB = h('button', { type: 'button', class: 'sp-clear', 'aria-label': 'Clear search', onclick: () => { this.input.value = ''; this.clearB.hidden = true; this.playB.disabled = true; this.results = []; this.spTracks = []; this.spArtists = []; this.spAlbums = []; this.spPlaylists = []; this.state = 'idle'; this.renderPills(); this.renderBody(); this.input.focus(); } }, icon('x'));
  private playB = h('button', { type: 'button', class: 'sp-playbtn', onclick: () => this.submit() }, icon('play'), h('span', { class: 'lbl' }, 'Play'));
  private acctWrap = h('div', { class: 'sp-head-right' });
  private navBox = h('div', { class: 'sp-nav' });
  private railLib = h('div', { class: 'sp-rail-list' });
  private pills = h('div', { class: 'sp-pills' });
  private body = h('div', { class: 'sp-body' });

  private artBox = h('div', { class: 'sp-art' }, icon('music-notes'));
  private nowTitle = h('div', { class: 'tt', dir: 'auto' });
  private nowArtist = h('div', { class: 'ta', dir: 'auto' });
  private likeB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Save to Liked Songs', title: 'Save to Liked Songs', onclick: () => this.toggleLike() }, ICONS.heart(false));
  private shuffleB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Shuffle', title: 'Shuffle', onclick: () => this.toggleShuffle() }, ICONS.shuffle());
  private repeatB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Repeat', title: 'Repeat', onclick: () => this.cycleRepeat() }, ICONS.repeat(false));
  private queueB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Queue', title: 'Queue', onclick: () => this.go('queue') }, ICONS.queue());
  private devB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Connect to a device', title: 'Devices', onclick: () => this.go('devices') }, ICONS.devices());
  private volBar = h('input', { type: 'range', min: 0, max: 100, step: 1, value: 60, 'aria-label': 'Volume' });
  private bar = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, 'aria-label': 'Song position' });
  private tA = h('span', {}, '0:00');
  private tB = h('span', {}, '');
  private ppB = button('Play or pause', [icon('play')], () => this.p.send('toggle'), 'sp-main');

  private tab: Tab = 'home';
  private prevTab: Tab = 'home';
  private searchFilter: SearchFilter = 'all';
  private results: LrcHit[] = [];
  private spTracks: SpotifyTrack[] = [];
  private spArtists: SpotifyArtist[] = [];
  private spAlbums: SpotifyAlbum[] = [];
  private spPlaylists: SpotifyPlaylist[] = [];
  private colLoading = false;
  private colTarget: { kind: 'playlist' | 'album' | 'artist'; uri: string; name: string; subtitle: string; art: string } | null = null;
  private state: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  private showSetup = false;
  private showNewPl = false;
  private draftClientId = '';
  private clientInput: HTMLInputElement | null = null;
  private deb = 0;
  private ctl?: AbortController;
  private timer = 0;
  private seeking = false;
  private trackKey?: string;
  private held = 0;
  private drawnArt = -1;
  private loadingHome = false;
  private wasHeld = false;

  private onChange = () => this.syncNow();
  private onArt = () => { this.drawnArt = -1; this.syncNow(); };
  private onColors = () => this.syncWash();
  private onSpotify = () => {
    if (this.p.spotifyState.connected) {
      this.showSetup = false;
      if (!this.p.spotifyHome) { this.loadingHome = true; this.p.send('spotifyHome'); }
      this.p.send('spotifyPlayback');
    }
    this.renderAcct();
    this.renderRailLib();
    this.renderPills();
    this.renderBody();
  };
  private onHome = () => { this.loadingHome = false; this.renderRailLib(); this.renderBody(); };
  private onPlayback = () => this.syncPlaybackControls();
  private onQueue = () => { if (this.tab === 'queue') this.renderBody(); };
  private onDevices = () => { if (this.tab === 'devices') this.renderBody(); };
  private onCollection = () => { this.colLoading = false; if (this.tab === 'collection') this.renderBody(); };
  private onMutated = () => {
    const m = this.p.lastMutation;
    if (!m) return;
    if (!m.ok) return this.notify('Spotify rejected that change — try logging out & signing in once to grant playlist permissions.');
    if (m.kind === 'createPlaylist') { this.showNewPl = false; this.notify(`Created playlist “${m.name || 'New playlist'}”`); this.renderBody(); }
    else if (m.kind === 'addToPlaylist') this.notify('Added to playlist');
    else if (m.kind === 'removeFromPlaylist') {
      if (this.p.spotifyCollection?.ok && m.uri) {
        this.p.spotifyCollection = { ...this.p.spotifyCollection, tracks: this.p.spotifyCollection.tracks.filter(x => x.uri !== m.uri) };
      }
      this.notify('Removed from playlist');
      this.renderBody();
    } else if (m.kind === 'saveAlbum') this.notify(m.save ? 'Saved album to Your Library' : 'Removed album from Your Library');
    else if (m.kind === 'followArtist') this.notify(m.follow ? 'Following artist' : 'Unfollowed artist');
  };
  private onResults = () => {
    const r = this.p.spotifyResults;
    const q = this.input.value.trim();
    if (!r || r.query.trim().toLowerCase() !== q.toLowerCase()) return;
    if (r.ok) {
      this.spTracks = r.tracks ?? [];
      this.spArtists = r.artists ?? [];
      this.spAlbums = r.albums ?? [];
      this.spPlaylists = r.playlists ?? [];
      this.state = 'done';
      this.renderBody();
    } else {
      void this.runLrcSearch(q);
    }
  };

  constructor(private p: Player, private onClose: () => void, private notify: (msg: string) => void) {
    this.clearB.hidden = true;
    this.playB.disabled = true;
    this.backB.hidden = true;

    const rail = h('aside', { class: 'sp-rail' },
      h('div', { class: 'sp-rail-card' },
        h('div', { class: 'sp-brand', style: 'display:flex;padding:4px 10px 10px' }, spotifyMark(), h('span', {}, 'Spotify')),
        this.navBox,
      ),
      h('div', { class: 'sp-rail-card sp-rail-lib' },
        h('div', { class: 'sp-rail-head' }, h('span', {}, 'Your Library'),
          h('div', { style: 'display:flex;gap:2px' },
            h('button', { type: 'button', class: 'sp-ico-b', title: 'Create new playlist', 'aria-label': 'Create playlist', onclick: () => { if (!this.p.spotifyState.connected) return this.notify('Connect Spotify to create playlists'); this.showNewPl = !this.showNewPl; this.tab = 'library'; this.renderNav(); this.renderPills(); this.renderBody(); } }, ICONS.plus()),
            h('button', { type: 'button', class: 'sp-ico-b', title: 'Refresh library', onclick: () => { if (this.p.spotifyState.connected) { this.loadingHome = true; this.p.send('spotifyHome'); this.renderBody(); } else { this.notify('Connect Spotify to sync your library'); } } }, icon('arrows-clockwise')),
          ),
        ),
        this.railLib,
      ),
    );

    const head = h('div', { class: 'sp-head' },
      this.backB,
      h('div', { class: 'sp-brand' }, spotifyMark(), h('span', {}, 'Spotify')),
      h('div', { class: 'sp-bar' }, icon('magnifying-glass'), this.input, this.clearB, this.playB),
      this.acctWrap,
    );

    const mainPane = h('section', { class: 'sp-main-pane' }, this.ambient, head, this.pills, this.body);
    const frame = h('div', { class: 'sp-frame' }, rail, mainPane);

    const footer = h('div', { class: 'sp-player' },
      h('div', { class: 'sp-p-left' }, this.artBox, h('div', { class: 'sp-now' }, this.nowTitle, this.nowArtist), this.likeB),
      h('div', { class: 'sp-p-mid' },
        h('div', { class: 'sp-ctl' },
          this.shuffleB,
          button('Previous', [icon('rewind')], () => this.p.send('prev')),
          this.ppB,
          button('Next', [icon('fast-forward')], () => this.p.send('next')),
          this.repeatB,
        ),
        h('div', { class: 'sp-prog' }, this.tA, this.bar, this.tB),
      ),
      h('div', { class: 'sp-p-right' },
        this.queueB,
        this.devB,
        h('div', { class: 'sp-vol' }, ICONS.vol(), this.volBar),
        h('button', { type: 'button', class: 'sp-open', title: 'Open Spotify app', onclick: () => this.p.send('openPlayer') }, icon('arrow-square-out'), h('span', {}, 'Open')),
      ),
    );

    this.el.append(frame, footer);

    this.input.addEventListener('input', () => {
      const q = this.input.value.trim();
      this.clearB.hidden = !q;
      this.playB.disabled = !q;
      this.schedule(q);
    });
    this.input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.submit(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    });
    this.bar.addEventListener('input', () => {
      this.seeking = true;
      this.tA.textContent = fmt(+this.bar.value * (this.p.media?.duration ?? 0));
      this.bar.style.setProperty('--p', `${+this.bar.value * 100}%`);
    });
    this.bar.addEventListener('change', () => {
      if (!this.seeking || this.bar.disabled) return;
      this.seeking = false;
      this.held = Date.now() + 1200;
      this.p.send('seek', { pos: +this.bar.value * (this.p.media?.duration ?? 0), key: this.p.media?.key });
    });
    this.bar.addEventListener('pointercancel', () => { this.seeking = false; });
    this.volBar.addEventListener('input', () => {
      this.volBar.style.setProperty('--p', `${this.volBar.value}%`);
    });
    this.volBar.addEventListener('change', () => {
      const v = +this.volBar.value;
      if (this.p.source.native && this.p.spotifyState.connected && this.p.spotifyPlayback.deviceId) {
        this.p.send('spotifyVolume', { percent: v });
      } else {
        this.p.send('volume', { v: v / 100 });
      }
    });
  }

  open(host: HTMLElement) {
    // Pause the hidden 4K stage while the opaque Spotify app is open so scrolling runs at locked 120 FPS!
    this.wasHeld = this.p.stage.held;
    this.p.stage.held = true;
    this.p.stage.pause();

    host.append(this.el);
    requestAnimationFrame(() => { this.el.classList.add('on'); });
    this.p.addEventListener('change', this.onChange);
    this.p.addEventListener('art', this.onArt);
    this.p.addEventListener('colors', this.onColors);
    this.p.addEventListener('spotify', this.onSpotify);
    this.p.addEventListener('spotifyHome', this.onHome);
    this.p.addEventListener('spotifyPlayback', this.onPlayback);
    this.p.addEventListener('spotifyQueue', this.onQueue);
    this.p.addEventListener('spotifyDevices', this.onDevices);
    this.p.addEventListener('spotifyCollection', this.onCollection);
    this.p.addEventListener('spotifyMutated', this.onMutated);
    this.p.addEventListener('spotifyResults', this.onResults);

    if (this.p.source.native && this.p.spotifyState.connected) {
      // Cache Home for 60s so opening the Spotify hub feels instantaneous without API lag.
      if (!this.p.spotifyHome?.ok || Date.now() - this.p.spotifyHomeAt > 60_000) {
        this.loadingHome = true;
        this.p.send('spotifyHome');
      }
      this.p.send('spotifyPlayback');
    }

    this.syncWash();
    this.syncNow();
    this.syncPlaybackControls();
    this.renderAcct();
    this.renderNav();
    this.renderRailLib();
    this.renderPills();
    this.renderBody();
    this.timer = window.setInterval(() => this.tick(), 300);
  }

  close() {
    clearTimeout(this.deb);
    clearInterval(this.timer);
    this.ctl?.abort();
    this.p.removeEventListener('change', this.onChange);
    this.p.removeEventListener('art', this.onArt);
    this.p.removeEventListener('colors', this.onColors);
    this.p.removeEventListener('spotify', this.onSpotify);
    this.p.removeEventListener('spotifyHome', this.onHome);
    this.p.removeEventListener('spotifyPlayback', this.onPlayback);
    this.p.removeEventListener('spotifyQueue', this.onQueue);
    this.p.removeEventListener('spotifyDevices', this.onDevices);
    this.p.removeEventListener('spotifyCollection', this.onCollection);
    this.p.removeEventListener('spotifyMutated', this.onMutated);
    this.p.removeEventListener('spotifyResults', this.onResults);

    this.p.stage.held = this.wasHeld;
    if (!this.wasHeld) this.p.stage.run();

    this.el.classList.remove('on');
    setTimeout(() => this.el.remove(), 220);
    this.onClose();
  }

  private go(tab: Tab) {
    if (tab !== 'collection') this.prevTab = this.tab === 'collection' ? this.prevTab : this.tab;
    this.tab = tab;
    if (this.input.value.trim()) {
      this.input.value = '';
      this.clearB.hidden = true;
      this.playB.disabled = true;
      this.results = [];
      this.spTracks = [];
      this.spArtists = [];
      this.spAlbums = [];
      this.spPlaylists = [];
      this.state = 'idle';
    }
    if (tab === 'queue' && this.p.source.native && this.p.spotifyState.connected) this.p.send('spotifyQueue');
    if (tab === 'devices' && this.p.source.native && this.p.spotifyState.connected) this.p.send('spotifyDevices');
    this.renderNav();
    this.renderRailLib();
    this.renderPills();
    this.renderBody();
  }

  private openCollection(kind: 'playlist' | 'album' | 'artist', uri: string, name: string, subtitle: string, art: string) {
    if (!this.p.source.native || !this.p.spotifyState.connected) {
      this.playSpotify(uri, name, '', subtitle, '');
      return;
    }
    this.prevTab = this.tab === 'collection' ? this.prevTab : this.tab;
    this.tab = 'collection';
    this.colTarget = { kind, uri, name, subtitle, art };
    this.colLoading = true;
    this.p.send('spotifyCollection', { kind, uri, name, subtitle, art });
    this.renderNav();
    this.renderPills();
    this.renderBody();
  }

  private toggleLike() {
    const pb = this.p.spotifyPlayback;
    if (!this.p.source.native || !this.p.spotifyState.connected || !pb.trackId) {
      return this.notify('Connect Spotify while a track plays to save to Liked Songs');
    }
    const next = !pb.liked;
    this.p.spotifyPlayback = { ...pb, liked: next };
    this.syncPlaybackControls();
    this.p.send('spotifyLike', { id: pb.trackId, like: next });
    this.notify(next ? 'Added to Liked Songs' : 'Removed from Liked Songs');
  }

  private toggleShuffle() {
    const pb = this.p.spotifyPlayback;
    if (!this.p.source.native || !this.p.spotifyState.connected) return this.notify('Connect Spotify to toggle shuffle');
    const next = !pb.shuffle;
    this.p.spotifyPlayback = { ...pb, shuffle: next };
    this.syncPlaybackControls();
    this.p.send('spotifyShuffle', { state: next });
    this.notify(next ? 'Shuffle on' : 'Shuffle off');
  }

  private cycleRepeat() {
    const pb = this.p.spotifyPlayback;
    if (!this.p.source.native || !this.p.spotifyState.connected) return this.notify('Connect Spotify to change repeat mode');
    const next = pb.repeat === 'off' ? 'context' : pb.repeat === 'context' ? 'track' : 'off';
    this.p.spotifyPlayback = { ...pb, repeat: next };
    this.syncPlaybackControls();
    this.p.send('spotifyRepeat', { state: next });
    this.notify({ off: 'Repeat off', context: 'Repeat on', track: 'Repeat one' }[next]);
  }

  private queueTrack(uri: string, title: string) {
    if (!this.p.source.native || !this.p.spotifyState.connected || !uri.startsWith('spotify:track:')) {
      return this.notify('Connect Spotify to add songs to your live queue');
    }
    this.p.send('spotifyAddQueue', { uri });
    this.notify(`Added “${title}” to queue`);
  }

  private syncWash() {
    const c = this.p.colors?.accent || '#1ed760';
    const wash = c.startsWith('#') && c.length === 7 ? `${c}3c` : 'rgba(30,215,96,0.22)';
    this.el.style.setProperty('--sp-wash', wash);
  }

  private syncPlaybackControls() {
    const pb = this.p.spotifyPlayback;
    this.likeB.replaceChildren(ICONS.heart(pb.liked));
    this.likeB.classList.toggle('on', pb.liked);
    this.shuffleB.classList.toggle('on', pb.shuffle);
    this.repeatB.replaceChildren(ICONS.repeat(pb.repeat === 'track'));
    this.repeatB.classList.toggle('on', pb.repeat !== 'off');
    this.queueB.classList.toggle('on', this.tab === 'queue');
    this.devB.classList.toggle('on', this.tab === 'devices' || !!pb.deviceName);
    this.devB.title = pb.deviceName ? `Playing on ${pb.deviceName}` : 'Connect to a device';
    if (pb.volume >= 0) {
      this.volBar.value = String(pb.volume);
      this.volBar.style.setProperty('--p', `${pb.volume}%`);
    }
  }

  private renderAcct() {
    const st = this.p.spotifyState;
    const btns = st.connected
      ? [
          h('button', { type: 'button', class: 'sp-acct-pill', onclick: () => { this.loadingHome = true; this.p.send('spotifyHome'); this.p.send('spotifyPlayback'); this.renderBody(); } }, h('span', { class: 'sp-dot' }), st.displayName || 'Connected'),
          h('button', { type: 'button', class: 'sp-acct-pill', onclick: () => this.p.send('spotifyDisconnect') }, 'Log out'),
        ]
      : [
          h('button', { type: 'button', class: this.showSetup ? 'sp-acct-pill' : 'sp-acct-pill green', onclick: () => { this.showSetup = !this.showSetup; this.renderAcct(); this.renderBody(); } }, this.showSetup ? 'Hide setup' : 'Connect account'),
        ];
    this.acctWrap.replaceChildren(...btns,
      h('button', { type: 'button', class: 'sp-close', 'aria-label': 'Close', title: 'Close', onclick: () => this.close() }, icon('x')),
    );
  }

  private renderNav() {
    const item = (id: Tab, label: string, ic: HTMLElement) => h('button', {
      type: 'button', class: this.tab === id && !this.input.value.trim() ? 'sp-nav-btn on' : 'sp-nav-btn',
      onclick: () => this.go(id),
    }, ic, h('span', {}, label));
    this.navBox.replaceChildren(
      item('home', 'Home', ICONS.home()),
      h('button', { type: 'button', class: this.input.value.trim() ? 'sp-nav-btn on' : 'sp-nav-btn', onclick: () => this.input.focus() }, ICONS.search(), h('span', {}, 'Search')),
      item('library', 'Your Library', ICONS.library()),
      item('queue', 'Queue', ICONS.queue()),
    );
    this.backB.hidden = this.tab !== 'collection';
    this.syncPlaybackControls();
  }

  private renderRailLib() {
    const rows: HTMLElement[] = [];
    const likedCount = this.p.spotifyHome?.savedTracks?.length ?? 0;
    rows.push(h('button', { type: 'button', class: this.tab === 'library' ? 'sp-lib-item on' : 'sp-lib-item', onclick: () => this.go('library') },
      h('span', { class: 'sp-lib-art liked' }, ICONS.heart(true)),
      h('span', { class: 'sp-lib-meta' }, h('div', { class: 'tt' }, 'Liked Songs'), h('div', { class: 'ta' }, likedCount ? `${likedCount} songs` : 'Playlist')),
    ));
    for (const pl of this.p.spotifyHome?.playlists ?? []) {
      const on = this.tab === 'collection' && this.colTarget?.uri === pl.uri;
      rows.push(h('button', { type: 'button', class: on ? 'sp-lib-item on' : 'sp-lib-item', onclick: () => this.openCollection('playlist', pl.uri, pl.name, pl.owner || 'Playlist', pl.art) },
        thumbEl(pl.art, 'sp-lib-art'),
        h('span', { class: 'sp-lib-meta' }, h('div', { class: 'tt', dir: 'auto' }, pl.name), h('div', { class: 'ta', dir: 'auto' }, pl.total ? `Playlist · ${pl.total}` : 'Playlist')),
      ));
    }
    this.railLib.replaceChildren(...rows);
  }

  private renderPills() {
    const q = this.input.value.trim();
    if (q) {
      const mk = (id: SearchFilter, label: string) => h('button', {
        type: 'button', class: this.searchFilter === id ? 'sp-pill on' : 'sp-pill',
        onclick: () => { this.searchFilter = id; this.renderPills(); this.renderBody(); },
      }, label);
      this.pills.replaceChildren(mk('all', 'All'), mk('tracks', 'Songs'), mk('artists', 'Artists'), mk('albums', 'Albums'), mk('playlists', 'Playlists'));
      return;
    }
    const mk = (id: Tab, label: string) => h('button', {
      type: 'button', class: this.tab === id ? 'sp-pill on' : 'sp-pill',
      onclick: () => this.go(id),
    }, label);
    this.pills.replaceChildren(mk('home', 'All'), mk('recents', 'Recents'), mk('library', 'Library'), mk('queue', 'Queue'), mk('devices', 'Devices'));
  }

  private schedule(q: string) {
    clearTimeout(this.deb);
    this.ctl?.abort();
    if (!q) {
      this.results = [];
      this.spTracks = [];
      this.spArtists = [];
      this.spAlbums = [];
      this.spPlaylists = [];
      this.state = 'idle';
      this.renderNav();
      this.renderPills();
      this.renderBody();
      return;
    }
    this.state = 'loading';
    this.renderNav();
    this.renderPills();
    this.renderBody();
    this.deb = window.setTimeout(() => {
      if (this.p.source.native && this.p.spotifyState.connected) {
        this.p.send('spotifySearch', { query: q });
      } else {
        void this.runLrcSearch(q);
      }
    }, 260);
  }

  private async runLrcSearch(q: string) {
    const ctl = (this.ctl = new AbortController());
    try {
      const hits = await searchCatalog(q, ctl.signal);
      if (ctl.signal.aborted) return;
      this.spTracks = []; this.spArtists = []; this.spAlbums = []; this.spPlaylists = [];
      this.results = hits;
      this.state = 'done';
      this.renderBody();
    } catch {
      if (ctl.signal.aborted) return;
      this.results = [];
      this.state = 'error';
      this.renderBody();
    }
  }

  private submit() {
    const q = this.input.value.trim();
    if (!q) return;
    saveRecentSearch(q);
    this.p.send('playSearch', { query: q });
    this.notify(`Playing “${q}” on Spotify`);
    this.close();
  }

  private playSpotify(uri: string, label: string, title = '', artist = '', album = '', open = false, contextUri = '', shuffle?: boolean, uris?: string[]) {
    saveRecentSearch(label);
    const query = `${title} ${artist}`.trim() || label;
    if (this.p.source.native) {
      const payload: Record<string, unknown> = { uri, query, title, artist, album, open };
      if (contextUri) payload.contextUri = contextUri;
      if (uris?.length) payload.uris = uris.slice(0, 50);
      if (shuffle !== undefined) payload.shuffle = shuffle;
      this.p.send('spotifyPlay', payload);
    } else {
      this.p.send('playSearch', { query, title: title || label, artist, album, open });
    }
    this.notify(open ? `Opening “${label}” in Spotify` : `Playing “${label}” on Spotify`);
    this.close();
  }

  private playHit(hit: LrcHit, open = false) {
    const query = `${hit.trackName} ${hit.artistName}`.trim();
    saveRecentSearch(hit.trackName);
    this.p.send('playSearch', { query, title: hit.trackName, artist: hit.artistName, album: hit.albumName ?? '', open });
    this.notify(open ? `Opening “${hit.trackName}” in Spotify` : `Playing “${hit.trackName}” on Spotify`);
    this.close();
  }

  private playLocalRecent(r: RecentTrack, open = false) {
    const query = `${r.title} ${r.artist}`.trim();
    saveRecentSearch(r.title);
    this.p.send('playSearch', { query, title: r.title, artist: r.artist, album: r.album, open });
    this.notify(open ? `Opening “${r.title}” in Spotify` : `Playing “${r.title}” on Spotify`);
    this.close();
  }

  private syncNow() {
    const m = this.p.media;
    this.nowTitle.textContent = m?.title ?? 'Nothing playing';
    this.nowArtist.textContent = m ? `${m.artist || 'Spotify'}` : 'Pick a song or search above';
    this.ppB.replaceChildren(icon(m?.playing ? 'pause' : 'play'));
    this.bar.disabled = !m?.duration || !m.canSeek;
    if (this.trackKey !== m?.key || this.bar.disabled) {
      this.trackKey = m?.key;
      this.seeking = false;
      this.held = 0;
    }
    if (m && this.p.spotifyPlayback.volume < 0) {
      const pct = Math.round((m.volume ?? 0.6) * 100);
      this.volBar.value = String(pct);
      this.volBar.style.setProperty('--p', `${pct}%`);
    }
    const artTag = m && this.p.img ? 1 : 0;
    if (artTag !== this.drawnArt || (artTag === 1 && !this.artBox.querySelector('canvas'))) {
      this.drawnArt = artTag;
      if (artTag && this.p.img) {
        const c = h('canvas', { width: 108, height: 108 });
        c.getContext('2d')!.drawImage(this.p.img, 0, 0, 108, 108);
        this.artBox.replaceChildren(c);
      } else {
        this.artBox.replaceChildren(icon('music-notes'));
      }
    }
    this.tick();
  }

  private tick() {
    const m = this.p.media;
    if (!m) { this.bar.value = '0'; this.tA.textContent = '0:00'; this.tB.textContent = ''; this.bar.style.setProperty('--p', '0%'); return; }
    if (!this.seeking && Date.now() > this.held) {
      const pos = Math.min(m.duration || Infinity, this.p.stage.clock.get());
      this.bar.value = String(m.duration ? pos / m.duration : 0);
      this.tA.textContent = fmt(pos);
      this.tB.textContent = m.duration ? fmt(m.duration) : '';
      this.bar.style.setProperty('--p', `${m.duration ? (pos / m.duration) * 100 : 0}%`);
    }
  }

  private setupBox(): HTMLElement {
    const st = this.p.spotifyState;
    const val = this.draftClientId || st.clientId;
    this.clientInput = h('input', { type: 'text', value: val, placeholder: 'Paste your Spotify Developer Client ID', 'aria-label': 'Spotify Client ID', oninput: () => { this.draftClientId = this.clientInput?.value ?? ''; } });
    const uri = st.redirectUri || 'afterglow-spotify://callback';
    return h('div', { class: 'sp-setup' },
      h('h4', {}, 'Connect your Spotify account'),
      h('p', {}, 'Uses official Spotify OAuth PKCE (no secret stored, tokens stay privately on your tablet). Create an app at developer.spotify.com/dashboard (Premium required for new dev-mode apps since Feb 2026) and add Redirect URI: ', h('code', {}, uri)),
      this.clientInput,
      st.error ? h('p', { class: 'sp-err' }, st.error) : null,
      h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'sp-btn-p', disabled: st.busy, onclick: () => {
          const cid = this.clientInput?.value.trim() ?? '';
          this.draftClientId = cid;
          if (!cid) return this.notify('Enter your Spotify Client ID first');
          if (!this.p.source.native) return this.notify('Spotify OAuth sign-in runs inside the Android APK');
          this.p.send('spotifyConnect', { clientId: cid });
        } }, st.busy ? 'Waiting for browser…' : 'Sign in with Spotify'),
        h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { void navigator.clipboard?.writeText(uri); this.notify('Redirect URI copied'); } }, 'Copy Redirect URI'),
      ),
    );
  }

  private renderBody() {
    const q = this.input.value.trim();
    const parts: HTMLElement[] = [];

    if (q) {
      parts.push(h('div', { class: 'sp-direct' },
        h('button', { type: 'button', class: 'sp-btn-p', onclick: () => this.submit() }, icon('play'), `Play “${q}”`),
        h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { saveRecentSearch(q); this.p.send('playSearch', { query: q, open: true }); this.close(); } }, icon('arrow-square-out'), 'Open in Spotify app'),
      ));
      if (this.state === 'loading') {
        parts.push(h('p', { class: 'sp-note' }, 'Searching Spotify…'));
      } else if (this.spTracks.length || this.spArtists.length || this.spAlbums.length || this.spPlaylists.length) {
        const f = this.searchFilter;
        if (f === 'all' && this.spTracks.length) {
          const top = this.spTracks[0];
          parts.push(h('div', { class: 'sp-search-top' },
            h('div', {},
              h('div', { class: 'sp-sec', style: 'margin-top:4px' }, 'Top result'),
              h('button', { type: 'button', class: 'sp-hero', onclick: () => this.playSpotify(top.uri, top.title, top.title, top.artist, top.album) },
                thumbEl(top.art, 'sp-cov'),
                h('div', { class: 'tt', dir: 'auto' }, top.title),
                h('div', { class: 'ta', dir: 'auto' }, h('span', { class: 'sp-tag' }, 'Song'), top.artist),
                playFab(),
              ),
            ),
            h('div', {},
              h('div', { class: 'sp-sec', style: 'margin-top:4px' }, 'Songs'),
              h('div', { class: 'sp-list' }, ...this.spTracks.slice(0, 4).map(t => this.spotifyTrackRow(t))),
            ),
          ));
        }
        if (f === 'tracks' && this.spTracks.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Songs'));
          parts.push(h('div', { class: 'sp-list' }, ...this.spTracks.map((t, i) => this.spotifyTrackRow(t, i + 1))));
        }
        if ((f === 'all' || f === 'artists') && this.spArtists.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Artists'));
          parts.push(this.artistShelf(this.spArtists));
        }
        if ((f === 'all' || f === 'albums') && this.spAlbums.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Albums'));
          parts.push(this.albumShelf(this.spAlbums));
        }
        if ((f === 'all' || f === 'playlists') && this.spPlaylists.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Playlists'));
          parts.push(this.playlistShelf(this.spPlaylists));
        }
      } else if (this.results.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Songs'));
        parts.push(h('div', { class: 'sp-list' }, ...this.results.map(r => this.row(r))));
      } else if (this.state === 'error') {
        parts.push(h('p', { class: 'sp-note' }, 'Couldn’t load suggestions right now. Tap Play above to ask Spotify directly.'));
      } else if (this.state === 'done') {
        parts.push(h('p', { class: 'sp-note' }, 'No matches found — tap Play above to search directly inside Spotify.'));
      }
      this.body.replaceChildren(...parts);
      return;
    }

    if (this.showSetup && !this.p.spotifyState.connected) parts.push(this.setupBox());
    if (this.p.spotifyState.error && this.p.spotifyState.connected) parts.push(h('p', { class: 'sp-err' }, this.p.spotifyState.error));

    const home = this.p.spotifyHome;
    const connected = this.p.spotifyState.connected;

    if (this.tab === 'collection') {
      const col: SpotifyCollection | null = this.p.spotifyCollection;
      const meta = this.colTarget ?? col;
      if (meta) {
        parts.push(h('div', { class: 'sp-col-head' },
          h('span', { class: meta.kind === 'artist' ? 'sp-col-art round' : 'sp-col-art' },
            meta.art && /^https:/.test(meta.art) ? h('img', { src: meta.art, alt: '' }) : icon('music-notes')),
          h('div', { class: 'sp-col-info' },
            h('div', { class: 'sp-col-kicker' }, meta.kind),
            h('div', { class: 'sp-col-title', dir: 'auto' }, meta.name),
            h('div', { class: 'sp-col-sub' }, `${meta.subtitle || 'Spotify'}${col?.tracks?.length ? ` · ${col.tracks.length} tracks` : ''}`),
          ),
        ));
        const rawId = meta.uri.split(':').pop() || '';
        const isSavedAlbum = meta.kind === 'album' && !!(this.p.spotifyHome?.savedAlbums?.some(a => a.uri === meta.uri || (rawId && a.id === rawId)));
        const isFollowed = meta.kind === 'artist' && !!(this.p.spotifyHome?.followedArtists?.some(a => a.uri === meta.uri || (rawId && a.id === rawId)));
        parts.push(h('div', { class: 'sp-col-acts' },
          h('button', { type: 'button', class: 'sp-big-play', 'aria-label': 'Play all', onclick: () => this.playSpotify(meta.uri, meta.name, '', meta.subtitle, '') }, icon('play')),
          h('button', { type: 'button', class: 'sp-btn-s', onclick: () => this.playSpotify(meta.uri, meta.name, '', meta.subtitle, '', false, '', true) }, ICONS.shuffle(), 'Shuffle'),
          meta.kind === 'album' && rawId ? h('button', { type: 'button', class: isSavedAlbum ? 'sp-btn-s on' : 'sp-btn-s', onclick: () => { this.p.send('spotifySaveAlbum', { id: rawId, save: !isSavedAlbum }); this.notify(isSavedAlbum ? 'Removing album…' : 'Saving album…'); } }, ICONS.heart(isSavedAlbum), isSavedAlbum ? 'Saved' : 'Save') : null,
          meta.kind === 'artist' && rawId ? h('button', { type: 'button', class: isFollowed ? 'sp-btn-s on' : 'sp-btn-s', onclick: () => { this.p.send('spotifyFollowArtist', { id: rawId, follow: !isFollowed }); this.notify(isFollowed ? 'Unfollowing…' : 'Following…'); } }, isFollowed ? 'Following' : 'Follow') : null,
          h('button', { type: 'button', class: 'sp-btn-s', onclick: () => this.playSpotify(meta.uri, meta.name, '', meta.subtitle, '', true) }, icon('arrow-square-out'), 'Open'),
        ));
      }
      if (this.colLoading) {
        parts.push(h('p', { class: 'sp-note' }, 'Loading tracks…'));
      } else if (col?.ok && col.tracks.length) {
        const ctxUri = meta?.kind === 'artist' ? '' : meta?.uri ?? '';
        const listUris = ctxUri ? undefined : col.tracks.map(x => x.uri);
        const remPlId = meta?.kind === 'playlist' ? (meta.uri.split(':').pop() || '') : '';
        parts.push(h('div', { class: 'sp-list' }, ...col.tracks.map((t, i) => this.spotifyTrackRow(t, i + 1, ctxUri, listUris, remPlId))));
      } else {
        parts.push(h('p', { class: 'sp-note' }, col?.error || 'No tracks returned for this item. Tap Play above to play it directly on Spotify.'));
      }
    } else if (this.tab === 'queue') {
      parts.push(h('div', { class: 'sp-greet' }, 'Queue'));
      const qState = this.p.spotifyQueue;
      if (connected && qState?.ok) {
        if (qState.current) {
          parts.push(h('div', { class: 'sp-sec' }, 'Now playing'));
          parts.push(h('div', { class: 'sp-list' }, this.spotifyTrackRow(qState.current)));
        }
        parts.push(h('div', { class: 'sp-sec' }, 'Next in queue', h('small', {}, 'Live Spotify')));
        if (qState.queue?.length) {
          const qUris = qState.queue.map(x => x.uri);
          parts.push(h('div', { class: 'sp-list' }, ...qState.queue.map((t, i) => this.spotifyTrackRow(t, i + 1, '', qUris))));
        } else {
          parts.push(h('p', { class: 'sp-note' }, 'Queue is empty. Tap + on any track to add it to your Spotify queue.'));
        }
      } else if (this.p.offline.coming.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Up next', h('small', {}, 'From media session')));
        parts.push(this.queueList(this.p.offline.coming));
      } else {
        parts.push(h('p', { class: 'sp-note' }, connected ? (qState?.error || 'Loading live Spotify queue…') : 'Connect your Spotify account to view and edit your live Spotify queue.'));
      }
    } else if (this.tab === 'devices') {
      parts.push(h('div', { class: 'sp-greet' }, 'Devices'));
      if (!connected) {
        parts.push(h('p', { class: 'sp-note' }, 'Connect your Spotify account to see speakers, phones, and tablets and transfer playback instantly.'));
      } else if (this.p.spotifyDevices.length) {
        parts.push(h('div', { class: 'sp-list', style: 'gap:8px' }, ...this.p.spotifyDevices.map(d =>
          h('button', { type: 'button', class: d.active ? 'sp-dev on' : 'sp-dev', onclick: () => {
            this.p.send('spotifyTransfer', { deviceId: d.id, play: true });
            this.notify(`Switching playback to ${d.name}`);
          } },
            ICONS.devices(),
            h('span', { class: 'sp-meta' }, h('div', { class: 'tt' }, d.name), h('div', { class: 'ta' }, `${d.type}${d.active ? ' · Active' : ''}${d.volume >= 0 ? ` · ${d.volume}%` : ''}`)),
          ),
        )));
      } else {
        parts.push(h('p', { class: 'sp-note' }, 'No active Spotify Connect devices found. Open Spotify on your tablet or phone to wake it up.'));
      }
    } else if (this.tab === 'home') {
      parts.push(h('div', { class: 'sp-greet' }, greeting()));
      if (connected && home?.ok && home.recent?.length) {
        parts.push(h('div', { class: 'sp-grid' }, ...home.recent.slice(0, 8).map(t => this.spotifyQuickCard(t))));
      } else if (this.p.recents.length) {
        parts.push(h('div', { class: 'sp-grid' }, ...this.p.recents.slice(0, 8).map(r => this.localQuickCard(r))));
      }
      const recentTerms = loadRecentSearches();
      if (recentTerms.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Recent searches'));
        parts.push(h('div', { class: 'sp-chips' }, ...recentTerms.map(term =>
          h('button', { type: 'button', class: 'sp-chip', onclick: () => { this.input.value = term; this.clearB.hidden = false; this.playB.disabled = false; this.schedule(term); this.input.focus(); } }, icon('magnifying-glass'), term),
        )));
      }
      if (connected) {
        if (this.loadingHome && !home) {
          parts.push(h('p', { class: 'sp-note' }, 'Loading your Spotify Home…'));
        } else if (home?.ok) {
          if (home.topTracks?.length) {
            parts.push(h('div', { class: 'sp-sec' }, 'Your top tracks', h('small', {}, 'Recent rotation')));
            parts.push(this.trackShelf(home.topTracks));
          }
          if (home.topArtists?.length) {
            parts.push(h('div', { class: 'sp-sec' }, 'Top artists'));
            parts.push(this.artistShelf(home.topArtists));
          }
          if (home.playlists?.length) {
            parts.push(h('div', { class: 'sp-sec' }, 'Your playlists'));
            parts.push(this.playlistShelf(home.playlists));
          }
        } else if (home && !home.ok && home.error) {
          parts.push(h('p', { class: 'sp-err' }, home.error));
        }
      } else {
        const repeat = mostPlayedRecents(this.p.recents, 6);
        if (repeat.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'On repeat', h('small', {}, 'This tablet')));
          parts.push(h('div', { class: 'sp-list' }, ...repeat.map(r => this.localTrackRow(r))));
        }
      }
      const qState = this.p.spotifyQueue;
      if (connected && qState?.ok && qState.queue?.length) {
        const qUris = qState.queue.map(x => x.uri);
        parts.push(h('div', { class: 'sp-sec' }, 'Up next', h('small', {}, 'Live Spotify')));
        parts.push(h('div', { class: 'sp-list' }, ...qState.queue.slice(0, 6).map((t, i) => this.spotifyTrackRow(t, i + 1, '', qUris))));
      } else if (this.p.offline.coming.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Up next'));
        parts.push(this.queueList(this.p.offline.coming.slice(0, 8)));
      }
      if (!connected && !this.p.recents.length && !this.p.offline.coming.length && !recentTerms.length) {
        parts.push(h('p', { class: 'sp-note' }, 'Play something on Spotify or search above to build your Recents. Tap “Connect account” for your full Spotify Home, Playlists, Liked Songs, Queue, Shuffle/Repeat, and Devices.'));
      }
    } else if (this.tab === 'recents') {
      if (connected && home?.ok && home.recent?.length) {
        const rUris = home.recent.map(x => x.uri);
        parts.push(h('div', { class: 'sp-sec' }, 'Recently played', h('small', {}, 'Spotify account')));
        parts.push(h('div', { class: 'sp-list' }, ...home.recent.map((t, i) => this.spotifyTrackRow(t, i + 1, '', rUris))));
      } else if (this.p.recents.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Recently played', h('small', {}, 'This tablet')));
        parts.push(h('div', { class: 'sp-list' }, ...this.p.recents.map(r => this.localTrackRow(r))));
      } else {
        parts.push(h('p', { class: 'sp-note' }, 'No recently played tracks yet. Play a song on Spotify and it will appear here with artwork automatically.'));
      }
    } else {
      if (connected) {
        parts.push(h('div', { class: 'sp-greet', style: 'display:flex;align-items:center;justify-content:space-between;gap:12px' },
          h('span', {}, 'Your Library'),
          h('button', { type: 'button', class: 'sp-btn-p', onclick: () => { this.showNewPl = !this.showNewPl; this.renderBody(); } }, ICONS.plus(), this.showNewPl ? 'Cancel' : 'New playlist'),
        ));
        if (this.showNewPl) {
          const nameIn = h('input', { type: 'text', placeholder: 'Playlist name', 'aria-label': 'Playlist name' }) as HTMLInputElement;
          const descIn = h('input', { type: 'text', placeholder: 'Optional description', 'aria-label': 'Playlist description' }) as HTMLInputElement;
          parts.push(h('div', { class: 'sp-setup' },
            h('h4', {}, 'Create Spotify playlist'),
            nameIn,
            descIn,
            h('div', { class: 'acts' },
              h('button', { type: 'button', class: 'sp-btn-p', onclick: () => {
                const nm = nameIn.value.trim();
                if (!nm) return this.notify('Enter a playlist name first');
                this.p.send('spotifyCreatePlaylist', { name: nm, description: descIn.value.trim(), public: false });
                this.notify(`Creating “${nm}”…`);
              } }, 'Create'),
              h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { this.showNewPl = false; this.renderBody(); } }, 'Cancel'),
            ),
          ));
        }
      }
      if (connected && home?.ok) {
        if (home.playlists?.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Your playlists'));
          parts.push(this.playlistShelf(home.playlists));
        }
        if (home.savedAlbums?.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Saved albums'));
          parts.push(this.albumShelf(home.savedAlbums));
        }
        if (home.followedArtists?.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Followed artists'));
          parts.push(this.artistShelf(home.followedArtists));
        }
        if (home.savedTracks?.length) {
          const sUris = home.savedTracks.map(x => x.uri);
          parts.push(h('div', { class: 'sp-sec' }, 'Liked songs'));
          parts.push(h('div', { class: 'sp-list' }, ...home.savedTracks.map((t, i) => this.spotifyTrackRow(t, i + 1, '', sUris))));
        }
      } else if (!connected) {
        parts.push(h('p', { class: 'sp-note' }, 'Tap “Connect account” to load your Spotify Playlists, Saved Albums, Followed Artists, and Liked Songs.'));
        if (this.p.offline.coming.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Up next'));
          parts.push(this.queueList(this.p.offline.coming));
        }
      } else {
        parts.push(h('p', { class: 'sp-note' }, 'Loading your Spotify Library…'));
      }
    }

    this.body.replaceChildren(...parts);
  }

  private pickPlaylistFor(t: SpotifyTrack) {
    const pls = this.p.spotifyHome?.playlists ?? [];
    if (!this.p.source.native || !this.p.spotifyState.connected || !t.uri.startsWith('spotify:track:')) {
      return this.notify('Connect Spotify to save tracks into playlists');
    }
    if (!pls.length) return this.notify('Create a playlist first in Your Library');
    const modal = h('div', { class: 'sp-modal-bg', onclick: (e: Event) => { if (e.target === modal) modal.remove(); } },
      h('div', { class: 'sp-modal' },
        h('div', { class: 'sp-modal-h' }, h('b', {}, `Add “${t.title}”`), h('button', { type: 'button', class: 'sp-ico-b', onclick: () => modal.remove() }, icon('x'))),
        h('div', { class: 'sp-modal-list' }, ...pls.map(pl =>
          h('button', { type: 'button', class: 'sp-lib-item', onclick: () => {
            const pid = pl.id || pl.uri.split(':').pop() || '';
            this.p.send('spotifyAddToPlaylist', { playlistId: pid, uri: t.uri });
            modal.remove();
            this.notify(`Adding to “${pl.name}”…`);
          } },
            thumbEl(pl.art, 'sp-lib-art'),
            h('span', { class: 'sp-lib-meta' }, h('div', { class: 'tt', dir: 'auto' }, pl.name), h('div', { class: 'ta' }, pl.total ? `${pl.total} tracks` : 'Playlist')),
          ),
        )),
      ),
    );
    this.el.append(modal);
  }

  private queueList(queue: { s: { title: string; artist: string; album?: string; duration: number } }[]) {
    return h('div', { class: 'sp-list' }, ...queue.map(({ s }) =>
      h('div', { class: 'sp-row' },
        h('button', { type: 'button', class: 'sp-hit', onclick: () => {
          const query = `${s.title} ${s.artist}`.trim();
          saveRecentSearch(s.title);
          this.p.send('playSearch', { query, title: s.title, artist: s.artist, album: s.album ?? '' });
          this.notify(`Playing “${s.title}” on Spotify`);
          this.close();
        } },
          h('span', { class: 'sp-disc' }, icon('music-notes')),
          h('span', { class: 'sp-meta' }, h('div', { class: 'tt', dir: 'auto' }, s.title), h('div', { class: 'ta', dir: 'auto' }, s.artist || 'Spotify')),
          s.duration > 0 ? h('span', { class: 'sp-dur' }, fmt(s.duration)) : null,
        ),
      ),
    ));
  }

  private spotifyQuickCard(t: SpotifyTrack) {
    const active = !!this.p.media && this.p.media.title.toLowerCase() === t.title.toLowerCase();
    return h('button', { type: 'button', class: active ? 'sp-qcard on' : 'sp-qcard', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album) },
      thumbEl(t.art, 'sp-thumb'),
      h('span', { class: 'sp-meta' }, h('div', { class: 'tt', dir: 'auto' }, t.title), h('div', { class: 'ta', dir: 'auto' }, t.artist)),
      playFab(),
    );
  }

  private localQuickCard(r: RecentTrack) {
    const active = !!this.p.media && this.p.media.title.toLowerCase() === r.title.toLowerCase();
    return h('button', { type: 'button', class: active ? 'sp-qcard on' : 'sp-qcard', onclick: () => this.playLocalRecent(r) },
      thumbEl(r.art, 'sp-thumb'),
      h('span', { class: 'sp-meta' }, h('div', { class: 'tt', dir: 'auto' }, r.title), h('div', { class: 'ta', dir: 'auto' }, r.artist || 'Spotify')),
      playFab(),
    );
  }

  private trackShelf(tracks: SpotifyTrack[]) {
    const uris = tracks.map(x => x.uri);
    return h('div', { class: 'sp-shelf' }, ...tracks.map(t =>
      h('button', { type: 'button', class: 'sp-card', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album, false, '', undefined, uris) },
        h('div', { class: 'sp-covwrap' }, thumbEl(t.art, 'sp-cov'), playFab()),
        h('div', { class: 'tt', dir: 'auto' }, t.title),
        h('div', { class: 'ta', dir: 'auto' }, t.artist),
      ),
    ));
  }

  private artistShelf(artists: SpotifyArtist[]) {
    return h('div', { class: 'sp-shelf' }, ...artists.map(a =>
      h('button', { type: 'button', class: 'sp-card round', onclick: () => this.openCollection('artist', a.uri, a.name, 'Artist', a.art) },
        h('div', { class: 'sp-covwrap' }, thumbEl(a.art, 'sp-cov'), playFab()),
        h('div', { class: 'tt', dir: 'auto' }, a.name),
        h('div', { class: 'ta' }, 'Artist'),
      ),
    ));
  }

  private albumShelf(albums: SpotifyAlbum[]) {
    return h('div', { class: 'sp-shelf' }, ...albums.map(a =>
      h('button', { type: 'button', class: 'sp-card', onclick: () => this.openCollection('album', a.uri, a.name, `${a.artist}${a.year ? ` · ${a.year}` : ''}`, a.art) },
        h('div', { class: 'sp-covwrap' }, thumbEl(a.art, 'sp-cov'), playFab()),
        h('div', { class: 'tt', dir: 'auto' }, a.name),
        h('div', { class: 'ta', dir: 'auto' }, `${a.year ? `${a.year} · ` : ''}${a.artist || 'Album'}`),
      ),
    ));
  }

  private playlistShelf(playlists: SpotifyPlaylist[]) {
    return h('div', { class: 'sp-shelf' }, ...playlists.map(p =>
      h('button', { type: 'button', class: 'sp-card', onclick: () => this.openCollection('playlist', p.uri, p.name, p.owner || 'Playlist', p.art) },
        h('div', { class: 'sp-covwrap' }, thumbEl(p.art, 'sp-cov'), playFab()),
        h('div', { class: 'tt', dir: 'auto' }, p.name),
        h('div', { class: 'ta', dir: 'auto' }, `${p.total ? `${p.total} tracks` : p.owner || 'Playlist'}`),
      ),
    ));
  }

  private spotifyTrackRow(t: SpotifyTrack, num?: number, contextUri = '', uris?: string[], removePlaylistId = '') {
    const m = this.p.media;
    const active = !!m && m.title.toLowerCase() === t.title.toLowerCase();
    return h('div', { class: active ? 'sp-row on' : 'sp-row' },
      num !== undefined ? h('span', { class: 'sp-num' }, active && m?.playing ? eqBars() : String(num)) : null,
      h('button', { type: 'button', class: 'sp-hit', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album, false, contextUri, undefined, uris) },
        thumbEl(t.art, 'sp-disc'),
        h('span', { class: 'sp-meta' },
          h('div', { class: 'tt', dir: 'auto' }, t.title),
          h('div', { class: 'ta', dir: 'auto' }, `${t.artist}${t.album ? ` · ${t.album}` : ''}`),
        ),
        t.duration > 0 ? h('span', { class: 'sp-dur' }, fmt(t.duration)) : null,
      ),
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Add ${t.title} to queue`, title: 'Add to queue', onclick: () => this.queueTrack(t.uri, t.title) }, ICONS.queue()),
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Add ${t.title} to playlist`, title: 'Add to playlist', onclick: () => this.pickPlaylistFor(t) }, ICONS.plus()),
      removePlaylistId ? h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Remove ${t.title}`, title: 'Remove from playlist', onclick: () => { this.p.send('spotifyRemoveFromPlaylist', { playlistId: removePlaylistId, uri: t.uri }); this.notify(`Removing “${t.title}”…`); } }, icon('x')) : null,
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Open ${t.title} in Spotify`, title: 'Open in Spotify', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album, true) }, icon('arrow-square-out')),
    );
  }

  private localTrackRow(r: RecentTrack) {
    const m = this.p.media;
    const active = !!m && m.title.toLowerCase() === r.title.toLowerCase();
    return h('div', { class: active ? 'sp-row on' : 'sp-row' },
      h('button', { type: 'button', class: 'sp-hit', onclick: () => this.playLocalRecent(r) },
        thumbEl(r.art, 'sp-disc'),
        h('span', { class: 'sp-meta' },
          h('div', { class: 'tt', dir: 'auto' }, r.title),
          h('div', { class: 'ta', dir: 'auto' }, `${r.artist || 'Spotify'}${r.plays > 1 ? ` · Played ${r.plays}×` : ''}`),
        ),
        r.duration > 0 ? h('span', { class: 'sp-dur' }, fmt(r.duration)) : null,
      ),
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Open ${r.title} in Spotify`, title: 'Open in Spotify', onclick: () => this.playLocalRecent(r, true) }, icon('arrow-square-out')),
    );
  }

  private row(hit: LrcHit) {
    const m = this.p.media;
    const active = !!m && m.title.toLowerCase() === hit.trackName.toLowerCase() && (!hit.artistName || m.artist.toLowerCase().includes(hit.artistName.toLowerCase().split(',')[0].trim()));
    const synced = !!(hit.syncedLyrics || hit.hasSyncedLyrics || hit.hasLyricsfile);
    return h('div', { class: active ? 'sp-row on' : 'sp-row' },
      h('button', { type: 'button', class: 'sp-hit', onclick: () => this.playHit(hit, false) },
        h('span', { class: 'sp-disc' }, icon(active && m?.playing ? 'waveform' : 'play')),
        h('span', { class: 'sp-meta' },
          h('div', { class: 'tt', dir: 'auto' }, hit.trackName),
          h('div', { class: 'ta', dir: 'auto' }, `${hit.artistName || 'Unknown artist'}${hit.albumName ? ` · ${hit.albumName}` : ''}`),
        ),
        synced ? h('span', { class: 'sp-badge' }, hit.hasWordSync ? 'Word sync' : 'Synced') : null,
        hit.duration > 0 ? h('span', { class: 'sp-dur' }, fmt(hit.duration)) : null,
      ),
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Open ${hit.trackName} in Spotify`, title: 'Open in Spotify', onclick: () => this.playHit(hit, true) }, icon('arrow-square-out')),
    );
  }
}
