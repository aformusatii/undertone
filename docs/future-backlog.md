# Future Backlog (out of scope for v1)

Ideas raised during requirements gathering and deliberately deferred. Each would
become its own feature folder under `specs/` (e.g. `specs/002-...`) when picked up.

| Idea | Origin | Notes |
|---|---|---|
| Continue listening from another device | Client, 2026-12-03 | Start with an explicit "Continue from <device>" action rather than automatic sync. Requires the server to keep a last-known state per device. |
| Built-in YouTube ingestion | Client, removed 2026-12-04 | Was designed in detail (single URL, playlist mirroring, scheduled sync, read-only mirrored playlists, separate "sync" and "show as playlist" switches, files kept when the source is removed). Client will do this externally for now; the design is in the decision log (D-03) if it returns. |
| AI song finder | Client, removed 2026-12-04 | AI pipelines that search for new songs, optionally on a schedule. |
| Multi-user | Client, 2026-12-04 | If ever added: read the user from the SSO proxy header; shared library, personal playlists/state/history. |
| Write metadata back to file tags | Analyst | Kept out on purpose (D-14). |
| Offline playback on mobile | Analyst | Not needed in v1 (client, 2026-12-04). |
| Trash / undo for deletes | Analyst | Client chose permanent delete in v1 (D-21). |
| Listening statistics | Analyst | Client: history log is enough in v1 (D-23). |
| Library cleanup tools | Analyst | Duplicate detection, "files not in any playlist", empty-folder cleanup. |
| Radio station folders / favourites | Client, 2026-12-03 | Explicitly not needed now; flat list is enough. |
