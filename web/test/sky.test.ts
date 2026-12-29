import { afterEach, beforeEach, expect, it, vi } from 'vitest';
process.env.TZ = 'Asia/Kolkata';
import { isDeepavali, look, moonPhase, partyAt, placeFor, planets, sceneFor, Sky } from '../src/ui/sky';

const at = (s: string) => new Date(s), INDIA = placeFor('Asia/Kolkata', 330), LONDON = placeFor('Europe/London', 0), SYDNEY = placeFor('Australia/Sydney', 600);
const angle = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI;

// Published times of the phases (UTC). One degree of phase is about two hours.
const FULL = ['2025-01-13T22:27', '2025-03-14T06:55', '2025-06-11T07:44', '2025-09-07T18:09', '2025-12-04T23:14', '2026-01-03T10:03', '2026-03-03T11:38', '2026-05-31T08:45', '2026-08-28T04:18', '2026-10-26T04:12', '2026-12-24T01:28', '2027-02-20T23:24', '2027-07-18T15:45'];
const NEW = ['2025-01-29T12:36', '2025-03-29T10:58', '2025-06-25T10:32', '2025-09-21T19:54', '2025-12-20T01:43', '2026-02-17T12:01', '2026-05-16T20:01', '2026-08-12T17:37', '2026-11-09T07:02', '2026-12-09T00:52', '2027-02-06T15:56', '2027-08-02T10:05'];
it('knows the phases of the moon', () => {
  for (const s of FULL) { const p = moonPhase(at(s + 'Z')); expect(Math.abs(p.angle - 180), s).toBeLessThan(0.6); expect(p.lit, s).toBeGreaterThan(0.99); }
  for (const s of NEW) { const p = moonPhase(at(s + 'Z')); expect(Math.min(p.angle, 360 - p.angle), s).toBeLessThan(0.6); expect(p.lit, s).toBeLessThan(0.01); }
});
it('raises the moon opposite the sun when full and beside it when new', () => {
  const full = look(at('2026-12-24T17:45+05:30'), INDIA); expect(Math.abs(full.moonAlt)).toBeLessThan(8); expect(Math.abs(full.sunAlt)).toBeLessThan(4);
  const noon = look(at('2026-08-12T12:20+05:30'), INDIA); expect(noon.moonAlt).toBeGreaterThan(60); expect(noon.sunAlt).toBeGreaterThan(75);
});
it('puts the sun where the clock says', () => {
  const alt = (s: string, p = INDIA) => look(at(s), p).sunAlt;
  expect(alt('2026-12-28T12:20+05:30')).toBeCloseTo(51.7, 0); expect(alt('2026-12-28T00:20+05:30')).toBeLessThan(-70); expect(alt('2026-12-28T06:20+05:30')).toBeLessThan(0); expect(alt('2026-12-28T07:05+05:30')).toBeGreaterThan(0); expect(alt('2026-12-28T17:25+05:30')).toBeGreaterThan(0); expect(alt('2026-12-28T18:10+05:30')).toBeLessThan(0);
  expect(alt('2026-06-21T12:02Z', LONDON)).toBeCloseTo(61.4, 0); expect(alt('2026-12-21T12:00Z', LONDON)).toBeCloseTo(14.6, 0); expect(alt('2026-12-21T07:40Z', LONDON)).toBeLessThan(0); expect(alt('2026-12-21T08:40Z', LONDON)).toBeGreaterThan(0); expect(alt('2026-06-21T20:00Z', LONDON)).toBeGreaterThan(0); expect(alt('2026-06-21T21:00Z', LONDON)).toBeLessThan(0);
  expect(alt('2026-12-21T13:00+11:00', SYDNEY)).toBeGreaterThan(78);
});
it('keeps sunrise and sunset at either side of the clock, all year and on both halves of the globe', () => {
  for (const [p, off] of [[INDIA, 5.2], [LONDON, 0], [SYDNEY, 10.07]] as const) for (let m = 0; m < 12; m++) {
    let rise = NaN, set = NaN, was = look(Date.UTC(2026, m, 15) - off * 36e5, p).sunAlt; for (let h = 0.1; h < 24; h += 0.1) { const l = look(Date.UTC(2026, m, 15) + (h - off) * 36e5, p), x = Math.atan2(l.sun[0], l.sun[2]) * 180 / Math.PI; if (was < 0 && l.sunAlt >= 0) rise = x; if (was >= 0 && l.sunAlt < 0) set = x; was = l.sunAlt; }
    const east = p.lat > 0 ? -54 : 54; /* facing south, east is on the left */ expect(Math.abs(rise - east), `sunrise ${p.lat} ${m}`).toBeLessThan(16); expect(Math.abs(set + east), `sunset ${p.lat} ${m}`).toBeLessThan(16);
  }
});
it('finds the planets', () => {
  const P = (s: string) => Object.fromEntries(planets(at(s)).map(p => [p.name, p])); const a = P('2020-12-21T18:20Z'); expect(angle(a.Jupiter.v, a.Saturn.v)).toBeLessThan(0.3);
  const sunOf = (s: string) => { const l = look(at(s), INDIA), v = P(s), m = l.m, t = (q: number[]) => [m[0] * q[0] + m[1] * q[1] + m[2] * q[2], m[3] * q[0] + m[4] * q[1] + m[5] * q[2], m[6] * q[0] + m[7] * q[1] + m[8] * q[2]]; return (n: string) => angle(l.sun, t(v[n].v)); };
  expect(sunOf('2026-01-10T09:00Z')('Jupiter')).toBeGreaterThan(178); expect(sunOf('2025-01-10T05:00Z')('Venus')).toBeCloseTo(47.2, 0);
});
it('guesses the place from the time zone', () => { expect(INDIA).toEqual({ lat: 15, lon: 78 }); expect(placeFor('Asia/Calcutta', 330)).toEqual(INDIA); expect(placeFor('Etc/Unknown', -180)).toEqual({ lat: 25, lon: -45 }); expect(placeFor('Australia/Lord_Howe', 630).lat).toBeLessThan(0); });
it('changes the horizon every day at four in the morning', () => {
  const day = (i: number, h = 20) => sceneFor(new Date(2026, 11, 1 + i, h)); let was = ''; const all = new Set<string>(); for (let i = 0; i < 400; i++) { const s = day(i).id; expect(s).not.toBe(was); expect(day(i, 26).id).toBe(s); expect(day(i, 5).id).toBe(s); all.add((was = s)); } expect(all.size).toBe(7);
});
it('knows the nights with fireworks', () => {
  for (const d of ['2024-10-31', '2025-10-20', '2026-11-08', '2027-10-29']) { const t = at(d + 'T20:00+05:30'); expect(isDeepavali(t, INDIA), d).toBe(true); for (const k of [-2, -1, 1, 2]) expect(isDeepavali(new Date(+t + k * 864e5), INDIA), `${d} ${k}`).toBe(false); expect(isDeepavali(t, LONDON)).toBe(false); }
  expect(partyAt(at('2026-12-31T21:00+05:30'), false)).toBeTruthy(); expect(partyAt(at('2027-01-01T00:05+05:30'), false)![0]).toBeLessThan(10); expect(partyAt(at('2027-01-01T20:00+05:30'), false)).toBeTruthy(); expect(partyAt(at('2026-12-30T21:00+05:30'), false)).toBeNull(); expect(partyAt(at('2027-01-01T12:00+05:30'), false)).toBeNull();
});

/* ── the display itself, on a canvas that only writes down what it is told ── */
let log: string[] = [], hidden = false, seen: (() => void)[] = [];
const say = (v: unknown): string => (typeof v === 'number' ? v.toFixed(3) : typeof v === 'string' ? v : v && typeof v === 'object' && 'data' in v ? sum((v as ImageData).data) : typeof v);
const sum = (d: ArrayLike<number>) => { let h = 7; for (let i = 0; i < d.length; i += 5) h = (Math.imul(h, 31) + d[i]) | 0; return `#${h}`; };
const recorder = () => new Proxy({} as Record<string, unknown>, { get: (o, k: string) => k === 'createImageData' ? (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) : /Gradient$/.test(k) ? () => ({ addColorStop: (...a: unknown[]) => { log.push('stop ' + a.map(say)); } }) : k in o ? o[k] : (...a: unknown[]) => { log.push(`${k} ${a.map(say)}`); }, set: (o, k: string, v) => { o[k] = v; log.push(`${k}=${say(v)}`); return true; } });
const element = () => { const x = recorder(); return { style: {} as Record<string, string>, width: 0, height: 0, clientWidth: 360, clientHeight: 226, append() {}, remove() {}, setAttribute() {}, getContext: () => x }; };
beforeEach(() => {
  log = []; hidden = false; seen = []; vi.useFakeTimers(); vi.setSystemTime(at('2026-12-28T20:15:00+05:30')); const path = class { constructor() { return new Proxy(this, { get: () => () => {} }); } };
  vi.stubGlobal('document', { createElement: element, get hidden() { return hidden; }, addEventListener: (_: string, f: () => void) => seen.push(f), removeEventListener: (_: string, f: () => void) => { seen = seen.filter(g => g !== f); } }); vi.stubGlobal('window', globalThis); vi.stubGlobal('Path2D', path); vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 16)); vi.stubGlobal('cancelAnimationFrame', clearTimeout);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const host = { append() {} } as unknown as HTMLElement, pictures = () => log.filter(l => l.startsWith('setTransform 1.000,0.000,0.000,1.000,0.000,0.000')).length;
const show = (when: string) => { vi.setSystemTime(at('2026-12-28T20:15:00+05:30')); log = []; const s = new Sky(host, () => at(when)); s.setOn(true); vi.advanceTimersByTime(2500); const out = log.join('\n'); s.destroy(); return out; };

it('draws the same sky for the same moment and another one for another', () => {
  for (const t of ['2026-12-28T20:15:07+05:30', '2026-12-29T06:31:00+05:30', '2027-01-01T00:00:03+05:30']) { show(t); /* fills the picture caches */ expect(show(t) === show(t), t).toBe(true); }
  expect(show('2026-12-28T20:15:07+05:30') === show('2026-12-28T20:25:07+05:30')).toBe(false);
}, 60000);
it('draws about once a second, and nothing at all while off or out of sight', () => {
  const s = new Sky(host); vi.advanceTimersByTime(5000); expect(log).toEqual([]); expect(vi.getTimerCount()).toBe(0);
  s.setOn(true); vi.advanceTimersByTime(1500); const before = pictures(); expect(before).toBeGreaterThan(0); vi.advanceTimersByTime(10000); expect(pictures() - before).toBeGreaterThanOrEqual(9); expect(pictures() - before).toBeLessThan(24);
  hidden = true; seen.forEach(f => f()); log = []; vi.advanceTimersByTime(10000); expect(log).toEqual([]); expect(vi.getTimerCount()).toBe(0);
  hidden = false; seen.forEach(f => f()); vi.advanceTimersByTime(1500); expect(log.length).toBeGreaterThan(0);
  s.setOn(false); log = []; vi.advanceTimersByTime(20000); expect(log).toEqual([]); expect(vi.getTimerCount()).toBe(0); s.destroy(); expect(seen.length).toBe(0);
}, 60000);
it('has a horizon for every scene, hour and season without errors', () => { for (let i = 0; i < 28; i++) expect(show(new Date(+at('2026-12-26T01:20:00+05:30') + i * 0.29 * 864e5 + (i % 4) * 90 * 864e5).toISOString()).length).toBeGreaterThan(5000); }, 120000);
