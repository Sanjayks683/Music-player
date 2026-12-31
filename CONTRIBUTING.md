# Contributing to Afterglow

Thanks for helping improve Afterglow! Whether you're fixing a sync edge case, tuning a theme for another script, adding device-ratio polish, or creating a brand-new lyric style, contributions are very welcome.

## Getting Started

1. Fork the repository and clone your fork.
2. Create a feature branch from `main`.
3. Install dependencies and start the web engine demo:

```sh
cd web
npm ci
npm run dev
```

You don't need an Android device or Spotify account to work on themes, layouts, lyrics matching, or UI — the dev server plays built-in multilingual demo tracks.

## Before Opening a Pull Request

Run the checks relevant to your changes:

- **Web (`web/`):**
  ```sh
  npm run check   # TypeScript typecheck
  npm run test    # Vitest unit tests
  npm run build   # Vite production bundle
  ```
- **Android (`android/`):**
  ```sh
  ./gradlew test
  ```

Keep PRs focused and atomic. Follow [Conventional Commits](https://www.conventionalcommits.org/) for commit messages (`feat:`, `fix:`, `perf:`, `docs:`, `refactor:`, `test:`).

## Guidelines

- **Respect every script and RTL:** Never split words into characters where Indic conjuncts, Gurmukhi matras, Thai vowels, or Arabic joining could break. Check `web/src/core/text.ts` and test multilingual fixtures.
- **Stay smooth at high refresh rates:** Avoid per-frame `backdrop-filter` animations, uncached canvas blurs, or `destination-out` compositing on full-screen hot paths.
- **Preserve responsive aspect ratios:** When editing UI CSS (`style.css`, `deck.css`, `spotify.css`), verify layout behavior across narrow phones, tablets/foldables, laptops (`1280×720`+), short windows, and ultrawides, using the `--safe-t/r/b/l` inset variables.
- **Keep Spotify credentials out of code:** Never commit Client IDs, tokens, or personal data.
- **Existing tests stay green:** Add focused unit tests for bug fixes or new matching/timing logic.

## Adding a New Lyric Theme

See [docs/STYLES.md](./docs/STYLES.md), [docs/ENGINE.md](./docs/ENGINE.md), and the starter template at [`web/src/themes/_example/index.ts`](./web/src/themes/_example/index.ts). Register your theme in `web/src/core/catalog.ts` and verify it renders cleanly across scripts and reduced-motion mode.

## Reporting Bugs & Suggesting Features

Use the GitHub Issue templates so we have device, ratio, OS, and theme details up front. For security issues, follow [SECURITY.md](./SECURITY.md) instead of filing a public issue.

By participating in this project, you agree to abide by the [Code of Conduct](./CODE_OF_CONDUCT.md).
