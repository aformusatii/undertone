import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

// Renders docs/brand/social-preview.png at 1200x630 with Playwright's Chromium.
// Geist comes from the web app's existing fontsource package, so the preview
// matches the app without adding a dependency or a build step.

const root = fileURLToPath(new URL('..', import.meta.url));
const fontPath = path.join(
  root,
  'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
);
const fontUrl = pathToFileURL(fontPath).href;
const output = path.join(root, 'docs/brand/social-preview.png');

const logo = readFileSync(path.join(root, 'docs/brand/logo.svg'), 'utf8');
const mark = logo
  .replace(/<svg[^>]*>/, '<svg width="190" height="190" viewBox="0 0 512 512" aria-hidden="true">')
  .replace(/<title>[\s\S]*?<\/title>/, '')
  .replace(/<desc>[\s\S]*?<\/desc>/, '');

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      @font-face {
        font-family: 'Geist';
        font-style: normal;
        font-weight: 100 900;
        src: url('${fontUrl}') format('woff2');
      }
      * { box-sizing: border-box; }
      html, body { margin: 0; width: 1200px; height: 630px; }
      body {
        background: #15181b;
        color: #e6e9ec;
        font-family: 'Geist', ui-sans-serif, system-ui, sans-serif;
        display: flex;
        align-items: center;
        gap: 64px;
        padding: 96px;
      }
      .text { display: flex; flex-direction: column; }
      h1 {
        margin: 0;
        font-size: 116px;
        line-height: 0.95;
        font-weight: 650;
        letter-spacing: -4px;
      }
      .tagline {
        margin: 28px 0 0;
        font-size: 42px;
        line-height: 1.2;
        color: #c9d0d7;
        letter-spacing: -0.8px;
      }
      .note {
        position: absolute;
        left: 96px;
        bottom: 72px;
        font-size: 26px;
        color: #9aa3ab;
        letter-spacing: 0.2px;
      }
      .rule {
        width: 84px;
        height: 6px;
        border-radius: 3px;
        background: #8fa9f3;
        margin-top: 34px;
      }
    </style>
  </head>
  <body>
    ${mark}
    <div class="text">
      <h1>Undertone</h1>
      <p class="tagline">Your music folder, playing everywhere.</p>
      <div class="rule"></div>
    </div>
    <p class="note">Self-hosted music player. No artwork. No subscription.</p>
  </body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: output, animations: 'disabled' });
await browser.close();

console.log(`Wrote ${path.relative(root, output)}`);
