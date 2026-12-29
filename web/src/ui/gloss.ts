/** The translation on screen: a quiet line under the lyrics, and its settings page. */
import type { Player } from '../app/player';
import type { Frame } from '../core/types';
import { h } from './dom';

export class GlossLine {
  constructor(protected p: Player, readonly el: HTMLElement) {}
  frame(_f: Frame) {}
}
export function glossPage(_p: Player): HTMLElement { return h('div'); }
