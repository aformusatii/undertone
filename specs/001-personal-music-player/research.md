# Research & Technical Decisions — Undertone (v1)

Phase 0 output for `/speckit.plan`. Each item resolves a "NEEDS CLARIFICATION"
from the Technical Context, or fixes a technology/integration decision. Format:
Decision → Rationale → Alternatives considered.

All library API details are checked against current docs during implementation
(per `docs/template/AGENTS.md` — several deps had recent majors). New dependencies
require owner approval before being added.

---

## 1. Stack (no unknowns — already decided)

- **Decision**: use the owner's `tpl-node-webapp` v1.0.0 scaffold as-is. npm
  workspaces (`packages/shared`, `apps/api`, `apps/web`), Hono + Drizzle +
  better-sqlite3 on Node 24, Vite + React 19 + TanStack (Router/Query/Table v9) +
  Tailwind v4 + shadcn/ui 4 + PWA, Biome + Vitest + Playwright + Docker + GitHub CI.
- **Rationale**: mandated by AGENTS.md §3 and the client's decision (D-08); the
  repo is already generated from it. "Build on it, don't redesign it."
- **Alternatives**: none — the client's template is the only allowed stack.

---

## 2. Track identity across moves/renames (FR-013, D-12, edge "identity across external moves")

- **Decision**: integer PK `id` is the stable identity *inside* the app (all
  relations reference `trackId`, never a path). For recognising *external* moves
  and renames, store a **content fingerprint** computed as
  `SHA-256(first 64 KiB ‖ last 64 KiB ‖ uint64-le file size)`, plus `size` and
  `mtimeMs` as cheap change hints. On rescan, a fingerprint appearing at a new
  path with the old path gone ⇒ same track, update `path` in place (playlists,
  metadata edits, history, queue all survive).
- **Rationale**: reading ≤128 KiB/file makes a full-library scan of 20k large FLACs
  fast (seconds, not minutes). The three components together make a false match
  between two different real audio files effectively impossible.
- **Alternatives**:
  - *Full-file SHA-256* — exact, but O(file size) on every rescan; too slow at
    scale (rejected).
  - *Size + mtime* — breaks when a copy or `cp -p`/`rsync -a` preserves mtime on a
    different path (rejected as the sole key).
  - *AcoustID/Chromaprint audio fingerprint* — content-based but CPU-heavy and a
    native dependency; only needed if the owner later wants "recognise this song"
    (deferred; not in v1 scope).

---

## 3. Folder watching + periodic + manual rescan (FR-012, SC-007)

- **Decision**: three layers. (1) `chokidar` watcher on the music root for live
  add/change/unlink; (2) a **periodic scan** (default every 60 s) that reconciles
  the DB against disk as a backstop (watchers are unreliable on NFS/SMB and some
  hosts); (3) a **manual "Rescan library"** action with progress + last-scan status.
  A scan compares fingerprint+path sets and applies the minimum diff (add / move /
  remove). Watching is skipped during an in-app operation (we already know the
  outcome) to avoid redundant work.
- **Rationale**: the 1-minute requirement (FR-012) cannot rely on a watcher alone,
  and a periodic full scan at 20k tracks is cheap with the sampled fingerprint (§2).
- **Alternatives**: watcher-only (misses events, fails the 1-min guarantee on some
  mounts); scan-only every 60 s (adds latency but is simplest — the watcher is an
  optimisation layered on top, so we keep both).

---

## 4. Audio streaming with HTTP range requests (FR-040 seek, SC-001)

- **Decision**: hand-rolled `GET /api/stream/:trackId` honouring `Range` +
  `Accept-Ranges: bytes`, returning 206 partial / 200 full, with correct
  `Content-Type`, `Content-Length`, and a `206` with `Content-Range`. Stream via
  `fs.createReadStream(path, { start, end })` piped into the Hono response. The
  browser `<audio>` element handles seeking natively once range is supported.
- **Rationale**: no dependency; correct range support is exactly what
  `<audio>.seek` needs, and avoids buffering whole files in memory.
- **Alternatives**: serve files via the static middleware (no range granularity/
  no per-track auth-free-but-path-safe guard); a dedicated streaming library
  (unnecessary).

---

## 5. Server-side radio relay + ICY now-playing (FR-082–084, US8)

- **Decision**: `GET /api/radio/stations/:id/stream` proxies the upstream stream
  server-side (global `fetch` → pipe to client), so plain-HTTP and CORS-unfriendly
  streams play (FR-084). The relay parses ICY metadata (`icy-metaint` chunking) and
  caches the latest `StreamTitle`; the client polls
  `GET /api/radio/stations/:id/nowplaying` to update the "now playing" line and
  Media Session title. `.m3u/.pls/.xspf` playlist URLs are resolved server-side
  (small hand-rolled parser) to the first direct stream URL when adding a station.
- **Rationale**: a browser `<audio>` element cannot read ICY metadata from a
  cross-origin or plain-HTTP stream, and cannot follow a playlist file; doing both
  server-side is the only way to satisfy US8 on phones behind HTTPS (mixed-content
  blocks plain HTTP audio).
- **Alternatives**: let the browser play the stream directly (fails FR-084 on
  mixed content, no now-playing titles); Web Audio `MediaElementSource` in the
  browser (still can't read ICY; adds complexity for no gain).

---

## 6. Media Session API, background audio, PWA install (FR-044/045, US2)

- **Decision**: use `navigator.mediaSession` with metadata
  (`title`/`artist`/`album`, **no `artwork`**) and action handlers for
  play/pause/next/previous/seekto; a single `<audio>` element in the app shell
  (never unmounted) drives everything. `vite-plugin-pwa` (already configured) keeps
  the app-shell precache and `NetworkOnly` API (audio is streamed, never cached —
  FR-048 "no offline playback"). iOS quirks: audio element must be in the DOM with
  `playsinline`, playback starts from a user gesture, and lock-screen controls use
  the Media Session metadata.
- **Rationale**: the template already provides the PWA shell; the remaining work is
  the Media Session wiring and keeping the audio element alive (constitution VIII).
- **Alternatives**: a dedicated audio library (e.g. Howler) — unnecessary given the
  native `<audio>` + Media Session covers FR-044/045; only adds a dependency.

---

## 7. Theme tokens, presets, accent with contrast auto-adjust (FR-005, US10, ux §1a)

- **Decision**: all colours come from the token set in `ux.md`
  (`background/surface/border/text/text-muted/accent/accent-text/danger/selection`),
  exposed as CSS variables. Presets (Graphite, Blue, Green, Amber, Rose) each
  define light + dark token values. Custom = accent (colour picker + hex) +
  neutral tone (cool/neutral/warm); derived shades are computed with a WCAG 2.1
  AA relative-luminance check that lightens/darkens the accent until contrast
  ≥ 4.5:1 (and 3:1 for large text/UI) in the current mode. Theme is stored in
  server Settings (all devices); mode + density per device (localStorage).
- **Rationale**: a small pure function (luminance + threshold) satisfies the
  "auto-adjust and show a note" requirement with no dependency and is trivially
  unit-testable (SC-012 automated check).
- **Alternatives**: a colour library (e.g. `color`/`culori`) — nice but not needed
  for one contrast computation; CSS `color-mix()`/`oklch` (supported but the
  explicit WCAG check still needs JS).

---

## 8. Metadata provider interface + OpenAI-compatible AI (FR-073–076, US7, Principle V)

- **Decision**: a TypeScript interface
  `MetadataProvider { id; kind: 'metadata'|'ai'; enabled; order; lookup(input): Promise<FieldProposal[]> }`.
  v1 ships **MusicBrainz** (REST API, free/open, no account) as the required
  free provider; **AcoustID** fingerprinting is optional (documented, off by
  default — needs a key + native fingerprint lib). The **AI client** is a second
  provider (`kind: 'ai'`) speaking the OpenAI-compatible API (`baseUrl`, `apiKey`,
  `model`). Automatic lookup runs only on newly indexed tracks with a missing
  title/artist, only fills empty fields, is marked `auto` and revertible (V, FR-074).
  "Look up again" and "Ask AI" return proposals the owner reviews per field
  (FR-075). Providers return **text metadata only — never cover art**, even if a
  service offers it (Principle II).
- **Rationale**: the provider interface is the one modularity the constitution
  mandates; keeping both services behind it satisfies V without a "sources"
  framework (IV).
- **Alternatives**: a single hard-coded MusicBrainz client (violates V's
  pluggability); generic LLM tool-calling (over-engineered for "propose field
  values + a short explanation").

---

## 9. Path safety (FR-003, FR-xxx "never outside the music folder", Principle VI)

- **Decision**: one `lib/path-safety.ts` module: every filesystem path the API
  touches is resolved against the configured `MUSIC_DIR` via
  `path.resolve(MUSIC_DIR, relativeInput)` and rejected unless the result is
  strictly inside `MUSIC_DIR` (reject `..`, absolute inputs, NUL, and symlink
  escapes — `realpath` checked so a symlink pointing out is refused). Name
  validation rejects path separators and reserved names. This guard wraps every
  file/list/move/rename/delete/upload/stream handler.
- **Rationale**: single choke point satisfies VI and FR "reject `..`/separators"
  with one auditable, unit-tested module.
- **Alternatives**: per-endpoint ad-hoc checks (error-prone); a sandbox lib (overkill).

---

## 10. Search + sort performance (FR-050–053, SC-002)

- **Decision**: indexed SQLite columns + `LIKE`-free matching. Store a lowercase,
  accent-stripped search string per track (built from title/artist/album/album
  artist/genre/year/file name/folder) in a dedicated column; as-you-type search
  runs `WHERE searchText LIKE '%q%'` over that column with an index-assisted scan
  (SQLite `LIKE` can use a case-insensitive index via `COLLATE NOCASE` / a
  normalised column). Sort uses the template's whitelist→column-map pattern.
  Results are paginated. Accent-insensitivity = a JS normalisation (NFD + strip
  combining marks) applied to both the stored text and the query.
- **Rationale**: 20k rows with a normalised text column easily meets 300 ms;
  avoids the complexity/embedding cost of FTS5 while staying case- and
  accent-insensitive (FR-052).
- **Alternatives**: SQLite FTS5 (great for token search but accent handling and
  substring matching need extra work; considered, deferred); in-browser filtering
  of all 20k rows (too slow to ship 20k rows and breaks server pagination).

---

## 11. Device state (FR-046/047) — client only

- **Decision**: current item, position, queue (original + shuffled order),
  shuffle/repeat, volume, last view, and UI preferences (columns/sort) are stored
  in the browser (localStorage; IndexedDB if the queue grows large). The device
  name is stored the same way and echoed on history writes. Nothing here touches
  the server (no cross-device sync — D-07).
- **Rationale**: spec is explicit (FR-046 "no synchronisation"); localStorage is
  the simplest correct store and survives reloads.
- **Alternatives**: server-side per-device state (rejected — it would be a
  cross-device sync mechanism in disguise).

---

## 12. Open questions resolved

| Unknown | Resolution |
|---|---|
| Stack | owner's template (decided) |
| Tag/tech-property reading | `music-metadata` |
| Directory watching | `chokidar` + periodic scan + manual rescan |
| Content fingerprint | sampled SHA-256 (first+last 64 KiB + size) |
| Radio directory | Radio Browser, proxied server-side |
| Theme contrast | hand-rolled WCAG AA luminance check |
| Secrets storage | SQLite, masked, never returned in full |
