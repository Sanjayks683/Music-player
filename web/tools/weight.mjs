#!/usr/bin/env node
/* Relative drawing cost of every style on a software renderer: frames per second while really playing. Low = heavy for the tablet's GPU too.
   node tools/weight.mjs [--themes a,b] [--covers x,y] [--w 1110 --h 693] [--t 8] */
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(execFileSync('npm', ['root', '-g']).toString().trim() + '/playwright'); }
const a = {}; const av = process.argv.slice(2); for (let i = 0; i < av.length; i += 2) a[av[i].slice(2)] = av[i + 1]; const all = [...fs.readFileSync(new URL('../src/core/catalog.ts', import.meta.url), 'utf8').matchAll(/\{ id: '([\w-]+)', name: '[^']+', group/g)].map(m => m[1]);
const jobs = [...(a.themes === '' ? [] : a.themes?.split(',') ?? all).map(t => `theme=${t}`), ...(a.covers?.split(',') ?? []).map(c => `coverstyle=${c}&cover=sunset`), ...(a.extra?.split(',') ?? [])];
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const j of jobs) { const p = await b.newPage({ viewport: { width: +(a.w ?? 1110), height: +(a.h ?? 693) } }); await p.goto(`http://127.0.0.1:5199/harness.html?${j}&song=en&t=${a.t ?? 8}&play=1`); await p.evaluate(() => window.__ready); await p.waitForTimeout(1200);
  const r = await p.evaluate(() => new Promise(done => { const d = []; let l = performance.now(), t0 = l; const f = () => { const n = performance.now(); d.push(n - l); l = n; n - t0 > 2600 ? done(d) : requestAnimationFrame(f); }; requestAnimationFrame(f); })); r.sort((x, y) => x - y); console.log(`${j.replace('theme=', '').padEnd(34)} ${(r.length / 2.6).toFixed(0).padStart(3)} fps   median ${r[r.length >> 1].toFixed(0).padStart(4)} ms   worst ${r.at(-1).toFixed(0).padStart(4)} ms`); await p.close(); }
await b.close();
