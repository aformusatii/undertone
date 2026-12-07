import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import {
  addFileToMusicDir,
  audioPosition,
  audioState,
  E2E_MUSIC_DIR,
  folderRow,
  goToSection,
  isMobile,
  longPress,
  musicFileExists,
  openFolder,
  playerTitle,
  playTrack,
  trackRow,
  waitForPlaying,
} from './helpers.ts';

/**
 * US3 acceptance scenarios 1–10 (spec.md): create folder, rename (F2 and the
 * context menu), multi-select (Ctrl/Shift/checkbox), drag move, conflicts with
 * "apply to all", delete confirmation with exact counts, undo, external
 * changes and the manual Rescan, and long-press on phones.
 *
 * The suite runs in the shared deterministic music folder. Every test works in
 * its own US3/ tree, recreated before each run, so earlier stories' folders are
 * never touched.
 */

const US3 = 'US3';

function resetUs3Folder(): void {
  rmSync(path.join(E2E_MUSIC_DIR, US3), { recursive: true, force: true });
  for (const name of ['Song 01', 'Song 02', 'Song 03']) {
    addFileToMusicDir(`${US3}/Album/${name}.mp3`, 'untagged.mp3');
  }
  addFileToMusicDir(`${US3}/Album/Sub/Deep 01.mp3`, 'untagged.mp3');
  addFileToMusicDir(`${US3}/Target/Existing.mp3`, 'untagged.mp3');
  mkdirSync(path.join(E2E_MUSIC_DIR, US3, 'Empty'), { recursive: true });
}

function us3Path(relativePath: string): string {
  return path.join(E2E_MUSIC_DIR, US3, relativePath);
}

test.beforeEach(() => {
  resetUs3Folder();
});

test.afterEach(() => {
  rmSync(path.join(E2E_MUSIC_DIR, US3), { recursive: true, force: true });
});

async function enterSelectionMode(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Select', exact: true }).click();
}

/** Renames the currently selected item through F2 (desktop) or the bar. */
async function openRenameForSelection(page: Page, mobile: boolean): Promise<void> {
  if (mobile) await page.getByTestId('selection-bar').getByRole('button', { name: 'Rename' }).click();
  else await page.keyboard.press('F2');
}

test.describe('US3 organise files and folders', () => {
  test('creates a folder and renames a file keeping its extension', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto(`/files/${US3}/Album`);

    await page.getByRole('button', { name: 'New folder', exact: true }).click();
    const newFolder = page.getByRole('dialog');
    await newFolder.getByLabel('Folder name').fill('Live');
    await newFolder.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(folderRow(page, 'Live')).toBeVisible();
    expect(existsSync(us3Path('Album/Live'))).toBe(true);

    // Acceptance 2: rename from the context menu / F2; "Intro" keeps ".mp3".
    if (mobile) {
      await longPress(page, trackRow(page, 'Song 01'));
      await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
    } else {
      await trackRow(page, 'Song 01').click();
      await page.keyboard.press('F2');
    }

    const rename = page.getByRole('dialog');
    await rename.getByLabel('New name').fill('Intro');
    await rename.getByRole('button', { name: 'Rename', exact: true }).click();

    await expect(trackRow(page, 'Intro')).toBeVisible();
    expect(musicFileExists(`${US3}/Album/Intro.mp3`)).toBe(true);
    expect(musicFileExists(`${US3}/Album/Song 01.mp3`)).toBe(false);
  });

  test('multi-selects with Ctrl/Shift and moves the selection with the picker', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto(`/files/${US3}/Album`);

    if (mobile) {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await trackRow(page, 'Song 01').click();
      await trackRow(page, 'Song 02').click();
    } else {
      // Acceptance 3 + FR-022: plain click, Shift range, Ctrl toggle.
      await trackRow(page, 'Song 01').click();
      await trackRow(page, 'Song 03').click({ modifiers: ['Shift'] });
      await expect(page.getByTestId('selection-bar')).toContainText('3 selected');
      await trackRow(page, 'Song 02').click({ modifiers: ['Control'] });
    }

    await expect(page.getByTestId('selection-bar')).toContainText('2 selected');
    await page.getByTestId('selection-bar').getByRole('button', { name: 'Move to…' }).click();

    const picker = page.getByRole('dialog');
    await picker.getByRole('radio', { name: 'Target', exact: true }).check();
    await picker.getByRole('button', { name: 'Move here' }).click();

    const moved = mobile ? ['Song 01', 'Song 02'] : ['Song 01', 'Song 03'];
    const remaining = mobile ? 'Song 03' : 'Song 02';
    await expect
      .poll(() => moved.every((name) => musicFileExists(`${US3}/Target/${name}.mp3`)), {
        timeout: 15_000,
      })
      .toBe(true);
    for (const name of moved) expect(musicFileExists(`${US3}/Album/${name}.mp3`)).toBe(false);
    expect(musicFileExists(`${US3}/Album/${remaining}.mp3`)).toBe(true);
  });

  test('keeps the playing row distinct from the selection and toggles the checkbox once', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto(`/files/${US3}/Album`);
    await playTrack(page, 'Song 01', mobile);
    await waitForPlaying(page);
    // Playing by double-click also counts as a click, so it selected the row
    // (ux.md §3: click selects). Clear that first to test the two states apart.
    if (!mobile) {
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('selection-bar')).toHaveCount(0);
    }

    // US1#11 / FR-022: the playing row is marked by accent + aria-current only.
    const playing = trackRow(page, 'Song 01');
    await expect(playing).toHaveAttribute('aria-current', 'true');
    await expect(playing).toHaveAttribute('data-playing', 'true');
    await expect(playing).not.toHaveAttribute('data-selected', 'true');

    await enterSelectionMode(page);
    const target = trackRow(page, 'Song 02');
    if (mobile) {
      // On phones the whole row is the control (the box is visual only).
      await target.getByRole('button').first().click();
    } else {
      // One click on the box must select exactly once (change + row = 2 was the bug).
      await target.getByRole('checkbox', { name: 'Select Song 02' }).click();
    }

    await expect(page.getByTestId('selection-bar')).toContainText('1 selected');
    await expect(target).toHaveAttribute('data-selected', 'true');
    await expect(playing).not.toHaveAttribute('data-selected', 'true');
    await expect(playing).toHaveAttribute('aria-current', 'true');
    const playingClasses = (await playing.getAttribute('class')) ?? '';
    expect(playingClasses.split(/\s+/)).not.toContain('bg-selection');

    if (!mobile) {
      await target.getByRole('checkbox', { name: 'Select Song 02' }).click();
      await expect(page.getByTestId('selection-bar')).toHaveCount(0);

      // The padded hit area around the box belongs to the checkbox too.
      await target.locator('label[data-selection-control]').click();
      await expect(page.getByTestId('selection-bar')).toContainText('1 selected');
    }
  });

  test('drag-moves a row onto a folder (desktop drag and drop)', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'HTML5 drag and drop is a desktop interaction');
    await page.goto(`/files/${US3}/Album`);

    await trackRow(page, 'Song 02').dragTo(folderRow(page, 'Sub'));

    await expect.poll(() => musicFileExists(`${US3}/Album/Sub/Song 02.mp3`), { timeout: 15_000 }).toBe(true);
    await expect(trackRow(page, 'Song 02')).toHaveCount(0);
  });

  test('long-press opens the context menu and a checkbox selection bar on phones', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'touch-only behaviour');
    await page.goto(`/files/${US3}/Album`);

    await longPress(page, trackRow(page, 'Song 01'));
    // Acceptance 9: the same menu as right-click, with a way into selection mode.
    await page.getByRole('menuitem', { name: 'Select', exact: true }).click();

    const bar = page.getByTestId('selection-bar');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('1 selected');
    await expect(page.getByRole('checkbox', { name: 'Select Song 01' })).toBeVisible();

    await page.getByRole('checkbox', { name: 'Select Song 03' }).click();
    await expect(bar).toContainText('2 selected');
    await expect(bar.getByRole('button', { name: 'Move to…' })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  });

  test('asks once about conflicts and applies the choice to all remaining items', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    addFileToMusicDir(`${US3}/Target/Song 01.mp3`, 'untagged.mp3');
    addFileToMusicDir(`${US3}/Target/Song 02.mp3`, 'untagged.mp3');
    await page.goto(`/files/${US3}/Album`);

    if (mobile) {
      await enterSelectionMode(page);
      await trackRow(page, 'Song 01').click();
      await trackRow(page, 'Song 02').click();
    } else {
      await trackRow(page, 'Song 01').click();
      await trackRow(page, 'Song 02').click({ modifiers: ['Control'] });
    }

    await page.getByTestId('selection-bar').getByRole('button', { name: 'Move to…' }).click();
    const picker = page.getByRole('dialog');
    await picker.getByRole('radio', { name: 'Target', exact: true }).check();
    await picker.getByRole('button', { name: 'Move here' }).click();

    const conflict = page.getByRole('dialog').filter({ hasText: 'already exists' });
    await expect(conflict).toBeVisible();
    await conflict.getByLabel(/Do this for all remaining conflicts/).check();
    await conflict.getByRole('button', { name: 'Keep both', exact: true }).click();

    await expect
      .poll(
        () =>
          musicFileExists(`${US3}/Target/Song 01 (2).mp3`) &&
          musicFileExists(`${US3}/Target/Song 02 (2).mp3`),
        { timeout: 15_000 },
      )
      .toBe(true);
  });

  test('delete confirmation states exact counts and is permanent', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    addFileToMusicDir(`${US3}/Gone/a.mp3`, 'untagged.mp3');
    addFileToMusicDir(`${US3}/Gone/b.mp3`, 'untagged.mp3');
    addFileToMusicDir(`${US3}/Gone/Nested/c.mp3`, 'untagged.mp3');
    await page.goto(`/files/${US3}`);

    await enterSelectionMode(page);
    await folderRow(page, 'Gone').click();
    await page.getByTestId('selection-bar').getByRole('button', { name: 'Delete', exact: true }).click();

    const confirm = page.getByRole('alertdialog');
    // Acceptance 6 + FR-024: exact recursive counts, permanent, not undoable.
    await expect(confirm).toContainText('Delete 2 folders and 3 files?');
    await expect(confirm).toContainText('cannot be undone');
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(folderRow(page, 'Gone')).toHaveCount(0);
    expect(existsSync(us3Path('Gone'))).toBe(false);
    if (mobile) {
      // Nothing to undo, by design.
      await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
    }
  });

  test('undoes a rename from the toast within eight seconds', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto(`/files/${US3}/Album`);

    if (mobile) {
      await longPress(page, trackRow(page, 'Song 03'));
      await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
    } else {
      await trackRow(page, 'Song 03').click();
      await page.keyboard.press('F2');
    }
    const rename = page.getByRole('dialog');
    await rename.getByLabel('New name').fill('Third');
    await rename.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(trackRow(page, 'Third')).toBeVisible();

    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(trackRow(page, 'Song 03')).toBeVisible();
    await expect.poll(() => musicFileExists(`${US3}/Album/Song 03.mp3`), { timeout: 15_000 }).toBe(true);
  });

  test('picks up external changes within a minute and offers the manual Rescan', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    await page.goto(`/files/${US3}/Album`);

    addFileToMusicDir(`${US3}/Album/Externally Added.mp3`, 'untagged.mp3');
    // Acceptance 8: no restart, no reload; the view catches up by itself.
    await expect(trackRow(page, 'Externally Added')).toBeVisible({ timeout: 60_000 });

    await goToSection(page, 'settings', isMobile(testInfo));
    const rescan = page.getByRole('button', { name: 'Rescan library' });
    await expect(rescan).toBeVisible();
    await rescan.click();
    await expect(page.getByText(/Scanning…|Last scan/).first()).toBeVisible({ timeout: 15_000 });
  });

  test('keeps the player bar visible and playing across every files dialog', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 01', mobile);
    await expect(playerTitle(page)).toHaveText('Tone 01');
    await waitForPlaying(page);

    const before = await audioPosition(page);
    const bar = page.getByTestId('player-bar');
    await expect(bar).toBeVisible();

    // Navigate with the app shell only: a full page load would stop audio.
    await goToSection(page, 'files', mobile);
    await openFolder(page, 'US3');
    await openFolder(page, 'Album');

    await page.getByRole('button', { name: 'New folder', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(bar).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

    if (mobile) {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await trackRow(page, 'Song 01').click();
    } else {
      await trackRow(page, 'Song 01').click();
    }
    await openRenameForSelection(page, mobile);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(bar).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(bar).toBeVisible();

    await page.getByTestId('selection-bar').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('cannot be undone');
    await expect(bar).toBeVisible();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();

    // Constitution VIII / SC-011: playback advanced, it did not restart.
    expect((await audioState(page))?.paused).toBe(false);
    await expect.poll(async () => (await audioPosition(page)) > before, { timeout: 5_000 }).toBe(true);
    await expect(playerTitle(page)).toBeVisible();
  });

  test.describe('390 × 844 phone viewport', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('player stays visible above the selection bar and dialogs while organising', async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'one explicit 390 px run');
      await page.goto('/files/Long');
      await playTrack(page, 'Tone 02', true);
      await waitForPlaying(page);

      await goToSection(page, 'files', true);
      await openFolder(page, 'US3');
      await openFolder(page, 'Album');
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await trackRow(page, 'Song 01').click();

      const bar = page.getByTestId('player-bar');
      await expect(bar).toBeVisible();
      const barBox = await bar.boundingBox();
      const barTop = (barBox?.y ?? 0) + (barBox?.height ?? 0);
      expect(barTop).toBeLessThanOrEqual(844);

      const selection = page.getByTestId('selection-bar');
      await expect(selection).toBeVisible();
      const selectionBox = await selection.boundingBox();
      // The action bar replaces the bottom navigation, directly below the
      // player bar; it never covers it.
      const barBottom = (barBox?.y ?? 0) + (barBox?.height ?? 0);
      expect(barBottom).toBeLessThanOrEqual(selectionBox?.y ?? 0);
      expect((selectionBox?.y ?? 0) + (selectionBox?.height ?? 0)).toBeLessThanOrEqual(844);

      await page.getByRole('button', { name: 'New folder', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const dialogBox = await dialog.boundingBox();
      expect((dialogBox?.y ?? 0) + (dialogBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);

      expect((await audioState(page))?.paused).toBe(false);
      await expect(playerTitle(page)).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      expect((await audioState(page))?.paused).toBe(false);
    });
  });
});
