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
let sheet: { close(): void } | null = null; const closed = () => { sheet = null; app.classList.remove('sheeted', 'beside'); };
const open = (s: { open(h: HTMLElement, p?: string): void; close(): void }, page?: string) => { sheet?.close(); sheet = s; app.classList.add('sheeted'); app.classList.toggle('beside', s instanceof SettingsSheet); chrome.hide(); s.open(app, page); };
const words = () => open(new WordsSheet(player, closed, mode === 'app' ? p => open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), p) : undefined));
const chrome = new Chrome(player, mode, { words, gallery: () => open(new Gallery(player, closed)), settings: p => open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), p), library: () => open(new LibrarySheet(player, closed)), spotify: () => open(new SpotifySheet(player, closed, msg => chrome.toast(msg))) });
app.append(host, chrome.skyHost, chrome.ambient, chrome.el);

// Tap shows or hides the controls; a quick sideways flick changes style, one upwards opens the lyrics as a list (not with the pen, which paints).
let d: { x: number; y: number; t: number } | null = null; const area = [host, chrome.el, chrome.ambient];
for (const el of area) {
  el.addEventListener('pointerdown', e => { d = (e.target as HTMLElement).closest('button,input,.vol,.sp-idle') ? null : { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
  el.addEventListener('pointerup', e => { if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y, dt = e.timeStamp - d.t; d = null; if (Math.abs(dx) > 90 && Math.abs(dx) > Math.abs(dy) * 2 && dt < 420) chrome.step(dx < 0 ? 1 : -1); else if (mode === 'app' && player.media && e.pointerType !== 'pen' && dy < -110 && -dy > Math.abs(dx) * 2 && dt < 350) words(); else if (Math.hypot(dx, dy) < 12 && dt < 450) { if (!player.media && mode === 'app' && player.source.native && !player.perms.listener) open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), 'player'); else chrome.toggle(); } });
}
window.__back = () => { if (sheet) { sheet.close(); return true; } if (chrome.open) { chrome.hide(); return true; } return false; };
const key = (k: string) => { if (k === 'left') chrome.step(-1); else if (k === 'right') chrome.step(1); };
(window as unknown as { __key: (k: string) => void }).__key = key;
addEventListener('keydown', e => { if ((e.target as HTMLElement).matches('input,textarea')) return; if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); player.send('toggle'); } else if (e.key === 'ArrowLeft') key('left'); else if (e.key === 'ArrowRight') key('right'); else if (e.key === 'Escape') window.__back!(); });
document.addEventListener('visibilitychange', () => { document.hidden ? stage.pause() : sheet instanceof Gallery || stage.run(); });
// A list another app shared waits on its page for a tap.
if (mode === 'app') player.offline.addEventListener('brought', () => { if (!document.querySelector('.saved')) open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), 'saved'); });
player.start();
if (mode === 'app' && !store.s.welcomed) { store.set({ welcomed: true }); setTimeout(() => { if (player.source.native && !player.perms.listener) open(new SettingsSheet(player, { gallery: () => open(new Gallery(player, closed)), close: closed }), 'player'); else chrome.poke(); }, 900); }
Object.assign(window, { __app: { player, store, chrome, open } });
