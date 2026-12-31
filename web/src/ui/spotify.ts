/** Spotify browsing, collections and playback controls. */
import './spotify.css';
import { searchCatalog, type LrcHit } from '../core/lyrics';
import { mostPlayedRecents, type RecentTrack } from '../app/recents';
import type { SpotifyAlbum, SpotifyArtist, SpotifyCollection, SpotifyPlaylist, SpotifyResults, SpotifyTrack } from '../app/source';
import type { Player } from '../app/player';
import { button, h, icon } from './dom';

const RECENT_KEY = 'afterglow.spotifyRecent';
const MAX_RECENT = 8;

type Tab = 'search' | 'home' | 'recents' | 'library' | 'queue' | 'devices' | 'collection';
type SearchFilter = 'all' | 'tracks' | 'artists' | 'albums' | 'playlists';
type RailFilter = 'all' | 'playlists' | 'albums' | 'artists';
type SortMode = 'default' | 'title' | 'artist' | 'duration' | 'added';
type TimeRange = 'short_term' | 'medium_term' | 'long_term';

const MOODS: [string, string, string][] = [
  ['Chill', 'chill', 'linear-gradient(135deg,#1e3a5f,#2c7a7b)'],
  ['Focus', 'focus instrumental', 'linear-gradient(135deg,#2b2d42,#5c6bc0)'],
  ['Workout', 'workout gym hits', 'linear-gradient(135deg,#8b1e3f,#e76f51)'],
  ['Late Night', 'late night vibes', 'linear-gradient(135deg,#1a1423,#5e2b97)'],
  ['Bollywood', 'bollywood hits', 'linear-gradient(135deg,#a4243b,#d8973c)'],
  ['Punjabi', 'punjabi hits', 'linear-gradient(135deg,#0f4c5c,#e36414)'],
  ['Tamil', 'tamil hits', 'linear-gradient(135deg,#3d405b,#e07a5f)'],
  ['Lo-Fi', 'lofi beats', 'linear-gradient(135deg,#283618,#606c38)'],
  ['Indie', 'indie mix', 'linear-gradient(135deg,#3a506b,#5bc0be)'],
  ['Hip-Hop', 'hip hop hits', 'linear-gradient(135deg,#2d1b2e,#b5179e)'],
  ['Pop', 'top pop', 'linear-gradient(135deg,#006d77,#83c5be)'],
  ['Rock', 'rock classics', 'linear-gradient(135deg,#370617,#dc2f02)'],
];

const fmt = (s: number) => {
  s = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(s / 60), x = String(s % 60).padStart(2, '0');
  return `${m}:${x}`;
};

const fmtTotal = (tracks: SpotifyTrack[]) => {
  const sec = tracks.reduce((a, t) => a + (t.duration || 0), 0);
  if (!sec) return '';
  const hr = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return hr ? `${hr} hr ${m} min` : `${m} min`;
};

const fmtNum = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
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
  vol: (muted = false) => svgIcon(muted ? '<path d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6"/>' : '<path d="M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>', '0 0 24 24', 'none', 'currentColor'),
  moon: () => svgIcon('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', '0 0 24 24', 'none', 'currentColor'),
  edit: () => svgIcon('<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>', '0 0 24 24', 'none', 'currentColor'),
  radio: () => svgIcon('<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14"/>', '0 0 24 24', 'none', 'currentColor'),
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

const removeRecentSearch = (q: string) => {
  try {
    const next = loadRecentSearches().filter(x => x.toLowerCase() !== q.toLowerCase());
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch { /* storage blocked */ }
};

const clearRecentSearches = () => {
  try { localStorage.removeItem(RECENT_KEY); } catch { /* storage blocked */ }
};

const thumbEl = (art: string, cls: string) =>
  h('span', { class: cls }, art && (/^https:/.test(art) || /^data:image\//.test(art))
    ? h('img', { src: art, alt: '', loading: 'lazy', decoding: 'async' })
    : icon('music-notes'));

const playFab = () => h('span', { class: 'sp-fab', 'aria-hidden': 'true' }, icon('play'));
const eqBars = () => h('span', { class: 'sp-eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
const skelRows = (n = 5) => h('div', { class: 'sp-skel-list' }, ...Array.from({ length: n }, () => h('div', { class: 'sp-skel-row' })));
const skelGrid = (n = 8) => h('div', { class: 'sp-grid' }, ...Array.from({ length: n }, () => h('div', { class: 'sp-skel-card' })));

export class SpotifySheet {
  readonly el = h('div', { class: 'sheet sp-sheet', role: 'dialog', 'aria-label': 'Spotify Home, Recents, Search, and Library' });
  private ambient = h('div', { class: 'sp-ambient' });
  private backB = h('button', { type: 'button', class: 'sp-back', 'aria-label': 'Back', onclick: () => this.back() }, ICONS.back());
  private input = h('input', { type: 'search', placeholder: 'What do you want to play?', 'aria-label': 'Search Spotify', autocomplete: 'off', enterkeyhint: 'play' });
  private clearB = h('button', { type: 'button', class: 'sp-clear', 'aria-label': 'Clear search', onclick: () => this.clearSearch(true) }, icon('x'));
  private playB = h('button', { type: 'button', class: 'sp-playbtn', onclick: () => this.submit() }, icon('play'), h('span', { class: 'lbl' }, 'Play'));
  private acctWrap = h('div', { class: 'sp-head-right' });
  private navBox = h('div', { class: 'sp-nav' });
  private tabBar = h('nav', { class: 'sp-tabbar', 'aria-label': 'Spotify' });
  private acctOpen = false;
  private railPills = h('div', { class: 'sp-rail-pills' });
  private railLib = h('div', { class: 'sp-rail-list' });
  private pills = h('div', { class: 'sp-pills' });
  private body = h('div', { class: 'sp-body' });

  private expanded = false;
  private notice = h('div', { class: 'sp-notice', role: 'status', hidden: true });
  private noticeTimer = 0;
  private collapse = h('button', { type: 'button', 'aria-label': 'Minimize now playing', onclick: () => this.expand(false) }, ICONS.back());
  private artBox = h('button', { type: 'button', class: 'sp-art', 'aria-label': 'Open now playing', onclick: () => this.expand(true) }, icon('music-notes'));
  private nowTitle = h('button', { type: 'button', class: 'tt', dir: 'auto', onclick: () => this.expand(true) });
  private nowArtist = h('button', { type: 'button', class: 'ta sp-link', dir: 'auto', onclick: () => this.openCurrentArtist() });
  private likeB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Save to Liked Songs', title: 'Save to Liked Songs', onclick: () => this.toggleLike() }, ICONS.heart(false));
  private addNowB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Save current song to playlist', title: 'Save to playlist', onclick: () => this.pickCurrentPlaylist() }, ICONS.plus());
  private shuffleB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Shuffle', title: 'Shuffle', onclick: () => this.toggleShuffle() }, ICONS.shuffle());
  private repeatB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Repeat', title: 'Repeat', onclick: () => this.cycleRepeat() }, ICONS.repeat(false));
  private sleepB = h('button', { type: 'button', class: 'sp-ico-b sp-sleep-b', 'aria-label': 'Sleep timer', title: 'Sleep timer', onclick: () => this.openSleepModal() }, ICONS.moon());
  private queueB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Queue', title: 'Queue', onclick: () => this.go('queue') }, ICONS.queue());
  private devB = h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': 'Connect to a device', title: 'Devices', onclick: () => this.go('devices') }, ICONS.devices());
  private devTag = h('span', { class: 'sp-dev-tag', hidden: true });
  private muteB = h('button', { type: 'button', class: 'sp-mute', 'aria-label': 'Mute or unmute', title: 'Mute', onclick: () => this.toggleMute() }, ICONS.vol(false));
  private volBar = h('input', { type: 'range', min: 0, max: 100, step: 1, value: 60, 'aria-label': 'Volume' });
  private bar = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, 'aria-label': 'Song position' });
  private tA = h('span', {}, '0:00');
  private tB = h('span', {}, '');
  private ppB = button('Play or pause', [icon('play')], () => this.p.send('toggle'), 'sp-main');

  private tab: Tab = 'home';
  private routes: { tab: Tab; query: string; filter: SearchFilter; scroll: number; target: SpotifySheet['colTarget'] }[] = [];
  private searchFilter: SearchFilter = 'all';
  private railFilter: RailFilter = 'all';
  private timeRange: TimeRange = 'short_term';
  private colFilter = '';
  private colSort: SortMode = 'default';
  private results: LrcHit[] = [];
  private spTracks: SpotifyTrack[] = [];
  private spArtists: SpotifyArtist[] = [];
  private spAlbums: SpotifyAlbum[] = [];
  private spPlaylists: SpotifyPlaylist[] = [];
  private currentCollection: SpotifyCollection | null = null;
  private colLoading = false;
  private colTarget: { kind: 'playlist' | 'album' | 'artist' | 'liked'; uri: string; name: string; subtitle: string; art: string } | null = null;
  private colCache = new Map<string, SpotifyCollection>();
  private searchCache = new Map<string, SpotifyResults>();
  private scrollMemo = new Map<string, number>();
  private pendingLikes = new Set<string>();
  private checkedIds = new Set<string>();
  private state: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  private showSetup = false;
  private showNewPl = false;
  private draftClientId = '';
  private clientInput: HTMLInputElement | null = null;
  private deb = 0;
  private volDeb = 0;
  private volDragging = false;
  private lastNonZeroVol = 60;
  private ctl?: AbortController;
  private timer = 0;
  private pollTimer = 0;
  private seeking = false;
  private trackKey?: string;
  private lastPosText = '';
  private lastPct = '';
  private held = 0;
  private drawnArt = -1;
  private loadingHome = false;
  private wasHeld = false;

  private onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA';
    if (e.key === '/' && !typing && !this.expanded) {
      e.preventDefault();
      this.startSearch();
    }
  };
  private onChange = () => this.syncNow();
  private onArt = () => { this.drawnArt = -1; this.syncNow(); };
  private onColors = () => this.syncWash();
  private onSleep = () => this.syncSleepBadge();
  private onSpotify = () => {
    if (this.p.spotifyState.connected) {
      this.showSetup = false;
      this.loadingHome = !this.p.spotifyHome;
    } else {
      this.acctOpen = false;
      this.el.querySelector('.sp-modal-bg')?.remove();
      this.colCache.clear();
      this.searchCache.clear();
      this.checkedIds.clear();
      this.pendingLikes.clear();
      this.colTarget = null;
      this.currentCollection = null;
      this.go('home');
      this.syncPlaybackControls();
    }
    this.renderAcct();
    this.renderRailLib();
    this.renderPills();
    this.renderBody();
  };
  private onHome = () => {
    this.loadingHome = false;
    if (this.p.spotifyHome?.timeRange) this.timeRange = this.p.spotifyHome.timeRange;
    this.renderRailLib();
    // Avoid disrupting active search, queue, devices, or collection scrolling.
    if (!this.input.value.trim() && ['home', 'recents', 'library', 'collection'].includes(this.tab)) {
      this.renderBody(true);
    }
  };
  private onTop = () => {
    if (!this.input.value.trim() && this.tab === 'home') this.renderBody(true);
  };
  private onSavedMap = () => {
    // Update visible heart buttons in place — zero DOM thrashing, zero scroll jump.
    this.syncPlaybackControls();
    const saved = this.p.spotifySavedIds;
    this.body.querySelectorAll<HTMLButtonElement>('button[data-like-id]').forEach(btn => {
      const id = btn.dataset.likeId!;
      const liked = saved.has(id);
      btn.disabled = this.pendingLikes.has(id);
      btn.classList.toggle('on', liked);
      btn.setAttribute('aria-pressed', String(liked));
      btn.title = liked ? 'Remove from Liked Songs' : 'Save to Liked Songs';
      btn.replaceChildren(ICONS.heart(liked));
    });
  };
  private onPlayback = () => this.onSavedMap();
  private onQueue = () => { if (this.tab === 'queue' || (this.tab === 'home' && !this.input.value.trim())) this.renderBody(true); };
  private onDevices = () => { if (this.tab === 'devices') this.renderBody(true); };
  private onCollection = () => {
    const col = this.p.spotifyCollection;
    if (!col || col.uri !== this.colTarget?.uri || col.kind !== this.colTarget.kind) {
      return;
    }
    this.currentCollection = col;
    this.colLoading = false;
    if (col?.ok && col.uri) {
      this.colCache.set(col.kind === 'liked' ? 'liked' : col.uri, col);
      this.batchCheckTracks(col.tracks);
    }
    if (this.tab === 'collection') this.renderBody(true);
  };
  private onMutated = () => {
    const m = this.p.lastMutation;
    if (!m) return;
    if (m.kind === 'like' && m.id) {
      this.pendingLikes.delete(m.id);
      this.onSavedMap();
      if (!m.ok) return this.notify('Couldn’t update Liked Songs. Try again.');
      this.colCache.delete('liked');
      if (this.tab === 'collection' && this.colTarget?.kind === 'liked') {
        this.p.send('spotifyCollection', { ...this.colTarget });
      }
      return this.notify(m.save ? 'Added to Liked Songs' : 'Removed from Liked Songs');
    }
    if (!m.ok) return this.notify('Spotify rejected that change — try logging out & signing in once to grant playlist permissions.');
    if (m.kind === 'createPlaylist') {
      this.showNewPl = false;
      this.notify(m.added ? `Created “${m.name}” & added song` : `Created playlist “${m.name || 'New playlist'}”`);
      if (this.tab === 'library') this.renderBody(true);
    } else if (m.kind === 'updatePlaylist') {
      if (this.colTarget && m.id && this.colTarget.uri.endsWith(m.id)) {
        this.colTarget = { ...this.colTarget, name: m.name || this.colTarget.name };
        const cached = this.colCache.get(this.colTarget.uri);
        if (cached) {
          this.currentCollection = { ...cached, name: m.name || cached.name, description: m.description ?? cached.description, isPublic: m.isPublic ?? cached.isPublic };
          this.colCache.set(this.colTarget.uri, this.currentCollection);
        }
      }
      this.notify('Updated playlist details');
      if (this.tab === 'collection') this.renderBody(true);
    } else if (m.kind === 'followPlaylist') {
      this.notify(m.follow ? 'Added playlist to Your Library' : 'Removed playlist from Your Library');
    } else if (m.kind === 'addToPlaylist') {
      if (m.id) this.colCache.delete(`spotify:playlist:${m.id}`);
      this.notify('Added to playlist');
    } else if (m.kind === 'removeFromPlaylist') {
      const uri = `spotify:playlist:${m.id}`;
      this.colCache.delete(uri);
      if (this.currentCollection?.ok && this.currentCollection.uri === uri && m.uri) {
        const tracks = this.currentCollection.tracks.filter(x => x.uri !== m.uri);
        const next = { ...this.currentCollection, tracks, total: tracks.length };
        this.currentCollection = next;
        this.colCache.set(next.uri, next);
      }
      this.notify('Removed from playlist');
      if (this.tab === 'collection') this.renderBody(true);
    } else if (m.kind === 'saveAlbum') this.notify(m.save ? 'Saved album to Your Library' : 'Removed album from Your Library');
    else if (m.kind === 'followArtist') this.notify(m.follow ? 'Following artist' : 'Unfollowed artist');
  };
  private onResults = () => {
    const r = this.p.spotifyResults;
    const q = this.input.value.trim();
    if (!r || r.query.trim().toLowerCase() !== q.toLowerCase()) return;
    if (r.ok) {
      this.searchCache.set(q.toLowerCase(), r);
      this.spTracks = r.tracks ?? [];
      this.spArtists = r.artists ?? [];
      this.spAlbums = r.albums ?? [];
      this.spPlaylists = r.playlists ?? [];
      this.state = 'done';
      this.batchCheckTracks(this.spTracks);
      this.renderPills();
      this.renderBody();
    } else {
      void this.runLrcSearch(q);
    }
  };

  constructor(private p: Player, private onClose: () => void, private afterClose: (msg: string) => void) {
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
            h('button', { type: 'button', class: 'sp-ico-b', title: 'Create new playlist', 'aria-label': 'Create playlist', onclick: () => { if (!this.p.spotifyState.connected) return this.notify('Connect Spotify to create playlists'); this.showNewPl = !this.showNewPl; this.go('library'); } }, ICONS.plus()),
            h('button', { type: 'button', class: 'sp-ico-b', title: 'Refresh library', 'aria-label': 'Refresh library', onclick: () => { if (this.p.spotifyState.connected) { this.loadingHome = true; this.p.send('spotifyHome', { timeRange: this.timeRange }); this.renderBody(true); } else { this.notify('Connect Spotify to sync your library'); } } }, icon('arrows-clockwise')),
          ),
        ),
        this.railPills,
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
      h('div', { class: 'sp-playing-head' }, this.collapse, h('span', {}, 'Now Playing')),
      h('div', { class: 'sp-p-left' }, this.artBox, h('div', { class: 'sp-now' }, this.nowTitle, this.nowArtist), this.likeB, this.addNowB),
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
        this.sleepB,
        this.queueB,
        this.devTag,
        this.devB,
        h('div', { class: 'sp-vol' }, this.muteB, this.volBar),
        h('button', { type: 'button', class: 'sp-open', title: 'Open Spotify app', onclick: () => this.p.send('openPlayer') }, icon('arrow-square-out'), h('span', {}, 'Open')),
      ),
    );

    this.el.append(frame, footer, this.tabBar, this.notice);
    this.el.addEventListener('pointerdown', event => {
      if (this.acctOpen && !this.acctWrap.contains(event.target as Node)) {
        this.acctOpen = false;
        this.renderAcct();
      }
    });

    this.input.addEventListener('input', () => {
      const q = this.input.value.trim();
      this.clearB.hidden = !q;
      this.playB.disabled = !q;
      this.schedule(q);
    });
    this.input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.submit(); }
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
      this.volDragging = true;
      const v = +this.volBar.value;
      if (v > 0) this.lastNonZeroVol = v;
      this.volBar.style.setProperty('--p', `${v}%`);
      this.muteB.replaceChildren(ICONS.vol(v === 0));
      clearTimeout(this.volDeb);
      this.volDeb = window.setTimeout(() => this.pushVolume(v), 120);
    });
    this.volBar.addEventListener('change', () => {
      this.volDragging = false;
      clearTimeout(this.volDeb);
      this.pushVolume(+this.volBar.value);
    });
    this.volBar.addEventListener('pointercancel', () => { this.volDragging = false; });
  }

  private pushVolume(v: number) {
    if (this.p.source.native && this.p.spotifyState.connected && this.p.spotifyPlayback.deviceId) {
      this.p.send('spotifyVolume', { percent: v });
    } else {
      this.p.send('volume', { v: v / 100 });
    }
  }

  private toggleMute() {
    const cur = +this.volBar.value;
    const next = cur > 0 ? 0 : Math.max(20, this.lastNonZeroVol || 60);
    if (cur > 0) this.lastNonZeroVol = cur;
    this.volBar.value = String(next);
    this.volBar.style.setProperty('--p', `${next}%`);
    this.muteB.replaceChildren(ICONS.vol(next === 0));
    this.pushVolume(next);
  }

  open(host: HTMLElement) {
    // Resume the stage only if it was running before this sheet opened.
    this.wasHeld = this.p.stage.held;
    this.p.stage.held = true;
    this.p.stage.pause();

    host.append(this.el);
    requestAnimationFrame(() => { this.el.classList.add('on'); });
    window.addEventListener('keydown', this.onKey);
    this.p.addEventListener('change', this.onChange);
    this.p.addEventListener('art', this.onArt);
    this.p.addEventListener('colors', this.onColors);
    this.p.addEventListener('sleepTimer', this.onSleep);
    this.p.addEventListener('spotify', this.onSpotify);
    this.p.addEventListener('spotifyHome', this.onHome);
    this.p.addEventListener('spotifyTop', this.onTop);
    this.p.addEventListener('spotifySavedMap', this.onSavedMap);
    this.p.addEventListener('spotifyPlayback', this.onPlayback);
    this.p.addEventListener('spotifyQueue', this.onQueue);
    this.p.addEventListener('spotifyDevices', this.onDevices);
    this.p.addEventListener('spotifyCollection', this.onCollection);
    this.p.addEventListener('spotifyMutated', this.onMutated);
    this.p.addEventListener('spotifyResults', this.onResults);

    if (this.p.source.native && this.p.spotifyState.connected) {
      if (!this.p.spotifyHome?.ok || Date.now() - this.p.spotifyHomeAt > 60_000) {
        this.loadingHome = true;
        this.p.send('spotifyHome', { timeRange: this.timeRange });
      }
      this.p.send('spotifyPlayback');
    }
    this.pollTimer = window.setInterval(() => {
      if (!document.hidden && this.p.source.native && this.p.spotifyState.connected) this.p.send('spotifyPlayback');
    }, 4500);

    this.syncWash();
    this.syncNow();
    this.syncPlaybackControls();
    this.syncSleepBadge();
    this.renderAcct();
    this.renderNav();
    this.renderRailLib();
    this.renderPills();
    this.renderBody();
    this.timer = window.setInterval(() => this.tick(), 300);
  }

  close() {
    clearTimeout(this.noticeTimer);
    clearTimeout(this.deb);
    clearTimeout(this.volDeb);
    clearInterval(this.timer);
    clearInterval(this.pollTimer);
    this.ctl?.abort();
    window.removeEventListener('keydown', this.onKey);
    this.p.removeEventListener('change', this.onChange);
    this.p.removeEventListener('art', this.onArt);
    this.p.removeEventListener('colors', this.onColors);
    this.p.removeEventListener('sleepTimer', this.onSleep);
    this.p.removeEventListener('spotify', this.onSpotify);
    this.p.removeEventListener('spotifyHome', this.onHome);
    this.p.removeEventListener('spotifyTop', this.onTop);
    this.p.removeEventListener('spotifySavedMap', this.onSavedMap);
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

  private notify(message: string) {
    this.notice.textContent = message;
    this.notice.hidden = false;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => { this.notice.hidden = true; }, 2400);
  }

  private expand(on: boolean) {
    if (this.expanded === on) return;
    this.expanded = on;
    this.el.classList.toggle('sp-expanded', on);
    this.el.querySelector<HTMLElement>('.sp-frame')!.inert = on;
    this.tabBar.inert = on;
    this.artBox.setAttribute('aria-expanded', String(on));
    if (on) this.collapse.focus();
    else this.artBox.focus({ preventScroll: true });
  }

  private startSearch() {
    if (!this.input.value.trim()) this.go('search');
    this.input.focus();
  }

  private resetQuery() {
    clearTimeout(this.deb);
    this.ctl?.abort();
    this.input.value = '';
    this.clearB.hidden = true;
    this.playB.disabled = true;
    this.results = [];
    this.spTracks = []; this.spArtists = []; this.spAlbums = []; this.spPlaylists = [];
    this.searchFilter = 'all';
    this.state = 'idle';
  }

  private clearSearch(focus = false) {
    this.resetQuery();
    this.renderNav();
    this.renderPills();
    this.renderBody();
    if (focus) this.input.focus();
  }

  private remember() {
    this.routes.push({
      tab: this.tab, query: this.input.value.trim(), filter: this.searchFilter,
      scroll: this.body.scrollTop, target: this.colTarget,
    });
  }

  back(): boolean {
    const modal = this.el.querySelector('.sp-modal-bg');
    if (modal) { modal.remove(); return true; }
    if (this.acctOpen) { this.acctOpen = false; this.renderAcct(); return true; }
    if (this.expanded) { this.expand(false); return true; }
    if (this.input.value.trim()) { this.clearSearch(); return true; }
    if (this.showSetup) { this.showSetup = false; this.renderAcct(); this.renderBody(); return true; }
    const previous = this.routes.pop();
    if (!previous) {
      if (this.tab === 'home') return false;
      this.go('home');
      return true;
    }
    const target = previous.target;
    if (previous.tab === 'collection' && target) {
      this.openCollection(target.kind, target.uri, target.name, target.subtitle, target.art, true);
    } else {
      this.go(previous.tab, true);
    }
    if (previous.query) {
      this.input.value = previous.query;
      this.clearB.hidden = false;
      this.playB.disabled = false;
      this.searchFilter = previous.filter;
      this.schedule(previous.query);
    }
    this.body.scrollTop = previous.scroll;
    return true;
  }

  private go(tab: Tab, restoring = false) {
    this.expand(false);
    if (!restoring) {
      if (tab === 'queue' || tab === 'devices') {
        if (this.tab !== tab) this.remember();
      } else this.routes = [];
    }
    if (this.tab !== tab && this.tab !== 'collection') this.scrollMemo.set(this.tab, this.body.scrollTop);
    this.tab = tab;
    this.resetQuery();
    if (tab === 'queue' && this.p.source.native && this.p.spotifyState.connected) this.p.send('spotifyQueue');
    if (tab === 'devices' && this.p.source.native && this.p.spotifyState.connected) this.p.send('spotifyDevices');
    this.renderNav();
    this.renderRailLib();
    this.renderPills();
    this.renderBody();
  }

  private openCollection(kind: 'playlist' | 'album' | 'artist' | 'liked', uri: string, name: string, subtitle: string, art: string, restoring = false) {
    if (!this.p.source.native || !this.p.spotifyState.connected) {
      if (kind === 'liked') return this.notify('Connect Spotify to open Liked Songs');
      this.playSpotify(uri, name, '', subtitle, '');
      return;
    }
    if (this.tab !== 'collection') this.scrollMemo.set(this.tab, this.body.scrollTop);
    this.expand(false);
    if (!restoring) this.remember();
    this.resetQuery();
    this.tab = 'collection';
    this.colFilter = '';
    this.colSort = 'default';
    this.colTarget = { kind, uri, name, subtitle, art };
    const cacheKey = kind === 'liked' ? 'liked' : uri;
    const hit = this.colCache.get(cacheKey);
    this.currentCollection = hit ?? null;
    this.colLoading = !hit;
    this.p.send('spotifyCollection', { kind, uri, name, subtitle, art });
    this.renderNav();
    this.renderRailLib();
    this.renderPills();
    this.renderBody();
  }

  private openCurrentArtist() {
    const m = this.p.media;
    if (!m || !this.p.spotifyState.connected) return;
    this.expand(false);
    const q = this.p.spotifyQueue?.current;
    const artistId = (q?.id === this.p.spotifyPlayback.trackId && q?.artistId) || this.p.spotifyHome?.recent?.find(t => t.id === this.p.spotifyPlayback.trackId)?.artistId;
    if (artistId) {
      this.openCollection('artist', `spotify:artist:${artistId}`, m.artist.split(',')[0].trim(), 'Artist', '');
    } else if (m.artist) {
      this.input.value = m.artist.split(',')[0].trim();
      this.clearB.hidden = false;
      this.playB.disabled = false;
      this.schedule(this.input.value);
    }
  }

  private batchCheckTracks(tracks: SpotifyTrack[]) {
    if (!this.p.source.native || !this.p.spotifyState.connected) return;
    const ids = tracks.map(t => t.id || '').filter(id => id && !this.checkedIds.has(id)).slice(0, 50);
    if (!ids.length) return;
    for (const id of ids) this.checkedIds.add(id);
    this.p.send('spotifyCheckSaved', { ids });
  }

  private toggleLike(id = this.p.spotifyPlayback.trackId) {
    if (!this.p.source.native || !this.p.spotifyState.connected || !id) {
      return this.notify('Connect Spotify while a track plays to save to Liked Songs');
    }
    if (this.pendingLikes.has(id)) return;
    this.pendingLikes.add(id);
    this.onSavedMap();
    this.p.send('spotifyLike', { id, like: !this.p.spotifySavedIds.has(id) });
  }

  private pickCurrentPlaylist() {
    const m = this.p.media;
    const tid = this.p.spotifyPlayback.trackId;
    if (!m || !tid || !this.p.spotifyState.connected) {
      return this.notify('Play a Spotify song while connected to add it to a playlist');
    }
    this.pickPlaylistFor({ id: tid, title: m.title, artist: m.artist, album: m.album, duration: m.duration, art: '', uri: `spotify:track:${tid}` });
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
    const wash = c.startsWith('#') && c.length === 7 ? `${c}38` : 'rgba(30,215,96,0.22)';
    this.el.style.setProperty('--sp-wash', wash);
  }

  private syncSleepBadge() {
    const active = this.p.sleepEndTrack || this.p.sleepUntil > Date.now();
    this.sleepB.classList.toggle('on', active);
    if (this.p.sleepEndTrack) this.sleepB.title = 'Sleep timer: end of track';
    else if (this.p.sleepUntil > Date.now()) {
      const mins = Math.max(1, Math.ceil((this.p.sleepUntil - Date.now()) / 60_000));
      this.sleepB.title = `Sleep timer: ${mins} min left`;
    } else this.sleepB.title = 'Sleep timer';
  }

  private syncPlaybackControls() {
    const pb = this.p.spotifyPlayback;
    this.likeB.replaceChildren(ICONS.heart(pb.liked));
    this.likeB.classList.toggle('on', pb.liked);
    this.likeB.disabled = this.pendingLikes.has(pb.trackId);
    this.likeB.setAttribute('aria-pressed', String(pb.liked));
    this.likeB.setAttribute('aria-label', pb.liked ? 'Remove from Liked Songs' : 'Save to Liked Songs');
    this.shuffleB.classList.toggle('on', pb.shuffle);
    this.repeatB.replaceChildren(ICONS.repeat(pb.repeat === 'track'));
    this.repeatB.classList.toggle('on', pb.repeat !== 'off');
    this.queueB.classList.toggle('on', this.tab === 'queue');
    this.devB.classList.toggle('on', this.tab === 'devices' || !!pb.deviceName);
    this.devB.title = pb.deviceName ? `Playing on ${pb.deviceName}` : 'Connect to a device';
    this.devTag.hidden = !pb.deviceName;
    if (pb.deviceName) this.devTag.textContent = pb.deviceName;
    if (pb.volume >= 0 && !this.volDragging) {
      this.volBar.value = String(pb.volume);
      this.volBar.style.setProperty('--p', `${pb.volume}%`);
      this.muteB.replaceChildren(ICONS.vol(pb.volume === 0));
      if (pb.volume > 0) this.lastNonZeroVol = pb.volume;
    }
  }

  private renderAcct() {
    const st = this.p.spotifyState;
    const name = st.displayName || 'Spotify';
    const refresh = () => { this.acctOpen = false; this.loadingHome = true; this.p.send('spotifyHome', { timeRange: this.timeRange }); this.p.send('spotifyPlayback'); this.renderAcct(); this.renderBody(true); };
    const btns = st.connected
      ? [
          h('button', { type: 'button', class: 'sp-avatar', 'aria-label': `Account: ${name}`, 'aria-expanded': this.acctOpen, title: name, onclick: () => { this.acctOpen = !this.acctOpen; this.renderAcct(); } }, name.trim().charAt(0).toUpperCase() || 'S'),
          this.acctOpen && h('div', { class: 'sp-menu', role: 'menu' },
            h('div', { class: 'sp-menu-name', dir: 'auto' }, name),
            h('button', { type: 'button', role: 'menuitem', onclick: refresh }, 'Refresh'),
            h('button', { type: 'button', role: 'menuitem', onclick: () => { this.acctOpen = false; this.p.send('spotifyDisconnect'); } }, 'Log out')),
        ].filter(Boolean) as HTMLElement[]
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
      h('button', { type: 'button', class: this.tab === 'search' || this.input.value.trim() ? 'sp-nav-btn on' : 'sp-nav-btn', onclick: () => this.startSearch() }, ICONS.search(), h('span', {}, 'Search')),
      item('library', 'Your Library', ICONS.library()),
      item('queue', 'Queue', ICONS.queue()),
    );
    const searching = this.tab === 'search' || !!this.input.value.trim();
    const tab = (on: boolean, label: string, ic: HTMLElement, act: () => void) => h('button', { type: 'button', class: on ? 'on' : '', 'aria-current': on ? 'page' : false, onclick: act }, ic, h('span', {}, label));
    this.tabBar.replaceChildren(
      tab(this.tab === 'home' && !searching, 'Home', ICONS.home(), () => this.go('home')),
      tab(searching, 'Search', ICONS.search(), () => this.startSearch()),
      tab(this.tab === 'library' && !searching, 'Your Library', ICONS.library(), () => this.go('library')),
    );
    this.backB.hidden = !this.routes.length;
    this.el.classList.toggle('sp-searching', searching);
    this.syncPlaybackControls();
  }

  private renderRailLib() {
    const mkPill = (id: RailFilter, label: string) => h('button', {
      type: 'button', class: this.railFilter === id ? 'sp-rpill on' : 'sp-rpill',
      onclick: () => { this.railFilter = id; this.renderRailLib(); },
    }, label);
    this.railPills.replaceChildren(mkPill('all', 'All'), mkPill('playlists', 'Playlists'), mkPill('albums', 'Albums'), mkPill('artists', 'Artists'));

    const rows: HTMLElement[] = [];
    const likedCount = this.p.spotifyHome?.savedTracksTotal || this.p.spotifyHome?.savedTracks?.length || 0;
    if (this.railFilter === 'all' || this.railFilter === 'playlists') {
      const onLiked = this.tab === 'collection' && this.colTarget?.kind === 'liked';
      rows.push(h('button', { type: 'button', class: onLiked ? 'sp-lib-item on' : 'sp-lib-item', onclick: () => this.openCollection('liked', 'liked', 'Liked Songs', this.p.spotifyState.displayName || 'Your Library', '') },
        h('span', { class: 'sp-lib-art liked' }, ICONS.heart(true)),
        h('span', { class: 'sp-lib-meta' }, h('div', { class: 'tt' }, 'Liked Songs'), h('div', { class: 'ta' }, likedCount ? `Playlist · ${likedCount}` : 'Playlist')),
      ));
      for (const pl of this.p.spotifyHome?.playlists ?? []) {
        const on = this.tab === 'collection' && this.colTarget?.uri === pl.uri;
        rows.push(h('button', { type: 'button', class: on ? 'sp-lib-item on' : 'sp-lib-item', onclick: () => this.openCollection('playlist', pl.uri, pl.name, pl.owner || 'Playlist', pl.art) },
          thumbEl(pl.art, 'sp-lib-art'),
          h('span', { class: 'sp-lib-meta' }, h('div', { class: 'tt', dir: 'auto' }, pl.name), h('div', { class: 'ta', dir: 'auto' }, pl.total ? `Playlist · ${pl.total}` : 'Playlist')),
        ));
      }
    }
    if (this.railFilter === 'albums') {
      for (const al of this.p.spotifyHome?.savedAlbums ?? []) {
        const on = this.tab === 'collection' && this.colTarget?.uri === al.uri;
        rows.push(h('button', { type: 'button', class: on ? 'sp-lib-item on' : 'sp-lib-item', onclick: () => this.openCollection('album', al.uri, al.name, `${al.artist}${al.year ? ` · ${al.year}` : ''}`, al.art) },
          thumbEl(al.art, 'sp-lib-art'),
          h('span', { class: 'sp-lib-meta' }, h('div', { class: 'tt', dir: 'auto' }, al.name), h('div', { class: 'ta', dir: 'auto' }, `Album · ${al.artist}`)),
        ));
      }
    }
    if (this.railFilter === 'artists') {
      for (const ar of this.p.spotifyHome?.followedArtists ?? []) {
        const on = this.tab === 'collection' && this.colTarget?.uri === ar.uri;
        rows.push(h('button', { type: 'button', class: on ? 'sp-lib-item on' : 'sp-lib-item', onclick: () => this.openCollection('artist', ar.uri, ar.name, 'Artist', ar.art) },
          thumbEl(ar.art, 'sp-lib-art round'),
          h('span', { class: 'sp-lib-meta' }, h('div', { class: 'tt', dir: 'auto' }, ar.name), h('div', { class: 'ta' }, 'Artist')),
        ));
      }
    }
    this.railLib.replaceChildren(...rows);
  }

  private renderPills() {
    const q = this.input.value.trim();
    if (q) {
      const cnt = (n: number) => n ? ` · ${n}` : '';
      const mk = (id: SearchFilter, label: string) => h('button', {
        type: 'button', class: this.searchFilter === id ? 'sp-pill on' : 'sp-pill',
        onclick: () => { this.searchFilter = id; this.renderPills(); this.renderBody(); },
      }, label);
      this.pills.replaceChildren(
        mk('all', 'All'),
        mk('tracks', `Songs${cnt(this.spTracks.length)}`),
        mk('artists', `Artists${cnt(this.spArtists.length)}`),
        mk('albums', `Albums${cnt(this.spAlbums.length)}`),
        mk('playlists', `Playlists${cnt(this.spPlaylists.length)}`),
      );
      return;
    }
    if (this.tab === 'search') {
      this.pills.replaceChildren();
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
      this.clearSearch(false);
      return;
    }
    this.results = [];
    this.spTracks = []; this.spArtists = []; this.spAlbums = []; this.spPlaylists = [];
    const cached = this.searchCache.get(q.toLowerCase());
    if (cached && this.p.spotifyState.connected) {
      this.spTracks = cached.tracks ?? [];
      this.spArtists = cached.artists ?? [];
      this.spAlbums = cached.albums ?? [];
      this.spPlaylists = cached.playlists ?? [];
      this.state = 'done';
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
    }, 210);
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
    this.afterClose(`Playing “${q}” on Spotify`);
    this.close();
  }

  private launchMood(query: string) {
    saveRecentSearch(query);
    this.input.value = query;
    this.clearB.hidden = false;
    this.playB.disabled = false;
    this.searchFilter = 'all';
    this.schedule(query);
  }

  private playSpotify(uri: string, label: string, title = '', artist = '', album = '', open = false, contextUri = '', shuffle?: boolean, uris?: string[]) {
    saveRecentSearch(label);
    const query = `${title} ${artist}`.trim() || label;
    if (this.p.source.native) {
      const payload: Record<string, unknown> = { uri, query, title, artist, album, open };
      if (contextUri) payload.contextUri = contextUri;
      if (uris?.length) {
        const start = Math.max(0, uris.indexOf(uri));
        payload.uris = uris.slice(start, start + 50);
      }
      if (shuffle !== undefined) payload.shuffle = shuffle;
      this.p.send('spotifyPlay', payload);
    } else {
      this.p.send('playSearch', { query, title: title || label, artist, album, open });
    }
    this.afterClose(open ? `Opening “${label}” in Spotify` : `Playing “${label}” on Spotify`);
    this.close();
  }

  private playHit(hit: LrcHit, open = false) {
    const query = `${hit.trackName} ${hit.artistName}`.trim();
    saveRecentSearch(hit.trackName);
    this.p.send('playSearch', { query, title: hit.trackName, artist: hit.artistName, album: hit.albumName ?? '', open });
    this.afterClose(open ? `Opening “${hit.trackName}” in Spotify` : `Playing “${hit.trackName}” on Spotify`);
    this.close();
  }

  private playLocalRecent(r: RecentTrack, open = false) {
    const query = `${r.title} ${r.artist}`.trim();
    saveRecentSearch(r.title);
    this.p.send('playSearch', { query, title: r.title, artist: r.artist, album: r.album, open });
    this.afterClose(open ? `Opening “${r.title}” in Spotify` : `Playing “${r.title}” on Spotify`);
    this.close();
  }

  private syncNow() {
    const m = this.p.media;
    this.nowTitle.textContent = m?.title ?? 'Nothing playing';
    this.nowArtist.textContent = m ? `${m.artist || 'Spotify'}` : 'Pick a song or search above';
    this.ppB.replaceChildren(icon(m?.playing ? 'pause' : 'play'));
    this.bar.disabled = !m?.duration || !m.canSeek;
    if (this.trackKey !== JSON.stringify([m?.key, m?.title, m?.artist]) || this.bar.disabled) {
      this.trackKey = JSON.stringify([m?.key, m?.title, m?.artist]);
      this.lastPct = this.lastPosText = '';
      this.seeking = false;
      this.held = 0;
    }
    if (m && this.p.spotifyPlayback.volume < 0 && !this.volDragging) {
      const pct = Math.round((m.volume ?? 0.6) * 100);
      this.volBar.value = String(pct);
      this.volBar.style.setProperty('--p', `${pct}%`);
      this.muteB.replaceChildren(ICONS.vol(pct === 0));
    }
    const artTag = m && this.p.img ? 1 : 0;
    if (artTag !== this.drawnArt || (artTag === 1 && !this.artBox.querySelector('canvas'))) {
      this.drawnArt = artTag;
      if (artTag && this.p.img) {
        const c = h('canvas', { width: 768, height: 768 });
        c.getContext('2d')!.drawImage(this.p.img, 0, 0, c.width, c.height);
        this.artBox.replaceChildren(c);
      } else {
        this.artBox.replaceChildren(icon('music-notes'));
      }
    }
    this.tick();
  }

  private tick() {
    const m = this.p.media;
    if (!m) {
      if (this.lastPosText !== '0:00') { this.bar.value = '0'; this.tA.textContent = this.lastPosText = '0:00'; this.tB.textContent = ''; this.bar.style.setProperty('--p', '0%'); this.lastPct = '0%'; }
      return;
    }
    if (!this.seeking && Date.now() > this.held) {
      const pos = Math.min(m.duration || Infinity, this.p.stage.clock.get());
      const txt = fmt(pos), durTxt = m.duration ? fmt(m.duration) : '';
      const pct = `${(m.duration ? (pos / m.duration) * 100 : 0).toFixed(2)}%`;
      if (txt !== this.lastPosText) { this.tA.textContent = this.lastPosText = txt; }
      if (this.tB.textContent !== durTxt) { this.tB.textContent = durTxt; }
      if (pct !== this.lastPct) {
        this.lastPct = pct;
        this.bar.value = String(m.duration ? pos / m.duration : 0);
        this.bar.style.setProperty('--p', pct);
      }
    }
    this.syncSleepBadge();
  }

  private setupBox(): HTMLElement {
    const st = this.p.spotifyState;
    const val = this.draftClientId || st.clientId;
    this.clientInput = h('input', { type: 'text', value: val, placeholder: 'Paste your Spotify Developer Client ID', 'aria-label': 'Spotify Client ID', oninput: () => { this.draftClientId = this.clientInput?.value ?? ''; } });
    const uri = st.redirectUri || 'afterglow-spotify://callback';
    return h('div', { class: 'sp-setup' },
      h('h4', {}, 'Connect your Spotify account'),
      h('p', {}, 'Uses official Spotify OAuth PKCE (no secret stored, tokens stay privately on your tablet). Create an app at developer.spotify.com/dashboard and add Redirect URI: ', h('code', {}, uri)),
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

  private filteredCollectionTracks(tracks: SpotifyTrack[]): SpotifyTrack[] {
    const q = this.colFilter.trim().toLowerCase();
    let list = q ? tracks.filter(t => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q)) : [...tracks];
    if (this.colSort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (this.colSort === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist));
    else if (this.colSort === 'duration') list.sort((a, b) => (b.duration || 0) - (a.duration || 0));
    else if (this.colSort === 'added') list.sort((a, b) => (b.playedAt || '').localeCompare(a.playedAt || ''));
    return list;
  }

  private renderBody(keepScroll = false) {
    const prevTop = keepScroll ? this.body.scrollTop : (this.scrollMemo.get(this.tab) ?? 0);
    const q = this.input.value.trim();
    const parts: HTMLElement[] = [];

    if (q) {
      parts.push(h('div', { class: 'sp-direct' },
        h('button', { type: 'button', class: 'sp-btn-p', onclick: () => this.submit() }, icon('play'), `Play “${q}”`),
        h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { saveRecentSearch(q); this.p.send('playSearch', { query: q, open: true }); this.close(); } }, icon('arrow-square-out'), 'Open in Spotify app'),
      ));
      if (this.state === 'loading') {
        parts.push(skelRows(6));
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
      this.body.scrollTop = 0;
      return;
    }

    if (this.showSetup && !this.p.spotifyState.connected) parts.push(this.setupBox());
    if (this.p.spotifyState.error && this.p.spotifyState.connected) parts.push(h('p', { class: 'sp-err' }, this.p.spotifyState.error));

    const home = this.p.spotifyHome;
    const connected = this.p.spotifyState.connected;

    if (this.tab === 'search') {
      parts.push(h('div', { class: 'sp-greet' }, 'Search'));
      const recentTerms = loadRecentSearches();
      if (recentTerms.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Recent searches',
          h('button', { type: 'button', class: 'sp-link-sm', onclick: () => { clearRecentSearches(); this.renderBody(true); } }, 'Clear all'),
        ));
        parts.push(h('div', { class: 'sp-chips' }, ...recentTerms.map(term =>
          h('span', { class: 'sp-chip' },
            h('button', { type: 'button', class: 'sp-chip-hit', onclick: () => this.launchMood(term) }, icon('magnifying-glass'), term),
            h('button', { type: 'button', class: 'sp-chip-x', 'aria-label': `Remove ${term}`, onclick: () => { removeRecentSearch(term); this.renderBody(true); } }, icon('x')),
          ),
        )));
      }

      parts.push(h('div', { class: 'sp-sec' }, 'Browse moods & genres'));
      parts.push(h('div', { class: 'sp-moods' }, ...MOODS.map(([label, query, bg]) =>
        h('button', { type: 'button', class: 'sp-mood', style: `background:${bg}`, onclick: () => this.launchMood(query) }, label),
      )));
    } else if (this.tab === 'collection') {
      const col = this.currentCollection;
      const meta = this.colTarget ?? col;
      if (meta) {
        const isLiked = meta.kind === 'liked';
        const rawId = meta.uri.split(':').pop() || '';
        const plEntry = meta.kind === 'playlist' ? this.p.spotifyHome?.playlists?.find(p => p.uri === meta.uri || (rawId && p.id === rawId)) : undefined;
        const ownerId = col?.ownerId || plEntry?.ownerId || '';
        const myId = this.p.spotifyState.userId || '';
        const isOwnedPl = meta.kind === 'playlist' && !!(plEntry?.owned || (myId && ownerId && myId === ownerId));
        const isFollowedPl = meta.kind === 'playlist' && !!plEntry;
        const isSavedAlbum = meta.kind === 'album' && !!(this.p.spotifyHome?.savedAlbums?.some(a => a.uri === meta.uri || (rawId && a.id === rawId)));
        const isFollowedArtist = meta.kind === 'artist' && !!(this.p.spotifyHome?.followedArtists?.some(a => a.uri === meta.uri || (rawId && a.id === rawId)));
        const totalTxt = col?.tracks?.length ? ` · ${col.tracks.length} songs${fmtTotal(col.tracks) ? ` · ${fmtTotal(col.tracks)}` : ''}` : '';
        const followersTxt = meta.kind === 'artist' && col?.followers && col.followers > 0 ? ` · ${fmtNum(col.followers)} followers` : '';

        parts.push(h('div', { class: 'sp-col-head' },
          h('span', { class: meta.kind === 'artist' ? 'sp-col-art round' : isLiked ? 'sp-col-art liked' : 'sp-col-art' },
            isLiked ? ICONS.heart(true) : (meta.art && /^https:/.test(meta.art) ? h('img', { src: meta.art, alt: '', decoding: 'async' }) : icon('music-notes'))),
          h('div', { class: 'sp-col-info' },
            h('div', { class: 'sp-col-kicker' }, isLiked ? 'Playlist' : meta.kind),
            h('div', { class: 'sp-col-title', dir: 'auto' }, meta.name),
            col?.description ? h('div', { class: 'sp-col-desc', dir: 'auto' }, col.description) : null,
            h('div', { class: 'sp-col-sub' }, `${meta.subtitle || 'Spotify'}${followersTxt}${totalTxt}`),
            meta.kind === 'artist' && col?.genres?.length ? h('div', { class: 'sp-chips', style: 'margin-top:8px' }, ...col.genres.map(g => h('span', { class: 'sp-genre' }, g))) : null,
          ),
        ));

        const playAllUris = col?.ok && col.tracks.length ? col.tracks.map(t => t.uri) : undefined;
        parts.push(h('div', { class: 'sp-col-acts' },
          h('button', { type: 'button', class: 'sp-big-play', 'aria-label': 'Play all', disabled: isLiked && !playAllUris, onclick: () => {
            if (isLiked && playAllUris?.length) this.playSpotify(playAllUris[0], 'Liked Songs', col!.tracks[0].title, col!.tracks[0].artist, col!.tracks[0].album, false, '', false, playAllUris);
            else this.playSpotify(meta.uri, meta.name, '', meta.subtitle, '');
          } }, icon('play')),
          h('button', { type: 'button', class: 'sp-btn-s', disabled: isLiked && !playAllUris, onclick: () => {
            if (isLiked && playAllUris?.length) this.playSpotify(playAllUris[0], 'Liked Songs', col!.tracks[0].title, col!.tracks[0].artist, col!.tracks[0].album, false, '', true, playAllUris);
            else this.playSpotify(meta.uri, meta.name, '', meta.subtitle, '', false, '', true);
          } }, ICONS.shuffle(), 'Shuffle'),
          meta.kind === 'album' && rawId ? h('button', { type: 'button', class: isSavedAlbum ? 'sp-btn-s on' : 'sp-btn-s', onclick: () => { this.p.send('spotifySaveAlbum', { id: rawId, save: !isSavedAlbum }); this.notify(isSavedAlbum ? 'Removing album…' : 'Saving album…'); } }, ICONS.heart(isSavedAlbum), isSavedAlbum ? 'Saved' : 'Save') : null,
          meta.kind === 'artist' && rawId ? h('button', { type: 'button', class: isFollowedArtist ? 'sp-btn-s on' : 'sp-btn-s', onclick: () => { this.p.send('spotifyFollowArtist', { id: rawId, follow: !isFollowedArtist }); this.notify(isFollowedArtist ? 'Unfollowing…' : 'Following…'); } }, isFollowedArtist ? 'Following' : 'Follow') : null,
          isOwnedPl && rawId ? h('button', { type: 'button', class: 'sp-btn-s', onclick: () => this.openEditPlaylist(rawId, meta.name, col?.description || plEntry?.description || '', col?.isPublic ?? plEntry?.isPublic ?? false) }, ICONS.edit(), 'Edit') : null,
          meta.kind === 'playlist' && !isOwnedPl && rawId ? h('button', { type: 'button', class: isFollowedPl ? 'sp-btn-s on' : 'sp-btn-s', onclick: () => { this.p.send('spotifyFollowPlaylist', { playlistId: rawId, follow: !isFollowedPl }); this.notify(isFollowedPl ? 'Removing playlist…' : 'Following playlist…'); } }, ICONS.heart(isFollowedPl), isFollowedPl ? 'Saved' : 'Follow') : null,
          meta.kind === 'artist' ? h('button', { type: 'button', class: 'sp-btn-s', onclick: () => this.launchMood(`${meta.name} radio mix`) }, ICONS.radio(), 'Radio') : null,
          !isLiked ? h('button', { type: 'button', class: 'sp-btn-s', onclick: () => this.playSpotify(meta.uri, meta.name, '', meta.subtitle, '', true) }, icon('arrow-square-out'), 'Open') : null,
        ));
      }

      if (this.colLoading) {
        parts.push(skelRows(8));
      } else if (col?.ok && col.tracks.length) {
        const listBox = h('div', { class: 'sp-list' });
        const ctxUri = (meta?.kind === 'artist' || meta?.kind === 'liked') ? '' : meta?.uri ?? '';
        const remPlId = meta?.kind === 'playlist' && col?.ownerId && this.p.spotifyState.userId && col.ownerId === this.p.spotifyState.userId
          ? (meta.uri.split(':').pop() || '')
          : '';
        const drawList = () => {
          const filtered = this.filteredCollectionTracks(col.tracks);
          const listUris = ctxUri ? undefined : filtered.map(x => x.uri);
          if (!filtered.length) listBox.replaceChildren(h('p', { class: 'sp-note' }, 'No songs match your filter.'));
          else listBox.replaceChildren(...filtered.map((t, i) => this.spotifyTrackRow(t, i + 1, ctxUri, listUris, remPlId)));
        };
        if (col.tracks.length > 5) {
          const fIn = h('input', { type: 'search', value: this.colFilter, placeholder: 'Filter songs in this list…', 'aria-label': 'Filter collection' }) as HTMLInputElement;
          fIn.addEventListener('input', () => { this.colFilter = fIn.value; drawList(); });
          const sorts: [SortMode, string][] = [['default', 'Default'], ['title', 'Title'], ['artist', 'Artist'], ['duration', 'Length'], ...(meta?.kind === 'playlist' || meta?.kind === 'liked' ? [['added', 'Recent'] as [SortMode, string]] : [])];
          const sRow = h('div', { class: 'sp-sort-row' });
          const drawSorts = () => sRow.replaceChildren(...sorts.map(([id, lbl]) => h('button', { type: 'button', class: this.colSort === id ? 'sp-rpill on' : 'sp-rpill', onclick: () => { this.colSort = id; drawSorts(); drawList(); } }, lbl)));
          drawSorts();
          parts.push(h('div', { class: 'sp-col-tools' }, fIn, sRow));
        }
        drawList();
        if (meta?.kind === 'artist') parts.push(h('div', { class: 'sp-sec' }, 'Songs'));
        parts.push(listBox);
      } else {
        parts.push(h('p', { class: 'sp-note' }, col?.error || (meta?.kind === 'liked' ? 'Your Liked Songs list is empty.' : 'No tracks returned for this item. Tap Play above to play it directly on Spotify.')));
      }
      if (meta?.kind === 'artist' && col?.albums?.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Albums & Singles'));
        parts.push(this.albumShelf(col.albums));
      }
    } else if (this.tab === 'queue') {
      parts.push(h('div', { class: 'sp-greet', style: 'display:flex;align-items:center;justify-content:space-between' },
        h('span', {}, 'Queue'),
        connected ? h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { this.p.send('spotifyQueue'); this.notify('Refreshing queue…'); } }, icon('arrows-clockwise'), 'Refresh') : null,
      ));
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
          parts.push(h('p', { class: 'sp-note' }, 'Queue is empty. Tap the queue button on any song to add it here.'));
        }
      } else if (this.p.offline.coming.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Up next', h('small', {}, 'From media session')));
        parts.push(this.queueList(this.p.offline.coming));
      } else {
        parts.push(h('p', { class: 'sp-note' }, connected ? (qState?.error || 'Loading live Spotify queue…') : 'Connect your Spotify account to view and edit your live Spotify queue.'));
      }
    } else if (this.tab === 'devices') {
      parts.push(h('div', { class: 'sp-greet', style: 'display:flex;align-items:center;justify-content:space-between' },
        h('span', {}, 'Devices'),
        connected ? h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { this.p.send('spotifyDevices'); this.notify('Scanning devices…'); } }, icon('arrows-clockwise'), 'Refresh') : null,
      ));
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
      parts.push(h('div', { class: 'sp-sec', style: 'margin-top:26px' }, 'Sleep timer', h('small', {}, 'Bedside')));
      parts.push(this.sleepChips());
    } else if (this.tab === 'home') {
      parts.push(h('div', { class: 'sp-greet' }, greeting()));
      if (connected && home?.ok && home.recent?.length) {
        parts.push(h('div', { class: 'sp-grid' }, ...home.recent.slice(0, 8).map(t => this.spotifyQuickCard(t))));
      } else if (connected && this.loadingHome && !home) {
        parts.push(skelGrid(8));
      } else if (this.p.recents.length) {
        parts.push(h('div', { class: 'sp-grid' }, ...this.p.recents.slice(0, 8).map(r => this.localQuickCard(r))));
      }


      if (connected) {
        if (this.loadingHome && !home) {
          parts.push(skelRows(4));
        } else if (home?.ok) {
          const ranges: [TimeRange, string][] = [['short_term', '4 weeks'], ['medium_term', '6 months'], ['long_term', 'All time']];
          parts.push(h('div', { class: 'sp-sec' }, 'Your top tracks',
            h('div', { class: 'sp-range-row' }, ...ranges.map(([r, lbl]) =>
              h('button', { type: 'button', class: this.timeRange === r ? 'sp-rpill on' : 'sp-rpill', onclick: () => { this.timeRange = r; this.p.send('spotifyTop', { timeRange: r }); this.renderBody(true); } }, lbl),
            )),
          ));
          if (home.topTracks?.length) parts.push(this.trackShelf(home.topTracks));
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
      if (!connected && !this.p.recents.length && !this.p.offline.coming.length) {
        parts.push(h('p', { class: 'sp-note' }, 'Play something on Spotify or search above to build your Recents. Connect your account to see your library, queue and devices.'));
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
          h('button', { type: 'button', class: 'sp-btn-p', onclick: () => { this.showNewPl = !this.showNewPl; this.renderBody(true); } }, ICONS.plus(), this.showNewPl ? 'Cancel' : 'New playlist'),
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
              h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { this.showNewPl = false; this.renderBody(true); } }, 'Cancel'),
            ),
          ));
        }
      }
      if (connected && home?.ok) {
        const likedTotal = home.savedTracksTotal || home.savedTracks?.length || 0;
        parts.push(h('button', { type: 'button', class: 'sp-qcard sp-liked-hero', onclick: () => this.openCollection('liked', 'liked', 'Liked Songs', this.p.spotifyState.displayName || 'Your Library', '') },
          h('span', { class: 'sp-thumb liked' }, ICONS.heart(true)),
          h('span', { class: 'sp-meta' }, h('div', { class: 'tt' }, 'Liked Songs'), h('div', { class: 'ta' }, likedTotal ? `${likedTotal} saved songs` : 'Tap to open')),
          playFab(),
        ));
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
          parts.push(h('div', { class: 'sp-sec' }, 'Recent likes',
            h('button', { type: 'button', class: 'sp-link-sm', onclick: () => this.openCollection('liked', 'liked', 'Liked Songs', this.p.spotifyState.displayName || 'Your Library', '') }, 'View all'),
          ));
          parts.push(h('div', { class: 'sp-list' }, ...home.savedTracks.slice(0, 12).map((t, i) => this.spotifyTrackRow(t, i + 1, '', sUris))));
        }
      } else if (!connected) {
        parts.push(h('p', { class: 'sp-note' }, 'Tap “Connect account” to load your Spotify Playlists, Saved Albums, Followed Artists, and Liked Songs.'));
        if (this.p.offline.coming.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Up next'));
          parts.push(this.queueList(this.p.offline.coming));
        }
      } else {
        parts.push(skelRows(6));
      }
    }

    this.body.replaceChildren(...parts);
    this.body.scrollTop = prevTop;
  }

  private sleepChips(): HTMLElement {
    const opts: [number | 'track', string][] = [[0, 'Off'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], ['track', 'End of track']];
    const isOn = (v: number | 'track') => v === 'track' ? this.p.sleepEndTrack : v === 0 ? (!this.p.sleepEndTrack && this.p.sleepUntil <= Date.now()) : Math.abs((this.p.sleepUntil - Date.now()) / 60_000 - v) < 15 && this.p.sleepUntil > Date.now();
    return h('div', { class: 'sp-chips' }, ...opts.map(([v, lbl]) =>
      h('button', { type: 'button', class: isOn(v) ? 'sp-pill on' : 'sp-pill', onclick: () => {
        this.p.setSleepTimer(v);
        this.syncSleepBadge();
        this.notify(v === 0 ? 'Sleep timer off' : v === 'track' ? 'Pausing after this track' : `Sleep timer set for ${lbl}`);
        if (this.tab === 'devices') this.renderBody(true);
      } }, lbl),
    ));
  }

  private openSleepModal() {
    const modal = h('div', { class: 'sp-modal-bg', onclick: (e: Event) => { if (e.target === modal) modal.remove(); } },
      h('div', { class: 'sp-modal' },
        h('div', { class: 'sp-modal-h' }, h('b', {}, 'Sleep timer'), h('button', { type: 'button', class: 'sp-ico-b', onclick: () => modal.remove() }, icon('x'))),
        h('div', { class: 'sp-modal-list', style: 'padding:14px 16px' },
          h('p', { class: 'sp-note', style: 'margin-top:0' }, 'Automatically pauses Spotify so music stops once you fall asleep — keeps working after you return to lyrics.'),
          this.sleepChips(),
        ),
      ),
    );
    this.el.append(modal);
  }

  private openEditPlaylist(playlistId: string, curName: string, curDesc: string, curPub: boolean) {
    const nameIn = h('input', { type: 'text', value: curName, placeholder: 'Playlist name', 'aria-label': 'Playlist name' }) as HTMLInputElement;
    const descIn = h('input', { type: 'text', value: curDesc, placeholder: 'Description', 'aria-label': 'Playlist description' }) as HTMLInputElement;
    let isPub = curPub;
    const pubBtn = h('button', { type: 'button', class: isPub ? 'sp-btn-s on' : 'sp-btn-s', onclick: () => { isPub = !isPub; pubBtn.classList.toggle('on', isPub); pubBtn.textContent = isPub ? 'Public' : 'Private'; } }, isPub ? 'Public' : 'Private');
    const modal = h('div', { class: 'sp-modal-bg', onclick: (e: Event) => { if (e.target === modal) modal.remove(); } },
      h('div', { class: 'sp-modal' },
        h('div', { class: 'sp-modal-h' }, h('b', {}, 'Edit playlist'), h('button', { type: 'button', class: 'sp-ico-b', onclick: () => modal.remove() }, icon('x'))),
        h('div', { class: 'sp-setup', style: 'margin:0;box-shadow:none' },
          nameIn,
          descIn,
          h('div', { class: 'acts' },
            pubBtn,
            h('button', { type: 'button', class: 'sp-btn-p', onclick: () => {
              const nm = nameIn.value.trim();
              if (!nm) return this.notify('Playlist name cannot be empty');
              this.p.send('spotifyUpdatePlaylist', { playlistId, name: nm, description: descIn.value.trim(), public: isPub });
              modal.remove();
              this.notify('Saving playlist…');
            } }, 'Save changes'),
          ),
        ),
      ),
    );
    this.el.append(modal);
    nameIn.focus();
  }

  private pickPlaylistFor(t: SpotifyTrack) {
    const allPls = this.p.spotifyHome?.playlists ?? [];
    const pls = allPls.filter(p => p.owned !== false || p.collaborative);
    if (!this.p.source.native || !this.p.spotifyState.connected || !t.uri.startsWith('spotify:track:')) {
      return this.notify('Connect Spotify to save tracks into playlists');
    }
    const newIn = h('input', { type: 'text', placeholder: 'New playlist name…', 'aria-label': 'New playlist name' }) as HTMLInputElement;
    const modal = h('div', { class: 'sp-modal-bg', onclick: (e: Event) => { if (e.target === modal) modal.remove(); } },
      h('div', { class: 'sp-modal' },
        h('div', { class: 'sp-modal-h' }, h('b', {}, `Add “${t.title}”`), h('button', { type: 'button', class: 'sp-ico-b', onclick: () => modal.remove() }, icon('x'))),
        h('div', { class: 'sp-modal-new' },
          newIn,
          h('button', { type: 'button', class: 'sp-btn-p', onclick: () => {
            const nm = newIn.value.trim();
            if (!nm) return this.notify('Enter a name first');
            this.p.send('spotifyCreatePlaylist', { name: nm, public: false, addUri: t.uri });
            modal.remove();
            this.notify(`Creating “${nm}” & adding song…`);
          } }, 'Create & add'),
        ),
        h('div', { class: 'sp-modal-list' }, ...(pls.length ? pls : allPls).map(pl =>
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

  private isTrackActive(t: { id?: string; title: string; artist?: string }): boolean {
    const m = this.p.media;
    if (!m) return false;
    if (t.id && this.p.spotifyPlayback.trackId) return t.id === this.p.spotifyPlayback.trackId;
    if (m.title.toLowerCase() !== t.title.toLowerCase()) return false;
    const pArtist = (t.artist || '').toLowerCase().split(',')[0].trim();
    return !pArtist || m.artist.toLowerCase().includes(pArtist);
  }

  private spotifyQuickCard(t: SpotifyTrack) {
    const active = this.isTrackActive(t);
    return h('button', { type: 'button', class: active ? 'sp-qcard on' : 'sp-qcard', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album) },
      thumbEl(t.art, 'sp-thumb'),
      h('span', { class: 'sp-meta' }, h('div', { class: 'tt', dir: 'auto', title: `${t.title} · ${t.artist}` }, t.title)),
      playFab(),
    );
  }

  private localQuickCard(r: RecentTrack) {
    const active = this.isTrackActive(r);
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
    const active = this.isTrackActive(t);
    const liked = !!(t.id && this.p.spotifySavedIds.has(t.id));
    const likeBtn = t.id
      ? h('button', { type: 'button', 'data-like-id': t.id, 'aria-pressed': String(liked), class: liked ? 'sp-ico-b on' : 'sp-ico-b', 'aria-label': `Like ${t.title}`, title: liked ? 'Remove from Liked Songs' : 'Save to Liked Songs', disabled: this.pendingLikes.has(t.id), onclick: () => this.toggleLike(t.id) }, ICONS.heart(liked))
      : null;
    const subEl = t.artistId
      ? h('span', { class: 'ta', dir: 'auto' },
          h('span', { class: 'sp-art-lnk', onclick: (e: Event) => { e.stopPropagation(); this.openCollection('artist', `spotify:artist:${t.artistId}`, t.artist.split(',')[0].trim(), 'Artist', ''); } }, t.artist),
          t.album ? ` · ${t.album}` : '')
      : h('div', { class: 'ta', dir: 'auto' }, `${t.artist}${t.album ? ` · ${t.album}` : ''}`);
    return h('div', { class: active ? 'sp-row on' : 'sp-row' },
      num !== undefined ? h('span', { class: 'sp-num' }, active && this.p.media?.playing ? eqBars() : String(num)) : null,
      h('button', { type: 'button', class: 'sp-hit', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album, false, contextUri, undefined, uris) },
        thumbEl(t.art, 'sp-disc'),
        h('span', { class: 'sp-meta' },
          h('div', { class: 'tt', dir: 'auto' }, t.title),
          subEl,
        ),
        t.duration > 0 ? h('span', { class: 'sp-dur' }, fmt(t.duration)) : null,
      ),
      likeBtn,
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Add ${t.title} to queue`, title: 'Add to queue', onclick: () => this.queueTrack(t.uri, t.title) }, ICONS.queue()),
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Add ${t.title} to playlist`, title: 'Add to playlist', onclick: () => this.pickPlaylistFor(t) }, ICONS.plus()),
      removePlaylistId ? h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Remove ${t.title}`, title: 'Remove from playlist', onclick: () => { this.p.send('spotifyRemoveFromPlaylist', { playlistId: removePlaylistId, uri: t.uri }); this.notify(`Removing “${t.title}”…`); } }, icon('x')) : null,
      h('button', { type: 'button', class: 'sp-ico-b', 'aria-label': `Open ${t.title} in Spotify`, title: 'Open in Spotify', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album, true) }, icon('arrow-square-out')),
    );
  }

  private localTrackRow(r: RecentTrack) {
    const active = this.isTrackActive(r);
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
    const active = this.isTrackActive({ title: hit.trackName, artist: hit.artistName });
    const synced = !!(hit.syncedLyrics || hit.hasSyncedLyrics || hit.hasLyricsfile);
    return h('div', { class: active ? 'sp-row on' : 'sp-row' },
      h('button', { type: 'button', class: 'sp-hit', onclick: () => this.playHit(hit, false) },
        h('span', { class: 'sp-disc' }, icon(active && this.p.media?.playing ? 'waveform' : 'play')),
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
