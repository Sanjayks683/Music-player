#!/usr/bin/env node
/* Capture themes deterministically.
   node tools/shot.mjs --theme ship --song en,ta,ar --t 8.5            one PNG per combination, tiled into one sheet
   node tools/shot.mjs --theme ship --song en --t 5 --strip 12 --every 0.08    motion filmstrip (12 frames, 80 ms apart)
   Options: --w 1480 --h 924 --cover sunset|neon|mono|pastel --coverstyle microdots --opts microdots:nodes --rim --font york --scale 1.2
            --colors default --warm 2.5 --cols 3 --tile 700 (tile width px, 0 = full size, no tiling) --still --notch --scenery --titles --pen --tilt x:y --dim 0..1 --perf --out shots/x.png */
import { createRequire } from 'node:module'; import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url); let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(execFileSync('npm', ['root', '-g']).toString().trim() + '/playwright')); }
const a = {}; const av = process.argv.slice(2); for (let i = 0; i < av.length; i++) if (av[i].startsWith('--')) a[av[i].slice(2)] = av[i + 1] === undefined || av[i + 1].startsWith('--') ? '' : av[++i];
const root = path.resolve(import.meta.dirname, '..'), URL0 = 'http://127.0.0.1:5199', list = (s, d) => (s ?? d).split(',');
const up = async () => { try { return (await fetch(URL0 + '/harness.html')).ok; } catch { return false; } };
if (!(await up())) { spawn('npx', ['vite', '--port', '5199', '--strictPort'], { cwd: root, detached: true, stdio: 'ignore' }).unref(); for (let i = 0; i < 60 && !(await up()); i++) await new Promise(r => setTimeout(r, 250)); }
const W = +(a.w ?? 1480), H = +(a.h ?? 924), strip = +(a.strip ?? 0), every = +(a.every ?? 0.1), warm = +(a.warm ?? 2.5);
const jobs = []; for (const th of list(a.theme, '')) for (const so of list(a.song, 'en')) for (const cs of list(a.coverstyle, '')) for (const co of list(a.cover, '')) for (const t of list(a.t, '8')) jobs.push({ th, so, cs, co, t: +t });
const out = path.resolve(process.cwd(), a.out ?? path.join(root, 'shots', `${(a.theme || a.coverstyle || 'shot').replace(/,/g, '+')}-${(a.song ?? 'en').replace(/,/g, '+')}${strip ? '-strip' : ''}.png`)); fs.mkdirSync(path.dirname(out), { recursive: true });
const tmp = fs.mkdtempSync(path.join(path.dirname(out), '.t')), files = []; let bad = 0;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  let n = 0; const run = async j => {
    const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }), tag = [j.th, j.cs, j.co, j.so, j.t].filter(Boolean).join('/'); p.setDefaultTimeout(120000);
    p.on('pageerror', e => { bad++; console.error(`[${tag}] ERROR ${e.message}`); }); p.on('console', m => { if (m.type() === 'error') { bad++; console.error(`[${tag}] console: ${m.text()}`); } });
    const q = new URLSearchParams({ theme: j.th, song: j.so }); if (j.co || a.cover !== undefined) q.set('cover', j.co || 'sunset'); if (j.cs) q.set('coverstyle', j.cs); for (const k of ['tilt', 'opts', 'font', 'scale', 'colors', 'dim']) if (a[k]) q.set(k, a[k]); for (const k of ['rim', 'still', 'preview', 'notch', 'scenery', 'titles', 'pen']) if (k in a) q.set(k, '1');
    await p.goto(`${URL0}/harness.html?${q}`); await p.evaluate(() => window.__ready);
    const res = []; for (let k = 0; k < Math.max(1, strip); k++) { const ms = await p.evaluate(([t, w]) => window.__go(t, w), [j.t + k * every, k ? every - 1 / 60 : warm]); const f = path.join(tmp, `${String(j.n).padStart(3, '0')}-${String(k).padStart(3, '0')}.png`); await p.screenshot({ path: f }); res.push(f); if (!k && 'perf' in a) { ms.sort((x, y) => x - y); console.log(`[${tag}] script ms/frame median ${ms[ms.length >> 1].toFixed(2)}  p95 ${ms[Math.floor(ms.length * 0.95)].toFixed(2)}  max ${ms.at(-1).toFixed(2)}`); } }
    await p.close(); return res;
  };
  jobs.forEach(j => (j.n = n++)); const all = []; for (let i = 0; i < jobs.length; i += 2) all.push(...(await Promise.all(jobs.slice(i, i + 2).map(run)))); files.push(...all.flat());
} finally { await b.close(); }
const tile = +(a.tile ?? (files.length > 1 ? 700 : 0));
if (files.length === 1 && !tile) fs.renameSync(files[0], out); else { const cols = +(a.cols ?? Math.min(files.length, files.length <= 4 ? 2 : files.length <= 9 ? 3 : 4)), rows = Math.ceil(files.length / cols); files.sort().forEach((f, i) => fs.renameSync(f, path.join(tmp, `s${String(i).padStart(4, '0')}.png`))); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(tmp, 's%04d.png'), '-vf', `scale=${tile || W}:-1,tile=${cols}x${rows}:padding=6:color=0x333333`, '-frames:v', '1', out]); }
fs.rmSync(tmp, { recursive: true, force: true }); console.log(out); process.exit(bad ? 1 : 0);
