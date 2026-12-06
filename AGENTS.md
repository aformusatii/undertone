# AGENTS.md — how to build Undertone

You are implementing **Undertone**, a single-user, self-hosted web music player
(PWA). Everything you need is specified in this repository. Follow the
spec-driven workflow below; do not invent features that are not in the spec.

## 1. Read first (in this order)

1. `.specify/memory/constitution.md`: principles. **These override everything else.**
2. `specs/001-personal-music-player/spec.md`: user stories US1–US10, functional requirements FR-xxx, success criteria SC-xxx, clarifications.
3. `specs/001-personal-music-player/ux.md`: layout, interactions, keyboard shortcuts, theming tokens, player behaviour.
4. `design/README.md` and `design/screens/*.dc.html`: the visual design. Match its layout, spacing, type and colours.
5. `docs/decision-log.md`: why things are the way they are. Superseded decisions are NOT in scope.

## 2. Non-negotiables (check every change against these)

- **The player bar is always on screen and playing.** Every section, dialog, panel and mode, desktop and phone. Navigation never stops, restarts or reloads audio (single-page app; the audio element lives in the app shell, outside routed pages). Dialog overlays stop above the player bar.
- **No artwork or imagery.** No album art, visualisers or decorative images. Themes change colours only.
- **The music folder is the source of truth.** Real file operations; never modify audio files or their tags; detect external changes; every path confined to the music folder (reject `..`, absolute paths, symlink escapes).
- **Deletes are permanent** and always confirmed with exact counts.
- **Single user, no in-app authentication.**
- **AI is on demand only.** Never call the AI service automatically. Lookup results the owner asked for are proposals he reviews; automatic lookups only fill empty fields.
- **Secrets** (API keys) are stored server-side, masked in the UI and never logged.

## 3. Tech stack

- If the owner's project template is in this repository (or he points you to it), use its stack and conventions exactly.
- Otherwise, **ask the owner which stack to use before writing code.** If he has no preference, propose a Node.js/TypeScript full-stack setup (he is comfortable with Node.js and React) and wait for his OK.
- Record the decision in `plan.md`.

**Decision (2026-12-05):** the owner's template `tpl-node-webapp` v1.0.0 is in this repository (npm workspaces: `packages/shared` Zod schemas, `apps/api` Hono + Drizzle + SQLite on Node 24, `apps/web` Vite + React 19 + TanStack + Tailwind v4 + shadcn/ui + PWA; Biome, Vitest, Playwright, Docker, GitHub CI). Its conventions are in `docs/template/AGENTS.md` and `docs/template/README.md` ("How to extend"); follow them exactly. The `Users` CRUD example is only a pattern to copy; remove it once Undertone no longer needs it.

## 4. Workflow

0. **Branch**: work on the feature branch `001-personal-music-player` (create it from `main` if missing). Merge to `main` when the feature is accepted.
1. **Plan**: write `specs/001-personal-music-player/plan.md`: stack, architecture, project structure, and a "Constitution check" showing how each principle is met. Also write `research.md` for technical decisions and `data-model.md` for entities (Track, Playlist, PlaylistEntry, RadioStation, PlayEvent, Settings, MetadataProviderConfig). Address at least:
   - track identity across moves and renames (content hash + path);
   - folder watching plus periodic and manual rescan for large libraries;
   - audio streaming with HTTP range requests (seek);
   - server-side relay for HTTP-only or CORS-unfriendly radio streams, and ICY now-playing metadata;
   - Media Session API, background audio, PWA install (including iOS quirks);
   - theme tokens (CSS variables), presets, accent with automatic contrast adjustment;
   - metadata provider interface (e.g. MusicBrainz/AcoustID) and an OpenAI-compatible AI client.
   Also write `contracts/` (the HTTP API: endpoints, request/response shapes, errors; OpenAPI preferred) and `quickstart.md` (how to run the app locally and in Docker, and how to check each P1 story by hand).
   Run the spec's quality checklist again and confirm no principle is violated before moving on.
2. **Tasks**: write `specs/001-personal-music-player/tasks.md`, grouped by user story in priority order (P1: US1, US2, US3; P2: US4, US5, US6; P3: US7, US8, US9, US10), with a foundation phase first (app shell with persistent player, indexing, path safety). Mark tasks that can run in parallel.
3. **Implement**: one user story at a time. For each story:
   - turn its acceptance scenarios into automated tests;
   - build it;
   - confirm the player bar still shows and plays on every screen the story touches;
   - check desktop and a phone-sized viewport;
   - tick its tasks and commit with a message naming the story (e.g. `US3: file manager move/rename`).
   Before implementing, check spec, plan and tasks agree with each other and with the constitution (Spec Kit: `/speckit.analyze`); fix gaps first.
4. Stop after the P1 stories (the MVP) and ask the owner to try it before continuing.

## 5. When something is unclear

The spec has no open questions. If you hit a real ambiguity, prefer the simplest
reading that respects the constitution, note it in `plan.md` under "Assumptions",
and tell the owner. If a change in behaviour is needed, update `spec.md` (and
`docs/decision-log.md`) before changing the code.

## 6. Deployment target

Runs in the owner's home lab, behind his reverse proxy (optionally with SSO). It
needs one configured path to the music folder and a writable data directory for
the database and cache. Provide a Docker setup unless the template dictates
otherwise.
