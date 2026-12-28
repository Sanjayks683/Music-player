#!/usr/bin/env node
/* Every style x every demo language: node tools/audit.mjs [--themes a,b] [--w 1480 --h 924]
   Fails on script errors, blank frames while words are being sung, and bright text cut off at the screen edge. */
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(execFileSync('npm', ['root', '-g']).toString().trim() + '/playwright'); }
const a = {}; const av = process.argv.slice(2); for (let i = 0; i < av.length; i += 2) a[av[i].slice(2)] = av[i + 1];
const all = [...fs.readFileSync(new URL('../src/core/catalog.ts', import.meta.url), 'utf8').matchAll(/\{ id: '([\w-]+)', name: '[^']+', group/g)].map(m => m[1]), themes = a.themes?.split(',') ?? all, W = +(a.w ?? 1110), H = +(a.h ?? 693);
const songs = (a.songs ?? 'en,ta,hi,te,ml,kn,bn,pa,ar,he,ja,ko,zh,th,es,ru,mix,rap,long,title').split(','), OPEN = new Set(['wall', 'branches', 'web', 'map', 'messages', 'money', 'notifications', 'codestyle', 'codestyle-visual', 'slot']); // these scroll or run off the edge by design
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0; const say = s => { bad++; console.log('✗ ' + s); };
const px = await b.newPage(); // decodes screenshots
const stats = (buf) => px.evaluate(async u => { const i = await createImageBitmap(await (await fetch(u)).blob()), c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, i.width, i.height).data, W = i.width, H = i.height; let lit = 0, edge = 0; for (let y = 0; y < H; y += 2) for (let k = 0; k < W; k += 2) { const o = (y * W + k) * 4; if (d[o] + d[o + 1] + d[o + 2] > 330) { lit++; if (k < 4 || y < 4 || k > W - 5 || y > H - 5) edge++; } } return { lit, edge }; }, 'data:image/png;base64,' + buf.toString('base64'));
for (const th of themes) {
  const p = await b.newPage({ viewport: { width: W, height: H } }); let where = ''; p.on('pageerror', e => say(`${th} ${where}: ${e.message}`)); p.on('console', m => m.type() === 'error' && say(`${th} ${where}: ${m.text().slice(0, 160)}`)); p.setDefaultTimeout(60000);
  await p.goto(`http://127.0.0.1:5199/harness.html?theme=${th}&song=en${'scenery' in a ? '&scenery=1' : ''}`); await p.evaluate(() => window.__ready); const ms = []; let shots = 0; const t0 = Date.now();
  for (const so of songs) {
    where = so; const L = await p.evaluate(s => window.__song(s), so); const mid = L[Math.min(L.length - 1, 1 + (songs.indexOf(so) % 3))];
    // Jump around: end of song, before it, a gap, then into the middle of a line and play on.
    for (const t of [999, 0.2, (L[5]?.[1] ?? 6) + 1.5]) ms.push(...(await p.evaluate(t => window.__go(t, 0.05), t)).slice(1));
    ms.push(...(await p.evaluate(t => window.__go(t, 0.5), mid[0] + (mid[1] - mid[0]) * 0.72)).slice(1)); const s = await stats(await p.screenshot()); shots++;
    if (s.lit < 60) say(`${th} ${so}: nearly blank while singing (${s.lit})`); if (!OPEN.has(th) && !('scenery' in a) && s.edge > 3) { await p.evaluate(t => window.__go(t, 0.18), mid[0] + (mid[1] - mid[0]) * 0.72 + 0.2); const e = await stats(await p.screenshot()); if (e.edge > 3) say(`${th} ${so}: text reaches the screen edge (${e.edge})`); } // an entrance may fly past the edge; resting text may not
  }
  where = 'no song'; await p.evaluate(() => window.__song('')); await p.evaluate(() => window.__go(5, 0.2)); await p.close(); ms.sort((x, y) => x - y);
  console.log(`${th.padEnd(17)} ${shots} languages  script median ${ms[ms.length >> 1].toFixed(2)} ms  p95 ${ms[Math.floor(ms.length * 0.95)].toFixed(1)} ms  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
await b.close(); console.log(bad ? `${bad} problems` : 'no problems'); process.exit(bad ? 1 : 0);
