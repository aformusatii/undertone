# Self-hosting Undertone

Undertone is one Node process, one SQLite file and one folder of music. The same
process serves the API, the built web app and the audio stream. Audio files stay
in the music folder. Nothing is copied into the data directory.

## Requirements

- A server or home-lab machine with Docker, or Node.js 24 for a source build.
- One absolute path to the music folder. It must exist, and it must be writable
  if you want to use the file manager.
- One writable directory for the SQLite database.
- Optional but recommended: an HTTPS reverse proxy, especially for phones.

## Docker image

The image is published by the Docker workflow on `main`:

```bash
docker pull ghcr.io/aformusatii/undertone:latest
```

Tags: `latest` on the default branch, `sha-<short>` for every main build, and
semantic versions for release tags (`v1.2.3` gives `1.2.3` and `1.2`).

```bash
docker run -d --name undertone \
  -p 3000:3000 \
  -v /path/to/music:/music \
  -v undertone-data:/app/data \
  -e MUSIC_DIR=/music \
  ghcr.io/aformusatii/undertone:latest
```

`/music` is the music folder. It is mounted read-write because creating,
renaming, moving and deleting files are features. Mount it `:ro` if the app
should only read. `/app/data` holds the SQLite file and its WAL files. A named
volume is the simplest option; a bind mount such as `-v "$PWD/data:/app/data"`
also works if the directory is writable by uid 1000, the image's `node` user.

The image exposes a `HEALTHCHECK` on `/api/health`, so Docker and any
orchestrator see the container as unhealthy until migrations are applied and the
server answers. It stops gracefully: give it the 15 seconds from
`docker-compose.yml` to close the database.

### Compose

From a checkout:

```bash
MUSIC_DIR=/path/to/music docker compose up -d
```

Compose builds the image locally and mounts `./data` into `/app/data`. Optional
variables:

| Variable | Default | Meaning |
|---|---|---|
| `MUSIC_DIR` | required | Absolute host path mounted at `/music` |
| `DATA_DIR` | `./data` | Host directory mounted at `/app/data` |
| `APP_PORT` | `3000` | Host port for the app |

Machine-specific settings belong in the gitignored
`docker-compose.override.yml`; see `docker-compose.override.example.yml`.

### Updating

```bash
docker pull ghcr.io/aformusatii/undertone:latest
docker rm -f undertone
# run the same docker run command again
```

Migrations run on start. Back up the data directory before a large update. SQLite
copies are safest while the container is stopped, so the WAL is flushed.

## Configuration

| Variable | Required | Meaning |
|---|---|---|
| `MUSIC_DIR` | **yes** | Absolute server path of the music folder. It must exist and be a directory. Symlinks are resolved once at startup. |
| `DATABASE_PATH` | no (`./data/app.db`) | SQLite file. Relative paths resolve from the repository root. |
| `HOST` | no (`0.0.0.0`) | Interface the server binds. Set `127.0.0.1` to keep it local behind a proxy. |
| `PORT` | no (`3000`) | Port for the API and the built web app. |
| `MUSICBRAINZ_BASE_URL` | no | Metadata lookup endpoint override. |
| `RADIO_BROWSER_BASE_URL` | no | Radio directory endpoint override. |

The AI endpoint, API key, theme, device name and automatic lookup switch are in
Settings. The AI key is stored server-side, masked after saving and never logged.
Environment variables are validated at startup: a bad `MUSIC_DIR` or port stops
the container instead of failing later.

## Reverse proxy and HTTPS

Put the existing reverse proxy in front of port 3000. A TLS certificate on that
proxy is enough; the app does not need to know about it. Keep your SSO proxy in
front if you use one. Undertone itself has no login and expects a single user.

Browsers only offer PWA installation, service workers and the Media Session API
on a secure origin. `http://<server-ip>:3000` is fine for browsing and playback
on the LAN, but use HTTPS for the phone install and lock-screen controls.

## Install on a phone

- **Android (Chrome):** menu, then "Install app" or "Add to Home screen".
- **iOS (Safari):** Share, then "Add to Home Screen".

The installed app opens standalone with the Undertone icon. Lock-screen,
notification and headset controls use the Media Session metadata: title, artist
and album. No artwork is supplied, by design.

## Streaming and network changes

Audio is served with HTTP range requests, so seeking works without downloading
the whole file. It is streamed, not cached for offline use. If the network drops,
playback pauses with a notice and resumes the same track at the same position
when the connection returns.

There is no transcoding. Files are sent as they are. MP3, AAC/M4A, FLAC, OGG
Vorbis, Opus and WAV play natively in current browsers.

## Internet radio

Radio is played through the server at
`/api/radio/stations/:id/stream` (and a preview route for unsaved stations). The
relay follows redirects, drops the CORS problem, and plays plain-HTTP stations
even when the app itself is on HTTPS. It reads ICY metadata for the now-playing
title and never stores the stream.

Stations are a separate list. They never appear in Files, the Library, search,
playlists or the queue. A station that drops or ends while you have not paused
it is rejoined automatically (1 s, 2 s, 4 s, three attempts) before the app shows
it as unavailable. Seeking, shuffle and repeat are off in live mode.

## Logs and storage

The process logs to stdout/stderr; `docker logs undertone` shows it. Secrets and
full API keys are never logged. The database is the only writable state:

- identity and metadata edits
- playlists and their entries
- radio stations
- playback history and play counts
- settings
- library index rows

Audio files are never stored there.

## Troubleshooting

- **`MUSIC_DIR is required`**: set it to an absolute path. Relative paths are
  rejected at startup.
- **`MUSIC_DIR does not exist` / `is not a directory`**: fix the host mount and
  the container path. Compose mounts the host folder at `/music`.
- **Database errors or permission denied**: `/app/data` must be writable by uid
  1000. On a bind mount, `chown` it once.
- **No install prompt on a phone**: use HTTPS. HTTP works for playback but not
  for installation or media controls.
- **A radio station will not play**: some streams block relay clients or use a
  format the browser cannot decode. Try "Add by URL" with the resolved stream
  URL, not a playlist page.
- **A moved file is missing**: use the app's Move action, or let the watcher and
  the rescan pick up an external move. Playlists follow identity, not path.

## What is deliberately not here

Single user, no in-app accounts. No artwork, visualisers or decorative images.
No tag writing. No transcoding. No offline downloads. No cross-device playback
handoff. No built-in music downloader. No listening statistics beyond the play
log. See the [decision log](decision-log.md) and [future backlog](future-backlog.md).
