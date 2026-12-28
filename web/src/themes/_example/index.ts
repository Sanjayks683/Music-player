/** Minimal reference theme showing the contract: current line, centred, words light up as sung. Not in the catalog. */
import type { Env, Frame, Song, ThemeInstance, ThemeModule } from '../../core/types';
import { drawLetters, fitCanvas, layoutWords, makeCanvas, type Block } from '../../core/layout';
import { lineBoost } from '../../core/text';
import { prog, spring } from '../../core/anim';
class Example implements ThemeInstance {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private song: Song | null = null; private blocks = new Map<number, Block>();
  constructor(host: HTMLElement, private env: Env) { this.cv = makeCanvas(host); this.c = this.cv.getContext('2d')!; this.restyle(); }
  setSong(s: Song | null) { this.song = s; this.blocks.clear(); }
  restyle() { fitCanvas(this.cv, this.env); this.blocks.clear(); }
  frame(f: Frame) {
    const { c, env } = this; c.setTransform(env.dpr, 0, 0, env.dpr, 0, 0); c.clearRect(0, 0, env.w, env.h);
    const l = this.song?.lines[f.cur.line]; if (!l) return; const size = Math.min(env.w, env.h * 1.5) * 0.06 * env.scale;
    let b = this.blocks.get(l.i); if (!b) this.blocks.set(l.i, (b = layoutWords(env, l.words, size, env.w * 0.8, { align: 'center', rtl: l.rtl })));
    const lh = size * 1.25 * lineBoost(l.script), x0 = (env.w - b.w) / 2, y0 = env.h / 2 - ((b.rows.length - 1) * lh) / 2 + size * 0.35;
    for (const it of b.items) { const k = spring(f.t - it.word.start, 300, 22); c.fillStyle = k > 0 ? env.colors.text : 'rgba(255,255,255,.2)'; drawLetters(c, it.s, x0 + it.x, y0 + it.row * lh, (i, n) => { const p = prog(f.t, it.word.start + (i / n) * (it.word.end - it.word.start), it.word.start + ((i + 1) / n) * (it.word.end - it.word.start)); return { dy: -8 * Math.sin(p * Math.PI), alpha: 0.35 + 0.65 * p, color: env.colors.text }; }); }
  }
  destroy() { this.cv.remove(); }
}
export default { create: (h, e) => new Example(h, e) } satisfies ThemeModule;
