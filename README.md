# Undertone

A discreet, self-hosted web music player. It runs in the browser, installs as a
PWA on your phone, and plays music from one folder on your home-lab server, plus
internet radio. It includes a full web file manager, an iTunes-style library with
metadata and AI-assisted lookup, playlists, history, configurable colour themes,
and a player bar that is always on screen. It is deliberately plain, with no
artwork, so it looks like an ordinary tool on a work computer.

This repository is set up for **spec-driven development**: the specification
comes first, and a coding agent (Claude Code, OpenCode, …) implements it.

## Start building

Open the repository in Claude Code or OpenCode and say:

> Implement Undertone following AGENTS.md.

The agent reads `AGENTS.md`, plans against the spec, asks you for the tech stack
(or uses your template if it is in the repo), writes the plan and tasks, and then
builds the app user story by user story, P1 first.

## What's here

| Path | What it is |
|---|---|
| `AGENTS.md` | Instructions for coding agents (also loaded by `CLAUDE.md`) |
| `.specify/memory/constitution.md` | Governing principles; non-negotiables included |
| `specs/001-personal-music-player/spec.md` | The specification: 10 user stories, requirements, success criteria |
| `specs/001-personal-music-player/ux.md` | UX guide: layout, interactions, shortcuts, theming, player behaviour |
| `specs/001-personal-music-player/checklists/requirements.md` | Spec quality checklist and traceability |
| `design/` | Visual design: 10 screens (desktop and phone) as HTML sources |
| `docs/intent.md` | Product vision, goals, non-goals |
| `docs/decision-log.md` | Every decision made with the client, incl. superseded ones |
| `docs/future-backlog.md` | Deferred ideas |

## Configuration

| Variable | Required | Meaning |
|---|---|---|
| `MUSIC_DIR` | **yes** | Absolute server path of the music folder. It is the library: the app indexes it and performs real file operations inside it. Audio files are never modified and are never stored under `./data`. |
| `DATABASE_PATH` | no (`./data/app.db`) | SQLite file for identity, metadata overrides, playlists, stations, history and settings. |
| `HOST`, `PORT` | no (`0.0.0.0`, `3000`) | Where the API/SPA listens. |
| `MUSICBRAINZ_BASE_URL` | no (`https://musicbrainz.org/ws/2`) | Override for the metadata lookup endpoint (a self-hosted mirror or a local mock in tests). |
| `RADIO_BROWSER_BASE_URL` | no (`https://de1.api.radio-browser.info`) | Override for the radio directory endpoint (a mirror or a local mock in tests). |

See `apps/api/.env.example` and `specs/001-personal-music-player/quickstart.md`.

## Install on a phone (PWA) and background playback

Undertone installs to the home screen and keeps playing with the screen locked.
Both need **HTTPS**: browsers only offer "Add to Home Screen" / "Install app",
service workers and the Media Session controls on a secure origin. In the home
lab, put a TLS reverse proxy (the existing one, e.g. Caddy/nginx with a
certificate, or Cloudflare Tunnel) in front of the container's port 3000.
`http://<server-ip>:3000` works for browsing and playback on the same LAN, but
not for installing the app or for lock-screen / notification / headset controls.

- **Android (Chrome):** menu › "Install app" (or "Add to Home screen").
- **iOS (Safari):** Share › "Add to Home Screen". It opens standalone with the
  Undertone icon; lock-screen and headset controls use the Media Session
  metadata (title, artist, album — never artwork).

Audio is streamed from the server with HTTP range requests and is never cached
for offline use: when the network drops, playback pauses with a notice and
resumes the same track from the same position when it returns.

Internet radio is played through the same server (`/api/radio/stations/:id/stream`),
so plain-HTTP and CORS-unfriendly stations still play behind HTTPS. The relay
reads ICY metadata for the now-playing title and never stores the stream. Stations
are a separate list: they never appear in Files, the Library, search, playlists or
the queue.

## Dependencies added for Undertone

The template's dependencies are documented in `docs/template/README.md`. These
three were approved by the owner (2026-12-05) and are the only additions:

| Package | Used for |
|---|---|
| `music-metadata` | Reading embedded tags and technical properties (duration, bitrate, sample rate) for the six supported formats. Read-only: tags are never written. |
| `chokidar` | Watching the music folder for external add/change/remove, as the fast layer above the periodic and manual rescan. |
| `busboy` | Streaming multipart parsing for uploads (US4), so a file of several hundred MB or more is written to disk as it arrives instead of being buffered in memory. |

US5 (library/search), US6 (playlists), US7 (metadata/AI), US8 (internet radio),
US9 (playback history) and US10 (appearance/theme) added **no new dependencies**:
the providers, the AI client, the Radio Browser client, the ICY parser and the
stream relay all use the global `fetch` and Node's built-in streams; the history
recorder is plain TypeScript over the existing audio engine; the theme presets,
WCAG contrast maths and neutral-tone derivation are small pure TypeScript
functions; the dialogs and controls use the existing React/Radix/shadcn
components.

## Optional: GitHub Spec Kit commands

If you want the `/speckit.*` slash commands, run `specify init --here --ai claude`
(or `--ai opencode`) and keep **this** repository's `constitution.md` when asked to
overwrite. Then use `/speckit.plan`, `/speckit.tasks`, `/speckit.analyze`,
`/speckit.implement`. Without Spec Kit, `AGENTS.md` describes the same workflow.
