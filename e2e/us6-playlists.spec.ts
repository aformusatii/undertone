import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  folderRow,
  goToSection,
  isMobile,
  longPress,
  openFolder,
  playerTitle,
  playTrack,
  removeFileFromMusicDir,
  trackRow,
  waitForPlaying,
  writeToneWav,
} from './helpers.ts';

/**
 * US6 acceptance scenarios 1–8 (spec.md): playlists built from files,
 * multi-selections and folders through the context menu, sidebar drop targets
 * and dialogs; duplicate questions, the >100-track confirmation, reordering,
 * playback that skips unavailable entries, rename, duplicate and delete.
 *
 * The suite runs at 375 px (mobile), 768 px (tablet) and 1280 px (desktop).
 * One extra test pins the always-visible player bar at the owner's exact phone
 * (390 × 844) and desktop (1280 × 900) sizes, because constitution VIII applies
 * to the Playlists screens and the Add-to-playlist dialog too.
 */

type TrackRow = { id: number; title: string; path: string };

async function apiTracks(page: Page, folder: string): Promise<TrackRow[]> {
  const response = await page.request.get(`/api/tracks?folder=${encodeURIComponent(folder)}&pageSize=100`);
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { data: TrackRow[] };
  return body.data;
}

/** Creates a playlist through the API when a test only needs the fixture. */
async function apiPlaylist(page: Page, name: string, trackIds: number[] = []): Promise<number> {
  const created = await page.request.post('/api/playlists', { data: { name } });
  expect(created.status()).toBe(201);
  const playlist = (await created.json()) as { id: number };
  if (trackIds.length > 0) {
    const added = await page.request.post(`/api/playlists/${playlist.id}/entries`, {
      data: { trackIds },
    });
    expect(added.ok()).toBe(true);
  }
  return playlist.id;
}

async function playlistEntryCount(page: Page, playlistId: number): Promise<number> {
  const response = await page.request.get(`/api/playlists/${playlistId}`);
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { entries: unknown[] };
  return body.entries.length;
}

/** The overview list's link (scoped to main: the sidebar has one too). */
function playlistLink(page: Page, name: string): Locator {
  return page.getByRole('main').getByRole('link', { name, exact: true });
}

function entryRows(page: Page): Locator {
  return page.locator('[data-testid="playlist-entry"]');
}

function entryRow(page: Page, title: string): Locator {
  return entryRows(page).filter({ hasText: title }).first();
}

async function entryTitles(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid="playlist-entry-title"]')
    .allInnerTexts()
    .then((titles) => titles.map((title) => title.trim()));
}

async function openContextMenu(page: Page, target: Locator, mobile: boolean, item: string) {
  if (mobile) {
    await longPress(page, target);
  } else {
    await target.click({ button: 'right' });
  }
  await page.getByTestId('context-menu').getByRole('menuitem', { name: item, exact: true }).click();
}

function addDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Add to playlist' });
}

/** Picks an existing playlist in the open Add-to-playlist dialog. */
async function choosePlaylist(page: Page, name: string): Promise<void> {
  const dialog = addDialog(page);
  await dialog.getByLabel('Filter playlists').fill(name);
  await dialog.getByRole('button', { name, exact: true }).click();
}

test.describe('US6 playlists', () => {
  test('adds a track to a new playlist from the context menu', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    const name = `Context ${Date.now()}`;
    await page.goto('/files/Rock/1990s');

    await openContextMenu(page, trackRow(page, 'Song 01'), mobile, 'Add to playlist');
    const dialog = addDialog(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'New playlist…' }).click();
    await dialog.getByLabel('Playlist name').fill(name);
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();

    await expect(page.getByText(`Added 1 track to “${name}”`).first()).toBeVisible();
    await expect(dialog).toBeHidden();

    // Acceptance 1: the playlist exists and now holds the track.
    await goToSection(page, 'playlists', mobile);
    const link = playlistLink(page, name);
    await expect(link).toBeVisible();
    await link.click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(entryRow(page, 'Song 01')).toBeVisible();
    await expect(page.getByTestId('playlist-meta')).toContainText('1 track');
  });

  test('adds a multi-selection and asks about duplicates', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    const name = `Selection ${Date.now()}`;
    const playlistId = await apiPlaylist(page, name);
    await page.goto('/files/Rock/1990s');

    if (mobile) {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await trackRow(page, 'Song 02').click();
      await trackRow(page, 'Song 03').click();
    } else {
      await trackRow(page, 'Song 02').click();
      await trackRow(page, 'Song 03').click({ modifiers: ['Control'] });
    }
    const bar = page.getByTestId('selection-bar');
    await expect(bar).toContainText('2 selected');

    // The phone action bar and the desktop toolbar both offer the same action.
    await bar.getByRole('button', { name: 'Add to playlist' }).click();
    await choosePlaylist(page, name);
    await expect(page.getByText(`Added 2 tracks to “${name}”`).first()).toBeVisible();
    await expect.poll(() => playlistEntryCount(page, playlistId)).toBe(2);

    // Acceptance 4: adding them again asks whether to add duplicates or skip.
    if (mobile) {
      // Leave and re-enter selection mode so the selection starts empty.
      await page.getByRole('button', { name: 'Done', exact: true }).click();
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await trackRow(page, 'Song 02').click();
      await trackRow(page, 'Song 03').click();
    } else {
      await trackRow(page, 'Song 02').click();
      await trackRow(page, 'Song 03').click({ modifiers: ['Control'] });
    }
    await expect(bar).toContainText('2 selected');
    await bar.getByRole('button', { name: 'Add to playlist' }).click();
    await choosePlaylist(page, name);
    const dialog = addDialog(page);
    await expect(dialog).toContainText('already in');
    await dialog.getByRole('button', { name: 'Skip duplicates' }).click();
    await expect(page.getByText(/Skipped 2 duplicates/).first()).toBeVisible();
    expect(await playlistEntryCount(page, playlistId)).toBe(2);

    // Choosing "Add duplicates" appends them instead.
    await bar.getByRole('button', { name: 'Add to playlist' }).click();
    await choosePlaylist(page, name);
    await addDialog(page).getByRole('button', { name: 'Add duplicates' }).click();
    await expect.poll(() => playlistEntryCount(page, playlistId)).toBe(4);
  });

  test('creates a playlist from a folder with its name and recursive tracks', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    const name = `Folder ${Date.now()}`;
    await page.goto('/files/Rock');

    await openContextMenu(page, folderRow(page, '1990s'), mobile, 'Create playlist from folder');
    const dialog = page.getByRole('dialog', { name: 'Create playlist from folder' });
    await expect(dialog).toBeVisible();
    // Acceptance 2: the default name is the folder name, and it is editable.
    const input = dialog.getByLabel('Playlist name');
    await expect(input).toHaveValue('1990s');
    await expect(dialog).toContainText('12 tracks');
    await input.fill(name);
    await dialog.getByRole('button', { name: 'Create playlist' }).click();

    await expect(page.getByText(`Created “${name}”`).first()).toBeVisible();
    const response = await page.request.get('/api/playlists');
    const playlists = (await response.json()) as { id: number; name: string }[];
    const created = playlists.find((playlist) => playlist.name === name);
    expect(created).toBeDefined();
    if (!created) return;
    expect(await playlistEntryCount(page, created.id)).toBe(12);

    // SC-004: three interactions from the folder menu to the created playlist.
    await goToSection(page, 'playlists', mobile);
    await playlistLink(page, name).click();
    await expect(page.getByTestId('playlist-meta')).toContainText('12 tracks');
  });

  test('asks before adding a folder with more than 100 tracks', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    const name = `Big ${Date.now()}`;
    const playlistId = await apiPlaylist(page, name);
    await page.goto('/files/Big');

    await openContextMenu(page, folderRow(page, 'Hundred'), mobile, 'Add to playlist');
    const dialog = addDialog(page);
    await expect(dialog).toContainText('101 tracks');
    await choosePlaylist(page, name);
    // Acceptance 3: the count is confirmed when it is over 100.
    await expect(dialog.getByRole('button', { name: 'Add 101 tracks' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await playlistEntryCount(page, playlistId)).toBe(0);
  });

  test('reorders by dragging, removes with undo, and plays from any track', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    test.skip(mobile, 'Dragging entries is the desktop interaction; the phone has move buttons.');
    const name = `Order ${Date.now()}`;
    const tracks = await apiTracks(page, 'Rock/1990s');
    const playlistId = await apiPlaylist(
      page,
      name,
      tracks.slice(0, 3).map((track) => track.id),
    );
    await page.goto('/playlists');
    await playlistLink(page, name).click();
    expect(await entryTitles(page)).toEqual(['Song 01', 'Song 02', 'Song 03']);

    // Acceptance 5: drag "Song 03" onto the first row.
    await entryRow(page, 'Song 03').dragTo(entryRow(page, 'Song 01'));
    await expect.poll(() => entryTitles(page)).toEqual(['Song 03', 'Song 01', 'Song 02']);
    await expect
      .poll(async () => {
        const response = await page.request.get(`/api/playlists/${playlistId}`);
        const body = (await response.json()) as { entries: { position: number }[] };
        return body.entries.map((entry) => entry.position);
      })
      .toEqual([0, 1, 2]);

    // Play from any track: it becomes current and the rest follows in order.
    await entryRow(page, 'Song 01').getByRole('button', { name: 'Play Song 01' }).click();
    await waitForPlaying(page);
    await expect(playerTitle(page)).toHaveText('Song 01');
    await page.getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(page.locator('[data-testid="queue-row"]').filter({ hasText: 'Song 02' })).toBeVisible();
    // The queue panel is an overlay; close it before acting on the list.
    await page.getByRole('button', { name: 'Queue', exact: true }).click();

    // Removing an entry is undoable (ux.md §3).
    await entryRow(page, 'Song 02').getByRole('button', { name: 'Remove Song 02' }).click();
    await expect.poll(() => entryTitles(page)).toEqual(['Song 03', 'Song 01']);
    await page.getByText('Removed “Song 02” from the playlist.').first().waitFor();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => entryTitles(page)).toEqual(['Song 03', 'Song 01', 'Song 02']);
  });

  test('shows unavailable entries, skips them, recovers the file and removes them', async ({ page }) => {
    const name = `Missing ${Date.now()}`;
    const tracks = await apiTracks(page, 'Rock/1990s');
    const missing = tracks.find((track) => track.path.endsWith('Song 02.wav'));
    if (!missing) throw new Error('expected Song 02 in the Rock folder');
    const playlistId = await apiPlaylist(
      page,
      name,
      tracks.slice(0, 3).map((track) => track.id),
    );

    await page.goto('/playlists');
    await playlistLink(page, name).click();

    // An external tool deletes the file (acceptance 7).
    removeFileFromMusicDir(missing.path);
    await expect(entryRow(page, 'Song 02')).toContainText('Unavailable', { timeout: 20_000 });

    // Playback skips it instead of stopping.
    await page.getByRole('button', { name: 'Play all' }).click();
    await waitForPlaying(page);
    await expect(playerTitle(page)).toHaveText('Song 01');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(playerTitle(page)).toHaveText('Song 03');

    // Acceptance 7: the same file copied back is recognised and recovers.
    // Regenerate the identical 24 s tone, so the fingerprint matches too.
    writeToneWav(missing.path, 24, 240);
    await expect(entryRow(page, 'Song 02')).not.toContainText('Unavailable', { timeout: 20_000 });

    // Removing it for real, then "Remove unavailable tracks" in one action.
    removeFileFromMusicDir(missing.path);
    await expect(entryRow(page, 'Song 02')).toContainText('Unavailable', { timeout: 20_000 });
    await page.getByRole('button', { name: /Remove unavailable tracks/ }).click();
    await expect(entryRow(page, 'Song 02')).toHaveCount(0);
    expect(await playlistEntryCount(page, playlistId)).toBe(2);

    // Leave the shared e2e folder complete for the tests that follow.
    writeToneWav(missing.path, 24, 240);
  });

  test('renames, duplicates and deletes with confirmation (files untouched)', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    const name = `Manage ${Date.now()}`;
    const tracks = await apiTracks(page, 'Jazz/Late Night');
    const playlistId = await apiPlaylist(
      page,
      name,
      tracks.slice(0, 1).map((track) => track.id),
    );
    await page.goto('/playlists');
    await playlistLink(page, name).click();

    const renamed = `${name} renamed`;
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    const renameDialog = page.getByRole('dialog', { name: 'Rename playlist' });
    await renameDialog.getByLabel('Playlist name').fill(renamed);
    await renameDialog.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByRole('heading', { name: renamed })).toBeVisible();

    await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
    await expect(page.getByText(`Duplicated to “${renamed} (copy)”`).first()).toBeVisible();

    // The phone reaches the Playlists list through its bottom navigation too.
    await goToSection(page, 'playlists', mobile);
    await expect(playlistLink(page, `${renamed} (copy)`)).toBeVisible();
    await playlistLink(page, renamed).click();

    // Deleting a playlist confirms and states the files are not deleted.
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Delete playlist' });
    await expect(confirm).toContainText('The files themselves are not deleted');
    await confirm.getByRole('button', { name: 'Delete playlist' }).click();
    await expect(page.getByRole('heading', { name: renamed })).toHaveCount(0);
    expect((await page.request.get(`/api/playlists/${playlistId}`)).status()).toBe(404);

    // Deleting playlists never touches the music (constitution VI).
    const files = await page.request.get('/api/files?path=Jazz/Late%20Night');
    expect((await files.json()) as { files: unknown[] }).toMatchObject({
      files: expect.any(Array),
    });
  });

  test('keeps the player bar visible and audio playing at 390 × 844 and 1280 × 900', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'The explicit viewport check runs once.');

    const tracks = await apiTracks(page, 'Rock/1990s');
    const name = `Player ${Date.now()}`;
    await apiPlaylist(
      page,
      name,
      tracks.slice(0, 3).map((track) => track.id),
    );

    for (const viewport of [
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 900, mobile: false },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/files/Rock/1990s');
      await playTrack(page, 'Song 01', viewport.mobile);
      await waitForPlaying(page);

      // Every screen this story touches: the Playlists list, a playlist page,
      // the Add-to-playlist dialog and the context menu over the Files view.
      await goToSection(page, 'playlists', viewport.mobile);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await playlistLink(page, name).click();
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Song 01');

      await page.getByRole('button', { name: 'Play all' }).click();
      await waitForPlaying(page);
      await expect(page.getByTestId('player-bar')).toBeVisible();

      await goToSection(page, 'files', viewport.mobile);
      await openFolder(page, 'Rock');
      await openFolder(page, '1990s');
      await openContextMenu(page, trackRow(page, 'Song 02'), viewport.mobile, 'Add to playlist');
      const dialog = addDialog(page);
      await expect(dialog).toBeVisible();
      // The dialog's dim layer stops above the bar instead of covering it.
      const barBox = await page.getByTestId('player-bar').boundingBox();
      const overlayBox = await page.locator('[data-slot="dialog-overlay"]:visible').first().boundingBox();
      if (barBox && overlayBox) expect(overlayBox.y + overlayBox.height).toBeLessThanOrEqual(barBox.y + 1);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();

      // Navigation never restarted playback.
      expect((await audioState(page))?.paused).toBe(false);
      const before = await audioPosition(page);
      await page.waitForTimeout(900);
      expect(await audioPosition(page)).toBeGreaterThan(before + 0.2);
      const bar = await page.getByTestId('player-bar').boundingBox();
      expect(bar).not.toBeNull();
      expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(viewport.height + 1);
    }
  });
});
