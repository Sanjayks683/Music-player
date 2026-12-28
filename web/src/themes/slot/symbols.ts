/** Our own reel symbols, used when no word on the row has an icon and while the reels idle. 256-unit box, filled. */
import type { Icon } from '../../core/icons';
const f = (n: number) => n.toFixed(1);
const circle = (x: number, y: number, r: number, hole = false) => `M${f(x - r)},${f(y)}a${r},${r},0,1,${hole ? 0 : 1},${2 * r},0a${r},${r},0,1,${hole ? 0 : 1},${-2 * r},0Z`;
/** Polygon with softened corners. */
function soft(pts: [number, number][], r: number) {
  let d = ''; const n = pts.length;
  pts.forEach((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), ra = Math.min(r, la / 2), rb = Math.min(r, lb / 2); const x1 = p[0] + ((a[0] - p[0]) * ra) / la, y1 = p[1] + ((a[1] - p[1]) * ra) / la, x2 = p[0] + ((b[0] - p[0]) * rb) / lb, y2 = p[1] + ((b[1] - p[1]) * rb) / lb; d += `${i ? 'L' : 'M'}${f(x1)},${f(y1)}Q${f(p[0])},${f(p[1])},${f(x2)},${f(y2)}`; });
  return d + 'Z';
}
const star = (k: number, R: number, r: number, turn = -Math.PI / 2) => Array.from({ length: k * 2 }, (_, i): [number, number] => { const q = i % 2 ? r : R, a = turn + (i * Math.PI) / k; return [128 + Math.cos(a) * q, 132 + Math.sin(a) * q]; });
const leaf = (a: number) => { const x = 128 + Math.cos(a) * 44, y = 112 + Math.sin(a) * 44; return circle(x, y, 37); };
export const SYMBOLS: Icon[] = [
  { id: 'reel-star', d: soft(star(5, 112, 50), 15) },
  { id: 'reel-gem', d: soft([[70, 48], [186, 48], [236, 108], [128, 228], [20, 108]], 14) + 'M84,100L128,176L172,100Z' },
  { id: 'reel-seven', d: soft([[50, 34], [208, 34], [208, 76], [138, 224], [84, 224], [150, 84], [90, 84], [90, 104], [50, 104]], 9) },
  { id: 'reel-cherry', d: circle(76, 178, 47) + circle(178, 186, 47) + 'M66,136C74,92,112,46,176,26a8,8,0,0,1,10,10C176,70,178,106,186,142L170,143C163,112,161,84,164,56C124,76,94,104,82,139Z' },
  { id: 'reel-bell', d: 'M128,20a16,16,0,0,1,16,16v6c38,8,62,40,62,82v42l20,28a9,9,0,0,1-7,14H37a9,9,0,0,1-7-14l20-28V124c0-42,24-74,62-82v-6A16,16,0,0,1,128,20ZM98,220h60a30,28,0,0,1-60,0Z' },
  { id: 'reel-clover', d: [45, 135, 225, 315].map(a => leaf((a * Math.PI) / 180)).join('') + circle(128, 112, 26) + 'M122,140h14c2,34,14,58,36,76l-14,14C134,208,122,178,122,140Z' },
  { id: 'reel-spark', d: 'M128,14C136,88,168,120,242,128C168,136,136,168,128,242C120,168,88,136,14,128C88,120,120,88,128,14Z' },
  { id: 'reel-note', d: circle(84, 190, 38) + 'M104,190V46a10,10,0,0,1,8-10L200,16a8,8,0,0,1,10,8V56a10,10,0,0,1-8,10L122,86V190Z' },
];
