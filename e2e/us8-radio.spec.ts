import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { type APIResponse, expect, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  goToSection,
  isMobile,
  openFullPlayer,
  openQueue,
  playerControls,
  playerTitle,
  queueTitles,
  waitForPlaying,
} from './helpers.ts';

/**
 * US8 acceptance scenarios 1–9 (spec.md): the station list, the directory
 * search with preview, add by URL (warn but save), edit/reorder/delete, live
 * playback with now-playing, keep-playing navigation, restore paused on
 * reopen, and the rule that stations never enter tracks, search or the queue.
 *
 * The radio directory and the audio stream are a local mock server on
 * 127.0.0.1:3298; the app is pointed at it by playwright.config.ts. Nothing
 * reaches the internet. The 390 × 844 / 1280 × 900 check pins the player bar
 * exactly as constitution VIII requires.
 */

const MOCK_PORT = 3298;
const BASE = `http://127.0.0.1:${MOCK_PORT}`;
const FIXTURE = fileURLToPath(new URL('../apps/api/src/test-support/fixtures/untagged.mp3', import.meta.url));
let mock: Server;

/**
 * A stream of whole MP3 frames from the fixture, repeated. Using complete
 * frames means the browser keeps decoding even though the loop restarts, while
 * the metadata block marks a valid Icecast-style boundary.
 */
function mp3AudioChunk(): { audio: Buffer; metaint: number } {
  const data = readFileSync(FIXTURE);
  const frames: Buffer[] = [];
  const bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const sampleRates = [44100, 48000, 32000];
  let offset = 0;
  while (offset < data.length - 4) {
    const byte1 = data[offset + 1] ?? 0;
    const byte2 = data[offset + 2] ?? 0;
    const version = (byte1 >> 3) & 0x03;
    const layer = (byte1 >> 1) & 0x03;
    if (
      data[offset] === 0xff &&
      (byte1 & 0xe0) === 0xe0 &&
      version === 3 && // MPEG 1
      layer === 1 // Layer III
    ) {
      const bitrate = bitrates[(byte2 >> 4) & 0x0f] ?? 0;
      const sampleRate = sampleRates[(byte2 >> 2) & 0x03] ?? 0;
      const padding = (byte2 >> 1) & 1;
      if (bitrate > 0 && sampleRate > 0) {
        const length = Math.floor((144 * bitrate * 1000) / sampleRate) + padding;
        frames.push(data.subarray(offset, offset + length));
        offset += length;
        continue;
      }
    }
    offset += 1;
  }
  if (frames.length === 0) throw new Error('No MP3 frames in the fixture');
  const selected: Buffer[] = [];
  let size = 0;
  for (const frame of frames) {
    selected.push(frame);
    size += frame.length;
    if (size >= 4096) break;
  }
  return { audio: Buffer.concat(selected), metaint: size };
}

function metadataBlock(title: string): Buffer {
  const text = `StreamTitle='${title}';`;
  const padded = Math.ceil(text.length / 16) * 16;
  const block = Buffer.alloc(1 + padded);
  block[0] = padded / 16;
  block.write(text, 1);
  return block;
}

function directoryBody() {
  return [
    {
      stationuuid: 'mock-jazz',
      name: 'Mock Jazz FM',
      url: `${BASE}/stream/jazz`,
      url_resolved: `${BASE}/stream/jazz`,
      country: 'Netherlands',
      tags: 'jazz, smooth',
      codec: 'MP3',
      bitrate: 192,
    },
    {
      stationuuid: 'mock-classical',
      name: 'Mock Classical',
      url: `${BASE}/stream/classical`,
      url_resolved: `${BASE}/stream/classical`,
      country: 'Austria',
      tags: 'classical',
      codec: 'AAC',
      bitrate: 128,
    },
  ];
}

async function startMockServer(): Promise<void> {
  const { audio, metaint } = mp3AudioChunk();

  mock = createServer((request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? '/', BASE);

    if (url.pathname.startsWith('/stream/')) {
      response.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'icy-metaint': String(metaint),
        'icy-name': 'Mock Radio',
        'Cache-Control': 'no-store',
      });
      let block = 0;
      const write = () => {
        if (response.writableEnded || response.destroyed) return;
        const title = block === 0 ? 'Mock Jazz Song' : 'Mock Jazz Song Two';
        response.write(Buffer.concat([audio, metadataBlock(title)]));
        block += 1;
      };
      write();
      const timer = setInterval(write, 300);
      request.on('close', () => clearInterval(timer));
      response.on('close', () => clearInterval(timer));
      return;
    }

    if (url.pathname === '/playlist.m3u') {
      response.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
      response.end(`#EXTM3U\n#EXTINF:-1,Mock Jazz\n${BASE}/stream/jazz\n`);
      return;
    }

    if (url.pathname === '/broken') {
      response.writeHead(503);
      response.end('unavailable');
      return;
    }

    if (url.pathname === '/json/stations/search') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(directoryBody()));
      return;
    }

    response.writeHead(404);
    response.end('not found');
  });

  await new Promise<void>((resolve) => mock.listen(MOCK_PORT, '127.0.0.1', resolve));
}

function stationRow(page: Page, name: string) {
  return page.locator('[data-testid="radio-station-row"]:visible').filter({ hasText: name }).first();
}

async function apiStations(page: Page) {
  const response = await page.request.get('/api/radio/stations');
  expect(response.ok()).toBe(true);
  return (await response.json()) as Array<{ id: number; name: string; url: string; position: number }>;
}

async function seedStation(
  page: Page,
  input: { name: string; url?: string; note?: string; check?: boolean },
): Promise<{ id: number; name: string }> {
  const response: APIResponse = await page.request.post('/api/radio/stations', {
    data: {
      name: input.name,
      url: input.url ?? `${BASE}/stream/jazz`,
      ...(input.note === undefined ? {} : { note: input.note }),
      check: input.check ?? false,
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: number; name: string };
}

async function clearStations(page: Page): Promise<void> {
  const stations = await apiStations(page);
  for (const station of stations) await page.request.delete(`/api/radio/stations/${station.id}`);
}

test.beforeAll(async () => {
  await startMockServer();
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => mock.close(() => resolve()));
});

test.beforeEach(async ({ page }) => {
  await clearStations(page);
});

test.describe('US8 radio', () => {
  test('finds a station in the directory, previews it and adds it with one action', async ({ page }) => {
    await page.goto('/radio');
    await expect(page.getByTestId('radio-empty')).toBeVisible();

    await page.getByRole('button', { name: 'Find station' }).first().click();
    const dialog = page.getByTestId('find-station-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Search stations' }).fill('jazz');
    await expect(dialog.getByTestId('directory-result')).toHaveCount(2);
    await expect(dialog.getByTestId('directory-result').first()).toContainText('Mock Jazz FM');
    await expect(dialog.getByTestId('directory-result').first()).toContainText(
      'jazz, smooth · Netherlands · MP3 192k',
    );

    // Preview plays the stream without saving a station (US8#2).
    await dialog.getByRole('button', { name: 'Preview Mock Jazz FM' }).click();
    await waitForPlaying(page);
    await expect(playerTitle(page)).toHaveText('Mock Jazz FM', { timeout: 15_000 });
    expect((await audioState(page))?.src).toContain('/api/radio/preview/stream');

    await dialog.getByRole('button', { name: 'Add Mock Jazz FM' }).click();
    await expect(dialog).toBeHidden();

    await expect(stationRow(page, 'Mock Jazz FM')).toBeVisible();
    await expect(stationRow(page, 'Mock Jazz FM')).toContainText('jazz, smooth · Netherlands · MP3 192k');
    const stations = await apiStations(page);
    expect(stations).toHaveLength(1);
    expect(stations[0]?.name).toBe('Mock Jazz FM');
  });

  test('adds by URL, warns when the check fails, and still saves', async ({ page }) => {
    await page.goto('/radio');

    await page.getByRole('button', { name: 'Add by URL' }).first().click();
    const dialog = page.getByTestId('add-by-url-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Broken FM');
    await dialog.getByRole('textbox', { name: 'Stream URL' }).fill(`${BASE}/broken`);
    await dialog.getByRole('textbox', { name: 'Note' }).fill('From a friend');

    await dialog.getByRole('button', { name: 'Test stream' }).click();
    const warning = dialog.getByTestId('stream-check-result');
    await expect(warning).toContainText(/failed|503/i);

    await dialog.getByRole('button', { name: 'Save station' }).click();
    await expect(dialog).toBeHidden();
    await expect(stationRow(page, 'Broken FM')).toBeVisible();
    await expect(stationRow(page, 'Broken FM')).toContainText('From a friend');

    const stations = await apiStations(page);
    expect(stations).toHaveLength(1);
    expect(stations[0]?.url).toBe(`${BASE}/broken`);
  });

  test('resolves a .m3u URL when adding by URL', async ({ page }) => {
    await page.goto('/radio');
    await page.getByRole('button', { name: 'Add by URL' }).first().click();
    const dialog = page.getByTestId('add-by-url-dialog');
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Playlist FM');
    await dialog.getByRole('textbox', { name: 'Stream URL' }).fill(`${BASE}/playlist.m3u`);

    await dialog.getByRole('button', { name: 'Test stream' }).click();
    await expect(dialog.getByTestId('stream-check-result')).toContainText(/reachable|resolved/i);

    await dialog.getByRole('button', { name: 'Save station' }).click();
    await expect(dialog).toBeHidden();
    await expect(stationRow(page, 'Playlist FM')).toBeVisible();

    const stations = await apiStations(page);
    expect(stations[0]?.url).toBe(`${BASE}/stream/jazz`);
  });

  test('reorders, edits and deletes stations with confirmation', async ({ page }, testInfo) => {
    await seedStation(page, { name: 'Night Owl Jazz' });
    await seedStation(page, { name: 'Classic Evenings', url: `${BASE}/stream/classical` });

    await page.goto('/radio');
    expect((await apiStations(page)).map((station) => station.name)).toEqual([
      'Night Owl Jazz',
      'Classic Evenings',
    ]);

    // Every viewport has a non-drag way to reorder (ux.md §3).
    await page.getByRole('button', { name: 'Move Night Owl Jazz down' }).click();
    await expect
      .poll(async () => (await apiStations(page)).map((station) => station.name))
      .toEqual(['Classic Evenings', 'Night Owl Jazz']);

    if (testInfo.project.name === 'desktop') {
      // Desktop drag reorder: move the first row below the second.
      const rows = page.locator('[data-testid="radio-station-row"]:visible');
      await rows.nth(0).dragTo(rows.nth(1));
      await expect
        .poll(async () => (await apiStations(page)).map((station) => station.name))
        .toEqual(['Night Owl Jazz', 'Classic Evenings']);
    }

    // Edit name, URL and note.
    await page.getByRole('button', { name: 'Edit Night Owl Jazz' }).click();
    const edit = page.getByTestId('station-edit-dialog');
    await expect(edit).toBeVisible();
    await edit.getByRole('textbox', { name: 'Name' }).fill('Night Owl Jazz Club');
    await edit.getByRole('textbox', { name: 'Note' }).fill('Weeknights');
    await edit.getByRole('button', { name: 'Save station' }).click();
    await expect(edit).toBeHidden();
    await expect(stationRow(page, 'Night Owl Jazz Club')).toContainText('Weeknights');
    expect((await apiStations(page)).find((station) => station.name === 'Night Owl Jazz Club')).toBeTruthy();

    // Delete states exactly what is affected and is permanent.
    await page.getByRole('button', { name: 'Delete Classic Evenings' }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('Delete station “Classic Evenings”?');
    await expect(confirm).toContainText('cannot be undone');
    await confirm.getByRole('button', { name: 'Delete station' }).click();
    await expect(confirm).toBeHidden();
    await expect(stationRow(page, 'Classic Evenings')).toHaveCount(0);
    expect((await apiStations(page)).map((station) => station.name)).toEqual(['Night Owl Jazz Club']);
  });

  test('plays a station live: LIVE state, no seek/shuffle/repeat and now playing', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    const station = await seedStation(page, { name: 'Night Owl Jazz' });

    await page.goto('/radio');
    await page.getByRole('button', { name: 'Play Night Owl Jazz' }).click();
    await waitForPlaying(page, { timeout: 20_000 });

    await expect(page.locator('[data-testid="live-indicator"]:visible').first()).toBeVisible();
    await expect(playerTitle(page)).toHaveText('Night Owl Jazz');
    expect((await audioState(page))?.src).toContain(`/api/radio/stations/${station.id}/stream`);

    await expect(page.locator('[data-testid="live-now-playing"]:visible').first()).toContainText(
      'Mock Jazz Song',
      { timeout: 20_000 },
    );

    const controls = playerControls(page, mobile);
    if (mobile) await openFullPlayer(page, mobile);
    const surface = mobile ? page.getByTestId('player-sheet') : controls;
    await expect(surface.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
    await expect(surface.getByRole('button', { name: 'Shuffle off' })).toBeDisabled();
    await expect(surface.getByRole('button', { name: 'Repeat off' })).toBeDisabled();
    expect(await surface.getByRole('slider', { name: 'Seek' }).count()).toBe(0);
    await expect(surface.getByTestId('live-elapsed')).toBeVisible();

    // Stations never enter the queue (FR-082, US8#9).
    await openQueue(page, mobile);
    expect(await queueTitles(page)).toEqual([]);

    // Navigation never interrupts the live stream.
    for (const section of ['files', 'library', 'playlists', 'history', 'settings', 'radio'] as const) {
      await goToSection(page, section, mobile);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Night Owl Jazz');
      expect((await audioState(page))?.paused).toBe(false);
    }
    const before = await audioPosition(page);
    await expect
      .poll(async () => (await audioPosition(page)) - before, { timeout: 5_000 })
      .toBeGreaterThan(0.5);
  });

  test('restores the station paused on reopen and rejoins live on play', async ({ page }) => {
    const station = await seedStation(page, { name: 'Night Owl Jazz' });
    await page.goto('/radio');
    await page.getByRole('button', { name: 'Play Night Owl Jazz' }).click();
    await waitForPlaying(page, { timeout: 20_000 });
    await page.waitForTimeout(1_200);

    await page.reload();
    await expect(playerTitle(page)).toHaveText('Night Owl Jazz', { timeout: 15_000 });
    await expect(page.locator('[data-testid="live-indicator"]:visible').first()).toBeVisible();
    expect((await audioState(page))?.paused).toBe(true);
    // Restore is paused by contract: no audio request until the owner asks.
    expect((await audioState(page))?.src ?? '').toBe('');

    await page.getByTestId('player-bar').getByRole('button', { name: 'Play', exact: true }).click();
    await waitForPlaying(page, { timeout: 20_000 });
    expect((await audioState(page))?.src).toContain(`/api/radio/stations/${station.id}/stream`);
  });

  test('keeps stations out of track search', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await seedStation(page, { name: 'Night Owl Jazz' });
    await page.goto('/library');
    const input = page.getByTestId('search-input');
    if (mobile && !(await input.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: 'Search', exact: true }).click();
    }
    await input.fill('Night Owl Jazz');
    await expect(page.getByTestId('search-empty')).toBeVisible();
    await expect(page.getByTestId('search-result').filter({ hasText: 'Night Owl Jazz' })).toHaveCount(0);
  });

  test('keeps the player bar visible and the stream alive at 390 × 844 and 1280 × 900', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'The explicit viewport check runs once.');
    await seedStation(page, { name: 'Night Owl Jazz' });

    for (const viewport of [
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 900, mobile: false },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/radio');
      await page.getByRole('button', { name: 'Play Night Owl Jazz' }).click();
      await waitForPlaying(page, { timeout: 20_000 });
      await expect(page.locator('[data-testid="live-indicator"]:visible').first()).toBeVisible();

      for (const section of ['files', 'library', 'playlists', 'history', 'settings'] as const) {
        await goToSection(page, section, viewport.mobile);
        const bar = await page.getByTestId('player-bar').boundingBox();
        expect(bar).not.toBeNull();
        expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(viewport.height + 1);
        await expect(playerTitle(page)).toHaveText('Night Owl Jazz');
      }

      const before = await audioPosition(page);
      await expect
        .poll(async () => (await audioPosition(page)) - before, { timeout: 5_000 })
        .toBeGreaterThan(0.5);
      expect((await audioState(page))?.paused).toBe(false);
    }
  });
});
