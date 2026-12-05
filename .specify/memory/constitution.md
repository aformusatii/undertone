# Undertone Constitution

These principles govern every specification, plan, task and line of code in this
project. When a plan or implementation conflicts with them, the constitution wins
or must be amended explicitly.

## Core Principles

### I. The Folder Is the Source of Truth
The music folder on the server is the library. The application indexes it, it
never replaces it. Every file operation done in the app is a real file-system
operation, and changes made to the folder by external tools must be picked up.
The database holds only what the file system cannot: track identity, metadata
overrides, playlists, radio stations, history and settings. Audio files are never
modified by the application (no tag writing, no transcoding in place).

### II. Discreet by Design (NON-NEGOTIABLE)
The interface must look like a plain productivity tool. No album artwork, no
visualisers, no decorative media imagery, no large "now playing" hero screens.
Typography, spacing and a restrained palette do the work. An app icon is
permitted. Colours are configurable by the owner (themes, accent), but a theme
changes colours only, never adds imagery, and always keeps accessible contrast. Any proposal that adds imagery needs an explicit amendment.

### III. One Experience, Every Screen
Every feature works on desktop and on phone. Desktop interactions (right-click,
drag and drop, keyboard shortcuts, multi-select with Shift/Ctrl) each have a touch
equivalent (long-press, selection mode, action bars). The app is an installable
PWA and integrates with the operating system's media controls (lock screen,
notification, headset and keyboard media keys).

### IV. Simple Before Clever
Prefer the smallest design that meets the spec. Single user, single tenant, no
authentication, no cross-device sync in v1. Do not build extension points,
multi-user hooks or sources framework "just in case". The only required
modularity is metadata lookup providers (see Principle V).

### V. Pluggable Metadata, AI on Demand
Metadata lookup goes through a provider interface so services can be added,
removed or reordered without touching the rest of the app. Routine lookups use
free/open music metadata services. AI (OpenAI-compatible API) is used only when the
owner asks for it; it is never called automatically for every track. Results the
owner requests (provider re-lookup, AI lookup) are proposals he reviews before they
are saved. Automatic lookup on newly indexed tracks may only fill empty fields,
never overwrites values from file tags or manual edits, and stays revertible.

### VI. Safe With the Owner's Files
Destructive actions (delete, overwrite on upload or move) always confirm and state
exactly what will be affected. Deletion is permanent, so the confirmation must say
so plainly and count everything, including nested folder content.
Bulk operations report per-item success or failure; one failed file never silently
aborts or hides the rest. The app must never touch anything outside the configured
music folder.

### VII. Spec-Driven, Test-Backed
Work flows constitution → spec → plan → tasks → implementation. Every user story
in the spec is independently testable and its acceptance scenarios become
automated tests. A change in behaviour starts as a change in the spec.

### VIII. The Player Is Always There (NON-NEGOTIABLE)
The player bar is visible and usable on every screen, in every section, dialog,
panel and mode, on desktop and phone. Navigation never stops, restarts or
reloads playback. No layout, overlay or new feature may hide or displace it.

## Additional Constraints

- **Hosting:** self-hosted in the owner's home lab; the technology stack is taken
  from the owner's existing project template and is decided in `plan.md`, not here.
- **Network:** runs behind the owner's reverse proxy / optional single-sign-on;
  the app itself has no login.
- **Performance:** must stay responsive with a library of at least 20,000 tracks
  and folders with 2,000+ entries.
- **Secrets:** API keys entered in Settings are stored server-side, never returned
  in full to the browser after saving, and never logged.
- **Accessibility:** keyboard operable, visible focus, adequate contrast, labelled
  controls (WCAG 2.1 AA as the target).
- **Theming:** configurable colour theme (presets incl. grey-only, custom accent),
  light/dark/system mode and density; colour only, accessible contrast.

## Development Workflow

1. Changes to behaviour update `spec.md` first (and the decision log in `docs/`).
2. `plan.md` records technical choices and how each principle is honoured.
3. `tasks.md` is organised by user story so each story can ship on its own.
4. Each story is done when its acceptance scenarios pass on a desktop browser and
   on a phone-sized viewport, the discreet-UI rule has been checked, and the
   player bar is still visible and playing on every screen the story touches.

## Governance

This constitution supersedes other practices in this repository. Amendments are
made by editing this file, stating the reason, and bumping the version: MAJOR for
removing or redefining a principle, MINOR for adding one, PATCH for wording.

**Version**: 1.1.0 | **Ratified**: 2026-12-04 | **Last Amended**: 2026-12-05 (MINOR: added Principle VIII, always-visible player; configurable colour themes)
