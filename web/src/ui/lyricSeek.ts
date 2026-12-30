import type { Player } from '../app/player';
import { cursorAt } from '../core/timing';
import type { Song } from '../core/types';
import { h } from './dom';

function time(seconds: number) {
  const s = Math.floor(Math.max(0, seconds));
  const minutes = Math.floor(s / 60);
  const hours = Math.floor(minutes / 60);
  const mm = hours ? hours + ':' + String(minutes % 60).padStart(2, '0') : minutes;
  return mm + ':' + String(s % 60).padStart(2, '0');
}

/** Sample the words at their actual playback times. Instrumental breaks leave a dotted baseline. */
export function lyricProfile(song: Song | null, duration: number, offset: number, count: number) {
  const heights = new Float32Array(count).fill(0.09);
  if (!song || song.sync === 'title' || !duration) return heights;
  const scale = count / duration;
  for (const word of song.words) {
    const start = (word.start - offset) * scale;
    const end = (word.end - offset) * scale;
    const peak = Math.min(1, 0.34 + word.text.length * 0.085);
    for (let i = Math.max(0, Math.floor(start)); i < Math.min(end, count); i++) {
      const phase = Math.max(0, i - start) / Math.max(1, end - start);
      heights[i] = Math.max(heights[i], peak * (1 - 0.68 * phase));
    }
  }
  return heights;
}

export class LyricSeek {
  private bar = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, class: 'scrub', 'aria-label': 'Song position' });
  private elapsed = h('span');
  private length = h('span');
  private bars = h('div', { class: 'profile', 'aria-hidden': 'true' });
  private preview = h('output', { dir: 'auto', hidden: true });
  private played = h('div', { class: 'profile played', 'aria-hidden': 'true' });
  private rail = h('div', { class: 'rail' }, this.bars, this.played, this.bar, this.preview);
  readonly el = h('div', { class: 'seek' }, this.elapsed, this.rail, this.length);
  private key?: string;
  private dragging = false;
  private song: Song | null = null;
  private duration = 0;
  private offset = 0;

  constructor(private player: Player, wake: () => void) {
    new ResizeObserver(() => this.draw()).observe(this.rail);
    this.bar.addEventListener('input', () => {
      this.dragging = true;
      wake();
      const pos = Number(this.bar.value) * this.duration;
      this.progress(pos);
      const lyricTime = pos + this.offset;
      const cur = cursorAt(this.song, lyricTime);
      const line = this.song?.lines[cur.line];
      const show = line && this.song?.sync !== 'title' && lyricTime <= line.end;
      this.preview.hidden = false;
      this.preview.textContent = show ? line.text : time(pos);
    });
    this.bar.addEventListener('change', () => {
      if (!this.dragging || this.bar.disabled) return;
      this.dragging = false;
      this.preview.hidden = true;
      player.send('seek', { pos: Number(this.bar.value) * this.duration, key: this.key });
      wake();
    });
    this.bar.addEventListener('pointercancel', () => this.cancel());
    this.bar.addEventListener('blur', () => this.cancel());
  }

  cancel() {
    this.dragging = false;
    this.preview.hidden = true;
  }

  sync() {
    const { media, song, stage } = this.player;
    const duration = media?.duration || 0;
    this.bar.disabled = !duration || !media?.canSeek;
    if (this.bar.disabled || this.key !== media?.key || this.duration !== duration) this.cancel();
    this.key = media?.key;
    if (this.song !== song || this.duration !== duration || this.offset !== stage.offset) {
      this.song = song;
      this.duration = duration;
      this.offset = stage.offset;
      this.draw();
    }
    this.length.textContent = duration ? time(duration) : '–:––';
    if (!this.dragging) this.progress(media ? Math.min(duration || Infinity, stage.clock.get()) : 0);
  }

  private progress(pos: number) {
    const ratio = this.duration ? pos / this.duration : 0;
    if (!this.dragging) this.bar.value = String(ratio);
    this.rail.style.setProperty('--played', ratio * 100 + '%');
    this.elapsed.textContent = time(pos);
    this.bar.setAttribute('aria-valuetext', time(pos));
  }

  private draw() {
    const count = Math.max(1, Math.floor(this.rail.clientWidth / 5));
    const heights = lyricProfile(this.song, this.duration, this.offset, count);
    this.bars.replaceChildren(...Array.from(heights, height => h('i', { style: 'height:' + height * 100 + '%' })));
    this.played.replaceChildren(...Array.from(this.bars.children, bar => bar.cloneNode()));
  }
}
