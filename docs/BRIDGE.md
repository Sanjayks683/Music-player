# Native ↔ web bridge

The WebView loads `https://appassets.androidplatform.net/assets/web/index.html?mode=app|lock|dream` through `WebViewAssetLoader`.
Everything is JSON. Times are seconds unless named `Ms`.

## Web → native: `window.AfterglowNative` (a `@JavascriptInterface` object)
`send(name: string, json: string): void`, and `get(name: string): string` (synchronous JSON).

`send` names: `ready` {} · `play` · `pause` · `toggle` · `next` · `prev` · `seek` {pos} · `skip` {by} (±15) · `volume` {v 0..1} · `openPlayer` {} (opens the source app) · `keepAwake` {on} · `brightness` {v 0..1 or -1 for system} · `orientation` {mode: "auto"|"landscape"|"portrait"} · `exit` {} (leave lock/dream) · `config` {…NativeConfig} · `openSetting` {id: "listener"|"overlay"|"dream"|"battery"|"audio"|"library"|"notifications"} · `playLocal` {ids: number[], index} · `scanLibrary` {} · `haptic` {}

`get` names: `state` → `{media, perms, battery, mode, config}` · `library` → `Track[]` · `version`

## Native → web: `window.__native(type, payload)`
- `media` `{key, title, artist, album, duration, pos, ageMs, speed, playing, app, appLabel, art, volume, canSkip, canSeek}` or `null` when nothing is playing. `ageMs` is how old `pos` was when sent. `art` is a same-origin URL `https://appassets.androidplatform.net/art/<hash>.jpg` or `""`.
- `spectrum`: called as `window.__spec("…")`, 32 bands, two lowercase hex digits each (64 characters), 0..255, log-spaced 40 Hz–12 kHz, 30–60 times a second, only while playing and visible.
- `perms` `{listener, overlay, audio, library, notifications, battery}` booleans
- `battery` `{level 0..100, charging}`
- `library` `Track[]` = `{id, title, artist, album, duration, art}`
- `visible` `{on}`
- `notch` `{x, y, w, h}` in CSS px (physical px / density) relative to the WebView, or `null`. From `DisplayCutout.getBoundingRects()`; re-sent on rotation and resize. Part of `get("state")` too.

## NativeConfig (persisted natively so the lock screen can act without the web layer)
`{autoAod: boolean, aodOnlyCharging: boolean, wakeOnPlay: boolean, stopAfterPauseMin: number, beat: boolean, allowApps: string[] | null}`
