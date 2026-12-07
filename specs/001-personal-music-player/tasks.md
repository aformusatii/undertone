---
description: "Task list for Undertone (v1) — Personal Music Player"
---

# Tasks: Undertone (v1) — Personal Music Player

**Input**: Design documents from `/specs/001-personal-music-player/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`,
`contracts/openapi.yaml`, `quickstart.md`, `.specify/memory/constitution.md`

**Tests**: REQUIRED for every user story. Per the constitution (VII) and
AGENTS.md §4, each story phase starts with its acceptance tests. Tests must be
written first and must fail before implementation.

**Organization**: Tasks are grouped by user story in priority order
(P1: US1, US2, US3; P2: US4, US5, US6; P3: US7–US10). The **Foundation** phase
comes first and carries the blocking prerequisites named in AGENTS.md §4:
the app shell with a persistent player bar and the audio element outside routed
pages, the indexing pipeline, and path safety.

**Stack**: the owner's `tpl-node-webapp` v1.0.0 is ALREADY scaffolded
(packages/shared, apps/api, apps/web, e2e). Setup extends it; it is never
re-generated. Approved new deps: `music-metadata`, `chokidar`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no incomplete dependencies)
- **[Story]**: US1–US10 for user-story tasks; omitted in Setup, Foundation and Polish
- Every task names exact file paths

## Path Conventions

npm workspaces monorepo: `packages/shared/src/`, `apps/api/src/`,
`apps/web/src/`, `e2e/`. API tests are colocated (`*.routes.test.ts`), web unit
tests colocated (`*.test.ts`), e2e in `e2e/*.spec.ts` (3 viewports).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Extend the existing template with the Undertone deployment knobs and
test scaffolding. No application code yet; no re-scaffolding.

- [X] T001 Confirm the template baseline is green before changes: `npm run typecheck && npm run lint && npm test` from `package.json` scripts at the repository root; record the Node 24 / npm workspace versions in `specs/001-personal-music-player/quickstart.md` if they differ.
- [X] T002 Add the required `MUSIC_DIR` env var to `apps/api/src/env.ts` (absolute path, resolved, must exist and be a directory, fail fast) and document it in new `apps/api/.env.example`; keep `DATABASE_PATH`/`HOST`/`PORT` unchanged.
- [X] T003 [P] Add the two owner-approved dependencies `music-metadata` and `chokidar` to `apps/api/package.json` and list them in `README.md` (template rule: new deps are listed).
- [X] T004 [P] Pass `MUSIC_DIR` through containers: `docker-compose.yml`, `docker-compose.override.yml.example` and `Dockerfile` (volume mount, env, no write access assumptions); note that audio is never stored in `./data`.
- [X] T005 [P] Add a real-temp-folder test helper in `apps/api/src/test-support/music-dir.ts` (create nested folders/files, copy fixtures, cleanup, safe removal) for API tests.
- [X] T006 [P] Commit minimal real audio fixtures (tagged and untagged) for MP3, M4A/AAC, FLAC, OGG, Opus and WAV under `apps/api/src/test-support/fixtures/`, plus a README noting their provenance and that tags are never written.
- [X] T007 [P] Extend `e2e/playwright.config.ts` and `e2e/helpers.ts` to create/reset a deterministic temp `MUSIC_DIR` per run (folders, a 12-track folder, untagged files, Unicode names) and expose helpers to add/remove files externally during a test.
- [X] T008 [P] Add a typed in-memory DB + migrations + default Settings-row helper in `apps/api/src/test-support/db.ts` (fresh database per test, real migrations, mirrors `users.routes.test.ts`).

**Checkpoint**: `npm run typecheck && npm run lint && npm test` still green.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure every story depends on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.
Includes the persistent app shell (audio element outside routed pages), path
safety and indexing.

### Data, contracts, safety, indexing

- [X] T009 Extend `apps/api/src/db/schema.ts` with Track, TrackField, Playlist, PlaylistEntry, RadioStation, PlayEvent, Settings and MetadataProviderConfig and generate the migration in `apps/api/drizzle/`. Honour `data-model.md` constraints: `Track.path` (UNIQUE, relative, non-empty, no `..`/NUL), `TrackField.field`/`TrackField.source` enums + UNIQUE(`trackId`,`field`), `Playlist.name` (unique, trimmed, non-empty), `PlaylistEntry.position` (0-based) + `PlaylistEntry.unavailable`, `RadioStation.url` (http(s)) + non-empty name, `PlayEvent` exactly one of `trackId`/`stationId`, `Settings.themePreset`/`neutralTone` enums + `accent` `#rrggbb` + `musicDir` read-only, `MetadataProviderConfig.providerId`/`enabled`/`order`/`credentials`; add indexes on `Track.path`, `PlaylistEntry.playlistId,position`, `PlayEvent.startedAt`.
- [X] T010 [P] Add shared file/folder schemas in `packages/shared/src/files.schema.ts`: FolderEntry, FolderTree, BulkResult, ConflictStrategy, OperationResult, request bodies for folder/rename/move/delete/upload.
- [X] T011 [P] Add track schemas in `packages/shared/src/track.schema.ts`: Track, TrackSortField (20 fields from the contract), paginated list query, `/search` result, MetadataPatch (per `data-model.md` TrackField.field enum).
- [X] T012 [P] Add playlist schemas in `packages/shared/src/playlist.schema.ts`: PlaylistSummary, PlaylistEntry, Playlist, from-folder/add/reorder/duplicate requests.
- [X] T013 [P] Add station schemas in `packages/shared/src/station.schema.ts`: RadioStation (`url` http(s), per `data-model.md` RadioStation.url), directory entry, check/reorder requests.
- [X] T014 [P] Add history schemas in `packages/shared/src/history.schema.ts`: PlayEvent (kind track/radio, exactly one reference), list query, clear body.
- [X] T015 [P] Add settings schemas in `packages/shared/src/settings.schema.ts`: masked Secrets (has/hint, never full), theme preset/accent/neutralTone enums, provider config, SettingsPatch, RescanStatus, library stats.
- [X] T016 [P] Add metadata schemas in `packages/shared/src/metadata.schema.ts`: FieldSource, TrackFieldView, TrackProperties, LookupProposal, bulk patch/lookup shapes.
- [X] T017 Export all new schemas from `packages/shared/src/index.ts` and add constraint unit tests in `packages/shared/src/*.schema.test.ts` (enums, url/name validation, masking shapes).
- [X] T018 Implement `apps/api/src/lib/path-safety.ts` (resolve against `MUSIC_DIR`; reject absolute input, `..`, NUL, path separators in names; `realpath` symlink-escape check; assert confined before any read/write) with `apps/api/src/lib/path-safety.test.ts` covering `Track.path` from `data-model.md`.
- [X] T019 [P] Implement `apps/api/src/index/fingerprint.ts` (SHA-256 of first 64 KiB ‖ last 64 KiB ‖ uint64-le size) with unit tests for identical copies at different paths, same-size-different-content, and large-file streaming.
- [X] T020 [P] Implement `apps/api/src/index/tag-reader.ts` using `music-metadata` for the six supported formats (tags + duration/format/bitrate/sampleRate, read-only) with unit tests against the fixtures in `apps/api/src/test-support/fixtures/`.
- [X] T021 Implement `apps/api/src/index/scanner.ts`: full scan, per-file index, reconcile diff (add / move-by-fingerprint / remove / update), `searchText` normalisation column (lowercase, NFD + strip combining marks), upsert Track rows; tests use the temp music folder and in-memory DB.
- [X] T022 Implement `apps/api/src/index/watcher.ts` with `chokidar` (add/change/unlink debounce) plus a suppression API used during in-app operations; tests simulate external add/remove/rename.
- [X] T023 Implement `apps/api/src/index/rescan.ts`: periodic scan scheduler (60 s default), manual rescan orchestration with `running/progress/added/removed/updated/lastScanAt`, single-flight guard; unit tests.
- [X] T024 Create the default Settings row and `apps/api/src/features/settings/settings.repository.ts` (single row id=1; `musicDir` from env, read-only; secrets stored but only `hasApiKey`/`hasSecret` + last 4 chars returned), with tests for masking and `data-model.md` Settings.themePreset/accent/neutralTone validation.
- [X] T025 Implement settings routes in `apps/api/src/features/settings/settings.routes.ts`: `GET/PATCH /api/settings`, `POST /api/settings/rescan`, `GET /api/settings/rescan/status`, `GET /api/library/stats`; contract tests including "secret never returned in full".
- [X] T026 Implement HTTP range streaming in `apps/api/src/streaming/range.ts` and `GET /api/stream/:trackId` (200/206 with `Accept-Ranges`, `Content-Range`, correct `Content-Type`, 404/416, path confinement) with tests using `Range` headers.
- [X] T027 Wire the new routers and startup in `apps/api/src/app.ts` and `apps/api/src/server.ts`: register all feature routers, keep the 100 KiB JSON `bodyLimit` but exempt streaming/upload routes, start scanner + watcher + periodic rescan after migrations, graceful shutdown.

### App shell, persistent player, theme tokens

- [X] T028 Define the default colour tokens (background/surface/border/text/text-muted/accent/accent-text/danger/selection; light + dark) in `apps/web/src/theme/tokens.css` and apply them from `apps/web/src/index.css` with `data-theme`/`data-mode`/`data-density` attributes; no imagery, no gradients.
- [X] T029 Rebuild `apps/web/src/components/AppShell.tsx` as the app frame: desktop sidebar (Files, Library, Radio, History, Settings, Playlists), phone bottom nav (Files, Library, Playlists, Radio, More), content slot, and a reserved, fixed player-bar region that no page/dialog may cover; add thin route stubs in `apps/web/src/routes/` for every section and update `apps/web/src/routes/__root.tsx` so the shell wraps `<Outlet />`.
- [X] T030 Create the single audio element outside routed pages: `apps/web/src/player/audio-engine.ts` (singleton `<audio>` mounted by the shell, never unmounted) and `apps/web/src/player/queue-store.ts` (original + shuffled order, current index, shuffle/repeat, play next/add to queue operations); unit tests for queue/shuffle/repeat semantics.
- [X] T031 Create `apps/web/src/player/PlayerBar.tsx` and mount it in `apps/web/src/components/AppShell.tsx` above the bottom nav: always rendered, empty state "Nothing playing — pick a track" (FR-049), compact text-only, progress line; dialogs/sheets stop above it (overlay offset contract).
- [X] T032 [P] Implement `apps/web/src/player/device-state.ts`: localStorage persistence of current item, position, queue (original/shuffled), shuffle/repeat, volume, last view, column/sort prefs and device name (default derived from browser+OS); hydrate paused; unit tests, no server sync.
- [X] T033 Create the Settings page shell `apps/web/src/features/settings/pages/SettingsPage.tsx` + route: read-only music folder, library statistics, Rescan button with progress/last-scan status, device name field placeholder, and sections for Appearance/Providers/History to be filled by later stories.

**Checkpoint**: Foundation ready. All P1 stories can now start; the shell renders
the persistent player bar on every stub screen.

---

## Phase 3: User Story 1 — Browse the music folder and play (Priority: P1) 🎯 MVP

**Goal**: Navigate the music folder and play with a full queue and controls;
playback survives navigation and is restored per device.

**Independent Test**: Folder of audio files → open app, browse, play the 5th of
12, use all controls, navigate, reopen and resume paused at the same position.

### Tests for User Story 1 ⚠️ (write first, must fail)

- [X] T034 [P] [US1] Contract tests for `GET /api/files`, `GET /api/files/tree`, `GET /api/stream/:trackId` (range 200/206/416, path safety) in `apps/api/src/features/files/files.routes.test.ts`; cover acceptance 1–2 (folders before files, hidden/non-audio filtered, breadcrumb parent).
- [X] T035 [P] [US1] Playwright acceptance suite `e2e/us1-browse-play.spec.ts`: scenarios 1–10 at 375/768/1280 px, including "navigate away → audio position keeps advancing", "dialog never covers bar", "resume ±2 s", "no cross-device state".

### Implementation for User Story 1

- [X] T036 [US1] Implement folder listing and tree in `apps/api/src/features/files/files.repository.ts`: relative paths, folders before files, dot-files and non-audio hidden, breadcrumb `parent`, folder track counts, basic Track projection (tags with filename-as-title fallback).
- [X] T037 [US1] Implement `apps/api/src/features/files/files.routes.ts` for `GET /api/files` and `GET /api/files/tree`, using path safety and the shared schemas; register in `apps/api/src/app.ts`.
- [X] T038 [US1] Add `apps/web/src/features/files/api/files.queries.ts` (TanStack Query options for folder, tree, stream URL) and `apps/web/src/features/files/pages/FilesPage.tsx`: breadcrumb, folder table (folders first), open folder, back/Alt+↑, empty state.
- [X] T039 [US1] Add `apps/web/src/features/files/components/FolderTree.tsx` (expandable sidebar tree, valid drop targets later) and the splat route `apps/web/src/routes/files/$.tsx` so any folder path is addressable.
- [X] T040 [US1] Implement play-from-list in `apps/web/src/player/use-play-track.ts`: double-click/Enter/tap plays a track and queues the rest of the displayed list in displayed order (FR-041); action "Play" from any list uses the same hook.
- [X] T041 [US1] Implement playback controls in `apps/web/src/player/PlayerControls.tsx` and audio-engine wiring: play/pause, next, previous (restart if >3 s), seek, volume, mute, shuffle, repeat off→all→one, elapsed/remaining (FR-040).
- [X] T042 [US1] Implement `apps/web/src/player/QueuePanel.tsx`: view queue, drag reorder, remove, clear, and "Play next"/"Add to queue" actions on tracks/selections; shuffle off restores original order (FR-042).
- [X] T043 [US1] Implement resume on reopen in `apps/web/src/player/hydrate.ts`: restore track, position, queue, shuffle/repeat, volume, last folder paused; write position state throttled; tests for ±2 s fidelity and no cross-device sharing (FR-046).
- [X] T044 [P] [US1] Add reusable track columns for the folder view in `apps/web/src/features/files/components/TrackColumns.tsx` (Title, Artist, Album, Year, Genre, Duration) with duration formatting and truncation.
- [X] T045 [US1] Implement phone playback UI: `apps/web/src/player/MiniPlayer.tsx` above the bottom nav (incl. selection mode) and the full `apps/web/src/player/PlayerSheet.tsx` with swipe-down/back collapse (acceptance 10, FR-043).
- [X] T046 [US1] Handle unplayable files in `apps/web/src/player/audio-engine.ts`: clear message, skip to next queued item instead of stopping (edge case), and a test with an unsupported fixture extension.
- [X] T047 [US1] Point the app entry at the new shell: `apps/web/src/routes/index.tsx` redirects to `/files`, navigation shows Files first, and the Users nav link/landing page is no longer reachable (Users code removed in T144).

- [X] T153 [US1] Fix the now-playing vs. selected row states in `apps/web/src/features/files/pages/FilesPage.tsx` and `apps/web/src/features/files/components/TrackColumns.tsx`: playing = accent icon + accent semibold title + `aria-current`/`data-playing`; selected = `bg-selection` only; they may coexist (US1#11, FR-022, `ux.md` §3).

**Checkpoint**: US1 is fully functional and independently testable — the MVP.

---

## Phase 4: User Story 2 — Listen on the phone like a native player (Priority: P1)

**Goal**: Installable PWA, background/locked-screen playback, OS media controls,
keyboard control, resilient to network loss.

**Independent Test**: Install on Android/iOS, play, lock screen, control from
lock screen and headset; media keys and shortcuts work on desktop; network drop
does not restart the queue.

### Tests for User Story 2 ⚠️

- [X] T048 [P] [US2] Playwright suite `e2e/us2-mobile-player.spec.ts`: installability (manifest, icons, standalone display), keyboard shortcuts, media-key handling, offline→online resume without queue loss, queue advances on `ended`.
- [X] T049 [P] [US2] Unit tests for media-session mapping in `apps/web/src/player/media-session.test.ts`: metadata title/artist/album, **no artwork** ever set, action handlers registered, live-radio title updates.

### Implementation for User Story 2

- [X] T050 [US2] Implement `apps/web/src/player/media-session.ts`: `navigator.mediaSession` metadata + play/pause/next/previous/seekto/stop handlers, no artwork, tab title `▶ Title — Artist`; wire into the audio engine in `apps/web/src/player/audio-engine.ts`.
- [X] T051 [US2] Finish PWA install: manifest (name, short name, standalone/fullscreen, theme colours, icons) and iOS meta tags in `apps/web/vite.config.ts` / `apps/web/index.html`, documented HTTPS requirement in `README.md`; ensure the app shell precache is `NetworkOnly` for `/api` (no offline audio).
- [X] T052 [US2] Make background playback reliable in `apps/web/src/player/audio-engine.ts`: `playsinline`, unmounted-never `<audio>` in the DOM, iOS gesture unlock, advance through queue on `ended`, no re-creation on navigation (FR-045).
- [X] T053 [US2] Implement desktop shortcuts from `ux.md` §4 in `apps/web/src/player/use-keyboard-shortcuts.ts` (Space, ←/→, Ctrl+←/→, Ctrl+↑/↓ volume, M, S, R, / or Ctrl+K, Enter, Backspace/Alt+↑, F2, Delete, Alt+Enter, Q, ?) and the help overlay `apps/web/src/components/ShortcutHelp.tsx`. The selection-dependent file actions (F2, Delete, Alt+Enter, Ctrl/Cmd+X/V) are wired with the Files selection model in US3.
- [X] T054 [US2] Implement the device-name default and Settings field in `apps/web/src/features/settings/components/DeviceNameField.tsx`, stored per device via `apps/web/src/player/device-state.ts` and later echoed on history writes (FR-047).
- [X] T055 [US2] Implement network-loss resilience in `apps/web/src/player/network-recovery.ts`: detect offline/online, pause with a notice, resume from the same position and keep the queue; wire the existing `OfflineBanner` (FR-048).

**Checkpoint**: US1 and US2 both work independently on desktop and phone.

---

## Phase 5: User Story 3 — Organise files and folders (Priority: P1)

**Goal**: Real file operations confined to `MUSIC_DIR`: create, rename, move
(bulk), delete with exact counts, conflict choices, selection and external-change
detection.

**Independent Test**: In a test folder create, rename, multi-move and delete on
desktop and a phone viewport; trigger conflicts; change files externally and see
the app catch up within a minute.

### Tests for User Story 3 ⚠️

- [X] T056 [P] [US3] API tests `apps/api/src/features/files/files.mutations.test.ts`: create folder, rename (extension preserved unless changed), bulk move with per-item results, delete counts including nested content, conflicts replace/keepBoth/skip, refusal of `..`/absolute/separator/symlink-escape names, move folder into itself.
- [X] T057 [P] [US3] Playwright suite `e2e/us3-file-manager.spec.ts`: new folder, rename via F2, Ctrl/Shift multi-select and drag-move, phone long-press selection + action bar, conflict "apply to all", delete confirmation wording/counts, undo toast, external change within 1 minute, manual Rescan.

### Implementation for User Story 3

- [X] T058 [US3] Implement file mutations in `apps/api/src/features/files/files.repository.ts`: `createFolder`, `rename` (keep extension unless explicitly edited), `moveMany` (refuse into self/sub-folder, conflict strategy, continue on per-item failure), `deleteMany` (recursive file/folder counts, permanent), and a preview counter for confirmations.
- [X] T059 [US3] Implement routes in `apps/api/src/features/files/files.routes.ts`: `POST /api/files/folders`, `POST /api/files/rename`, `POST /api/files/move`, `POST /api/files/delete-preview` (exact recursive counts for FR-024), `DELETE /api/files`, returning `BulkResult`/409 conflict payloads per `contracts/openapi.yaml`; register in `apps/api/src/app.ts`.
- [X] T060 [US3] Implement post-operation reconciliation in `apps/api/src/index/reconcile-operation.ts`: update `Track.path` in place for in-app rename/move (same `id`), remove Track + TrackField edits on delete, set `PlaylistEntry.unavailable = true` (per `data-model.md` PlaylistEntry.unavailable), and suppress watcher events for the operation.
- [X] T061 [US3] Implement the web selection model `apps/web/src/features/files/use-selection.ts` (click, Ctrl/Cmd+click, Shift range, Select all) plus touch selection mode with checkboxes and `apps/web/src/features/files/components/SelectionBar.tsx` (Add to playlist · Move · Delete · More).
- [X] T062 [US3] Add the context menu `apps/web/src/features/files/components/ContextMenu.tsx` with the FR-026 items for tracks and folders (playlist submenu is filled by US6), triggered by right-click and long-press.
- [X] T063 [US3] Add `apps/web/src/features/files/components/NewFolderDialog.tsx` and `RenameDialog.tsx` with client name validation (no separators, no `..`, illegal names explained, extension handling).
- [X] T064 [US3] Add `apps/web/src/features/files/components/MoveToPicker.tsx` and drag-and-drop onto table rows/folder tree (hover-expand after 1 s, invalid target cursor), including Ctrl+X/Ctrl+V cut-paste as the keyboard equivalent.
- [X] T065 [US3] Add `apps/web/src/features/files/components/DeleteDialog.tsx`: fetch exact recursive counts from `POST /api/files/delete-preview` ("Delete 3 folders and 41 files?"), permanent/cannot-be-undone wording, confirmation; delete blocked unless confirmed.
- [X] T066 [US3] Add shared `apps/web/src/features/files/components/ConflictDialog.tsx` (Replace · Keep both · Skip + "Do this for all remaining conflicts (n)") and wire it into rename, move and (later) upload.
- [X] T067 [US3] Add `apps/web/src/features/files/components/BulkResultBanner.tsx`: per-item success/failure summary with "Show details", failures never hide successes (FR-025).
- [X] T068 [US3] Add move/rename undo in `apps/web/src/features/files/use-undo.ts`: 8-second toast, reversing the operation via the same mutation API; no undo for delete.
- [X] T069 [US3] Add rescan UI in `apps/web/src/features/settings/components/LibrarySection.tsx`: "Rescan library" button, progress, last-scan status; ensure watcher/periodic scan surface external changes in the Files/Library views without restart (FR-012, SC-007).

- [X] T155 [US3] Fix checkbox selection in the folder table (`apps/web/src/features/files/pages/FilesPage.tsx`): wrap the box in a `data-selection-control` label hit area and ignore row-level selection handling for clicks on it, so one click == one `selection.toggle` (FR-022, `ux.md` §3).
- [X] T156 [US3] [P] Playwright additions in `e2e/us3-file-manager.spec.ts`: the desktop checkbox toggles once on and off, Shift/Ctrl row behaviour is unchanged, and the playing row is marked `aria-current` and never selected.
- [X] T157 [US3] [P] Vitest component tests for the row states and the checkbox (`apps/web/src/features/files/components/TrackRow.test.tsx`, `apps/web/src/features/library/components/TrackRow.test.tsx`): playing vs. selected markers, selection independent of playback, one toggle per checkbox click, Shift/Ctrl/plain row behaviour unchanged; add the jsdom + Testing Library setup.

**Checkpoint**: All P1 stories are complete — MVP ready for the owner to try.

---

## Phase 6: User Story 4 — Upload music by drag and drop (Priority: P2)

**Goal**: Upload files/folders with progress, cancel, conflict handling and
immediate indexing.

**Independent Test**: Drop 100+ files and a folder tree, cancel one, resolve a
conflict, confirm files appear and play without rescan.

### Tests for User Story 4 ⚠️

- [X] T070 [P] [US4] API tests `apps/api/src/features/files/files.upload.test.ts`: multipart structure preserved, non-audio skipped with reason, conflict strategies + apply-to-all semantics, large sparse file (≥2 GB limit), partial-file cleanup on failure, path confinement, immediate indexing.
- [X] T071 [P] [US4] Playwright suite `e2e/us4-upload.spec.ts`: drop files/folders onto the window and a folder row, upload buttons/pickers, per-file progress and statuses, cancel single/all, conflict choices, files playable immediately.

### Implementation for User Story 4

- [X] T072 [US4] Implement streaming multipart upload `POST /api/files/upload` in `apps/api/src/features/files/files.upload.ts`: parse without buffering whole files, write to a temp file then atomically move into the destination (confined by path safety), enforce the configured max size, remove partial files on failure/disk-full; keep `bodyLimit` exempted for this route.
- [X] T073 [US4] Index uploaded files immediately on completion via `apps/api/src/index/index-file.ts` (single-file index + search text + settings-driven auto-lookup hook point), invalidating library stats.
- [X] T074 [US4] Implement the client upload manager `apps/web/src/features/upload/upload-manager.ts`: queue with per-file states waiting/uploading/done/failed/skipped/cancelled, XHR progress, cancel single/all, survives navigation, retries none, memory-safe for 2 GB files.
- [X] T075 [US4] Implement `apps/web/src/features/upload/components/DropZone.tsx`: window-level and folder-row drop targets, highlight, dropped sub-folder structure via `webkitRelativePath`, OS-file detection separate from internal drags.
- [X] T076 [US4] Implement `apps/web/src/features/upload/components/UploadButtons.tsx`: "Upload files" and "Upload folder" pickers (multiple + `webkitdirectory`) in the top bar and Files toolbar.
- [X] T077 [US4] Implement `apps/web/src/features/upload/components/UploadPanel.tsx`: overall progress, per-file rows with reason, cancel controls, "Show details"; mount as a right-side panel/sheet that never covers the player bar.
- [X] T078 [US4] Connect conflicts and completion in `apps/web/src/features/upload/upload-manager.ts`: reuse `ConflictDialog` with apply-to-all, report skipped unsupported files, and refresh folder/library queries when uploads finish (FR-033).

**Checkpoint**: Uploads work while US1–US3 keep functioning.

---

## Phase 7: User Story 5 — Library view with metadata and search (Priority: P2)

**Goal**: Sortable, configurable library table plus instant accent-insensitive
search and quick filters.

**Independent Test**: With a few thousand tagged/untagged files sort, customise
columns, search by artist/album/file name, filter, and keep the setup on reload.

### Tests for User Story 5 ⚠️

- [X] T079 [P] [US5] API tests `apps/api/src/features/tracks/tracks.routes.test.ts`: sort whitelist (never raw SQL), direction, pagination envelope, artist/album/genre/folder filters, accent- and case-insensitive `q`, `/api/search`, untagged title fallback, play count/last played sort.
- [X] T080 [P] [US5] Playwright suite `e2e/us5-library-search.spec.ts`: default columns, add/remove/reorder/resize and reload persistence, header sort toggling, as-you-type search with play/queue/add-to-playlist, quick filters, folder view columns.

### Implementation for User Story 5

- [X] T081 [US5] Implement effective display values in `apps/api/src/features/tracks/tracks.repository.ts`: precedence manual > lookup/ai > auto > tag > filename (Title only) per FR-051 and `data-model.md` Track effective values; expose `searchText` maintenance from the indexer.
- [X] T082 [US5] Implement `apps/api/src/features/tracks/tracks.routes.ts`: `GET /api/tracks` (q, filters, sort, pagination), `GET /api/search` (limit, total), both using the whitelist→column map; register in `apps/api/src/app.ts`.
- [X] T083 [US5] Implement `apps/web/src/features/library/pages/LibraryPage.tsx`: TanStack Table over paginated API, URL-as-state (page/pageSize/sortBy/sortDir), all 20 selectable columns, duration/size/date formatting, row actions.
- [X] T084 [US5] Implement `apps/web/src/features/library/components/ColumnChooser.tsx` and `use-table-prefs.ts`: add/remove/reorder/resize columns, persisted per device (device-state), desktop-only customisation with phone collapsing to two-line rows.
- [X] T085 [US5] Implement global search `apps/web/src/features/search/components/SearchBox.tsx` (+ results page/popover): top-bar and `/` / Ctrl+K focus, debounced as-you-type, play/queue/add-to-playlist on results, available from every screen (FR-052).
- [X] T086 [US5] Implement quick filters in `apps/web/src/features/library/components/QuickFilters.tsx`: clickable Artist/Album/Genre values that set the corresponding filter (FR-053).
- [X] T087 [US5] Reuse the library columns in the folder view (`apps/web/src/features/files/components/TrackColumns.tsx` + column prefs) so folder browsing shows the same metadata (US5#5).
- [X] T088 [US5] Ensure untagged/empty metadata renders correctly in `apps/web/src/features/library/components/TrackRow.tsx`: filename as Title, other fields blank, no placeholder artwork.

- [X] T154 [US5] Apply the same playing marker in `apps/web/src/features/library/components/TrackRow.tsx` (desktop + phone) and stop using `aria-selected` for the current track (US1#11, FR-022).

**Checkpoint**: Library and search work independently of playlists/radio.

---

## Phase 8: User Story 6 — Playlists (Priority: P2)

**Goal**: Build and manage playlists from files, selections and folders, with
availability handling.

**Independent Test**: Create playlists from a folder/selection/search, edit,
reorder, play, rename, duplicate, delete; unavailable entries recover.

### Tests for User Story 6 ⚠️

- [X] T089 [P] [US6] API tests `apps/api/src/features/playlists/playlists.routes.test.ts`: CRUD, unique name, duplicate, from-folder recursion + display order + default name, add entries with duplicate add/skip, reorder (positions stay unique), remove, counts/duration, remove-unavailable, deletion never touches files.
- [X] T090 [P] [US6] Playwright suite `e2e/us6-playlists.spec.ts`: add from context menu, >100-count confirmation, drag onto sidebar, create from folder, reorder/remove, play/unavailable skip, rename/duplicate/delete confirmation.

### Implementation for User Story 6

- [X] T091 [US6] Implement `apps/api/src/features/playlists/playlists.repository.ts`: create/rename/duplicate/delete, ordered entries with contiguous `position` (`data-model.md` PlaylistEntry.position), derived count/duration, recursive folder expansion in folder display order, duplicate detection per `Playlist.name` and entry rules.
- [X] T092 [US6] Implement `apps/api/src/features/playlists/playlists.routes.ts` for every playlist endpoint in `contracts/openapi.yaml` (list/create/from-folder/get/patch/delete/duplicate/entries add+remove/reorder/remove-unavailable); register in `apps/api/src/app.ts`.
- [X] T093 [US6] Maintain playlist availability in `apps/api/src/index/playlist-availability.ts`: on rescan/delete set `PlaylistEntry.unavailable = true`, on fingerprint return set it back to false; tests for recover-on-return and bulk removal.
- [X] T094 [US6] Implement the sidebar playlists list in `apps/web/src/features/playlists/components/PlaylistsNav.tsx`: names, counts, "+ New", empty state, link to playlist page.
- [X] T095 [US6] Implement `apps/web/src/features/playlists/pages/PlaylistPage.tsx`: header with count/total duration, play all, shuffle play, drag reorder, remove entries, rename, duplicate, delete with confirmation, empty state.
- [X] T096 [US6] Implement `apps/web/src/features/playlists/components/AddToPlaylistMenu.tsx`: filter field, most-recently-used first, "New playlist…", add-to-end, duplicate add/skip question, >100 confirmation for folders.
- [X] T097 [US6] Implement `apps/web/src/features/playlists/components/CreateFromFolderDialog.tsx`: editable default name (folder name), recursive count preview, 3-interaction flow (SC-004).
- [X] T098 [US6] Make sidebar playlist items drop targets in `apps/web/src/features/playlists/components/PlaylistDropTarget.tsx` (desktop drag from any list adds tracks, menu equivalent on touch).
- [X] T099 [US6] Render unavailable entries in `apps/web/src/features/playlists/components/UnavailableEntries.tsx`: "Unavailable" label, skipped during playback, "Remove unavailable tracks" action, recover automatically when files return.

**Checkpoint**: Playlists complete; US1–US5 unaffected.

---

## Phase 9: User Story 7 — Fix and enrich metadata (Priority: P3)

**Goal**: Properties editing with provenance, pluggable lookups, on-demand AI,
review-before-accept.

**Independent Test**: Index untagged files, confirm auto-fill, edit properties,
re-look up, ask AI with a hint, accept per field; provider failure changes nothing.

### Tests for User Story 7 ⚠️

- [X] T100 [P] [US7] API tests `apps/api/src/features/tracks/tracks.metadata.test.ts`: GET properties with per-field sources, PATCH manual overrides, reset (delete TrackField rows), bulk patch with mixed values, lookup returns proposals without persisting, accept persists lookup/ai source, auto fills only empty fields, AI unconfigured → 409, provider/AI failure leaves values untouched, secrets masked.
- [X] T101 [P] [US7] Unit tests for the provider layer: `apps/api/src/metadata/provider.test.ts` (order/enable/disable), MusicBrainz mapping, AI client request/response with mocked `fetch`, no artwork field ever requested or stored.
- [X] T102 [P] [US7] Playwright suite `e2e/us7-metadata.spec.ts`: Properties dialog metadata/file panes, source badges, save/reload persistence, Look up again review + accept, Ask AI disabled state, bulk edit "Mixed", bulk lookup review.

### Implementation for User Story 7

- [X] T103 [US7] Define the provider interface and registry in `apps/api/src/metadata/provider.ts` (`id`, `kind: metadata|ai`, `enabled`, `order`, `lookup(input): FieldProposal[]`), text metadata only, no artwork.
- [X] T104 [P] [US7] Implement the MusicBrainz provider in `apps/api/src/metadata/musicbrainz.ts` (free/open, no account, user-agent, timeout, field normalisation).
- [X] T105 [P] [US7] Implement the OpenAI-compatible AI client in `apps/api/src/metadata/ai-client.ts` (baseUrl/model/apiKey from Settings, optional hint, explanation, strict JSON, timeout, never called automatically).
- [X] T106 [US7] Implement `apps/api/src/features/tracks/track-fields.repository.ts`: per-field overrides with `source` enum manual|lookup|ai|auto (per `data-model.md` TrackField.source), UNIQUE(`trackId`,`field`), effective-value resolution and Reset to file tags.
- [X] T107 [US7] Implement metadata routes in `apps/api/src/features/tracks/tracks.routes.ts`: `GET/PATCH /api/tracks/:id`, `PATCH /api/tracks` (bulk), `POST /api/tracks/:id/lookup`, `POST .../lookup/accept`, `POST .../ai`, `POST /api/tracks/bulk/lookup`.
- [X] T108 [US7] Implement automatic lookup after indexing in `apps/api/src/metadata/auto-lookup.ts`: only when `autoLookupEnabled` and title/artist missing, providers in configured order, fill empty fields only, mark `auto`, revertible; never for AI (FR-074, Principle V).
- [X] T109 [US7] Implement provider/AI settings endpoints in `apps/api/src/features/settings/settings.routes.ts`: `POST /api/settings/providers/:providerId/test`, `POST /api/settings/ai/test`, provider enable/order/credentials patch with masked secrets.
- [X] T110 [US7] Implement `apps/web/src/features/metadata/components/PropertiesDialog.tsx`: editable metadata + read-only file info, per-field source badge (Tag · Auto · Lookup · AI · Manual), reset, Look up again / Ask AI buttons; mounted as a panel that stops above the player bar.
- [X] T111 [US7] Implement `apps/web/src/features/metadata/components/ReviewPanel.tsx`: current → proposed with per-field checkboxes, Accept selected / Accept all / Discard, AI explanation paragraph; nothing saved before acceptance.
- [X] T112 [US7] Implement `apps/web/src/features/metadata/components/BulkEditDialog.tsx`: shared-field bulk edit with "Mixed" placeholders left untouched unless edited, plus bulk lookup with per-track review.
- [X] T113 [US7] Implement `apps/web/src/features/metadata/components/AskAiButton.tsx` and failure handling: disabled with a link to Settings when unconfigured, predictable messages on timeout/error, no value changes on failure (US7#7, US7#9).

**Checkpoint**: Metadata flows work without affecting playback or files.

---

## Phase 10: User Story 8 — Internet radio (Priority: P3)

**Goal**: Separate Radio section with directory search, add-by-URL, relay playback
(plain HTTP/CORS), ICY now-playing, live-mode player.

**Independent Test**: Search the directory, add two stations and one by URL, edit,
reorder, delete, play each including a plain-HTTP stream; lock-screen controls.

### Tests for User Story 8 ⚠️

- [X] T114 [P] [US8] API tests `apps/api/src/features/radio/radio.routes.test.ts`: CRUD + reorder, check endpoint resolves playlist URLs, directory search proxied, stream relay (mock upstream), nowplaying, invalid URL rejected (`data-model.md` RadioStation.url), stations excluded from `/tracks`, `/search`, playlists and queue data.
- [X] T115 [P] [US8] Unit tests for parsers: `apps/api/src/radio/icy.test.ts` (metaint chunking, StreamTitle changes, missing metadata), `apps/api/src/radio/resolve-stream.test.ts` (m3u/pls/xspf, relative URLs), `apps/api/src/radio/radio-browser.test.ts`.
- [X] T116 [P] [US8] Playwright suite `e2e/us8-radio.spec.ts`: station list/reorder/edit/delete, find-and-add with preview, add by URL with failing test warning but save, live player state (LIVE, seek/shuffle/repeat disabled), now-playing title, restore paused on reopen.

### Implementation for User Story 8

- [X] T117 [US8] Implement `apps/api/src/features/radio/radio.repository.ts` and `radio.routes.ts`: list/create/edit/delete/reorder/check per the contract, `http(s)` URL validation, position order, `directoryId` re-sync fields.
- [X] T118 [P] [US8] Implement stream URL resolution in `apps/api/src/radio/resolve-stream.ts`: hand-rolled `.m3u/.pls/.xspf` parsing, first direct stream, relative URL resolution, size/time limits.
- [X] T119 [P] [US8] Implement ICY metadata parsing and the latest-title cache in `apps/api/src/radio/icy.ts` (`icy-metaint` chunking, StreamTitle, timestamps, no metadata → null).
- [X] T120 [US8] Implement the server-side relay `GET /api/radio/stations/:id/stream` in `apps/api/src/radio/relay.ts`: global `fetch`, pipe upstream to client, plain HTTP allowed, abort on client disconnect, upstream timeout → 502, no buffering of whole streams.
- [X] T121 [US8] Implement the Radio Browser client and `GET /api/radio/directory/search` in `apps/api/src/radio/radio-browser.ts` (server-side proxy, name/tag/country/language, limit, graceful failure with empty results).
- [X] T122 [US8] Implement `apps/web/src/features/radio/pages/RadioPage.tsx`: ordered station list (Name, Info, Date added), play/preview, drag reorder, edit, delete with confirmation, empty state.
- [X] T123 [US8] Implement `apps/web/src/features/radio/components/FindStationDialog.tsx`: Search directory tab with filters, results table, preview, one-action add; uses the proxied endpoint.
- [X] T124 [US8] Implement `apps/web/src/features/radio/components/AddByUrlDialog.tsx`: Name, URL, Note, "Test stream" (resolves playlists), warn-but-still-save on failure (US8#3).
- [X] T125 [US8] Implement live playback mode in `apps/web/src/player/live-mode.ts` and `PlayerBar.tsx`: station replaces track playback, `Station · LIVE`, seek/shuffle/repeat disabled, elapsed listening time, poll `/nowplaying` and update bar + Media Session title, resume rejoins live stream.
- [X] T126 [US8] Restore radio as the current item paused on reopen (current item union in `apps/web/src/player/device-state.ts`) and keep stations out of tracks/library/search/queue in all client list components.

**Checkpoint**: Radio works independently; player bar keeps track/radio state.

---

## Phase 11: User Story 9 — Playback history (Priority: P3)

**Goal**: Record plays/sessions with device, browse/filter/replay, clear, toggle,
and expose play count/last played.

**Independent Test**: Play tracks and a station on two devices, open History,
filter by device, replay, clear a date range, turn recording off.

### Tests for User Story 9 ⚠️

- [X] T127 [P] [US9] API tests `apps/api/src/features/history/history.routes.test.ts`: record track play and radio session (exactly one reference per `data-model.md` PlayEvent), newest-first grouped page, search, device filter, date range, clear all/range, historyEnabled off, playCount/lastPlayed updated transactionally, sortable columns.
- [X] T128 [P] [US9] Unit tests for the play threshold in `apps/web/src/player/play-recorder.test.ts`: record at ≥30 s or ≥50 % (whichever first), never twice per play, reset on track change, radio session written on stop, paused time excluded.
- [X] T129 [P] [US9] Playwright suite `e2e/us9-history.spec.ts`: record after threshold, grouped-by-day list, device filter, search, replay/queue/add-to-playlist, clear confirmation all/range, disabled recording shows nothing.

### Implementation for User Story 9

- [X] T130 [US9] Implement `apps/api/src/features/history/history.repository.ts` and `history.routes.ts`: `GET /api/history` (q/device/from/to/pagination/grouping), `DELETE /api/history` (all/range), and `POST /api/history` (`PlayEventCreate` in `contracts/openapi.yaml`) to record a play. Update `Track.playCount`/`lastPlayedAt` in the same transaction.
- [X] T131 [US9] Implement the client recorder `apps/web/src/player/play-recorder.ts`: threshold timer (30 s or 50 %), device name, radio session duration on stop/change, respects `historyEnabled`, failures silent and non-blocking.
- [X] T132 [US9] Implement `apps/web/src/features/history/pages/HistoryPage.tsx`: newest first, grouped by day, search, device filter, actions play/queue/add-to-playlist, empty state.
- [X] T133 [US9] Implement `apps/web/src/features/history/components/ClearHistoryDialog.tsx`: clear all or a date range with confirmation and exact scope.
- [X] T134 [US9] Add the History toggle and "Clear history" entry in `apps/web/src/features/settings/components/HistorySection.tsx`, wired to `PATCH /api/settings`.

**Checkpoint**: History works and library columns stay sortable.

---

## Phase 12: User Story 10 — Personalise the look (Priority: P3)

**Goal**: Theme presets including Graphite, custom accent/neutral tone with WCAG
auto-adjust, mode and density per device, live preview, reset.

**Independent Test**: Switch presets, pick an accent, switch mode/density, verify
every screen and both viewports; confirm AA contrast and no imagery.

### Tests for User Story 10 ⚠️

- [X] T135 [P] [US10] Unit tests `apps/web/src/theme/contrast.test.ts` and `presets.test.ts`: WCAG 2.1 AA contrast for text (4.5:1) and UI/large text (3:1) in light and dark for every preset, auto-adjust produces a passing shade, neutral-tone derivation, Graphite has no hue.
- [X] T136 [P] [US10] Playwright suite `e2e/us10-theme.spec.ts`: live preview strip, preset switching across screens, custom accent + hex, mode system/light/dark, density comfortable/compact, per-device persistence vs server-shared theme, reset, zero images (SC-009/SC-012).

### Implementation for User Story 10

- [X] T137 [US10] Implement presets in `apps/web/src/theme/presets.ts`: Blue (default), Graphite (greys only), Green, Amber, Rose — light + dark token values per `ux.md` §1a and `data-model.md` Settings.themePreset.
- [X] T138 [US10] Implement `apps/web/src/theme/contrast.ts`: relative luminance, contrast ratio, auto lighten/darken of the accent until AA is met in the current mode, plus the user-facing note; pure and unit-tested.
- [X] T139 [US10] Implement `apps/web/src/theme/ThemeProvider.tsx`: apply tokens via CSS variables, mode System/Light/Dark per device (dark on phone, light at work), density Comfortable/Compact per device, respect `prefers-reduced-motion`; mounted in the app shell.
- [X] T140 [US10] Implement `apps/web/src/features/settings/components/AppearanceSection.tsx`: preset picker, live preview strip (player bar, list row, selected row, button) before applying, reset to default.
- [X] T141 [US10] Implement `apps/web/src/features/settings/components/AccentPicker.tsx`: colour picker + hex input, optional neutral tone cool/neutral/warm (`data-model.md` Settings.accent, Settings.neutralTone), live update of the whole interface.
- [X] T142 [US10] Persist theme (preset/accent/neutralTone) via `PATCH /api/settings` so it applies on all devices, keep mode/density local in `apps/web/src/player/device-state.ts`, and add "Reset to default" (US10#5–#7).
- [X] T143 [US10] Apply density in `apps/web/src/index.css` and table components (Compact = tighter rows on desktop) and verify every screen renders with tokens only — no images, gradients or media imagery introduced.

**Checkpoint**: All ten stories complete and independently verifiable.

---

## Phase 13: Polish & Cross-Cutting Concerns

**Purpose**: Cleanup, hardening, performance, docs, final validation.

- [X] T144 Remove the Users example now that Undertone has replaced it: `apps/api/src/features/users/` (+ route registration in `apps/api/src/app.ts`), `apps/web/src/features/users/`, `apps/web/src/routes/users/`, `e2e/users-*.spec.ts`, user seeding in `apps/api/src/db/seed.ts`; regenerate `apps/web/src/routeTree.gen.ts`; keep `packages/shared/src/user.schema.ts` only if still referenced (otherwise delete).
- [X] T145 [P] Add the cross-cutting e2e audit `e2e/ux-contract.spec.ts`: player bar visible and operable on every screen/dialog/panel/selection mode, 0 navigation interruptions (SC-011), zero artwork/images (SC-009), empty-state bar on a fresh device.
- [X] T146 [P] Accessibility pass from `ux.md` §7: focus rings, ARIA labels on icon buttons, table semantics, 44×44 touch targets, keyboard-only flows, reduce-motion and text scaling; fix findings in `apps/web/src/components/ui/` and feature components.
- [X] T147 [P] Performance validation: add `apps/api/src/test-support/benchmark.ts` to seed 20k tracks and a 2,000-entry folder; verify SC-001/SC-002/SC-003 and add the indexes needed (searchText, path, playlist positions, play events).
- [X] T148 [P] Security hardening: path traversal/symlink fuzz tests in `apps/api/src/lib/path-safety.test.ts`, ensure secrets never logged (`apps/api/src/lib/errors.ts` redaction, no key in logs), upload size limits, CSP allows audio streaming, no artwork or full secrets in any response.
- [X] T149 [P] Deployment/CI: `docker-compose.yml` + `Dockerfile` (MUSIC_DIR mount, healthcheck, non-root), GitHub workflow `.github/workflows/ci.yml` runs typecheck/lint/test/e2e, document reverse proxy + HTTPS/PWA in `README.md`.
- [X] T150 [P] Documentation: update `README.md` (features, MUSIC_DIR, deps `music-metadata`/`chokidar`), `docs/template/README.md` dependency list, `docs/decision-log.md` only for behaviour changes, and reconcile `quickstart.md` with the shipped commands.
- [X] T151 [P] Run the quickstart P1 manual validation (desktop + phone viewport) and the constitution checks in `specs/001-personal-music-player/quickstart.md` §5; record any gap as a spec change before fixing code.
- [X] T152 Final quality gates: `npm run typecheck && npm run lint && npm test && npm run test:e2e` from `package.json`; confirm the player bar still shows and plays on every screen; tick all tasks and commit per story (`US1: …` …).
- [X] T158 Re-run `npm run typecheck && npm run lint && npm test`, `e2e/us3-file-manager.spec.ts` and `e2e/ux-contract.spec.ts`; confirm the player bar still shows and plays on desktop, tablet and phone.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies; can start immediately.
- **Foundational (Phase 2)**: depends on Setup — **BLOCKS all user stories**.
- **User Stories (Phases 3–12)**: all depend on Foundation. Independent of each
  other except the integration notes below; implement sequentially by priority.
- **Polish (Phase 13)**: depends on all chosen stories.

### User Story Dependencies

- **US1 (P1)**: Foundation only.
- **US2 (P1)**: Foundation; extends the US1 player but must be testable with US1.
- **US3 (P1)**: Foundation; playlist-unavailable writes use the foundation schema
  (no US6 dependency).
- **US4 (P2)**: Foundation + US3 conflict dialog reuse.
- **US5 (P2)**: Foundation (indexing); independent of US1 UI.
- **US6 (P2)**: Foundation; "Add to playlist" menu can appear before US5.
- **US7 (P3)**: Foundation; benefits from US5 library rows but independent.
- **US8 (P3)**: Foundation; player integration touches US1 but does not change it.
- **US9 (P3)**: Foundation; play-count columns rely on US5's column list.
- **US10 (P3)**: Foundation tokens; independent.

### Within Each User Story

1. Tests first (must fail) → 2. models/repositories → 3. routes/services →
4. UI components/pages → 5. integration and e2e green.
Story complete only when its acceptance scenarios pass at 375 px and 1280 px and
the player bar is still visible/playing on every screen it touches.

### Parallel Opportunities

- Setup: T003–T008 in parallel.
- Foundation: schemas T010–T016 in parallel; T019/T020 in parallel; UI tokens T028
  and device state T032 in parallel with API work. T021 depends on T018–T020;
  T027 depends on T025–T026.
- US1: tests T034/T035 parallel; T044 parallel with T038–T043.
- US2: T048/T049 parallel.
- US3: T056/T057 parallel.
- US4: T070/T071 parallel.
- US5: T079/T080 parallel.
- US6: T089/T090 parallel.
- US7: T100–T102 parallel, then T104/T105 parallel.
- US8: T114–T116 parallel, then T118/T119 parallel.
- US9: T127–T129 parallel.
- US10: T135/T136 parallel.
- Polish: T145–T151 all parallel.

---

## Parallel Example: Foundation schemas

```bash
# Launch the shared schema files together (different files, no deps):
Task: "Add file/folder schemas in packages/shared/src/files.schema.ts"          # T010
Task: "Add track schemas in packages/shared/src/track.schema.ts"                # T011
Task: "Add playlist schemas in packages/shared/src/playlist.schema.ts"          # T012
Task: "Add station schemas in packages/shared/src/station.schema.ts"            # T013
Task: "Add history schemas in packages/shared/src/history.schema.ts"            # T014
Task: "Add settings schemas in packages/shared/src/settings.schema.ts"          # T015
Task: "Add metadata schemas in packages/shared/src/metadata.schema.ts"          # T016
```

## Parallel Example: User Story 1

```bash
# Acceptance tests first (both must fail before implementation):
Task: "Contract tests for /api/files, /files/tree, /api/stream/{id}"  # T034
Task: "Playwright acceptance suite e2e/us1-browse-play.spec.ts"       # T035

# Then independent UI pieces:
Task: "Track columns in apps/web/src/features/files/components/TrackColumns.tsx"  # T044
Task: "Files page in apps/web/src/features/files/pages/FilesPage.tsx"             # T038
Task: "Queue panel in apps/web/src/player/QueuePanel.tsx"                        # T042
```

## Parallel Example: User Story 7

```bash
Task: "MusicBrainz provider in apps/api/src/metadata/musicbrainz.ts"   # T104
Task: "AI client in apps/api/src/metadata/ai-client.ts"                # T105
Task: "Properties dialog in apps/web/src/features/metadata/..."        # T110
Task: "Review panel in apps/web/src/features/metadata/..."             # T111
```

---

## Implementation Strategy

### MVP First (P1 only)

1. Phase 1 Setup → 2. Phase 2 Foundation (**critical**: shell + player bar +
   audio element outside routes, indexing, path safety) → 3. US1 → **STOP and
   validate with the owner** (per AGENTS.md §4.4) → 4. US2 and US3 → MVP ready.

### Incremental Delivery

1. Foundation + US1 → browses and plays; deliver for owner review.
2. US2 → installable, background/lock-screen playback.
3. US3 → full file manager; MVP complete, owner sign-off.
4. US4 → uploads; US5 → library/search; US6 → playlists.
5. US7 → metadata/AI; US8 → radio; US9 → history; US10 → theming.
6. Polish → cleanup (Users removed), a11y, performance, security, docs.

### Parallel Team Strategy

- Team completes Setup + Foundation together.
- After Foundation: Developer A → US1+US2 (player/PWA), Developer B → US3+US4
  (file manager/upload), Developer C → US5+US6 (library/playlists), then
  US7–US10 split by domain (metadata / radio / history+theme).
- Avoid two developers editing the same repository file (`files.repository.ts`,
  `tracks.routes.ts`, `settings.routes.ts`, `schema.ts` are shared choke points).

---

## Notes

- `[P]` = different files, no incomplete dependency.
- All paths are confined to `MUSIC_DIR`; every file endpoint goes through
  `apps/api/src/lib/path-safety.ts` before touching disk.
- Audio files are never modified; deletes are permanent and confirmed with exact
  counts.
- The player bar and its `<audio>` element live in the app shell, never in a
  routed page; dialogs stop above the bar.
- No artwork or decorative imagery anywhere (the app icon is the only graphic).
- Secrets are server-side, masked on read, never logged.
- Do not commit; implementation and commits are a separate step.
