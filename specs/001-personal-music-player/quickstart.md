# Quickstart & Validation Guide — Undertone (v1)

How to run the app locally and in Docker, and how to verify each **P1** user
story by hand. Implementation details belong in `tasks.md` and the implementation
phase; the HTTP API is specified in [`contracts/openapi.yaml`](./contracts/openapi.yaml)
and the entities in [`data-model.md`](./data-model.md). The owner's template
already provides the standard commands (`docs/template/README.md`); only the
Undertone-specific steps are called out here.

## Prerequisites

- **Node.js 24** (npm 11) — the template's minimum.
- A **music folder** somewhere on the server with a few audio files (MP3/FLAC/M4A/
  OGG/Opus/WAV) in sub-folders, to exercise browsing.
- (Docker path only) Docker + the existing `docker-compose.yml`.

## 1. Configure

The template env (`DATABASE_PATH`, `HOST`, `PORT`, `NODE_ENV`) is unchanged. Add
one Undertone-specific variable:

| Variable | Default | Meaning |
|---|---|---|
| `MUSIC_DIR` | *(required)* | Absolute server path of the music folder (source of truth; read-only in Settings) |

Create `apps/api/.env` (or export in the shell) with `MUSIC_DIR=/path/to/music`.

## 2. Run

```bash
npm install
npm run db:migrate        # creates ./data/app.db and the Undertone tables
MUSIC_DIR=/path/to/music npm run dev    # API :3000, web :5173
# open http://localhost:5173
```

Production / Docker:

```bash
npm run build && MUSIC_DIR=/path/to/music npm start          # :3000
# or
MUSIC_DIR=/path/to/music docker compose up --build          # :3000, data in ./data
```

**Access from a phone** (same network): open `http://<server-ip>:5173` (dev) or
`:3000` (prod). PWA install + background audio need **HTTPS** — put a TLS reverse
proxy in front (the template documents this); over plain `http://<ip>` the app
works but is not installable.

## 3. Automated checks (template + new)

```bash
npm run typecheck && npm run lint && npm test      # Vitest: shared schemas + API
npm run test:e2e                                    # Playwright, 3 viewports
npm run bench                                       # 20k tracks + 2,000-entry folder
```

The P1 manual scenarios below are automated instead of checked by hand:
`e2e/us1-browse-play.spec.ts`, `e2e/us2-mobile-player.spec.ts` and
`e2e/us3-file-manager.spec.ts` run at 375 px (phone), 768 px (tablet) and
1280 px (desktop), and each also runs once at exactly **390 × 844**. The
cross-cutting checks in §5 are `e2e/ux-contract.spec.ts` (player bar on every
screen/dialog/panel/selection mode, zero navigation interruptions, zero
artwork, empty-state bar, 44 px targets and keyboard focus).

## 4. Verify the P1 stories by hand

### US1 — Browse the music folder and play (P1, MVP)

1. Open the app → the **Files** view shows the music root, folders listed before
   files, breadcrumb at top.
2. Open a folder, double-click (desktop) / tap (phone) the 5th of 12 tracks →
   it plays and tracks 6–12 become the upcoming queue.
3. Navigate to Library/Playlists/Settings while it plays → playback continues and
   the **player bar stays visible and operable** on every screen (also inside the
   Queue panel and Properties dialog; dialogs stop above the bar).
4. Exercise controls: pause/resume, next/previous (restart if >3 s in), seek,
   volume, mute, shuffle, repeat off→all→one.
5. Open the Queue → reorder by dragging, remove an entry, clear; use "Play next" /
   "Add to queue" on a track.
6. Seek to ~2:31, close the browser, reopen on the same device → same track,
   position (±2 s), queue, shuffle/repeat, volume and last folder restored, paused.
7. On the phone: the **mini player** sits above the bottom nav on every screen
   (including selection mode); tapping it opens the full player sheet, which
   collapses with a swipe-down / back gesture.

Checks the streaming + persistence contract: `GET /api/files`, `GET /api/stream/{id}`
(range), `GET /api/tracks`.

### US2 — Listen on the phone like a native player (P1)

1. On Android (Chrome) / iOS (Safari), install to the home screen → opens full
   screen with its own icon and name (no artwork anywhere).
2. Play a track, lock the screen / open another app → playback continues and
   advances to the next queued track.
3. The OS media controls (lock screen, notification, Bluetooth headset, car) show
   title/artist/album and accept play/pause/next/previous/seek. **No artwork** is
   supplied (the OS may show the app icon).
4. Desktop: keyboard media keys control playback; in-app shortcuts from `ux.md` §4
   work (Space, ←/→, Ctrl+←/→, M, S, R, F2, Delete, Alt+Enter, Q, ?).
5. Cut the network mid-track, restore it → playback resumes from the same position
   (the queue is not lost).

This validates Media Session + PWA wiring (client-side; the server's role is
`/api/stream` range + the shell precache).

### US3 — Organise files and folders (P1)

1. "New folder" → create and see it.
2. Rename a file/folder (context menu or F2) → renamed on disk; a file keeps its
   extension unless edited.
3. Multi-select (Ctrl/Shift+click on desktop; long-press → selection mode on
   phone) → drag onto a folder or "Move to…" → all items move; failures are
   reported per item without stopping the rest.
4. Play a track, add it to a playlist and the queue, then **move/rename it** →
   the playlist, queue and history still reference it and it keeps playing.
5. Trigger a name collision on move/rename → choose replace / keep both / skip,
   with "apply to all".
6. Delete a selection → confirmation states the exact count (files + nested
   folders), says it is permanent and cannot be undone; after confirming they are
   gone from disk. Deleted tracks in playlists show "Unavailable"; their metadata
   edits are discarded.
7. Add/remove/rename a file with an **external tool** → the app reflects it within
   1 minute without restart, and "Rescan library" forces it immediately.
8. Try a name containing `..` or a path separator (rename/upload/move) → rejected
   with an explanation; the operation can never reach outside the music folder.

Checks the file-manager contract: `POST /api/files/folders`, `/api/files/rename`,
`/api/files/move`, `POST /api/files/delete-preview`, `DELETE /api/files`,
`POST /api/files/upload`, plus rescan via `POST /api/settings/rescan`.

## 5. Cross-cutting constitution checks (automated after every story)

- **Player always visible**: the player bar renders on every screen, section,
  dialog, panel and mode, desktop and phone; navigation never stops or restarts
  audio (audio element lives in the app shell, not in a routed page).
- **No artwork**: a scan of every screen finds zero album art, visualisers or
  decorative images (only the app icon and monochrome line icons).
- **Path confinement**: no file operation can escape `MUSIC_DIR`.
- **Delete permanence**: deletes always confirm with exact counts and "cannot be undone".
