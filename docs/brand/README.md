# Undertone brand files

- `logo.svg`: the app mark. A rounded tile, one straight surface line and a soft
  wave underneath. Colours come from the default dark theme: `#1c2024` (surface),
  `#e6e9ec` (text), `#8fa9f3` (accent).
- `wordmark.svg`: the mark plus the name, for README and docs. The text uses a
  system font stack, so it renders on GitHub without embedded fonts. The blue
  text has a dark-mode rule for browsers that apply it inside an SVG image.
- `social-preview.png`: 1200x630 image for link previews. No app screenshots.

The motif sits inside x 128..384 and y 196..340 in the 512 viewBox, which keeps
it inside the maskable safe zone and readable at 16 px.

## Regenerate

```bash
npm run icons            # apps/web/public icons, from apps/web/public/logo.svg
npm run social-preview   # docs/brand/social-preview.png
```

`npm run social-preview` uses the Playwright Chromium that the e2e tests already
use. It loads Geist from `node_modules` and writes the PNG at 1200x630.
