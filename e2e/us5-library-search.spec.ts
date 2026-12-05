import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  goToSection,
  isMobile,
  openQueue,
  playerTitle,
  queueTitles,
  waitForPlaying,
} from './helpers.ts';

/**
 * US5 acceptance scenarios 1–6 (spec.md): the sortable library table with
 * configurable columns, the untagged-file fallback, instant accent-insensitive
 * search, quick filters, and the same metadata columns in the folder view.
 *
 * The suite runs at 375 px (mobile), 768 px (tablet) and 1280 px (desktop).
 * One extra test pins the always-visible player bar at 390 × 844 and 1280 × 900
 * exactly, because constitution VIII applies to the new search overlay too.
 */

const ROWS = '[data-testid="track-row"]:visible';

function libraryTable(page: Page): Locator {
  return page.getByTestId('library-table');
}

function columnHeaders(page: Page): Locator {
  return libraryTable(page).locator('thead th[data-column-id]');
}

async function columnIds(page: Page): Promise<string[]> {
  return columnHeaders(page).evaluateAll((cells) =>
    cells.map((cell) => cell.getAttribute('data-column-id') ?? ''),
  );
}

function rowFor(page: Page, title: string): Locator {
  return page.locator(ROWS).filter({ hasText: title }).first();
}

/** Opens the search field on phones (top-bar icon), no-op on desktop. */
async function openSearch(page: Page, mobile: boolean): Promise<Locator> {
  const input = page.getByTestId('search-input');
  // Phones start collapsed; once opened the field stays open across sections.
  if (mobile && !(await input.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Search', exact: true }).click();
  }
  await expect(input).toBeVisible();
  return input;
}

async function playFromLibrary(page: Page, title: string, mobile: boolean): Promise<void> {
  const row = rowFor(page, title);
  await row.scrollIntoViewIfNeeded();
  const text = row.getByText(title, { exact: true }).first();
  // Cards play on tap; table rows play on double-click (ux.md §3).
  if (mobile) await text.click();
  else await text.dblclick();
  await waitForPlaying(page);
  await expect(playerTitle(page)).toHaveText(title);
}

test.describe('US5 library with metadata and search', () => {
  test('shows all tracks with the default columns and the untagged fallback', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/library');

    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
    await expect(page.locator(ROWS).first()).toBeVisible();

    if (mobile) {
      // ux.md §2: tables collapse to two-line rows on phones (Title; Artist · Album · Duration).
      const row = rowFor(page, 'Song 01');
      await expect(row).toBeVisible();
      await expect(row).toContainText('Song 01');
      await expect(page.locator('[data-testid="library-table"]:visible')).toHaveCount(0);
    } else {
      // Acceptance 1: the default columns.
      await expect(columnHeaders(page)).toHaveCount(6);
      expect(await columnIds(page)).toEqual(['title', 'artist', 'album', 'year', 'genre', 'duration']);
      await expect(page.getByRole('columnheader', { name: /^Title/ })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: /^Duration/ })).toBeVisible();

      // Acceptance 3: file name without extension as Title, empty fields stay blank.
      const untagged = rowFor(page, 'take-02');
      await expect(untagged.locator('td[data-column-id="title"]')).toHaveText('take-02');
      await expect(untagged.locator('td[data-column-id="artist"]')).toHaveText('');
      await expect(untagged.locator('td[data-column-id="album"]')).toHaveText('');
      await expect(untagged.locator('td[data-column-id="year"]')).toHaveText('');
    }

    // No artwork or decorative imagery anywhere (constitution II, SC-009).
    await expect(page.locator('main img, main svg[role="img"]')).toHaveCount(0);
  });

  test('sorts by a column header, reverses, and remembers the sort on reload', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    test.skip(mobile, 'Column headers are desktop/tablet only (ux.md §2).');
    await page.goto('/library?pageSize=10');

    const titleHeader = page.getByRole('columnheader', { name: /^Title/ });
    await expect(page.locator(ROWS).first()).toBeVisible();
    const firstBefore = await page.locator(ROWS).first().innerText();

    // The default is Title ascending; clicking reverses it.
    await titleHeader.getByRole('button').click();
    await expect(titleHeader).toHaveAttribute('aria-sort', 'descending');
    await expect.poll(() => page.url()).toContain('sortDir=desc');
    await expect.poll(async () => page.locator(ROWS).first().innerText()).not.toBe(firstBefore);

    await titleHeader.getByRole('button').click();
    await expect(titleHeader).toHaveAttribute('aria-sort', 'ascending');
    await expect.poll(() => page.url()).not.toContain('sortDir=desc');

    await titleHeader.getByRole('button').click();
    await expect(titleHeader).toHaveAttribute('aria-sort', 'descending');

    // Acceptance 2: sort is remembered on that device.
    await page.reload();
    await expect(page.getByRole('columnheader', { name: /^Title/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );

    // Entering the Library from the sidebar (no sort in the URL) keeps it too.
    await page.goto('/files');
    await page.getByRole('link', { name: 'Library', exact: true }).click();
    await expect(page.getByRole('columnheader', { name: /^Title/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  test('adds, removes, reorders and resizes columns and keeps them on this device', async ({
    page,
  }, testInfo) => {
    test.skip(isMobile(testInfo), 'Column customisation is desktop-only (ux.md §2).');
    await page.goto('/library');
    await expect(columnHeaders(page)).toHaveCount(6);

    await page.getByRole('button', { name: 'Columns' }).click();
    const dialog = page.getByRole('dialog', { name: 'Columns' });
    await expect(dialog).toBeVisible();

    // Remove Genre, add Composer.
    await dialog.getByRole('checkbox', { name: 'Genre', exact: true }).uncheck();
    await dialog.getByRole('checkbox', { name: 'Composer', exact: true }).check();
    // Reorder: Album moves above Artist.
    await dialog.getByRole('button', { name: 'Move Album up' }).click();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toBeHidden();

    expect(await columnIds(page)).toEqual(['title', 'album', 'artist', 'year', 'duration', 'composer']);
    await expect(page.getByRole('columnheader', { name: /^Genre/ })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: /^Composer/ })).toBeVisible();

    // Resize Title with the keyboard-accessible handle.
    const titleHeader = page.getByRole('columnheader', { name: /^Title/ });
    const widthBefore = (await titleHeader.boundingBox())?.width ?? 0;
    const handle = page.getByRole('separator', { name: 'Resize Title column' });
    await handle.focus();
    for (let step = 0; step < 4; step++) await handle.press('ArrowRight');
    await expect
      .poll(async () => (await titleHeader.boundingBox())?.width ?? 0)
      .toBeGreaterThan(widthBefore + 10);
    const widthAfter = (await titleHeader.boundingBox())?.width ?? 0;

    // Acceptance 2: column choice, order and widths survive a reload.
    await page.reload();
    expect(await columnIds(page)).toEqual(['title', 'album', 'artist', 'year', 'duration', 'composer']);
    const reloadedWidth =
      (await page.getByRole('columnheader', { name: /^Title/ }).boundingBox())?.width ?? 0;
    expect(reloadedWidth).toBeGreaterThan(widthAfter - 20);

    // Reset is offered inside the chooser, so a wrong setup is never permanent.
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('button', { name: 'Reset to defaults' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    expect(await columnIds(page)).toEqual(['title', 'artist', 'album', 'year', 'genre', 'duration']);
  });

  test('searches as you type, accent-insensitively, and plays or queues results', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/library');

    // Acceptance 4: accent- and case-insensitive as-you-type matching.
    let input = await openSearch(page, mobile);
    await input.fill('CHISINAU');
    const results = page.getByTestId('search-results');
    await expect(results).toBeVisible();
    await expect(page.getByTestId('search-result')).toHaveCount(1);
    await expect(page.getByTestId('search-result').first()).toContainText('Undertone Test Tone');

    // Play a result directly from the panel. Other views may also match the
    // query (a renamed file keeps matching its old name), so pick this row.
    await input.fill('Song 01');
    const song = page.getByTestId('search-result').filter({ hasText: 'Song 01' }).first();
    await expect(song).toBeVisible();
    await song.getByRole('button', { name: /^Play Song 01/ }).click();
    await waitForPlaying(page);
    await expect(playerTitle(page)).toHaveText('Song 01');
    await page.keyboard.press('Escape');
    await expect(results).toBeHidden();

    // Queue a different result, then prove it is in the queue.
    input = await openSearch(page, mobile);
    await input.fill('Tone 02');
    const tone = page.getByTestId('search-result').filter({ hasText: 'Tone 02' }).first();
    await expect(tone).toBeVisible();
    await tone.getByRole('button', { name: /^Queue Tone 02/ }).click();
    // US6 makes a search result directly addable to a playlist too.
    await expect(tone.getByRole('button', { name: 'Add to playlist' })).toBeEnabled();
    await openQueue(page, mobile);
    expect(await queueTitles(page)).toContain('Tone 02');
  });

  test('search is available from every screen', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    for (const section of ['files', 'library', 'settings'] as const) {
      await page.goto('/library');
      await goToSection(page, section, mobile);
      const input = await openSearch(page, mobile);
      await input.fill('Tone 03');
      await expect(page.getByTestId('search-result').first()).toContainText('Tone 03');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('search-results')).toBeHidden();
    }
  });

  test('applies artist, album and genre quick filters from the table', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/library');
    await expect(page.locator(ROWS).first()).toBeVisible();
    const total = await page.locator(ROWS).count();

    // Acceptance 6: clicking an artist value filters to that artist. The
    // count is not fixed: other suites upload fixtures with the same tags.
    await page.getByRole('button', { name: 'Filter by artist Fixture Artist' }).first().click();
    const chip = page.getByTestId('filter-chip');
    await expect(chip).toContainText('Fixture Artist');
    await expect.poll(() => page.locator(ROWS).count()).toBeGreaterThan(0);
    const byArtist = await page.locator(ROWS).count();
    for (let index = 0; index < byArtist; index++) {
      await expect(page.locator(ROWS).nth(index)).toContainText('Fixture Artist');
    }

    // Chained filters narrow further and can be removed one at a time.
    await page.getByRole('button', { name: 'Filter by album Fixture Album' }).first().click();
    await expect(page.getByTestId('filter-chip')).toHaveCount(2);
    await expect.poll(() => page.locator(ROWS).count()).toBe(byArtist);

    await page.getByRole('button', { name: 'Clear album filter' }).click();
    await page.getByRole('button', { name: 'Clear artist filter' }).click();
    await expect(page.getByTestId('filter-chip')).toHaveCount(0);
    await expect.poll(() => page.locator(ROWS).count()).toBe(total);

    // The same quick filter is reachable on a phone card.
    if (mobile) {
      await page.getByRole('button', { name: 'Filter by genre Test' }).first().click();
      await expect(page.getByTestId('filter-chip')).toContainText('Test');
    }
  });

  test('reuses the library columns and column choices in the folder view', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'The folder view shows two-line rows on phones (ux.md §2).');
    await page.goto('/library');

    await page.getByRole('button', { name: 'Columns' }).click();
    const dialog = page.getByRole('dialog', { name: 'Columns' });
    await dialog.getByRole('checkbox', { name: 'Genre', exact: true }).uncheck();
    await dialog.getByRole('checkbox', { name: 'Composer', exact: true }).check();
    await dialog.getByRole('button', { name: 'Done' }).click();

    // Acceptance 5: the same metadata columns appear while browsing folders.
    await page.goto('/files/Rock/1990s');
    const folderTable = page.getByRole('table', { name: 'Folder contents' });
    await expect(folderTable.getByRole('columnheader', { name: /^Composer/ })).toBeVisible();
    await expect(folderTable.getByRole('columnheader', { name: /^Genre/ })).toHaveCount(0);
    await expect(folderTable.getByRole('columnheader', { name: /^Duration/ })).toBeVisible();
  });

  test('keeps the player bar visible and audio playing at 390 × 844 and 1280 × 900', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'The explicit viewport check runs once.');

    for (const viewport of [
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 900, mobile: false },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/library');
      await playFromLibrary(page, 'Song 01', viewport.mobile);

      // Every screen this story touches: Library, the search panel, Files and Settings.
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Song 01');
      expect((await audioState(page))?.paused).toBe(false);

      const input = await openSearch(page, viewport.mobile);
      await input.fill('Tone 02');
      await expect(page.getByTestId('search-results')).toBeVisible();
      // The results panel stops above the bar instead of covering it.
      const barBox = await page.getByTestId('player-bar').boundingBox();
      const panelBox = await page.getByTestId('search-results').boundingBox();
      if (barBox && panelBox) expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(barBox.y + 1);
      await expect(playerTitle(page)).toHaveText('Song 01');
      await page.keyboard.press('Escape');

      await goToSection(page, 'files', viewport.mobile);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await goToSection(page, 'settings', viewport.mobile);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await goToSection(page, 'library', viewport.mobile);

      await expect(playerTitle(page)).toHaveText('Song 01');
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
