/** Spotify-accent search bar and in-app Spotify remote sheet. */
import './spotify.css';
import { searchCatalog, type LrcHit } from '../core/lyrics';
import type { Player } from '../app/player';
import { button, h, icon, skipIcon } from './dom';

const RECENT_KEY = 'afterglow.spotifyRecent';
const MAX_RECENT = 8;

const fmt = (s: number) => {
  s = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(s / 60), x = String(s % 60).padStart(2, '0');
  return `${m}:${x}`;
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

export class SpotifySheet {
  readonly el = h('div', { class: 'sheet sp-sheet', role: 'dialog', 'aria-label': 'Search and control Spotify' });
  private input = h('input', { type: 'search', placeholder: 'Search songs, artists, albums on Spotify…', 'aria-label': 'Search Spotify', autocomplete: 'off', enterkeyhint: 'play' });
  private clearB = h('button', { type: 'button', class: 'sp-clear', 'aria-label': 'Clear search', onclick: () => { this.input.value = ''; this.clearB.hidden = true; this.results = []; this.state = 'idle'; this.renderBody(); this.input.focus(); } }, icon('x'));
  private playB = h('button', { type: 'button', class: 'sp-playbtn', onclick: () => this.submit() }, icon('play'), h('span', { class: 'lbl' }, 'Play'));
  private mini = h('div', { class: 'sp-mini' });
  private artBox = h('div', { class: 'sp-art' }, icon('music-notes'));
  private nowTitle = h('div', { class: 'tt', dir: 'auto' });
  private nowArtist = h('div', { class: 'ta', dir: 'auto' });
  private bar = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, 'aria-label': 'Song position' });
  private tA = h('span', {}, '0:00');
  private tB = h('span', {}, '');
  private ppB = button('Play or pause', [icon('play')], () => this.p.send('toggle'), 'sp-main');
  private body = h('div', { class: 'sp-body' });

  private results: LrcHit[] = [];
  private state: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  private deb = 0;
  private ctl?: AbortController;
  private timer = 0;
  private seeking = false;
  private held = 0;
  private drawnArt = -1;
  private onChange = () => this.syncNow();
  private onArt = () => { this.drawnArt = -1; this.syncNow(); };

  constructor(private p: Player, private onClose: () => void, private notify: (msg: string) => void) {
    this.clearB.hidden = true;
    this.playB.disabled = true;
    const barWrap = h('div', { class: 'sp-bar' }, spotifyMark(), this.input, this.clearB, this.playB);
    this.mini.append(
      this.artBox,
      h('div', { class: 'sp-now' }, this.nowTitle, this.nowArtist),
      h('div', { class: 'sp-ctl' },
        button('Back 15 seconds', [skipIcon(-1)], () => this.p.send('skip', { by: -15 })),
        button('Previous', [icon('rewind')], () => this.p.send('prev')),
        this.ppB,
        button('Next', [icon('fast-forward')], () => this.p.send('next')),
        button('Forward 15 seconds', [skipIcon(1)], () => this.p.send('skip', { by: 15 })),
        h('button', { type: 'button', class: 'btn sp-open', title: 'Open Spotify', onclick: () => this.p.send('openPlayer') }, icon('arrow-square-out'), h('span', {}, 'Spotify')),
      ),
      h('div', { class: 'sp-prog' }, this.tA, this.bar, this.tB),
    );
    this.el.append(
      h('div', { class: 'sp-top' }, barWrap, button('Close', [icon('x')], () => this.close())),
      this.mini,
      this.body,
    );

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
    requestAnimationFrame(() => { this.el.classList.add('on'); this.input.focus(); });
    this.p.addEventListener('change', this.onChange);
    this.p.addEventListener('art', this.onArt);
    this.syncNow();
    this.renderBody();
    this.timer = window.setInterval(() => this.tick(), 250);
  }

  close() {
    clearTimeout(this.deb);
    clearInterval(this.timer);
    this.ctl?.abort();
    this.p.removeEventListener('change', this.onChange);
    this.p.removeEventListener('art', this.onArt);
    this.el.classList.remove('on');
    setTimeout(() => this.el.remove(), 260);
    this.onClose();
  }

  private schedule(q: string) {
    clearTimeout(this.deb);
    this.ctl?.abort();
    if (!q) {
      this.results = [];
      this.state = 'idle';
      this.renderBody();
      return;
    }
    this.state = 'loading';
    this.renderBody();
    this.deb = window.setTimeout(() => void this.runSearch(q), 280);
  }

  private async runSearch(q: string) {
    const ctl = (this.ctl = new AbortController());
    try {
      const hits = await searchCatalog(q, ctl.signal);
      if (ctl.signal.aborted) return;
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

  private playHit(hit: LrcHit, open = false) {
    const query = `${hit.trackName} ${hit.artistName}`.trim();
    saveRecentSearch(hit.trackName);
    this.p.send('playSearch', { query, title: hit.trackName, artist: hit.artistName, album: hit.albumName ?? '', open });
    this.notify(open ? `Opening “${hit.trackName}” in Spotify` : `Playing “${hit.trackName}” on Spotify`);
    this.close();
  }

  private syncNow() {
    const m = this.p.media;
    this.nowTitle.textContent = m?.title ?? 'Nothing playing on Spotify';
    this.nowArtist.textContent = m ? `${m.artist || 'Spotify'}${m.album ? ` · ${m.album}` : ''}` : 'Search above to start a song';
    this.ppB.replaceChildren(icon(m?.playing ? 'pause' : 'play'));
    this.bar.disabled = !m?.duration;
    const artTag = m && this.p.img ? 1 : 0;
    if (artTag !== this.drawnArt || (artTag === 1 && !this.artBox.querySelector('canvas'))) {
      this.drawnArt = artTag;
      if (artTag && this.p.img) {
        const c = h('canvas', { width: 112, height: 112 });
        c.getContext('2d')!.drawImage(this.p.img, 0, 0, 112, 112);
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

  private renderBody() {
    const q = this.input.value.trim();
    const parts: HTMLElement[] = [];

    if (q) {
      parts.push(h('div', { class: 'sp-direct' },
        h('button', { type: 'button', class: 'btn wide', onclick: () => this.submit() }, icon('play'), `Play “${q}” on Spotify`),
        h('button', { type: 'button', class: 'btn wide ghost', onclick: () => { saveRecentSearch(q); this.p.send('playSearch', { query: q, open: true }); this.close(); } }, icon('arrow-square-out'), 'Open in Spotify search'),
      ));
      if (this.state === 'loading') {
        parts.push(h('p', { class: 'note' }, 'Searching songs…'));
      } else if (this.state === 'error') {
        parts.push(h('p', { class: 'note' }, 'Couldn’t load suggestions right now. Tap Play above to ask Spotify directly.'));
      } else if (this.results.length) {
        parts.push(h('div', { class: 'sp-sec' }, 'Songs'));
        parts.push(h('div', { class: 'sp-list' }, ...this.results.map(r => this.row(r))));
      } else if (this.state === 'done') {
        parts.push(h('p', { class: 'note' }, 'No catalog matches — tap Play above to search directly inside Spotify.'));
      }
      this.body.replaceChildren(...parts);
      return;
    }

    const recent = loadRecentSearches();
    if (recent.length) {
      parts.push(h('div', { class: 'sp-sec' }, 'Recent searches'));
      parts.push(h('div', { class: 'sp-chips' }, ...recent.map(term =>
        h('button', { type: 'button', class: 'sp-chip', onclick: () => { this.input.value = term; this.clearB.hidden = false; this.playB.disabled = false; this.schedule(term); this.input.focus(); } }, icon('magnifying-glass'), term),
      )));
    }

    const queue = this.p.offline.coming;
    if (queue.length) {
      parts.push(h('div', { class: 'sp-sec' }, 'Up next on Spotify'));
      parts.push(h('div', { class: 'sp-list' }, ...queue.slice(0, 12).map(({ s }) =>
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
      )));
    }

    if (!recent.length && !queue.length) {
      parts.push(h('p', { class: 'note' }, 'Type any song, artist, or album to switch Spotify playback right from Afterglow. Tap a track to play in the background, or use the arrow icon to open it inside Spotify.'));
    }

    this.body.replaceChildren(...parts);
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
