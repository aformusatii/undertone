# UX Guide: Undertone (v1)

Companion to `spec.md`. Describes layout, interaction patterns and visual tone.
It states *how it should feel and behave*, not which UI library to use.

## 1. Design intent

- **Looks like a work tool.** Think file manager or admin console, not media app.
  Dense, tidy tables; neutral palette; one accent colour used sparingly for
  focus, the selection outline, the progress bar and the playing track's icon
  and title.
- **No imagery.** No album art, no artist photos, no waveform or spectrum
  visualisers, no gradients behind content, no large "now playing" screens.
  Icons are small, monochrome, line-style, used only where they aid recognition
  (play, folder, playlist…). The app icon is the single allowed graphic.
- **Text does the work.** Clear type hierarchy, tabular numbers for durations,
  truncation with full text on hover/long-press.
- **Calm.** No animations beyond short transitions (≤ 150 ms); honour "reduce motion".
- **The player is always there.** The player bar is part of the app frame, not of
  any page. Pages, dialogs, panels and overlays render *above* it in the layout
  but never *over* it: a modal's dim layer stops at the top edge of the player bar,
  so play/pause and next stay one click away at all times.

## 1a. Theming

- Colours come from a small set of tokens: `background`, `surface`, `border`,
  `text`, `text-muted`, `accent`, `accent-text`, `danger`, `selection`.
- **Presets:** Graphite (greys only, accent = near-black; the most discreet),
  Blue (default), Green, Amber, Rose. Each preset defines tokens for light and dark.
- **Custom:** accent colour (picker + hex) and neutral tone (cool / neutral / warm);
  all other tokens are derived. Contrast is checked and the shade auto-adjusted.
- **Where:** Settings › Appearance, with a live preview strip (player bar, row,
  selected row, button) and "Reset to default".
- **Scope:** theme is shared by all devices; mode and density are per device.

## 2. Screen map

```
┌────────────────────────────────────────────────────────────────────────┐
│ [≡]  App name        [ Search everything…                 ]   [⇪ Upload] │  top bar
├──────────────┬─────────────────────────────────────────────────────────┤
│ Files        │  Music › Rock › 1990s                    [New folder]   │
│ Library      │  ┌──────────────────────────────────────────────────┐   │
│ Radio        │  │ Name / Title      Artist     Album   Year  Time  │   │  main area
│ History      │  │ 📁 Live                                          │   │  (table)
│ Settings     │  │ 📁 Studio                                        │   │
│──────────────│  │ ♪  Song A         Artist X   Alb 1   1994  4:12  │   │
│ PLAYLISTS  + │  │ ♪  Song B         Artist X   Alb 1   1994  3:55  │   │
│  Work focus  │  └──────────────────────────────────────────────────┘   │
│  Road trip   │                                                          │
│              │                                                          │
├──────────────┴─────────────────────────────────────────────────────────┤
│ ⏮ ⏯ ⏭   Song A — Artist X      1:02 ━━━━━━○────── 4:12   🔀 🔁  🔊  ☰ Queue │  player bar
└────────────────────────────────────────────────────────────────────────┘
```

**Sections (sidebar):** Files · Library · Radio · History · Settings ·
Playlists list (with "+ New"). The Files tree can expand inline under
"Files" on desktop.

**Panels that slide in from the right (desktop) / full-screen sheets (phone):**
Queue, Upload progress, Properties.

### Phone layout

- Sidebar becomes a bottom navigation bar: Files · Library · Playlists · Radio · More (History, Settings).
- Player bar sits just above the bottom nav: title — artist, play/pause, next, thin progress line. Tapping it opens a **compact player sheet** (still text-only): full controls, seek bar, shuffle/repeat, volume (if the OS allows), "Up next" list.
- Tables collapse to two-line rows: Title (bold) / Artist · Album · Duration. Column choice applies on desktop only.
- Search is a top-bar icon that expands to a full-width field.

## 3. Interaction patterns

### Selection

| Desktop | Phone |
|---|---|
| Click selects; Ctrl/Cmd+click toggles; Shift+click selects range; Ctrl/Cmd+A all | Long-press a row enters selection mode with checkboxes; tap toggles; "Select all" in header |
| Double-click / Enter plays (file) or opens (folder) | Tap plays (file) or opens (folder) when not in selection mode |
| Selection toolbar appears above the table | Bottom action bar replaces nav: Add to playlist · Move · Delete · More |

**Selected vs. playing.** Two independent row states. *Selected* = `selection`
background. *Playing* = `accent` on the row's icon and title, `aria-current="true"`,
no background. A row may be both; neither implies the other, and starting playback
never selects a row. The queue panel is the one place where "current" is shown
with the selection background (the queue has no multi-selection).

### Context menu

Right-click (desktop) or long-press then "⋯" (phone). Same items, same order
(see FR-026). "Add to playlist ▸" opens a sub-menu with a filter field, recently
used playlists first, and "New playlist…" at the top.

### Drag and drop (desktop)

- Rows → folder (in table or tree) = **move**; a hover over a tree node for 1 s expands it.
- Rows → playlist in sidebar = **add to playlist**.
- Rows → queue panel = **add to queue** at the drop position.
- OS files/folders → window = **upload into current folder**; → a folder row = upload into that folder.
- Drop targets highlight clearly; an invalid target shows a "not allowed" cursor.
- Every drag action has a menu equivalent for phones and keyboard users.

### Confirmation and undo

- Delete (permanent, stated as "cannot be undone"), replace-on-conflict, clear history, delete playlist/station: confirm dialog stating exactly what is affected ("Delete 3 folders and 41 files?").
- Moves, renames, add-to-playlist, remove-from-playlist, queue changes: no dialog; a toast with **Undo** for 8 seconds.

### Feedback

- Toasts for completed actions; an inline banner for bulk results with "Show details" (per-item list).
- Long operations (rescan, bulk lookup) show progress in a small status area of the top bar and never block the UI.

## 4. Keyboard shortcuts (desktop)

| Key | Action |
|---|---|
| Space | Play / pause (when focus is not in a text field) |
| ← / → | Seek −10 s / +10 s |
| Ctrl/Cmd + ← / → | Previous / next track |
| ↑ / ↓ (with Ctrl/Cmd) | Volume up / down |
| M | Mute |
| S / R | Toggle shuffle / cycle repeat |
| / or Ctrl/Cmd + K | Focus search |
| Enter | Play selected track / open folder |
| Backspace / Alt + ↑ | Go to parent folder |
| F2 | Rename |
| Delete | Delete permanently (after confirmation) |
| Alt + Enter | Properties |
| Ctrl/Cmd + X / V | Cut / paste (move) |
| Q | Open/close queue |
| ? | Shortcut help overlay |

## 5. Key dialogs

### Properties

Two columns on desktop, stacked on phone:
- **Left — Metadata (editable):** Title, Artist, Album, Album artist, Track/Disc, Year, Genre, Composer, Comment. Small source badge per field (Tag · Auto · Lookup · AI · Manual). Buttons: *Look up again*, *Ask AI…*, *Reset to file tags*.
- **Right — File (read-only):** path (with "Show in folder"), size, format, bitrate, sample rate, duration, added, modified, play count, last played.
- **Review mode** (after a lookup / AI): each field shows *current → proposed* with a checkbox; "Accept all", "Accept selected", "Discard". AI adds a one-paragraph explanation.
- Multi-selection opens the same dialog in bulk mode with "Mixed" placeholders.

### Add station

Tabs: **Search directory** (search field + filters for genre, country, language; results table with ▶ preview and "Add") · **By URL** (Name, Stream URL, Note; "Test stream" button with result).

### Conflict

"*Song A.mp3* already exists in *Rock/1990s*." Buttons: Replace · Keep both · Skip; checkbox "Do this for all remaining conflicts (n)".

## 6. Player behaviour details

- The player bar is always rendered, on every screen and over every state; empty state reads "Nothing playing — pick a track" with controls disabled.
- Desktop: 64 px bar at the bottom of the window, full width under sidebar and content.
- Phone: 60 px mini player directly above the bottom navigation (or above the selection action bar); the full player is a sheet that slides over content but collapses back into the mini player.

- Player bar text: `Title — Artist`, tooltip/long-press shows album and folder.
- Clicking the title jumps to the track in its folder ("Show in folder").
- Radio: bar shows `Station name · LIVE` and the stream's current song when available; seek bar replaced by elapsed listening time.
- Tab title: app name while paused; `▶ Title — Artist` while playing (standard browser behaviour; the OS media controls show the same text).

## 7. Accessibility

- All controls reachable and operable by keyboard; visible focus ring.
- ARIA labels on icon buttons; tables expose row/column semantics.
- Contrast WCAG 2.1 AA in both themes; touch targets ≥ 44 × 44 px on phone.
- Respect OS "reduce motion" and text scaling.
