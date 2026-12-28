/** Currency of the device's region, and digits that roll like a counter. */
import type { Env } from '../../core/types';
import { drawWord, shape, type Ctx } from '../../core/layout';
import { fontCss } from '../../core/fonts';
import { clamp } from '../../core/anim';

const EUR = 'AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' ');
const BY: Record<string, [string, number]> = { US: ['USD', 1], IN: ['INR', 20], GB: ['GBP', 1], JP: ['JPY', 100], KR: ['KRW', 1000], CN: ['CNY', 5], TW: ['TWD', 25], HK: ['HKD', 6], SG: ['SGD', 1], MY: ['MYR', 3], TH: ['THB', 25], ID: ['IDR', 10000], PH: ['PHP', 40], VN: ['VND', 20000], AU: ['AUD', 1], NZ: ['NZD', 1], CA: ['CAD', 1], MX: ['MXN', 15], BR: ['BRL', 4], AE: ['AED', 3], SA: ['SAR', 3], EG: ['EGP', 30], IL: ['ILS', 3], TR: ['TRY', 25], ZA: ['ZAR', 15], NG: ['NGN', 900], KE: ['KES', 100], CH: ['CHF', 1], SE: ['SEK', 8], NO: ['NOK', 8], DK: ['DKK', 6], PL: ['PLN', 3], CZ: ['CZK', 20], UA: ['UAH', 30], LK: ['LKR', 200], BD: ['BDT', 90], PK: ['PKR', 200], NP: ['NPR', 100] };
interface Glyph { /** decimal place this digit shows, or null for a fixed character */ p: number | null; ch: string }
export class Money {
  readonly unit: number; readonly dec: number; private f: Intl.NumberFormat; private tpl = new Map<number, Glyph[]>();
  constructor() {
    const lang = navigator.language || 'en-US'; let region = 'US'; try { region = new Intl.Locale(lang).maximize().region ?? 'US'; } catch { /* keep the default */ }
    const [cur, unit] = EUR.includes(region) ? (['EUR', 1] as [string, number]) : BY[region] ?? BY.US; this.unit = unit;
    // Latin digits everywhere, so every digit can roll; no cents where amounts run into the hundreds.
    const make = (o: Intl.NumberFormatOptions) => { for (const l of [lang.split('-u-')[0], 'en-US']) for (const display of ['narrowSymbol', 'symbol'] as const) try { return new Intl.NumberFormat(l, { style: 'currency', currency: cur, currencyDisplay: display, numberingSystem: 'latn', ...o } as Intl.NumberFormatOptions); } catch { /* try the next */ } return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }); };
    this.f = make({}); if (unit >= 20 && this.f.resolvedOptions().maximumFractionDigits) this.f = make({ maximumFractionDigits: 0, minimumFractionDigits: 0 }); this.dec = this.f.resolvedOptions().maximumFractionDigits ?? 2;
  }
  /** Rounds to something a person would send. */
  nice(x: number) { const v = x * this.unit; if (this.dec === 0) { const m = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1); return Math.max(m, Math.round(v / m) * m); } return Math.round(v * 20) / 20; }
  private template(value: number): Glyph[] {
    const digits = Math.max(1, Math.floor(Math.log10(Math.max(1, value))) + 1); let t = this.tpl.get(digits); if (t) return t; let int = digits, frac = 0; t = [];
    for (const part of this.f.formatToParts(10 ** (digits - 1))) for (const ch of part.value) { if (part.type === 'integer') t.push({ p: --int, ch: '' }); else if (part.type === 'fraction') t.push({ p: --frac, ch: '' }); else if (!/[\u200e\u200f\u061c]/.test(ch)) t.push({ p: null, ch: ch === '\u00a0' || ch === '\u202f' ? ' ' : ch === '￥' ? '¥' : ch }); }
    this.tpl.set(digits, t); return t;
  }
  /** Draws (or, with c = null, only measures) `value`, digits rolling between numbers. x = left edge, y = baseline. */
  draw(c: Ctx | null, env: Env, value: number, x: number, y: number, size: number, weight: number, color: string, sign = ''): number {
    const font = fontCss(env, size, weight), unit = 10 ** -this.dec, val = Math.max(0, value), n = val / unit + 1e-6, whole = Math.floor(n), roll = n - whole, ease = roll * roll * (3 - 2 * roll); let dw = 0; for (let i = 0; i < 10; i++) dw = Math.max(dw, shape(String(i), font, size).w); const x0 = x;
    if (c) c.fillStyle = color; const ga = c ? c.globalAlpha : 1;
    if (sign) { const s = shape(sign, font, size); if (c) drawWord(c, s, x, y); x += s.w + size * 0.02; }
    for (const g of this.template(val + unit / 2)) {
      if (g.p === null) { const s = shape(g.ch, font, size); if (c) drawWord(c, s, x, y); x += s.w; continue; }
      if (c) {
        // Odometer: the last digit turns, and pulls the next one along only while it passes from 9 to 0.
        const k = 10 ** (g.p + this.dec), d = Math.floor(whole / k) % 10, u = whole % k === k - 1 ? ease : 0;
        const put = (k: number, dy: number, a: number) => { if (a < 0.02) return; const s = shape(String(k), font, size); c.globalAlpha = ga * a; drawWord(c, s, x + (dw - s.w) / 2, y + dy); };
        put(d, -u * size * 0.42, (1 - u) ** 1.4); if (u > 0.01) put((d + 1) % 10, (1 - u) * size * 0.42, u ** 1.4);
      }
      x += dw;
    }
    if (c) c.globalAlpha = ga; return x - x0;
  }
}
