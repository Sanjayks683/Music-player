/** The whole song as a list. Tap a line and the music goes there. */
import type { Player } from '../app/player';
import { button, h, icon } from './dom';

export class WordsSheet {
  readonly el = h('div', { class: 'sheet words', role: 'dialog', 'aria-label': 'All lyrics' });
  constructor(protected p: Player, private onClose: () => void) { this.el.append(h('header', {}, h('h2', {}, 'Lyrics'), button('Close', [icon('x')], () => this.close()))); }
  open(host: HTMLElement) { host.append(this.el); requestAnimationFrame(() => this.el.classList.add('on')); }
  close() { this.el.classList.remove('on'); setTimeout(() => this.el.remove(), 300); this.onClose(); }
}
