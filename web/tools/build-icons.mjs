#!/usr/bin/env node
/* Builds src/core/icons/data.ts: icon outlines (Phosphor, MIT) and the words of many languages that call them up
   (hand-written lists in src/core/icons/words, topped up from Unicode CLDR emoji names).
     node tools/build-icons.mjs            write data.ts and print sizes and word counts
     node tools/build-icons.mjs --report   also print clashes and every word taken from CLDR
   words/_icons.txt lists the icons and their emoji; words/<lang>.txt says "icon: word word"; words/_block.txt lists words to leave alone. */
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
import { Matcher, family, familyOf, fold } from '../src/core/icons/match.ts';
const require = createRequire(import.meta.url), root = path.resolve(import.meta.dirname, '..'), dir = path.join(root, 'src/core/icons'), report = process.argv.includes('--report');
const svgDir = path.join(root, 'node_modules/@phosphor-icons/core/assets/fill');
/** Order is priority: when two languages of one script want a word for different icons, the earlier list wins. */
const HAND = ['en', 'es', 'pt', 'fr', 'it', 'hi-latn', 'dra-latn', 'de', 'id', 'ar-latn', 'nl', 'tr', 'sv', 'da', 'nb', 'pl', 'cs', 'fi', 'fil', 'vi', 'sw', 'ko-latn',
  'ru', 'uk', 'el', 'ar', 'ur', 'fa', 'he', 'hi', 'mr', 'bn', 'pa', 'gu', 'or', 'ta', 'te', 'kn', 'ml', 'si', 'th', 'lo', 'km', 'my', 'ko', 'ja', 'zh'];
/** CLDR locale → list it joins. */
const CLDR = { en: 'en', es: 'es', pt: 'pt', fr: 'fr', it: 'it', de: 'de', nl: 'nl', sv: 'sv', da: 'da', no: 'nb', fi: 'fi', pl: 'pl', cs: 'cs', ru: 'ru', uk: 'uk', el: 'el', tr: 'tr', ar: 'ar', he: 'he', fa: 'fa', ur: 'ur', hi: 'hi', mr: 'mr', ne: 'mr',
  bn: 'bn', pa: 'pa', gu: 'gu', or: 'or', ta: 'ta', te: 'te', kn: 'kn', ml: 'ml', si: 'si', th: 'th', lo: 'lo', km: 'km', my: 'my', vi: 'vi', id: 'id', ms: 'id', fil: 'fil', ja: 'ja', ko: 'ko', zh: 'zh', 'zh-Hant': 'zh', sw: 'sw' };

const bare = s => s.normalize('NFC').toLowerCase().replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '').replace(/’/g, "'");
const lines = f => fs.readFileSync(path.join(dir, 'words', f), 'utf8').split('\n').map(l => l.replace(/^\s*#.*/, '').trim()).filter(Boolean).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim().split(/\s+/).filter(Boolean)]; });
const fail = m => { console.error('build-icons: ' + m); process.exitCode = 1; };

// Icons
const icons = new Map(); // phosphor name → { id, emoji }
for (const [k, emoji] of lines('_icons.txt')) { const [name, id] = k.split('='); if (icons.has(name)) fail(`icon "${name}" listed twice`); icons.set(name, { id: id ?? name, emoji }); }
for (const name of icons.keys()) if (!fs.existsSync(path.join(svgDir, `${name}-fill.svg`))) { fail(`no Phosphor icon "${name}"`); icons.delete(name); }

// Words: group → Map(folded word → icon name). '-' blocks.
const norm = (w, g) => { const b = bare(w.replace(/_/g, ' ')); return fold(b, familyOf(g)); };
const words = new Map(), owner = new Map(), clashes = [], cldrTaken = [];
const put = (g, w, icon, from) => {
  const k = norm(w, g); if (!k) return false;
  const fam = familyOf(g), key = fam + ' ' + k, had = owner.get(key);
  if (from !== 'block' && family(k) !== fam && !(fam === 'jpan' && family(k) === 'hani')) { if (from === 'hand') fail(`${g}: "${w}" is not in the script of that list`); return false; }
  if (had && had.icon !== icon) { if (had.icon !== '-') clashes.push(`${k}: ${had.icon} (${had.g}) over ${icon} (${g}, ${from})`); return false; }
  if (!had) owner.set(key, { icon, g });
  if (!words.has(g)) words.set(g, new Map()); if (!words.get(g).has(k)) { words.get(g).set(k, icon); return true; } return false;
};
for (const [g, ws] of lines('_block.txt')) for (const w of ws) put(g, w, '-', 'block');
const used = fs.readdirSync(path.join(dir, 'words')).filter(f => !f.startsWith('_')).map(f => f.slice(0, -4)); for (const f of used) if (!HAND.includes(f)) fail(`${f}.txt is not in HAND`);
for (const g of HAND) for (const [icon, ws] of lines(`${g}.txt`)) { if (!icons.has(icon)) { fail(`${g}: unknown icon "${icon}"`); continue; } for (const w of ws) put(g, w, icon, 'hand'); }
const handCount = Object.fromEntries([...words].map(([g, m]) => [g, m.size]));

// CLDR. A keyword is kept only if most of the emoji carrying it belong to one icon, so "red" or "drink" say nothing.
const emojiIcon = new Map(), named = new Set(); for (const [name, { emoji }] of icons) for (const e of emoji) { const c = e.replace(/^\+|\uFE0F/g, ''); emojiIcon.set(c, name); if (e.startsWith('+')) named.add(c); }
for (const [loc, g] of Object.entries(CLDR)) {
  const an = require(`cldr-annotations-full/annotations/${loc}/annotations.json`).annotations.annotations, single = k => !/[\s,،、()]/.test(k.trim()) && k.length > 1 && k.length <= 16 && !/\d/.test(k);
  const names = new Map(), votes = new Map();
  for (const [e0, a] of Object.entries(an)) {
    const e = e0.replace(/\uFE0F/g, ''), icon = emojiIcon.get(e), t = a.tts?.[0]; if (/^[\u{1F1E6}-\u{1F1FF}]/u.test(e)) continue;
    if (t && single(t)) { const k = norm(t, g); if (icon) { if (!names.has(k) || names.get(k) === null) names.set(k, icon); } else if (!names.has(k)) names.set(k, null); }
    for (const kw of a.default ?? []) { if (!single(kw)) continue; const k = norm(kw, g); let v = votes.get(k); if (!v) votes.set(k, (v = { n: 0, by: {}, ok: false })); v.n++; if (icon) { v.by[icon] = (v.by[icon] ?? 0) + 1; if (named.has(e)) v.ok = true; } }
  }
  const take = (k, icon, how) => { if (put(g, k, icon, 'cldr')) cldrTaken.push([loc, icon, k, how]); };
  for (const [k, icon] of names) if (icon) take(k, icon, 'name');
  for (const [k, v] of votes) { if (!v.ok || names.has(k)) continue; const [icon, n] = Object.entries(v.by).sort((a, b) => b[1] - a[1])[0]; if (n / v.n > 0.5) take(k, icon, 'key'); }
}

// Leave out whatever the matcher already reaches from a shorter word, then check that every word still lands on its icon.
const order = [...icons.keys()].filter(n => [...words.values()].some(m => [...m.values()].includes(n))), index = new Map(order.map((n, i) => [n, i])); index.set('-', -2);
const m = new Matcher({}), kept = new Map(), groups = ['_', ...new Set([...HAND, ...Object.values(CLDR)])]; let total = 0;
const all = []; for (const [g, map] of words) for (const [k, icon] of map) all.push({ g, k, icon, pr: groups.indexOf(g) });
all.sort((a, b) => (a.icon !== '-') - (b.icon !== '-') || a.k.length - b.k.length || a.pr - b.pr);
const add = w => { m.add(w.k, index.get(w.icon), w.g); if (!kept.has(w.g)) kept.set(w.g, new Map()); const o = kept.get(w.g); if (!o.has(w.icon)) o.set(w.icon, []); o.get(w.icon).push(w.k); w.kept = true; };
for (const w of all) { total++; if (w.icon !== '-' && m.find(w.k) === index.get(w.icon)) continue; add(w); }
for (let i = 0; i < 3; i++) for (const w of all) if (!w.kept && m.find(w.k) !== index.get(w.icon)) add(w);

/** Phosphor fills these as a box with the shape cut out. Beside a word the bare lines read better. */
const LINES = new Set(['waves', 'infinity', 'waveform', 'link', 'snowflake']);
const svg = name => [...fs.readFileSync(LINES.has(name) ? path.join(svgDir, `../bold/${name}-bold.svg`) : path.join(svgDir, `${name}-fill.svg`), 'utf8').matchAll(/ d="([^"]+)"/g)].map(x => x[1]).join('');
// One decimal is a quarter of a pixel on a 600 px icon.
// A rounded number may lose the point or minus that kept it apart from the one before ("1.5.04"), so put a space there.
const slim = d => d.replace(/-?\d*\.\d+/g, (n, at) => { const r = Math.round(+n * 10) / 10, t = String(Object.is(r, -0) ? 0 : r).replace(/^(-?)0\./, '$1.'); return /\d/.test(d[at - 1] ?? '') && !/^-/.test(t) ? ' ' + t : t; });
const enc = g => { const o = kept.get(g); return [...o].sort((a, b) => index.get(a[0]) - index.get(b[0])).map(([icon, ws]) => `${icon === '-' ? '-' : index.get(icon).toString(36)} ${ws.join(' ')}`).join(';'); };
const js = s => JSON.stringify(s).replace(/\u2028|\u2029/g, '');
const out = `/* Generated by tools/build-icons.mjs. Do not edit. Outlines: Phosphor Icons (MIT). Part of the words: Unicode CLDR. See LICENSES.md. */
export const ICONS: [id: string, d: string][] = [
${order.map(n => `[${js(icons.get(n).id)},${js(slim(svg(n)))}],`).join('\n')}
];
export const WORDS: Record<string, string> = {
${groups.filter(g => kept.has(g)).map(g => `${js(g)}:${js(enc(g))},`).join('\n')}
};
`;
fs.writeFileSync(path.join(dir, 'data.ts'), out);
if (report) { for (const c of clashes) console.log('CLASH', c); const by = {}; for (const [l, i, k, h] of cldrTaken) ((by[l] ??= {})[i] ??= []).push(h === 'key' ? k : k + '*'); for (const l in by) { console.log('\nCLDR ' + l); console.log(Object.entries(by[l]).map(([i, ks]) => `${i}: ${ks.join(' ')}`).join(' | ')); } }
const kb = n => (n / 1024).toFixed(0) + ' KB', paths = order.reduce((s, n) => s + slim(svg(n)).length, 0);
console.log(`${order.length} icons (${kb(paths)} of outlines), ${total} words, ${all.filter(w => w.kept).length} stored; data.ts ${kb(Buffer.byteLength(out))}, gzip ${kb(zlib.gzipSync(out, { level: 9 }).length)}`);
console.log(groups.filter(g => words.has(g)).map(g => `${g} ${words.get(g).size} (${handCount[g] ?? 0} by hand)`).join(', '));
const idle = [...icons.keys()].filter(n => !index.has(n)); if (idle.length) console.log('icons without words:', idle.join(' '));
