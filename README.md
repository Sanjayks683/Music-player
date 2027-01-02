# Afterglow

[![License: MIT](https://img.shields.io/badge/License-MIT-1ed760.svg)](./LICENSE)
[![CI](https://github.com/Sanjayks683/Music-player/actions/workflows/ci.yml/badge.svg)](https://github.com/Sanjayks683/Music-player/actions/workflows/ci.yml)
[![Web Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0a0b10.svg?logo=github)](https://sanjayks.com/Music-player/)
[![Android build](https://img.shields.io/badge/APK-v1.4.14-blue.svg)](./release/Afterglow.apk)
[![Android](https://img.shields.io/badge/Android-10%2B%20(API%2029)-3ddc84.svg)](#install-on-android)

An open-source, live word-by-word lyric display and Spotify companion built for **every screen** — Android tablets, phones, foldables, laptops, desktops, and ultrawide monitors. It runs in the app, over the lock screen when the display turns off, and as an always-on screensaver on a charger.

**[Try the Live Web Demo](https://sanjayks.com/Music-player/)** · **[Download APK (v1.4.14)](https://github.com/Sanjayks683/Music-player/raw/main/release/Afterglow.apk)** · **[Discussions](https://github.com/Sanjayks683/Music-player/discussions)** · **[Report a Bug](https://github.com/Sanjayks683/Music-player/issues/new/choose)**

## Style Gallery

| Story | Neon | Ink | Constellation |
| :---: | :---: | :---: | :---: |
| ![Story](web/src/assets/thumbs/story.webp) | ![Neon](web/src/assets/thumbs/neon.webp) | ![Ink](web/src/assets/thumbs/ink.webp) | ![Constellation](web/src/assets/thumbs/constellation.webp) |
| **Silk** | **Butter** | **Wall** | **Codestyle** |
| ![Silk](web/src/assets/thumbs/silk.webp) | ![Butter](web/src/assets/thumbs/butter.webp) | ![Wall](web/src/assets/thumbs/wall.webp) | ![Codestyle](web/src/assets/thumbs/codestyle.webp) |
| **Record** | **Magnetic Rose** | **Messages** | **Map** |
| ![Record](web/src/assets/thumbs/record.webp) | ![Magnetic Rose](web/src/assets/thumbs/rose.webp) | ![Messages](web/src/assets/thumbs/messages.webp) | ![Map](web/src/assets/thumbs/map.webp) |

## Features

- **22 Lyric Styles**: **Story** (every word acts out what it means in a world crafted for the song), plus Neon, Ink, Ship, Fisheye, Visual, Fisheye Visual, Wall, Butter, Slot Machine, Silk, Codestyle, Codestyle Visual, Branches, Web, Constellation, Record, Magnetic Rose, Messages, Money, Map, and Notifications.
- **Smart Shuffle & Song Storyboard**: Automatically picks from the full 22-theme pool based on song mood and lyrics, shifting themes mid-song across an interactive Storyboard timeline strip — or lock any theme in **Manual** mode.
- **Fast Lyrics & Tight Sync Engine**:
  - Bounded in-memory LRU cache, parallel LRCLIB `v2/search` + `search` + `get` first wave, early word-sync YAML stub hydration, and automatic soft deadlines so midway song skips load fast.
  - Immediate track-switch emission on Android (`MediaHub` / `RemoteSource`) with monotonic `elapsedRealtime()` anchoring and stale backward-jump protection.
  - Upcoming **Spotify queue prefetching** into IndexedDB alongside MediaSession queues, offline saved lists, and `.lrc` import.
- **Glass player**: Floating playback controls, a style selector, and a navigation rail for Spotify, styles, Library, and Settings. Rendering defaults to Automatic. Select 4K under **Settings → Display**.
- **Spotify companion** — Home, Search and Your Library have their own navigation. Tap the artwork or song title to expand Now Playing for queue, device, playlist and playback controls. Back returns to the previous view. Home combines listening history, top tracks, artists and library data. Spotify keeps its personalized Home feed private. Available controls and playlist contents depend on account permissions and [Spotify Web API access](https://developer.spotify.com/personal/documentation/web-api/references/changes/february-2026).
- **Responsive Across All Devices & Aspect Ratios**:
  - Fluid layouts and safe-area notch insets for tall phones (`9:19.5` / `9:21`), foldables, `4:3` / `3:4` tablets, `3:2` / `16:10` laptops, short split-screen/DeX windows, and `21:9` / `32:9` ultrawides.
  - Installable web/PWA shell metadata (`icon.svg` + `manifest.webmanifest`) and desktop keyboard shortcuts.
- **Create, Control & Ambient Extras**:
  - **7 Cover Styles**, beat-synced **Edge Light**, **Opening Titles**, **Living Sky**, AMOLED bedside charging ring, **S Pen** per-song light doodles, **10 s WebM lyric clip export** (Full screen or 9:16 vertical crop, saved to `Movies/Afterglow` with Android Share sheet), and opt-in PIN-protected **Party Remote** LAN server.
  - **On-device Translation** (58+ languages via ML Kit; Punjabi, Malayalam, and romanized fallback cached locally via Google Translate / Input Tools) and sing-along romanization.
  - **Every Language**: Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali, Punjabi, Arabic, Japanese, Korean, Chinese, Thai, and more, preserving ligatures and right-to-left scripts.

## Install on Android

1. [Download the APK from main](https://github.com/Sanjayks683/Music-player/raw/main/release/Afterglow.apk) and allow installing from your browser when prompted.
2. Open Afterglow and review **Settings → Permissions**:

| Permission | Why | Notes |
|---|---|---|
| Notification access | Reads the active Spotify session for track info and playback timing. **Required.** | If greyed out: *Settings → Apps → Afterglow → ⋮ → Allow restricted settings*, then try again. |
| Display over other apps | Shows lyrics over the lock screen when the display turns off. | Optional. |
| Microphone ("record audio") | Reads system playback spectrum for beat sync. The microphone itself is never used. | Optional. |
| Unrestricted battery | Prevents background throttling while running as a display. | Recommended. |
| Music and audio | Only for playing local audio files stored on the device. | Optional. |

3. Start a song in Spotify and tap the screen for controls. For docked/charger mode, enable *Settings → Display → Screen saver → **Afterglow lyrics***.

> **Optional Spotify Account Connection (PKCE):** Development Mode requires Spotify Premium for the app owner. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), add redirect URI `afterglow-spotify://callback`, copy your **Client ID**, and paste it inside Afterglow's Spotify hub. No client secret is required or stored.

## Keyboard Shortcuts (Laptop / Desktop)

| Key | Action |
|---|---|
| `Space` | Play / Pause |
| `←` / `→` | Previous / Next lyric style |
| `Shift` + `←` / `→` | Seek −10 s / +10 s |
| `↑` / `↓` | Volume ±5% |
| `M` | Mute / Unmute |
| `T` | Toggle Smart Shuffle / Manual mode |
| `S` | Open Spotify hub |
| `G` | Open Style Gallery |
| `L` | Open All Lyrics list |
| `F` | Toggle Fullscreen |
| `Esc` | Close active sheet / hide controls |

## Build & Run Locally

### Web engine (demo mode in any browser)

```sh
cd web
npm ci
npm run dev          # http://localhost:5199 (built-in demo songs, no Spotify login needed)
```

### Tests & typecheck

```sh
cd web
npm run check        # tsc --noEmit
npm run test         # vitest run
npm run build        # production bundle -> web/dist/
```

For repeatable browser checks, run the following from `web/` with Playwright and its Chromium browser installed. Omit `AFTERGLOW_FIXTURES=1` to query LRCLIB live. Both modes simulate Android and Spotify events.

```sh
npm run build
AFTERGLOW_FIXTURES=1 node tools/bridge-test.mjs
AFTERGLOW_FIXTURES=1 node tools/saved-test.mjs
```

### Android APK

Requires JDK 17+ and Android SDK 35 (`platforms;android-35`, `build-tools;35.0.0`). Build the web engine first so Gradle bundles `web/dist/` into `assets/web/`:

```sh
cd web && npm ci && npm run build
cd ../android && ./gradlew test assembleRelease
```

The release APK is written to `android/app/build/outputs/apk/release/app-release.apk`.

> **Signing key notice:** `android/keystore/afterglow-debug.jks` is a public sideload keystore with well-known passwords (`android` / `android`) so local and CI builds upgrade cleanly over earlier sideloaded APKs. **Do not reuse it for any public store release or fork distribution** — see [SECURITY.md](./SECURITY.md).

## Project Layout

| Path | Description |
|---|---|
| `web/src/core/` | Lyrics search & caching, timing, multi-script text, meaning, palettes, beat tracker, stage engine |
| `web/src/themes/` | All 22 lyric visual themes (plus `_example/` starter template) |
| `web/src/covers/`, `rim/`, `scenery/`, `titles/`, `pen/` | Cover art shaders, edge light, reactive scenery, opening titles, S Pen doodles |
| `web/src/app/`, `ui/` | Player state, Smart Shuffle director, offline prefetch, responsive deck, gallery, settings, Spotify hub |
| `android/` | Kotlin Android host: media listener, lock screen, screensaver, beat capture, Spotify PKCE client, Party Remote server |
| `docs/` | Architecture docs: [ENGINE.md](./docs/ENGINE.md), [STYLES.md](./docs/STYLES.md), [BRIDGE.md](./docs/BRIDGE.md) |

## Privacy & Network

- **LRCLIB (`lrclib.net`)**: Track title, artist, album, and duration are sent to fetch synced lyrics.
- **Spotify Web API** *(optional, only after you sign in)*: Direct OAuth PKCE requests from your device using your own Client ID. Tokens stay on device.
- **Translation** *(optional)*: ML Kit downloads language models once (~30 MB); Punjabi, Malayalam, and romanized fallback use Google Translate / Input Tools and cache results locally.
- **Party Remote** *(off by default)*: Local-network-only server protected by a pairing PIN.
- No analytics, ads, or Afterglow backend servers.

## Contributing

Contributions of all kinds — new lyric themes, language/script improvements, sync fixes, device ratio tweaks, and bug reports — are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before opening a PR.

## Credits

The visual spirit of several styles was inspired by [Verci](https://verci.xyz) and [Lumn](https://trylumn.xyz); Afterglow is an independent open-source project with its own code and artwork, unaffiliated with them.

- Lyrics: [LRCLIB](https://lrclib.net)
- Icons: [Phosphor Icons](https://github.com/phosphor-icons/core) (MIT) — see [web/src/core/icons/LICENSES.md](./web/src/core/icons/LICENSES.md)
- Fonts: Inter, Nunito, Source Serif 4, Arimo, Figtree, Jost, Bodoni Moda, JetBrains Mono, and Noto Sans variable fonts (SIL OFL / Apache 2.0)
- Word data: [Unicode CLDR](https://cldr.unicode.org/) (Unicode License v3)

## License

Released under the [MIT License](./LICENSE).
