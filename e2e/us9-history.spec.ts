import { expect, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  goToSection,
  isMobile,
  openQueue,
  playerTitle,
  playTrack,
  queueTitles,
  waitForPlaying,
  writeToneWav,
} from './helpers.ts';

/**
 * US9 acceptance scenarios 1–5 (spec.md): a play is recorded after 30 s or
 * half the track, radio sessions are recorded, History lists everything
 * newest first grouped by day with search and a device filter, entries can be
 * played/queued/added to a playlist, play count and last played are sortable
 * library columns, and the owner can clear all or a date range (with
 * confirmation) and switch recording off in Settings.
 *
 * Nothing here reaches the internet: plays are real local audio and the rest
 * of the fixture history is seeded through the same API the recorder uses.
 * One extra test pins the always-visible player bar at 390 × 844 and
 * 1280 × 900 while the history screens are open (constitution VIII).
 */

const SHORT_PATH = 'Play log/Short One.wav';
const SHORT_TITLE = 'Short One';
const LONG_TITLE = 'Tone 01';

type HistoryPage = {
  data: Array<{
    id: number;
    kind: 'track' | 'radio';
    trackId: number | null;
    stationId: number | null;
    deviceName: string;
    startedAt: string;
    durationSeconds: number | null;
    track: { id: number; title: string } | null;
    station: { id: number; name: string } | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

function utcDay(offsetDays: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function at(offsetDays: number, hour = 9): string {
  return `${utcDay(offsetDays)}T${String(hour).padStart(2, '0')}:00:00.000Z`;
}

async function resetHistory(page: Page): Promise<void> {
  const cleared = await page.request.delete('/api/history');
  expect(cleared.status()).toBe(204);
  const enabled = await page.request.patch('/api/settings', { data: { historyEnabled: true } });
  expect(enabled.ok()).toBe(true);
}

async function historyPage(page: Page, query = ''): Promise<HistoryPage> {
  const response = await page.request.get(`/api/history?pageSize=100${query}`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as HistoryPage;
}

async function trackAt(page: Page, path: string): Promise<{ id: number; title: string }> {
  const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  const response = await page.request.get(`/api/tracks?folder=${encodeURIComponent(folder)}&pageSize=100`);
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { data: Array<{ id: number; title: string; path: string }> };
  const track = body.data.find((entry) => entry.path === path);
  if (!track) throw new Error(`expected an indexed track at ${path}`);
  return track;
}

/** Writes a 4 s tone (2 s threshold) and waits for the watcher/rescan. */
async function ensureShortTrack(page: Page): Promise<{ id: number; title: string }> {
  writeToneWav(SHORT_PATH, 4, 300);
  await page.request.post('/api/settings/rescan');
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/tracks?q=Short%20One&pageSize=100');
        const body = (await response.json()) as { data: Array<{ title: string }> };
        return body.data.some((track) => track.title === SHORT_TITLE);
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return trackAt(page, SHORT_PATH);
}

async function seedTrackPlay(
  page: Page,
  trackId: number,
  deviceName: string,
  startedAt: string,
): Promise<void> {
  const response = await page.request.post('/api/history', {
    data: { kind: 'track', trackId, deviceName, startedAt },
  });
  expect(response.status()).toBe(201);
}

async function seedStation(page: Page, name: string): Promise<number> {
  const response = await page.request.post('/api/radio/stations', {
    data: { name, url: 'http://radio.test/stream.mp3', check: false },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: number }).id;
}

async function seedRadioSession(
  page: Page,
  stationId: number,
  deviceName: string,
  startedAt: string,
): Promise<void> {
  const response = await page.request.post('/api/history', {
    data: { kind: 'radio', stationId, deviceName, startedAt, durationSeconds: 1_860 },
  });
  expect(response.status()).toBe(201);
}

function historyRows(page: Page) {
  return page.locator('[data-testid="history-row"]:visible');
}

test.beforeEach(async ({ page }) => {
  await resetHistory(page);
});

test.afterEach(async ({ page }) => {
  await page.request.patch('/api/settings', { data: { historyEnabled: true } });
});

test.describe('US9 playback history', () => {
  test('records a play after the threshold, groups it by day and can replay, queue and add it', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    const track = await ensureShortTrack(page);

    await page.goto('/files/Play%20log');
    await playTrack(page, SHORT_TITLE, mobile);
    await waitForPlaying(page);

    // Acceptance 1: half of this 4 s track (2 s) is the threshold.
    await expect.poll(async () => (await historyPage(page)).total, { timeout: 20_000 }).toBeGreaterThan(0);
    const recorded = (await historyPage(page)).data[0];
    if (!recorded) throw new Error('expected the play to be recorded');
    expect(recorded).toMatchObject({ kind: 'track', trackId: track.id });
    expect(recorded.deviceName.length).toBeGreaterThan(0);
    expect(recorded.durationSeconds).toBeNull();

    // Acceptance 3: newest first, grouped by day, with the device name.
    await goToSection(page, 'history', mobile);
    await expect(page.getByTestId('history-day').first()).toContainText(/Today|Yesterday/);
    const row = historyRows(page).filter({ hasText: SHORT_TITLE }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText(recorded.deviceName);

    // The player bar is still playing after navigating (constitution VIII).
    expect((await audioState(page))?.paused).toBe(false);
    await expect(page.getByTestId('player-bar')).toBeVisible();

    // Replay the entry: it plays and queues the rest of the displayed list.
    await row.getByRole('button', { name: `Play ${SHORT_TITLE}` }).click();
    await expect(playerTitle(page)).toHaveText(SHORT_TITLE);
    await waitForPlaying(page);

    // Add to a playlist from a history entry.
    await row.getByRole('button', { name: `Add ${SHORT_TITLE} to a playlist` }).click();
    const addDialog = page.getByRole('dialog', { name: 'Add to playlist' });
    await expect(addDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(addDialog).toBeHidden();

    // Queue a history entry.
    await row.getByRole('button', { name: `Queue ${SHORT_TITLE}` }).click();
    await openQueue(page, mobile);
    expect(await queueTitles(page)).toContain(SHORT_TITLE);

    // Acceptance 4: play count / last played stay sortable columns.
    const counted = await page.request.get('/api/tracks?sortBy=playCount&sortDir=desc&pageSize=100');
    expect(counted.ok()).toBe(true);
    const counts = ((await counted.json()) as { data: Array<{ id: number; playCount: number }> }).data;
    expect(counts.find((entry) => entry.id === track.id)?.playCount).toBeGreaterThan(0);
    expect(counts.map((entry) => entry.playCount)).toEqual(
      [...counts.map((entry) => entry.playCount)].sort((a, b) => b - a),
    );
    const properties = await page.request.get(`/api/tracks/${track.id}`);
    expect(properties.ok()).toBe(true);
    const body = (await properties.json()) as { track: { lastPlayedAt: string | null } };
    expect(body.track.lastPlayedAt).not.toBeNull();
  });

  test('filters by device and searches tracks and stations', async ({ page }) => {
    const track = await ensureShortTrack(page);
    const stationId = await seedStation(page, 'Night Owl Jazz');
    await seedTrackPlay(page, track.id, 'Phone (Android)', at(0, 8));
    await seedTrackPlay(page, track.id, 'Work desktop', at(0, 7));
    await seedRadioSession(page, stationId, 'Work desktop', at(0, 6));

    await page.goto('/history');
    await expect(page.getByTestId('history-day').first()).toBeVisible();
    await expect(historyRows(page)).toHaveCount(3);

    // Newest first: the station session (06:00Z) is last, so the phone is first.
    await expect(historyRows(page).first()).toContainText('Phone (Android)');

    // Device filter.
    await page.getByLabel('Device').selectOption('Phone (Android)');
    await expect(historyRows(page)).toHaveCount(1);
    await expect(historyRows(page).first()).toContainText('Phone (Android)');
    await page.getByLabel('Device').selectOption('');
    await expect(historyRows(page)).toHaveCount(3);

    // Search by station name, and by track metadata.
    const search = page.getByLabel('Search history');
    await search.fill('Night Owl');
    await expect(historyRows(page)).toHaveCount(1);
    await expect(historyRows(page).first()).toContainText('Night Owl Jazz');
    await expect(historyRows(page).first()).toContainText('Radio');

    // A radio entry replays its station (stations are never queued as tracks).
    await historyRows(page).first().getByRole('button', { name: 'Play Night Owl Jazz' }).click();
    await expect(playerTitle(page)).toHaveText('Night Owl Jazz');

    await search.fill('Short One');
    await expect(historyRows(page)).toHaveCount(2);
    await expect(historyRows(page).first()).toContainText(SHORT_TITLE);

    await search.fill('nothing like this');
    await expect(page.getByTestId('history-empty')).toBeVisible();
  });

  test('clears all history or a date range with confirmation and exact counts', async ({ page }) => {
    const track = await ensureShortTrack(page);
    await seedTrackPlay(page, track.id, 'Work desktop', at(0, 9));
    await seedTrackPlay(page, track.id, 'Work desktop', at(-1, 9));
    await seedTrackPlay(page, track.id, 'Work desktop', at(-5, 9));

    await page.goto('/history');
    await expect(historyRows(page)).toHaveCount(3);

    await page.getByRole('button', { name: 'Clear…' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('3 plays');
    await expect(dialog).toContainText('cannot be undone');
    await dialog.getByRole('button', { name: 'Clear history' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('history-empty')).toBeVisible();
    expect((await historyPage(page)).total).toBe(0);

    // A date range only deletes the entries inside it, with its exact count.
    await seedTrackPlay(page, track.id, 'Work desktop', at(0, 9));
    await seedTrackPlay(page, track.id, 'Work desktop', at(-1, 9));
    await seedTrackPlay(page, track.id, 'Work desktop', at(-5, 9));
    await page.reload();
    await expect(historyRows(page)).toHaveCount(3);

    await page.getByRole('button', { name: 'Clear…' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('A date range').check();
    await dialog.getByLabel('From', { exact: true }).fill(utcDay(-1));
    await dialog.getByLabel('To', { exact: true }).fill(utcDay(-1));
    await expect(dialog).toContainText('1 play');
    await dialog.getByRole('button', { name: 'Clear history' }).click();
    await expect(dialog).toBeHidden();

    const remaining = await historyPage(page);
    expect(remaining.total).toBe(2);
    expect(remaining.data.some((entry) => entry.startedAt.startsWith(utcDay(-1)))).toBe(false);
  });

  test('records nothing while history recording is switched off in Settings', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await ensureShortTrack(page);
    await page.goto('/settings');

    const toggle = page.getByRole('checkbox', { name: 'Record playback history' });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect
      .poll(async () => {
        const response = await page.request.get('/api/settings');
        return ((await response.json()) as { historyEnabled: boolean }).historyEnabled;
      })
      .toBe(false);

    await page.goto('/files/Play%20log');
    await playTrack(page, SHORT_TITLE, mobile);
    await waitForPlaying(page);
    await page.waitForTimeout(3_500);

    // Past the threshold, but recording is off server-side and client-side.
    expect((await historyPage(page)).total).toBe(0);
    await goToSection(page, 'history', mobile);
    await expect(page.getByTestId('history-empty')).toBeVisible();
  });

  test('keeps the player bar visible and playing on History and Settings at 390 × 844 and 1280 × 900', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'The explicit viewport check runs once.');
    await ensureShortTrack(page);

    for (const viewport of [
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 900, mobile: false },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/files/Long');
      await playTrack(page, LONG_TITLE, viewport.mobile);
      await waitForPlaying(page);

      for (const section of ['files', 'history', 'settings'] as const) {
        await goToSection(page, section, viewport.mobile);
        await expect(page.getByTestId('player-bar')).toBeVisible();
        await expect(playerTitle(page)).toHaveText(LONG_TITLE);
        expect((await audioState(page))?.paused).toBe(false);
        const before = await audioPosition(page);
        await expect
          .poll(async () => (await audioPosition(page)) - before, { timeout: 5_000 })
          .toBeGreaterThan(0.5);
      }

      // The Clear-history dialog stops above the bar, so playback stays usable.
      await goToSection(page, 'history', viewport.mobile);
      await page.getByRole('button', { name: 'Clear…' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expect(page.getByTestId('player-bar')).toBeVisible();
      expect((await audioState(page))?.paused).toBe(false);
      await page.keyboard.press('Escape');
    }
  });
});
