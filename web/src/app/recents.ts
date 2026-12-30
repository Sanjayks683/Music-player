/** Automatic local Recently Played & Most Played history (zero login required) with persistent thumbnail art. */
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
const validArt = (s?: string) => !!s && (/^https:/.test(s) || /^data:image\//.test(s));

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

function save(list: RecentTrack[]): RecentTrack[] {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // If localStorage quota is tight because of data-URL thumbnails, drop oldest art thumbnails first.
    try {
      const trimmed = list.map((x, i) => (i >= 18 && x.art.startsWith('data:') ? { ...x, art: '' } : x));
      localStorage.setItem(KEY, JSON.stringify(trimmed));
      return trimmed;
    } catch { /* storage unavailable */ }
  }
  return list;
}

export function recordRecent(track: { title: string; artist: string; album?: string; duration?: number; art?: string }): RecentTrack[] {
  const title = track.title.trim();
  const artist = track.artist.trim();
  if (!title) return loadRecents();
  const id = `${norm(title)}|${norm(artist)}`;
  const cur = loadRecents();
  const prev = cur.find(x => x.id === id);
  const art = validArt(track.art) ? track.art! : prev?.art ?? '';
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
  return save(next);
}

/** Updates the cached album art thumbnail once async cover decoding finishes. */
export function updateRecentArt(title: string, artist: string, art: string): RecentTrack[] {
  if (!title.trim() || !validArt(art)) return loadRecents();
  const id = `${norm(title)}|${norm(artist)}`;
  const cur = loadRecents();
  let changed = false;
  const next = cur.map(x => {
    if (x.id === id && x.art !== art) { changed = true; return { ...x, art }; }
    return x;
  });
  return changed ? save(next) : cur;
}

export function mostPlayedRecents(list = loadRecents(), limit = 8): RecentTrack[] {
  return [...list]
    .filter(x => x.plays >= 2)
    .sort((a, b) => b.plays - a.plays || b.playedAt - a.playedAt)
    .slice(0, limit);
}
