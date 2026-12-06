<p align="center">
  <img src="docs/brand/wordmark.svg" alt="Undertone" width="420">
</p>

<p align="center"><strong>Your music folder, playing everywhere.</strong></p>

<p align="center">
  <a href="https://github.com/aformusatii/undertone/actions/workflows/ci.yml"><img src="https://github.com/aformusatii/undertone/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/aformusatii/undertone/actions/workflows/docker-image.yml"><img src="https://github.com/aformusatii/undertone/actions/workflows/docker-image.yml/badge.svg?branch=main" alt="Docker image"></a>
  <a href="https://github.com/aformusatii/undertone/pkgs/container/undertone"><img src="https://img.shields.io/badge/GHCR-ghcr.io%2Faformusatii%2Fundertone-2496ED?logo=docker&logoColor=white" alt="GHCR image"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-24-5FA04E?logo=nodedotjs&logoColor=white" alt="Node 24"></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19"></a>
  <img src="https://img.shields.io/badge/PWA-installable-5A0FC8" alt="PWA">
  <img src="https://img.shields.io/badge/self--hosted-yes-2EA44F" alt="Self-hosted">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/aformusatii/undertone" alt="MIT license"></a>
  <a href="https://github.com/aformusatii/undertone/commits/main"><img src="https://img.shields.io/github/last-commit/aformusatii/undertone?branch=main" alt="Last commit"></a>
  <a href="https://github.com/aformusatii/undertone"><img src="https://img.shields.io/github/stars/aformusatii/undertone" alt="GitHub stars"></a>
</p>

Undertone is a self-hosted music player for the files you already own. Point it
at one folder on your server and listen at your desk, on your laptop or on your
phone. It runs in the browser, installs as a PWA, and looks like an ordinary
work tool: no album art, no visualisers, no subscription.

<p align="center">
  <img src="docs/screenshots/desktop-library.png" alt="The Undertone library: a dense table of tracks with title, artist, album, year, genre, duration, format, bitrate and play count. The player bar is playing Deadline Loop." width="100%">
</p>

## Why

- The music is already yours, sitting in folders on a home server. Getting to it from another room is the hard part.
- Streaming services charge monthly rent for a library you own.
- Tidying folders over SSH is a chore. Renaming one album should not be an evening.
- Most players want attention. On a work screen, something that looks like a spreadsheet gets less of it.

## Features

**Playback**
- Play from folders, the library, a playlist or the queue. Seek, shuffle, repeat, volume.
- The player bar is always on screen. Click anywhere and the music keeps going.
- Each device resumes its own last track and position.
- Keyboard shortcuts on desktop. OS media controls on phones, with no artwork.

**Library**
- 20 metadata columns: title, artist, album, year, genre, format, bitrate, size, folder, play count, last played and more.
- Search everything from the top bar, with quick filters by artist, album and genre.
- Tags are read, never written. Edits live in the app database.

**Files**
- A real file manager over the music folder: drag and drop upload, new folder, rename, move, delete with an exact count.
- Folder tree, breadcrumbs, multi-select, context menus, long-press on phones.
- Moves and renames keep tracks in playlists.

**Playlists and history**
- Create, rename, duplicate and reorder playlists. Build one from a folder.
- Unavailable entries stay visible so nothing disappears quietly.
- History logs plays with the device name, filters and a clear action.

**Radio**
- A separate station list, with directory search or a stream URL.
- The server relays the stream, so plain HTTP and CORS-unfriendly stations still play behind HTTPS.
- ICY now-playing metadata when the station sends it.

**Look and feel**
- Five themes: Graphite, Blue, Green, Amber, Rose. Light, dark or follow the system.
- Custom accent and neutral tone, with automatic contrast adjustment.
- Compact density for long tables. No artwork or decorative images anywhere.

**AI on demand**
- MusicBrainz lookup plus any OpenAI-compatible AI endpoint.
- Results are proposals you review. The AI never runs on its own.
- API keys stay server-side, masked in the UI and never logged.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-files.png" alt="The file manager open on Dorin Vlas / Night Shift, with real tracks and a breadcrumb path." width="100%"><br><sub>The folder is the library. Real files, real moves.</sub></td>
    <td width="50%"><img src="docs/screenshots/desktop-playlist.png" alt="The Late shift playlist with 12 tracks, durations and reorder controls." width="100%"><br><sub>Playlists survive a rename.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/desktop-radio.png" alt="Three fictional radio stations with genre, country, codec and bitrate." width="100%"><br><sub>Radio sits beside your files, not inside them.</sub></td>
    <td><img src="docs/screenshots/desktop-history.png" alt="Playback history grouped by day, with track, device and actions." width="100%"><br><sub>History knows what played where.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/desktop-properties.png" alt="The Properties dialog with editable metadata and read-only file information." width="100%"><br><sub>Edit metadata in the app. The tags stay untouched.</sub></td>
    <td><img src="docs/screenshots/desktop-dark.png" alt="The library in the Graphite dark theme, with the player bar still playing." width="100%"><br><sub>Graphite, for when the screen is shared.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/phone-player.png" alt="The phone player sheet with seek, volume, shuffle, repeat and the up-next queue." width="100%"><br><sub>The phone player, with the queue underneath.</sub></td>
    <td><img src="docs/screenshots/phone-library.png" alt="The library on a phone as two-line rows, with the mini player above the bottom navigation." width="100%"><br><sub>The same library on a phone, one tap to play.</sub></td>
  </tr>
</table>

## Quick start

You need Docker and one folder of music. The folder is the library. It is
mounted read-write because the file manager creates, moves, renames and deletes
real files inside it. Add `:ro` if you only want to listen; uploads, moves,
renames and deletes will then fail.

```bash
docker run -d --name undertone \
  -p 3000:3000 \
  -v /path/to/music:/music \
  -v undertone-data:/app/data \
  -e MUSIC_DIR=/music \
  ghcr.io/aformusatii/undertone:latest
```

Open `http://localhost:3000`. The server indexes the folder on start.

Prefer compose? Clone the repo and run it from there. Compose builds the image
locally. `APP_PORT` and `DATA_DIR` are optional.

```bash
git clone https://github.com/aformusatii/undertone.git
cd undertone
MUSIC_DIR=/path/to/music docker compose up -d
```

From source, for development:

```bash
npm install
MUSIC_DIR=/path/to/music npm run dev
```

The API listens on port 3000 and the web app on 5173. For a production build on
one port, run `npm run build` and `npm start`.

## Configuration

| Variable | Required | Meaning |
|---|---|---|
| `MUSIC_DIR` | **yes** | Absolute server path of the music folder. It is the library: indexed in place, and managed by the file manager. Audio is never copied into `./data` and tags are never written. |
| `DATABASE_PATH` | no (`./data/app.db`) | SQLite file for identity, metadata edits, playlists, stations, history and settings. |
| `HOST`, `PORT` | no (`0.0.0.0`, `3000`) | Where the API and the built web app listen. |
| `MUSICBRAINZ_BASE_URL` | no (`https://musicbrainz.org/ws/2`) | Override for the metadata lookup endpoint, for a mirror or a local mock. |
| `RADIO_BROWSER_BASE_URL` | no (`https://de1.api.radio-browser.info`) | Override for the radio directory endpoint. |

The AI endpoint and key, the theme and the automatic lookup switch live in
Settings. See `apps/api/.env.example` for the same variables with comments.

## Install on your phone

Serve Undertone over HTTPS and install it from the browser. On Android use
Chrome's menu and "Install app". On iPhone use Safari's Share menu and "Add to
Home Screen". The installed app keeps playing with the screen locked, and the
lock screen controls show title, artist and album.

`http://<server-ip>:3000` works for browsing on the same network, but browsers
only offer installation, service workers and media controls on a secure origin.
See [self-hosting](docs/self-hosting.md) for the reverse proxy notes.

## Development

```bash
npm install
npm run dev                                  # API :3000, web :5173
npm run typecheck && npm run lint && npm test
npm run test:e2e                             # Playwright, 3 viewports
npm run screenshots                          # README and site images
npm run bench                                # 20k-track performance budget
```

More detail, including the test layout and the three dependencies added for
Undertone, is in [development](docs/development.md).

## Project docs

This repository was built spec-first. The specification came before the code,
and a coding agent implemented it user story by user story against the
constitution and the UX guide.

| Document | What is in it |
|---|---|
| [Specification](specs/001-personal-music-player/spec.md) | 10 user stories, functional requirements, success criteria |
| [UX guide](specs/001-personal-music-player/ux.md) | Layout, interactions, shortcuts, theming, player behaviour |
| [Decision log](docs/decision-log.md) | Every decision, including the superseded ones |
| [Constitution](.specify/memory/constitution.md) | The principles that override everything else |
| [AGENTS.md](AGENTS.md) | How the app was built, and how to continue |
| [Self-hosting](docs/self-hosting.md) | Docker, HTTPS, PWA install, radio relay, backups |
| [Development](docs/development.md) | Checks, screenshots, benchmark, dependencies, Spec Kit |

## License

[MIT](LICENSE). Use it, change it, run it in your own home lab.
