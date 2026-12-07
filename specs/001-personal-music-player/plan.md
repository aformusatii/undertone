# Implementation Plan: Undertone (v1) — Personal Music Player

**Branch**: `001-personal-music-player` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-personal-music-player/spec.md`; UX from [ux.md](./ux.md); visual design from `design/`.

**Note**: Filled in by `/speckit.plan`. This file records technical choices and, per AGENTS.md, how each constitution principle is honoured.

## Summary

Undertone is a single-user, self-hosted web music player (PWA) that plays audio
files from one configured music folder on the home-lab server and internet radio
stations. It ships a full web file manager, an iTunes-style library with metadata
and fast search, playlists, pluggable metadata lookup with on-demand AI help,
playback history, per-device resume, and a configurable (discreet) colour theme.
The player bar is permanently on screen and audio lives in the app shell so
navigation never interrupts playback.

**Technical approach**: build on the owner's existing `tpl-node-webapp` v1.0.0
scaffold (already in this repo). No redesign of the template: we keep its npm
workspaces monorepo, Hono + Drizzle + SQLite API, Vite + React 19 SPA, shared Zod
contracts, Biome/Vitest/Playwright, Docker and GitHub CI. We extend it with a
filesystem indexing/watching layer, HTTP range streaming, a server-side radio
relay, and the domain entities. The Users example stays as the pattern to copy and
is removed once Undertone no longer needs it.

## Technical Context

**Language/Version**: TypeScript 7.0 (native type stripping, erasable syntax only),
Node 24, React 19, Zod 4.

**Primary Dependencies** (already in the template): `hono` + `@hono/node-server`,
`@hono/zod-validator`, `drizzle-orm` + `better-sqlite3`, `@tanstack/react-router`,
`@tanstack/react-query`, `@tanstack/react-table` (v9), `react-hook-form`,
`tailwindcss` v4, `shadcn/ui` 4, `vite-plugin-pwa`, Vitest 5, Playwright.

**Proposed new dependencies** (owner approval required per template rule):
- `music-metadata` — read embedded tags + technical properties (duration, codec,
  bitrate, sample rate) for MP3/AAC/FLAC/OGG/Opus/WAV (FR-010/011).
- `chokidar` — cross-platform directory watching for external changes (FR-012).
  (Fallback if not approved: Node `fs.watch` with the periodic scan as the
  backstop; chokidar is more reliable on network mounts.)

Everything else is hand-rolled with Node stdlib (`node:crypto`, `node:fs`,
`node:stream`, global `fetch`): content fingerprinting, HTTP range streaming, the
radio relay + ICY parser, and the `.m3u/.pls/.xspf` parser. No FFmpeg, no image
libraries (no artwork).

**Storage**: SQLite (Drizzle ORM, better-sqlite3, WAL) at `./data/app.db` for
track identity/metadata/playlists/stations/history/settings. Audio files are never
stored or modified; the filesystem is the source of truth. Device state lives in
the browser (localStorage/IndexedDB), never in the DB.

**Testing**: Vitest for `packages/shared` + `apps/api` (in-memory SQLite + real
migrations + real temp music folder); Playwright for e2e (3 viewports, production
build). Every acceptance scenario becomes an automated test (constitution VII).

**Target Platform**: Linux server (Node 24) in Docker; browsers Chrome, Edge,
Firefox, Safari incl. iOS; installable PWA.

**Project Type**: full-stack web application (SPA + JSON API) in an npm workspaces
monorepo.

**Performance Goals** (from SC-xxx): playback start ≤1 s (LAN); search ≤300 ms on
20k tracks; sort ≤1 s; open a 2,000-entry folder ≤1 s; external changes reflected
≤1 min; theme switch ≤1 s.

**Performance validation** (`npm run bench`, in-memory DB, 20,000 tracks + a
2,000-entry folder, median of warm runs): search 11–12 ms, sort 16–45 ms, open
the big folder 29 ms, server time-to-first-audio-byte 1.9 ms. All budgets met.
The indexes added in the foundation migration (`tracks.search_text_idx`,
unique `tracks.path`, unique `playlist_entries(playlist_id, position)`,
`play_events.started_at_idx`) cover the queries; `search_text` is a leading
wildcard LIKE, so the index is advisory there and the 20k scan stays well under
budget. No new dependency was needed.

**Constraints**: constitution (esp. II no artwork, VIII always-visible player),
WCAG 2.1 AA, single user/no auth, path confinement to the music folder, permanent
deletes, secrets masked and never logged. Runs behind a reverse proxy + optional SSO.

**Scale/Scope**: 1 user, ≥20,000 tracks, folders of 2,000+ entries, 7 sections
(Files/Library/Radio/History/Settings/Playlists/player), 10 user stories.

## Constitution Check

*GATE: must pass before research; re-checked after design (see end).*

| # | Principle | Plan honour | Status |
|---|---|---|---|
| I | Folder is source of truth | DB stores only identity/metadata/playlists/stations/history/settings; files never modified; rescan reconciles DB to disk | PASS |
| II | Discreet by design | No artwork/visualisers; only monochrome line icons + app icon; theme = colours only, AA contrast | PASS |
| III | One experience, every screen | Single responsive SPA; touch equivalents for every mouse gesture; PWA + Media Session | PASS |
| IV | Simple before clever | Single user/tenant, no auth, no source framework; only required modularity = metadata providers | PASS |
| V | Pluggable metadata, AI on demand | `MetadataProvider` interface; MusicBrainz (free/open) in v1; AI only on "Ask AI"; auto-lookup fills empties only | PASS |
| VI | Safe with owner's files | Path confinement (reject `..`/absolute/symlink-escape), permanent delete with exact counts, per-item bulk results | PASS |
| VII | Spec-driven, test-backed | Acceptance scenarios → automated tests per user story; behaviour changes start in spec.md | PASS |
| VIII | Player always there | Audio element + player bar live in the app shell (outside routed pages); dialogs stop above it | PASS |

**Additional constraints** — all met: self-hosted on owner template (decided here);
reverse proxy/optional SSO (no in-app login); ≥20k tracks responsive; secrets
server-side/masked/never logged; WCAG AA; theme presets incl. Graphite + custom
accent + light/dark/system + density.

**Gate result**: PASS — no violations, no Complexity Tracking entries required.

## Project Structure

### Documentation (this feature)

```text
specs/001-personal-music-player/
├── plan.md              # this file
├── research.md          # Phase 0: decisions + rationale + alternatives
├── data-model.md        # Phase 1: entities, fields, validation, states
├── quickstart.md        # Phase 1: run + verify P1 stories by hand
├── contracts/           # Phase 1: OpenAPI for the HTTP API
│   └── openapi.yaml
└── tasks.md             # Phase 2 (via /speckit.tasks — NOT this command)
```

### Source Code (repository root)

Keeps the template layout; adds a domain layer per entity and a few app-wide
modules. The `Users` feature is the copy pattern and is removed when unneeded.

```text
packages/shared/src/          # Zod schemas + types shared by API and web
├── track.schema.ts  playlist.schema.ts  station.schema.ts  history.schema.ts
├── settings.schema.ts  files.schema.ts  metadata.schema.ts
└── (existing) error.schema.ts  pagination.schema.ts  user.schema.ts

apps/api/src/
├── app.ts  server.ts  env.ts  static.ts          # extended (MUSIC_DIR, ranges, routes)
├── db/schema.ts  db/{client,migrate,seed}.ts     # extended with new tables
├── lib/                                          # errors, validation, path-safety, range
├── index/                                        # scanner, watcher, fingerprint, reconcile
├── streaming/                                    # range stream + radio relay + ICY
├── metadata/                                     # provider interface, musicbrainz, ai client
├── features/<entity>/                            # one folder per entity, template pattern
│   ├── files/  tracks/  playlists/  radio/  history/  settings/
│   └── <entity>.routes.ts  <entity>.repository.ts  <entity>.routes.test.ts

apps/web/src/
├── components/AppShell.tsx                       # owns the persistent player bar + audio
├── player/                                       # queue store, media session, player bar/sheet
├── features/<entity>/{api,components,pages}/     # mirrors template Users pattern
├── theme/                                        # tokens, presets, contrast, density
├── routes/                                       # thin TanStack Router files
└── (existing) components/  lib/  main.tsx  ...

e2e/                                              # one spec per user story (3 viewports)
```

**Structure Decision**: single web-app monorepo (template Option 2 shape). The API
gains `index/`, `streaming/`, `metadata/` as cross-cutting services, and one
`features/<entity>/` folder per domain entity in both apps, exactly following the
"add a new entity" recipe in `docs/template/README.md`. The player is an
app-shell-level concern (constitution VIII), not a routed page.

## Assumptions

Recorded per AGENTS.md §5; each is the simplest reading that respects the
constitution and was already implied by the spec or decision log.

1. **Music folder configured at deployment** — new env var `MUSIC_DIR` (absolute
   server path), read-only in Settings (FR-100 "set at deployment"). `DATABASE_PATH`
   and `./data` remain as-is for DB + (if ever needed) cache.
2. **Content fingerprint = sampled hash** — SHA-256 over first 64 KiB + last 64 KiB
   + file size (see research.md), a deliberate speed/accuracy trade-off for 20k
   large files; not a full-file hash.
3. **No transcoding** — files are streamed as-is (spec Assumptions). A codec the
   browser cannot decode is reported and skipped (FR-011 formats play natively).
4. **Radio "now playing" only when the stream provides it** — we relay the stream
   server-side and parse ICY metadata; non-ICY streams show "LIVE" only (FR-083).
5. **Secrets stored in the same SQLite DB** — single-user self-hosted; masked on
   read (`hasSecret` + last 4 chars only), never returned in full, never logged
   (FR-101). Encryption-at-rest is out of scope unless the owner asks.
6. **Radio Browser is the public directory** — reachable from the *server* (not the
   browser), proxied by the API so the client never hits a CORS wall; "Add by URL"
   works even if the directory is unreachable (spec Assumptions).
7. **Play count/last played denormalised on Track** — increment on a recorded play;
   the PlayEvent log remains the source of truth for History (FR-092).
8. **Device name** stored per-device in the browser and echoed with history writes
   (FR-047); it is not a server account concept.
9. **References that outlive their target keep the id without a foreign key.**
   `PlaylistEntry.trackId` and `PlayEvent.trackId`/`stationId` are plain integers:
   data-model.md requires an entry to keep its `trackId` after the file is gone
   (so `unavailable = true` can recover later) and history is immutable. A real FK
   would either delete those rows or null the id and make recovery impossible.
   The application maintains referential integrity; the watcher/scanner reuse the
   removed Track id when the same fingerprint reappears, and playlist entries
   become available again.
10. **Selection-dependent shortcuts ship with the selection model.** US2 delivers the
    keyboard map, the player/navigation/media-key actions and the help overlay. F2
    (rename), Delete, Alt+Enter (properties) and Ctrl/Cmd+X/V (cut/paste) act on a
    file selection, which only exists once US3 adds it; US3 wires those actions to
    the same key map rather than duplicating it.
11. **No silent-audio unlock hack.** Every way to start playback (row double-click
    or tap, Play, OS media control, media key, shortcut) is a user gesture, which is
    what iOS requires; the single `<audio>` element stays in the DOM with
    `playsinline` and is hidden without `display:none`.
12. **A live station rejoins itself after a drop (2026-12-05, FR-085).** A stream has
    no end, so `ended`/`error`/a stall while the owner has not paused the station is
    a drop, not a finished item: the player reloads the same relay URL after 1 s, 2 s
    and 4 s (three attempts) and only then shows the existing "station unavailable"
    state. This is the simplest reading of US8#6 ("the live stream is rejoined")
    and keeps the player-bar principle VIII: the owner never has to navigate or
    press play to recover. Relatedly — and this is a bug fix, not a preference —
    the relay's connect deadline applies to *connecting only*: it used to be
    `AbortSignal.timeout` on the whole fetch, which aborted every healthy stream
    8 s after it started (measured: the relayed response ended at exactly 8.0 s,
    while the same station streamed for 400 s directly).
13. **Playing and selected are two different row states (2026-12-07, US1#11 /
    FR-022).** The spec defined only the `selection` token and never said how a
    list row marks the current track, so US1 rendered it with `bg-selection` and a
    second row then "looked selected" too. Recorded reading: the existing design
    screens already assign the playing track to `accent` (icon + title) with no
    background, while selected rows keep `selection`. This adds no token (every
    preset already defines and contrast-checks `accent`) and no imagery. The dead
    checkbox is *not* an assumption — FR-022 already requires the checkbox to
    work; the row's `onClick` simply double-handled the same click.

## Constitution Check (post-design re-run)

After Phase 1 (research + data model + contracts + quickstart), re-checked: no
principle is violated.

- The only cross-cutting "framework" is the metadata `Provider` interface, which
  Principle V requires — not a violation of IV.
- `chokidar`/`music-metadata` are leaf libraries, not architecture; `music-metadata`
  reads tags only (never writes), consistent with I.
- The radio relay is required by FR-084 ("plain HTTP or browser-blocked streams")
  and does not touch the music folder (VI).
- No endpoint returns artwork or full secrets; the OpenAPI contract enforces the
  masked-secret and no-artwork shapes (II, FR-101).

Spec quality checklist (`checklists/requirements.md`) remains all-green: no
implementation detail leaked, all FRs traceable to user stories, no open
clarifications. No principle amended.

## Dependency approvals

- `music-metadata` (read tags only) and `chokidar` (folder watching): approved by the owner on 2026-12-05.
- `busboy` (US4): an incremental multipart parser, approved by the owner on 2026-12-05. `POST /api/files/upload` writes each part to a hidden temp file as it arrives (no whole-file buffering, so a 2 GB+ file is memory-safe); a hand-rolled parser was rejected as the security-critical part of upload handling.
- US6 (playlists): **no new dependency**. Drag reorder uses the native HTML5 drag events; the Add-to-playlist filter is a plain input over the playlist list endpoint.
- US5 (library/search): **no new dependency**. `@tanstack/react-table` (already in `apps/web`) drives the table; filtering, sorting and search are hand-rolled SQLite queries over the existing index.
- US8 (internet radio): **no new dependency**. The Radio Browser client, ICY parser, playlist resolver and stream relay use the global `fetch` plus Node's built-in `ReadableStream`/`AbortSignal`; there are no audio decoders or playlist libraries. `RADIO_BROWSER_BASE_URL` allows a mirror or a local test server.
- US9 (playback history): **no new dependency**. The threshold/radio-session recorder is plain TypeScript over the existing audio engine and queue; the History page reuses the existing React/Radix components and the API writes through Drizzle/SQLite.
- US10 (appearance/theme): **no new dependency**. The five presets are token tables in `apps/web/src/theme/presets.ts`; WCAG luminance/contrast and the accent auto-adjust are a small pure function (`contrast.ts`), and the neutral-tone tint uses the same hex/HSL helpers. The colour picker is a native `<input type="color">`; mode/density reuse the existing per-device storage. No colour/UI library was added.
- US7 (metadata/AI): **no new dependency**. The MusicBrainz provider and the OpenAI-compatible AI client use the global `fetch`; proposals are cached in memory until accepted and the UI reuses the existing React/Radix components. External calls are injectable (`fetchImpl`) so tests mock them, and `MUSICBRAINZ_BASE_URL` allows a self-hosted endpoint or a local test server.
- The template is already scaffolded in the repository; the Setup phase must build on it, not re-generate it.
