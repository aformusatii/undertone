# Feature Specification: Undertone (v1)

**Feature Branch**: `001-personal-music-player`
**Created**: 2026-12-04
**Status**: Clarified (updated 2026-12-05) — ready for `/speckit.plan`
**Input**: Requirements interviews with the client (Andrei), 2026-12-03 and 2026-12-04.
See `docs/intent.md` for the product intent and `docs/decision-log.md` for every
decision and its history. UX detail is in `ux.md` next to this file.

---

## Overview

A self-hosted, single-user web music player, installable as a PWA, that plays
audio files from one music folder on the owner's home-lab server and internet
radio stations. It includes a full web file manager for the music folder, an
iTunes-style library with metadata and search, playlists, pluggable metadata
lookup with on-demand AI help, playback history, and per-device resume. The
interface is deliberately plain, with no artwork.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Browse the music folder and play (Priority: P1) 🎯 MVP

The owner opens the app in a browser, navigates the music folder's sub-folders,
and plays a file. Playback continues while he browses elsewhere in the app, with
standard player controls and a queue. When he reopens the app on the same device,
it is where he left it.

**Why this priority**: Without browsing and playing, nothing else has value. This
slice alone already replaces "play files over SSH / a file share".

**Independent Test**: Put a few folders of audio files in the music folder,
open the app, navigate, play, use all controls, close and reopen the browser.

**Acceptance Scenarios**:

1. **Given** the music folder contains sub-folders with audio files, **When** the owner opens the app, **Then** he sees the root of the music folder with folders listed before files, and can open any folder and go back up via a breadcrumb.
2. **Given** a folder with 12 tracks, **When** the owner double-clicks (desktop) or taps (phone) the 5th track, **Then** it starts playing and tracks 6–12 of that folder, in the displayed order, become the upcoming queue.
3. **Given** a track is playing, **When** the owner navigates to another folder or screen, **Then** playback continues uninterrupted and the player bar stays visible.
4. **Given** a track is playing, **Then** the owner can pause/resume, go to next/previous, seek, change volume and mute, toggle shuffle, and cycle repeat (off → all → one).
5. **Given** a queue exists, **Then** the owner can open it, reorder entries by dragging, remove entries, clear it, and the "Play next" / "Add to queue" actions on any track or selection insert accordingly.
6. **Given** the owner was at 2:31 in a track with a queue on his work desktop, **When** he closes the browser and reopens the app on that desktop the next day, **Then** the same track, position (±2 s), queue, shuffle/repeat mode, volume and last-visited folder are restored, paused, ready to play.
7. **Given** the owner last listened to something else on his phone, **When** he opens the app on the work desktop, **Then** the desktop shows its own last state, not the phone's (no cross-device sync).
8. **Given** the "Previous" control is pressed more than 3 s into a track, **Then** the track restarts; pressed within the first 3 s, **Then** the previous track plays.
9. **Given** a track is playing, **When** the owner goes to any section (Files, Library, Playlists, Radio, History, Settings) or opens any dialog, panel or menu (Properties, Upload, Move to…, confirmations), **Then** the player bar stays visible and operable at the bottom of the screen, playback never stops or restarts, and dialogs never cover the player bar.
10. **Given** the phone, **Then** the mini player stays visible above the bottom navigation on every screen, including selection mode and Settings; tapping it opens the full player sheet, which collapses back to the mini player with a swipe down or the back gesture.
11. **Given** a track is playing and the owner selects other rows in a list that shows both, **Then** the playing track is marked by the accent colour on its icon and title (and `aria-current`), the selected rows use the selection background, and the playing track never looks selected unless he selected it.

---

### User Story 2 — Listen on the phone like a native player (Priority: P1)

The owner installs the app on his phone's home screen and uses it like a native
player: audio continues with the screen locked or the app in the background, and
lock-screen, notification, headset and car controls work.

**Why this priority**: Mobile listening on the move is a core reason for the app.

**Independent Test**: Install the PWA on Android (Chrome) and iOS (Safari), play a
track, lock the screen, control playback from the lock screen and from Bluetooth
headphones.

**Acceptance Scenarios**:

1. **Given** the app is open in a supported mobile browser, **Then** the owner can install it to the home screen and it opens full screen with its own icon and name.
2. **Given** a track is playing on the phone, **When** the screen is locked or another app is opened, **Then** playback continues and moves to the next queued track when one finishes.
3. **Given** a track is playing, **Then** the OS media controls (lock screen, notification shade, Bluetooth headset buttons, car head unit) show title, artist and album and support play/pause, next, previous and seek.
4. **Given** the OS media controls show track information, **Then** no artwork is supplied (the app icon may be shown by the OS).
5. **Given** the owner is on a desktop, **Then** keyboard media keys control playback too.
6. **Given** the phone loses the network mid-track, **When** the connection returns, **Then** playback can be resumed from the same position without restarting the queue.

---

### User Story 3 — Organise files and folders (Priority: P1)

The owner keeps his music tidy with a full web file manager: create folders,
rename, move (single and bulk), and delete files and folders.

**Why this priority**: Folders are the owner's primary way of organising music
(D-11); the file manager is the heart of the app.

**Independent Test**: In a test folder, create a sub-folder, rename items, move a
multi-selection into another folder and delete items, on desktop and on a
phone-sized screen.

**Acceptance Scenarios**:

1. **Given** the owner is in any folder, **When** he chooses "New folder" and enters a name, **Then** the folder is created there and shown.
2. **Given** a file or folder, **When** he chooses "Rename" (context menu, or F2 on desktop) and enters a new name, **Then** it is renamed on disk; a file keeps its extension unless the owner edits it explicitly.
3. **Given** a multi-selection of files and folders, **When** he drags it onto a folder (in the list or the folder tree) or uses "Move to…" and picks a destination, **Then** all items are moved and a summary reports any failures per item.
4. **Given** a track that is in playlists and in the play queue, **When** it is moved or renamed in the app, **Then** playlists, queue, history and metadata still refer to it and it keeps playing if it was playing.
5. **Given** a move or rename would collide with an existing name, **Then** the owner is asked to replace, keep both (auto-suffixed name) or skip, with an "apply to all" option for bulk operations.
6. **Given** a selection, **When** the owner chooses "Delete", **Then** a confirmation states how many files and folders (including nested content) will be permanently deleted and that this cannot be undone, and after confirming they are deleted from disk.
7. **Given** deleted tracks were in playlists, **Then** those entries show as Unavailable (see US6) and the tracks' metadata edits are discarded.
8. **Given** files are added, removed, renamed or moved in the music folder by an external tool, **Then** the app reflects the change without a restart, within 1 minute, and a manual "Rescan" action is available.
9. **Given** the phone, **Then** long-press opens the same context menu as right-click, and a selection mode with checkboxes and a bottom action bar supports bulk move and delete.
10. **Given** any file operation, **Then** it can never reach outside the configured music folder (e.g. names containing `..` or path separators are rejected).

---

### User Story 4 — Upload music by drag and drop (Priority: P2)

The owner drags files or whole folders from his computer onto the app and they are
uploaded into the folder he is viewing, with clear progress.

**Why this priority**: Uploading is the main way music arrives besides external
tools, but the app is usable without it.

**Independent Test**: Drag 100+ files and a folder tree onto the app, watch
progress, cancel one, handle a name conflict, confirm the files appear and play.

**Acceptance Scenarios**:

1. **Given** the owner is viewing a folder, **When** he drags files and/or folders from his operating system onto the window, **Then** a drop zone highlights and on drop they upload into the current folder, preserving dropped sub-folder structure.
2. **Given** the owner prefers a button, **Then** "Upload files" and "Upload folder" open the system picker (on phones, the system file picker).
3. **Given** an upload of many files, **Then** an upload panel shows overall progress and per-file status (waiting, uploading %, done, failed with reason, skipped), keeps working while the owner navigates the app, and allows cancelling single files or all.
4. **Given** a file with the same name already exists in the destination, **Then** the owner chooses replace / keep both / skip, with "apply to all".
5. **Given** a dropped item is not a supported audio file, **Then** it is skipped and listed as skipped with the reason; the rest continue.
6. **Given** uploads finished, **Then** the new tracks appear in the folder and in the library with metadata read from their tags, without a manual rescan.
7. **Given** a single file of several hundred MB (e.g. a long DJ mix in FLAC), **Then** it uploads successfully.

---

### User Story 5 — Library view with metadata and search (Priority: P2)

Besides folders, the owner can see all tracks as one sortable table with
iTunes-style columns, and find anything quickly with search.

**Why this priority**: Rich metadata and search make a large library usable;
depends on indexing from US1.

**Independent Test**: With a few thousand tagged and untagged files, sort by
columns, customise columns, search by artist, album and file name.

**Acceptance Scenarios**:

1. **Given** indexed tracks, **When** the owner opens "Library", **Then** he sees all tracks in a table with default columns Title, Artist, Album, Year, Genre, Duration, and can add/remove/reorder/resize columns from: Album artist, Track no., Disc no., Composer, Format, Bitrate, Sample rate, File size, File name, Folder, Date added, Date modified, Play count, Last played.
2. **Given** the table, **When** he clicks a column header, **Then** it sorts by that column (again to reverse); column choice, order, widths and sort are remembered on that device.
3. **Given** a track with no title tag, **Then** its file name (without extension) is shown as Title and other empty fields stay blank.
4. **Given** the owner types in the search box, **Then** results update as he types, matching title, artist, album, album artist, genre, year, file name and folder name, case- and accent-insensitive, and matched tracks can be played, queued or added to a playlist directly.
5. **Given** the folder view, **Then** the same metadata columns are available there too, so folder browsing shows rich information.
6. **Given** the library table, **Then** quick filters by Artist, Album and Genre are available (e.g. clicking an artist name filters to that artist).

---

### User Story 6 — Playlists (Priority: P2)

The owner builds his own playlists from files and folders, mostly straight from
the file manager, and manages them.

**Why this priority**: Playlists are a secondary but important way to listen (D-11).

**Independent Test**: Create playlists from a folder, from a multi-selection and
from search results; edit, reorder, play, rename and delete them.

**Acceptance Scenarios**:

1. **Given** a file, a multi-selection or a folder, **When** the owner right-clicks (or long-presses) and chooses "Add to playlist", **Then** a menu lists existing playlists (most recently used first, with a filter field) and "New playlist…"; choosing one adds the tracks to its end.
2. **Given** a folder, **When** he chooses "Create playlist from folder", **Then** a playlist named after the folder is created containing all audio files in that folder and its sub-folders, in folder display order; he can change the name before confirming.
3. **Given** "Add to playlist" with a folder, **Then** all audio files in that folder and its sub-folders are added (a confirmation shows the count when it is over 100).
4. **Given** tracks already in the target playlist, **When** they are added again, **Then** the owner is asked whether to add duplicates or skip them.
5. **Given** a playlist, **Then** the owner can open it, play it (from the start or any track), shuffle-play it, reorder tracks by dragging, remove tracks, rename it, duplicate it and delete it (with confirmation; files are never deleted with a playlist).
6. **Given** the sidebar, **Then** playlists are listed by name, and the owner can drag tracks from any view onto a playlist in the sidebar to add them (desktop).
7. **Given** a playlist entry whose file was deleted, **Then** it shows as "Unavailable", is skipped during playback, comes back automatically if the same file reappears (e.g. copied back by an external tool), and the owner can "Remove unavailable tracks" in one action.
8. **Given** a playlist, **Then** it shows the track count and total duration.

---

### User Story 7 — Fix and enrich metadata (Priority: P3)

The owner sees and edits a track's properties, re-runs lookups from metadata
services, or asks an AI for help, reviewing proposals before they are saved.

**Why this priority**: Improves library quality; the app works without it.

**Independent Test**: Index files without tags; confirm automatic lookup fills
gaps; open Properties, edit, re-look up, ask AI with a hint; review and accept.

**Acceptance Scenarios**:

1. **Given** any track, **When** the owner chooses "Properties" (context menu or Alt+Enter on desktop), **Then** a dialog shows editable metadata fields (Title, Artist, Album, Album artist, Track no., Disc no., Year, Genre, Composer, Comment) and read-only file information (path, size, format, bitrate, sample rate, duration, date added, date modified, play count, last played).
2. **Given** the Properties dialog, **Then** each metadata field shows where its value came from (file tag, lookup, AI, manual), and "Reset to file tags" restores the original values.
3. **Given** the owner edits fields and saves, **Then** the values are stored in the app (not written to the file) and take precedence over tags and lookups from then on.
4. **Given** a newly indexed track whose title or artist is missing, **When** automatic lookup is enabled in Settings, **Then** the enabled metadata providers are queried in their configured order and only empty fields are filled; such values are marked "auto" and revertible.
5. **Given** the Properties dialog, **When** the owner chooses "Look up again", **Then** the providers are queried and the proposed values are shown next to current values with a per-field accept checkbox and "Accept all"; nothing changes until he accepts.
6. **Given** an AI service is configured in Settings, **When** the owner chooses "Ask AI" and optionally types a hint (e.g. "this is the live version from the 1994 Paris concert"), **Then** the AI's proposal is shown the same reviewable way, with a short explanation of how it identified the song.
7. **Given** the AI service is not configured, **Then** "Ask AI" is disabled with a link to Settings.
8. **Given** a multi-selection, **Then** the owner can bulk-edit shared fields (e.g. set Album and Year for 12 tracks; fields with differing values show "Mixed" and are left unchanged unless edited) and run "Look up again" for all, reviewing results per track.
9. **Given** a provider or AI call fails or times out, **Then** a clear message is shown and no existing values are changed.

---

### User Story 8 — Internet radio (Priority: P3)

The owner keeps a short list of internet radio stations, found by searching a
public directory or added by stream URL, and plays them from a separate Radio
section.

**Why this priority**: Wanted, but independent of the file library.

**Independent Test**: Search the directory, add two stations, add one by URL,
edit, reorder, delete, play each, control from the phone lock screen.

**Acceptance Scenarios**:

1. **Given** the Radio section, **Then** stations are listed in the owner's order with Name, Info (genre/country/bitrate or his note) and Date added, and he can reorder by dragging.
2. **Given** "Find station", **When** the owner searches by name, genre/tag, country or language, **Then** results from a public station directory (e.g. Radio Browser) show name, country, genre tags, codec and bitrate, can be previewed, and can be added with one action.
3. **Given** "Add by URL", **When** the owner enters a name and a stream URL (direct stream or .m3u/.pls/.xspf playlist URL) plus an optional note, **Then** the app checks the stream and saves it; if the check fails it warns and still lets him save.
4. **Given** a station, **Then** the owner can edit its name, URL and note, or delete it (with confirmation).
5. **Given** the owner plays a station, **Then** it replaces track playback, the player bar shows the station name and a "Live" indicator, seeking and shuffle/repeat are disabled, and the "now playing" song title is shown when the stream provides it.
6. **Given** a station plays, **Then** OS media controls work (play/pause/stop) and, on resuming after a pause, the live stream is rejoined.
7. **Given** a station whose stream is plain HTTP or would otherwise be blocked by the browser, **Then** it still plays from the app.
8. **Given** radio was playing when the app was closed, **When** reopened on that device, **Then** the station is restored as the current item, paused.
9. **Given** stations, **Then** they never appear in track lists, the library, search results for tracks, playlists or the queue.
10. **Given** a station is playing, **When** the stream drops or ends without the owner pausing it, **Then** the player rejoins the same station automatically after a short pause, retries a few times, and only when every attempt fails shows "station unavailable".

---

### User Story 9 — Playback history (Priority: P3)

The owner can see what he listened to and when.

**Why this priority**: Requested as useful ("good to have it somewhere"), not essential.

**Independent Test**: Play tracks and a station on two devices, open History,
filter, replay an entry, clear history.

**Acceptance Scenarios**:

1. **Given** a track has played for at least 30 seconds or half its length (whichever is shorter), **Then** a play is recorded with date/time, track and the device name.
2. **Given** a radio station was played, **Then** a radio session is recorded with station, start time and duration.
3. **Given** the History section, **Then** plays from all devices are listed newest first, grouped by day, with search and a filter by device, and any entry can be played, queued or added to a playlist.
4. **Given** recorded plays, **Then** Play count and Last played are available as library columns and are sortable.
5. **Given** History, **Then** the owner can clear it entirely or for a date range (with confirmation), and can turn recording off in Settings.

---

### User Story 10 — Personalise the look (Priority: P3)

The owner chooses the colours of the app (a ready theme or his own accent and
neutral tones), light or dark mode, and density, and sees the result immediately.

**Why this priority**: Requested by the client; makes the app comfortable on each
device and lets him keep it as discreet as he wants at work.

**Independent Test**: In Settings › Appearance, switch presets, pick a custom accent,
switch light/dark/system and density; check every screen and both phone and desktop.

**Acceptance Scenarios**:

1. **Given** Settings › Appearance, **Then** the owner can choose a theme preset (at least: Graphite — greys only, the most discreet; Blue; Green; Amber; Rose) and sees a live preview of the player bar, a list row, a selected row and a button before applying.
2. **Given** a preset, **When** he picks a custom accent colour (colour picker or hex) and optionally a neutral tone (cool, neutral, warm grey), **Then** the whole interface updates live.
3. **Given** a chosen accent with too little contrast for text or controls in the current mode, **Then** the app adjusts the shade automatically to meet contrast rules and shows a short note.
4. **Given** Appearance, **Then** mode is System / Light / Dark, and density is Comfortable / Compact (Compact = tighter table rows for large libraries on desktop).
5. **Given** the owner saved a theme, **Then** it applies on all his devices; mode and density are remembered per device (e.g. dark on the phone, light at work).
6. **Given** any theme, **Then** no images, gradients or artwork are introduced; themes change colours only.
7. **Given** a theme he dislikes, **Then** "Reset to default" restores the default theme.

---

### Edge Cases

- **Huge folders**: a folder with 2,000+ entries and a library of 20,000+ tracks stay smooth to scroll, sort and search.
- **Unsupported or unplayable files**: a file the current browser cannot decode shows a clear message and the player skips to the next queued track instead of stopping.
- **File deleted while playing**: playback of the current track may finish if already buffered, otherwise skips to next with a notice.
- **External changes during an operation**: if a file disappears between selection and action, that item fails with a clear reason; the rest of the bulk operation continues.
- **Moving a folder into itself or its own sub-folder** is refused.
- **Names**: Unicode names (Cyrillic, Romanian diacritics, emoji) are fully supported in display, search, rename and upload; names illegal on the server's file system are refused with an explanation.
- **Hidden/system files** (e.g. `.DS_Store`, `Thumbs.db`, dot-files) are not shown and not indexed; non-audio files (e.g. cover images, `.cue`, `.txt`) are not shown in v1.
- **Identity across external moves**: when an external tool moves or renames a file, the app recognises it as the same track (by content), so playlists, metadata edits and history are preserved.
- **Empty states**: empty music folder, empty playlist, no radio stations, no history each show a short helpful message with the relevant action.
- **Storage cleared on a device**: per-device state is lost and the app starts fresh on that device; server data (playlists, history, metadata) is unaffected.
- **Two devices playing at once**: both play independently; each records its own history entries.
- **AI/provider credentials missing or invalid**: features are disabled or fail gracefully with a pointer to Settings; nothing else is affected.
- **Disk full on upload**: the failing files are reported; partially written files are removed.

---

## Requirements *(mandatory)*

### Functional Requirements

**General**

- **FR-001**: The system MUST be a web application usable in current desktop and mobile browsers (Chrome, Edge, Firefox, Safari incl. iOS) and installable as a PWA.
- **FR-002**: The system MUST serve exactly one user with no in-app login or accounts, and MUST work unchanged when placed behind a reverse proxy with single-sign-on.
- **FR-003**: The system MUST use one configured music folder on the server as the only source of tracks; all track operations are confined to it.
- **FR-004**: The interface MUST contain no album artwork, visualisers or decorative media imagery; an app icon is allowed (see `ux.md`).
- **FR-005**: The system MUST offer light and dark modes (System by default, overridable per device) and a configurable colour theme: presets including a grey-only "Graphite" theme, a custom accent colour, a neutral tone, live preview and reset to default. The theme is stored on the server and applies on all devices; mode and density are per device. Themes change colours only, never add imagery, and MUST keep WCAG AA contrast (auto-adjusting shades when needed).
- **FR-008**: The system MUST offer Comfortable and Compact density.
- **FR-006**: Every action available by mouse (right-click, drag and drop, multi-select) MUST have a touch equivalent on phones (long-press, selection mode, action bar, "Move to…" picker).
- **FR-007**: The system MUST provide keyboard shortcuts for frequent desktop actions (listed in `ux.md`), and be fully keyboard operable.

**Indexing**

- **FR-010**: The system MUST index all supported audio files in the music folder, reading embedded tags and technical properties (duration, format, bitrate, sample rate).
- **FR-011**: Supported formats MUST include at least MP3, AAC/M4A, FLAC, OGG Vorbis, Opus and WAV.
- **FR-012**: The system MUST detect files added, changed, moved, renamed or removed by external tools within 1 minute, and MUST provide a manual "Rescan library" action with progress and last-scan status.
- **FR-013**: Each track MUST have a stable identity that survives moves and renames done inside the app and, by content matching, moves and renames done by external tools.

**File manager**

- **FR-020**: Users MUST be able to browse folders with a folder tree, a breadcrumb, and a list of folders and files with metadata columns, sortable by any column.
- **FR-021**: Users MUST be able to create folders, rename files and folders, move single items and multi-selections (drag and drop, cut/paste, "Move to…" picker), and delete single items and multi-selections.
- **FR-022**: Multi-selection MUST support click, Ctrl/Cmd+click, Shift+click ranges, Select all, and a checkbox selection mode on touch devices. Selection MUST be visually distinct from the currently playing track: the playing track is marked by the accent colour on its title/icon, never by the selection background, and selecting tracks MUST NOT make the playing track appear selected.
- **FR-023**: Name conflicts on move, rename and upload MUST offer replace / keep both / skip, with "apply to all" for bulk operations.
- **FR-024**: Delete MUST be permanent (no Trash). It MUST confirm with an exact count of affected files and folders, including nested content, and state that it cannot be undone.
- **FR-025**: Bulk operations MUST report per-item results; a failure on one item MUST NOT stop the others.
- **FR-026**: The context menu on tracks MUST offer: Play, Play next, Add to queue, Add to playlist ▸, Properties, Rename, Move to…, Delete, Show in folder (from non-folder views). On folders: Open, Play, Shuffle play, Add to queue, Add to playlist ▸, Create playlist from folder, Rename, Move to…, Delete.

**Upload**

- **FR-030**: Users MUST be able to upload multiple files and entire folders (preserving structure) by drag and drop onto the window or a folder, and via "Upload files" / "Upload folder" buttons.
- **FR-031**: Uploads MUST run in the background with an upload panel showing overall and per-file progress and status, with per-file and global cancel.
- **FR-032**: Non-audio files MUST be skipped and reported; files of at least 2 GB MUST be supported.
- **FR-033**: Uploaded files MUST be indexed immediately on completion.

**Player**

- **FR-040**: The player MUST support play/pause, next, previous (restart if > 3 s), seek, volume, mute, shuffle, repeat off/all/one, and show elapsed/remaining time.
- **FR-041**: Starting playback from a list (folder, library view, search results, playlist, history) MUST queue the rest of that list in its displayed order.
- **FR-042**: The queue MUST be viewable and editable: reorder, remove, clear, Play next, Add to queue; shuffle MUST not lose the original order (turning it off restores it).
- **FR-043**: The player bar MUST be visible and operable on every screen, section, dialog, panel and selection mode, on desktop and phone, and MUST never be covered by dialogs or overlays; navigating anywhere in the app MUST never interrupt or restart playback (the app behaves as a single page that keeps the audio alive). It MUST stay compact and text-only. On phones it is a mini player above the bottom navigation, expanding to a full player sheet. The only accepted exception is the phone's on-screen keyboard temporarily covering it while typing.
- **FR-049**: When nothing has been played yet on a device, the player bar MUST still be shown, in an empty state ("Nothing playing — pick a track"), so its position never shifts.
- **FR-044**: The system MUST integrate with OS media controls (lock screen, notifications, headset, car, keyboard media keys) providing title, artist, album and position, with no artwork.
- **FR-045**: Playback MUST continue in the background and with the screen locked on phones, advancing through the queue.
- **FR-046**: Each device MUST remember, locally, its current item, position, queue, shuffle/repeat, volume, last view and UI preferences (columns, sort), and restore them paused on reopen. There is NO synchronisation of this state between devices.
- **FR-047**: Each device MUST have a device name (default derived from browser and OS, editable in Settings) used in History.
- **FR-048**: Playback MUST be usable while the network is temporarily lost and recovered (resume from the same position). Offline playback (keeping music on the device to play without a connection) is NOT required.

**Library and search**

- **FR-050**: The system MUST provide a Library view listing all tracks in a table with configurable columns (see US5), sortable, with per-device persistence of column setup.
- **FR-051**: Display values MUST follow the precedence: manual edit > accepted lookup/AI value > automatic lookup (fills empties only) > file tag > file name (for Title only).
- **FR-052**: Search MUST be instant (as-you-type), case- and accent-insensitive, across title, artist, album, album artist, genre, year, file name and folder name, and available from every screen.
- **FR-053**: Library MUST offer quick filters by Artist, Album and Genre.

**Playlists**

- **FR-060**: Users MUST be able to create, rename, duplicate and delete playlists; deleting a playlist MUST never delete files.
- **FR-061**: Users MUST be able to add tracks to a new or existing playlist from any track list, multi-selection or folder (recursively), and create a playlist from a folder (default name = folder name).
- **FR-062**: Adding tracks already in the playlist MUST ask whether to add duplicates or skip them.
- **FR-063**: Users MUST be able to reorder and remove playlist entries, and see track count and total duration.
- **FR-064**: Entries whose file no longer exists MUST show as Unavailable, be skipped in playback, recover automatically if the file returns, and be removable in bulk.

**Metadata**

- **FR-070**: Metadata edits MUST be stored by the application; the application MUST NOT modify audio files' tags.
- **FR-071**: A Properties dialog MUST allow viewing and editing metadata fields per track, showing each field's source, with "Reset to file tags".
- **FR-072**: Users MUST be able to bulk-edit metadata on a multi-selection ("Mixed" values left untouched unless edited).
- **FR-073**: Metadata lookup MUST be done through pluggable providers, each with enable/disable, order and credentials (if needed) in Settings. v1 MUST include at least one free/open provider that needs no paid account (e.g. MusicBrainz, optionally with acoustic fingerprinting such as AcoustID). Additional providers (e.g. Spotify Web API with the owner's own credentials) MAY be added.
- **FR-074**: Automatic lookup for newly indexed tracks with missing title or artist MUST be available, on by default, configurable in Settings; it MUST only fill empty fields and mark them as automatic.
- **FR-075**: On-demand "Look up again" (single and bulk) and "Ask AI" (single, with optional free-text hint) MUST present proposals side by side with current values for per-field acceptance; nothing changes before acceptance.
- **FR-076**: AI lookup MUST use an OpenAI-compatible API configured in Settings (API key, base URL, model), so it also works with self-hosted or proxy endpoints; it MUST never be called automatically.

**Internet radio**

- **FR-080**: Users MUST be able to add stations by searching a public directory (e.g. Radio Browser: name, genre/tag, country, language) with preview, or by entering name + stream URL (direct or .m3u/.pls/.xspf) + optional note.
- **FR-081**: Users MUST be able to edit, delete (with confirmation) and reorder stations; the list shows Name, Info and Date added.
- **FR-082**: Radio MUST be a separate section and never mixed into tracks, library, search results for tracks, playlists or the queue.
- **FR-083**: Playing a station MUST show a Live indicator, disable seek/shuffle/repeat, show stream "now playing" titles when available, and integrate with OS media controls.
- **FR-084**: Stations MUST play even when their stream is plain HTTP or lacks browser-friendly headers.
- **FR-085**: A live station that drops or ends while the owner has not paused it MUST be rejoined automatically after a short backoff (a few attempts), then show the station-unavailable state; the relay's connect deadline applies to connecting only and MUST NOT cut an established stream.

**History**

- **FR-090**: The system MUST record track plays (≥ 30 s or ≥ 50 % of duration, whichever comes first) and radio sessions, with time and device name.
- **FR-091**: A History section MUST list plays newest first, grouped by day, searchable and filterable by device, with play / queue / add-to-playlist actions.
- **FR-092**: Play count and Last played MUST be available as library columns.
- **FR-093**: Users MUST be able to clear all history or a date range, and to turn recording off. A log plus play counts is the full scope; listening statistics and "most played" reports are NOT required.

**Settings**

- **FR-100**: A Settings section MUST include: music folder location (read-only, set at deployment) and library statistics; Rescan library; automatic lookup on/off; metadata providers (enable, order, credentials, test); AI service (API key, base URL, model, "Test connection"); history recording on/off and clearing; Appearance (theme preset, accent, neutral tone, mode, density, live preview); this device's name.
- **FR-101**: Secrets (API keys, provider credentials) MUST be stored server-side, shown masked after saving, never sent back to the browser in full, and never logged.

### Key Entities

- **Track**: one audio file in the music folder. Stable ID, current relative path, content fingerprint (for recognising external moves), technical properties (format, duration, bitrate, sample rate, size, dates), tag values from the file, and metadata overrides with their source (manual / lookup / AI / auto). Has play count and last played.
- **Folder**: a directory in the music folder. Not stored as a business entity beyond what indexing needs; the file system is the source of truth.
- **Playlist**: name, created/updated dates, ordered list of **Playlist Entries** (track reference + position; may be Unavailable).
- **Radio Station**: name, stream URL, optional note, info from the directory (genre tags, country, codec, bitrate, directory ID), position in list, date added.
- **Play Event**: timestamp, device name, either a track reference (track plays) or a station reference with duration (radio sessions).
- **Metadata Provider Configuration**: provider type, enabled, order, credentials (secret).
- **Settings**: single record of application settings, including AI service configuration (secret key) and the colour theme (preset, accent, neutral tone).
- **Device State** *(client-side only)*: device name, current item and position, queue (original and shuffled order), shuffle/repeat, volume, last view, UI preferences.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the home network, playback starts within 1 second of choosing a track; from outside (mobile data), within 3 seconds.
- **SC-002**: With 20,000 tracks, search results appear within 300 ms of typing, and sorting the library table completes within 1 second.
- **SC-003**: A folder of 2,000 entries opens within 1 second and scrolls without visible stutter on a mid-range phone.
- **SC-004**: The owner can create a playlist from a folder in at most 3 interactions (open menu, choose action, confirm).
- **SC-005**: Dropping 200 files (≈2 GB) uploads them without further interaction beyond conflict choices, with all files indexed and playable within 1 minute of the upload finishing (home network).
- **SC-006**: Reopening the app on the same device restores the previous track and position (±2 s) in 100 % of tested cases where browser storage was not cleared.
- **SC-007**: Files added or moved by external tools appear correctly in the app within 1 minute, and playlists keep 100 % of entries whose files were only moved or renamed.
- **SC-008**: On Android and iOS, the installed app plays through 10 consecutive queued tracks with the screen locked, controllable from the lock screen and Bluetooth headphones.
- **SC-009**: A UI review of every screen finds zero artwork, visualisers or decorative media images.
- **SC-011**: On every screen and dialog of the app, on desktop and phone, the player bar is visible and playback continues while navigating (0 interruptions across a full navigation test).
- **SC-012**: Changing the theme updates the whole interface within 1 second, and every theme preset passes an automated WCAG AA contrast check in light and dark mode.
- **SC-010**: For tracks with a missing title or artist but a recognisable file name or audio, automatic lookup fills them for at least 70 % of a test set.

---

## Assumptions

- The music folder path is configured at deployment (e.g. environment/config), not changed from the UI.
- No transcoding in v1: files are streamed as they are; a format a browser cannot play is reported (FR-011 formats play natively in current browsers).
- Device state is stored in the browser; clearing site data resets that device only.
- Non-audio files (images, `.cue`, `.lrc`, `.txt`) are ignored and hidden in v1; they are not deleted by the app except when their containing folder is deleted.
- History counts a play after 30 s or half the track, whichever is shorter (similar to common scrobbling rules).
- A public radio directory (Radio Browser) is reachable from the server; if not, "Add by URL" still works.
- The owner supplies any API keys (AI service, optional paid metadata providers).

## Out of Scope (v1)

See `docs/future-backlog.md`: built-in download sources (YouTube), AI song finder, cross-device playback sync/handoff, multiple users and authentication, writing tags into files, artwork, offline playback, listening statistics, Trash/undo for deletes, radio folders/favourites.

## Clarifications

### Session 2026-12-03

- Q: Where does music come from? → A: Files in a folder on the home-lab server, managed through a web file manager.
- Q: Should playback state sync across devices? → A: No. Each device resumes its own last state; cross-device handoff is a later idea.
- Q: How are playlists created? → A: From the file manager: right-click / long-press → Add to playlist (existing or new); multi-select bulk add; whole folder; create playlist from folder.
- Q: How rich is the file manager? → A: Full-fledged: create folders, rename, bulk move, delete, multi-upload by drag and drop.
- Q: Where is metadata stored and how is it fixed? → A: In the app database, not file tags. Properties dialog to edit; re-lookup per song; lookup via pluggable providers; AI (OpenAI-compatible) on demand with hints, not for every song.
- Q: How is internet radio handled? → A: Separate group in the player. Add via directory search or manual URL. Simple ordered list with name, info, date added; add, edit, delete; no folders.
- Q: How should the UI look? → A: Plain, no artwork, nothing that makes it look like a media app at work. An app icon is fine.

### Session 2026-12-05

- Q: Should colours be configurable? → A: Yes, the theme with colours must be configurable (US10, FR-005).
- Q: How important is the player staying visible? → A: Very important: the player must always be on screen, even when navigating to other pages (FR-043, constitution VIII).
- Q: Should the analyst's improvement suggestions be included? → A: Yes, all of them (graphite theme option, empty-state player, undo, upload panel, Move to… picker, density, etc.).

### Session 2026-12-04

- Q: Keep the "sources" concept (YouTube, AI finder)? → A: No. The only source is the file-system folder; ingestion happens outside the app.
- Q: Single or multi-user? → A: Single user, single tenant, no authentication for now.
- Q: Playback history? → A: Yes, wanted in some form (scope in US9).
- Q: Should deleted files go to a Trash or be deleted permanently? → A: Deleted permanently, after a clear confirmation (FR-024).
- Q: Is offline playback on the phone needed in v1? → A: No (FR-048).
- Q: Is a history log with play counts enough, or are statistics wanted? → A: The log is enough (FR-093).

