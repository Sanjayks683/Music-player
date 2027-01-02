/** Where the music comes from: the Android bridge on the tablet, a built-in demo everywhere else. */
import { DEMO_COVERS, FIXTURES, demoCover } from '../dev/fixtures';
import type { Song } from '../core/types';

export interface Media { key: string; title: string; artist: string; album: string; duration: number; pos: number; ageMs: number; speed: number; playing: boolean; app: string; appLabel: string; art: string; volume: number; canSkip: boolean; canSeek: boolean; bt?: boolean; snap?: boolean; /** demo only */ song?: Song; image?: () => Promise<ImageBitmap> }
export interface Track { id: number; title: string; artist: string; album: string; duration: number; art: string }
export interface Perms { listener: boolean; overlay: boolean; audio: boolean; library: boolean; notifications: boolean; battery: boolean }
/** Which languages the on-device translator can use now. */
export interface Tongues { all: string[]; have: string[]; busy: string[]; /** those of `busy` that wait for a network they may use */ waiting: string[]; /** MB to download, MB on the tablet */ sizes: Record<string, [number, number]>; /** last attempt went wrong */ errors: Record<string, 'space' | 'failed'> }
export interface Translated { id: number; from: string; to: string; lines: (string | null)[]; done: boolean; error?: 'unsupported' | 'download' | 'failed' }
export interface Queued { title: string; artist: string; /** 0 if unknown */ duration: number }
export interface SpotifyAccountState { connected: boolean; clientId: string; redirectUri: string; displayName: string; userId?: string; busy: boolean; error: string }
export interface SpotifyTrack { id?: string; title: string; artist: string; artistId?: string; album: string; albumId?: string; duration: number; art: string; uri: string; playedAt?: string }
export interface SpotifyArtist { id?: string; name: string; art: string; uri: string }
export interface SpotifyAlbum { id?: string; name: string; artist: string; artistId?: string; art: string; uri: string; year?: string; total?: number }
export interface SpotifyPlaylist { id?: string; name: string; owner: string; ownerId?: string; owned?: boolean; collaborative?: boolean; description?: string; isPublic?: boolean | null; art: string; uri: string; total: number }
export interface SpotifyDevice { id: string; name: string; type: string; active: boolean; volume: number }
export interface SpotifyPlaybackState { shuffle: boolean; repeat: 'off' | 'context' | 'track'; liked: boolean; trackId: string; deviceId: string; deviceName: string; volume: number }
export interface SpotifyQueueState { ok: boolean; error?: string; current?: SpotifyTrack | null; queue?: SpotifyTrack[] }
export interface SpotifyCollection { ok: boolean; kind: 'playlist' | 'album' | 'artist' | 'liked'; uri: string; name: string; subtitle: string; art: string; total: number; tracks: SpotifyTrack[]; albums?: SpotifyAlbum[]; followers?: number; genres?: string[]; description?: string; ownerId?: string; isPublic?: boolean | null; error?: string }
export interface SpotifyHome { ok: boolean; error?: string; timeRange?: 'short_term' | 'medium_term' | 'long_term'; recent?: SpotifyTrack[]; topTracks?: SpotifyTrack[]; topArtists?: SpotifyArtist[]; savedTracks?: SpotifyTrack[]; savedTracksTotal?: number; savedAlbums?: SpotifyAlbum[]; followedArtists?: SpotifyArtist[]; playlists?: SpotifyPlaylist[]; fetchedAt?: number }
export interface SpotifyTop { ok: boolean; timeRange: 'short_term' | 'medium_term' | 'long_term'; topTracks?: SpotifyTrack[]; topArtists?: SpotifyArtist[] }
export interface SpotifyResults { ok: boolean; query: string; error?: string; tracks?: SpotifyTrack[]; artists?: SpotifyArtist[]; albums?: SpotifyAlbum[]; playlists?: SpotifyPlaylist[] }
export interface SpotifyMutation { kind: string; ok: boolean; name?: string; description?: string; isPublic?: boolean | null; id?: string; uri?: string; save?: boolean; follow?: boolean; added?: boolean; playlist?: SpotifyPlaylist | null }
export interface RemoteState { running: boolean; url: string; pin: string }
export interface RemoteCmd { cmd: string; theme?: string; mode?: string }
export interface ClipSaved { id: number; ok: boolean; msg: string; uri?: string }
export interface Handlers {
  translated(t: Translated): void; translator(t: Tongues): void; queue(q: { key: string; tracks: Queued[] }): void; shared(s: { text: string; name: string }): void;
  media(m: Media | null): void; spectrum(b: Float32Array): void; perms(p: Perms): void; battery(b: { level: number; charging: boolean }): void;
  library(t: Track[]): void; visible(on: boolean): void; notch(r: { x: number; y: number; w: number; h: number } | null): void;
  spotify(s: SpotifyAccountState): void; spotifyHome(h: SpotifyHome): void; spotifyTop(t: SpotifyTop): void; spotifySavedMap(m: { map: Record<string, boolean> }): void; spotifyResults(r: SpotifyResults): void;
  spotifyPlayback(pb: Partial<SpotifyPlaybackState>): void; spotifyQueue(q: SpotifyQueueState): void;
  spotifyDevices(d: { ok: boolean; devices: SpotifyDevice[] }): void; spotifyCollection(col: SpotifyCollection): void;
  spotifyMutated(m: SpotifyMutation): void; remoteState(st: RemoteState): void; remoteCmd(cmd: RemoteCmd): void; clipSaved(r: ClipSaved): void;
}
export interface Source { readonly native: boolean; start(h: Handlers): void; send(name: string, data?: object): void; /** Players seen so far. */ apps(): { app: string; label: string }[] }

interface Bridge { send(name: string, json: string): void; get(name: string): string }
declare global { interface Window { AfterglowNative?: Bridge; __native?: (type: string, payload: unknown) => void; __spec?: (hex: string) => void; __back?: () => boolean } }

class NativeSource implements Source {
  readonly native = true; constructor(private b: Bridge) {}
  start(h: Handlers) {
    const bands = new Float32Array(32);
    window.__spec = x => { for (let i = 0; i < 32; i++) bands[i] = parseInt(x.substr(i * 2, 2), 16) / 255 || 0; h.spectrum(bands); };
    window.__native = (type, p) => { const v = typeof p === 'string' ? JSON.parse(p) : p; if (type in h) (h as unknown as Record<string, (x: unknown) => void>)[type](type === 'visible' ? (v as { on: boolean }).on : v); };
    try { const s = JSON.parse(this.b.get('state') || '{}'); if (s.perms) h.perms(s.perms); if (s.battery) h.battery(s.battery); if (s.notch) h.notch(s.notch); if (s.spotify) h.spotify(s.spotify); h.media(s.media ?? null); } catch { h.media(null); }
    this.send('ready');
  }
  apps() { try { return JSON.parse(this.b.get('apps') || '[]') ?? []; } catch { return []; } }
  send(name: string, data: object = {}) { try { this.b.send(name, JSON.stringify(data)); } catch { /* shell went away */ } }
}

class DemoSource implements Source {
  readonly native = false; private i = 0; private pos = 0; private at = 0; private on = true; private vol = 0.6; private h!: Handlers;
  private ids = ['en', 'ta', 'hi', 'ja', 'mix', 'ar', 'ko', 'te', 'es', 'zh', 'th', 'ru', 'rap'];
  start(h: Handlers) { this.h = h; this.at = performance.now(); h.perms({ listener: true, overlay: true, audio: true, library: true, notifications: true, battery: true }); h.battery({ level: 84, charging: true }); this.emit(); setInterval(() => { if (this.on && this.now() > FIXTURES[this.ids[this.i]]().duration) this.go(1); }, 500); }
  apps() { return []; }
  private now() { return this.pos + (this.on ? (performance.now() - this.at) / 1000 : 0); }
  private mark(p = this.now()) { this.pos = Math.max(0, p); this.at = performance.now(); }
  private go(d: number) { this.i = (this.i + d + this.ids.length) % this.ids.length; this.mark(0); this.emit(true); }
  private emit(snap = true) { const s = FIXTURES[this.ids[this.i]](), kind = DEMO_COVERS[this.i % DEMO_COVERS.length]; this.h.media({ key: s.id, title: s.title, artist: s.artist, album: s.album, duration: s.duration, pos: this.now(), ageMs: 0, speed: 1, playing: this.on, app: 'demo', appLabel: 'Demo', art: kind, volume: this.vol, canSkip: true, canSeek: true, snap, song: s, image: () => demoCover(kind) }); }
  send(n: string, d: Record<string, unknown> = {}) {
    if (n === 'toggle' || n === 'play' || n === 'pause') { this.mark(); this.on = n === 'toggle' ? !this.on : n === 'play'; } else if (n === 'next') return this.go(1); else if (n === 'prev') return this.go(this.now() > 4 ? 0 : -1); else if (n === 'seek') this.mark(Number(d.pos)); else if (n === 'skip') this.mark(this.now() + Number(d.by)); else if (n === 'volume') this.vol = Number(d.v); else if (n === 'playSearch') {
      const q = `${d.title ?? ''} ${d.artist ?? ''} ${d.query ?? ''}`.toLowerCase();
      const idx = this.ids.findIndex(id => { const s = FIXTURES[id](); return `${s.title} ${s.artist} ${s.album}`.toLowerCase().split(/\s+/).some(w => w.length > 2 && q.includes(w)); });
      if (idx >= 0) { this.i = idx; this.mark(0); this.on = true; } else { this.go(1); return; }
    } else return;
    this.emit(n !== 'volume');
  }
}
export const makeSource = (): Source => (window.AfterglowNative ? new NativeSource(window.AfterglowNative) : new DemoSource());
