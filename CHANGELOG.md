# Changelog

All notable changes to Afterglow are documented in this file.

## [1.4.14] - 2027-01-02

### Fixed

- **Lyric clip export on Android & WebGL2 themes:** Compositing now hooks synchronously into `Stage.tick()` via `addPostDraw` so WebGL2 themes (`Story`, `Neon`, `Ink`, shaders, edge light) never record black frames, and Android streams recorded clips natively into `Movies/Afterglow` via `MediaStore` instead of relying on ignored WebView `blob:` downloads.

### Added

- **Vertical 9:16 clip export & Android Share sheet:** Choose **Full screen** or **Vertical 9:16** (center-cropped without stretching, with a subtle song caption) in **Settings → Sharing**, plus one-tap **Record & Share**.
- **Malayalam (`ml`) & romanized Punjabi/Indian translation fallback:** Added Malayalam alongside Punjabi in `OnlineFallbackEngine` (cached locally for offline replay), distinct romanized Punjabi detection (`pa-Latn`), and online transliteration + translation fallback (including `pa-Latn → pa` Gurmukhi) when no native-script twin exists on LRCLIB.

## [1.4.13] - 2026-12-31

### Fixed

- Show the next track’s lyrics immediately, without toggling subtitles, even when its fonts are still loading or the visual style is mid-transition.
- Keep the incoming visual layer’s lyrics synchronized with the current track during a style change.

## [1.4.12] - 2026-12-31

### Changed

- Tap the Spotify mini-player artwork or title to open Now Playing. Seek, shuffle, repeat, volume, sleep timer, playlist, queue and device controls are available in portrait and landscape.
- Search includes recent queries and mood shortcuts. Android Back and Escape dismiss the active dialog, minimize Now Playing or return to the previous Spotify view.
- Spotify saves, follows and saved-track checks use library URIs. Playlist creation and item edits use the current Web API. Artist pages show matching songs from Search.

### Fixed

- Saving a search result keeps the playing track selected. Late responses for other collections no longer replace the open album or playlist.
- Library refreshes update the action behind the Save and Follow buttons. Playback controls stay available while browsing requests wait for Spotify.
- Lyric requests honor LRCLIB's Retry-After across track changes. Browser checks support offline fixtures and simulated Spotify accounts.

## [1.4.11] - 2026-12-31

### Changed
- Rendering now defaults to Automatic instead of forcing 4K. 4K remains available in Display.
- Rebuilt the now-playing chrome as spatial liquid glass: a floating toolbar capsule, a side tab ornament (Spotify, Styles, Library, Settings), and a single glass player window. Removed the vinyl record and side arrows.
- Settings and Library open as floating glass windows. Settings is cut to eight pages (Appearance, Lyrics, Translation, Downloads, Lock screen, Display, Sharing, Permissions); the Smart shuffle pool, font picker, custom colours, edge-light thickness/glow/colour pickers, frame-rate, brightness, and stage-effect toggles are no longer shown.
- Spotify Home follows Spotify's own layout: avatar menu, title-only shortcut tiles, flat cards, and on phones a floating mini player above a Home / Search / Your Library tab bar.

### Fixed
- Distinguish slowed, live and remixed recordings from studio versions in lyric cache keys and online matching.
- `VocalAligner` now releases a held offset gradually when the audio feed stops mid-line instead of snapping back to the raw clock.
- `VocalAligner` learns a lead as well as a lag: a vocal entry up to `0.4 s` before the next line's timestamp now updates the per-song bias (previously unreachable because the lag branch matched first).
- Hidden Spotify header buttons (Back, Clear) no longer render because of a `display` override.

## [1.4.10] - 2026-12-31

### Fixed
- Cleared stale vocal-band detection after `220 ms` of digital silence in `BeatTracker` so `vocal.active` cannot stick for `1.5 s` when `BeatTap` pauses during silent breaks.
- Included learned per-song bias in `VocalAligner`'s `nextSoon` relaxation check and kept `lastOutT` synchronized while paused so resume never hiccups.
- Clamped trailing word `end` times to the clamped line `end` in `buildSong` so words never overhang into the next line.

### Changed
- Removed the extra floating `.effects` bar above the time player (Cover style and Edge light controls remain neatly in **Settings**), removed the `.storyboard` strip and `.pins` clutter, removed the idle `.persona-pill`, and placed a clean **Smart / Manual + Styles** pill centered in the top bar for maximum unobstructed lyric space and a tighter, cleaner glass player dock.

## [1.4.9] - 2026-12-31

### Added
- **Vocal-aware word sync engine** for line-synced lyrics across all 22 themes:
  - `BeatTracker` now extracts vocal-band activity (`310 Hz – 5.7 kHz`, bands `11..26`) with an adaptive ambient floor, sub-bass kick/hi-hat rejection confidence, `120 ms` hysteresis, and syllable-onset detection (zero new permissions; reuses `BeatTap` spectrum stream).
  - `VocalAligner` gently holds words back during late vocal entries (`0.2×`) and mid-line breaths (`0.42×` after `90 ms`, ignoring brief stop-consonant dips), smoothly glides forward on voiced syllable onsets (`1.65×`), relaxes cleanly before every real line timestamp, enforces strict monotonicity (`[-0.55 s, +0.28 s]` bounds), and learns subtle per-song vocal-entry bias (`±0.28 s`) across consistent lines. Real word-synced (`sync: 'word'`) songs are left untouched.
  - Prosody-aware `buildSong` pacing for line-synced lyrics: tighter short function words, phrase-end sustain, intra-line punctuation breath pauses, and a cap against dragging short lines across long instrumental breaks.
- Automated **GitHub Pages** live web demo & installable PWA deployment (`.github/workflows/pages.yml`).
- Offline app-shell service worker (`web/public/sw.js`, web origins only — never registered inside Android WebView).
- Automated release APK attachment on `v*` tag pushes in `.github/workflows/android.yml`.
- Visual style gallery showcase, live demo badge, and Discussions link in `README.md`.

## [1.4.8] - 2026-12-31

### Performance
- Added a bounded in-memory LRU lyrics cache (`120` entries, keyed by track and script preference) with automatic invalidation on edits, pastes, nudges, clears, and shelf refreshes.
- Triggered immediate `MediaHub` refresh on genuine metadata track changes (bypassing debounce) and lowered general debounce to `60 ms`.
- Hydrated LRCLIB `v2/search` word-sync stubs in parallel during the first wave instead of waiting for fallback searches, tightened interactive timeouts/retries (`3500 ms` / `120 ms`), added a short straggler deadline after a strong synced hit, and skipped unnecessary fallback searches.
- Prefetched upcoming **Spotify queue** tracks into offline storage without letting empty `MediaSession` queues clobber them, and kept background prefetch paused until active lookups fully settle.

### Added
- Unified `--safe-t`, `--safe-r`, `--safe-b`, and `--safe-l` inset handling across stage chrome, overlays, gallery, settings, and Spotify hub.
- Responsive tuning across tall phones (`9:21`), foldables, `4:3`/`3:2` tablets (compact `196 px` Spotify rail between `781–1080 px`), laptops (`#app.beside` fluid `min(680px, 48vw)` settings split with horizontal tabs from `1120–1380 px`), short/DeX windows, and ultrawides (`21:9` / `32:9`).
- Desktop/laptop keyboard shortcuts (`Shift+←/→` seek ±10 s, `↑/↓` volume, `M` mute, `F` fullscreen, `S` Spotify, `G` Gallery, `L` All lyrics, `T` Smart/Manual toggle).
- Vector SVG app icon (`icon.svg`) and PWA manifest (`manifest.webmanifest`).
- Open-source documentation, MIT `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue/PR templates, and PR CI workflow.

## [1.4.7] - 2026-12-31

### Added
- Spotify top time ranges (`short_term` / `medium_term` / `long_term`), batch saved-track heart checks, playlist edit & follow, one-tap create-and-add, Liked Songs view, in-collection filter/sort, artist albums/genres/Radio, mood grid, and bedtime sleep timer.
- 120 FPS Spotify UI optimizations: `content-visibility: auto`, CSS containment, async image decoding, collection/search caches, scroll memoization, and skeleton shimmers.

### Performance
- Dedicated HTTP thread pools (`apiPool` / `controlPool`), synchronized token refresh, stream draining, and ~300 px thumbnail selection in `SpotifyAccount`.

## [1.4.6] - 2026-12-30

### Added
- `SongSignature` palette shifts, beat-locked GPU camera movement, and Smart Shuffle theme pool exclusions.
- S Pen per-song light doodle replay and 10 s WebM lyric clip export.
- Opt-in PIN-protected phone-to-tablet Party Remote LAN server.
- Full Spotify playlist CRUD, Saved Albums, Followed Artists, and 500-track pagination.
- Storyboard mood timeline strip in the vinyl deck, AMOLED bedside charging ring, specular spring buttons, and `.lrc` import.

### Performance
- Removed expensive `destination-out` top fades and live blurs from hot themes.

## [1.4.5] - 2026-12-30

### Added
- Lyric waveform scrubbing deck with vinyl jacket sleeve and race guards.
- Default `quality: 'auto'` stage resolution scaling.
