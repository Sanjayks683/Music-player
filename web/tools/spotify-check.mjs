import path from 'node:path';

/** Exercise the mobile sheet using the same events that StageHost sends. */
export async function checkSpotify(page, shots, ok) {
  const emit = (event, data) => page.evaluate(([event, data]) => window.__native(event, data), [event, data]);
  const back = () => page.evaluate(() => window.__back());
  const button = name => page.locator('.sp-sheet').getByRole('button', { name, exact: true });
  const track = { id: 'other', uri: 'spotify:track:other', title: 'Ocean', artist: 'Waves', album: 'Blue', duration: 210, art: '' };
  const album = { id: 'blue', uri: 'spotify:album:blue', name: 'Blue', artist: 'Waves', art: '', kind: 'album' };
  await page.setViewportSize({ width: 390, height: 844 });
  await emit('spotify', { connected: true, displayName: 'Listener', userId: 'listener' });
  await emit('spotifyHome', { ok: true, topTracks: [track], recent: [track], savedTracks: [] });
  await emit('spotifyPlayback', { trackId: 'playing', liked: false });
  await page.keyboard.press('s');
  await button('Open now playing').click();
  for (const [width, height] of [[390, 844], [740, 360], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {}))));
    const fits = await page.evaluate(() => {
      const elements = document.querySelectorAll('.sp-player button:not(.sp-open), .sp-player input');
      return Array.from(elements).every(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
      });
    });
    ok(fits, `Spotify Now Playing controls fit at ${width} × ${height}`);
    await page.screenshot({ path: path.join(shots, `spotify-player-${width}.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Next').click();
  await button('Sleep timer').click();
  await back();
  ok(await page.locator('.sp-expanded').isVisible() && !await page.locator('.sp-modal-bg').count(), 'Back closes only the sleep timer');
  await back();
  ok(await page.evaluate(() => window.sent.some(([key]) => key === 'next')) && !await page.locator('.sp-expanded').count(), 'Next reaches Android and Back minimizes the player');
  await button('Search').click();
  await page.screenshot({ path: path.join(shots, 'spotify-search.png') });
  const search = page.getByRole('searchbox', { name: 'Search Spotify' });
  await search.fill('ocean');
  await page.waitForFunction(() => window.sent.some(([key, data]) => key === 'spotifySearch' && data.query === 'ocean'));
  await emit('spotifyResults', { query: 'ocean', ok: true, tracks: [track], albums: [album] });
  await button('Like Ocean').click();
  await emit('spotifySavedMap', { map: { other: true } });
  await emit('spotifyMutated', { kind: 'like', id: 'other', ok: true, save: true });
  ok(await page.evaluate(() => {
    const p = window.__app.player;
    return p.spotifyPlayback.trackId === 'playing' && !p.spotifyPlayback.liked && p.spotifySavedIds.has('other');
  }), 'Saving another song keeps the active track');
  await page.locator('.sp-card').filter({ hasText: 'Blue' }).click();
  await emit('spotifyCollection', { ...album, ok: true, tracks: [track] });
  await emit('spotifyCollection', { ...album, uri: 'spotify:album:old', ok: true, tracks: [] });
  ok(await button('Like Ocean').isVisible() && await page.locator('.sp-col-title').isVisible(), 'Late album response cannot replace the selected collection');
  await emit('spotifyHome', { ok: true, savedAlbums: [album] });
  await button('Saved').click();
  ok(await page.evaluate(() => window.sent.some(([key, data]) => key === 'spotifySaveAlbum' && data.id === 'blue' && !data.save)), 'Saved album action reflects refreshed library state');
  await back();
  ok(await search.inputValue() === 'ocean' && await button('Like Ocean').isVisible(), 'Back restores search results');
  await page.keyboard.press('Escape');
  ok(await search.inputValue() === '' && await button('Focus').isVisible(), 'Escape clears search and shows browse categories');
}
