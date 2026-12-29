type Kid = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('aria-')) { if (v !== undefined && v !== null) e.setAttribute(k, String(v)); continue; } if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k === 'class') e.className = v as string; else if (k === 'style') e.style.cssText = v as string; else if (k === 'html') e.innerHTML = v as string; else e.setAttribute(k, v === true ? '' : String(v)); }
  for (const k of kids.flat()) if (k) e.append(k); return e;
}
const files = import.meta.glob<string>([
  '/node_modules/@phosphor-icons/core/assets/fill/{play,pause,rewind,fast-forward,palette,lightbulb,push-pin,lock-simple,music-notes,coffee,arrows-in-simple,speaker-high,check-circle,warning-circle,circle,gear-six,squares-four,text-aa,battery-charging,moon-stars}-fill.svg',
  '/node_modules/@phosphor-icons/core/assets/bold/{caret-left,caret-right,x,check,minus,plus,arrow-counter-clockwise,arrow-clockwise,magnifying-glass,shuffle,arrow-square-out,text-t,sliders-horizontal,subtitles,subtitles-slash,arrows-clockwise,waveform,playlist,list-dashes,translate,download-simple,cloud-check,crosshair-simple,trash}-bold.svg'], { eager: true, query: '?raw', import: 'default' });
const map = new Map(Object.entries(files).map(([p, s]) => [p.split('/').pop()!.replace(/-(fill|bold)\.svg$/, ''), s]));
export const icon = (name: string) => { const s = h('span', { class: 'i', 'aria-hidden': 'true' }); s.innerHTML = map.get(name) ?? ''; return s; };
/** 15-second skip glyph: circular arrow with the number inside. */
export const skipIcon = (dir: 1 | -1) => { const s = h('span', { class: 'i', 'aria-hidden': 'true' }); s.innerHTML = `<svg viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"><g transform="${dir < 0 ? '' : 'translate(256 0) scale(-1 1)'}"><path d="M128 48a84 84 0 1 1-73 42"/><path d="M150 20l-30 28 30 28" /></g><text x="128" y="164" text-anchor="middle" font-family="Inter Variable" font-size="82" font-weight="700" fill="currentColor" stroke="none">15</text></svg>`; return s; };
export const button = (label: string, inner: Kid[], onclick: (e: Event) => void, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, 'aria-label': label, title: label, onclick }, inner);
