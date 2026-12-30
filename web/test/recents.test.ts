import { beforeEach, expect, it } from 'vitest';
import { loadRecents, mostPlayedRecents, recordRecent, updateRecentArt } from '../src/app/recents';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
});

it('records deduplicated local recents newest-first, updates async art thumbnails, and computes most played', () => {
  recordRecent({ title: 'Passionfruit', artist: 'Drake', album: 'More Life', duration: 298, art: 'https://i.scdn.co/a.jpg' });
  recordRecent({ title: 'Kesariya', artist: 'Pritam', album: 'Brahmastra', duration: 268, art: '' });
  updateRecentArt('Kesariya', 'Pritam', 'data:image/jpeg;base64,/9j/4AAQ');
  recordRecent({ title: 'Passionfruit', artist: 'Drake', duration: 298, art: '' });
  const list = loadRecents();
  expect(list.length).toBe(2);
  expect(list[0].title).toBe('Passionfruit');
  expect(list[0].plays).toBe(2);
  expect(list[0].art).toBe('https://i.scdn.co/a.jpg');
  expect(list[1].art).toBe('data:image/jpeg;base64,/9j/4AAQ');
  const rep = mostPlayedRecents(list);
  expect(rep.map(x => x.title)).toEqual(['Passionfruit']);
});
