/** What each line means, in the person's language: from the lyrics themselves, the cache, or the translator on the tablet. */
import type { Song } from '../core/types';
import type { Player } from './player';
import type { Tongues, Translated } from './source';

export class Gloss extends EventTarget {
  /** By line index; null where nothing is known. */
  lines: (string | null)[] = []; song: Song | null = null;
  constructor(protected p: Player) { super(); }
  /** A new song is on stage, or none. */
  follow(song: Song | null) { this.song = song; this.lines = song?.lines.map(l => l.tr ?? null) ?? []; this.dispatchEvent(new Event('change')); }
  answer(_t: Translated) {}
  tongues(_t: Tongues) {}
  /** The settings changed. */
  changed() { this.follow(this.song); }
  /** One short sentence for the toast after switching it on. */
  note() { return 'Translation on'; }
}
