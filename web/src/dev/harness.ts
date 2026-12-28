/** Deterministic test page: draws any theme/cover at any song time on demand. See tools/shot.mjs. */
import { Stage } from '../core/stage';
import { paletteOf } from '../core/color';
import { fontById } from '../core/fonts';
import { FIXTURES, demoCover } from './fixtures';
import { noise } from '../core/anim';
const q = new URLSearchParams(location.search), get = (k: string, d = '') => q.get(k) ?? d;
const stage = new Stage(document.getElementById('s')!, { reduceMotion: q.has('still'), preview: q.has('preview'), font: fontById(get('font', 'pro')), scale: +get('scale', '1') });
get('opts').split(',').filter(Boolean).forEach(p => { const [k, v] = p.split(':'); stage.env.opts[k] = v; });
stage.offset = 0; let now = 0;
// Shape of the Tab S9 Ultra's camera notch: middle of the top edge in landscape, of the left edge in portrait.
if (q.has('notch')) { const w = innerWidth, h = innerHeight; stage.env.notch = w > h ? { x: w / 2 - 74, y: 0, w: 148, h: 22 } : { x: 0, y: h / 2 - 74, w: 22, h: 148 }; }
/** 120 bpm test beat, so beat reactions look the same in every capture. */
function fakeSpectrum(t: number) { const ph = (t * 2) % 1, kick = Math.exp(-ph * 7), hat = Math.exp(-((t * 4) % 1) * 9); return Float32Array.from({ length: 32 }, (_, i) => Math.max(0, (i < 7 ? kick * (0.9 - i * 0.05) + 0.12 : i < 20 ? 0.34 + noise(t * 3, i) * 0.22 : hat * 0.45 + 0.08))); }
const ready = (async () => {
  if (q.has('cover')) { const img = await demoCover(get('cover', 'sunset')); stage.setCover(img); if (get('colors') !== 'default') stage.setColors(paletteOf(img)); }
  await stage.setSong(FIXTURES[get('song', 'en')]()); if (get('coverstyle')) await stage.setCoverStyle(get('coverstyle'));
  if (q.has('rim')) await stage.setRim({ on: true }); if (get('theme')) await stage.setTheme(get('theme')); if (q.has('scenery')) stage.setScenery(true); if (q.has('titles')) { const s = stage.song!; stage.titlesOn = true; stage.setTrack({ title: s.title, artist: s.artist, album: s.album, duration: s.duration }); }
  if (q.has('tilt')) { const [x, y] = get('tilt').split(':').map(Number); Object.defineProperty(stage.env, 'tilt', { value: { get x() { return x; }, set x(_) {}, get y() { return y || 0; }, set y(_) {} } }); }
  if (q.has('pen')) { stage.penOn = true; stage.onFrame = f => { const a = f.now * 2.1; stage.pen.put(innerWidth * (0.5 + 0.36 * Math.sin(a)), innerHeight * (0.5 + 0.3 * Math.sin(a * 1.62 + 0.6)), 0.9); }; } if (q.has('dim')) stage.coverDim = +get('dim');
})();
/** Switch song in place, as happens during playback. */
window.__song = async id => { await ready; await stage.setSong(id ? FIXTURES[id]() : null); return stage.song?.lines.map(l => [l.start, l.end]) ?? []; };
declare global { interface Window { __song: (id: string) => Promise<number[][]>; __go: (t: number, warm?: number, fps?: number) => Promise<number[]>; __ready: Promise<void>; __stage: Stage } }
window.__stage = stage; window.__ready = ready;
/** Play from t-warm to t at a fixed rate and leave the last frame on screen. Returns per-frame CPU ms. */
window.__go = async (t, warm = 2.5, fps = 60) => { await ready; const ms: number[] = [], n = Math.round(warm * fps); for (let i = 0; i <= n; i++) { const at = t - (n - i) / fps; now += 1 / fps; stage.beats.feed(fakeSpectrum(at)); const a = performance.now(); stage.tick(at, 1 / fps, now, true); ms.push(performance.now() - a); if (i % 30 === 29) await new Promise(r => setTimeout(r)); } await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return ms; };
if (q.has('play')) ready.then(() => { stage.clock.sync(+get('t', '0'), true); stage.run(); });
