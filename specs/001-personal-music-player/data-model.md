# Data Model — Undertone (v1)

Phase 1 output. Entities, fields, relationships, validation rules and state
transitions. Backing store is SQLite via Drizzle (schema in
`apps/api/src/db/schema.ts`). Types: `integer` (PK / FK / count / bytes / seconds),
`text` (ISO-8601 timestamps, enums, JSON blobs where noted). The filesystem remains
the source of truth for files; the DB stores only what the filesystem cannot.

Conventions (from the template): ISO-8601 strings for timestamps; `text({ enum })`
columns backed by SQLite CHECK constraints; sort whitelists map client strings to
columns, never to raw SQL.

---

## 1. Track

One audio file in the music folder.

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | stable identity inside the app (all relations use it, never a path) |
| `path` | text UNIQUE | relative path from `MUSIC_DIR`, POSIX-style, current location |
| `name` | text | file name (display) |
| `contentHash` | text | sampled SHA-256 (§research 2) for recognising external moves |
| `size` | integer | bytes (change hint) |
| `mtimeMs` | integer | last-modified hint (change detection) |
| `format` | text | codec/container (e.g. `mp3`, `flac`, `m4a`, `ogg`, `opus`, `wav`) |
| `durationMs` | integer | from tags/container |
| `bitrateKbps` | integer | nullable |
| `sampleRate` | integer | nullable |
| `tagTitle/tagArtist/tagAlbum/tagAlbumArtist/tagTrackNo/tagDiscNo/tagYear/tagGenre/tagComposer/tagComment` | text, nullable | raw values read from file tags (never written) |
| `addedAt` | text | first indexed |
| `modifiedAt` | text | file mtime at last scan |
| `playCount` | integer | denormalised from PlayEvent (§plan assumption 7) |
| `lastPlayedAt` | text nullable | denormalised |

**Effective display value** (FR-051) is computed, not stored: manual edit →
accepted lookup/AI → automatic lookup → file tag → file name (Title only). The
overrides that make this precedence work live in `TrackField` (§2).

**Validation**: `path` must be relative, non-empty, no `..` segments, no NUL; all
paths resolved + confined to `MUSIC_DIR` by `lib/path-safety.ts` before any read.

**State transitions**: `discovered → indexed`; on rescan a fingerprint moving to a
new path is `indexed (path updated)`; a path whose fingerprint disappears is
`removed` (its `TrackField` edits discarded — US3#7; playlist entries become
Unavailable — §4).

---

## 2. TrackField (metadata override)

Per-field, per-track override carrying its provenance. Implements FR-051/FR-071.

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `trackId` | integer FK → Track | cascades on delete |
| `field` | text enum | `title, artist, album, albumArtist, trackNo, discNo, year, genre, composer, comment` |
| `value` | text | the override value (may be empty string to clear) |
| `source` | text enum | `manual \| lookup \| ai \| auto` |

- UNIQUE(`trackId`, `field`); CHECK constraints on both enums.
- Precedence (FR-051): `manual` > `lookup`/`ai` > `auto` > tag > file name.
- `auto` is set only by automatic lookup and only when the field is otherwise
  empty (FR-074); `lookup`/`ai` become stored values only after the owner accepts
  a proposal (FR-075). "Reset to file tags" deletes the `TrackField` rows for the
  track (FR-071).

**State transitions**: none (a value is created/replaced/deleted, never a separate
lifecycle). Proposals produced by providers are ephemeral (in the HTTP response,
never persisted) until accepted.

---

## 3. Playlist

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `name` | text | unique among playlists |
| `createdAt` / `updatedAt` | text | ISO-8601 |

**Validation**: `name` trimmed, non-empty, ≤ some sane length.

**Relations**: has many `PlaylistEntry` (cascade delete; deleting a playlist never
touches files — FR-060). Track count + total duration are derived, not stored
(FR-063, US6#8).

---

## 4. PlaylistEntry

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `playlistId` | integer FK → Playlist | cascade |
| `trackId` | integer FK → Track | nullable in DB only if we keep entries for vanished tracks |
| `position` | integer | 0-based order within the playlist |
| `unavailable` | boolean | true when the referenced file no longer exists |
| `recoveryHash` | text, nullable | content fingerprint copied from the Track just before it is removed; matched when the file returns |
| `recoveryPath` | text, nullable | last known relative path, the fallback match if the copy has different content |

- UNIQUE(`playlistId`, `position`) maintained on reorder.
- A moved/renamed track keeps the same `trackId` (§1), so its entries are
  unaffected (US3#4). A deleted file leaves `trackId` set but `unavailable = true`
  (US6#7) so it can auto-recover if the file returns (matched by fingerprint). A
  "Remove unavailable tracks" action deletes those rows.

**State transitions**: `present ⇄ unavailable`. `unavailable` entries are skipped
in playback and shown as "Unavailable".

---

## 5. RadioStation

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `name` | text | display name |
| `url` | text | direct stream URL, or `.m3u/.pls/.xspf` resolved at add time |
| `note` | text nullable | owner's note |
| `genreTags` | text nullable | comma-separated directory genres (info only) |
| `country` | text nullable | directory country |
| `codec` / `bitrateKbps` | text / integer nullable | directory info |
| `directoryId` | text nullable | Radio Browser station UUID (for re-sync) |
| `position` | integer | owner's order (drag reorder) |
| `addedAt` | text | ISO-8601 |

**Validation**: `url` must be `http(s)://`; `name` non-empty. Adding by URL
optionally checks the stream (`POST .../check`) and warns but still saves on
failure (US8#3).

**Relations**: none to Track/Playlist — stations never appear in track lists,
library, search, playlists or the queue (FR-082).

**State transitions**: none beyond create/edit/delete/reorder.

---

## 6. PlayEvent

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `trackId` | integer FK → Track nullable | set for track plays |
| `stationId` | integer FK → RadioStation nullable | set for radio sessions |
| `deviceName` | text | FR-047 |
| `startedAt` | text | ISO-8601 |
| `durationSeconds` | integer nullable | radio session length (null for track plays) |

- Exactly one of `trackId`/`stationId` is set (CHECK).
- A track play is recorded only after ≥30 s or ≥50 % of duration, whichever comes
  first (FR-090, US9#1); a radio session is recorded on stop.
- Immutable rows; clearing is by delete (all or a date range — FR-093).
- History is grouped by day and filterable by device at query time (FR-091).
- The API response (`contracts/openapi.yaml` `PlayEvent`) derives `kind`
  (`track` | `radio`) from whichever FK is set and embeds the referenced `track`
  or `station` for display; these are not stored columns.

---

## 7. Settings (single row) + MetadataProviderConfig

`Settings` is a single row (id = 1) holding server-side app configuration. Secrets
live here and are masked on read (FR-101): the API returns `hasApiKey`/`hasSecret`
booleans + the last 4 characters, never the full value.

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | always `1` |
| `autoLookupEnabled` | boolean | FR-074 (default true) |
| `historyEnabled` | boolean | FR-093 |
| `themePreset` | text enum | `graphite \| blue \| green \| amber \| rose` |
| `accent` | text nullable | custom hex accent |
| `neutralTone` | text enum nullable | `cool \| neutral \| warm` |
| `aiBaseUrl` / `aiModel` | text nullable | AI service config |
| `aiApiKey` | text nullable | secret — masked |
| `musicDir` | text | read-only, set at deployment (FR-100) |

`MetadataProviderConfig` is a separate table (one row per provider; the only
multi-row Settings child) because providers are ordered and each may hold
credentials:

| Field | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `providerId` | text | e.g. `musicbrainz`, `acoustid`, `ai` |
| `enabled` | boolean | FR-073 |
| `order` | integer | query order (FR-073) |
| `credentials` | text nullable | JSON blob of secrets — masked on read |

**Validation**: `themePreset`/`neutralTone` enums CHECK-constrained; `accent` is a
`#rrggbb` hex; AI fields validated before "Test connection".

**API shape note**: the database stays flat, but the API nests these columns for
clarity — `themePreset`/`accent`/`neutralTone` are returned under `theme`, and
`aiBaseUrl`/`aiModel`/`aiApiKey` under `ai` (with `aiApiKey` masked as `hasApiKey`
+ `apiKeyHint`). The contract (`openapi.yaml` `Settings`) owns the API shape.

**State transitions**: none (config is edited in place).

---

## 8. Non-persistent state (documented, not tables)

- **DeviceState** (client-only, FR-046): device name, current item + position,
  queue (original + shuffled), shuffle/repeat, volume, last view, column/sort
  preferences. Stored in localStorage/IndexedDB; cleared with site data.
- **UploadFile** (US4): an in-memory job on the client + a server-side temp
  writer; state machine `waiting → uploading → done | failed | skipped | cancelled`
  with per-file and global cancel (FR-031). On completion files are indexed
  immediately (FR-033); a partially written file is removed on failure/disk-full
  (edge case).
- **Lookup proposal** (US7): ephemeral `{ field, current, proposed, source }[]`
  in the HTTP response; persisted only on accept.

---

## 9. Relationships (summary)

```
Track 1 ── N TrackField
Track 1 ── N PlaylistEntry ── N 1 Playlist
Track 1 ── N PlayEvent (nullable)
RadioStation 1 ── N PlayEvent (nullable)
Settings 1 ── N MetadataProviderConfig
```

No FK from the filesystem: folders are not persisted (the directory tree is read
live), and Track only records the *file* rows the indexer found.
