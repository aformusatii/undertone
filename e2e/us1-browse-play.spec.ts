import { expect, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  goToSection,
  isMobile,
  openFolder,
  openFullPlayer,
  openQueue,
  playerControls,
  playerTitle,
  playTrack,
  queueRows,
  queueTitles,
  setRange,
  trackRow,
  waitForPlaying,
} from './helpers.ts';

/**
 * US1 acceptance scenarios 1–10 (spec.md). The suite runs at 375 px (mobile),
 * 768 px (tablet) and 1280 px (desktop). Every test that navigates also proves
 * the player bar stays visible and playback is not restarted (constitution VIII,
 * SC-011).
 */

async function signpost(page: import('@playwright/test').Page, mobile: boolean) {
  await page.goto('/files/Long');
  await playTrack(page, 'Tone 02', mobile);
  await expect(playerTitle(page)).toHaveText('Tone 02');
  await waitForPlaying(page);
}

test.describe('US1 browse the folder and play', () => {
  test('lists folders before files, opens folders and goes back via the breadcrumb', async ({ page }) => {
    await page.goto('/files');

    const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(breadcrumb).toContainText('Music');

    // Acceptance 1: folders come first; hidden and non-audio entries are gone.
    const firstRow = page
      .locator('[data-testid="folder-row"]:visible, [data-testid="track-row"]:visible')
      .first();
    await expect(firstRow).toHaveAttribute('data-testid', 'folder-row');
    await expect(
      page.locator('[data-testid="folder-row"]:visible').filter({ hasText: 'Jazz' }),
    ).toBeVisible();
    await expect(page.getByText('.staging')).toHaveCount(0);
    await expect(page.getByText('notes.txt')).toHaveCount(0);

    await openFolder(page, 'Rock');
    await expect(breadcrumb).toContainText('Rock');
    await openFolder(page, '1990s');
    await expect(breadcrumb).toContainText('1990s');
    await expect(trackRow(page, 'Song 01')).toBeVisible();

    await breadcrumb.getByRole('link', { name: 'Rock', exact: true }).click();
    await expect(trackRow(page, 'Song 01')).toHaveCount(0);
    await breadcrumb.getByRole('link', { name: 'Music', exact: true }).click();
    await expect(breadcrumb).toContainText('Music');
    await expect(
      page.locator('[data-testid="folder-row"]:visible').filter({ hasText: 'Jazz' }),
    ).toBeVisible();
  });

  test('plays the 5th of 12 and queues the rest of the displayed list', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/Rock/1990s');
    await trackRow(page, 'Song 05').scrollIntoViewIfNeeded();
    await playTrack(page, 'Song 05', mobile);

    await expect(playerTitle(page)).toHaveText('Song 05');
    await waitForPlaying(page);

    await openQueue(page, mobile);
    const titles = await queueTitles(page);
    expect(titles).toHaveLength(12);
    const current = titles.indexOf('Song 05');
    expect(current).toBe(4);
    // Acceptance 2: tracks 6–12 are the upcoming queue, in displayed order.
    expect(titles.slice(current + 1)).toEqual([
      'Song 06',
      'Song 07',
      'Song 08',
      'Song 09',
      'Song 10',
      'Song 11',
      'Song 12',
    ]);
  });

  test('keeps the bar visible and audio playing while navigating every screen', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await signpost(page, mobile);

    for (const section of ['library', 'radio', 'history', 'settings', 'files'] as const) {
      await goToSection(page, section, mobile);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Tone 02');
      expect((await audioState(page))?.paused).toBe(false);
    }

    // Acceptance 3: the position keeps advancing after the navigation.
    const before = await audioPosition(page);
    await page.waitForTimeout(900);
    expect(await audioPosition(page)).toBeGreaterThan(before + 0.2);
  });

  test('supports pause/resume, next, previous, seek, volume, mute, shuffle and repeat', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', mobile);
    await waitForPlaying(page);
    await openFullPlayer(page, mobile);
    const controls = playerControls(page, mobile);

    // Acceptance 4: pause and resume without losing the track.
    await controls.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
    await controls.getByRole('button', { name: 'Play', exact: true }).click();
    await waitForPlaying(page);

    await controls.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(playerTitle(page)).toHaveText('Tone 03');
    await waitForPlaying(page);

    await controls.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(playerTitle(page)).toHaveText('Tone 02');

    await setRange(page, 'Seek', 10);
    await expect.poll(async () => Math.round(await audioPosition(page))).toBeGreaterThan(8);

    await setRange(page, 'Volume', 0.3);
    expect((await audioState(page))?.volume).toBeCloseTo(0.3, 1);
    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    expect((await audioState(page))?.muted).toBe(true);
    await page.getByRole('button', { name: 'Unmute', exact: true }).click();
    expect((await audioState(page))?.muted).toBe(false);

    await page.getByRole('button', { name: 'Shuffle off', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Shuffle on', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.getByRole('button', { name: 'Repeat off', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Repeat all', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Repeat all', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Repeat one', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Repeat one', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Repeat off', exact: true })).toBeVisible();
  });

  test('edits the queue: play next, add to queue, reorder, remove and clear', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    // Start with a one-track queue so every row stays reachable inside the
    // phone sheet, then add tracks from another folder.
    await page.goto('/files');
    await playTrack(page, 'Loose Song', mobile);
    await expect(playerTitle(page)).toHaveText('Loose Song');
    await openFolder(page, 'Long');

    // Acceptance 5: Play next and Add to queue from a track.
    await trackRow(page, 'Tone 03').getByRole('button', { name: 'Actions for Tone 03' }).click();
    await page.getByRole('menuitem', { name: 'Play next', exact: true }).click();
    await trackRow(page, 'Tone 02').getByRole('button', { name: 'Actions for Tone 02' }).click();
    await page.getByRole('menuitem', { name: 'Add to queue', exact: true }).click();

    await openQueue(page, mobile);
    let titles = await queueTitles(page);
    expect(titles).toEqual(['Loose Song', 'Tone 03', 'Tone 02']);

    // Reorder by dragging Tone 02 above Tone 03.
    await queueRows(page)
      .filter({ hasText: 'Tone 02' })
      .first()
      .dragTo(queueRows(page).filter({ hasText: 'Tone 03' }).first());
    titles = await queueTitles(page);
    expect(titles.indexOf('Tone 02')).toBeLessThan(titles.indexOf('Tone 03'));

    await page.getByRole('button', { name: 'Remove Tone 02 from queue', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Remove Tone 02 from queue', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Clear queue', exact: true }).click();
    await expect(page.getByText('The queue is empty.')).toBeVisible();
    await expect(page.getByText('Nothing playing — pick a track').filter({ visible: true })).toBeVisible();
  });

  test('restores track, position, queue, shuffle/repeat, volume and last folder on reopen', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', mobile);
    await waitForPlaying(page);
    await openFullPlayer(page, mobile);
    const controls = playerControls(page, mobile);

    await setRange(page, 'Seek', 12);
    await setRange(page, 'Volume', 0.4);
    await controls.getByRole('button', { name: 'Shuffle off', exact: true }).click();
    await controls.getByRole('button', { name: 'Repeat off', exact: true }).click();
    if (mobile) await page.getByRole('button', { name: 'Close player', exact: true }).click();

    // Leave the app in another folder so last-visited is exercised too.
    await goToSection(page, 'files', mobile);
    await openFolder(page, 'Jazz');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Jazz');
    await page.waitForTimeout(1_300); // let the throttled position write land

    // Acceptance 6/7: reopen at "/" and land back in the last folder, paused.
    await page.goto('/');
    await expect(page).toHaveURL(/\/files\/Jazz$/);
    await expect(playerTitle(page)).toHaveText('Tone 02');
    await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
    expect(Math.abs((await audioPosition(page)) - 12)).toBeLessThanOrEqual(2);

    await openFullPlayer(page, mobile);
    const restoredControls = playerControls(page, mobile);
    await expect(restoredControls.getByRole('button', { name: 'Shuffle on', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(restoredControls.getByRole('button', { name: 'Repeat all', exact: true })).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Volume' })).toHaveValue('0.4');

    await openQueue(page, mobile);
    const titles = await queueTitles(page);
    // Shuffle was on, so the queue shows the restored shuffled order, but the
    // same three entries are back (and Tone 02 is still current).
    expect([...titles].sort()).toEqual(['Tone 01', 'Tone 02', 'Tone 03']);
    await expect(queueRows(page).filter({ hasText: 'Tone 02' }).first()).toHaveAttribute(
      'aria-current',
      'true',
    );

    // Ready to play from exactly where it stopped.
    await restoredControls.getByRole('button', { name: 'Play', exact: true }).click();
    await waitForPlaying(page);
    expect(await audioPosition(page)).toBeGreaterThanOrEqual(10);
  });

  test('does not share playback state with another device', async ({ page, browser }) => {
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 01', false);
    await waitForPlaying(page);

    const otherDevice = await browser.newContext();
    const otherPage = await otherDevice.newPage();
    try {
      await otherPage.goto('/');
      await expect(otherPage).toHaveURL(/\/files$/);
      await expect(otherPage.getByTestId('player-bar')).toBeVisible();
      await expect(
        otherPage.getByText('Nothing playing — pick a track').filter({ visible: true }),
      ).toBeVisible();
      const raw = await otherPage.evaluate(() => localStorage.getItem('undertone.device.v1'));
      if (raw !== null) expect(JSON.parse(raw).currentItem).toBeNull();
    } finally {
      await otherDevice.close();
    }
  });

  test('skips an unplayable file instead of stopping the queue', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/To sort');
    await playTrack(page, 'broken', mobile);

    // Edge case: a clear message, then the next queued track plays.
    await expect(page.locator('[data-testid="player-notice"]:visible').first()).toBeVisible();
    await expect.poll(async () => playerTitle(page).innerText()).not.toBe('broken');
    await waitForPlaying(page);
  });

  test('previous restarts after 3 seconds and goes back before that', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', mobile);
    await waitForPlaying(page);
    await openFullPlayer(page, mobile);
    const controls = playerControls(page, mobile);

    // Acceptance 8: more than 3 s in → restart the same track.
    await setRange(page, 'Seek', 6);
    await page.waitForTimeout(250);
    await controls.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(playerTitle(page)).toHaveText('Tone 02');
    expect(await audioPosition(page)).toBeLessThan(2);

    // Within the first 3 s → play the previous track.
    await setRange(page, 'Seek', 1);
    await page.waitForTimeout(250);
    await controls.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(playerTitle(page)).toHaveText('Tone 01');
  });

  test('player bar stays visible and operable above dialogs and panels', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await signpost(page, mobile);

    await openQueue(page, mobile);
    const bar = page.getByTestId('player-bar');
    const controls = playerControls(page, mobile);
    await expect(bar).toBeVisible();

    // Acceptance 9: a dialog/panel never covers the bar.
    const barBox = await bar.boundingBox();
    const overlay = page
      .locator('[data-slot="dialog-overlay"]:visible, [data-slot="sheet-overlay"]:visible')
      .first();
    if (await overlay.count()) {
      const overlayBox = await overlay.boundingBox();
      expect(barBox).not.toBeNull();
      expect(overlayBox).not.toBeNull();
      if (barBox && overlayBox) expect(overlayBox.y + overlayBox.height).toBeLessThanOrEqual(barBox.y + 1);
    }

    // And it is operable while the panel is open.
    await controls.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
    await controls.getByRole('button', { name: 'Play', exact: true }).click();
    await waitForPlaying(page);
  });

  test('phone: mini player on every screen and a full sheet that swipes closed', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'phone-only acceptance scenario');

    await page.goto('/files/Long');
    await playTrack(page, 'Tone 01', true);
    await waitForPlaying(page);

    for (const section of ['library', 'playlists', 'radio', 'settings'] as const) {
      await goToSection(page, section, true);
      await expect(page.getByTestId('mini-player')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Tone 01');
      expect((await audioState(page))?.paused).toBe(false);
    }

    // Acceptance 10: tapping the mini player opens the full sheet.
    await page.getByRole('button', { name: 'Open player', exact: true }).click();
    await expect(page.getByTestId('player-sheet')).toBeVisible();
    await expect(page.getByTestId('player-sheet').getByRole('slider', { name: 'Seek' })).toBeVisible();

    // Swipe down on the sheet header collapses it; playback is untouched.
    const header = page.getByTestId('player-sheet-header');
    const box = await header.boundingBox();
    if (!box) throw new Error('the player sheet header must be visible');
    await page.mouse.move(box.x + box.width / 2, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 180, { steps: 12 });
    await page.mouse.up();

    await expect(page.getByTestId('player-sheet')).toHaveCount(0);
    await expect(page.getByTestId('mini-player')).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);
  });
});

// The owner's phone profile is 390 × 844 (iPhone 12-class). The mobile project
// runs at 375 px; this explicit size is the manual-validation viewport (T151).
test.describe('US1 phone 390 × 844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('browses, plays and keeps the mini player across screens', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'one explicit 390 px run');

    await page.goto('/files');
    await openFolder(page, 'Long');
    await playTrack(page, 'Tone 02', true);
    await waitForPlaying(page);

    await expect(playerTitle(page)).toHaveText('Tone 02');
    await expect(page.getByTestId('mini-player')).toBeVisible();
    const bar = page.getByTestId('player-bar');
    const box = await bar.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844);

    for (const section of ['library', 'playlists', 'radio', 'settings'] as const) {
      await goToSection(page, section, true);
      await expect(page.getByTestId('mini-player')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Tone 02');
      expect((await audioState(page))?.paused).toBe(false);
    }

    await page.getByRole('button', { name: 'Open player', exact: true }).click();
    await expect(page.getByTestId('player-sheet')).toBeVisible();
    await expect(page.getByTestId('player-sheet').getByRole('slider', { name: 'Seek' })).toBeVisible();
    await page.getByRole('button', { name: 'Close player', exact: true }).click();
    await expect(page.getByTestId('mini-player')).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);
  });
});
