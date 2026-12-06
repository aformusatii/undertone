# Audio test fixtures

Small, deterministic audio files used by the API unit tests (`tag-reader`,
`fingerprint`, `scanner`, settings/rescan). They are generated, not music.

| File | Format | Tags |
|---|---|---|
| `tagged.mp3` | MPEG-1 Layer III | full set |
| `tagged.m4a` | AAC in MP4 | full set |
| `tagged.flac` | FLAC | full set |
| `tagged.ogg` | Ogg Vorbis | full set |
| `tagged.opus` | Ogg Opus | full set |
| `tagged.wav` | PCM WAV | full set (RIFF INFO / ID3) |
| `untagged.*` | same formats | none (a short sine tone) |

## Provenance

Generated on 2026-12-05 with ffmpeg from a sine wave:

```bash
ffmpeg -f lavfi -i "sine=frequency=440:duration=2.4:sample_rate=44100" \
  -ac 2 -c:a libmp3lame -b:a 64k \
  -metadata title="Undertone Test Tone" -metadata artist="Fixture Artist" \
  ... tagged.mp3
ffmpeg -f lavfi -i "sine=frequency=330:duration=1.6:sample_rate=44100" \
  -ac 1 -c:a libmp3lame -b:a 64k -map_metadata -1 untagged.mp3
```

Tags used on the tagged files: title `Undertone Test Tone`, artist
`Fixture Artist`, album `Fixture Album`, album artist `Fixture Ensemble`,
track `3/9`, disc `1`, date `2020`, genre `Test`, composer `Fixture Composer`,
comment `Generated test fixture; tags are never written by the app.`

## Rules

- The application reads these files; it **never writes tags**. Tests that need a
  writable copy use `test-support/music-dir.ts`, which copies fixtures into a
  real temporary folder.
- Keep them tiny and commit them: tests must not depend on network access or a
  local encoder.
