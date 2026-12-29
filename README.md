# Afterglow

An always-on music display for the Samsung Galaxy Tab S9 Ultra. It follows whatever you play in Spotify, YouTube Music, JioSaavn, Samsung Music or any other player, finds the lyrics, and performs them word by word: in the app, over the lock screen when the display turns off, and as a screensaver on the charger.

- **Story**: every word acts out what it means, in a world made for that one song.
- **21 more lyric styles**: neon signs, ink in water, kinetic type, motion scenes, magnetic dots, phone screens.
- **Scenery** behind them all: rain falls when they sing about rain.
- **7 cover styles** and an **edge light** that moves with the beat and flows around the camera notch.
- **Opening titles** for songs with an intro, and a **living sky** behind the clock with the real sun, moon and stars of the moment.
- **Made for the tablet**: the S Pen paints with light, tilting it moves the layers behind each other.
- **All lyrics as a list**: tap a line and the music goes there. Works on the lock screen too.
- **Translation**: the meaning of each line under the lyrics, in English or 58 other languages, translated on the tablet itself.
- **Saved lyrics**: songs coming up, songs on the tablet and playlists you paste or share are kept for when there is no internet.
- **Every language**: Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali, Punjabi, Arabic, Japanese, Korean, Chinese, Thai and more, including right-to-left and joined scripts.
- Real word-by-word timing where the lyrics service has it, estimated inside each line where it doesn't.

## Install on the tablet

1. Open `release/Afterglow.apk` from this repository on the tablet and allow your browser to install apps when asked.
2. Open Afterglow. It shows **Player status** with what still needs allowing:

| Allow | Why | Where it is |
|---|---|---|
| Notification access | To see which song is playing. Needed. | The button opens it. **If it is greyed out**: Settings → Apps → Afterglow → ⋮ → *Allow restricted settings*, then try again. |
| Display over other apps | So lyrics can come up when the screen turns off | The button opens it |
| Microphone ("record audio") | Android's name for reading the sound the tablet plays, for the beat. The microphone is never used. | A prompt |
| Unrestricted battery | So One UI doesn't put it to sleep | A prompt |
| Music and audio | Only for playing files stored on the tablet | A prompt |

3. Play a song in any music app and press the power button once: the lyrics take over. Press it again to really turn the screen off.
4. For the charger or a dock: Settings → Display → Screen saver → **Afterglow lyrics**.

Android doesn't let any app replace Samsung's own Always On Display. Afterglow appears over the lock screen instead.

## Using it

Tap for controls. Flick sideways or use the arrows for the next style, flick up for the whole song as a list. In the magnetic styles, hover the S Pen over the dots. **Settings → Extras** has the titles, light pen, depth, sky and a sing-along line that spells lyrics in Latin letters. **Settings → Lyrics and timing** shifts the words for Bluetooth delay, picks another version of the lyrics, or takes your own.

**Settings → Translation** (or the translate button) switches the meaning line on. Most languages download once (about 30 MB, over Wi-Fi unless you allow mobile data) and translate on the tablet; Punjabi (Gurmukhi) translates online with no download and is saved on the tablet for offline replay. Malayalam is not available yet. Lyrics written in Latin letters are looked up in their own script first.

**Settings → Saved lyrics** keeps lyrics for later: paste a list of songs, open or share a text, CSV or M3U file, or save every song stored on the tablet. A playlist link alone is not enough, because it doesn't contain the songs.

**What goes online:** the names of songs go to the lyrics service LRCLIB, languages for the on-device translator are downloaded from Google, and Punjabi lines are translated through Google Translate (then cached on the tablet). Google's usage reports are switched off.

## How it is made

| Folder | What |
|---|---|
| `web/src/core` | Lyrics search, timing, text in every script, meaning, colours, beat, the stage |
| `web/src/themes`, `covers`, `rim`, `scenery`, `titles`, `pen` | Everything you see |
| `web/src/app`, `ui` | The player, gallery, settings |
| `android` | The Android app that hosts it: media sessions, lock screen, screensaver, beat capture, local files |
| `docs` | Engine contract, style spec, bridge between the two halves |

```sh
cd web && npm ci && npm run build        # the engine
cd ../android && ./gradlew assembleRelease   # the APK, with the engine inside
```

Tests: `npx vitest run` and `node tools/audit.mjs` in `web/` (every style in 20 languages), `node tools/bridge-test.mjs` (the built app against a stand-in tablet), `node tools/saved-test.mjs` (saved lyrics without a network), `./gradlew test` in `android/`. `npm run dev` runs it in a browser with demo songs.

The APK is signed with a personal key kept in this repository so that new versions install over old ones. Don't use that key for anything you publish.

## Credits

The look of many styles follows two desktop apps by the same developer, [Verci](https://verci.xyz) and [Lumn](https://trylumn.xyz); if you use a Mac or PC, they are worth buying. This is an independent personal project with its own code and artwork, not connected to them. Lyrics come from [LRCLIB](https://lrclib.net). Icons: Phosphor (MIT). Fonts: Inter, Nunito, Source Serif, Arimo, Figtree, Jost, Bodoni Moda, JetBrains Mono, Noto (SIL OFL / Apache). Word data: Unicode CLDR.
