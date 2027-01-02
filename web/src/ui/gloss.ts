/** The translation on screen: a quiet line under the lyrics, and its settings page. */
import './gloss.css';
import { nameOf, scriptFor } from '../app/gloss';
import type { Player } from '../app/player';
import { store } from '../app/settings';
import { canRomanize } from '../core/romanize';
import { isRtl, lineBoost } from '../core/text';
import type { Frame } from '../core/types';
import { button, h, icon } from './dom';

/** Seconds a line may come early, stay after its end, and stay when more singing follows soon. */
const EARLY = 0.22, STAY = 1.6, BRIDGE = 4;
/** Which line's meaning belongs on screen at this moment, or -1. */
export function lineNow(f: Pick<Frame, 'cur' | 't'>, lines: { start: number; end: number }[]): number {
  const i = f.cur.line, next = lines[i + 1]; if (next && next.start - f.t < EARLY) return i + 1; if (i < 0) return -1;
  // Through a breath it stays, through a solo it goes.
  return f.t < lines[i].end + (next && next.start - lines[i].end < BRIDGE ? BRIDGE : STAY) ? i : -1;
}

export class GlossLine {
  private now = ''; private p1: HTMLElement | null = null;
  constructor(protected p: Player, readonly el: HTMLElement) { const f = () => this.room(); store.on(f); p.gloss.addEventListener('change', f); p.addEventListener('change', f); f(); }
  /** Some styles have to move up a little for captions. They stay there for the whole song, however long its lines are. */
  private room() {
    const s = store.s, song = this.p.song, k = Math.min(1.3, Math.max(0.85, s.scale)), sing = s.sing && !!song && song.sync !== 'title' && song.lines.some(l => l.words.some(w => canRomanize(w.script)));
    document.documentElement.style.setProperty('--gk', String(k)); const gloss = s.gloss && this.p.gloss.lines.some(Boolean); this.p.stage.setRoom(s.lyricsOn ? Math.round((sing ? 40 : 0) * k + (gloss ? 40 * k + 26 : sing ? 14 : 0)) : 0);
  }
  frame(f: Frame) {
    const g = this.p.gloss, song = this.p.stage.song, on = store.s.gloss && store.s.lyricsOn && !!song && song.sync !== 'title' && song === g.song, i = on ? lineNow(f, song.lines) : -1, text = (i >= 0 && g.lines[i]) || '';
    if (text !== this.now) this.set(text, f.seeked || store.s.reduceMotion);
  }
  private set(text: string, fast: boolean) {
    this.now = text; const old = this.p1; this.p1 = null; if (old) { const a = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fast ? 90 : 170, easing: 'ease-out', fill: 'forwards' }); a.onfinish = () => old.remove(); }
    if (!text) return; const script = scriptFor(store.s.glossTo), e = (this.p1 = h('p', { dir: isRtl(script) ? 'rtl' : 'ltr', lang: store.s.glossTo, style: `line-height:${(1.32 * Math.min(1.15, lineBoost(script))).toFixed(2)}` }, text)); this.el.append(e);
    // Two rows at most: a long line gets smaller before it is cut.
    for (const c of ['mid', 'low']) { if (e.scrollHeight <= e.clientHeight + 2) break; e.className = c; }
    e.animate([{ opacity: 0, transform: fast ? 'none' : 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: fast ? 90 : 300, delay: old && !fast ? 70 : 0, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
  }
}

/** What the translator knows, for when there is no tablet to ask. */
const KNOWN = 'af ar be bg bn ca cs cy da de el en eo es et fa fi fr ga gl gu he hi hr ht hu id is it ja ka kn ko lt lv mk ml mr ms mt nl no pa pl pt ro ru sk sl sq sv sw ta te th tl tr uk ur vi zh'.split(' ');
/** English first, then what this tablet and its songs speak, then the rest by name. */
export function inOrder(all: string[], mine: readonly string[] = navigator.languages): { likely: string[]; rest: string[] } {
  const likely = [...new Set(['en', ...mine.map(l => l.toLowerCase().split('-')[0]).map(l => ({ iw: 'he', nb: 'no', fil: 'tl' } as Record<string, string>)[l] ?? l), 'pa', 'ta', 'hi', 'te', 'kn', 'ml', 'ko', 'es'])].filter(c => all.includes(c)); return { likely, rest: all.filter(c => !likely.includes(c)).sort((a, b) => nameOf(a).localeCompare(nameOf(b))) };
}

export function glossPage(p: Player): HTMLElement {
  const native = p.source.native, g = p.gloss, el = h('div', { class: 'gpage' }), now = h('div', { class: 'gnow', role: 'status' }), to = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Language of the translation' }), list = h('div'), get = h('div', { class: 'seg' }); let moreTo = false, moreGet = false, drawn = '';
  const row = (label: string, note: string, ...ctl: (HTMLElement | null)[]) => h('div', { class: 'srow' }, h('div', { class: 'sl' }, h('div', {}, label), note ? h('small', {}, note) : null), h('div', { class: 'sc' }, ctl));
  const toggle = (label: string, note: string, key: 'gloss' | 'glossCell') => { const b = h('button', { type: 'button', role: 'switch', class: 'sw', 'data-key': key, 'aria-label': label, 'aria-checked': store.s[key], onclick: () => store.set({ [key]: !store.s[key] }) }, h('i')); return row(label, note, b); };
  const pill = (name: string, act: () => void, sel?: boolean) => h('button', { type: 'button', class: sel ? 'opt sel' : 'opt', ...(sel === undefined ? {} : { role: 'radio', 'aria-checked': sel }), onclick: () => { act(); draw(); } }, name);
  const draw = () => {
    const s = store.s, t = g.tongue, all = t?.all.length ? t.all : KNOWN, { likely, rest } = inOrder(all), m = p.media, sig = JSON.stringify([s.gloss, s.glossTo, s.glossCell, t, g.state, m?.title, m?.artist, p.status, moreTo, moreGet]); if (sig === drawn) return; drawn = sig;
    el.querySelectorAll<HTMLElement>('.sw').forEach(b => b.setAttribute('aria-checked', String(s[b.dataset.key as 'gloss']))); now.hidden = !s.gloss;
    now.replaceChildren(...(m ? [h('b', { dir: 'auto' }, m.title)] : []), h('span', {}, p.status === 'loading' ? 'Looking for lyrics…' : g.more()));
    to.replaceChildren(...(moreTo ? [...likely, ...rest] : likely.includes(s.glossTo) ? likely : [...likely, s.glossTo]).map(c => pill(nameOf(c), () => store.set({ glossTo: c }), c === s.glossTo)), ...(moreTo ? [] : [pill('More…', () => { moreTo = true; })]));
    if (!native) return; if (!t) return list.replaceChildren(h('p', { class: 'note' }, 'Asking the translator…')); if (!t.all.length) { get.hidden = true; return list.replaceChildren(h('p', { class: 'note' }, 'The translator doesn’t run on this tablet.')); }
    const mb = (c: string, i: 0 | 1) => t.sizes[c]?.[i] ?? (i ? 45 : 35), downloadable = (c: string) => c !== 'en' && (!!t.sizes[c] || t.busy.includes(c) || !!t.errors[c]), here = [...new Set([...t.busy, ...Object.keys(t.errors), ...t.have])].filter(downloadable).sort((a, b) => nameOf(a).localeCompare(nameOf(b))), fetch = (c: string) => p.send('languageGet', { code: c, anyNetwork: store.s.glossCell }), drop = (c: string) => p.send('languageDrop', { code: c });
    list.replaceChildren(...here.map(c => {
      const wait = t.waiting.includes(c), busy = t.busy.includes(c), bad = !busy && t.errors[c], r = row(nameOf(c), wait ? `${s.glossCell ? 'Waits for the internet' : 'Waits for Wi-Fi'}, ${mb(c, 0)} MB` : busy ? `Downloading, ${mb(c, 0)} MB…` : bad ? (bad === 'space' ? 'Not enough free space. It needs about 160 MB while it unpacks.' : 'Couldn’t be downloaded. Check the internet connection.') : `${mb(c, 1)} MB on the tablet`,
        bad ? h('button', { type: 'button', class: 'btn wide', onclick: () => fetch(c) }, 'Try again') : null, bad ? null : button(busy ? `Stop downloading ${nameOf(c)}` : `Delete ${nameOf(c)}`, [icon(busy ? 'x' : 'trash')], () => drop(c))); r.classList.add('lang'); if (bad) r.querySelector('small')!.classList.add('bad'); return r;
    }), here.length ? '' : h('p', { class: 'note' }, 'None yet. A language is downloaded when a song needs it.'));
    const first = ['ta', 'hi', 'te', 'kn', 'ko', 'ja', 'bn', 'mr', 'gu', 'ur', 'es', 'fr'], open = [...new Set([...first.filter(c => all.includes(c)), ...likely, ...rest])].filter(c => c !== 'en' && !!t.sizes[c] && !here.includes(c)); get.hidden = false; get.replaceChildren(...(moreGet ? open : open.slice(0, 6)).map(c => pill(`${nameOf(c)}, ${mb(c, 0)} MB`, () => fetch(c))), ...(moreGet || open.length <= 6 ? [] : [pill('More…', () => { moreGet = true; })]));
  };
  const unknown = ['ml', 'pa'].filter(c => !(g.tongue?.all.length ? g.tongue.all : KNOWN).includes(c)).map(nameOf);
  el.append(toggle('Translation line', 'The meaning of each line, quietly under the lyrics. Lines already in that language are left alone.', 'gloss'), now, h('div', { class: 'srow wrap' }, h('div', { class: 'sl' }, h('div', {}, 'Translate to')), to),
    ...(native ? [h('h3', {}, 'Languages on this tablet'), list, h('h3', {}, 'Get another one'), get, toggle('Use mobile data', 'Otherwise languages are downloaded over Wi-Fi only.', 'glossCell')] : []),
    h('p', { class: 'note' }, `Most languages translate on the tablet once downloaded from Google and work offline afterwards. Punjabi and Malayalam translate online with no download and are saved on the tablet for offline replay. A machine is no poet: take its lines as a hint at what is sung.${unknown.length ? ` It doesn’t know ${unknown.join(' and ')} yet.` : ''} For lyrics in Latin letters, Afterglow looks for the original script first and falls back to online transliteration when needed.`));
  if (native) p.send('languages'); draw();
  // The sheet throws pages away without a word: stop listening once this one has gone.
  const off = [store.on(() => tick())], on = (t: EventTarget, n: string) => { t.addEventListener(n, tick); off.push(() => t.removeEventListener(n, tick)); }; let shown = false;
  function tick() { if (el.isConnected) shown = true; else if (shown) return off.forEach(f => f()); draw(); } on(g, 'state'); on(p, 'change'); requestAnimationFrame(tick); return el;
}
