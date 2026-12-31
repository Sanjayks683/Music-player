import './ui/style.css';
import { Stage } from './core/stage';
import { Player } from './app/player';
import { store } from './app/settings';
import { Chrome, type Mode } from './ui/chrome';
import { Gallery } from './ui/gallery';
import { LibrarySheet, SettingsSheet } from './ui/settings';
import { SpotifySheet } from './ui/spotify';
import { WordsSheet } from './ui/words';
import { h } from './ui/dom';

const mode = (new URLSearchParams(location.search).get('mode') ?? 'app') as Mode, app = document.getElementById('app')!;
const host = h('div', { class: 'stage' }), stage = new Stage(host), player = new Player(stage); document.documentElement.dataset.mode = mode;
let sheet: { close(): void } | null = null; const closed = () => { sheet = null; chrome.el.inert = chrome.ambient.inert = false; app.classList.remove('sheeted', 'beside'); };
const open = (s: { open(h: HTMLElement, p?: string): void; close(): void }, page?: string) => { sheet?.close(); sheet = s; app.classList.add('sheeted'); app.classList.toggle('beside', s instanceof SettingsSheet); chrome.hide(); chrome.el.inert = chrome.ambient.inert = true; s.open(app, page); };
const words = () => open(new WordsSheet(player, closed, mode === 'app' ? p => open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), p) : undefined));
const chrome = new Chrome(player, mode, { words, gallery: () => open(new Gallery(player, closed)), settings: p => open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), p), library: () => open(new LibrarySheet(player, closed)), spotify: () => open(new SpotifySheet(player, closed, msg => chrome.toast(msg))) });
app.append(host, chrome.skyHost, chrome.ambient, chrome.el);

// Tap shows or hides the controls; a quick sideways flick changes style, one upwards opens the lyrics as a list (not with the pen, which paints).
let d: { x: number; y: number; t: number } | null = null; const area = [host, chrome.el, chrome.ambient];
for (const el of area) {
  el.addEventListener('pointerdown', e => { d = (e.target as HTMLElement).closest('button,input,.vol,.sp-idle') ? null : { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
  el.addEventListener('pointerup', e => { if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y, dt = e.timeStamp - d.t; d = null; if (Math.abs(dx) > 90 && Math.abs(dx) > Math.abs(dy) * 2 && dt < 420) chrome.step(dx < 0 ? 1 : -1); else if (mode === 'app' && player.media && e.pointerType !== 'pen' && dy < -110 && -dy > Math.abs(dx) * 2 && dt < 350) words(); else if (Math.hypot(dx, dy) < 12 && dt < 450) { if (!player.media && mode === 'app' && player.source.native && !player.perms.listener) open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), 'player'); else chrome.toggle(); } });
}
window.__back = () => {
  if (sheet instanceof SpotifySheet && sheet.back()) return true;
  if (sheet) { sheet.close(); return true; }
  if (chrome.open) { chrome.hide(); return true; }
  return false;
};
const key = (k: string) => { if (k === 'left') chrome.step(-1); else if (k === 'right') chrome.step(1); };
(window as unknown as { __key: (k: string) => void }).__key = key;
let lastVol = 0.6;
addEventListener('keydown', e => {
  const el = e.target as HTMLElement | null;
  if (sheet instanceof SpotifySheet && e.key === 'Escape') { e.preventDefault(); window.__back!(); return; }
  if (el?.matches('input,textarea,select,[contenteditable]')) return;
  if (e.key === 'Escape') { window.__back!(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && !el?.closest('button')) { e.preventDefault(); player.send('toggle'); return; }
  if (sheet) return;
  if (e.key === 'ArrowLeft') { e.shiftKey ? player.send('skip', { by: -10 }) : key('left'); return; }
  if (e.key === 'ArrowRight') { e.shiftKey ? player.send('skip', { by: 10 }) : key('right'); return; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const cur = player.media?.volume ?? lastVol;
    const next = Math.max(0, Math.min(1, cur + (e.key === 'ArrowUp' ? 0.05 : -0.05)));
    if (next > 0) lastVol = next;
    player.send('volume', { v: next });
    chrome.toast(`Volume ${Math.round(next * 100)}%`);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'm') {
    const cur = player.media?.volume ?? 0;
    const next = cur > 0 ? 0 : Math.max(0.2, lastVol || 0.6);
    if (cur > 0) lastVol = cur;
    player.send('volume', { v: next });
    chrome.toast(next === 0 ? 'Muted' : `Volume ${Math.round(next * 100)}%`);
  } else if (k === 'f' && document.fullscreenEnabled) {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  } else if (k === 's') open(new SpotifySheet(player, closed, msg => chrome.toast(msg)));
  else if (k === 'g') open(new Gallery(player, closed));
  else if (k === 'l' && mode === 'app') words();
  else if (k === 't') {
    const next = store.s.rotate === 'song' ? 'off' : 'song';
    store.set({ rotate: next });
    chrome.toast(next === 'song' ? 'Smart shuffle on' : 'Manual style locked');
  }
});
document.addEventListener('visibilitychange', () => { document.hidden ? stage.pause() : sheet instanceof Gallery || stage.run(); });
// A list another app shared waits on its page for a tap.
if (mode === 'app') player.offline.addEventListener('brought', () => { if (!document.querySelector('.saved')) open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), 'saved'); });
player.start();
if (mode === 'app' && !store.s.welcomed) { store.set({ welcomed: true }); setTimeout(() => { if (sheet) return; if (player.source.native && !player.perms.listener) open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), 'player'); else chrome.poke(); }, 900); }
if ('serviceWorker' in navigator && !window.AfterglowNative && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') && location.hostname !== 'appassets.androidplatform.net') {
  addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js').catch(() => {}); }, { once: true });
}
Object.assign(window, { __app: { player, store, chrome, open } });
