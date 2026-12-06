import { createServer, type Server, type ServerResponse } from 'node:http';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  audioState,
  goToSection,
  isMobile,
  longPress,
  playerTitle,
  playTrack,
  trackRow,
  waitForPlaying,
} from './helpers.ts';

/**
 * US7 acceptance scenarios 1–9 (spec.md): Properties with provenance, manual
 * edits, reset, reviewable lookups, on-demand AI, bulk edit and bulk lookup.
 *
 * External services are mocked: a local HTTP server on 127.0.0.1:3299 answers
 * the MusicBrainz and OpenAI-compatible requests (the app is pointed at it by
 * playwright.config.ts / Settings). Nothing reaches the internet.
 */

const MOCK_PORT = 3299;
let mock: Server;

function json(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify(body));
}

function musicBrainzBody() {
  return {
    recordings: [
      {
        title: 'Mock Lookup Title',
        'artist-credit': [{ name: 'Mock Lookup Artist' }],
        releases: [
          {
            title: 'Mock Lookup Album',
            date: '1994-06-01',
            'artist-credit': [{ name: 'Mock Lookup Artist' }],
            media: [{ position: 1, track: [{ number: '4' }] }],
          },
        ],
        tags: [{ name: 'jazz' }],
      },
    ],
  };
}

test.beforeAll(async () => {
  mock = createServer((request, response) => {
    const url = new URL(request.url ?? '/', `http://127.0.0.1:${MOCK_PORT}`);

    if (request.method === 'GET' && url.pathname.startsWith('/ws/2/recording')) {
      json(response, 200, musicBrainzBody());
      return;
    }

    if (request.method === 'POST' && url.pathname === '/v1/chat/completions') {
      let raw = '';
      request.on('data', (chunk) => {
        raw += String(chunk);
      });
      request.on('end', () => {
        if (raw.includes('make-this-fail')) {
          json(response, 500, { error: 'mock failure' });
          return;
        }
        json(response, 200, {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  fields: { title: 'Mock AI Title', artist: 'Mock AI Artist', album: 'Mock AI Album' },
                  explanation: 'The hint identifies the 1994 live recording.',
                }),
              },
            },
          ],
        });
      });
      return;
    }

    json(response, 404, { error: 'not found' });
  });
  await new Promise<void>((resolve, reject) => {
    mock.once('error', reject);
    mock.listen(MOCK_PORT, '127.0.0.1', resolve);
  });
});

test.afterAll(async () => {
  mock.closeAllConnections();
  await new Promise<void>((resolve) => mock.close(() => resolve()));
});

/**
 * The three Playwright projects share one server and database, and the other
 * suites rely on the fixture tracks' original names/tags. Every US7 test
 * therefore removes the overrides it created (never touching the files) and
 * leaves AI settings unconfigured.
 */
test.afterEach(async ({ page }) => {
  const resetByName = async (folder: string, name: string) => {
    const found = (await apiTracks(page, folder)).find((track) => track.name === name);
    if (found) await resetTrack(page, found.id);
  };
  for (const name of ['Song 01.wav', 'Song 02.wav', 'Song 03.wav']) {
    await resetByName('Rock/1990s', name);
  }
  for (let index = 1; index <= 6; index++) {
    await resetByName('Big/Hundred', `zz Track ${String(index).padStart(3, '0')}.ogg`);
  }
  await clearAiSettings(page);
});

type ApiTrack = { id: number; name: string; title: string };

async function apiTracks(page: Page, folder: string): Promise<ApiTrack[]> {
  const response = await page.request.get(`/api/tracks?folder=${encodeURIComponent(folder)}&pageSize=100`);
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { data: ApiTrack[] }).data;
}

async function trackId(page: Page, folder: string, name: string): Promise<number> {
  const found = (await apiTracks(page, folder)).find((track) => track.name === name);
  expect(found).toBeDefined();
  return found?.id as number;
}

async function setFields(page: Page, id: number, fields: Record<string, string | null>): Promise<void> {
  const response = await page.request.patch(`/api/tracks/${id}`, { data: { fields } });
  expect(response.ok()).toBe(true);
}

const ALL_FIELDS = [
  'title',
  'artist',
  'album',
  'albumArtist',
  'trackNo',
  'discNo',
  'year',
  'genre',
  'composer',
  'comment',
] as const;

/** Every project runs against the same server/DB, so tests reset what they touch. */
async function resetTrack(page: Page, id: number): Promise<void> {
  const fields = Object.fromEntries(ALL_FIELDS.map((field) => [field, null]));
  await setFields(page, id, fields);
}

async function fieldOf(page: Page, id: number, field: string) {
  const response = await page.request.get(`/api/tracks/${id}`);
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { fields: { field: string; value: string; source: string }[] };
  return body.fields.find((entry) => entry.field === field);
}

function propertiesDialog(page: Page): Locator {
  return page.getByTestId('properties-dialog');
}

async function openContextMenu(page: Page, target: Locator, mobile: boolean, item: string) {
  if (mobile) await longPress(page, target);
  else await target.click({ button: 'right' });
  await page.getByTestId('context-menu').getByRole('menuitem', { name: item, exact: true }).click();
}

async function openPropertiesFromList(
  page: Page,
  folder: string,
  title: string,
  mobile: boolean,
): Promise<Locator> {
  await page.goto(`/files/${folder}`);
  await openContextMenu(page, trackRow(page, title), mobile, 'Properties');
  const dialog = propertiesDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

async function clearAiSettings(page: Page): Promise<void> {
  const response = await page.request.patch('/api/settings', {
    data: { ai: { baseUrl: '', model: '', apiKey: null } },
  });
  expect(response.ok()).toBe(true);
}

async function configureAi(page: Page): Promise<void> {
  const response = await page.request.patch('/api/settings', {
    data: {
      ai: { baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, model: 'mock-model', apiKey: 'sk-mock-1234' },
    },
  });
  expect(response.ok()).toBe(true);
}

test.describe('US7 metadata', () => {
  test('shows metadata and read-only file information with field sources', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await resetTrack(page, await trackId(page, 'Rock/1990s', 'Song 01.wav'));
    const dialog = await openPropertiesFromList(page, 'Rock/1990s', 'Song 01', mobile);

    await expect(dialog.getByTestId('properties-metadata')).toBeVisible();
    await expect(dialog.getByTestId('metadata-field-title')).toHaveValue('Song 01');
    await expect(dialog.getByTestId('source-title')).toHaveText('Tag');
    await expect(dialog.getByTestId('source-artist')).toHaveText('Tag');
    await expect(dialog.getByTestId('properties-file')).toContainText('Rock/1990s/Song 01.wav');
    await expect(dialog.getByTestId('properties-file')).toContainText('Format');
    await expect(dialog.getByTestId('properties-file')).toContainText('wav');
    await expect(dialog.getByTestId('properties-file')).toContainText('Duration');
  });

  test('saves edits in the app, marks them Manual and keeps them after reload', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await resetTrack(page, await trackId(page, 'Rock/1990s', 'Song 02.wav'));
    let dialog = await openPropertiesFromList(page, 'Rock/1990s', 'Song 02', mobile);

    await dialog.getByTestId('metadata-field-title').fill('Song 02 Renamed');
    await dialog.getByTestId('metadata-field-artist').fill('Manual Artist');
    await dialog.getByTestId('save-properties').click();
    await expect(dialog).toBeHidden();

    await expect
      .poll(async () => (await page.request.get('/api/tracks?q=Manual%20Artist&pageSize=10')).ok())
      .toBe(true);

    await page.reload();
    dialog = await openPropertiesFromList(page, 'Rock/1990s', 'Song 02 Renamed', mobile);
    await expect(dialog.getByTestId('metadata-field-title')).toHaveValue('Song 02 Renamed');
    await expect(dialog.getByTestId('metadata-field-artist')).toHaveValue('Manual Artist');
    await expect(dialog.getByTestId('source-title')).toHaveText('Manual');
    await expect(dialog.getByTestId('source-artist')).toHaveText('Manual');

    // Reset restores the file's own values (the file was never modified).
    await dialog.getByTestId('reset-to-file-tags').click();
    await expect(dialog.getByTestId('metadata-field-title')).toHaveValue('Song 02');
    await expect(dialog.getByTestId('source-title')).toHaveText('Tag');
  });

  test('reviews a lookup before accepting it, then stores it with Lookup provenance', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await resetTrack(page, await trackId(page, 'Rock/1990s', 'Song 01.wav'));
    const dialog = await openPropertiesFromList(page, 'Rock/1990s', 'Song 01', mobile);

    await dialog.getByTestId('lookup-button').click();
    await expect(dialog.getByTestId('review-panel')).toBeVisible();
    await expect(dialog.getByTestId('review-artist')).toContainText('Mock Lookup Artist');
    await expect(dialog.getByTestId('review-album')).toContainText('Mock Lookup Album');

    // Nothing is saved yet.
    const before = await fieldOf(page, await trackId(page, 'Rock/1990s', 'Song 01.wav'), 'artist');
    expect(before?.value ?? '').not.toBe('Mock Lookup Artist');

    await dialog.getByTestId('accept-all').click();
    await expect(dialog.getByTestId('review-panel')).toBeHidden();
    await expect(dialog.getByTestId('metadata-field-artist')).toHaveValue('Mock Lookup Artist');
    await expect(dialog.getByTestId('metadata-field-album')).toHaveValue('Mock Lookup Album');
    await expect(dialog.getByTestId('source-artist')).toHaveText('Lookup');
  });

  test('disables Ask AI with a Settings link until configured, then reviews the AI answer', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await resetTrack(page, await trackId(page, 'Rock/1990s', 'Song 03.wav'));
    await clearAiSettings(page);
    let dialog = await openPropertiesFromList(page, 'Rock/1990s', 'Song 03', mobile);

    const askAi = dialog.getByTestId('ask-ai-button');
    await expect(askAi).toBeDisabled();
    await expect(dialog.getByRole('link', { name: 'Configure in Settings' })).toBeVisible();

    await configureAi(page);
    await page.reload();
    dialog = await openPropertiesFromList(page, 'Rock/1990s', 'Song 03', mobile);
    await expect(dialog.getByTestId('ask-ai-button')).toBeEnabled();

    await dialog.getByTestId('ask-ai-button').click();
    await dialog.getByTestId('ask-ai-hint').fill('the 1994 Paris live version');
    await dialog.getByTestId('ask-ai-submit').click();
    await expect(dialog.getByTestId('review-panel')).toBeVisible();
    await expect(dialog.getByTestId('ai-explanation')).toContainText('1994 live recording');
    await expect(dialog.getByTestId('review-title')).toContainText('Mock AI Title');

    // Discard changes nothing.
    await dialog.getByTestId('discard-proposal').click();
    await expect(dialog.getByTestId('metadata-field-title')).toHaveValue('Song 03');

    // A failing AI call shows a clear message and leaves values alone.
    await dialog.getByTestId('ask-ai-button').click();
    await dialog.getByTestId('ask-ai-hint').fill('make-this-fail');
    await dialog.getByTestId('ask-ai-submit').click();
    await expect(dialog.getByTestId('metadata-error')).toBeVisible();
    await expect(dialog.getByTestId('metadata-field-title')).toHaveValue('Song 03');

    // The form stays open after a failure so the owner can retry.
    await dialog.getByTestId('ask-ai-hint').fill('the 1994 Paris live version');
    await dialog.getByTestId('ask-ai-submit').click();
    await dialog.getByTestId('accept-all').click();
    await expect(dialog.getByTestId('metadata-field-artist')).toHaveValue('Mock AI Artist');
    await expect(dialog.getByTestId('source-artist')).toHaveText('AI');
  });

  test('bulk-edits shared fields with Mixed placeholders and reviews a bulk lookup', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    const firstId = await trackId(page, 'Big/Hundred', 'zz Track 001.ogg');
    const secondId = await trackId(page, 'Big/Hundred', 'zz Track 002.ogg');
    await resetTrack(page, firstId);
    await resetTrack(page, secondId);
    await setFields(page, firstId, { album: 'First Album' });
    await setFields(page, secondId, { album: 'Second Album' });

    await page.goto('/files/Big/Hundred');
    if (mobile) {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await trackRow(page, 'zz Track 001').click();
      await trackRow(page, 'zz Track 002').click();
    } else {
      await trackRow(page, 'zz Track 001').click();
      await trackRow(page, 'zz Track 002').click({ modifiers: ['Control'] });
    }
    await openContextMenu(page, trackRow(page, 'zz Track 001'), mobile, 'Properties');
    let dialog = propertiesDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('metadata-field-album')).toHaveValue('');
    await expect(dialog.getByTestId('metadata-field-album')).toHaveAttribute('placeholder', 'Mixed');

    await dialog.getByTestId('metadata-field-album').fill('Shared Album');
    await dialog.getByTestId('save-properties').click();
    await expect(dialog).toBeHidden();
    for (const id of [firstId, secondId]) {
      await expect.poll(async () => (await fieldOf(page, id, 'album'))?.value).toBe('Shared Album');
      expect((await fieldOf(page, id, 'album'))?.source).toBe('manual');
    }

    // Bulk lookup: review per track, then accept all.
    await page.goto('/files/Big/Hundred');
    if (mobile) {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await trackRow(page, 'zz Track 001').click();
      await trackRow(page, 'zz Track 002').click();
    } else {
      await trackRow(page, 'zz Track 001').click();
      await trackRow(page, 'zz Track 002').click({ modifiers: ['Control'] });
    }
    await openContextMenu(page, trackRow(page, 'zz Track 001'), mobile, 'Properties');
    dialog = propertiesDialog(page);
    await dialog.getByTestId('bulk-lookup').click();
    await expect(dialog.getByTestId('bulk-review')).toBeVisible();
    await expect(dialog.getByTestId(`bulk-review-${firstId}`)).toContainText('Mock Lookup Artist');
    await expect(dialog.getByTestId(`bulk-review-${secondId}`)).toContainText('Mock Lookup Artist');

    await dialog.getByTestId('bulk-accept-all').click();
    for (const id of [firstId, secondId]) {
      await expect.poll(async () => (await fieldOf(page, id, 'artist'))?.value).toBe('Mock Lookup Artist');
      expect((await fieldOf(page, id, 'artist'))?.source).toBe('lookup');
    }
  });

  test('player bar keeps playing on every screen this story touches', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', mobile);
    await waitForPlaying(page);

    await openContextMenu(page, trackRow(page, 'Tone 02'), mobile, 'Properties');
    const bar = page.getByTestId('player-bar');
    await expect(bar).toBeVisible();
    await expect.poll(async () => (await audioState(page))?.paused).toBe(false);
    await expect(playerTitle(page)).toBeVisible();
    let dialogBox = await propertiesDialog(page).boundingBox();
    let barBox = await bar.boundingBox();
    expect((dialogBox?.y ?? 0) + (dialogBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);
    await page.getByLabel('Close properties').click();

    for (const section of ['library', 'settings'] as const) {
      await goToSection(page, section, mobile);
      await expect(bar).toBeVisible();
      expect((await audioState(page))?.paused).toBe(false);
      await expect(playerTitle(page)).toBeVisible();
    }

    await goToSection(page, 'library', mobile);
    await page
      .getByRole('button', { name: /^Actions for / })
      .last()
      .click();
    await page.getByRole('menuitem', { name: 'Properties', exact: true }).click();
    await expect(propertiesDialog(page)).toBeVisible();
    dialogBox = await propertiesDialog(page).boundingBox();
    barBox = await bar.boundingBox();
    expect((dialogBox?.y ?? 0) + (dialogBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);
    expect((await audioState(page))?.paused).toBe(false);
  });

  test.describe('390 × 844 phone viewport', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('Properties stops above the player bar while audio keeps playing', async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'one explicit 390 px run');
      await page.goto('/files/Long');
      await playTrack(page, 'Tone 01', true);
      await waitForPlaying(page);

      await openContextMenu(page, trackRow(page, 'Tone 01'), true, 'Properties');
      await expect(propertiesDialog(page)).toBeVisible();
      const bar = page.getByTestId('player-bar');
      const barBox = await bar.boundingBox();
      const dialogBox = await propertiesDialog(page).boundingBox();
      expect((barBox?.y ?? 0) + (barBox?.height ?? 0)).toBeLessThanOrEqual(845);
      expect((dialogBox?.y ?? 0) + (dialogBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);
      expect((await audioState(page))?.paused).toBe(false);

      await page.getByLabel('Close properties').click();
      await goToSection(page, 'settings', true);
      await expect(bar).toBeVisible();
      expect((await audioState(page))?.paused).toBe(false);
      await expect(playerTitle(page)).toBeVisible();
    });
  });
});
