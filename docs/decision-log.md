# Decision Log

Decisions taken with the client during requirements interviews. Newest decisions
override older ones; superseded decisions are kept for traceability.

| # | Date | Decision | Status |
|---|---|---|---|
| D-01 | 2026-12-03 | The product is a web application with PWA support, usable on desktop and mobile browsers. | Active |
| D-02 | 2026-12-03 | Music lives as files in a local folder on the server; a web file manager is used to browse, upload and delete. | Active (extended by D-11) |
| D-03 | 2026-12-03 | Pluggable "sources" feed the library; the first source is YouTube via youtube-dl/FFmpeg with playlist mirroring, scheduled sync, read-only mirrored playlists. | **Superseded by D-17** |
| D-04 | 2026-12-03 | Users manage their own playlists (create, update, delete) composed of any files. | Active |
| D-05 | 2026-12-03 | Player has all standard features (play/pause, next/previous, seek, shuffle, repeat, queue, volume, search) using the browser's native audio, integrated with the OS media controls on phones. | Active |
| D-06 | 2026-12-03 | UI is plain and discreet: no artwork, no media imagery, so it does not look like a media app on a work screen. An app icon is fine. | Active |
| D-07 | 2026-12-03 | No cross-device sync in v1. Each device remembers and resumes its own last state. "Continue from another device" is a future idea. | Active |
| D-08 | 2026-12-03 | Functional requirements only. Tech stack comes from the client's existing template. Hosted in the client's home lab. | Active |
| D-09 | 2026-12-03 | Playlist creation from the file manager: right-click (desktop) / long-press (mobile) menu with "Add to playlist" (existing or new); multi-select bulk add; whole folder to playlist; create playlist from folder. | Active |
| D-10 | 2026-12-03 | Inside a playlist, tracks can be reordered (drag and drop) and removed. | Active |
| D-11 | 2026-12-03 | The file manager is full-fledged: create folders, rename files and folders, move in bulk, delete. Folders are the primary organisation; playlists are a secondary view. | Active |
| D-12 | 2026-12-03 | Playlists reference tracks by a stable internal identity, so moving or renaming a file inside the app does not break playlists. | Active (analyst recommendation, accepted implicitly) |
| D-13 | 2026-12-03 | iTunes-style library with rich metadata columns (title, artist, album, year, genre, …), indexed and searchable. Files without metadata fall back to the file name. | Active |
| D-14 | 2026-12-03 | Metadata is stored in the application database, not written into file tags. Editable via a right-click "Properties" dialog, with per-track re-lookup. | Active |
| D-15 | 2026-12-03 | Metadata lookup is modular: pluggable providers (free/open music metadata services) for routine lookups; AI lookup via an OpenAI-compatible API on demand, where the owner can give hints. Not an LLM call for every song. | Active |
| D-16 | 2026-12-03 | A Settings page holds the AI API key and other configuration. | Active |
| D-17 | 2026-12-04 | **No sources concept.** The only source is the server's music folder. YouTube download and AI song-finder are removed from scope; the client will feed the folder with external tools. | Active |
| D-18 | 2026-12-03 | Internet radio is a separate group in the player, not mixed with tracks and playlists. Stations are added by searching a public directory (e.g. Radio Browser) or by entering a stream URL manually. Simple ordered list (name, info, date added) with add, edit, delete; no folders. | Active |
| D-19 | 2026-12-04 | Single user, single tenant, no in-app authentication. (A single-sign-on proxy may sit in front in the home lab; the app does not depend on it.) | Active |
| D-20 | 2026-12-04 | Playback history is wanted. | Active |
| D-21 | 2026-12-04 | Delete is permanent (no Trash), after a confirmation that counts everything affected. | Active |
| D-22 | 2026-12-04 | No offline playback mode in v1. | Active |
| D-23 | 2026-12-04 | History scope: a log of plays plus play count / last played; no statistics. | Active |
| D-24 | 2026-12-05 | Colour theme is configurable: presets (incl. grey-only Graphite), custom accent and neutral tone, live preview; stored on the server for all devices. Mode (system/light/dark) and density per device. | Active |
| D-25 | 2026-12-05 | **The player is always on screen**, on every page, dialog and mode; navigation never interrupts playback. Made a non-negotiable constitution principle (VIII). | Active |
| D-26 | 2026-12-05 | Client accepted all analyst UX suggestions: empty-state player bar, undo toasts, background upload panel, Move to… picker, Compact density, phone player sheet over a persistent mini player. | Active |
| D-27 | 2026-12-05 | Dialogs are non-modal so the player bar stays usable (play/pause/next one click away) while they are open; destructive confirmations keep the modal AlertDialog, whose dim layer still stops above the bar. | Active |
| D-28 | 2026-12-05 | Live radio is resilient: a station that drops or ends while the owner has not paused it is rejoined automatically (1 s / 2 s / 4 s, three attempts) before the "station unavailable" state. The relay's connect deadline applies to connecting only, never to an established stream — a production bug aborted every relayed station 8 s after connecting, so it went quiet once the browser buffer ran out. | Active |
