# Development

Prerequisites: Node.js 24, npm, and ffmpeg on `PATH` if you want to regenerate
the demo screenshots. Docker is only needed for the container checks.

## Install and run

```bash
npm install
MUSIC_DIR=/absolute/path/to/music npm run dev
```

`npm run dev` starts the API on port 3000 and the Vite web app on 5173. The web
app proxies API calls to 3000. Relative paths in `DATABASE_PATH` resolve from the
repository root, so every command uses the same `./data/app.db`.

Production, one port:

```bash
npm run build
MUSIC_DIR=/absolute/path/to/music npm start
```

`npm run db:migrate` is optional: the server applies pending migrations before
it listens. `npm run db:generate` and `npm run db:studio` are Drizzle Kit helpers.
The API runs the `.ts` files directly on Node 24. There is no separate API build.

## Checks

```bash
npm run typecheck && npm run lint && npm test
npm run test:e2e
npm run bench
```

| Command | What it does |
|---|---|
| `npm run typecheck` | All three workspaces plus the e2e TypeScript project |
| `npm run lint` | Biome check, formatting included |
| `npm test` | Vitest: shared schemas, API features, theme maths, player state |
| `npm run test:e2e` | Playwright against a production build |
| `npm run bench` | The 20k-track performance budget |

`.github/workflows/ci.yml` runs typecheck, lint, unit tests and the Playwright
suite on every push and pull request to `main`.

## End-to-end tests

`e2e/playwright.config.ts` builds the app and starts the single-port production
server. Every run uses a fresh `./data/e2e.db` and a deterministic music folder
under the OS temp directory. Tests share one database, so the suite runs with one
worker, one test at a time.

Three viewports are used: 375x812, 768x1024 and 1280x900. Service workers are
blocked everywhere except `pwa.spec.ts`, which tests them on purpose. A failed
test keeps its trace under `test-results/`; open one with
`npx playwright show-trace <file>.zip`.

## Screenshots

```bash
npm run screenshots
```

This is a separate Playwright config in `e2e/screenshots`, not part of
`npm run test:e2e`. It uses port 3201, `./data/screenshots.db` and a throwaway
music folder at `$TMPDIR/undertone-screenshot-music`.

Before the server starts, `e2e/screenshots/seed-library.ts` generates 53 tracks:
10 albums by 8 invented artists, plus four singles. Formats are mixed (MP3,
M4A, FLAC, OGG, Opus, WAV). Audio is quiet mono pink noise or sine at realistic
bitrates (MP3 192/256/320, AAC 256, Vorbis 192, Opus 160), with durations from 2 to 6 minutes, and every file is tagged with title, artist,
album, year, genre and track number. A local mock on port 3297 answers the radio stream
URLs and the MusicBrainz endpoint, so nothing reaches the internet.

The spec then seeds three playlists, three stations and playback history through
the app's own API, plays a track for real, seeks to about 40 percent and captures
12 images into `docs/screenshots/`:

- desktop 1440x900: library, search, files, playlist, radio, history,
  appearance, properties, dark theme
- phone 390x844 at device scale 3: library, player sheet, files

The normal e2e config ignores `e2e/screenshots/`, so `npm run test:e2e` never
picks these tests up.

Brand images: `npm run icons` regenerates the PWA icons from
`apps/web/public/logo.svg`. `npm run social-preview` renders the 1200x630
`docs/brand/social-preview.png` with Playwright and the Geist font that the web
app already installs. See [docs/brand/README.md](brand/README.md).

## Performance benchmark

```bash
npm run bench
```

The benchmark seeds 20,000 tracks and a 2,000-entry folder in a throwaway
in-memory database. It checks the three performance success criteria:

- SC-001: time to first audio byte
- SC-002: search within 300 ms and sorting within 1 second at 20k tracks
- SC-003: a 2,000-entry folder opens within 1 second

## Dependencies added for Undertone

The template's dependencies are documented in `docs/template/README.md`. These
three were approved by the owner and are the only additions:

| Package | Used for |
|---|---|
| `music-metadata` | Reading embedded tags and technical properties for the six formats. Read-only: tags are never written. |
| `chokidar` | Watching the music folder for external add, change and remove, as the fast layer above the periodic and manual rescan. |
| `busboy` | Streaming multipart parsing for uploads, so a large file is written to disk as it arrives instead of being buffered in memory. |

The library, playlists, metadata providers, AI client, Radio Browser client, ICY
parser, stream relay, history recorder and theme maths added no dependencies.
They use the global `fetch`, Node streams and the existing React, Radix and
shadcn components.

## Spec-driven workflow

The product was specified before it was built. Read, in this order:

1. `.specify/memory/constitution.md`
2. `specs/001-personal-music-player/spec.md`
3. `specs/001-personal-music-player/ux.md`
4. `design/README.md` and `design/screens/*.dc.html`
5. `docs/decision-log.md`

`AGENTS.md` describes the workflow for a coding agent: write the plan, write the
tasks, implement one user story at a time, test it, and check the player bar
before moving on.

If you want the `/speckit.*` slash commands, run `specify init --here --ai claude`
(or `--ai opencode`) and keep this repository's constitution when asked to
overwrite. Then use `/speckit.plan`, `/speckit.tasks`, `/speckit.analyze` and
`/speckit.implement`. Without Spec Kit, `AGENTS.md` covers the same steps.

## Where things live

| Path | What it is |
|---|---|
| `apps/api` | Hono API, Drizzle schema, SQLite, indexer, streaming, radio relay, metadata |
| `apps/web` | Vite, React 19, TanStack Router and Query, Tailwind v4, shadcn/ui, PWA |
| `packages/shared` | Zod contracts shared by the API and the web app |
| `e2e` | Playwright flows and the opt-in screenshot suite |
| `docs` | Intent, decisions, self-hosting, development, brand and screenshots |
| `specs/001-personal-music-player` | Specification, UX guide, plan, tasks, contracts, data model |
| `design` | The visual design sources, desktop and phone |
| `site` | The static GitHub Pages brochure, deployed by `.github/workflows/pages.yml` |
