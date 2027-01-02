# Native ↔ web bridge

The WebView loads `https://appassets.androidplatform.net/assets/web/index.html?mode=app|lock|dream` through `WebViewAssetLoader`.
Everything is JSON. Times are seconds unless named `Ms`.

## Web → native: `window.AfterglowNative` (a `@JavascriptInterface` object)
`send(name: string, json: string): void`, and `get(name: string): string` (synchronous JSON).

`send` names: `ready` {} · `play` · `pause` · `toggle` · `next` · `prev` · `seek` {pos, key?: `media.key` of the song it is meant for} · `skip` {by} (±15) · `volume` {v 0..1} · `playSearch` {query, title?, artist?, album?, open?: boolean} (plays via Spotify's active MediaController `playFromSearch` in the background, or falls back to Spotify's search/play intent when inactive or `open` is true) · `spotifyConnect` {clientId} · `spotifyDisconnect` {} · `spotifyHome` {timeRange?} · `spotifyTop` {timeRange} · `spotifyCheckSaved` {ids} · `spotifySearch` {query} · `spotifyPlayback` {} · `spotifyShuffle` {state} · `spotifyRepeat` {state: "off"|"context"|"track"} · `spotifyVolume` {percent: 0..100} · `spotifyDevices` {} · `spotifyTransfer` {deviceId, play?} · `spotifyQueue` {} · `spotifyAddQueue` {uri} · `spotifyLike` {id, like} · `spotifySaveAlbum` {id, save} · `spotifyFollowArtist` {id, follow} · `spotifyFollowPlaylist` {playlistId, follow} · `spotifyCreatePlaylist` {name, description?, public?, addUri?} · `spotifyUpdatePlaylist` {playlistId, name, description?, public?} · `spotifyAddToPlaylist` {playlistId, uri} · `spotifyRemoveFromPlaylist` {playlistId, uri} · `spotifyCollection` {kind, uri, name, subtitle, art} · `spotifyPlay` {uri, contextUri?, uris?, shuffle?, query?, title?, artist?, album?, open?: boolean} · `openPlayer` {} (opens Spotify) · `keepAwake` {on} · `brightness` {v 0..1 or -1 for system} · `orientation` {mode: "auto"|"landscape"|"portrait"} · `exit` {} (leave lock/dream) · `config` {…NativeConfig} · `openSetting` {id: "listener"|"overlay"|"dream"|"battery"|"audio"|"library"|"notifications"} · `playLocal` {ids: number[], index} · `scanLibrary` {} (answered by `library`) · `openFile` {} (the system's file picker, answered by `shared`; app mode only) · `clipStart` {id, name, mime, share} · `clipChunk` {id, data: base64} · `clipEnd` {id} (answered by `clipSaved`) · `haptic` {}
Translation: `translate` {id, from: code or "" to detect, guess: code or "", to, lines: string[], anyNetwork, installedOnly?: download nothing for it} · `languages` {} (asks for `translator`) · `languageGet` {code, anyNetwork} · `languageDrop` {code} (deletes a language or stops its download)
  - A page has one translation running: a new `translate` ends the one before, with empty `lines` it only does that. The lines are done in the order they come in, so send the one being sung first.
  - `from: ""` lets the tablet judge from samples of all `lines`; `guess` is what the page thinks and wins a close call.
  - A missing language is downloaded first (about 35 MB), over Wi-Fi only unless `anyNetwork`. The lines are translated when it has arrived.

`get` names: `state` → `{media, perms, battery, mode, config, notch, spotify}` · `library` → `Track[]` · `version`

## Native → web: `window.__native(type, payload)`
- `media` `{key, title, artist, album, duration, pos, ageMs, speed, playing, app, appLabel, art, volume, canSkip, canSeek, bt?, snap?}` or `null` when nothing is playing. `ageMs` is how old `pos` was when sent. `art` is a same-origin URL `https://appassets.androidplatform.net/art/<hash>.jpg` or `""`. `bt` is true when audio routes to a Bluetooth output device. `snap` is true for explicit track/state/seek jumps (false for routine heartbeats, volume, or cover updates).
- `spectrum`: called as `window.__spec("…")`, 32 bands, two lowercase hex digits each (64 characters), 0..255, log-spaced 40 Hz–12 kHz, 30–60 times a second, only while playing and visible.
- `perms` `{listener, overlay, audio, library, notifications, battery}` booleans
- `battery` `{level 0..100, charging}`
- `library` `Track[]` = `{id, title, artist, album, duration, art}`
- `visible` `{on}`
- `notch` `{x, y, w, h}` in CSS px (physical px / density) relative to the WebView, or `null`. From `DisplayCutout.getBoundingRects()`; re-sent on rotation and resize. Part of `get("state")` too.
- `translated` `{id, from, to, lines: (string|null)[], done, error?: "unsupported"|"download"|"failed"}` answers `translate`. Comes several times: first with the language found, then with more and more lines (always the whole list, null where nothing is known yet), the last one with `done`. `from` may be a code the translator can't read, such as "hi-Latn", together with `error: "unsupported"`
- `translator` `{all: code[], have: code[], busy: code[], waiting: code[], sizes: {code: [MB to download, MB on the tablet]}, errors: {code: "space"|"failed"}}`: languages the translator knows (empty if it doesn't run on this tablet), has on the tablet, is downloading, those of `busy` that wait for a network they may use, and why the last attempt went wrong. Sent when asked with `languages` and whenever it changes
- `queue` `{key, tracks: {title, artist, duration}[]}`: the songs after the current one, nearest first, at most 30; `duration` 0 if unknown. Sent when they change and when a page comes on screen. Empty when nothing plays or the player keeps its queue to itself. `artist` is whatever the player writes under the title ("Artist", "Artist • Album", nothing for radio)
- `shared` `{text, name}`: text or a list file another app shared with Afterglow, or the file picked after `openFile` (app mode only). At most 3 MB, cut at a whole line; `text` is `""` if the file could not be read or holds no text. The page shows it and waits for a tap
- `spotify` `{connected, clientId, redirectUri, displayName, busy, error}`: official Spotify PKCE account state (tokens are never sent to JS)
- `spotifyHome` `{ok, timeRange, recent, topTracks, topArtists, savedTracks, savedTracksTotal, savedAlbums, followedArtists, playlists, fetchedAt, error?}`: account data assembled from separate Web API requests, not the official Spotify Home feed
- `spotifyResults` `{ok, query, tracks, artists, albums, playlists, error?}`: Spotify `/v1/search` results (capped at 10 per type)
- `spotifyTop` `{ok, timeRange, topTracks, topArtists}` updates the selected listening period
- `spotifySavedMap` `{map}` maps Spotify track IDs to saved status. A successful like updates that ID without changing the active track.
- `spotifyMutated` `{kind, ok, id?, uri?, save?, follow?, name?, description?, isPublic?, playlist?, added?}` reports the outcome of a library or playlist edit
- `spotifyPlayback` `{shuffle?, repeat?, liked?, trackId?, deviceId?, deviceName?, volume?}`: live Spotify playback controls state
- `spotifyQueue` `{ok, current, queue, error?}`: live Spotify queue
- `spotifyDevices` `{ok, devices}`: Spotify Connect devices
- `spotifyCollection` `{ok, kind, uri, name, subtitle, art, total, tracks, error?}`: playlist, album, artist or Liked Songs track list. Match both kind and URI before displaying the result. Artist songs come from a search filtered by primary artist ID.
- `clipSaved` `{id, ok, msg, uri?}`: answers `clipEnd` after saving the recorded WebM clip into `Movies/Afterglow` (and launching the Android Share sheet if `share` was true).

## NativeConfig (persisted natively so the lock screen can act without the web layer)
`{autoAod: boolean, aodOnlyCharging: boolean, wakeOnPlay: boolean, stopAfterPauseMin: number, beat: boolean, allowApps: string[] | null}`
