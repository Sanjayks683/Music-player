/** Authentic Spotify Encore-styled Home, Recents, Search, and Now Playing remote sheet. */
import './spotify.css';
import { searchCatalog, type LrcHit } from '../core/lyrics';
import { mostPlayedRecents, type RecentTrack } from '../app/recents';
import type { SpotifyArtist, SpotifyPlaylist, SpotifyTrack } from '../app/source';
import type { Player } from '../app/player';
import { button, h, icon, skipIcon } from './dom';

const RECENT_KEY = 'afterglow.spotifyRecent';
const MAX_RECENT = 8;

type Tab = 'home' | 'recents' | 'library';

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
  h('span', { class: cls }, art && /^https:|^data:/.test(art) ? h('img', { src: art, alt: '', loading: 'lazy' }) : icon('music-notes'));

const playFab = () => h('span', { class: 'sp-fab', 'aria-hidden': 'true' }, icon('play'));

export class SpotifySheet {
  readonly el = h('div', { class: 'sheet sp-sheet', role: 'dialog', 'aria-label': 'Spotify Home, Recents, and Search' });
  private ambient = h('div', { class: 'sp-ambient' });
  private input = h('input', { type: 'search', placeholder: 'What do you want to play?', 'aria-label': 'Search Spotify', autocomplete: 'off', enterkeyhint: 'play' });
  private clearB = h('button', { type: 'button', class: 'sp-clear', 'aria-label': 'Clear search', onclick: () => { this.input.value = ''; this.clearB.hidden = true; this.playB.disabled = true; this.results = []; this.spTracks = []; this.spPlaylists = []; this.state = 'idle'; this.renderBody(); this.input.focus(); } }, icon('x'));
  private playB = h('button', { type: 'button', class: 'sp-playbtn', onclick: () => this.submit() }, icon('play'), h('span', { class: 'lbl' }, 'Play'));
  private pills = h('div', { class: 'sp-pills' });
  private body = h('div', { class: 'sp-body' });

  private artBox = h('div', { class: 'sp-art' }, icon('music-notes'));
  private nowTitle = h('div', { class: 'tt', dir: 'auto' });
  private nowArtist = h('div', { class: 'ta', dir: 'auto' });
  private bar = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, 'aria-label': 'Song position' });
  private tA = h('span', {}, '0:00');
  private tB = h('span', {}, '');
  private ppB = button('Play or pause', [icon('play')], () => this.p.send('toggle'), 'sp-main');

  private tab: Tab = 'home';
  private results: LrcHit[] = [];
  private spTracks: SpotifyTrack[] = [];
  private spPlaylists: SpotifyPlaylist[] = [];
  private state: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  private showSetup = false;
  private draftClientId = '';
  private clientInput: HTMLInputElement | null = null;
  private deb = 0;
  private ctl?: AbortController;
  private timer = 0;
  private seeking = false;
  private held = 0;
  private drawnArt = -1;
  private loadingHome = false;

  private onChange = () => this.syncNow();
  private onArt = () => { this.drawnArt = -1; this.syncNow(); };
  private onColors = () => this.syncWash();
  private onSpotify = () => {
    if (this.p.spotifyState.connected) {
      this.showSetup = false;
      if (!this.p.spotifyHome) { this.loadingHome = true; this.p.send('spotifyHome'); }
    }
    this.renderPills();
    this.renderBody();
  };
  private onHome = () => { this.loadingHome = false; this.renderBody(); };
  private onResults = () => {
    const r = this.p.spotifyResults;
    const q = this.input.value.trim();
    if (!r || r.query.trim().toLowerCase() !== q.toLowerCase()) return;
    if (r.ok) {
      this.spTracks = r.tracks ?? [];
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

    const head = h('div', { class: 'sp-head' },
      h('div', { class: 'sp-brand' }, spotifyMark(), h('span', {}, 'Spotify')),
      h('div', { class: 'sp-bar' }, icon('magnifying-glass'), this.input, this.clearB, this.playB),
      h('div', { class: 'sp-head-right' },
        h('button', { type: 'button', class: 'sp-close', 'aria-label': 'Close', title: 'Close', onclick: () => this.close() }, icon('x')),
      ),
    );

    const footer = h('div', { class: 'sp-player' },
      h('div', { class: 'sp-p-left' }, this.artBox, h('div', { class: 'sp-now' }, this.nowTitle, this.nowArtist)),
      h('div', { class: 'sp-p-mid' },
        h('div', { class: 'sp-ctl' },
          button('Back 15 seconds', [skipIcon(-1)], () => this.p.send('skip', { by: -15 })),
          button('Previous', [icon('rewind')], () => this.p.send('prev')),
          this.ppB,
          button('Next', [icon('fast-forward')], () => this.p.send('next')),
          button('Forward 15 seconds', [skipIcon(1)], () => this.p.send('skip', { by: 15 })),
        ),
        h('div', { class: 'sp-prog' }, this.tA, this.bar, this.tB),
      ),
      h('div', { class: 'sp-p-right' },
        h('button', { type: 'button', class: 'sp-open', title: 'Open Spotify', onclick: () => this.p.send('openPlayer') }, icon('arrow-square-out'), h('span', {}, 'Open Spotify')),
      ),
    );

    this.el.append(this.ambient, head, this.pills, this.body, footer);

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
      this.seeking = false;
      this.held = Date.now() + 1200;
      this.p.send('seek', { pos: +this.bar.value * (this.p.media?.duration ?? 0), key: this.p.media?.key });
    });
  }

  open(host: HTMLElement) {
    host.append(this.el);
    requestAnimationFrame(() => { this.el.classList.add('on'); });
    this.p.addEventListener('change', this.onChange);
    this.p.addEventListener('art', this.onArt);
    this.p.addEventListener('colors', this.onColors);
    this.p.addEventListener('spotify', this.onSpotify);
    this.p.addEventListener('spotifyHome', this.onHome);
    this.p.addEventListener('spotifyResults', this.onResults);
    if (this.p.source.native && this.p.spotifyState.connected) {
      this.loadingHome = true;
      this.p.send('spotifyHome');
    }
    this.syncWash();
    this.syncNow();
    this.renderPills();
    this.renderBody();
    this.timer = window.setInterval(() => this.tick(), 250);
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
    this.p.removeEventListener('spotifyResults', this.onResults);
    this.el.classList.remove('on');
    setTimeout(() => this.el.remove(), 260);
    this.onClose();
  }

  private syncWash() {
    const c = this.p.colors?.accent || '#1ed760';
    // Tints the top of the Home feed softly from the active album cover, just like Spotify Encore.
    const wash = c.startsWith('#') && c.length === 7 ? `${c}38` : 'rgba(30,215,96,0.20)';
    this.el.style.setProperty('--sp-wash', wash);
  }

  private renderPills() {
    const st = this.p.spotifyState;
    const mk = (id: Tab, label: string) => h('button', {
      type: 'button',
      class: this.tab === id && !this.input.value.trim() ? 'sp-pill on' : 'sp-pill',
      onclick: () => { this.tab = id; if (this.input.value.trim()) { this.input.value = ''; this.clearB.hidden = true; this.playB.disabled = true; this.results = []; this.spTracks = []; this.spPlaylists = []; this.state = 'idle'; } this.renderPills(); this.renderBody(); },
    }, label);
    const acct = st.connected
      ? [
          h('button', { type: 'button', class: 'sp-pill dot', onclick: () => { this.loadingHome = true; this.p.send('spotifyHome'); this.renderBody(); } }, h('span', { class: 'sp-dot' }), st.displayName || 'Connected', icon('arrows-clockwise')),
          h('button', { type: 'button', class: 'sp-pill', onclick: () => this.p.send('spotifyDisconnect') }, 'Log out'),
        ]
      : [
          h('button', { type: 'button', class: this.showSetup ? 'sp-pill on' : 'sp-pill green', onclick: () => { this.showSetup = !this.showSetup; this.renderPills(); this.renderBody(); } }, this.showSetup ? 'Hide setup' : 'Connect account'),
        ];
    this.pills.replaceChildren(mk('home', 'All'), mk('recents', 'Recents'), mk('library', 'Your Library'), ...acct);
  }

  private schedule(q: string) {
    clearTimeout(this.deb);
    this.ctl?.abort();
    if (!q) {
      this.results = [];
      this.spTracks = [];
      this.spPlaylists = [];
      this.state = 'idle';
      this.renderPills();
      this.renderBody();
      return;
    }
    this.state = 'loading';
    this.renderPills();
    this.renderBody();
    this.deb = window.setTimeout(() => {
      if (this.p.source.native && this.p.spotifyState.connected) {
        this.p.send('spotifySearch', { query: q });
      } else {
        void this.runLrcSearch(q);
      }
    }, 280);
  }

  private async runLrcSearch(q: string) {
    const ctl = (this.ctl = new AbortController());
    try {
      const hits = await searchCatalog(q, ctl.signal);
      if (ctl.signal.aborted) return;
      this.spTracks = [];
      this.spPlaylists = [];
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

  private playSpotify(uri: string, label: string, title = '', artist = '', album = '', open = false) {
    saveRecentSearch(label);
    const query = `${title} ${artist}`.trim() || label;
    if (this.p.source.native) this.p.send('spotifyPlay', { uri, query, title, artist, album, open });
    else this.p.send('playSearch', { query, title: title || label, artist, album, open });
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
    this.bar.disabled = !m?.duration;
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
      h('p', {}, 'Uses official Spotify OAuth PKCE — tokens stay privately on your tablet. Create an app in the Spotify Developer Dashboard (Spotify Premium required for new dev-mode apps since Feb 2026) and add this exact Redirect URI: ', h('code', {}, uri)),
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
        h('button', { type: 'button', class: 'sp-btn-s', onclick: () => { saveRecentSearch(q); this.p.send('playSearch', { query: q, open: true }); this.close(); } }, icon('arrow-square-out'), 'Search in Spotify app'),
      ));
      if (this.state === 'loading') {
        parts.push(h('p', { class: 'sp-note' }, 'Searching…'));
      } else if (this.spTracks.length || this.spPlaylists.length) {
        if (this.spTracks.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Songs'));
          parts.push(h('div', { class: 'sp-list' }, ...this.spTracks.map(t => this.spotifyTrackRow(t))));
        }
        if (this.spPlaylists.length) {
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

    if (this.tab === 'home') {
      parts.push(h('div', { class: 'sp-greet' }, greeting()));

      // Top 4x2 quick-pick grid (Spotify's signature Home grid)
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
            parts.push(h('div', { class: 'sp-sec' }, 'Made for your library'));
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

      const queue = this.p.offline.coming;
      if (queue.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Up next'));
        parts.push(this.queueList(queue.slice(0, 10)));
      }

      if (!connected && !this.p.recents.length && !queue.length && !recentTerms.length) {
        parts.push(h('p', { class: 'sp-note' }, 'Play something on Spotify or search above to build your Recents. Tap “Connect account” to load your exact Spotify Recently Played, Top Tracks, Artists, Liked Songs, and Playlists.'));
      }
    } else if (this.tab === 'recents') {
      if (connected && home?.ok && home.recent?.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Recently played', h('small', {}, 'Spotify account')));
        parts.push(h('div', { class: 'sp-list' }, ...home.recent.map(t => this.spotifyTrackRow(t))));
      } else if (this.p.recents.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Recently played', h('small', {}, 'This tablet')));
        parts.push(h('div', { class: 'sp-list' }, ...this.p.recents.map(r => this.localTrackRow(r))));
      } else {
        parts.push(h('p', { class: 'sp-note' }, 'No recently played tracks yet. Play a song on Spotify and it will appear here automatically.'));
      }
    } else {
      // Library tab
      if (connected && home?.ok) {
        if (home.playlists?.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Your playlists'));
          parts.push(this.playlistShelf(home.playlists));
        }
        if (home.savedTracks?.length) {
          parts.push(h('div', { class: 'sp-sec' }, 'Liked songs'));
          parts.push(h('div', { class: 'sp-list' }, ...home.savedTracks.map(t => this.spotifyTrackRow(t))));
        }
        if (!home.playlists?.length && !home.savedTracks?.length) {
          parts.push(h('p', { class: 'sp-note' }, 'No playlists or liked songs returned from Spotify yet.'));
        }
      } else if (!connected) {
        parts.push(h('p', { class: 'sp-note' }, 'Tap “Connect account” above to view your Spotify Playlists and Liked Songs right here.'));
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
    return h('div', { class: 'sp-shelf' }, ...tracks.map(t =>
      h('button', { type: 'button', class: 'sp-card', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album) },
        h('div', { class: 'sp-covwrap' }, thumbEl(t.art, 'sp-cov'), playFab()),
        h('div', { class: 'tt', dir: 'auto' }, t.title),
        h('div', { class: 'ta', dir: 'auto' }, t.artist),
      ),
    ));
  }

  private artistShelf(artists: SpotifyArtist[]) {
    return h('div', { class: 'sp-shelf' }, ...artists.map(a =>
      h('button', { type: 'button', class: 'sp-card round', onclick: () => this.playSpotify(a.uri, a.name, '', a.name, '') },
        h('div', { class: 'sp-covwrap' }, thumbEl(a.art, 'sp-cov'), playFab()),
        h('div', { class: 'tt', dir: 'auto' }, a.name),
        h('div', { class: 'ta' }, 'Artist'),
      ),
    ));
  }

  private playlistShelf(playlists: SpotifyPlaylist[]) {
    return h('div', { class: 'sp-shelf' }, ...playlists.map(p =>
      h('button', { type: 'button', class: 'sp-card', onclick: () => this.playSpotify(p.uri, p.name, '', p.owner, '') },
        h('div', { class: 'sp-covwrap' }, thumbEl(p.art, 'sp-cov'), playFab()),
        h('div', { class: 'tt', dir: 'auto' }, p.name),
        h('div', { class: 'ta', dir: 'auto' }, `${p.total ? `${p.total} tracks` : p.owner || 'Playlist'}`),
      ),
    ));
  }

  private spotifyTrackRow(t: SpotifyTrack) {
    const m = this.p.media;
    const active = !!m && m.title.toLowerCase() === t.title.toLowerCase();
    return h('div', { class: active ? 'sp-row on' : 'sp-row' },
      h('button', { type: 'button', class: 'sp-hit', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album) },
        thumbEl(t.art, 'sp-disc'),
        h('span', { class: 'sp-meta' },
          h('div', { class: 'tt', dir: 'auto' }, t.title),
          h('div', { class: 'ta', dir: 'auto' }, `${t.artist}${t.album ? ` · ${t.album}` : ''}`),
        ),
        t.duration > 0 ? h('span', { class: 'sp-dur' }, fmt(t.duration)) : null,
      ),
      h('button', { type: 'button', class: 'sp-ext', 'aria-label': `Open ${t.title} in Spotify`, title: 'Open in Spotify', onclick: () => this.playSpotify(t.uri, t.title, t.title, t.artist, t.album, true) }, icon('arrow-square-out')),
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
      h('button', { type: 'button', class: 'sp-ext', 'aria-label': `Open ${r.title} in Spotify`, title: 'Open in Spotify', onclick: () => this.playLocalRecent(r, true) }, icon('arrow-square-out')),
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
      h('button', { type: 'button', class: 'sp-ext', 'aria-label': `Open ${hit.trackName} in Spotify`, title: 'Open in Spotify', onclick: () => this.playHit(hit, true) }, icon('arrow-square-out')),
    );
  }
}
