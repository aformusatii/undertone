# Visual design

Ten screens exported from the design canvas. Each `.dc.html` file is the HTML and
inline CSS of one screen; they reference a canvas runtime (`support.js`) that is
not included, so treat them as **reference markup**: read them for layout,
spacing, colours, type and copy. They are not runnable code.

| File | Screen |
|---|---|
| `screens/Main.dc.html` | Desktop: Files, multi-selection, context menu with "Add to playlist" |
| `screens/Library.dc.html` | Desktop: Library table, Properties dialog reviewing an AI proposal |
| `screens/Playlist.dc.html` | Desktop: Playlist in the Graphite theme, unavailable track, undo message |
| `screens/History.dc.html` | Desktop: History grouped by day, with devices and radio sessions |
| `screens/Upload.dc.html` | Desktop: Drop zone, upload panel, name-conflict dialog |
| `screens/Settings.dc.html` | Desktop: Settings › Appearance (themes), empty player state |
| `screens/Radio.dc.html` | Desktop: Radio stations, directory search, dark theme |
| `screens/Phone-Files.dc.html` | Phone: Files in selection mode, mini player, action bar |
| `screens/Phone-Player.dc.html` | Phone: Full player sheet with "Up next" |
| `screens/Phone-Move.dc.html` | Phone: "Move to…" folder picker |

`canvas.json` is the canvas layout (positions and titles).

## Design tokens (default "Blue" theme, light)

| Token | Value | Use |
|---|---|---|
| background | `#f6f7f8` | App background |
| surface | `#ffffff` | Panels, tables, bars |
| border | `#e3e6e9` / row `#eef0f2` | Dividers |
| text | `#1d2125` | Primary text |
| text-muted | `#5c646c` | Secondary text, numbers |
| accent | `#2f5bd3` | Progress, selection outline, primary button, playing track |
| selection | `#eaf0fd` | Selected rows, active nav |
| danger | `#b3261e` | Delete |

Dark (Radio screen): background `#15181b`, surface `#1c2024`, border `#2c3237`,
text `#e6e9ec`, muted `#9aa3ab`, accent `#8fa9f3`, selection `#26314d`.
Graphite (Playlist screen): greys only, accent `#27272a`.

Type: Inter 400/500/600; body 13 px, titles 18–22 px; tabular numbers for times.
Player bar: 64 px on desktop; 60 px mini player above the bottom navigation on phones.
