/** Word → icon lookup. REPLACED by the full multilingual dictionary; this stub keeps the same signature. */
import type { Word } from './types';
import { bare } from './text';
export interface Icon { id: string; /** SVG path data in a 256x256 box, filled */ d: string }
const S: Record<string, string> = {
  heart: 'M240,102c0,70-103.79,126.66-108.21,129a8,8,0,0,1-7.58,0C119.79,228.66,16,172,16,102A62.07,62.07,0,0,1,78,40c20.65,0,38.73,8.88,50,23.89C139.27,48.88,157.35,40,178,40A62.07,62.07,0,0,1,240,102Z',
  moon: 'M235.54,150.21a104.84,104.84,0,0,1-37,52.91A104,104,0,0,1,32,120,103.09,103.09,0,0,1,52.88,57.48a104.84,104.84,0,0,1,52.91-37,8,8,0,0,1,10,10,88.08,88.08,0,0,0,109.8,109.8,8,8,0,0,1,10,10Z',
};
export function iconFor(w: Word | string): Icon | null { const k = bare(typeof w === 'string' ? w : w.text); return S[k] ? { id: k, d: S[k] } : null; }
const paths = new Map<string, Path2D>();
export const iconPath = (i: Icon) => { let p = paths.get(i.id); if (!p) paths.set(i.id, (p = new Path2D(i.d))); return p; };
/** Fill an icon in the current fillStyle, `size` px square, top-left at x,y. */
export function drawIcon(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, i: Icon, x: number, y: number, size: number) { c.save(); c.translate(x, y); c.scale(size / 256, size / 256); c.fill(iconPath(i)); c.restore(); }
