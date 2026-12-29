/** "Saved lyrics" in the settings: what is kept, what is being fetched, and the ways to bring more. */
import './offline.css';
import type { Batch, Offline } from '../app/offline';
import type { Player } from '../app/player';
import { store } from '../app/settings';
import { readList, type Listed, type SongList, type Way } from '../core/songlist';
import { button, h, icon } from './dom';

type Kid = HTMLElement | null | false;
const count = (n: number, one = 'song', many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const size = (b: number) => (b < 1e5 ? 'Under 0.1 MB' : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`);
const act = (label: string, f: () => void, cls = '') => h('button', { type: 'button', class: `btn wide ${cls}`, onclick: f }, label);
const row = (label: string, note: string | HTMLElement, ...ctl: Kid[]) => h('div', { class: 'srow' }, h('div', { class: 'sl' }, h('div', {}, label), typeof note === 'string' ? h('small', {}, note) : note), h('div', { class: 'sc' }, ctl));
const song = (s: { title: string; artist: string }) => h('div', { class: 'pv' }, h('b', { dir: 'auto' }, s.title), h('span', { dir: 'auto' }, s.artist || 'No artist'));
/** Puts new children in place only if they would look different, so that a tap or a scroll position is never lost. */
const fill = (box: HTMLElement & { was?: string }, sig: unknown, f: () => Kid[]) => { const s = JSON.stringify(sig); if (box.was === s) return; box.was = s; box.replaceChildren(...f().filter((x): x is HTMLElement => !!x)); };
const LINK = 'This is only a link, and Afterglow can’t open it: it talks to nobody but the lyrics service. What works: copy the song names from the playlist’s web page, or export the playlist as a CSV file and open that here.';

let last: (() => void) | null = null;
export function savedPage(p: Player): HTMLElement {
  last?.(); const o = p.offline, el = h('div', { class: 'saved' }), main = h('div'), shelf = h('div', { hidden: true });
  const brought = h('div'), sums = h('small', {}, 'Counting…'), total = h('div', {}, 'Saved songs'), coming = h('small'), tablet = h('div'), work = h('div'), end = h('div'), look = act('Look through', () => browse(true));
  const sw = h('button', { type: 'button', role: 'switch', class: 'sw', 'aria-label': 'Songs coming up', 'aria-checked': store.s.ahead, onclick: () => { store.set({ ahead: !store.s.ahead }); sw.setAttribute('aria-checked', String(store.s.ahead)); update(); } }, h('i'));

  /* the paste box: lives as long as the page and is never redrawn */
  const read = h('div'), ta = h('textarea', { rows: 5, dir: 'auto', spellcheck: false, autocapitalize: 'off', placeholder: 'Paste song names here, one per line:\nThe Harbour Choir - Paper Lanterns', 'aria-label': 'List of songs' }); ta.value = o.draft; let timer = 0, way: Way | undefined;
  const reread = () => { clearTimeout(timer); fill(read, [ta.value, way], () => preview(ta.value, 'Pasted list', way, w => { way = w; reread(); }, () => { ta.value = o.draft = ''; way = undefined; reread(); })); };
  ta.addEventListener('input', () => { o.draft = ta.value; way = undefined; clearTimeout(timer); timer = window.setTimeout(reread, ta.value.length > 20000 ? 500 : 200); });
  const pick = h('input', { type: 'file', accept: '.txt,.csv,.tsv,.m3u,.m3u8,text/*', hidden: true }); pick.addEventListener('change', () => { const f = pick.files?.[0]; pick.value = ''; if (f) void f.slice(0, 3e6).text().then(t => o.shared(t, f.name)); });
  const file = act('Open a file', () => (p.source.native ? p.send('openFile') : pick.click()));

  /** What was understood of a list, before anything starts. */
  function preview(text: string, name: string, w: Way | undefined, setWay: (w: Way) => void, clear: () => void, dismiss?: () => void): Kid[] {
    if (!text.trim() && !dismiss) return []; const l: SongList = readList(text, w), n = l.songs.length, no = dismiss && act('Not now', dismiss);
    if (l.link) return [h('p', { class: 'note' }, LINK), h('div', { class: 'acts' }, no || null as never)]; if (!n) return [h('p', { class: 'note' }, text.trim() ? 'No song names found in this. Put one song on each line, with a dash between artist and title.' : 'This file could not be read. Lists of songs as text, CSV or M3U work.'), h('div', { class: 'acts' }, no || null as never)];
    const more = [`${count(n)} found`, l.skipped.length && `${count(l.skipped.length, 'line')} skipped`, l.cut && `${l.cut.toLocaleString()} more than fit in one go`].filter(Boolean).join(', '), solo = l.songs.filter(s => !s.artist).length;
    return [h('div', { class: 'sum' }, more), !!l.way && h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'How to read the lines' }, ([['pairs', 'Title, then artist'], ['titles', 'Only titles']] as const).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': l.way === k, class: l.way === k ? 'opt sel' : 'opt', onclick: () => setWay(k) }, t))),
      h('div', { class: 'pvs' }, l.songs.slice(0, 5).map(song), n > 5 ? h('small', {}, `and ${(n - 5).toLocaleString()} more`) : null),
      l.skipped.length > 0 && fold(`Show skipped ${l.skipped.length === 1 ? 'line' : 'lines'}`, () => l.skipped.slice(0, 50).map(s => h('div', { class: 'pv', dir: 'auto' }, s.slice(0, 120)))),
      solo > n / 2 && h('p', { class: 'note' }, 'Without artists, songs that share a title are easily mixed up. Add the artists if you can.'), l.songs.some(s => s.alt?.artist) && h('p', { class: 'note' }, 'It doesn’t matter whether the artist or the title comes first. The lyrics service decides.'),
      h('div', { class: 'acts' }, act(`Save lyrics for ${count(n)}`, () => { void o.add(name, l.songs).then(() => work.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); clear(); }, 'sel'), no || null as never)];
  }
  /** A button that opens something below it. */
  function fold(label: string, kids: () => HTMLElement[]) { const box = h('div', { class: 'pvs', hidden: true }), b = h('button', { type: 'button', class: 'more', 'aria-expanded': false, onclick: () => { box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden && !box.firstChild) box.append(...kids()); } }, label); return h('div', {}, b, box); }

  /* the lists being worked through; each card is made once and then only told what changed, so that a tap always lands */
  const card = (id: string) => {
    const b = () => o.batches.find(x => x.id === id), name = h('div', { dir: 'auto' }), sub = h('small', { dir: 'auto' }), go = act('Pause', () => { const x = b(); if (x) o.pause(id, !(x.paused || o.doing === 'full')); }), out = button('Stop this list', [icon('x')], () => void o.drop(id)), fillEl = h('i'), nums = h('small'), miss = h('div');
    const meter = h('div', { class: 'meter', role: 'progressbar', 'aria-valuemin': 0 }, fillEl), box = h('div', { class: 'jobbox' }, h('div', { class: 'job' }, h('div', { class: 'top' }, h('div', { class: 'sl' }, name, sub), go, out), meter, nums), miss);
    const draw = (x: Batch) => {
      const over = x.i >= x.n, first = [...o.batches].reverse().find(y => !y.paused && y.i < y.n) === x, now = !over && !x.paused && first && o.doing === 'working' ? o.now : null; name.textContent = x.name;
      sub.textContent = now ? `Looking for ${now.title}` : over ? 'Done' : x.paused ? 'Paused' : !first ? 'Waiting for the list before it' : o.doing === 'offline' ? 'No connection. Goes on by itself later.' : o.doing === 'resting' ? `The lyrics service needs a break. Goes on at ${new Date(o.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: !store.s.hour24 })}.` : o.doing === 'full' ? 'The tablet’s storage is full. Make some room, then tap Resume.' : 'Starting…';
      go.hidden = over; go.textContent = x.paused || o.doing === 'full' ? 'Resume' : 'Pause'; const l = over ? 'Close' : 'Stop this list'; out.title = l; out.setAttribute('aria-label', l);
      fillEl.style.transform = `scaleX(${x.n ? x.i / x.n : 0})`; meter.setAttribute('aria-valuemax', String(x.n)); meter.setAttribute('aria-valuenow', String(x.i)); meter.setAttribute('aria-label', x.name);
      nums.textContent = [`${x.i.toLocaleString()} of ${x.n.toLocaleString()}`, x.found && `${x.found.toLocaleString()} saved`, x.had && `${x.had.toLocaleString()} already there`, x.silent && `${x.silent.toLocaleString()} instrumental`, x.none.length && `${x.none.length.toLocaleString()} not found`].filter(Boolean).join(' · ');
      const lost = over ? x.none.length : 0; fill(miss, lost, () => (lost ? [fold(`Show ${count(lost)} not found`, () => { const list = h('div'); void o.missing(x).then(l => list.append(...l.slice(0, 300).map(song), h('p', { class: 'note' }, 'Spelled as in your list. If you know another spelling, paste that below.'), act('Try them again', () => void o.again(id)))); return [list]; })] : []));
    }; return { box, draw };
  };
  const cards = new Map<string, ReturnType<typeof card>>();
  const jobs = () => {
    for (const [id, c] of cards) if (!o.batches.some(b => b.id === id)) { c.box.remove(); cards.delete(id); }
    o.batches.forEach((b, i) => { let c = cards.get(b.id); if (!c) cards.set(b.id, (c = card(b.id))); if (work.children[i] !== c.box) work.insertBefore(c.box, work.children[i] ?? null); c.draw(b); });
  };

  /* everything saved */
  const q = h('input', { type: 'search', placeholder: 'Search saved songs', 'aria-label': 'Search saved songs' }), rows = h('div', { class: 'rows' }), foot = h('div', { class: 'foot' }); let all: Awaited<ReturnType<Offline['saved']>> = [], hits = all, shown = 0;
  const KIND = ['', 'no timing', 'line by line', 'word by word'];
  const line = (x: (typeof all)[0]) => { const r = x.rec, mine = all.length && r.f & 2 ? 'your own text' : r.f & 1 ? 'picked by you' : r.f & 4 ? 'shifted by you' : KIND[Math.max(0, ...r.c.map(c => c.y))]; let armed = 0; const e = h('div', { class: 'sv' }, h('div', { class: 'sl' }, h('b', { dir: 'auto' }, r.t), h('small', { dir: 'auto' }, [r.a, mine].filter(Boolean).join(' · '))), h('button', { type: 'button', class: 'btn', 'aria-label': `Delete ${r.t}`, onclick: (ev: Event) => { const b = ev.currentTarget as HTMLElement; if (!armed) { b.replaceChildren('Delete'); b.classList.add('wide', 'warn'); armed = window.setTimeout(() => { armed = 0; b.replaceChildren(icon('trash')); b.classList.remove('wide', 'warn'); }, 3000); return; } clearTimeout(armed); e.remove(); all = all.filter(y => y !== x); hits = hits.filter(y => y !== x); shown--; void o.remove(x.keys); } }, icon('trash'))); return e; };
  const page = () => { const next = hits.slice(shown, shown + 40); shown += next.length; rows.append(...next.map(line)); foot.textContent = hits.length ? '' : q.value.trim() ? 'No saved song matches.' : 'Nothing saved yet. Every song you play is kept by itself.'; foot.hidden = !!hits.length && shown >= hits.length; };
  const search = () => { const f = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), w = f(q.value).split(/\s+/).filter(Boolean); hits = w.length ? all.filter(x => { const s = f(`${x.rec.t} ${x.rec.a}`); return w.every(y => s.includes(y)); }) : all; shown = 0; rows.replaceChildren(); page(); }; q.addEventListener('input', search);
  const more = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting) && !shelf.hidden && shown < hits.length) { page(); more.unobserve(foot); more.observe(foot); } }, { rootMargin: '600px' }); more.observe(foot);
  function browse(on: boolean) { main.hidden = on; shelf.hidden = !on; (el.closest('.page') as HTMLElement | null)?.scrollTo(0, 0); if (on) { q.value = ''; void o.saved().then(x => { all = x; search(); }); } else update(); }
  shelf.append(h('div', { class: 'acts' }, button('Back', [icon('caret-left')], () => browse(false)), q), rows, foot);

  /* asking before everything goes */
  let asking = false; const wipe = (keep: boolean) => { asking = false; void o.remove(undefined, keep).then(update); };
  const ending = (n: number, mine: number) => fill(end, [asking, !n, mine, o.safe], () => (!n ? [] : !asking ? [row('Delete saved lyrics', o.safe === false ? 'If the tablet runs out of space, Android may clear them by itself.' : 'Songs you play afterwards are kept again.', act('Delete all', () => { asking = true; void update(); }))]
    : [h('div', { class: 'job ask', role: 'alertdialog', 'aria-label': 'Delete saved lyrics' }, h('div', { class: 'sum' }, `Delete the lyrics of ${count(n)}?`), h('p', { class: 'note' }, mine ? `${count(mine)} among them ${mine === 1 ? 'has' : 'have'} lyrics or a shift set by you.` : 'They come back when you play the songs with a connection.'), h('div', { class: 'acts' }, act('Cancel', () => { asking = false; void update(); }), !!mine && mine < n && act('Keep mine', () => wipe(true)), act('Delete all', () => wipe(false), 'warn')))]));

  /* what changes while the page is open */
  const update = async () => {
    const s = store.s, m = p.media, up = o.coming, done = up.filter(c => c.as === 'had' || c.as === 'found').length, none = up.filter(c => c.as === 'none').length, who = m?.appLabel ?? '';
    coming.textContent = 'Saves the next songs of a playlist while Afterglow is open. ' + (!m ? 'Works with players that say what comes next. Some keep it to themselves.' : !up.length ? `${who} isn’t saying what comes next. Other players may, or bring the playlist as a list below.` : !s.ahead ? `${who} names ${count(up.length)}.` : `${who} names ${count(up.length)}: ${done} saved${none ? `, ${none} not found` : ''}${o.doing === 'offline' ? '. No connection right now' : ''}.`);
    fill(brought, [o.brought], () => (o.brought ? [h('div', { class: 'job' }, h('div', { class: 'sl' }, h('div', { dir: 'auto' }, o.brought.name || 'Shared with Afterglow')))] : [])); if (o.brought) { const box = brought.firstElementChild as HTMLElement & { of?: unknown }; if (box.of !== o.brought) { box.of = o.brought; if (!shelf.hidden) browse(false); let w: Way | undefined; const b = o.brought, inner = h('div'); box.append(inner); const away = () => { o.brought = null; void update(); }, draw = () => inner.replaceChildren(...preview(b.text, b.name || 'Shared list', w, x => { w = x; draw(); }, away, away).filter((x): x is HTMLElement => !!x)); draw(); el.closest('.page')?.scrollTo(0, 0); } }
    const lib = p.library.length, busy = o.batches.some(b => b.from === 'tablet' && b.i < b.n), native = p.source.native, may = p.perms.library;
    fill(tablet, [lib, busy, native, may], () => [row('Songs on this tablet', !native ? 'In the tablet app this covers the music files stored on it.' : !may ? 'Afterglow needs to see the audio files for this.' : !lib ? 'No music files found.' : `${count(lib)} in the library.${busy ? ' Being saved, see above.' : ''}`, native && !may && act('Allow', () => p.send('openSetting', { id: 'library' })), native && may && lib > 0 && !busy && act('Save all', () => { const l: Listed[] = o.tablet(); void o.add('Songs on this tablet', l, 'tablet').then(() => work.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); }))]);
    jobs(); const n = await o.sums(); if (!shelf.hidden) return; total.textContent = n.songs ? `${count(n.songs)} saved` : 'Nothing saved yet'; sums.textContent = `${n.songs ? `${size(n.bytes)}. ` : ''}Every song you play is kept by itself and shows without a connection.`; look.hidden = !n.songs; ending(n.songs, n.mine);
  };
  main.append(brought, h('div', { class: 'srow' }, h('div', { class: 'sl' }, total, sums), h('div', { class: 'sc' }, look)), work, h('div', { class: 'srow' }, h('div', { class: 'sl' }, h('div', {}, 'Songs coming up'), coming), h('div', { class: 'sc' }, sw)), tablet,
    h('h3', {}, 'Save a playlist'), h('p', { class: 'note' }, 'Paste a list of songs, or share one to Afterglow from another app. CSV exports, M3U playlists and tracklists copied from a web page work too.'), ta, read, h('div', { class: 'acts' }, file, pick), end);
  el.append(main, shelf);

  // The settings throw the page away without telling: notice it, and stop listening.
  let was = false, soon = 0; const poke = () => { if (el.isConnected) was = true; else if (was) return stop(); soon ||= window.setTimeout(() => { soon = 0; void update(); }, 120); }, from: [EventTarget, string][] = [[o, 'change'], [p, 'library'], [p, 'change']], stop = () => { for (const [t, n] of from) t.removeEventListener(n, poke); more.disconnect(); clearTimeout(soon); clearTimeout(timer); if (last === stop) last = null; };
  for (const [t, n] of from) t.addEventListener(n, poke); last = stop; reread(); void update(); if (p.source.native && p.perms.library && !p.library.length) p.send('scanLibrary'); return el;
}
