#!/usr/bin/env node
/* Runs the built app (web/dist, or another folder: node tools/bridge-test.mjs <folder>) against a stand-in for the Android side, with real lyrics from the service.
   Checks what the tablet will do: song arrives, lyrics load, position follows, pause, seek, next song, no art, unknown song. */
import { answerLyrics } from './lyrics-service.mjs';
import { checkSpotify } from './spotify-check.mjs';
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(execFileSync('npm', ['root', '-g']).toString().trim() + '/playwright'); }
const dist = path.resolve(import.meta.dirname, process.argv[2] ?? '../dist'), mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', webp: 'image/webp' };
const srv = http.createServer((q, r) => { const f = path.join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname)); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': mime[f.split('.').pop()] ?? 'application/octet-stream' }); r.end(d); }); }).listen(0); const base = `http://127.0.0.1:${srv.address().port}/index.html`;
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) bad++; };
const media = (o = {}) => ({ key: 'k', title: 'Tum Hi Ho', artist: 'Mithoon, Arijit Singh', album: 'Aashiqui 2', duration: 262, pos: 60, ageMs: 200, speed: 1, playing: true, app: 'com.spotify.music', appLabel: 'Spotify', art: '', volume: 0.5, canSkip: true, canSeek: true, ...o });
const open = async (mode, m) => {
  const p = await b.newPage({ viewport: { width: 1393, height: 870 } }); p.on('pageerror', e => ok(false, `page error: ${e.message}`)); p.on('console', x => x.type() === 'error' && !/404/.test(x.text()) && ok(false, `console: ${x.text().slice(0, 140)}`));
  await p.route('https://lrclib.net/**', async r => { try { await answerLyrics(r); } catch { await r.abort(); } });
  await p.route('**/art/*.jpg', async r => r.fulfill({ contentType: 'image/png', body: fs.readFileSync(path.resolve(shots, 'cover.png')) }));
  await p.addInitScript(m => { window.sent = []; const st = { media: m, perms: { listener: true, overlay: true, audio: true, library: true, notifications: true, battery: false }, battery: { level: 77, charging: true }, notch: { x: 622, y: 0, w: 149, h: 21 }, config: {} }; 
    localStorage.setItem('afterglow.settings', JSON.stringify({ theme: 'silk', rotate: 'off', scenery: false, sky: false, rim: { on: false }, quality: 'save', rev: 6 }));
    // A translator that answers with made-up text, a few lines at a time, and first has to download Hindi.
    const T = { all: ['en', 'hi', 'ta', 'te'], have: ['en', 'ta', 'te'], busy: [], waiting: [], sizes: { hi: [36, 47], ta: [33, 45] }, errors: {} }, tell = () => window.__native('translator', T), later = (f, t) => setTimeout(f, t); let job = 0;
    const translate = d => { job = d.id; if (!d.lines.length) return; const from = d.from || d.guess, say = (n, o) => job === d.id && window.__native('translated', { id: d.id, from, to: d.to, lines: d.lines.map((x, i) => (i < n ? `Meaning ${i} of ${x.length}` : null)), done: false, ...o }); if (!T.all.includes(from)) return later(() => say(0, { done: true, error: 'unsupported' }), 20); const go = () => { say(0); later(() => say(3), 60); later(() => say(d.lines.length, { done: true }), 200); }; if (T.have.includes(from)) return later(go, 20); T.busy = [from]; tell(); later(() => { T.busy = []; T.have = [...T.have, from]; tell(); go(); }, 700); };
    window.AfterglowNative = { send: (n, j) => { const d = JSON.parse(j); window.sent.push([n, d]); if (n === 'languages') later(tell, 10); else if (n === 'translate') translate(d); else if (n === 'languageDrop') { T.have = T.have.filter(c => c !== d.code); later(tell, 10); } }, get: n => JSON.stringify(n === 'state' ? st : n === 'apps' ? [{ app: 'com.spotify.music', label: 'Spotify' }] : []) }; }, m);
  await p.goto(`${base}?mode=${mode}`); await p.waitForFunction(() => window.__app, null, { timeout: 15000 }); return p;
};
const shots = path.resolve(import.meta.dirname, '../shots');
const app = (p, f) => p.evaluate(f), found = p => p.waitForFunction(() => window.__app.player.status !== 'loading' && window.__app.player.status !== 'idle', null, { timeout: 20000 });
// a cover to serve
{ const p = await b.newPage({ viewport: { width: 512, height: 512 } }); await p.setContent('<body style="margin:0;background:linear-gradient(160deg,#123a6b,#e0563b 60%,#ffd27a)">'); fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.resolve(shots, 'cover.png') }); await p.close(); }
const spotify = await open('app', media({ art: '/art/a.jpg' }));
await checkSpotify(spotify, shots, ok);
await spotify.close();
const p = await open('app', media({ art: '/art/a.jpg' })); await found(p); await p.waitForTimeout(1500);
let s = await app(p, () => { const a = window.__app.player; return { st: a.status, sync: a.song.sync, n: a.song.lines.length, first: a.song.lines[1].text, t: a.stage.clock.get(), theme: a.stage.themeId, notch: a.stage.env.notch, img: !!a.img, accent: a.colors.accent, sent: window.sent.map(x => x[0]) }; });
ok(s.st === 'found' && s.n > 20, `lyrics for a composer-credited film song: ${s.n} lines, ${s.sync}, “${s.first}”`); ok(s.t > 61 && s.t < 90, `clock runs from the player's position (${s.t.toFixed(1)} s)`); ok(s.notch?.w === 149, 'camera notch received'); ok(s.img && s.accent !== '#eeaea0', `cover loaded, highlight ${s.accent}`); ok(s.sent.includes('ready') && s.sent.includes('config') && s.sent.includes('keepAwake'), 'settings sent to the tablet: ' + [...new Set(s.sent)].join(', '));
const themeSwitch = await app(p, async () => {
  const { player } = window.__app, stage = player.stage, original = player.song;
  const load = document.fonts.load.bind(document.fonts);
  const next = { ...original, id: 'next-track-during-transition', title: 'Next song' };
  document.fonts.load = () => new Promise(resolve => setTimeout(() => resolve([]), 400));
  const loading = stage.setSong(next);
  const immediate = stage.song?.id === next.id && stage.theme?.song?.id === next.id;
  await loading;
  document.fonts.load = () => Promise.resolve([]);
  await stage.setSong(original);
  await stage.setTheme('story');
  const pending = !!stage.pendingTheme;
  await stage.setSong(next);
  const beforeCommit = stage.pendingTheme?.i.song?.id;
  document.fonts.load = load;
  await new Promise(resolve => setTimeout(resolve, 450));
  const current = stage.theme?.song?.id;
  await stage.setSong(original);
  await stage.setTheme('silk');
  return { immediate, pending, beforeCommit, current };
});
ok(themeSwitch.immediate && themeSwitch.pending && themeSwitch.beforeCommit === 'next-track-during-transition' && themeSwitch.current === 'next-track-during-transition', `next song appears immediately during font loading and style transition (${JSON.stringify(themeSwitch)})`);
await app(p, () => window.__spec('ff'.repeat(8) + '80'.repeat(16) + '20'.repeat(8))); await p.waitForTimeout(80); ok(await app(p, () => window.__app.player.stage.beats.live), 'live beat accepted');
await p.evaluate(m => window.__native('media', m), media({ art: '/art/a.jpg', playing: false, pos: 80, ageMs: 0 })); await p.waitForTimeout(400); const t1 = await app(p, () => window.__app.player.stage.clock.get()); await p.waitForTimeout(400); ok(Math.abs(t1 - 80) < 0.05 && (await app(p, () => window.__app.player.stage.clock.get())) === t1, 'pause holds the position');
await p.evaluate(m => window.__native('media', m), media({ art: '/art/a.jpg', pos: 200, ageMs: 0 })); await p.waitForTimeout(300); ok(Math.abs((await app(p, () => window.__app.player.stage.clock.get())) - 200.3) < 0.3, 'seek jumps');
await p.screenshot({ path: path.resolve(shots, 'bridge-app.png') });
await p.evaluate(m => window.__native('media', m), media({ title: 'Vaathi Coming (From "Master")', artist: 'Anirudh Ravichander, Gana Balachandar', duration: 229, pos: 30, ageMs: 0, art: '' })); await p.waitForTimeout(100); await found(p); s = await app(p, () => ({ l: window.__app.player.song.lines[4].text, id: window.__app.player.song.title, img: !!window.__app.player.img, current: window.__app.player.stage.theme?.song?.id === window.__app.player.song.id })); ok(/[\u0B80-\u0BFF]/.test(s.l) && !s.img && s.current, `next song switches to Tamil lyrics and drops the old cover: “${s.l}”`);
await p.evaluate(m => window.__native('media', m), media({ title: 'Zzqx Unknown 8841', artist: 'Nobody', duration: 200, pos: 5, ageMs: 0 })); await p.waitForTimeout(100); await found(p); s = await app(p, () => ({ st: window.__app.player.status, sync: window.__app.player.song.sync, l: window.__app.player.song.lines[0].text })); ok(s.st === 'none' && s.sync === 'title', `unknown song shows its title instead: “${s.l}”`);
await p.evaluate(() => window.__native('media', null)); await p.waitForTimeout(500); ok(await app(p, () => !!document.querySelector('.clock.large.on')), 'nothing playing shows the big clock'); await p.close();
const l = await open('lock', media({ title: '夜に駆ける', artist: 'YOASOBI', duration: 261, pos: 36, art: '/art/a.jpg' })); await found(l); await l.waitForTimeout(1200); await l.mouse.click(700, 430); await l.waitForTimeout(500); ok(await app(l, () => !!document.querySelector('.chrome.lock.on')), 'lock screen: tap shows the controls'); await l.screenshot({ path: path.resolve(shots, 'bridge-lock.png') });
// The screenshot can outlast the controls. Stop rendering the backdrop while testing button dispatch.
await app(l, () => window.__app.player.stage.pause());
for (const name of ['Next', 'Close']) {
  if (!await app(l, () => window.__app.chrome.open)) await l.mouse.click(700, 430);
  await l.getByRole('button', { name, exact: true }).click();
}
s = await app(l, () => window.sent.map(x => x[0]));
ok(s.includes('next') && s.includes('exit'), 'lock screen: next and close reach the tablet');
await l.close();
// Translation: the button, the download, the line on screen, Latin letters, a language nobody knows, the settings page.
{ const g = await open('app', media({ pos: 70 })); await found(g); const text = () => app(g, () => document.querySelector('.gloss')?.textContent), toast = () => app(g, () => document.querySelector('.toast').textContent), state = () => app(g, () => window.__app.player.gloss.state), until = f => g.waitForFunction(f, null, { timeout: 20000 }), play = m => g.evaluate(m => window.__native('media', m), media({ ageMs: 0, ...m }));
  await app(g, () => window.__app.chrome.poke()); await g.getByRole('button', { name: 'Translation on or off' }).click(); await g.waitForTimeout(150); const first = await toast(); ok(/^(Translating Hindi to English|Downloading Hindi, 36 MB)$/.test(first), `the button says what happens: “${first}”`); await until(() => window.__app.player.gloss.state.kind === 'ready'); const c = await app(g, () => { const x = window.__app.player.gloss; return [x.lines.filter(Boolean).length, x.lines.length, new Set(x.song.lines.map(l => l.text)).size, window.sent.filter(m => m[0] === 'translate' && m[1].lines.length).pop()[1].lines.length]; }); ok(c[0] === c[1] && c[3] <= c[2], `${c[0]} of ${c[1]} lines translated, ${c[3]} sent`);
  await app(g, () => window.__app.chrome.hide());
  await until(() => /^Meaning/.test(document.querySelector('.gloss').textContent));
  ok(true, `under the lyrics: “${await text()}”`);
  await g.waitForTimeout(500);
  await g.screenshot({ path: path.resolve(shots, 'bridge-gloss.png') });
  // Keep the controls visible during the fade even on a slow software renderer.
  await until(() => {
    window.__app.chrome.poke();
    return getComputedStyle(document.querySelector('.gloss')).opacity === '0';
  });
  ok(true, 'hidden while the controls are up');
  await app(g, () => { window.__app.chrome.hide(); window.__app.store.set({ script: 'latin' }); }); await play({ title: 'Tera Ban Jaunga', artist: 'Akhil Sachdeva, Tulsi Kumar', duration: 236, pos: 40 }); await g.waitForTimeout(200); await found(g); await until(() => ['ready', 'letters', 'offline'].includes(window.__app.player.gloss.state.kind)); const s2 = await app(g, () => { const x = window.__app.player.gloss; return { k: x.state.kind, l: x.song.lines[3].text, n: x.lines.filter(Boolean).length, all: x.lines.length, sent: window.sent.filter(m => m[0] === 'translate' && m[1].lines.length).pop()[1].lines[0] }; }); ok(/[a-z]/i.test(s2.l) && s2.k === 'ready' && /[\u0900-\u097f]/.test(s2.sent) && s2.n > s2.all * 0.8, `Latin letters read through the original: ${s2.n} of ${s2.all} lines`);
  await app(g, () => window.__app.store.set({ script: 'auto' })); await play({ title: 'Darshana', artist: 'Hesham Abdul Wahab, Darshana Rajendran', duration: 279, pos: 40 }); await g.waitForTimeout(200); await found(g); await until(() => window.__app.player.gloss.state.kind === 'unable'); await until(() => !document.querySelector('.gloss').textContent); ok((await app(g, () => window.__app.player.gloss.note())) === 'Malayalam can’t be translated yet' && !(await text()), 'says that Malayalam is not known, and shows nothing');
  await app(g, () => window.__app.chrome.poke()); await g.getByRole('button', { name: 'Settings' }).click(); await g.getByRole('button', { name: 'Translation', exact: true }).click(); await g.getByRole('button', { name: 'Delete Tamil' }).click(); await g.waitForTimeout(200); ok(!(await g.getByRole('button', { name: 'Delete Tamil' }).count()) && (await g.getByRole('button', { name: 'Delete Hindi' }).count()) === 1, 'the settings page lists and deletes languages'); ok(/Malayalam can’t be translated yet/.test(await app(g, () => document.querySelector('.gnow').textContent)), 'and explains the present song'); await g.close(); }
await b.close(); srv.close(); console.log(bad ? `${bad} problems` : 'all good'); process.exit(bad ? 1 : 0);
