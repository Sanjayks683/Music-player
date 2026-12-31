import type { RimOptions } from '../core/types';
import type { ScriptPref } from '../core/lyrics';
import type { Quality } from '../core/stage';
import { DEFAULT_COLORS } from '../core/color';

export interface NativeConfig { autoAod: boolean; aodOnlyCharging: boolean; wakeOnPlay: boolean; stopAfterPauseMin: number; beat: boolean; allowApps: string[] | null }
export interface Settings {
  theme: string; lyricsOn: boolean; pinned: string[]; /** song = smart shuffle matched to song mood and lyrics, off = manual style */ rotate: 'song' | 'off'; scenery: boolean;
  cover: string; microdots: string; dim: number;
  matchCover: boolean; text: string; accent: string; bright: string;
  font: string; scale: number;
  rim: RimOptions; rimOverride: boolean; rimA: string; rimB: string;
  clock: 'auto' | 'always' | 'off'; hour24: boolean; shift: boolean;
  quality: Quality; fps: 0 | 60 | 30; reduceMotion: boolean;
  keepAwake: boolean; brightness: number; orientation: 'auto' | 'landscape' | 'portrait';
  script: ScriptPref; latency: number; /** Delay live edge light when latency < 0 (Bluetooth audio delay). */ lightDelay: 'auto' | 'match' | 'off'; native: NativeConfig; welcomed: boolean; titles: boolean; pen: boolean; saveDoodles: boolean; camera: boolean; excludedThemes: string[]; depth: boolean; sky: boolean; sing: boolean; /** meaning of each line under the lyrics */ gloss: boolean; /** language of that meaning */ glossTo: string; /** fetch translation languages over mobile data too */ glossCell: boolean; /** save lyrics of the songs coming up */ ahead: boolean; /** settings revision, for one-time changes after an update */ rev: number;
}
export const DEFAULTS: Settings = {
  theme: 'story', lyricsOn: true, pinned: ['story', 'fisheye-visual', 'record', 'messages'], rotate: 'song', scenery: true,
  cover: '', microdots: 'bloom', dim: 0.48,
  matchCover: true, text: DEFAULT_COLORS.text, accent: DEFAULT_COLORS.accent, bright: DEFAULT_COLORS.bright,
  font: 'pro', scale: 1,
  rim: { on: true, thickness: 0.5, glow: 0.8, gradient: 2, mode: 'sync' }, rimOverride: false, rimA: DEFAULT_COLORS.rimA, rimB: DEFAULT_COLORS.rimB,
  clock: 'auto', hour24: !/[ap]m/i.test(new Date().toLocaleTimeString()), shift: true,
  quality: 'auto', fps: 0, reduceMotion: false,
  keepAwake: true, brightness: -1, orientation: 'auto',
  script: 'auto', latency: 0, lightDelay: 'auto', native: { autoAod: true, aodOnlyCharging: false, wakeOnPlay: false, stopAfterPauseMin: 5, beat: true, allowApps: null }, welcomed: false, titles: true, pen: true, saveDoodles: true, camera: true, excludedThemes: [], depth: true, sky: true, sing: false, gloss: false, glossTo: 'en', glossCell: false, ahead: true, rev: 6,
};
const KEY = 'afterglow.settings';
type Sub = (s: Settings, changed: Set<keyof Settings>) => void;
class Store {
  s: Settings; private subs = new Set<Sub>();
  constructor() { this.s = this.saved(); }
  /** The app and the lock screen are two pages with one memory: take over what the other one changed. */
  reload() { const n = this.saved(), ch = new Set((Object.keys(n) as (keyof Settings)[]).filter(k => JSON.stringify(n[k]) !== JSON.stringify(this.s[k]))); if (!ch.size) return; this.s = n; this.subs.forEach(f => f(n, ch)); }
  private saved(): Settings { let o: Partial<Settings> & { rotate?: string } = {}; try { const x = JSON.parse(localStorage.getItem(KEY) ?? '{}'); if (x && typeof x === 'object') o = x; } catch { /* fresh start */ }
    // Version 1.1 brought the Story style: show it once to people who already had the app.
    if (o.theme && !o.rev) { o.theme = 'story'; o.pinned = ['story', ...(o.pinned ?? DEFAULTS.pinned).filter(x => x !== 'story')]; o.rev = 2; }
    // Version 1.4+ simplifies theme mode to just Smart shuffle ('song') and Manual ('off').
    if (o.rev && o.rev < 4) { o.rotate = o.rotate === 'off' ? 'off' : 'song'; o.rev = 4; }
    // Earlier versions forced 4K even on small screens. Keep it available as an opt-in.
    if ((o.rev ?? 0) < DEFAULTS.rev) {
      if (o.quality === '4k') o.quality = 'auto';
      o.rev = DEFAULTS.rev;
    }
    if (o.rotate !== 'song' && o.rotate !== 'off') o.rotate = 'song';
    return { ...DEFAULTS, ...o, rotate: o.rotate, rim: { ...DEFAULTS.rim, ...o.rim }, native: { ...DEFAULTS.native, ...o.native } }; }
  set(p: Partial<Settings>) { const ch = new Set(Object.keys(p) as (keyof Settings)[]); this.s = { ...this.s, ...p }; try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* private mode */ } this.subs.forEach(f => f(this.s, ch)); }
  rim(p: Partial<RimOptions>) { this.set({ rim: { ...this.s.rim, ...p } }); }
  native(p: Partial<NativeConfig>) { this.set({ native: { ...this.s.native, ...p } }); }
  on(f: Sub) { this.subs.add(f); return () => { this.subs.delete(f); }; }
}
export const store = new Store();
