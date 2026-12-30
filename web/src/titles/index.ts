/** Opening titles: a song begins like a film. When there is time before the first line, the cover stands in space as a lit card
 *  and the title rises beside it; otherwise a small caption slides in. A quiet credit closes the song. */
import { clamp, outCubic, outQuint, smooth, spring } from '../core/anim';
import { rgba } from '../core/color';
import { cleanTitle } from '../core/lyrics';
import { isCased, scriptOf } from '../core/text';
import type { Env, Frame, Song } from '../core/types';

export interface TitleInfo { title: string; artist: string; album: string; duration: number }
const el = (cls: string, css: string, ...kids: Node[]) => { const d = document.createElement('div'); d.className = cls; d.style.cssText = css; d.append(...kids); return d; };
const LONGEST = 4.2, CAPTION = 4.0;

export class Titles {
  private info: TitleInfo | null = null; private song: Song | null = null; private img: ImageBitmap | null = null; private born = -1; private capAt = -1; private stamp = ''; private live = '';
  private glow = el('', 'position:absolute;border-radius:50%'); private card = el('', 'position:absolute;border-radius:22px;overflow:hidden;will-change:transform'); private art = document.createElement('canvas'); private sheen = el('', 'position:absolute;inset:-20%;mix-blend-mode:screen'); private text = el('', 'position:absolute;display:flex;flex-direction:column;justify-content:center'); private words: HTMLElement[] = []; private name = el('', 'line-height:1.14;text-wrap:balance'); private rule = el('', 'height:2px;border-radius:1px;transform-origin:0 50%'); private who = el('', 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden');
  private big: HTMLElement; private cap: HTMLElement; private capArt = document.createElement('canvas'); private capT = el('', 'font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'); private capA = el('', 'opacity:.66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'); private end = el('', 'position:absolute;left:0;right:0;text-align:center;opacity:0');
  constructor(host: HTMLElement, private env: Env) {
    this.art.style.cssText = this.capArt.style.cssText = 'display:block;width:100%;height:100%'; this.art.width = this.art.height = 1024; this.capArt.width = this.capArt.height = 256; this.card.append(this.art, this.sheen); this.text.append(this.name, this.rule, this.who);
    this.big = el('titles', 'position:absolute;inset:0;perspective:1500px;visibility:hidden', this.glow, this.card, this.text);
    const box = el('', 'width:72px;height:72px;border-radius:14px;overflow:hidden;flex:none', this.capArt), col = el('', 'min-width:0;font-size:19px;line-height:1.35', this.capT, this.capA);
    this.cap = el('caption', 'position:absolute;left:44px;bottom:44px;max-width:min(560px,70%);display:flex;gap:18px;align-items:center;visibility:hidden', box, col); host.append(this.big, this.cap, this.end); this.capT.dir = this.capA.dir = this.name.dir = this.who.dir = 'auto';
  }
  setTrack(i: TitleInfo | null) { const k = i ? `${i.title}|${i.artist}` : ''; if (k === this.stamp) { this.info = i; return; } this.stamp = k; this.info = i; this.born = -1; this.capAt = i ? -2 : -1; this.fill(); }
  setCover(img: ImageBitmap | null) { this.img = img; for (const c of [this.art, this.capArt]) { const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height); if (img) { const s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, c.width, c.height); } } (this.capArt.parentElement as HTMLElement).style.display = img ? '' : 'none'; this.fill(); }
  setSong(s: Song | null) { this.song = s; }
  restyle() { this.fill(); }
  private measureCtx = document.createElement('canvas').getContext('2d');
  private fitTitleSize(title: string, weight: number, family: string, maxW: number, want: number, tall: boolean) {
    const minSz = 22;
    let size = Math.max(minSz, want);
    const ctx = this.measureCtx;
    if (!ctx || maxW <= 40) return size;
    // Leave headroom for the gentle exit zoom and perspective drift without ever clipping past the viewport edge.
    const safeW = maxW * 0.84;
    const words = title.split(/\s+/).filter(Boolean);
    const longest = words.reduce((a, b) => (b.length > a.length ? b : a), title || ' ');
    const linesBudget = tall ? 2.4 : 2.15;
    for (let pass = 0; pass < 3; pass++) {
      ctx.font = `${weight} ${size}px ${family}`;
      const wordW = ctx.measureText(longest).width * 1.03;
      const fullW = ctx.measureText(title).width;
      const fitWord = wordW > safeW ? size * (safeW / wordW) : size;
      const fitFull = fullW > safeW * linesBudget ? size * ((safeW * linesBudget) / fullW) : size;
      const next = Math.max(minSz, Math.min(size, fitWord, fitFull));
      if (Math.abs(next - size) < 0.5) { size = next; break; }
      size = next;
    }
    return size;
  }
  private fill() {
    const { env, info } = this, C = env.colors; if (!info) return;
    const title = cleanTitle(info.title), sc = scriptOf(title), tall = env.h > env.w, u = Math.min(env.w, env.h * 1.6);
    const side = (tall ? Math.min(env.w * 0.56, env.h * 0.36) : Math.min(env.h * 0.52, env.w * 0.31)) * (this.img ? 1 : 0);
    const cx = tall ? env.w / 2 : this.img ? env.w * 0.28 : 0, cy = tall ? env.h * 0.34 : env.h * 0.47;
    const left = tall ? env.w * 0.07 : this.img ? cx + side / 2 + env.w * 0.05 : env.w * 0.1;
    const width = Math.max(120, tall ? env.w * 0.86 : env.w * 0.92 - left);
    const boxW = this.img || tall ? width : env.w * 0.8;
    const long = [...title].length, fam = env.font.family.replace(/"/g, "'"), weight = Math.min(env.font.max, Math.max(env.font.min, 750));
    const want = clamp(u * 0.092 * Math.min(1.12, (17 / Math.max(9, long)) ** 0.62) * Math.min(env.scale, 1.35), 24, u * 0.11);
    const size = this.fitTitleSize(title, weight, fam, boxW, want, tall);
    this.card.style.width = this.card.style.height = side + 'px'; this.card.style.left = cx - side / 2 + 'px'; this.card.style.top = cy - side / 2 + 'px'; this.card.style.boxShadow = `0 40px 90px rgba(0,0,0,.75),0 0 0 1px ${rgba(C.bright, 0.12)}`; this.sheen.style.background = `linear-gradient(105deg,transparent 40%,${rgba(C.bright, 0.5)} 50%,transparent 60%)`;
    const g = side * 2.3; this.glow.style.cssText = `position:absolute;border-radius:50%;width:${g}px;height:${g}px;left:${cx - g / 2}px;top:${cy - g / 2}px;background:radial-gradient(closest-side,${rgba(C.rimA, 0.42)},${rgba(C.rimB, 0.16)} 55%,transparent)`;
    Object.assign(this.text.style, { left: left + 'px', width: boxW + 'px', top: tall ? cy + side / 2 + env.h * 0.05 + 'px' : '0', height: tall ? 'auto' : env.h * 0.94 + 'px', alignItems: tall || !this.img ? 'center' : 'flex-start', textAlign: tall || !this.img ? 'center' : 'start', gap: size * 0.26 + 'px' });
    this.name.style.cssText = `line-height:1.14;text-wrap:balance;overflow-wrap:break-word;word-break:normal;font:${weight} ${size}px/1.14 ${fam};color:${C.bright};max-width:100%`;
    this.words = (title.split(/\s+/).filter(Boolean).length ? title.split(/\s+/).filter(Boolean) : [info.title]).map(w => { const i = el('', 'display:inline-block;max-width:100%;will-change:transform,opacity'); i.textContent = w; return i; }); this.name.replaceChildren(...this.words.flatMap((w, i) => (i ? [document.createTextNode(' '), w] : [w])));
    this.rule.style.width = Math.min(boxW * 0.6, size * 1.7) + 'px'; this.rule.style.background = C.accent; const who = info.artist.replace(/\s*-\s*Topic$/i, ''); this.who.textContent = isCased(scriptOf(who)) ? who.toUpperCase() : who;
    this.who.style.cssText = `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font:600 ${Math.max(15, size * 0.27)}px/1.4 ${fam};color:${C.text};max-width:100%;letter-spacing:${isCased(scriptOf(who)) ? (who.length > 26 ? '.1em' : '.22em') : '0'}`;
    this.capT.textContent = title; this.capA.textContent = who; this.cap.style.color = C.bright; this.cap.style.fontFamily = env.font.family;
    this.end.style.cssText = `position:absolute;left:6%;right:6%;bottom:${env.h * 0.09}px;text-align:center;opacity:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 ${u * 0.019}px/1.5 ${fam};color:${C.text}`;
    this.end.textContent = `${title}  ·  ${who}`; void sc;
  }
  private show(what: string) { if (this.live === what) return; this.live = what; this.big.style.visibility = what === 'big' ? 'visible' : 'hidden'; this.cap.style.visibility = what === 'cap' ? 'visible' : 'hidden'; if (what !== 'end') this.end.style.opacity = '0'; }

  /** Draws, and returns how visible the lyric layer should be (1 = fully). */
  frame(f: Frame, on: boolean): number {
    const { song, info, env } = this; if (!on || !info || !song) { this.show(''); return 1; } const first = song.lines[0]?.start ?? Infinity, last = song.lines.at(-1)?.end ?? 0, still = env.reduceMotion;
    const out = Math.min(first - 1.15, LONGEST), opens = song.sync !== 'title' && first >= 4.2 && f.t < out + 0.45;
    if (opens) {
      if (this.born < 0) this.born = f.now - clamp(f.t - 0.15, 0, 0.4); this.capAt = -1; const a = f.now - this.born, e = smooth((f.t - out) / 0.45); this.show('big');
      const inn = still ? smooth(a / 0.45) : outQuint(a / 1.05), side = this.card.offsetWidth, float = still ? 0 : Math.sin(f.now * 0.5) * 1.6;
      this.card.style.transform = `translate3d(${(1 - inn) * -side * 0.35}px,${float * 2}px,${(1 - inn) * -420 + e * 180}px) rotateY(${still ? 0 : -54 + inn * 40 + Math.min(a, 9) * 1.1 + e * 12}deg) rotateX(${float * 0.7}deg)`; this.card.style.opacity = String(smooth(a / 0.35) * (1 - e)); this.sheen.style.transform = `translateX(${(clamp((a - 0.5) / 1.2) * 2 - 1) * 90}%)`; this.sheen.style.opacity = String(a > 0.5 && a < 1.8 ? 0.55 : 0);
      this.glow.style.opacity = String(smooth((a - 0.1) / 0.9) * (1 - e) * (0.8 + 0.2 * f.beat.pulse)); this.glow.style.transform = `scale(${0.7 + 0.3 * inn + 0.03 * f.beat.bass})`;
      this.words.forEach((w, i) => { const t = a - 0.32 - i * 0.07, k = still ? smooth(t / 0.32) : spring(t, 160, 20); w.style.transform = still ? '' : `translateY(${(1 - k) * 0.52}em) rotate(${(1 - k) * 2.2}deg)`; w.style.opacity = String(smooth(t / 0.26)); });
      const n = this.words.length * 0.07; this.rule.style.transform = `scaleX(${outCubic((a - 0.65 - n) / 0.55)})`; const w = clamp((a - 0.75 - n) / 0.55); this.who.style.opacity = String(smooth(w) * 0.92); this.who.style.transform = `translateY(${(1 - outCubic(w)) * 8}px)`;
      this.text.style.opacity = String(1 - e); this.text.style.transform = `translateZ(${e * 70}px) scale(${1 + e * 0.03 + (still ? 0 : Math.min(a, 9) * 0.003)})`; return 0.38 + 0.62 * smooth((f.t - out + 0.45) / 0.5);
    }
    this.born = -1; if (this.capAt === -2 && song.sync !== 'title') this.capAt = f.now; const c = this.capAt >= 0 ? f.now - this.capAt : 99;
    if (c < CAPTION) { this.show('cap'); const i = still ? smooth(c / 0.4) : outQuint(c / 0.8), o = smooth((c - CAPTION + 0.6) / 0.6); this.cap.style.transform = `translateX(${(1 - i) * -46 - o * 24}px)`; this.cap.style.opacity = String(smooth(c / 0.35) * (1 - o)); return 1; }
    const dur = song.duration || info.duration; if (song.sync !== 'title' && dur - last > 5 && f.t > last + 1.6) { this.show('end'); this.end.style.opacity = String(0.75 * smooth((f.t - last - 1.6) / 1.4) * (1 - smooth((f.t - dur + 1.6) / 1.2))); return 1; }
    this.show(''); return 1;
  }
}
