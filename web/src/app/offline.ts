/** Saves lyrics before they are needed: the songs coming up, the songs on the tablet, and lists the person brings. */
import type { Player } from './player';
import type { Queued } from './source';

export class Offline extends EventTarget {
  constructor(protected p: Player) { super(); }
  /** The player told us what comes next. */
  queue(_tracks: Queued[]) {}
  /** Text or a list file shared from another app. */
  shared(_text: string, _name: string) {}
  visible(_on: boolean) {}
  /** The settings changed. */
  changed() {}
}
