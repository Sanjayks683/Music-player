/** The sky of this minute, drawn behind the big clock while nothing plays: sun, moon, planets and stars where they really are,
 *  over a horizon that changes every day. No network, no location permission: the time zone says roughly where we are.
 *
 *  How it is put together, bottom to top:
 *    air      sky colour, clouds, Milky Way, moon glow and water, worked out on a coarse grid in small slices and dithered (no bands on OLED)
 *    base     one canvas, redrawn about once a second: air + stars + moon or sun + horizon silhouettes + lamps + glitter
 *    fx       a second canvas that only exists while a shooting star, birds or fireworks are in the air
 *  Everything is a function of the date, so a given moment always gives the same picture. */
import { store } from '../app/settings';
import { clamp, lerp, noise, rng, smooth } from '../core/anim';

type V = [number, number, number];
const D = Math.PI / 180, sin = Math.sin, cos = Math.cos, TAU = Math.PI * 2;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp3 = (a: ArrayLike<number>, b: ArrayLike<number>, p: number): V => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];
const css = (c: ArrayLike<number>, a = 1) => `rgba(${Math.round(clamp(c[0], 0, 255))},${Math.round(clamp(c[1], 0, 255))},${Math.round(clamp(c[2], 0, 255))},${Math.round(clamp(a) * 1000) / 1000})`;
const fbm = (x: number, y: number, o: number) => { let s = 0, a = 0.55; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17.3; y = y * 2.03 - 9.1; a *= 0.5; } return s; };

/* ───────────── where are we ───────────── */
export interface Place { lat: number; lon: number }
/** Rough middle of the places that use a time zone (people, not land). Anything else falls back to 25° N on the zone's own meridian. */
const ZONES = 'Asia:Kolkata 15 78,Calcutta 15 78,Colombo 7 80,Kathmandu 28 85,Katmandu 28 85,Dhaka 24 90,Karachi 28 68,Kabul 34 69,Tashkent 41 69,Dubai 25 55,Muscat 23 58,Qatar 25 51,Bahrain 26 50,Riyadh 24 46,Kuwait 29 48,Baghdad 33 44,Tehran 35 51,Jerusalem 32 35,Beirut 34 35,Yangon 17 96,Rangoon 17 96,Bangkok 14 100,Ho_Chi_Minh 11 107,Saigon 11 107,Jakarta -6 107,Singapore 1 104,Kuala_Lumpur 3 102,Manila 14 121,Hong_Kong 22 114,Shanghai 31 118,Taipei 25 121,Seoul 37 127,Tokyo 36 139,Almaty 43 77,Yekaterinburg 57 61,Novosibirsk 55 83,Vladivostok 43 132;Europe:London 52 -1,Dublin 53 -7,Lisbon 39 -9,Madrid 40 -4,Paris 48 2,Brussels 51 4,Amsterdam 52 5,Berlin 51 10,Zurich 47 8,Rome 42 12,Vienna 48 16,Prague 50 14,Warsaw 52 20,Budapest 47 19,Athens 38 24,Bucharest 45 26,Istanbul 41 30,Kiev 50 31,Kyiv 50 31,Stockholm 59 17,Oslo 60 11,Copenhagen 56 11,Helsinki 61 25,Moscow 56 38;Africa:Cairo 30 31,Casablanca 33 -7,Lagos 7 4,Accra 6 0,Nairobi -1 37,Addis_Ababa 9 39,Johannesburg -28 28,Algiers 36 3,Tunis 36 10;America:New_York 40 -76,Toronto 44 -79,Chicago 38 -91,Mexico_City 20 -99,Denver 39 -106,Phoenix 33 -112,Los_Angeles 37 -120,Vancouver 49 -123,Anchorage 61 -150,Halifax 45 -63,Bogota 5 -74,Lima -12 -77,Caracas 10 -67,Sao_Paulo -23 -47,Santiago -33 -71,Buenos_Aires -34 -59;Australia:Sydney -34 151,Melbourne -38 145,Brisbane -27 153,Adelaide -35 139,Darwin -13 131,Perth -32 116,Hobart -43 147;Pacific:Auckland -38 175,Honolulu 21 -158,Fiji -18 178;Indian:Mauritius -20 57,Maldives 4 73';
let zones: Map<string, Place> | null = null;
export function placeFor(zone: string, offsetMin: number): Place {
  if (!zones) { zones = new Map(); for (const g of ZONES.split(';')) { const [area, list] = g.split(':'); for (const e of list.split(',')) { const [n, a, b] = e.split(' '); zones.set(`${area}/${n}`, { lat: +a, lon: +b }); } } }
  const hit = zones.get(zone); if (hit) return hit;
  return { lat: /^(Australia|Antarctica)|Argentina|Montevideo|Asuncion|Harare|Maputo|Windhoek/.test(zone) ? -30 : 25, lon: offsetMin / 4 };
}
/** Minutes east of Greenwich, summer time taken out. */
const standardOffset = (d: Date) => -Math.max(new Date(d.getFullYear(), 0, 1).getTimezoneOffset(), new Date(d.getFullYear(), 6, 1).getTimezoneOffset());
const here = (d: Date) => { let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* old engine */ } return placeFor(z ?? '', standardOffset(d)); };

/* ───────────── sun, moon, planets: short almanac formulas, good to about a third of a degree ───────────── */
const J2000 = (d: Date | number) => +d / 864e5 - 10957.5;
/** Direction on the celestial sphere from two angles in degrees. */
const dir = (lon: number, lat: number): V => [cos(lat * D) * cos(lon * D), cos(lat * D) * sin(lon * D), sin(lat * D)];
/** Ecliptic → equatorial axes. */
const equ = (v: V, n: number): V => { const e = (23.4393 - 3.563e-7 * n) * D; return [v[0], v[1] * cos(e) - v[2] * sin(e), v[1] * sin(e) + v[2] * cos(e)]; };
const sunLon = (n: number) => { const g = (357.528 + 0.9856003 * n) * D; return 280.46 + 0.9856474 * n + 1.915 * sin(g) + 0.02 * sin(2 * g); };
function moonEcl(n: number) {
  const T = n / 36525, s = (a: number, b: number) => sin((a + b * T) * D), c = (a: number, b: number) => cos((a + b * T) * D);
  return { lon: 218.32 + 481267.883 * T + 6.29 * s(134.9, 477198.85) - 1.27 * s(259.2, -413335.38) + 0.66 * s(235.7, 890534.23) + 0.21 * s(269.9, 954397.7) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.6, 966404.05),
    lat: 5.13 * s(93.3, 483202.03) + 0.28 * s(228.2, 960400.87) - 0.28 * s(318.3, 6003.18) - 0.17 * s(217.6, -407332.2), parallax: 0.9508 + 0.0518 * c(134.9, 477198.85) + 0.0095 * c(259.2, -413335.38) + 0.0078 * c(235.7, 890534.23) };
}
/** `angle` 0 = new, 90 = first quarter, 180 = full, 270 = last quarter; `lit` = bright share of the disc. */
export function moonPhase(d: Date | number) { const n = J2000(d), m = moonEcl(n), a = (((m.lon - sunLon(n)) % 360) + 360) % 360; return { angle: a, lit: (1 - cos(a * D) * cos(m.lat * D)) / 2 }; }
/** Mean orbits: a, e, i, L, perihelion, node, and what they gain per century. Earth comes first. */
const ORBITS: [string, number[], number[], number, V][] = [
  ['Earth', [1.00000261, 0.01671123, 0, 100.46457166, 102.93768193, 0], [0, -0.00004, -0.0129, 35999.37244981, 0.32327364, 0], 0, [0, 0, 0]],
  ['Venus', [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0, -0.00004, -0.0008, 58517.81538729, 0.0027, -0.2777], -4.2, [255, 250, 232]],
  ['Mars', [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0, 0.00008, -0.0081, 19140.30268499, 0.4444, -0.2926], -1.5, [255, 178, 124]],
  ['Jupiter', [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.0001, -0.00013, -0.0018, 3034.74612775, 0.2125, 0.2047], -9.4, [255, 240, 214]],
  ['Saturn', [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0013, -0.00051, 0.0019, 1222.49362201, -0.419, -0.2887], -8.9, [250, 226, 180]]];
export function planets(d: Date | number): { name: string; v: V; mag: number; rgb: V }[] {
  const n = J2000(d), T = n / 36525, at = (o: (typeof ORBITS)[0]): V => {
    const [a, e, i, L, w, N] = o[1].map((x, k) => x + o[2][k] * T), M = (L - w) * D; let E = M + e * sin(M); for (let k = 0; k < 6; k++) E -= (E - e * sin(E) - M) / (1 - e * cos(E));
    const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E), u = (w - N) * D, p = x * cos(u) - y * sin(u), q = x * sin(u) + y * cos(u), c = cos(N * D), s = sin(N * D), ci = cos(i * D); return [p * c - q * s * ci, p * s + q * c * ci, q * sin(i * D)];
  }, E = at(ORBITS[0]);
  return ORBITS.slice(1).map(o => { const p = at(o), g: V = [p[0] - E[0], p[1] - E[1], p[2] - E[2]], r = Math.hypot(...p), q = Math.hypot(...g); return { name: o[0], v: equ([g[0] / q, g[1] / q, g[2] / q], n), mag: o[0] === 'Venus' ? -4.2 : o[3] + 5 * Math.log10(r * q), rgb: o[4] }; });
}

/* ───────────── from the sphere to the screen ───────────── */
/** Local star time in radians. */
const starTime = (n: number, p: Place) => (280.46061837 + 360.98564736629 * n + p.lon) * D;
/** Rows of a matrix that turns equatorial directions into [right, up, ahead] for someone at `lat` looking along azimuth `az`. */
function gaze(lst: number, lat: number, az: number): number[] {
  const cL = cos(lst), sL = sin(lst), cp = cos(lat * D), sp = sin(lat * D), cA = cos(az * D), sA = sin(az * D);
  return [-cA * sL + sp * sA * cL, cA * cL + sp * sA * sL, -cp * sA, cp * cL, cp * sL, sp, -sp * cA * cL - sA * sL, -sp * cA * sL + sA * cL, cp * cA];
}
const turn = (m: ArrayLike<number>, v: ArrayLike<number>): V => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const altOf = (v: V) => Math.asin(clamp(v[1], -1, 1)) / D;

export interface Look { n: number; /** solar day number */ day: number; m: number[]; az: number; /** -1 sunrise side … 1 sunset side */ swing: number; /** the sun is past its highest point */ evening: boolean; sun: V; sunAlt: number; moon: V; moonAlt: number; moonAngle: number; moonLit: number }
/** Where everything stands. The view faces the noon side of the sky (south, or north below the equator) and turns slowly with the
 *  sun, so sunrise and sunset sit at either side of the clock all year. After dark it turns to the moon instead, if there is one, and lets it rise and set in the picture too. */
export function look(d: Date | number, p: Place): Look {
  const n = J2000(d), lst = starTime(n, p), north = p.lat >= 0, s = equ(dir(sunLon(n), 0), n), e = moonEcl(n), q = equ(dir(e.lon, e.lat), n), ph = moonPhase(d), noon = north ? 180 : 0;
  const swingOf = (v: V) => sin(lst - Math.atan2(v[1], v[0])), towards = (v: V) => { const rise = Math.acos(clamp(v[2] / cos(p.lat * D), -0.77, 0.77)) / D; return ((north ? 126 : 54) - rise) * swingOf(v); }, upright = gaze(lst, p.lat, noon), sunAlt = altOf(turn(upright, s)), high = altOf(turn(upright, q)) - e.parallax;
  const w = smooth((-sunAlt - 1) / 16) * smooth((high + 9) / 10) * smooth(ph.lit / 0.12), az = noon + lerp(towards(s), towards(q), w), m = gaze(lst, p.lat, az), sun = turn(m, s), moon = turn(m, q);
  const drop = e.parallax * D * Math.hypot(moon[0], moon[2]); moon[1] -= drop; const k = 1 / Math.hypot(...moon); moon[0] *= k; moon[1] *= k; moon[2] *= k;
  return { n, day: Math.floor(n + 0.5 + p.lon / 360), m, az, swing: lerp(swingOf(s), swingOf(q), w), evening: swingOf(s) > 0, sun, sunAlt, moon, moonAlt: altOf(moon), moonAngle: ph.angle, moonLit: ph.lit };
}
/** Night of lamps in India: the evening that falls in the last lunar day before the autumn new moon. */
export function isDeepavali(d: Date, p: Place): boolean {
  if (p.lat < 5 || p.lat > 33 || p.lon < 66 || p.lon > 93) return false; const t = new Date(d); if (t.getHours() < 5) t.setDate(t.getDate() - 1); t.setHours(18, 30, 0, 0);
  const a = moonPhase(t).angle, s = ((sunLon(J2000(t)) % 360) + 360) % 360; return a >= 348 && s > 200 && s < 230;
}

/* ───────────── stars: name, right ascension (h), declination (°), brightness, colour index ───────────── */
const STARS = ('Sirius 6.752 -16.72 -1.46 0;Canopus 6.399 -52.7 -.72 .15;Rigil 14.66 -60.84 -.27 .71;Arcturus 14.261 19.18 -.05 1.23;Vega 18.616 38.78 .03 0;Capella 5.278 46 .08 .8;Rigel 5.242 -8.2 .13 0;Procyon 7.655 5.22 .34 .42;' +
  'Achernar 1.629 -57.24 .46 -.16;Betelgeuse 5.919 7.41 .5 1.5;Hadar 14.064 -60.37 .61 -.23;Altair 19.846 8.87 .77 .22;Acrux 12.443 -63.1 .77 -.24;Aldebaran 4.599 16.51 .85 1.54;Antares 16.49 -26.43 .96 1.83;' +
  'Spica 13.42 -11.16 .98 -.23;Pollux 7.755 28.03 1.14 1;Fomalhaut 22.961 -29.62 1.16 .09;Deneb 20.69 45.28 1.25 .09;Mimosa 12.795 -59.69 1.25 -.23;Regulus 10.139 11.97 1.35 -.11;Adhara 6.977 -28.97 1.5 -.21;' +
  'Castor 7.577 31.89 1.58 .03;Gacrux 12.519 -57.11 1.63 1.59;Shaula 17.56 -37.1 1.63 -.22;Bellatrix 5.419 6.35 1.64 -.22;Elnath 5.438 28.61 1.65 -.13;Miaplacidus 9.22 -69.72 1.68 0;Alnilam 5.604 -1.2 1.7 -.18;' +
  'Alnair 22.137 -46.96 1.74 -.13;Alnitak 5.679 -1.94 1.77 -.21;Alioth 12.9 55.96 1.77 -.02;Dubhe 11.062 61.75 1.79 1.07;Mirfak 3.405 49.86 1.79 .48;Wezen 7.14 -26.39 1.84 .68;Regor 8.158 -47.34 1.78 -.22;' +
  'KausA 18.403 -34.38 1.85 -.03;Avior 8.375 -59.51 1.86 1.28;Alkaid 13.792 49.31 1.86 -.19;Sargas 17.622 -43 1.87 .4;Menkalinan 5.992 44.95 1.9 .03;Atria 16.811 -69.03 1.92 1.44;Alhena 6.629 16.4 1.93 0;' +
  'Peacock 20.427 -56.74 1.94 -.2;deVel 8.745 -54.71 1.96 .04;Mirzam 6.378 -17.96 1.98 -.23;Alphard 9.46 -8.66 1.98 1.44;Polaris 2.53 89.26 2.02 .6;Hamal 2.12 23.46 2 1.15;Algieba 10.333 19.84 2.08 1.15;Diphda .726 -17.99 2.02 1.02;' +
  'Mizar 13.399 54.93 2.04 .02;Nunki 18.921 -26.3 2.02 -.22;Menkent 14.111 -36.37 2.06 1.01;Mirach 1.162 35.62 2.05 1.58;Alpheratz .14 29.09 2.06 -.11;Rasalhague 17.582 12.56 2.07 .15;Kochab 14.845 74.16 2.08 1.47;' +
  'Saiph 5.796 -9.67 2.09 -.17;Denebola 11.818 14.57 2.13 .09;Algol 3.136 40.96 2.12 -.05;Tiaki 22.711 -46.88 2.11 1.6;gaCen 12.692 -48.96 2.17 0;ioCar 9.285 -59.28 2.21 .18;Suhail 9.133 -43.43 2.21 1.66;' +
  'Alphecca 15.578 26.71 2.23 -.02;Mintaka 5.533 -.3 2.23 -.22;Sadr 20.371 40.26 2.23 .68;Eltanin 17.943 51.49 2.23 1.52;Schedar .675 56.54 2.24 1.17;Naos 8.06 -40 2.25 -.26;Almach 2.065 42.33 2.1 1.37;Caph .153 59.15 2.27 .34;' +
  'Izar 14.75 27.07 2.37 .97;Dschubba 16.006 -22.62 2.32 -.12;epSco 16.836 -34.29 2.29 1.15;epCen 13.665 -53.47 2.3 -.22;etCen 14.592 -42.16 2.31 -.19;Merak 11.031 56.38 2.37 -.02;Ankaa .438 -42.31 2.39 1.09;' +
  'kaSco 17.708 -39.03 2.41 -.22;Enif 21.736 9.88 2.39 1.53;Scheat 23.063 28.08 2.42 1.67;Sabik 17.173 -15.72 2.43 .06;Phecda 11.897 53.69 2.44 0;Aludra 7.402 -29.3 2.45 -.08;kaVel 9.369 -55.01 2.5 -.18;Navi .945 60.72 2.47 -.15;' +
  'Markab 23.079 15.21 2.49 -.04;epCyg 20.77 33.97 2.46 1.03;Acrab 16.091 -19.81 2.62 -.07;Megrez 12.257 57.03 3.31 .08;Ruchbah 1.43 60.24 2.68 .13;Segin 1.907 63.67 3.38 -.15;Algenib .221 15.18 2.83 -.23;deCyg 19.75 45.13 2.87 -.03;' +
  'Albireo 19.512 27.96 3.08 1.13;Zosma 11.235 20.52 2.56 .12;Chertan 11.237 15.43 3.34 -.01;etLeo 10.122 16.76 3.52 -.03;Adhafera 10.278 23.42 3.44 .31;Rasalas 9.879 26.01 3.88 1.22;epLeo 9.764 23.77 2.98 .8;' +
  'Meissa 5.586 9.93 3.39 -.18;deCru 12.252 -58.75 2.8 -.23;piSco 15.981 -26.11 2.89 -.19;siSco 16.353 -25.59 2.89 .13;taSco 16.598 -28.22 2.82 -.25;muSco 16.865 -38.05 3 -.2;zeSco 16.91 -42.36 3.62 1.37;etSco 17.203 -43.24 3.33 .41;' +
  'ioSco 17.793 -40.13 3.03 .51;Lesath 17.513 -37.3 2.69 -.22;Alnasl 18.097 -30.42 2.99 1;KausM 18.35 -29.83 2.7 1.38;KausB 18.466 -25.42 2.81 1.04;phSgr 18.761 -26.99 3.17 -.11;zeSgr 19.044 -29.88 2.6 .08;' +
  'taSgr 19.116 -27.67 3.32 1.19;Sheliak 18.835 33.36 3.45 0;Sulafat 18.982 32.69 3.24 -.05;zeLyr 18.746 37.61 4.36 .19;deLyr 18.908 36.9 4.3 1.68;Tarazed 19.771 10.61 2.72 1.52;Alshain 19.922 6.41 3.71 .86;deAql 19.425 3.11 3.36 .32;' +
  'zeAql 19.09 13.86 2.99 .01;laAql 19.104 -4.88 3.44 -.09;thAql 20.188 -.82 3.23 -.07;Alcyone 3.791 24.11 2.87 -.09;Atlas 3.819 24.05 3.63 -.09;Electra 3.748 24.11 3.7 -.11;Maia 3.763 24.37 3.87 -.07;Merope 3.772 23.95 4.18 -.06;' +
  'Taygeta 3.753 24.47 4.3 -.11;zeTau 5.627 21.14 3 -.19;gaTau 4.33 15.63 3.65 .99;deTau 4.382 17.54 3.76 .98;epTau 4.477 19.18 3.53 1.01;thTau 4.478 15.87 3.4 .18;laTau 4.011 12.49 3.47 -.12;Tejat 6.383 22.51 2.88 1.64;' +
  'Mebsuta 6.732 25.13 2.98 1.4;Propus 6.248 22.51 3.28 1.6;Wasat 7.335 21.98 3.53 .34;Mekbuda 7.068 20.57 3.79 .79;Furud 6.338 -30.06 3.02 -.19;Muphrid 13.911 18.4 2.68 .58;Nekkar 15.032 40.39 3.5 .97;Seginus 14.535 38.31 3.03 .19;' +
  'deBoo 15.258 33.31 3.47 .95;rhBoo 14.531 30.37 3.58 1.3;Gienah 12.263 -17.54 2.59 -.11;Kraz 12.573 -23.4 2.65 .89;Algorab 12.498 -16.52 2.95 -.05;Minkar 12.169 -22.62 3 1.33;Porrima 12.694 -1.45 2.74 .36;' +
  'Vindemiatrix 13.036 10.96 2.83 .94;Mahasim 5.995 37.21 2.62 -.08;Hassaleh 4.95 33.17 2.69 1.53;Pherkad 15.345 71.83 3.05 .05;Yildun 17.537 86.59 4.36 .02;epUMi 16.766 82.04 4.23 .89;zeUMi 15.734 77.79 4.32 .04;' +
  'etUMi 16.292 75.76 4.95 .37;deAnd .656 30.86 3.27 1.28;Sheratan 1.911 20.81 2.64 .13;Kornephoros 16.504 21.49 2.77 .94;zeHer 16.688 31.6 2.81 .65;etHer 16.715 38.92 3.53 .92;piHer 17.251 36.81 3.16 1.44;' +
  'epHer 17.005 30.93 3.92 -.01;Gomeisa 7.453 8.29 2.9 -.09;Arneb 5.545 -17.82 2.58 .21;Phact 5.661 -34.07 2.64 -.12;DenebK 21.784 -16.13 2.87 .29;Zubeneschamali 15.283 -9.38 2.61 -.11;Zubenelgenubi 14.848 -16.04 2.75 .15;' +
  'Unukalhai 15.738 6.43 2.65 1.17;Menkar 3.038 4.09 2.54 1.63;alLup 14.699 -47.39 2.3 -.15;zeOph 16.619 -10.57 2.54 .04;Alderamin 21.31 62.59 2.45 .26').split(';');
const LINES = 'Orion:Betelgeuse Bellatrix Mintaka Rigel Saiph Alnitak Betelgeuse Meissa Bellatrix/Mintaka Alnilam Alnitak;Canis Major:Mirzam Sirius Wezen Aludra/Wezen Adhara Furud Mirzam;Taurus:zeTau Aldebaran thTau gaTau deTau epTau Elnath/gaTau laTau;Gemini:Castor Mebsuta Tejat Propus/Pollux Wasat Mekbuda Alhena/Castor Pollux;Auriga:Capella Menkalinan Mahasim Elnath Hassaleh Capella;Perseus:Mirfak Algol;Leo:Regulus etLeo Algieba Adhafera Rasalas epLeo/Algieba Zosma Denebola Chertan Regulus;Ursa Major:Alkaid Mizar Alioth Megrez Dubhe Merak Phecda Megrez;Ursa Minor:Polaris Yildun epUMi zeUMi Kochab Pherkad etUMi zeUMi;Boötes:Arcturus Izar deBoo Nekkar Seginus rhBoo Arcturus Muphrid;Virgo:Spica Porrima Vindemiatrix;Corvus:Gienah Algorab Kraz Minkar Gienah;Scorpius:Acrab Dschubba piSco/Dschubba siSco Antares taSco epSco muSco zeSco etSco Sargas ioSco kaSco Shaula Lesath;Sagittarius:Alnasl KausM KausA Alnasl/KausM KausB phSgr KausM/phSgr Nunki taSgr zeSgr phSgr/zeSgr KausA;Lyra:Vega zeLyr deLyr Sulafat Sheliak zeLyr;Cygnus:Deneb Sadr Albireo/deCyg Sadr epCyg;Aquila:Tarazed Altair Alshain/zeAql Altair deAql laAql/deAql thAql;Hercules:Kornephoros zeHer etHer piHer epHer zeHer;Cassiopeia:Caph Schedar Navi Ruchbah Segin;Andromeda:Alpheratz deAnd Mirach Almach;Pegasus:Markab Scheat Alpheratz Algenib Markab Enif;Crux:Gacrux Acrux/Mimosa deCru;Centaurus:Rigil Hadar epCen gaCen/epCen etCen Menkent'.split(';');
/** Nights when shooting stars really come thick, and the point they fly out of: month, day, spread in days, ra (h), dec. */
const SHOWERS = [[1, 3.5, 1, 15.3, 49], [4, 22, 1.5, 18.1, 34], [5, 6, 3, 22.5, -1], [7, 30, 4, 22.7, -16], [8, 12.5, 3, 3.2, 58], [10, 21, 3, 6.3, 16], [11, 17, 1.5, 10.2, 22], [12, 14, 1.8, 7.5, 33], [12, 22, 1, 14.5, 76]];

interface Stars { v: Float32Array; mag: Float32Array; hue: Uint8Array; n: number; named: Map<string, number> }
const HUES: V[] = [[176, 200, 255], [214, 226, 255], [255, 252, 244], [255, 226, 184], [255, 190, 134]];
/** Galactic axes in equatorial coordinates: towards the centre of the Milky Way, along it, and its pole. */
const GX = dir(266.405, -28.936), GZ = dir(192.859, 27.128), GY: V = [GZ[1] * GX[2] - GZ[2] * GX[1], GZ[2] * GX[0] - GZ[0] * GX[2], GZ[0] * GX[1] - GZ[1] * GX[0]];
/** Real stars first, then faint filler, thicker along the Milky Way. */
const stars: Stars = (() => {
  const real = STARS.map(s => s.split(' ')), n = real.length + 2600, v = new Float32Array(n * 3), mag = new Float32Array(n), hue = new Uint8Array(n), named = new Map<string, number>(), r = rng('faint stars');
  real.forEach((s, i) => { v.set(dir(+s[1] * 15, +s[2]), i * 3); mag[i] = +s[3]; const b = +s[4]; hue[i] = b < -0.05 ? 0 : b < 0.3 ? 1 : b < 0.7 ? 2 : b < 1.35 ? 3 : 4; named.set(s[0], i); });
  for (let i = real.length; i < n; i++) {
    if (i % 5 < 2) { const l = r() * TAU, b = (r() + r() + r() - 1.5) * 0.3, c = Math.sqrt(1 - b * b); for (let k = 0; k < 3; k++) v[i * 3 + k] = c * cos(l) * GX[k] + c * sin(l) * GY[k] + b * GZ[k]; } else { const z = r() * 2 - 1, a = r() * TAU, c = Math.sqrt(1 - z * z); v.set([c * cos(a), c * sin(a), z], i * 3); }
    mag[i] = 6.3 - 3.1 * r() ** 2.4; hue[i] = [0, 1, 1, 2, 2, 3, 4][(r() * 7) | 0];
  }
  return { v, mag, hue, n, named };
})();

/* ───────────── air: colour of the sky and the water, on a coarse grid ───────────── */
/** Grid step of the sky in px; the horizon always falls on a grid line. */
const CELL = 6;
/** One screen: horizon height, pixels per unit of the projection, drawing unit (1 on the tablet in landscape). */
export interface Geo { w: number; h: number; hy: number; s: number; u: number }
export const geometry = (w: number, h: number): Geo => { const wide = w >= h; return { w, h, hy: Math.round((h * (wide ? 0.8 : 0.84)) / CELL) * CELL, s: w * (wide ? 0.33 : 0.34), u: w / 1480 }; };
/** Stereographic view centred on the horizon: the horizon is a straight line and constellations keep their shapes. */
const project = (g: Geo, v: ArrayLike<number>) => { const k = (2 * g.s) / (1 + Math.max(-0.995, v[2])); return { x: g.w / 2 + v[0] * k, y: g.hy - v[1] * k }; };
const unproject = (g: Geo, x: number, y: number): V => { const X = (x - g.w / 2) / g.s, Y = (g.hy - y) / g.s, q = X * X + Y * Y, k = 1 / (4 + q); return [4 * X * k, 4 * Y * k, (4 - q) * k]; };
/** How much light is allowed here: the digits of the clock need a calm, dark middle. */
export function calm(g: Geo, x: number, y: number) { const a = Math.min(g.w * 0.23, 210) * 1.72, dx = (x - g.w / 2) / a, dy = (y - g.h / 2 + 6) / (a * 0.6), q = dx * dx + dy * dy; return 1 - 0.6 * Math.exp(-q * 1.15); }

/** 0 where the digits and the date stand, 1 outside: stars do not shine through the text. */
const clear = (g: Geo, x: number, y: number) => { const a = Math.min(g.w * 0.23, 210); return smooth(Math.max(Math.abs(x - g.w / 2) - a * 1.38, Math.abs(y - g.h / 2 + 12) - a * 0.72) / 60); };

/** Sky colours (0..255) by height of the sun: overhead, middle, horizon; then the glow around the sun's side of the horizon, how far it climbs (°), and the rose band above it. */
const HOURS: [number, V, V, V, V, number, V][] = [
  [-18, [0.4, 1.1, 4], [2.4, 4.6, 12.5], [15, 23, 43], [0, 0, 0], 3, [0, 0, 0]],
  [-12, [0.8, 2, 7], [3, 6.4, 17.5], [17, 26, 50], [16, 9, 5], 3, [2, 1, 4]],
  [-8, [1.4, 4, 13], [4.5, 9, 27], [20, 28, 58], [84, 36, 12], 3.6, [16, 6, 18]],
  [-4, [3, 7, 20], [8, 13, 37], [32, 34, 62], [172, 74, 24], 4.8, [46, 15, 34]],
  [0, [5, 11, 27], [12, 20, 44], [46, 42, 60], [214, 100, 34], 6.5, [56, 24, 34]],
  [5, [6, 14, 30], [14, 26, 48], [48, 50, 60], [182, 104, 44], 8, [34, 21, 22]],
  [12, [6, 16, 32], [13, 30, 51], [38, 52, 68], [92, 70, 46], 11, [8, 7, 6]],
  [30, [5, 15, 31], [12, 31, 53], [32, 52, 71], [36, 34, 28], 15, [0, 0, 0]],
  [90, [5, 15, 31], [12, 31, 53], [32, 52, 71], [28, 28, 25], 20, [0, 0, 0]]];
function palette(alt: number) { let i = 1; while (i < HOURS.length - 1 && alt > HOURS[i][0]) i++; const a = HOURS[i - 1], b = HOURS[i], p = clamp((alt - a[0]) / (b[0] - a[0])); return { zen: lerp3(a[1], b[1], p), mid: lerp3(a[2], b[2], p), hor: lerp3(a[3], b[3], p), warm: lerp3(a[4], b[4], p), climb: lerp(a[5], b[5], p), rose: lerp3(a[6], b[6], p) }; }
/** Slow weather: 0 clear … 1 veiled. */
const cover = (hours: number) => clamp(0.5 + 0.95 * noise(hours / 7.3, 3.37));

interface Air { at: number; w: number; h: number; gw: number; gh: number; /** r, g, b, cloud per node */ f: Float32Array; pic: HTMLCanvasElement; look: Look }
let grainTile: Float32Array | null = null;
/** 128×128 even-valued noise without low frequencies: hides the steps between the darkest greys. */
function grain() {
  if (grainTile) return grainTile; const N = 128, r = rng(11), a = Float32Array.from({ length: N * N }, r), b = a.map((x, i) => { const X = i % N, Y = (i / N) | 0; let s = 0; for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) s += a[((Y + j + N) % N) * N + ((X + k + N) % N)]; return x - s / 9; });
  const o = Array.from(b.keys()).sort((i, j) => b[i] - b[j]), t = new Float32Array(N * N); o.forEach((i, k) => { t[i] = (k + 0.5) / (N * N); }); return (grainTile = t);
}
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const MOONLIGHT: V = [214, 222, 240], LOWMOON: V = [255, 176, 104];

/** Works out the whole sky for time `ms` in small steps, so no single tick is long. `sea` paints water below the horizon, `lamp` the glow of a town. */
function* makeAir(ms: number, g: Geo, L: Look, sea: boolean, lamp: number, old: HTMLCanvasElement | null): Generator<void, Air> {
  const gw = Math.ceil(g.w / CELL) + 2, gh = Math.ceil(g.h / CELL) + 2, f = new Float32Array(gw * gh * 4), P = palette(L.sunAlt), hours = ms / 36e5, r = rng(L.day * 2 + (L.evening ? 1 : 0)), tint = r(), deep = r();
  // No two sunsets alike: from gold through crimson to violet.
  const warm: V = [P.warm[0] * (0.86 + 0.18 * deep), P.warm[1] * (0.7 + 0.3 * tint), P.warm[2] * (0.6 + 0.8 * (1 - tint) * deep)], rose: V = [P.rose[0] * (0.7 + 0.6 * deep), P.rose[1], P.rose[2] * (0.75 + 0.4 * (1 - tint))];
  const night = smooth((-L.sunAlt - 8) / 8), dayl = smooth((L.sunAlt + 2) / 14), up = smooth((L.moonAlt + 3) / 8), moonK = up * L.moonLit ** 1.3 * smooth((4 - L.sunAlt) / 12), moonC = lerp3(LOWMOON, MOONLIGHT, smooth((L.moonAlt + 1) / 24)), opp = smooth((L.sunAlt + 6) / 3) * smooth((3 - L.sunAlt) / 3);
  const gx = turn(L.m, GX), gy = turn(L.m, GY), gz = turn(L.m, GZ), cA = cos(L.az * D), sA = sin(L.az * D), cov = Math.max(cover(hours), 0.42 * dayl), halo = 0.35 + 0.65 * cov, wind = hours * 0.42, sunSide = Math.hypot(L.sun[0], L.sun[2]) || 1, sx = L.sun[0] / sunSide, sz = L.sun[2] / sunSide, milky = night * (1 - 0.75 * moonK), low = smooth((14 - Math.abs(L.sunAlt - 1)) / 12);
  const cloudFar = lerp3([10, 12, 19], [96, 108, 122], dayl).map((x, i) => x + moonK * [9, 10, 12][i] + low * [16, 4, 10][i]) as V, rows = Math.min(gh, Math.ceil(g.hy / CELL) + 1), ragged = noise(hours / 5, 8.1) * 0.12;
  for (let j = 0; j < rows; j++) {
    const y = Math.min(j * CELL, g.hy); for (let i = 0; i < gw; i++) {
      const x = i * CELL, d = unproject(g, x, y), alt = Math.asin(clamp(d[1], -1, 1)) / D, k = (j * gw + i) * 4, flat = Math.hypot(d[0], d[2]) || 1e-6, side = (d[0] * sx + d[2] * sz) / flat, toSun = Math.acos(clamp(dot(d, L.sun), -1, 1)) / D, facing = 0.5 + 0.5 * side;
      const a = Math.exp(-alt / 9), b = smooth((alt - 8) / 62); let R = lerp(P.mid[0], P.zen[0], b), G = lerp(P.mid[1], P.zen[1], b), B = lerp(P.mid[2], P.zen[2], b); R += (P.hor[0] - R) * a; G += (P.hor[1] - G) * a; B += (P.hor[2] - B) * a;
      const q = Math.exp(-alt / P.climb) * facing ** 3.2 * (0.55 + 0.45 * Math.exp(-(1 - side) * 5)), t = Math.exp(-(((alt - P.climb * 1.9) / (P.climb * 1.5)) ** 2)) * facing ** 1.6 * 0.8, belt = opp * 26 * Math.exp(-(((alt - 11) / 7) ** 2)) * (1 - facing) ** 1.5, hot = Math.exp(-toSun / 5) * 0.55 + Math.exp(-toSun / 17) * 0.16, h = hot * (0.35 + 0.65 * smooth((L.sunAlt + 5) / 6)) * (L.sunAlt < -5 ? 0 : 1);
      R += warm[0] * q + rose[0] * t + belt + h * lerp(230, 150, dayl); G += warm[1] * q + rose[1] * t + belt * 0.42 + h * lerp(104, 128, dayl); B += warm[2] * q + rose[2] * t + belt * 0.62 + h * lerp(34, 92, dayl);
      if (lamp) { const e = lamp * Math.exp(-alt / 7) * (0.6 + 0.4 * noise(x / g.w * 3, 5)); R += 34 * e; G += 22 * e; B += 11 * e; }
      // Clouds: thin ice veils on a flat ceiling far above, long bars low over the horizon.
      let c = 0; if (d[1] > 0.02) { const z = 1.4 / (d[1] + 0.46), e = (d[0] * cA + d[2] * sA) * z, n = (d[2] * cA - d[0] * sA) * z, p = e * 0.97 + n * 0.24 + wind, o = n * 0.97 - e * 0.24 + wind * 0.3, w = fbm(p * 0.33 + 4, o * 0.5, 2); c = smooth((fbm(p * 0.62 + w * 1.2, o * 1.8 + w * 1.3 + p * 0.2, 4) + 0.52 * cov - 0.2 + ragged) / 0.62) * smooth((d[1] - 0.03) / 0.16) * (0.25 + 0.75 * cov); }
      const az = Math.atan2(d[0], d[2]) + L.az * D, bar = smooth((fbm(az * 2.1 + wind * 0.12, alt * 0.42 + 3 + 0.5 * noise(az * 5, 2), 4) + 0.3 * cov - 0.12) / 0.4) * smooth((alt - 0.6) / 2.4) * smooth((17 - alt) / 9) * 0.8;
      c = clamp(c + bar); if (c > 0.004) {
        const near = Math.exp(-toSun / 34), edge = (c * (1 - c) * 2.6 + 0.35 * c), lit = low * edge * (0.25 + 1.5 * near) * (0.35 + 0.65 * facing); let mg = 0; if (moonK > 0.02) mg = moonK * Math.exp(-Math.acos(clamp(dot(d, L.moon), -1, 1)) / D / 9) * 46 * edge;
        const shade = 1 - 0.42 * c; R = R * shade + cloudFar[0] * c * 0.34 + lit * warm[0] * 0.5 + mg * 0.96; G = G * shade + cloudFar[1] * c * 0.34 + lit * (warm[1] * 0.4 + rose[1] * 0.4) + mg; B = B * shade + cloudFar[2] * c * 0.34 + lit * (warm[2] * 0.36 + rose[2] * 0.62) + mg * 1.06;
      }
      if (milky > 0.02 && alt > 1) {
        const sb = dot(d, gz); if (sb > -0.55 && sb < 0.55) { const l = Math.atan2(dot(d, gy), dot(d, gx)), ce = Math.exp(-((l / 0.62) ** 2)), wd = 0.1 + 0.075 * ce, body = Math.exp(-((sb / wd) ** 2)), base = 0.26 + 0.9 * Math.exp(-((l / 0.85) ** 2)) + 0.34 * Math.exp(-(((l - 1.4) / 0.45) ** 2)) + 0.26 * Math.exp(-(((l + 1.3) / 0.5) ** 2)), clump = 0.62 + 0.75 * fbm(l * 5.5, sb * 15, 4), rift = 1 - 0.8 * smooth((l + 0.45) / 0.4) * smooth((1.65 - l) / 0.5) * Math.exp(-(((sb - 0.018 - 0.05 * noise(l * 4.2, 6)) / (0.028 + 0.02 * ce)) ** 2)), e = milky * body * base * Math.max(0, clump) * rift * (1 - c) * smooth((alt - 1) / 16);
          R += e * (16 + 9 * ce); G += e * (17 + 4 * ce); B += e * (24 - 2 * ce); } }
      if (moonK > 0.01) { const m = Math.acos(clamp(dot(d, L.moon), -1, 1)) / D, e = moonK * (0.026 * halo * Math.exp(-(((m - 21.8) / 1.6) ** 2)) + 0.15 * Math.exp(-m / 3.4) + 0.05 * Math.exp(-m / 13) + 0.012 + 0.03 * Math.exp(-alt / 10)); R += moonC[0] * e; G += moonC[1] * e; B += moonC[2] * e; }
      // Ice in high cloud draws a faint ring, 22 degrees wide, around a high sun or a bright moon.
      if (dayl > 0.3) { const e = halo * dayl * smooth((L.sunAlt - 12) / 14), q = (toSun - 21.8) / 1.5, ring = e * (Math.exp(-q * q) + 0.5 * Math.exp(-Math.max(0, q) * 0.5) * (q > 0 ? 1 : 0)); R += 9 * ring + 5 * e * Math.exp(-((q + 0.7) ** 2)); G += 9.5 * ring; B += 10.5 * ring; }
      const s = calm(g, x, y); f[k] = R * s; f[k + 1] = G * s; f[k + 2] = B * s; f[k + 3] = c;
    }
    if (j % 14 === 13) yield;
  }
  // Below the horizon: water mirrors the sky, darker the closer it comes; on land it is simply dark.
  const last = (rows - 1) * gw * 4, deepK = L.sunAlt > -8 ? 1 : 0.8; for (let j = rows; j < gh; j++) { const q = j * CELL - g.hy, p = q / (g.h - g.hy), src = clamp((g.hy - q * 1.55) / CELL, 0, rows - 1.001), a = Math.floor(src), z = src - a; for (let i = 0; i < gw; i++) {
    const k = (j * gw + i) * 4; for (let c = 0; c < 3; c++) { const m = lerp(f[(a * gw + i) * 4 + c], f[((a + 1) * gw + i) * 4 + c], z); f[k + c] = sea ? m * (0.72 - 0.58 * p ** 0.7) * deepK * (1 + 0.2 * noise(i * CELL * 0.006 + j, Math.log(q + 4) * 7 + hours * 6)) + [0.2, 0.6, 1.6][c] * (1 - p) : f[last + i * 4 + c] * 0.5 * Math.exp(-q / 40); } } }
  yield;
  // Blow the grid up to pixels, with grain instead of steps.
  const W = g.w, H = g.h, pic = old && old.width === W && old.height === H ? old : canvas(W, H), ctx = pic.getContext('2d')!, img = ctx.createImageData(W, H), px = img.data, tile = grain();
  for (let y = 0; y < H; y++) {
    const j = (y / CELL) | 0, v = y >= g.hy && y < g.hy + CELL ? 1 : (y - j * CELL) / CELL, A = j * gw * 4, ty = (y & 127) << 7; let o = y * W * 4;
    for (let i = 0, x = 0; x < W; i++) { const a = A + i * 4, b = a + gw * 4; let R = lerp(f[a], f[b], v), G = lerp(f[a + 1], f[b + 1], v), B = lerp(f[a + 2], f[b + 2], v); const dR = (lerp(f[a + 4], f[b + 4], v) - R) / CELL, dG = (lerp(f[a + 5], f[b + 5], v) - G) / CELL, dB = (lerp(f[a + 6], f[b + 6], v) - B) / CELL;
      for (let e = Math.min(W, x + CELL); x < e; x++, o += 4) { const n = tile[ty | (x & 127)], m = tile[ty | ((x + 53) & 127)]; px[o] = R + n; px[o + 1] = G + m; px[o + 2] = B + 1 - n; px[o + 3] = 255; R += dR; G += dG; B += dB; } }
    if (y % 100 === 99) yield;
  }
  ctx.putImageData(img, 0, 0); return { at: ms, w: W, h: H, gw, gh, f, pic, look: L };
}
/** Colour and cloud of the finished air at a point. */
const airAt = (a: Air, x: number, y: number) => ((clamp(Math.round(y / CELL), 0, a.gh - 1) * a.gw + clamp(Math.round(x / CELL), 0, a.gw - 1)) * 4);

/* ───────────── moon ───────────── */
/** Dark seas and bright craters where they are on the real moon: east, north, size (degrees). */
const SEAS = [[-17, 34, 20, 0.95], [17, 28, 11, 1], [31, 9, 13, 1.05], [59, 17, 7.6, 1.1], [51, -5, 11, 0.8], [35, -15, 5.6, 0.8], [-16, -20, 11, 0.7], [-39, -24, 7, 0.95], [-55, 20, 18, 0.8], [-47, 3, 15, 0.8], [-56, 42, 10, 0.75], [-40, 12, 9, 0.6], [-24, -9, 8, 0.7], [-32, 8, 8, 0.7], [4, 14, 4.5, 0.6], [-9, 11, 5, 0.6], [1, 2, 3.4, 0.5], [-28, 57, 6, 0.6], [-6, 58, 6, 0.6], [16, 56, 6, 0.6], [30, 57, 5, 0.5], [52, -16, 6, 0.6], [-9, 52, 1.9, 1.1], [-68, -5, 3, 1.1]];
const RAYS = [[-11, -43, 2.4, 1], [-20, 10, 2.4, 0.75], [-38, 8, 1.6, 0.55], [-47, 24, 1.4, 0.9], [47, 16, 1.2, 0.5], [61, -9, 2.6, 0.35], [54, -32, 1.6, 0.4], [16, -11, 1.6, 0.25], [33, 46, 2, 0.25]];
let moonMap: { n: number; albedo: Float32Array; gx: Float32Array; gy: Float32Array } | null = null;
function lunar(n: number) {
  if (moonMap && moonMap.n === n) return moonMap; const albedo = new Float32Array(n * n), hgt = new Float32Array(n * n), gx = new Float32Array(n * n), gy = new Float32Array(n * n), seas = SEAS.map(s => ({ v: [cos(s[1] * D) * sin(s[0] * D), sin(s[1] * D), cos(s[1] * D) * cos(s[0] * D)] as V, r: s[2], k: s[3] })), rays = RAYS.map(s => ({ v: [cos(s[1] * D) * sin(s[0] * D), sin(s[1] * D), cos(s[1] * D) * cos(s[0] * D)] as V, r: s[2], k: s[3], lon: s[0], lat: s[1] })), r = rng('moon');
  const pits = Array.from({ length: 420 }, () => { const a = r() * TAU, q = Math.sqrt(r()); return [q * cos(a), q * sin(a), 0.012 + 0.05 * r() ** 4, 0.5 + 0.5 * r()]; });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 2 - 1, y = 1 - ((j + 0.5) / n) * 2, q = x * x + y * y; if (q > 1) continue; const p: V = [x, y, Math.sqrt(1 - q)], k = j * n + i; let sea = 0; const jag = 13 * fbm(x * 3.3 + 9, y * 3.3, 5), fine = fbm(x * 13, y * 13 + 4, 3); let far = 1;
    for (const s of seas) { const a = Math.acos(clamp(dot(p, s.v), -1, 1)) / D + jag * clamp(s.r / 11, 0.15); far *= 1 - 0.92 * s.k ** 2 * smooth((s.r * 1.2 - a) / (1.8 + s.r * 0.2)); } sea = 1 - far;
    let A = 0.86 + 0.16 * fine - sea * (0.37 + 0.2 * fbm(x * 4, y * 4 + 30, 4)); const south = smooth((-y - 0.35) / 0.5); A += 0.05 * south;
    for (const s of rays) { const a = Math.acos(clamp(dot(p, s.v), -1, 1)) / D, th = Math.atan2(y - s.v[1], x - s.v[0]); A += s.k * (0.3 * Math.exp(-((a / s.r) ** 2)) + 0.24 * Math.exp(-a / (s.r * 7)) * smooth((noise(th * 3.1 + s.lon, s.lat) + 0.1) / 0.5)); }
    albedo[k] = clamp(A, 0.2, 1.15); hgt[k] = (1 - sea * 0.8) * 0.018 * fbm(x * 9, y * 9 + 60, 4) - sea * 0.006;
  }
  for (const [cx, cy, rr, s] of pits) { const x0 = Math.max(0, Math.floor(((cx - rr * 1.5 + 1) / 2) * n)), x1 = Math.min(n - 1, Math.ceil(((cx + rr * 1.5 + 1) / 2) * n)), y0 = Math.max(0, Math.floor(((1 - cy - rr * 1.5) / 2) * n)), y1 = Math.min(n - 1, Math.ceil(((1 - cy + rr * 1.5) / 2) * n)); for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const k = j * n + i, dx = ((i + 0.5) / n) * 2 - 1 - cx, dy = 1 - ((j + 0.5) / n) * 2 - cy, sq = Math.sqrt(Math.max(0.12, 1 - cx * cx - cy * cy)), e = Math.hypot(dx, dy) / rr / Math.sqrt(sq), rough = albedo[k] > 0.7 ? 1 : 0.35; hgt[k] += rr * s * rough * (e < 1 ? 0.2 * (e * e - 0.8) : 0.2 * 0.2 * Math.exp(-(e - 1) * 7)); albedo[k] += rough * 0.05 * Math.exp(-(((e - 1) / 0.25) ** 2)); } }
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i, q = Math.hypot(((i + 0.5) / n) * 2 - 1, 1 - ((j + 0.5) / n) * 2), e = (smooth((1 - 3 / n - q) / 0.05) * n) / 4; gx[k] = (hgt[k + 1] - hgt[k - 1]) * e; gy[k] = (hgt[k - n] - hgt[k + n]) * e; }
  return (moonMap = { n, albedo, gx, gy });
}
/** The moon lit from `light` (moon's own axes: right = its east, up = its north, towards us), as light to add to the sky. */
export function drawMoon(c: HTMLCanvasElement, n: number, light: V, shine: number) {
  c.width = c.height = n; const M = lunar(n), ctx = c.getContext('2d')!, img = ctx.createImageData(n, n), px = img.data, soft = 1.6 / (n / 2), thin = 1 + 2.4 * clamp(-light[2]) ** 1.5; // a young moon is a bright sliver to the eye
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 2 - 1, y = 1 - ((j + 0.5) / n) * 2, q = Math.hypot(x, y); if (q >= 1) continue; const k = j * n + i, z = Math.sqrt(1 - q * q), A = M.albedo[k], edge = clamp((1 - q) / soft);
    let nx = x - M.gx[k] * 0.8, ny = y - M.gy[k] * 0.8, nz = z; const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l; const g0 = x * light[0] + y * light[1] + z * light[2], mu = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]) * smooth((g0 + 0.05) / 0.16), v = (0.62 * ((2 * mu) / (mu + z + 0.08)) + 0.4 * mu) * A * thin;
    const s = 1 - Math.exp(-v * 0.62 - v * v * 0.42), e = shine * A * A * (0.62 + 0.38 * z) * smooth((0.25 - g0) / 0.5), o = k * 4; px[o] = 236 * s + 15 * e; px[o + 1] = 230 * s + 18 * e; px[o + 2] = 216 * s + 25 * e; px[o + 3] = 255 * edge;
  }
  ctx.putImageData(img, 0, 0);
}

/* ───────────── horizons ───────────── */
/** Silhouettes are vector paths in design pixels: x runs 0..WIDE (wider than the screen, the view pans over it), y = 0 is the horizon, up is negative. */
const WIDE = 1480 * 1.24, MID = WIDE / 2, DEEP = 430;
interface Lamp { x: number; y: number; r: number; kind: 'lamp' | 'beacon' | 'light' | 'far'; ph: number }
interface Layer { /** highest point */ top: number; /** where it stands in water; null = it lies in front of the water */ base: number | null; /** how much horizon haze lies over it */ haze: number; mist: number; body: Path2D; strokes: [Path2D, number][]; detail: Path2D; etch: number; /** lit windows: path, colour, 0 evening, 1 late, 2 all night */ lit: [Path2D, V, number][] }
interface Scene { layers: Layer[]; sea: boolean; lamps: Lamp[]; flies: number; town: number; boat: ((p: Path2D) => Lamp[]) | null; birds: number }
type R = () => number;
const layer = (top: number, base: number | null, haze: number, mist = 0, etch = 0.35): Layer => ({ top, base, haze, mist, body: new Path2D(), strokes: [], detail: new Path2D(), etch, lit: [] });
const between = (r: R, a: number, b: number) => a + (b - a) * r();
/** Adds a closed shape, always wound the same way so overlapping shapes never cut holes. */
function shape(p: Path2D, pts: number[]) { let a = 0; const n = pts.length; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n; a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1]; } if (a >= 0) { p.moveTo(pts[0], pts[1]); for (let i = 2; i < n; i += 2) p.lineTo(pts[i], pts[i + 1]); } else { p.moveTo(pts[n - 2], pts[n - 1]); for (let i = n - 4; i >= 0; i -= 2) p.lineTo(pts[i], pts[i + 1]); } p.closePath(); }
const disc = (p: Path2D, x: number, y: number, r: number, ry = r) => { p.moveTo(x + r, y); p.ellipse(x, y, r, ry, 0, 0, TAU); p.closePath(); };
/** A smooth line through points. */
function bend(pts: number[], n = 7): number[] { const o: number[] = [], m = pts.length / 2, P = (i: number, k: number) => pts[clamp(i, 0, m - 1) * 2 + k]; for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const t = j / n; for (const k of [0, 1]) { const a = P(i - 1, k), b = P(i, k), c = P(i + 1, k), d = P(i + 2, k); o.push(b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))); } } o.push(pts[pts.length - 2], pts[pts.length - 1]); return o; }
const line = (p: Path2D, ...pts: number[]) => { p.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]); };
/** Low where the clock sits, free to rise at the sides. */
const aside = (x: number) => smooth((Math.abs(x - MID) - 300) / 330);
function ridge(l: Layer, y: (x: number) => number, step = 5) { const pts: number[] = [0, DEEP]; for (let x = 0; x <= WIDE + step; x += step) pts.push(x, y(x)); pts.push(WIDE + step, DEEP); shape(l.body, pts); return y; }

function pine(p: Path2D, x: number, y: number, H: number, r: R) {
  const n = Math.max(5, Math.round(H / 11)), w = H * between(r, 0.15, 0.2) * lerp(1.9, 1, clamp(H / 110)), L: number[] = [], Rr: number[] = []; for (const s of [L, Rr]) for (let i = 1; i <= n; i++) { const k = (i / n) ** 0.85 * w * between(r, 0.72, 1.12), yy = y - H + (H * 0.93 * i) / n; s.push(k * 0.34, yy - (H / n) * 0.5, k, yy + (H / n) * between(r, 0.05, 0.4), k * 0.5, yy); }
  const pts = [x, y - H - 2]; for (let i = 0; i < Rr.length; i += 2) pts.push(x + Rr[i], Rr[i + 1]); pts.push(x + H * 0.014, y - H * 0.05, x + H * 0.014, y + 6, x - H * 0.014, y + 6, x - H * 0.014, y - H * 0.05); for (let i = L.length - 2; i >= 0; i -= 2) pts.push(x - L[i], L[i + 1]); shape(p, pts);
}
/** A broad-leaved tree: branches as strokes, crowns as many small leaves. */
function tree(l: Layer, x: number, y: number, H: number, r: R, lean = 0) {
  const wood = new Path2D(), twig = new Path2D(); l.strokes.push([twig, 1.1]); const go = (x: number, y: number, a: number, len: number, w: number, d: number) => {
    const X = x + cos(a) * len, Y = y + sin(a) * len, nx = -sin(a), ny = cos(a), v = w * 0.68; if (w > 1.6) shape(wood, [x + nx * w, y + ny * w, X + nx * v, Y + ny * v, X - nx * v, Y - ny * v, x - nx * w, y - ny * w]); else line(twig, x, y, X, Y);
    if (d < 3) for (let i = 0, n = d ? 7 : 15; i < n; i++) { const q = Math.sqrt(-2 * Math.log(1 - r() * 0.98)) * H * 0.036, b = r() * TAU, s = H * between(r, 0.006, 0.015); disc(wood, X + cos(b) * q * 1.25, Y + sin(b) * q * 0.85, s * 1.35, s); }
    if (d) for (let i = 0, n = d > 3 ? 3 : r() < 0.6 ? 3 : 2; i < n; i++) go(X, Y, a + (i - (n - 1) / 2) * between(r, 0.42, 0.74) + (r() - 0.5) * 0.28 - (a + Math.PI / 2) * 0.1, len * between(r, 0.66, 0.82), v, d - 1);
  };
  go(x, y + 4, -Math.PI / 2 + lean, H * 0.25, H * 0.021, 5); l.body.addPath(wood);
}
function palm(l: Layer, x: number, y: number, H: number, lean: number, r: R, leaf: Path2D, rib: Path2D) {
  const X = x + lean, Y = y - H, cx = x + lean * 0.12, cy = y - H * 0.55, w = H * 0.017 + 1.2, A: number[] = [], B: number[] = []; for (let i = 0; i <= 18; i++) { const t = i / 18, q = 1 - t, px = q * q * x + 2 * q * t * cx + t * t * X, py = q * q * y + 2 * q * t * cy + t * t * Y, k = w * (1 - 0.48 * t) * (1 + (i % 2 ? 0.07 : -0.04)) + w * 0.8 * Math.exp(-t * 16); A.push(px + k, py); B.unshift(px - k, py); } const flip: number[] = []; for (let i = 0; i < B.length; i += 2) flip.push(B[i], B[i + 1]); shape(l.body, [...A, ...flip]);
  const n = 11 + ((r() * 3) | 0), size = H * between(r, 0.34, 0.39) + 22; for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + ((i + 0.5) / n - 0.5) * 4.4 + (r() - 0.5) * 0.34, len = size * between(r, 0.84, 1.12), fall = len * between(r, 0.3, 0.72) * (0.22 + 0.78 * Math.abs(cos(a))), pt = (t: number) => [X + cos(a) * len * t * (1 - 0.12 * t), Y + sin(a) * len * t * (1 - 0.2 * t) + fall * t ** 2.2];
    let [ax, ay] = pt(0); rib.moveTo(ax, ay); const N = Math.round(size / 3.1); for (let k = 1; k <= N; k++) { const t = k / N, [bx, by] = pt(t), dx = bx - ax, dy = by - ay, m = Math.hypot(dx, dy) || 1; rib.lineTo(bx, by); if (t > 0.13) for (const s of [-1, 1]) { const g = lerp(0.95, 0.42, t), below = (s * dx) / m, ll = size * 0.17 * sin(Math.PI * (t * 0.78 + 0.17)) * between(r, 0.7, 1.12) * (1 + 0.3 * below), ux = (dx * cos(g) - s * dy * sin(g)) / m, uy = (dy * cos(g) + s * dx * sin(g)) / m; leaf.moveTo(bx, by); leaf.quadraticCurveTo(bx + ux * ll * 0.6, by + uy * ll * 0.6, bx + ux * ll * 0.9, by + uy * ll * 0.9 + ll * 0.4); } ax = bx; ay = by; }
  }
  for (let i = 0; i < 6; i++) disc(l.body, X + between(r, -0.024, 0.024) * H, Y + between(r, 0.004, 0.03) * H, 0.0125 * H);
}
function palms(l: Layer, r: R, list: [number, number, number, number][]) { for (const [x, y, H, lean] of list) { const leaf = new Path2D(), rib = new Path2D(), k = clamp(H / 300, 0.35, 1.2); l.strokes.push([leaf, 0.35 + 1.15 * k], [rib, 0.6 + 1.5 * k]); palm(l, x, y, H, lean, r, leaf, rib); } }
function grass(l: Layer, r: R, x0: number, x1: number, y: (x: number) => number, H: number, n: number) { const p = new Path2D(); l.strokes.push([p, 1.1]); for (let i = 0; i < n; ) { const c = between(r, x0, x1), k = 5 + ((r() * 12) | 0), big = between(r, 0.35, 1); for (let j = 0; j < k; j++, i++) { const q = r() + r() - 1, x = c + q * H * 0.5, h = H * big * between(r, 0.55, 1) * (1 - 0.4 * Math.abs(q)), b = (q * 0.7 + (r() - 0.4) * 0.4) * h; p.moveTo(x, y(x) + 3); p.quadraticCurveTo(x + b * 0.15, y(x) - h * 0.6, x + b, y(x) - h); } } }
function house(l: Layer, lamps: Lamp[], x: number, y: number, s: number) { shape(l.body, [x - 17 * s, y + 8, x - 17 * s, y - 13 * s, x - 21 * s, y - 12 * s, x - 11 * s, y - 27 * s, x + 14 * s, y - 27 * s, x + 23 * s, y - 12 * s, x + 18 * s, y - 13 * s, x + 18 * s, y + 8]); l.body.rect(x + 6 * s, y - 34 * s, 4.5 * s, 12 * s); const w = new Path2D(); w.rect(x - 9 * s, y - 10 * s, 5 * s, 5.5 * s); w.rect(x + 5 * s, y - 10 * s, 5 * s, 5.5 * s); l.lit.push([w, [255, 186, 104], 1]); lamps.push({ x: x - 6.5 * s, y: y - 7 * s, r: 24 * s, kind: 'lamp', ph: 1 }, { x: x + 7.5 * s, y: y - 7 * s, r: 24 * s, kind: 'lamp', ph: 2.4 }); }

const SCENES: Record<string, (r: R, feast: boolean) => Scene> = {
  hills(r) {
    const a = r() * 99, L1 = layer(210, null, 0.6, 0.55), L2 = layer(170, null, 0.36, 0.42), L3 = layer(150, null, 0.15, 0.2), L4 = layer(400, null, 0.02), lamps: Lamp[] = [], side = r() < 0.5 ? 1 : -1;
    ridge(L1, x => -58 - 62 * (fbm(x / 330 + a, 1, 4) + 0.35) - 70 * aside(x)); const y2 = ridge(L2, x => -30 - 56 * (fbm(x / 250 + a, 7, 4) + 0.3) - 34 * aside(x)), y3 = ridge(L3, x => 14 - 34 * (fbm(x / 300 + a, 13, 3) + 0.3) - 22 * aside(x)), y4 = ridge(L4, x => 96 - 26 * fbm(x / 380 + a, 21, 3) - 46 * smooth((side * (x - MID) - 250) / 420));
    for (let i = 0; i < 90; i++) { const x = r() * WIDE; if (noise(x / 130 + a, 40) > 0) disc(L2.body, x, y2(x) - 1, between(r, 2, 5), between(r, 3, 6)); }
    for (let i = 0; i < 46; i++) { const x = r() * WIDE; if (noise(x / 170 + a, 50) > -0.05) { if (r() < 0.35) pine(L3.body, x, y3(x) + 4, between(r, 22, 46), r); else { const h = between(r, 12, 26); L3.body.rect(x - 1, y3(x) - h * 0.5, 2, h * 0.6); for (let k = 0; k < 7; k++) disc(L3.body, x + (r() - 0.5) * h * 0.9, y3(x) - h * between(r, 0.5, 1.05), h * between(r, 0.18, 0.32)); } } }
    const hx = MID - side * between(r, 360, 470); house(L3, lamps, hx, y3(hx) + 2, 1); const tx = MID + side * between(r, 500, 560); tree(L4, tx, y4(tx), 330, r, -side * 0.06); grass(L4, r, 0, WIDE, y4, 22, 900);
    return { layers: [L1, L2, L3, L4], sea: false, lamps, flies: 1, town: 0, boat: null, birds: 1 };
  },
  palms(r) {
    const a = r() * 99, L1 = layer(110, 0, 0.52, 0.4), L2 = layer(470, null, 0.02), lamps: Lamp[] = [], side = r() < 0.5 ? 1 : -1;
    ridge(L1, x => 3 - 84 * Math.max(0, smooth((side * (x - MID) + 60) / 760) * (0.72 + 0.5 * fbm(x / 170 + a, 3, 4)))); for (let i = 0; i < 9; i++) lamps.push({ x: MID + side * between(r, 330, 850), y: -between(r, 3, 12), r: 5, kind: 'far', ph: r() * 9 });
    const y = ridge(L2, x => 118 - 74 * smooth((-side * (x - MID) - 60) / 660) - 16 * smooth((side * (x - MID) - 500) / 300) + 7 * fbm(x / 120 + a, 5, 3)), X = (d: number) => MID - side * d, P = (d: number, H: number, lean: number): [number, number, number, number] => [X(d), y(X(d)) + 6, H, side * lean];
    palms(L2, r, [P(470 + r() * 30, 306, 66), P(560 + r() * 30, 392, 26), P(676 + r() * 40, 300, -50), P(800, 366, 22), P(-640 - r() * 40, 250, -76)]); grass(L2, r, 0, WIDE, y, 12, 1100);
    const bx = X(345), by = y(bx) + 1; shape(L2.body, [bx - 62, by - 17, bx - 40, by - 5, bx, by, bx + 42, by - 6, bx + 66, by - 22, bx + 46, by + 8, bx - 42, by + 8]); line(L2.detail, bx - 60, by - 15, bx - 38, by - 5, bx, by - 1, bx + 42, by - 7, bx + 64, by - 20); const oar = new Path2D(); line(oar, bx - 20, by - 2, bx + 30, by - 34); L2.strokes.push([oar, 1.8]);
    return { layers: [L1, L2], sea: true, lamps, flies: 0, town: 0, boat: null, birds: 1 };
  },
  temple(r, feast) {
    const a = r() * 99, L1 = layer(120, 25, 0.5, 0.4), L2 = layer(330, 25, 0.17, 0.12, 0.3), L3 = layer(430, 25, 0.05, 0, 0.34), L4 = layer(40, null, 0.03, 0, 0.5), lamps: Lamp[] = [], side = r() < 0.5 ? 1 : -1;
    ridge(L1, x => -14 - 34 * (fbm(x / 260 + a, 4, 4) + 0.3) - 26 * aside(x));
    // Far off: a smaller tower, the domed shrine and trees behind the wall.
    ridge(L2, x => -9 - 11 * (fbm(x / 46 + a, 9, 3) + 0.4) - 9 * aside(x)); tower(L2, MID - side * between(r, 540, 580), -8, 118, 168, 5, null); shrine(L2, MID + side * 668, -10, 1.25); palms(L2, r, [[MID - side * 405, -6, 118, side * 14], [MID - side * 452, -6, 146, -side * 12], [MID + side * 262, -6, 92, -side * 10], [MID + side * 760, -6, 130, side * 10]]);
    const gx = MID + side * between(r, 448, 470); wall(L3, 0, WIDE, -30, feast ? lamps : null, r); tower(L3, gx, 2, 236, 372, 7, lamps); const mast = new Path2D(); line(mast, gx - side * 215, 0, gx - side * 215, -150); L3.strokes.push([mast, 2.6]); shape(L3.body, [gx - side * 215 - 2, -150, gx - side * 215 - side * 26, -146, gx - side * 215 - side * 24, -134, gx - side * 215 - 2, -137]); palms(L3, r, [[gx + side * 192, 2, 262, side * 30], [gx + side * 246, 2, 206, side * 16], [gx - side * 262, 2, 150, -side * 20]]);
    // Steps down to the temple tank.
    for (let i = 0; i < 4; i++) { L4.body.rect(-5, 1 + i * 6, WIDE + 10, 7); line(L4.detail, 0, 2 + i * 6, WIDE, 2 + i * 6); } const nl = feast ? 34 : 9; for (let i = 0; i < nl; i++) lamps.push({ x: ((i + 0.5 + (r() - 0.5) * 0.4) / nl) * WIDE, y: feast ? 2 + (i % 3) * 7 : -1, r: 13, kind: 'lamp', ph: r() * 9 });
    return { layers: [L1, L2, L3, L4], sea: true, lamps, flies: 0, town: 0.12, boat: null, birds: 1.4 };
  },
  city(r) {
    const L1 = layer(250, 9, 0.55, 0.4), L2 = layer(330, 9, 0.28, 0.16), L3 = layer(330, 9, 0.08), lamps: Lamp[] = [], top = (x: number, lo: number, hi: number) => lerp(lo, hi, aside(x) * (0.55 + 0.45 * noise(x / 210, 3)));
    const row = (l: Layer, lo: number, hi: number, w0: number, w1: number, cell: number, share: number, gap: number) => {
      const lit = [0, 1, 2].map(k => [new Path2D(), new Path2D()].map((p, c) => { l.lit.push([p, c ? [206, 224, 255] : [255, 188, 108], k]); return p; }));
      for (let x = -20 + r() * 20; x < WIDE; ) { const w = between(r, w0, w1), h = Math.max(lo * 0.5, top(x + w / 2, lo, hi) * between(r, 0.6, 1.12)), kind = r(), c = x + w / 2; l.body.rect(x, -h, w, h + DEEP);
        if (kind < 0.2 && h > lo) { l.body.rect(x + w * 0.2, -h - h * 0.12, w * 0.6, h * 0.14); line(l.detail, x, -h, x + w, -h); } else if (kind < 0.32) shape(l.body, [x, -h + 1, x + w, -h + 1, x + w, -h - w * 0.35]); else if (kind < 0.42 && h > lo * 1.4) { shape(l.body, [x + w * 0.2, -h + 1, c, -h - w * 0.9, x + w * 0.8, -h + 1]); l.body.rect(c - 0.8, -h - w * 1.5, 1.6, w); } else if (kind < 0.62) { l.body.rect(x + w * 0.3, -h - 6, w * 0.22, 7); l.body.rect(x + w * 0.62, -h - 11, 1.2, 12); } else if (kind < 0.72) { l.body.rect(x + w * 0.25, -h - 7, 1.2, 8); l.body.rect(x + w * 0.5, -h - 7, 1.2, 8); shape(l.body, [x + w * 0.2, -h - 5, x + w * 0.2, -h - 14, x + w * 0.37, -h - 18, x + w * 0.56, -h - 14, x + w * 0.56, -h - 5]); }
        const slab = r() < 0.2, cold = r() < 0.18; for (let yy = -h + cell * 1.4; yy < -4; yy += cell * 1.25) for (let xx = x + cell * 0.7; xx < x + w - cell; xx += cell) if (r() < share * (slab ? 1.6 : 1)) lit[r() < 0.5 ? 0 : r() < 0.62 ? 1 : 2][cold || r() < 0.08 ? 1 : 0].rect(xx, yy, cell * (slab ? 0.86 : 0.46), cell * 0.55); x += w + (r() < gap ? between(r, 2, 16) : 0); }
    };
    row(L1, 46, 178, 20, 52, 5, 0.2, 0.2); row(L2, 40, 262, 26, 64, 6, 0.25, 0.3); row(L3, 17, 92, 30, 86, 7, 0.24, 0.35);
    const s = r() < 0.5 ? 1 : -1, tx = MID + s * between(r, 480, 540), m = L2.body; shape(m, [tx - 20, 0, tx - 14, -196, tx + 14, -196, tx + 20, 0]); disc(m, tx, -204, 27, 10); m.rect(tx - 19, -216, 38, 9); shape(m, [tx - 9, -214, tx - 2, -318, tx + 2, -318, tx + 9, -214]); line(L2.detail, tx - 26, -204, tx + 26, -204, tx + 18, -209, tx - 18, -209); lamps.push({ x: tx, y: -318, r: 12, kind: 'beacon', ph: 0 }, { x: tx, y: -262, r: 8, kind: 'beacon', ph: 0 }, { x: tx, y: -205, r: 34, kind: 'lamp', ph: 3 });
    const cx = MID - s * between(r, 500, 620), crane = new Path2D(); line(crane, cx, 0, cx, -236, cx + 92, -232); line(crane, cx - 34, -233, cx, -236, cx, -254, cx + 80, -233); line(crane, cx, -254, cx - 32, -234); line(crane, cx + 62, -233, cx + 62, -196); L2.strokes.push([crane, 1.7]); lamps.push({ x: cx, y: -255, r: 9, kind: 'beacon', ph: 0.5 });
    for (let i = 0; i < 26; i++) lamps.push({ x: ((i + 0.5) / 26) * WIDE, y: 5, r: 9, kind: 'lamp', ph: r() * 9 }); L3.body.rect(-5, 0, WIDE + 10, 9);
    return { layers: [L1, L2, L3], sea: true, lamps, flies: 0, town: 1, boat: null, birds: 0.6 };
  },
  coast(r) {
    const a = r() * 99, L1 = layer(90, 0, 0.55, 0.4), L2 = layer(330, 24, 0.06, 0.05, 0.4), L3 = layer(20, null, 0.01), lamps: Lamp[] = [], s = r() < 0.5 ? 1 : -1, X = (d: number) => MID + s * d;
    ridge(L1, x => 4 - 62 * smooth((-s * (x - MID) - 130) / 620) * (0.8 + 0.4 * fbm(x / 120 + a, 2, 4)));
    const y = (x: number) => { const d = s * (x - MID), k = d - 318 + 16 * noise(x / 17 + a, 4) + 9 * noise(x / 6, a); return 40 - 62 * smooth(k / 46) - 26 * smooth((k - 40) / 60) - 24 * smooth((k - 110) / 330) + (5 * fbm(x / 26 + a, 6, 4) + 3 * noise(x / 9 + a, 2)) * smooth(k / 40); }; ridge(L2, y, 2.5);
    // Rocks off the point, and strata in the cliff.
    for (let i = 0; i < 9; i++) { const c = X(between(r, 190, 322)), h = between(r, 4, 17), w = h * between(r, 1.2, 2.4), pts = [c - w * 1.2, 34]; for (let q = 0; q <= 8; q++) { const t = q / 8; pts.push(c + (t * 2 - 1) * w, 23 - h * Math.max(0, 1 - Math.abs(t * 2 - 1 + 0.25)) ** 0.7 * between(r, 0.65, 1.05)); } pts.push(c + w * 1.2, 34); shape(L2.body, pts); }
    for (let i = 0; i < 26; i++) { const d = between(r, 345, 420), y0 = between(r, -30, 16), x = X(d); if (y(x) < y0 - 6) line(L2.detail, x, y0, x + s * between(r, 6, 22), y0 + between(r, -2, 1.5)); }
    const lx = X(490), ly = y(lx) + 3, T = 168; shape(L2.body, [lx - 17, ly, lx - 10.5, ly - T, lx + 10.5, ly - T, lx + 17, ly]); L2.body.rect(lx - 16, ly - T - 4, 32, 5); L2.body.rect(lx - 8, ly - T - 8, 16, 5); L2.body.rect(lx - 8, ly - T - 27, 1.6, 22); L2.body.rect(lx + 6.4, ly - T - 27, 1.6, 22); L2.body.rect(lx - 0.8, ly - T - 27, 1.6, 22); shape(L2.body, [lx - 11, ly - T - 26, lx - 7, ly - T - 34, lx, ly - T - 39, lx + 7, ly - T - 34, lx + 11, ly - T - 26]); L2.body.rect(lx - 0.9, ly - T - 50, 1.8, 12); const rail = new Path2D(); line(rail, lx - 15.5, ly - T - 4, lx - 15.5, ly - T - 14, lx + 15.5, ly - T - 14, lx + 15.5, ly - T - 4); L2.strokes.push([rail, 1.1]);
    for (const k of [0.2, 0.5, 0.8]) { const w = lerp(17, 10.5, k) - 0.6, w2 = lerp(17, 10.5, k + 0.13) - 0.6; shape(L2.detail, [lx - w, ly - T * k, lx - w2, ly - T * (k + 0.13), lx + w2, ly - T * (k + 0.13), lx + w, ly - T * k]); }
    house(L2, lamps, X(562), y(X(562)) + 2, 1.1); const fence = new Path2D(); for (let d = 600; d < 900; d += 17) { const x = X(d); line(fence, x, y(x) + 2, x, y(x) - 9); } line(fence, ...Array.from({ length: 19 }, (_, i) => X(600 + i * 17)).flatMap(x => [x, y(x) - 7])); L2.strokes.push([fence, 1.2]); grass(L2, r, Math.min(X(400), X(930)), Math.max(X(400), X(930)), y, 13, 420);
    lamps.push({ x: lx, y: ly - T - 17, r: 46, kind: 'light', ph: 0 }); const y3 = ridge(L3, x => 176 - 70 * smooth((-s * (x - MID) - 330) / 420) + 6 * fbm(x / 60 + a, 8, 3)); grass(L3, r, 0, WIDE, y3, 40, 700);
    return { layers: [L1, L2, L3], sea: true, lamps, flies: 0, town: 0, boat: null, birds: 1.5 };
  },
  boat(r) {
    const a = r() * 99, L1 = layer(80, 0, 0.55, 0.4), s = r() < 0.5 ? 1 : -1, lamps: Lamp[] = [], dhow = r() < 0.55; ridge(L1, x => 4 - 46 * smooth((s * (x - MID) - 180) / 420) * (0.7 + 0.5 * fbm(x / 140 + a, 2, 4)) - 20 * smooth((-s * (x - MID) - 560) / 160) * (0.8 + 0.4 * fbm(x / 60 + a, 5, 3))); for (let i = 0; i < 12; i++) lamps.push({ x: MID + s * between(r, 380, 900), y: -between(r, 1, 9), r: 5, kind: 'far', ph: r() * 9 });
    return { layers: [L1], sea: true, lamps, flies: 0, town: 0, birds: 1.2, boat: dhow
      ? p => { shape(p, [...bend([-60, -13, -34, -4, 4, -2, 42, -7, 72, -23]), ...bend([66, -8, 52, 4, 30, 9, -36, 9, -52, 2, -60, -13])]); shape(p, bend([-47, -8, -46, -20, -36, -23, -28, -19, -27, -6], 4)); shape(p, [1, 0, 3.4, -122, 5, -122, 5.2, 0]); shape(p, [...bend([-54, -19, -34, -58, -4, -98, 46, -146]), ...bend([46, -146, 37, -104, 37, -62, 45, -22]), ...bend([45, -22, 8, -13, -54, -19])]); const rope = [45, -22, 60, -14, 60, -13, 45, -21]; shape(p, rope); return [{ x: -37, y: -15, r: 26, kind: 'lamp', ph: 0 }]; }
      : p => { shape(p, [...bend([-97, -38, -86, -19, -58, -7, 0, -2, 56, -7, 84, -19, 97, -38]), ...bend([97, -38, 90, -14, 62, 5, 20, 10, -20, 10, -62, 5, -90, -14, -97, -38])]); shape(p, bend([-34, -3, -31, -16, -18, -25, 4, -28, 24, -24, 33, -15, 35, -3], 5)); shape(p, [...bend([46, -4, 45, -20, 46, -34, 50, -39]), ...bend([52, -39, 57, -33, 57, -18, 55, -4])]); shape(p, bend([48, -33, 40, -26, 37, -31, 38, -34, 48, -37], 4)); disc(p, 51, -43, 4); shape(p, [28, 12, 72, -72, 74, -71, 30.4, 12]); shape(p, bend([39.5, -43.5, 46, -48, 51, -52, 56, -48, 62.5, -43.5], 4)); return [{ x: -84, y: -37, r: 30, kind: 'lamp', ph: 0 }]; } };
  },
  lake(r) {
    const a = r() * 99, L1 = layer(330, 3, 0.66, 0.42, 0.5), L2 = layer(90, 3, 0.3, 0.3), L3 = layer(430, null, 0.03), lamps: Lamp[] = [], s = r() < 0.5 ? 1 : -1;
    const peak = (x: number) => { let q = 0, A = 0.6, X = x / 270 + a; for (let i = 0; i < 6; i++) { q += A * (1 - 2 * Math.abs(noise(X, i * 7.3))); X *= 2.1; A *= 0.46; } return -lerp(56, 128, aside(x)) - q * lerp(48, 112, aside(x)); }; ridge(L1, peak, 3);
    // Snow in the gullies, on the side that faces the light.
    for (let x = 4; x < WIDE; x += 3.2) { const y = peak(x), high = smooth((-y - 78) / 90); if (r() > 0.22 + 0.78 * high) continue; const len = (9 + 60 * r() * high) * (0.5 + 0.5 * r()), k = peak(x + 6) > y ? 0.62 : -0.5; line(L1.detail, x, y + 2, x + k * len * 0.45 + between(r, -2, 2), y + len * 0.5, x + k * len * 0.8 + between(r, -3, 3), y + len); }
    for (let x = 0; x < WIDE; x += between(r, 4, 11)) pine(L2.body, x, 3, between(r, 13, 30) * (0.8 + 0.5 * noise(x / 90 + a, 3) + 0.35 * aside(x)), r); L2.body.rect(-5, -4, WIDE + 10, 8);
    const hx = MID - s * between(r, 380, 440); house(L2, lamps, hx, 0, 0.72); const jetty = new Path2D(); line(jetty, hx + s * 16, 5, hx + s * 62, 5); for (let k = 20; k < 62; k += 11) line(jetty, hx + s * k, 5, hx + s * k, 10); L2.strokes.push([jetty, 1.6]);
    const y3 = ridge(L3, x => 214 - 150 * smooth((s * (x - MID) - 300) / 330) - 104 * smooth((-s * (x - MID) - 520) / 300) + 7 * fbm(x / 70 + a, 6, 3)); for (const [d, h] of [[430, 190], [482, 292], [540, 372], [598, 300], [652, 398], [716, 330], [780, 280], [-610, 250], [-668, 330], [-730, 268], [-790, 300]]) { const x = MID + s * (d + between(r, -10, 10)); pine(L3.body, x, y3(x) + 8, h * between(r, 0.92, 1.06), r); } grass(L3, r, 0, WIDE, y3, 17, 380);
    return { layers: [L1, L2, L3], sea: true, lamps, flies: 1, town: 0, boat: null, birds: 0.8 };
  },
};
/** South Indian gateway tower: tapering storeys, each with its cornice and a row of little pavilions, a barrel roof with horned gables and pot finials. */
function tower(l: Layer, cx: number, y0: number, W: number, H: number, n: number, lamps: Lamp[] | null) {
  const b = l.body, d = l.detail, k = W / 236, plinth = H * 0.2, door = W * 0.12; let y = y0 - plinth, glow = new Path2D(); b.rect(cx - W / 2, y, W, plinth + 8); b.rect(cx - W * 0.53, y0 - plinth * 0.5, W * 1.06, 5 * k); b.rect(cx - W * 0.535, y - 1, W * 1.07, 7 * k); b.rect(cx - W * 0.54, y0 - 7 * k, W * 1.08, 14 * k);
  for (let i = -6; i <= 6; i++) if (Math.abs(i) > 1) { const x = cx + (i / 6.4) * W * 0.5; d.rect(x - 1.1 * k, y + 9 * k, 2.2 * k, plinth * 0.5 - 14 * k); d.rect(x - 1.1 * k, y0 - plinth * 0.5 + 8 * k, 2.2 * k, plinth * 0.5 - 17 * k); }
  shape(glow, [cx - door / 2, y0 + 2, cx - door / 2, y0 - plinth * 0.66, cx - door * 0.3, y0 - plinth * 0.78, cx + door * 0.3, y0 - plinth * 0.78, cx + door / 2, y0 - plinth * 0.66, cx + door / 2, y0 + 2]); l.lit.push([glow, [255, 170, 84], 2]); glow = new Path2D();
  const body = H * 0.62, sum = Array.from({ length: n }, (_, i) => 1 - i * 0.075).reduce((p, q) => p + q, 0); if (lamps) lamps.push({ x: cx, y: y0 - plinth * 0.4, r: 74 * k, kind: 'lamp', ph: 0.4 });
  for (let i = 0; i < n; i++) {
    const h = (body * (1 - i * 0.075)) / sum, t = i / (n - 1), w = W * lerp(0.88, 0.43, t ** 0.86), wall = h * 0.6, y1 = y - wall; b.rect(cx - w * 0.47, y1, w * 0.94, wall + 2); b.rect(cx - w * 0.5, y1 - h * 0.05, w, h * 0.12); b.rect(cx - w * 0.515, y1 + h * 0.02, w * 1.03, h * 0.05); d.rect(cx - w * 0.5, y1 - h * 0.05, w, h * 0.035);
    // figures standing on every ledge
    const m = Math.max(5, Math.round((w / (17 * k)) / 2) * 2 + 1); for (let j = 0; j < m; j++) { const c = (j + 0.5) / m - 0.5, x = cx + c * w * 0.97, s = (h * 0.4) * (j === 0 || j === m - 1 ? 1.12 : 0.92), q = (w / m) * 0.4; if (Math.abs(c) < 0.5 / m) continue; b.rect(x - q * 0.8, y1 - s * 0.55, q * 1.6, s * 0.6); disc(b, x, y1 - s * 0.55, q, s * 0.36); b.rect(x - 0.6 * k, y1 - s * 1.12, 1.2 * k, s * 0.3); d.rect(x - q * 0.3, y1 - s * 0.5, q * 0.6, s * 0.36); if (h * k > 9) { disc(d, x, y1 + wall * 0.34, 1.5 * k, 1.7 * k); d.rect(x - 1.3 * k, y1 + wall * 0.42, 2.6 * k, wall * 0.42); } }
    const g = W * 0.05 * (1 - t * 0.35), gh = h * 0.86; b.rect(cx - g * 1.5, y1 - h * 0.42, g * 3, h * 0.5); disc(b, cx, y1 - h * 0.4, g * 1.45, h * 0.22); shape(glow, [cx - g * 0.55, y1 + wall - 1, cx - g * 0.55, y1 + wall - gh * 0.62, cx, y1 + wall - gh * 0.76, cx + g * 0.55, y1 + wall - gh * 0.62, cx + g * 0.55, y1 + wall - 1]); if (lamps) lamps.push({ x: cx, y: y1 + wall - gh * 0.35, r: 20 * k, kind: 'lamp', ph: i * 1.7 }); y = y1 - h * 0.4 + 1;
  }
  l.lit.push([glow, [255, 190, 104], 2]);
  const w = W * 0.4, nh = H * 0.028, bh = H * 0.085; b.rect(cx - w * 0.42, y - nh, w * 0.84, nh + 6); y -= nh; b.rect(cx - w * 0.52, y - 2 * k, w * 1.04, 4 * k);
  const roof: number[] = []; for (let i = 0; i <= 20; i++) { const t = i / 20, a = t * Math.PI; roof.push(cx - cos(a) * w * (0.5 + 0.045 * sin(a * 2) ** 2), y - bh * Math.min(1, sin(a) * 1.9) - bh * 0.24 * Math.abs(cos(a)) ** 3); } shape(b, roof);
  for (const s of [-1, 1]) { const x = cx + s * w * 0.47; shape(b, [x - s * w * 0.1, y - bh * 0.7, x + s * w * 0.02, y - bh * 1.02, x + s * w * 0.105, y - bh * 1.72, x + s * w * 0.09, y - bh * 0.9, x + s * w * 0.075, y - bh * 0.3, x, y - 1]); disc(d, x - s * w * 0.02, y - bh * 0.48, w * 0.04, bh * 0.3); }
  for (let i = 0; i < 7; i++) line(d, cx + (i / 6 - 0.5) * w * 0.66, y - 3, cx + (i / 6 - 0.5) * w * 0.62, y - bh * 0.9);
  const pots = n > 5 ? 7 : 5; for (let i = 0; i < pots; i++) { const x = cx + (i / (pots - 1) - 0.5) * w * 0.7, q = H * 0.0088, py = y - bh * 1.0; b.rect(x - q * 0.6, py - q * 1.4, q * 1.2, q * 2.6); disc(b, x, py - q * 2.1, q, q * 1.1); disc(b, x, py - q * 3.5, q * 0.55); shape(b, [x - q * 0.4, py - q * 3.6, x, py - q * 6.6, x + q * 0.4, py - q * 3.6]); }
}
/** The sanctum: a stepped base under a round dome. */
function shrine(l: Layer, cx: number, y0: number, k: number) { let y = y0, w = 74 * k; for (let i = 0; i < 3; i++) { const h = 19 * k - i * 2; l.body.rect(cx - w / 2, y - h, w, h + 6); l.body.rect(cx - w * 0.54, y - h - 1, w * 1.08, 4 * k); for (let j = 0; j < 5; j++) disc(l.body, cx + (j / 4 - 0.5) * w * 0.92, y - h - 2, 5 * k, 6 * k); y -= h; w *= 0.78; } l.body.rect(cx - w * 0.36, y - 9 * k, w * 0.72, 12 * k); y -= 8 * k; const p: number[] = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; p.push(cx - cos(a) * w * 0.52 * (1 + 0.1 * sin(a * 2) ** 2), y - sin(a) ** 0.8 * 24 * k); } shape(l.body, p); disc(l.body, cx, y - 28 * k, 3.6 * k); shape(l.body, [cx - 1.4 * k, y - 29 * k, cx, y - 43 * k, cx + 1.4 * k, y - 29 * k]); }
/** Long compound wall with little domes, lamps along it on the night of lamps. */
function wall(l: Layer, x0: number, x1: number, y: number, lamps: Lamp[] | null, r: R) { l.body.rect(x0 - 5, y, x1 - x0 + 10, 60 - y); l.detail.rect(x0, y + 4, x1 - x0, 1.6); for (let x = x0 + 8; x < x1; x += 27) { disc(l.body, x, y, 5.4, 7); l.body.rect(x - 0.7, y - 11, 1.4, 7); if (lamps) lamps.push({ x: x + 13, y: y - 2, r: 13, kind: 'lamp', ph: r() * 9 }); } }

const CAST = Object.keys(SCENES);
/** Which horizon belongs to a date. The new one arrives at four in the morning; a week shows all of them once. */
export function sceneFor(d: Date): { id: string; day: number; next: number } {
  const local = +d - d.getTimezoneOffset() * 6e4 - 4 * 36e5, day = Math.floor(local / 864e5), week = Math.floor(day / CAST.length), mixed = (w: number) => { const r = rng(w * 7919 + 5), a = [...CAST]; for (let i = a.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const a = mixed(week), last = mixed(week - 1).at(-1); if (a[0] === last) [a[0], a[1]] = [a[1], a[0]]; return { id: a[day - week * CAST.length], day, next: 864e5 - (local - day * 864e5) };
}

/* ───────────── the display ───────────── */
interface Plate { l: Layer; c: HTMLCanvasElement; /** css px of its top edge, width and height */ y: number; w: number; h: number }
type Box = [number, number, number, number];
/** Something quick that needs real frames for a moment. Times in ms. */
interface Act { from: number; to: number; gap: number; /** the part of the screen it touches t seconds in: left, top, right, bottom */ box(t: number): Box; draw(c: CanvasRenderingContext2D, t: number): void }
const SWAY = 0.09, sprites = new Map<string, HTMLCanvasElement>();
/** Soft round light. `core` = how much of it is solid. */
function glow(rgb: ArrayLike<number>, core = 0.06): HTMLCanvasElement { const k = `${rgb[0]},${rgb[1]},${rgb[2]},${core}`, hit = sprites.get(k); if (hit) return hit; const c = canvas(64, 64), x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, css(lerp3(rgb, [255, 255, 255], 0.7))); g.addColorStop(core, css(lerp3(rgb, [255, 255, 255], 0.55))); g.addColorStop(core * 2 + 0.03, css(rgb, 0.42)); g.addColorStop(0.42, css(rgb, 0.1)); g.addColorStop(0.72, css(rgb, 0.025)); g.addColorStop(1, css(rgb, 0)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); sprites.set(k, c); return c; }
/** Small round star. */
function pin(rgb: ArrayLike<number>): HTMLCanvasElement { const k = `.${rgb[0]},${rgb[1]},${rgb[2]}`, hit = sprites.get(k); if (hit) return hit; const c = canvas(16, 16), x = c.getContext('2d')!, g = x.createRadialGradient(8, 8, 0, 8, 8, 8); g.addColorStop(0.55, css(rgb)); g.addColorStop(1, css(rgb, 0)); x.fillStyle = g; x.fillRect(0, 0, 16, 16); sprites.set(k, c); return c; }
const WARM: V = [255, 158, 72], RED: V = [255, 52, 40], WHITE: V = [226, 236, 255], FLY: V = [206, 255, 96];
const still = () => store.s.reduceMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

export class Sky {
  private box = document.createElement('div'); private base = document.createElement('canvas'); private fx = document.createElement('canvas'); private c: CanvasRenderingContext2D; private fc: CanvasRenderingContext2D;
  private on = false; private timer = 0; private raf = 0; private cue = 0; private gone = 0; private seen = false; private watch: ResizeObserver | null = null;
  private g: Geo | null = null; private dpr = 1; private place: Place; private sceneKey = ''; private scene: Scene | null = null; private plates: Plate[] = []; private hull: Path2D | null = null; private hullLamps: Lamp[] = [];
  private air: Air | null = null; private spare: HTMLCanvasElement | null = null; private job: Generator<void, Air> | null = null; private hurry = true;
  private moon = document.createElement('canvas'); private moonKey = ''; private veil = document.createElement('canvas'); private acts: Act[] = []; private last = 0; private dirty: Box | null = null;

  constructor(host: HTMLElement, private now: () => Date = () => new Date()) {
    this.box.className = 'sky'; this.box.setAttribute('aria-hidden', 'true'); this.box.style.cssText = 'position:absolute;inset:-8px;overflow:hidden;pointer-events:none;background:#000;opacity:0;transition:opacity 2.4s ease;display:none';
    for (const c of [this.base, this.fx]) { c.width = c.height = 1; c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; this.box.append(c); } this.fx.style.display = 'none'; host.append(this.box);
    this.c = this.base.getContext('2d', { alpha: false })!; this.fc = this.fx.getContext('2d')!; this.place = here(this.now()); document.addEventListener('visibilitychange', this.wake);
    if (typeof ResizeObserver === 'function') { this.watch = new ResizeObserver(() => { if (this.on) this.wake(); }); this.watch.observe(this.box); }
  }
  /** Fades the sky in or out. While off it holds no timers and no pictures. */
  setOn(on: boolean) {
    if (on === this.on) return; this.on = on; clearTimeout(this.gone);
    if (on) { this.box.style.display = 'block'; this.place = here(this.now()); this.wake(); return; }
    this.halt(); this.seen = false; this.box.style.opacity = '0'; this.gone = window.setTimeout(() => this.free(), 2600);
  }
  destroy() { this.on = false; this.halt(); clearTimeout(this.gone); this.free(); this.watch?.disconnect(); document.removeEventListener('visibilitychange', this.wake); this.box.remove(); }

  private halt() { clearTimeout(this.timer); clearTimeout(this.cue); cancelAnimationFrame(this.raf); this.timer = this.cue = this.raf = 0; this.quiet(); }
  private free() { this.box.style.display = 'none'; this.base.width = this.base.height = 1; for (const p of this.plates) p.c.width = p.c.height = 1; this.plates = []; this.scene = null; this.hull = null; this.sceneKey = ''; this.air = this.job = this.spare = this.g = null; }
  private quiet() { this.fx.style.display = 'none'; this.fx.width = this.fx.height = 1; }
  private wake = () => { this.halt(); if (this.on && !document.hidden) this.tick(); };

  /** One beat a second: a slice of the next sky, one picture, and a look ahead for anything quick. */
  private tick = () => {
    this.timer = 0; if (!this.on || document.hidden) return; const ms = +this.now(), ready = this.prepare(ms);
    if (ready) { this.paint(ms); if (!this.seen) { this.seen = true; this.box.style.opacity = '1'; } this.plan(ms); }
    this.timer = window.setTimeout(this.tick, ready ? 1000 - (Date.now() % 1000) + 4 : this.job ? 0 : 400);
  };

  /** Makes sure size, horizon and sky colours fit the moment. False while the first picture is still being worked out. */
  private prepare(ms: number): boolean {
    const w = this.box.clientWidth, h = this.box.clientHeight; if (w < 40 || h < 40) return false; const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!this.g || this.g.w !== w || this.g.h !== h || this.dpr !== dpr) { this.g = geometry(w, h); this.dpr = dpr; this.base.width = Math.round(w * dpr); this.base.height = Math.round(h * dpr); this.air = this.job = this.spare = null; this.sceneKey = ''; }
    const d = new Date(ms), sc = sceneFor(d), feast = isDeepavali(d, this.place), key = feast ? `temple/${sc.day}/lamps` : `${sc.id}/${sc.day}`;
    if (key !== this.sceneKey) { this.sceneKey = key; this.scene = SCENES[key.split('/')[0]](rng(sc.day * 131 + 7), feast); this.hull = null; if (this.scene.boat) { this.hull = new Path2D(); this.hullLamps = this.scene.boat(this.hull); } this.setPlates(); this.air = this.job = null; }
    const L = () => look(ms, this.place), make = () => makeAir(ms, this.g!, L(), this.scene!.sea, this.scene!.town * smooth((-L().sunAlt - 2) / 8), this.spare);
    if (!this.air || Math.abs(ms - this.air.at) > 9e4) { if (!this.hurry || !this.job) { this.job = make(); this.hurry = true; } } else if (!this.job && ms - this.air.at > 14e3) this.job = make();
    if (this.job) { const t0 = performance.now(); let steps = 2; do { const s = this.job.next(); if (s.done) { this.spare = this.air?.pic ?? null; this.air = s.value; this.job = null; this.hurry = false; this.bake(ms); break; } } while (this.hurry ? performance.now() - t0 < 8 : --steps > 0); }
    return !this.hurry && !!this.air;
  }
  private setPlates() { const g = this.g!, q = Math.min(this.dpr, 1.6), w = Math.ceil(WIDE * g.u); for (const p of this.plates) p.c.width = p.c.height = 1; this.plates = this.scene!.layers.map(l => { const y = g.hy - Math.ceil((l.top + 8) * g.u), h = (l.base === null ? g.h : Math.min(g.h, g.hy + l.base * g.u + 1)) - y; return { l, y, w, h, c: canvas(w * q, h * q) }; }); }
  /** How far the horizon has slid: the view turns with the sun and wanders a little, so no edge ever rests. */
  private slide(L: Look) { const g = this.g!, turn = L.swing * (this.place.lat < 0 ? -1 : 1), x = g.w / 2 - MID * g.u + SWAY * g.w * (0.18 * sin(L.n * TAU * 3.3) - 0.74 * turn); return Math.round(x * this.dpr) / this.dpr; }

  /** Colours the silhouettes with the haze of the moment. */
  private bake(ms: number) {
    const g = this.g!, a = this.air!, f = a.f, L = a.look, off = this.slide(L), day = smooth((L.sunAlt + 3) / 14), hour = new Date(ms).getHours() + new Date(ms).getMinutes() / 60, dusk = smooth((3 - L.sunAlt) / 6), late = (from: number, len: number) => (hour > 12 ? 1 - smooth((hour - from) / len) : 1 - smooth((hour + 24 - from) / len)) + 0.8 * smooth((hour - 5) / 1.2) * (hour < 12 ? 1 : 0), wake = [late(22.4, 1.6), late(23.9, 1.8), 0.9].map(x => clamp(x) * dusk);
    const moonK = smooth(L.moonAlt / 12) * L.moonLit * (1 - day), ground: V = [0.4 + 5 * day + 1.6 * moonK, 0.7 + 7 * day + 2 * moonK, 1.3 + 10 * day + 3.2 * moonK], at = (x: number, up = 10): V => { const i = airAt(a, x, g.hy - up * g.u), j = airAt(a, x, g.hy - up * 2.4 * g.u); return [(f[i] + f[j]) / 2, (f[i + 1] + f[j + 1]) / 2, (f[i + 2] + f[j + 2]) / 2]; }, mean = [0.1, 0.3, 0.5, 0.7, 0.9].map(x => at(x * g.w)).reduce<V>((s, c) => [s[0] + c[0] / 5, s[1] + c[1] / 5, s[2] + c[2] / 5], [0, 0, 0]);
    for (const p of this.plates) {
      const x = p.c.getContext('2d')!, k = (p.c.width / p.w) * g.u, l = p.l; x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, p.c.width, p.c.height); x.setTransform(k, 0, 0, k, 0, ((g.hy - p.y) * p.c.width) / p.w); x.lineCap = 'round'; x.lineJoin = 'round';
      const side = x.createLinearGradient(-off / g.u, 0, (g.w - off) / g.u, 0); for (let i = 0; i <= 12; i++) side.addColorStop(i / 12, css(lerp3(ground, at((i / 12) * g.w, Math.max(10, l.top * 0.38)), l.haze))); x.fillStyle = x.strokeStyle = side; x.fill(l.body); for (const [s, w] of l.strokes) { x.lineWidth = w; x.stroke(s); }
      x.globalCompositeOperation = 'source-atop'; if (l.mist) { const m = x.createLinearGradient(0, -l.top * 0.75, 0, (l.base ?? 60) + 6); m.addColorStop(0, css(mean, 0)); m.addColorStop(1, css(mean, l.mist)); x.fillStyle = m; x.fillRect(0, -l.top - 9, WIDE, l.top + DEEP); }
      x.fillStyle = x.strokeStyle = css([mean[0] * 0.8 + 18 * moonK, mean[1] * 0.8 + 20 * moonK, mean[2] * 0.8 + 26 * moonK], l.etch); x.lineWidth = 0.9; x.fill(l.detail); x.stroke(l.detail);
      x.globalCompositeOperation = 'source-over'; for (const [w, c, kind] of l.lit) if (wake[kind] > 0.02) { x.fillStyle = css(c, wake[kind] * lerp(0.78, 0.4, l.haze)); x.fill(w); }
    }
  }

  private paint(ms: number) {
    const g = this.g!, c = this.c, a = this.air!, sc = this.scene!, u = g.u, L = look(ms, this.place), T = ms / 1000, off = this.slide(L), night = smooth((-L.sunAlt - 4) / 8), turnover = sceneFor(new Date(ms)).next, dip = smooth((45e3 - Math.min(turnover, 864e5 - turnover)) / 22e3), lamps = smooth((2 - L.sunAlt) / 6) * (1 - dip);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.drawImage(a.pic, 0, 0, g.w, g.h); const drift = (a.look.az - L.az) * D * g.s; if (Math.abs(drift) > 0.2 && Math.abs(drift) < 40) c.drawImage(a.pic, drift, 0, g.w, g.h);
    const M = project(g, L.moon), moonUp = L.moonAlt > -7, rm = 43 * Math.sqrt(u) * (1 + 0.26 * Math.exp(-Math.max(0, L.moonAlt) / 11)); c.globalCompositeOperation = 'lighter';
    c.save(); c.beginPath(); c.rect(0, 0, g.w, g.hy); c.clip(); this.drawStars(ms, L, moonUp ? { ...M, r: rm } : null); this.drawPlane(T, L);
    if (moonUp) this.drawMoonDisc(L, M, rm, night); if (L.sunAlt > -7) this.drawSun(L); c.restore();
    // Water: what stands behind it, upside down and rippling, then the path of light.
    if (sc.sea) { c.globalCompositeOperation = 'source-over'; for (const p of this.plates) if (p.l.base !== null) this.mirror(p, off, T); c.globalCompositeOperation = 'lighter'; if (L.moonAlt > -1) this.glitter(M.x, L.moonAlt, lerp3(LOWMOON, MOONLIGHT, smooth(L.moonAlt / 22)), L.moonLit ** 0.8 * lerp(0.12, 0.95, night) * (1 - 0.6 * f4(a, M.x, M.y)), T, 1); if (L.sunAlt > -1.5) this.glitter(project(g, L.sun).x, Math.max(0, L.sunAlt), lerp3([255, 122, 52], [255, 226, 176], smooth(L.sunAlt / 24)), 0.75 * lerp(1, 0.5, smooth(L.sunAlt / 20)), T, 2); }
    c.globalAlpha = 1; for (const p of this.plates) { c.globalCompositeOperation = 'source-over'; c.drawImage(p.c, off, p.y, p.w, p.h); }
    c.globalCompositeOperation = 'lighter'; if (lamps > 0.01) for (const l of sc.lamps) this.lamp(l, off + l.x * u, g.hy + l.y * u, lamps, T, sc.sea);
    if (this.hull) this.drawBoat(L, M.x, T, lamps); if (sc.flies) this.fireflies(L, T, ms); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // Four in the morning: the horizon sinks into the dark and tomorrow's rises.
    if (dip > 0) { const m = c.createLinearGradient(0, g.hy - 560 * u, 0, g.hy - 400 * u); m.addColorStop(0, css([0, 0, 0], 0)); m.addColorStop(1, css([0, 0, 0], dip)); c.fillStyle = m; c.fillRect(0, 0, g.w, g.h); }
  }

  private drawStars(ms: number, L: Look, moon: { x: number; y: number; r: number } | null) {
    const c = this.c, g = this.g!, a = this.air!, T = ms / 1000, m = L.m, u = Math.sqrt(g.u), limit = lerp(-4.5, 6.6, smooth((-L.sunAlt + 1) / 17)) - 1.5 * L.moonLit * smooth(L.moonAlt / 10); if (limit < -4.4) return;
    const dot1 = (v: V, mag: number, rgb: V, big: number, ph: number) => {
      if (v[1] < 0.004) return; const p = project(g, v); if (p.x < -9 || p.x > g.w + 9 || p.y < -9 || (moon && Math.hypot(p.x - moon.x, p.y - moon.y) < moon.r + 1)) return; const thick = 1 / (v[1] + 0.05), fade = clamp((limit - mag) / 1.6) * Math.exp(-0.085 * thick) * (1 - 0.85 * f4(a, p.x, p.y)) * clear(g, p.x, p.y); if (fade < 0.02) return;
      const tw = 1 + clamp(0.05 + 0.02 * thick, 0, 0.3) * sin(T * (0.7 + (ph % 7) * 0.13) + ph * 2.4) * big; if (mag < 2.7) { const s = (7 + 21 * Math.min(1.3, 10 ** (-0.16 * (mag + 1.5)))) * u; c.globalAlpha = clamp((1.12 - 0.16 * Math.max(0, mag)) * fade * tw); c.drawImage(glow(rgb, 0.05), p.x - s / 2, p.y - s / 2, s, s); } else { const s = clamp(1.75 - 0.2 * (mag - 2.7), 1, 1.8) * u; c.globalAlpha = clamp((0.86 - 0.15 * (mag - 2.7)) * fade * tw); c.drawImage(pin(rgb), p.x - s * 0.64, p.y - s * 0.64, s * 1.28, s * 1.28); }
    };
    for (let i = 0; i < stars.n; i++) if (stars.mag[i] < limit) { const o = i * 3, y = m[3] * stars.v[o] + m[4] * stars.v[o + 1] + m[5] * stars.v[o + 2]; if (y > 0) dot1([m[0] * stars.v[o] + m[1] * stars.v[o + 1] + m[2] * stars.v[o + 2], y, m[6] * stars.v[o] + m[7] * stars.v[o + 1] + m[8] * stars.v[o + 2]], stars.mag[i], HUES[stars.hue[i]], 1, i); }
    for (const p of planets(ms)) dot1(turn(m, p.v), p.mag, p.rgb, 0.15, 3); if (limit > 4) this.figure(ms, L);
  }
  /** Now and then one constellation shows its lines and its name for half a minute. */
  private figure(ms: number, L: Look) {
    const B = 24e4, k = Math.floor(ms / B), r = rng(k ^ 0x51ab), start = k * B + 1e4 + r() * 15e4, t = (ms - start) / 1000; if (t < 0 || t > 46) return; const show = smooth(t / 9) * smooth((46 - t) / 12), g = this.g!, c = this.c, m = look(start, this.place).m, u = Math.sqrt(g.u);
    const at = (n: string) => { const i = stars.named.get(n)! * 3; return [stars.v[i], stars.v[i + 1], stars.v[i + 2]]; }, fit = LINES.map(s => { const [name, l] = s.split(':'), runs = l.split('/').map(x => x.split(' ')), P = runs.flat().map(n => turn(m, at(n))), Q = P.map(v => project(g, v)), x = Q.reduce((s, q) => s + q.x, 0) / Q.length, y = Q.reduce((s, q) => s + q.y, 0) / Q.length; return { name, runs, ok: P.every(v => v[1] > 0.12) && Q.every(q => q.x > 24 && q.x < g.w - 24 && q.y > 16 && clear(g, q.x, q.y) > 0.4) && clear(g, x, Math.max(...Q.map(q => q.y)) + 20 * u) > 0.9 && clear(g, x, y) > 0.9 }; }).filter(f => f.ok); if (!fit.length) return;
    const f = fit[(r() * fit.length) | 0], q = (n: string) => project(g, turn(L.m, at(n))); c.strokeStyle = 'rgb(150,178,232)'; c.lineWidth = 1 * u; c.globalAlpha = 0.3 * show; c.beginPath(); let low = -1e9, sum = 0, cnt = 0;
    for (const run of f.runs) for (let i = 0; i < run.length; i++) { const b = q(run[i]); low = Math.max(low, b.y); sum += b.x; cnt++; if (!i) continue; const e = q(run[i - 1]), l = Math.hypot(b.x - e.x, b.y - e.y) || 1, k = Math.min(0.4, (6 * u) / l); c.moveTo(lerp(e.x, b.x, k), lerp(e.y, b.y, k)); c.lineTo(lerp(b.x, e.x, k), lerp(b.y, e.y, k)); } c.stroke();
    c.globalAlpha = 0.36 * show; c.fillStyle = 'rgb(168,190,232)'; c.font = `500 ${13 * u}px "Inter Variable",sans-serif`; c.textAlign = 'center'; if (low + 26 * u < g.hy - 20) c.fillText(f.name, sum / cnt, low + 25 * u);
  }
  private drawMoonDisc(L: Look, M: { x: number; y: number }, r: number, night: number) {
    const g = this.g!, c = this.c, a = this.air!, to = (v: ArrayLike<number>) => { const d = dot(v, L.moon), t: V = [L.moon[0] + (v[0] - d * L.moon[0]) * 0.01, L.moon[1] + (v[1] - d * L.moon[1]) * 0.01, L.moon[2] + (v[2] - d * L.moon[2]) * 0.01], p = project(g, t), x = p.x - M.x, y = M.y - p.y, l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const N = to(turn(L.m, equ([0, 0, 1], L.n))), S = to(L.sun), e = clamp(dot(L.sun, L.moon), -1, 1), si = Math.sqrt(1 - e * e), light: V = [(S[0] * N[1] - S[1] * N[0]) * si, (S[0] * N[0] + S[1] * N[1]) * si, -e], shine = 1.35 * (1 - L.moonLit) ** 1.6 * night, n = Math.ceil(2 * 43 * 1.26 * Math.sqrt(g.u) * this.dpr);
    const key = [n, ...light.map(x => Math.round(x * 90)), Math.round(shine * 20)].join(); if (key !== this.moonKey) { this.moonKey = key; drawMoon(this.moon, n, light, shine); }
    const tint = lerp3([255, 168, 92], [255, 255, 255], smooth((L.moonAlt + 3) / 25)), mid = clamp((calm(g, M.x, M.y) - 0.4) / 0.6), power = lerp(0.3, 1, night) * lerp(0.24, 1, mid) * lerp(0.7, 1, smooth((L.moonAlt + 2) / 12)); c.save(); c.translate(M.x, M.y); c.rotate(Math.atan2(N[0], N[1])); c.globalAlpha = power;
    // Low moons are amber: colour a copy, then add it to the sky.
    let pic = this.moon; if (tint[2] < 250) { const v = this.veil; v.width = v.height = n; const x = v.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.drawImage(this.moon, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = css(tint); x.fillRect(0, 0, n, n); pic = v; } c.drawImage(pic, -r, -r, 2 * r, 2 * r); c.restore(); this.wisps(a, M.x, M.y, r, 0.8);
  }
  /** Lets the clouds of the sky pass in front of the sun or moon. */
  private wisps(a: Air, x: number, y: number, r: number, k: number) {
    const i0 = Math.floor((x - r) / CELL) - 1, j0 = Math.floor((y - r) / CELL) - 1, n = Math.ceil((2 * r) / CELL) + 4, v = this.veil, c = this.c; v.width = v.height = n; const q = v.getContext('2d')!, img = q.createImageData(n, n); let any = false; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const X = i0 + i, Y = j0 + j; if (X < 0 || Y < 0 || X >= a.gw || Y >= a.gh) continue; const s = (Y * a.gw + X) * 4, o = (j * n + i) * 4, d = a.f[s + 3] * smooth((r * 1.12 - Math.hypot(X * CELL - x, Y * CELL - y)) / 8); if (d > 0.03) any = true; img.data[o] = a.f[s]; img.data[o + 1] = a.f[s + 1]; img.data[o + 2] = a.f[s + 2]; img.data[o + 3] = 255 * clamp(d * k); }
    if (!any) return; q.putImageData(img, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.drawImage(v, (i0 - 0.5) * CELL, (j0 - 0.5) * CELL, n * CELL, n * CELL); c.globalCompositeOperation = 'lighter';
  }
  /** Near the horizon a flattened, glowing disc; high up only a pale brightness behind the haze. */
  private drawSun(L: Look) {
    const g = this.g!, c = this.c, p = project(g, L.sun), low = Math.exp(-(Math.max(0, L.sunAlt) ** 2) / 150), r = 34 * Math.sqrt(g.u) * (1 + 0.5 * low), flat = 1 - 0.1 * Math.exp(-Math.max(0, L.sunAlt) / 3), mid = clamp((calm(g, p.x, p.y) - 0.4) / 0.6); if (p.y - r > g.hy) return;
    const soft = (1 - low) * lerp(0.06, 0.62, mid), R = r * 2.6, h = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, R); for (const [q, v] of [[0, 1], [0.24, 0.93], [0.34, 0.62], [0.44, 0.3], [0.62, 0.11], [0.82, 0.03], [1, 0]]) h.addColorStop(q, css([255, 238, 206], v * soft)); c.globalAlpha = 1; c.fillStyle = h; c.fillRect(p.x - R, p.y - R, 2 * R, 2 * R);
    if (low > 0.02) { const k = 0.96 * low * lerp(0.25, 1, mid), m = c.createLinearGradient(0, p.y - r, 0, p.y + r); m.addColorStop(0, css([255, 200, 112], k)); m.addColorStop(1, css([246, 96, 46], k)); c.globalCompositeOperation = 'source-over'; c.fillStyle = m; c.beginPath(); c.ellipse(p.x, p.y, r, r * flat, 0, 0, TAU); c.fill(); c.globalCompositeOperation = 'lighter'; } this.wisps(this.air!, p.x, p.y, r, 0.72);
  }
  private drawPlane(T: number, L: Look) {
    const g = this.g!, c = this.c, B = 1380, k = Math.floor(T / B), r = rng(k ^ 0x77e1); if (r() > 0.45) return; const from = k * B + r() * 900, dur = 330 + r() * 110, p = (T - from) / dur; if (p < 0 || p > 1.35) return; const s = r() < 0.5 ? 1 : -1, y0 = g.hy * between(r, 0.1, 0.36), rise = (r() - 0.3) * 60 * g.u, X = (q: number) => g.w / 2 + s * (q - 0.5) * (g.w + 120), Y = (q: number) => y0 - rise * (q - 0.5) - 26 * g.u * sin(q * Math.PI), x = X(p), y = Y(p), day = smooth((L.sunAlt + 5) / 7), k2 = 0.3 + 0.7 * clamp((calm(g, x, y) - 0.4) / 0.6);
    if (day > 0.02) { const tail = 0.34, col = lerp3([255, 150, 96], [196, 208, 224], smooth(L.sunAlt / 12)); const N = 24, q = Array.from({ length: N + 1 }, (_, i) => clamp(p - 0.004 - (i / N) * tail, 0, 1.05)); if (q[0] > q[N]) for (const [w, a, peak] of [[1.1, 0.42, 0], [2.7, 0.2, 0.25], [5, 0.12, 0.5]]) {
      const m = c.createLinearGradient(X(q[0]), 0, X(q[N]), 0); for (let i = 0; i <= 8; i++) { const t = i / 8, z = q[Math.round(t * N)]; m.addColorStop(t, css(col, a * day * smooth(peak ? t / peak : 1) * (1 - t) ** 1.2 * (0.3 + 0.7 * clamp((calm(g, X(z), Y(z)) - 0.4) / 0.6)))); } c.globalAlpha = 1; c.strokeStyle = m; c.lineWidth = w * g.u; c.beginPath(); c.moveTo(X(q[0]), Y(q[0])); for (const z of q) c.lineTo(X(z), Y(z)); c.stroke(); } }
    if (p > 1.02) return; const dark = 1 - day, sec = Math.floor(T) % 3, spot = (rgb: V, s: number, al: number) => { c.globalAlpha = al * k2; c.drawImage(glow(rgb, 0.07), x - s / 2, y - s / 2, s, s); }; if (day > 0.4) spot([255, 246, 230], 9 * g.u, 0.7); if (dark > 0.05) { spot([255, 214, 170], 8 * g.u, 0.45 * dark); if (sec === 0) spot(WHITE, 26 * g.u, dark); else if (sec === 1) spot(RED, 17 * g.u, 0.75 * dark); }
  }
  private mirror(p: Plate, off: number, T: number) {
    const g = this.g!, c = this.c, q = p.c.width / p.w, y0 = g.hy + p.l.base! * g.u, room = g.h - y0, edge = y0 - p.y, sh = 2; for (let d = 0; d < Math.min(room, (p.l.top + p.l.base!) * g.u * 0.84); d += sh) { const src = edge - d / 0.84 - sh / 0.84; if (src < 0) break; const z = d / 150, w = (sin(d * 0.36 / (1 + z) + T * 0.9) + 0.7 * sin(d * 0.15 - T * 0.53 + 2)) * (0.3 + 3 * z) * g.u; c.globalAlpha = 0.86 * (1 - 0.62 * clamp(d / room)); c.drawImage(p.c, 0, src * q, p.c.width, (sh / 0.84) * q, off + w, y0 + d, p.w, sh + 0.4); }
  }
  /** Path of light on the water under the sun or moon: short dashes that come and go. */
  private glitter(x: number, alt: number, rgb: V, power: number, T: number, seed: number) {
    const g = this.g!, c = this.c, room = g.h - g.hy, near = clamp(1 - alt / 75), r = rng(seed * 977), u = g.u, spot = clamp(alt / 42) * 0.7, rows = 46; if (power < 0.02) return; c.fillStyle = css(rgb); const k0 = power * smooth((alt + 1) / 3);
    for (let j = 0; j < rows; j++) { const p = ((j + 0.5) / rows) ** 1.7, y = g.hy + 1 + p * room, wide = (7 + 150 * p) * u * (1 + 0.9 * (1 - near)), band = Math.exp(-(((p - spot * 0.55) / (0.42 + 0.3 * near)) ** 2)), n = 7; for (let i = 0; i < n; i++) { const e = (r() + r() + r() - 1.5) / 0.9, ph = r() * TAU, sp = 0.5 + r() * 0.9, lw = (3 + 34 * p) * (0.4 + 0.9 * r()) * u, a = Math.max(0, sin(T * sp + ph)) ** 2.4 * (1 - Math.abs(e) * 0.4) * band * (0.42 - 0.2 * p); if (a * k0 < 0.012) continue; const X = x + e * wide + 5 * p * sin(T * 0.4 + ph) * u; c.globalAlpha = clamp(a * k0); c.beginPath(); c.ellipse(X, y, lw, Math.max(0.55, (0.5 + 1.5 * p) * u), 0, 0, TAU); c.fill(); } }
  }
  private lamp(l: Lamp, x: number, y: number, k: number, T: number, sea: boolean) {
    const g = this.g!, c = this.c, u = g.u, put = (rgb: V, r: number, a: number) => { c.globalAlpha = clamp(a); c.drawImage(glow(rgb, l.kind === 'far' ? 0.12 : 0.05), x - r, y - r, 2 * r, 2 * r); if (sea && l.y < 40) { const b = g.hy + 26 * u, d = Math.max(b, 2 * b - y) - (l.kind === 'far' ? 24 * u : 0); c.globalAlpha = clamp(a * 0.26); c.drawImage(glow(rgb), x - r * 0.42 + sin(T * 0.8 + l.ph) * 1.2, d - r * 0.6, r * 0.84, r * 3); } };
    if (x < -60 || x > g.w + 60) return; if (l.kind === 'lamp') put(WARM, l.r * u, k * (0.66 + 0.09 * sin(T * 1.9 + l.ph * 3) + 0.05 * sin(T * 3.7 + l.ph))); else if (l.kind === 'far') put([255, 190, 120], l.r * u, k * (0.62 + 0.14 * sin(T * 0.5 + l.ph))); else if (l.kind === 'beacon') put(RED, l.r * u, k * [0.95, 0.4, 0.12][Math.floor(T + l.ph) % 3]);
    else { const s = Math.floor(T) % 9, i = [0.55, 1, 0.55][s] ?? 0; put([255, 228, 178], 15 * u, k * (0.4 + 0.5 * i)); if (i) { if (s === 1) put([255, 238, 206], 78 * u, 0.62 * k); else { const d = s ? 1 : -1, len = 900 * u, m = c.createLinearGradient(x, 0, x + d * len, 0); m.addColorStop(0, css([255, 236, 200], 0.34 * k)); m.addColorStop(0.3, css([255, 236, 200], 0.09 * k)); m.addColorStop(1, css([255, 236, 200], 0)); c.globalAlpha = 1; c.fillStyle = m; for (const w of [1, 0.55, 0.25]) { c.globalAlpha = 0.5; c.beginPath(); c.moveTo(x, y - 1.5 * u); c.lineTo(x + d * len, y - (18 + 52 * w) * u); c.lineTo(x + d * len, y - (18 - 34 * w) * u); c.lineTo(x, y + 1.5 * u); c.fill(); } } } }
  }
  private drawBoat(L: Look, mx: number, T: number, lamps: number) {
    const g = this.g!, c = this.c, u = g.u, r = rng(this.sceneKey), home = g.w * (r() < 0.5 ? 0.24 : 0.74), up = L.moonAlt > 0 && L.sunAlt < -4 ? mx : L.sunAlt > -4 ? project(g, L.sun).x : home, side = home < g.w / 2 ? 1 : -1, x = clamp(lerp(home, up + side * 80 * u, 0.55), 110 * u, g.w - 110 * u) + 26 * u * sin((T / 3600) * TAU * 0.7), y = g.hy + 34 * u + 0.8 * sin(T * 0.55) * u, k = 1.12 * u, f = this.air!.f, i = airAt(this.air!, x, g.hy - 20 * u);
    const ink = (m: number) => css([f[i] * m, f[i + 1] * m, f[i + 2] * m]); c.globalCompositeOperation = 'source-over'; for (const s of [-1, 1]) { c.save(); c.translate(x, y + (s < 0 ? 8 * k : 0)); c.scale(k * -side, k * (s < 0 ? -0.62 : 1)); if (s < 0) c.transform(1, 0, 0.05 * sin(T * 0.6), 1, 0, 0); c.rotate(0.012 * sin(T * 0.47)); c.globalAlpha = s < 0 ? 0.6 : 1; c.fillStyle = ink(s < 0 ? 0.05 : 0.1); c.fill(this.hull!); c.restore(); } c.globalCompositeOperation = 'lighter';
    for (const l of this.hullLamps) { const X = x - side * l.x * k, Y = y + l.y * k, R = l.r * k, a = lamps * (0.8 + 0.1 * sin(T * 1.7)); c.globalAlpha = clamp(a); c.drawImage(glow(WARM), X - R, Y - R, 2 * R, 2 * R); c.globalAlpha = clamp(a * 0.34); c.drawImage(glow(WARM), X - R * 0.4 + sin(T) * u, y + 8 * k, R * 0.8, R * 2.6); }
  }
  private fireflies(L: Look, T: number, ms: number) {
    const hour = new Date(ms).getHours(), k = smooth((-L.sunAlt - 5) / 4) * (hour > 12 ? smooth((23.6 - hour) / 2) : 0); if (k < 0.02) return; const g = this.g!, c = this.c, r = rng(this.sceneKey + 'f'); for (let i = 0; i < 18; i++) { const bx = r(), by = r(), p = 7 + r() * 6, ph = r() * TAU, a = Math.max(0, sin((T / p) * TAU + ph)) ** 5; const x = g.w * (bx < 0.5 ? bx * 0.7 : 1 - (1 - bx) * 0.7) + 46 * g.u * sin(T * 0.021 + ph), y = g.hy + (24 + 120 * by) * g.u + 16 * g.u * sin(T * 0.037 + ph * 2), s = (15 + 9 * r()) * g.u; if (a > 0.02) { c.globalAlpha = a * k * 0.9; c.drawImage(glow(FLY), x - s, y - s, 2 * s, 2 * s); } }
  }

  /* ── quick things: only these ever run at more than one frame a second ── */
  private plan(ms: number) {
    if (this.raf || this.cue) { this.acts = this.actsAt(ms); return; } if (still()) return; this.acts = this.actsAt(ms); if (!this.acts.length) return; const wait = Math.max(0, Math.min(...this.acts.map(a => a.from)) - ms);
    this.cue = window.setTimeout(() => { this.cue = 0; this.fx.width = this.base.width; this.fx.height = this.base.height; this.fx.style.display = 'block'; this.last = 0; this.dirty = null; this.raf = requestAnimationFrame(this.run); }, wait);
  }
  private run = (stamp: number) => {
    this.raf = 0; if (!this.on || document.hidden) return; const ms = +this.now(), live = this.acts.filter(a => ms < a.to), playing = live.filter(a => ms >= a.from); if (!live.some(a => a.from < ms + 250)) { this.quiet(); return; }
    if (stamp - this.last >= Math.min(...playing.map(a => a.gap), 40) - 4) { this.last = stamp; const c = this.fc, t = (a: Act) => (ms - a.from) / 1000, now = playing.reduce<Box | null>((b, a) => join(b, a.box(t(a))), null), box = join(this.dirty, now); this.dirty = now;
      if (box) { c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.save(); c.beginPath(); c.rect(box[0], box[1], box[2] - box[0], box[3] - box[1]); c.clip(); c.clearRect(box[0], box[1], box[2] - box[0], box[3] - box[1]); c.lineCap = 'round'; for (const a of playing) { c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; a.draw(c, t(a)); }
        c.globalAlpha = 1; c.globalCompositeOperation = 'destination-out'; const off = this.slide(look(ms, this.place)); for (const p of this.plates) if (p.y < box[3]) c.drawImage(p.c, off, p.y, p.w, p.h); c.restore(); } }
    this.raf = requestAnimationFrame(this.run);
  };
  /** Everything quick that is under way at `ms` or starts within the next second. */
  private actsAt(ms: number): Act[] {
    const g = this.g!, L = look(ms, this.place), out: Act[] = [], end = ms + 1100, d = new Date(ms), each = (block: number, salt: number, f: (r: R, from: number) => void) => { const B = block * 1000, a = Math.floor(ms / B); for (const k of [a - 1, a, a + 1]) f(rng((k * 31) ^ salt), k * B); }, add = (a: Act) => { if (a.to > ms && a.from < end) out.push(a); }, u = Math.sqrt(g.u);
    if (L.sunAlt < -10) {
      const rain = SHOWERS.find(s => Math.abs(daysTo(d, s[0], s[1])) < s[2]), from = rain ? turn(L.m, dir(rain[3] * 15, rain[4])) : null;
      each(rain ? 50 : 170, 0x3e7a, (r, t0) => { if (r() > (rain ? 0.72 : 0.7)) return; const B = rain ? 50 : 170, start = t0 + r() * (B - 3) * 1000, x = g.w * between(r, 0.06, 0.94), y = g.hy * between(r, 0.04, 0.5), bright = 0.55 + 0.45 * r() ** 2, dur = between(r, 0.5, 1.05), len = between(r, 190, 430) * u; let a = Math.PI / 2 + (r() < 0.5 ? -1 : 1) * between(r, 0.45, 1.15); if (from && r() < 0.85) { if (from[1] < -0.1) return; const q = project(g, from); a = Math.atan2(y - q.y, x - q.x); } add({ from: start, to: start + (dur + 0.55) * 1000, gap: 16, box: () => [Math.min(x, x + cos(a) * len) - 14, y - 14, Math.max(x, x + cos(a) * len) + 14, y + Math.abs(sin(a)) * len + 14], draw: (c, t) => this.meteor(c, x, y, a, len, dur, bright, t) }); });
    }
    if (L.sunAlt > -6 && L.sunAlt < 8) each(420, 0x1b1d, (r, t0) => { if (r() > 0.34 * this.scene!.birds) return; const s = r() < 0.5 ? 1 : -1, n = 5 + ((r() * 9) | 0), y = g.hy - between(r, 80, 180) * g.u, speed = between(r, 44, 58) * g.u, start = t0 + r() * 38e4, dur = (g.w + 260 * g.u) / speed, seed = (r() * 1e9) | 0; add({ from: start, to: start + dur * 1000, gap: 33, box: t => { const head = s > 0 ? speed * t : g.w - speed * t, tail = head - s * (56 + 24 * n / 2 + 12) * g.u, q = (10 * n / 2 + 26) * g.u; return [Math.min(head, tail) - 14, y - q, Math.max(head, tail) + 14, y + q]; }, draw: (c, t) => this.birds(c, s, n, y, speed, seed, t) }); });
    const party = partyAt(d, isDeepavali(d, this.place)); if (party && L.sunAlt < -5) each(party[0], 0x5a11, (r, t0) => { if (r() > party[1]) return; const n = 1 + ((r() * 2.6) | 0), at = r() * Math.max(0, party[0] - 5) * 1000; for (let i = 0; i < n; i++) { const x = g.w * (r() < 0.5 ? between(r, 0.05, 0.3) : between(r, 0.7, 0.95)), y = g.hy - between(r, 105, 235) * g.u, R0 = between(r, 36, 68) * u, kind = (r() * 4) | 0, hue = (r() * BURSTS.length) | 0, seed = (r() * 1e9) | 0, start = t0 + at + i * between(r, 350, 900); add({ from: start, to: start + 4000, gap: 24, box: () => [x - R0 * 3.6 - 16, y - R0 * 3.6, x + R0 * 3.6 + 16, this.scene!.sea ? g.h : g.hy], draw: (c, t) => this.shell(c, x, y, R0, kind, hue, seed, t) }); } });
    return out;
  }
  private meteor(c: CanvasRenderingContext2D, x: number, y: number, a: number, len: number, dur: number, bright: number, t: number) {
    const g = this.g!, p = clamp(t / dur), q = 1 - (1 - p) ** 1.5, hx = x + cos(a) * len * q, hy = y + sin(a) * len * q, back = len * 0.62 * Math.min(q, 0.9), tx = hx - cos(a) * back, ty = hy - sin(a) * back, env = smooth(p / 0.2) * (t < dur ? 1 - 0.5 * smooth((p - 0.7) / 0.3) : 0.5 * Math.max(0, 1 - (t - dur) / 0.5) ** 1.6) * bright * (0.3 + 0.7 * clamp((calm(g, hx, hy) - 0.4) / 0.6)), m = c.createLinearGradient(tx, ty, hx, hy); m.addColorStop(0, 'rgba(150,190,255,0)'); m.addColorStop(0.65, css([176, 206, 255], 0.3 * env)); m.addColorStop(1, css([255, 252, 244], 0.95 * env)); if (hy > g.hy) return;
    const nx = -sin(a) * 1.15, ny = cos(a) * 1.15; c.fillStyle = m; c.beginPath(); c.moveTo(tx, ty); c.lineTo(hx + nx, hy + ny); c.lineTo(hx - nx, hy - ny); c.closePath(); c.fill(); if (t < dur) { c.globalAlpha = env; c.drawImage(glow(WHITE, 0.08), hx - 11, hy - 11, 22, 22); c.globalAlpha = 1; }
  }
  private birds(c: CanvasRenderingContext2D, s: number, n: number, y: number, speed: number, seed: number, t: number) {
    const g = this.g!, r = rng(seed), u = g.u; c.strokeStyle = 'rgba(0,0,0,.86)'; for (let i = 0; i < n; i++) { const row = Math.ceil(i / 2), sd = i % 2 ? 1 : -1, z = between(r, 0.8, 1.2), ph = r() * TAU, f = between(r, 2.3, 2.9), x0 = -40 - row * between(r, 15, 21) + between(r, -4, 4), y0 = sd * row * between(r, 6, 10), X = (s > 0 ? 0 : g.w) + s * (speed * t + x0 * u + 5 * u * sin(t * 0.7 + ph)), Y = y + (y0 + 9 * sin(t * 0.33 + row * 0.2) + 3 * sin(t * 0.9 + ph)) * u, rest = smooth((noise(t * 0.35 + ph, 3) - 0.15) / 0.2), w = lerp(sin(t * TAU * f + ph), 0.35, rest), S = 7.4 * z * u; c.lineWidth = 1.5 * z * u; c.beginPath(); c.moveTo(X - S, Y - S * 0.62 * w); c.quadraticCurveTo(X - S * 0.45, Y - S * 0.42 * (w + 0.35), X, Y); c.quadraticCurveTo(X + S * 0.45, Y - S * 0.42 * (w + 0.35), X + S, Y - S * 0.62 * w); c.stroke(); }
  }
  private shell(c: CanvasRenderingContext2D, x: number, y: number, R0: number, kind: number, hue: number, seed: number, t: number) {
    const g = this.g!, up = 1.05, foot = g.hy - 8, r = rng(seed), lean = (r() - 0.5) * 26, [A, B] = BURSTS[hue], show = (fade: number) => {
      if (t < up) { const p = 1 - (1 - t / up) ** 1.8, X = x - lean * (1 - p), Y = lerp(foot, y, p), m = c.createLinearGradient(0, Y, 0, Y + 34); m.addColorStop(0, css([255, 214, 150], 0.5 * fade)); m.addColorStop(1, css([255, 170, 90], 0)); c.strokeStyle = m; c.lineWidth = 1.2; c.beginPath(); c.moveTo(X, Y); c.lineTo(X - lean * 0.08, Y + 34 * (1 - p * 0.6)); c.stroke(); return; }
      const e = t - up, life = kind === 1 ? 2.8 : 2.1, q = clamp(e / life); if (q >= 1) return; const flash = Math.exp(-e * 7), far = R0 * (3.4 - q); c.globalCompositeOperation = 'lighter'; c.globalAlpha = (0.16 * (1 - q) ** 2 + 0.3 * flash) * fade; c.drawImage(glow(A), x - far, y - far, 2 * far, 2 * far); c.globalAlpha = 1;
      const n = kind === 2 ? 26 : 54, pos = (d: V, z: number, s: number): [number, number] => { const k = R0 * s * (1 - Math.exp(-z * (kind === 1 ? 1.9 : 2.7))); return [x + d[0] * k, y - d[1] * k + (kind === 1 ? 15 : 9) * z * z]; }; for (let i = 0; i < n; i++) { let d: V; if (kind === 2) { const a = (i / n) * TAU; d = [cos(a), sin(a) * 0.42 + cos(a) * 0.25, 0]; } else { const z = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, s = Math.sqrt(1 - z * z); d = [s * cos(a), z, s * sin(a)]; } const v = 0.86 + 0.28 * r(), spark = kind === 1 ? 0.6 + 0.4 * sin(e * 21 + i * 5) : 1, [X, Y] = pos(d, e, v), [Z, W] = pos(d, Math.max(0, e - (kind === 1 ? 0.34 : 0.16)), v), al = (1 - q) ** 1.4 * spark * 0.85 * fade; c.strokeStyle = css(lerp3(lerp3([255, 255, 255], A, clamp(e * 3.5)), B, smooth((q - 0.45) / 0.4)), al); c.lineWidth = 1.4; c.beginPath(); c.moveTo(Z, W); c.lineTo(X, Y); c.stroke(); if (i % 2) { c.globalAlpha = al * 0.8; c.drawImage(glow(A, 0.09), X - 5, Y - 5, 10, 10); c.globalAlpha = 1; } } c.globalCompositeOperation = 'source-over';
    };
    if (this.scene!.sea) { c.save(); c.translate(0, g.hy + 22 * g.u); c.scale(1, -0.72); c.translate(0, -g.hy); show(0.2); c.restore(); } show(0.9);
  }
}
const join = (a: Box | null, b: Box | null): Box | null => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
const BURSTS: [V, V][] = [[[255, 196, 96], [255, 120, 40]], [[255, 96, 88], [255, 170, 90]], [[120, 214, 255], [96, 120, 255]], [[150, 255, 170], [255, 226, 130]], [[232, 160, 255], [120, 130, 255]], [[255, 236, 200], [255, 190, 110]]];
/** Cloud cover at a point of the finished sky. */
const f4 = (a: Air, x: number, y: number) => a.f[airAt(a, x, y) + 3];
const daysTo = (d: Date, m: number, day: number) => { const x = (+d - +new Date(d.getFullYear(), m - 1, Math.floor(day), (day % 1) * 24)) / 864e5; return x > 183 ? x - 365 : x < -183 ? x + 365 : x; };
/** Fireworks tonight? Seconds per slot and the chance that a slot is used. */
export function partyAt(d: Date, feast: boolean): [number, number] | null {
  const m = d.getMonth(), day = d.getDate(), h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; if (m === 11 && day === 31 && h >= 19.5) return h > 23.995 ? [8, 0.9] : [110, 0.65]; if (m === 0 && day === 1) return h < 0.25 ? [8, 0.9] : h < 1.3 ? [45, 0.7] : h >= 19 && h < 23.5 ? [170, 0.65] : null; return feast && h >= 18.4 && h < 23.6 ? [40, 0.65] : null;
}
