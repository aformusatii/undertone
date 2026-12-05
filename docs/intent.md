# Product Intent — Undertone

**Owner / client:** Andrei
**Date:** 2026-12-04
**Status:** Agreed in requirements interviews, ready for planning

## Vision

A private, self-hosted music player that runs in the browser and installs as a
Progressive Web App (PWA). It plays music from one folder on the owner's home-lab
server and from internet radio stations, and it looks like an ordinary business
tool rather than a media app, so it can be used openly on a work computer.

## The problem it solves

- The owner's music lives as files on his home-lab server. He wants to listen to
  it from anywhere (work desktop, home laptop, phone) without syncing files to
  every device or paying for a streaming service.
- He organises music primarily in **folders**, and wants a real web file manager
  to keep that folder tidy (upload, move, rename, delete).
- He wants rich, searchable track information (artist, album, year, …) even for
  files that arrive without good tags, with automatic and AI-assisted lookup.
- He wants a few internet radio stations available in the same player.

## Primary user

One person — the owner. Single user, single tenant. No accounts, no login in the
app (a single-sign-on proxy may sit in front of it in the home lab).

## Devices and contexts

| Context | Device | What matters |
|---|---|---|
| At work | Desktop browser | Discreet, plain look; keyboard friendly; no artwork |
| At home | Laptop browser | Library management, bulk organising, uploads |
| On the move | Phone, installed PWA | Background playback, lock-screen and headset controls, one-hand use |

## Goals (v1)

1. Full-featured playback of the server's music folder in any modern browser and as an installed PWA, with OS media controls.
2. A full-fledged web file manager over the music folder, including drag-and-drop multi-upload.
3. An iTunes-style library view with metadata columns, sorting and fast search.
4. Metadata enrichment: read from file tags, look up from pluggable open metadata providers, edit by hand, and ask an AI (OpenAI-compatible API) when needed.
5. Playlists built from files and folders, created straight from the file manager.
6. Internet radio as a separate group in the player.
7. Each device resumes exactly where it was last on that device.
8. Playback history.

## Explicit non-goals (v1)

- No built-in download sources (e.g. YouTube) or AI "song finder". Files arrive in the folder by upload or by external tools the owner runs himself.
- No cross-device playback sync or handoff.
- No multiple users, accounts or in-app authentication.
- No album artwork, visualisers or decorative media imagery.
- No writing metadata back into the audio files' tags.

## Definition of success

The owner uses it daily at work, at home and on the phone instead of any other
player; keeping the library organised takes less effort than doing it over SSH or
a desktop file manager; and nobody glancing at his work screen would take it for a
media app.
