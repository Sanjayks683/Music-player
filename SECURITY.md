# Security Policy

## Supported Versions

Only the latest release on `main` receives security fixes.

| Version | Supported |
|---|---|
| `1.4.x` (latest) | Yes |
| `< 1.4.0` | No |

## Reporting a Vulnerability

Please **do not** open a public GitHub Issue for security vulnerabilities, exposed credentials, or exploit details.

Instead, report vulnerabilities privately through GitHub's **Security → Advisories → Report a vulnerability** form on this repository. Include:

- A clear summary of the issue and affected files or versions
- Steps to reproduce or a minimal proof of concept
- Any suggested fix, if you have one

We aim to acknowledge reports within a few days and coordinate a fix before public disclosure.

## Important Notes for Self-Builders & Forks

- **Sideload signing key (`android/keystore/afterglow-debug.jks`):** This repository intentionally ships a public sideload keystore with well-known passwords (`android` / `android`) purely so local and CI builds can install cleanly over previous sideloaded builds. **Never reuse this key for anything you publish to a store or distribute publicly under your own name.** Generate a private keystore for your own releases.
- **Spotify OAuth PKCE:** Afterglow never embeds a project-wide Spotify Client Secret or Client ID. Users enter their own Spotify Developer app Client ID directly on device (`afterglow-spotify://callback`), and OAuth tokens are stored locally in Android app preferences — never sent to any Afterglow backend.
- **Party Remote LAN server:** The optional phone-to-tablet Party Remote server is **off by default**, bound to the local network only, and requires a pairing PIN before accepting theme/mode commands.
