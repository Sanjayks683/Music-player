/** Compact per-song S Pen / touch live doodle persistence so glowing drawings replay in sync with the song. */
export interface DoodlePoint { t: number; x: number; y: number; w: number; g: 0 | 1 }

const PREFIX = 'afterglow.doodle.';
const INDEX_KEY = 'afterglow.doodle.index';
const MAX_SONGS = 24;
const MAX_PTS = 360;

const safeKey = (songKey: string) => PREFIX + songKey.toLowerCase().replace(/[^a-z0-9|]+/g, '_').slice(0, 72);

function readIndex(): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(INDEX_KEY) ?? '[]');
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}

export function loadDoodle(songKey: string): DoodlePoint[] {
  if (!songKey) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(safeKey(songKey)) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p): p is [number, number, number, number, number] => Array.isArray(p) && p.length === 5)
      .map(([t, x, y, w, g]) => ({ t, x, y, w, g: g ? 1 : 0 }));
  } catch { return []; }
}

export function saveDoodle(songKey: string, pts: DoodlePoint[]): void {
  if (!songKey) return;
  const k = safeKey(songKey);
  try {
    const idx = readIndex().filter(x => x !== k);
    if (!pts.length) {
      localStorage.removeItem(k);
      localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
      return;
    }
    const trimmed = pts.slice(-MAX_PTS).map(p => [+p.t.toFixed(2), +p.x.toFixed(4), +p.y.toFixed(4), +p.w.toFixed(2), p.g]);
    localStorage.setItem(k, JSON.stringify(trimmed));
    idx.push(k);
    while (idx.length > MAX_SONGS) {
      const old = idx.shift()!;
      localStorage.removeItem(old);
    }
    localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch { /* quota exceeded */ }
}

export function clearDoodle(songKey: string): void {
  saveDoodle(songKey, []);
}
