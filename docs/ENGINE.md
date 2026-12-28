# Engine contract

`web/` is a TypeScript visual engine. It runs in the Android app's WebView and in any Chromium browser. `android/` hosts it.

Layers, bottom to top: background → cover style (`src/covers/<id>/index.ts`) → lyric theme (`src/themes/<id>/index.ts`) → rim light (`src/rim/index.ts`) → UI (`src/ui`).
`core/stage.ts` owns the clock and hands every layer the same `Frame`. Ids, names and blurbs live in `core/catalog.ts`.

## Rules for a theme
1. `export default { create(host, env) }` returning `setSong / restyle / frame / destroy` (see `core/types.ts`, and `themes/_example` for a 30-line reference).
2. Draw on a **transparent** surface. Black pixels are off on the tablet's AMOLED panel, so no full-screen fills.
3. **Derive the picture from `f.t`** wherever possible (`spring(f.t - word.start, …)`), so seeking lands on the right frame. Stateful motion (particles, smoothed camera) must settle immediately when `f.seeked` is true.
4. Never assume Latin text. Use `core/layout.ts`:
   - `layoutWords` wraps rows and handles right-to-left and mixed-direction lines; `shape` measures; `drawWord` draws whole words; `drawLetters` animates per letter and falls back to a moving clip for joined scripts.
   - No `split('')`, no `charAt`, no uppercase except through `upper()`. Leave `lineBoost(script)` room between rows: Thai, Telugu, Malayalam and Devanagari are tall.
   - Long words exist (German, Tamil, Malayalam): cap with `fit()`.
   - `word.space === false` between Chinese/Japanese/Thai tokens: don't invent spaces inside a sentence. Stacked one-word-per-row layouts are fine.
   - Prefer solid blended colours (`mix()`) to `globalAlpha` for resting Devanagari/Bengali/Gurmukhi text; overlapping headlines show through alpha.
5. Colours come from `env.colors`; the font from `fontCss(env, size, weight)`; multiply sizes by `env.scale`. "Phone screens" themes keep their own colours.
6. Work from 320x200 previews to 1480x924 landscape and 924x1480 portrait. Size from `Math.min(w, h * 1.5)`-style units, never fixed px.
7. States to handle: before the first line, instrumental gaps (`cur.gap`), the end of the song, `song === null`, `song.sync === 'title'` (title and artist stand in), very fast rap, and one-word lines. Never leave stale words frozen on screen through a long gap: let them leave gracefully and keep some quiet ambient motion.
8. 120 Hz budget: target < 2 ms script per frame. No `ctx.filter`/`shadowBlur` over large areas each frame; cache blurred sprites; use WebGL2 for more than ~1500 moving things. Allocate nothing big per frame. Release GL contexts in `destroy()` (`WEBGL_lose_context`).
9. `env.reduceMotion`: keep the reveal, drop drifting and bouncing. `env.preview`: fewer particles.
10. Touch: `f.pointer` has `power` 0..1 easing in and out.

## Test tool
`cd web && node tools/shot.mjs --theme ship --song en,ta,hi,ar,ja,rap,long --t 8.3` writes a contact sheet to `web/shots/`.
`--strip 12 --every 0.05` makes a motion filmstrip. `--perf` prints script ms per frame. Header of the file lists every option.
Demo songs: en ta hi te ml kn bn pa ar he ja ko zh th es ru mix rap long title. Lines start at 1 s and then every 3.2 s, with a 4 s gap before line 7 (`--t 20.5` is mid-gap in `en`).
