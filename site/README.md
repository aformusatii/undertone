# The brochure site

Plain HTML and CSS. No build step, no framework, no JavaScript. It is deployed
to GitHub Pages by `.github/workflows/pages.yml` on every push to `main` that
touches `site/`, `docs/brand/` or `docs/screenshots/`.

URL: https://aformusatii.github.io/undertone/

## Preview locally

The page references `./screenshots/` and `./brand/`, which the deploy workflow
copies out of `docs/`. Do the same in a temporary folder:

```bash
rm -rf /tmp/undertone-site
mkdir -p /tmp/undertone-site
cp -R site/. /tmp/undertone-site/
cp -R docs/screenshots /tmp/undertone-site/screenshots
cp -R docs/brand /tmp/undertone-site/brand
python3 -m http.server -d /tmp/undertone-site 8099
```

Open http://localhost:8099. Relative links keep working under the Pages base
path, so there is nothing to configure.

## One-time GitHub setup

Repository Settings > Pages > Source: GitHub Actions. The workflow cannot enable
Pages itself.

## Files

- `index.html`: the page, Open Graph tags and the two JSON-LD blocks.
- `styles.css`: light and dark via `prefers-color-scheme`.
- `robots.txt`, `sitemap.xml`: crawler hints.
- `llms.txt`, `llms-full.txt`: short and full notes for language models.
