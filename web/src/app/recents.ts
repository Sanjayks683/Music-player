/** Automatic local Recently Played & Most Played history (zero login required). */
export interface RecentTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  art: string;
  plays: number;
  playedAt: number;
}

const KEY = 'afterglow.recents';
const MAX = 40;

const norm = (s: string) => s.trim().toLowerCase();

export function loadRecents(): RecentTrack[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is RecentTrack => !!x && typeof x.title === 'string' && x.title.trim().length > 0)
      .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
      .slice(0, MAX);
  } catch {
    return [];
  }
}

export function recordRecent(track: { title: string; artist: string; album?: string; duration?: number; art?: string }): RecentTrack[] {
  const title = track.title.trim();
  const artist = track.artist.trim();
  if (!title) return loadRecents();
  const id = `${norm(title)}|${norm(artist)}`;
  const cur = loadRecents();
  const prev = cur.find(x => x.id === id);
  const art = track.art && /^https:|^data:/.test(track.art) ? track.art : prev?.art ?? '';
  const next: RecentTrack[] = [
    {
      id,
      title,
      artist,
      album: track.album?.trim() || prev?.album || '',
      duration: track.duration || prev?.duration || 0,
      art,
      plays: (prev?.plays ?? 0) + 1,
      playedAt: Date.now(),
    },
    ...cur.filter(x => x.id !== id),
  ].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
  return next;
}

export function mostPlayedRecents(list = loadRecents(), limit = 8): RecentTrack[] {
  return [...list]
    .filter(x => x.plays >= 2)
    .sort((a, b) => b.plays - a.plays || b.playedAt - a.playedAt)
    .slice(0, limit);
}
