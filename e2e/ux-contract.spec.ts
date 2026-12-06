import { expect, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  goToSection,
  isMobile,
  longPress,
  openFolder,
  openQueue,
  playerTitle,
  playTrack,
  trackRow,
  waitForPlaying,
} from './helpers.ts';

/**
 * Cross-cutting UX contract (T145):
 * - SC-011: the player bar is visible and usable on every screen, dialog, panel
 *   and in selection mode, and navigation never interrupts playback;
 * - SC-009 / constitution II: zero artwork, visualisers or decorative images;
 * - the player bar renders its empty state on a fresh device;
 * - ux.md §7: labelled icon buttons, table semantics and 44 px touch targets.
 */

type AudioProbe = { pauses: number; srcs: string[] };

async function installAudioProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const audio = document.querySelector('#undertone-audio') as HTMLAudioElement;
    const state = { pauses: 0, srcs: [audio.currentSrc || audio.src] };
    audio.addEventListener('pause', () => {
      state.pauses += 1;
    });
    audio.addEventListener('loadstart', () => {
      const current = audio.currentSrc || audio.src;
      if (!state.srcs.includes(current)) state.srcs.push(current);
    });
    (window as unknown as { __uxProbe: AudioProbe }).__uxProbe = state;
  });
}

async function readAudioProbe(page: Page): Promise<AudioProbe> {
  return page.evaluate(() => (window as unknown as { __uxProbe: AudioProbe }).__uxProbe);
}

async function startPlaying(page: Page, mobile: boolean): Promise<void> {
  await page.goto('/files/Long');
  await playTrack(page, 'Tone 02', mobile);
  await expect(playerTitle(page)).toHaveText('Tone 02');
  await waitForPlaying(page);
  await installAudioProbe(page);
}

/** The bar stays visible and playback keeps running while an overlay is open. */
async function expectBarUsable(page: Page): Promise<void> {
  const bar = page.getByTestId('player-bar');
  await expect(bar).toBeVisible();
  expect((await audioState(page))?.paused).toBe(false);
}

/** A modal's dim layer must stop at the bar's top edge (constitution VIII). */
async function expectOverlayAboveBar(page: Page): Promise<void> {
  const bar = page.getByTestId('player-bar');
  const barBox = await bar.boundingBox();
  const overlay = page
    .locator(
      '[data-slot="dialog-overlay"]:visible, [data-slot="alert-dialog-overlay"]:visible, [data-slot="sheet-overlay"]:visible',
    )
    .first();
  if ((await overlay.count()) === 0) return;
  const overlayBox = await overlay.boundingBox();
  expect(barBox).not.toBeNull();
  expect(overlayBox).not.toBeNull();
  if (barBox && overlayBox) expect(overlayBox.y + overlayBox.height).toBeLessThanOrEqual(barBox.y + 1);
}

async function pauseAndResume(page: Page): Promise<void> {
  // The mini player (phones) and the full bar (desktop) are both inside the
  // player bar, which no overlay ever covers. The phone sheet holds the same
  // transport controls but does not need to be open for play/pause.
  const bar = page.getByTestId('player-bar');
  await bar.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
  await bar.getByRole('button', { name: 'Play', exact: true }).click();
  await waitForPlaying(page);
}

/** Closes the queue panel or phone sheet if one is still open. */
async function closePlayerOverlays(page: Page): Promise<void> {
  for (const name of ['Close queue', 'Close player']) {
    const button = page.getByRole('button', { name, exact: true });
    if ((await button.count()) > 0) await button.click();
  }
}

/** Properties is in the row context menu (right-click / long-press). */
async function openProperties(page: Page, mobile: boolean, title: string): Promise<void> {
  const row = trackRow(page, title);
  if (mobile) await longPress(page, row);
  else await row.click({ button: 'right' });
  await page.getByTestId('context-menu').getByRole('menuitem', { name: 'Properties', exact: true }).click();
}

/** Counts media elements and CSS background images on the current screen. */
async function artworkCount(page: Page): Promise<{ elements: number; backgrounds: number }> {
  return page.evaluate(() => ({
    elements: document.querySelectorAll('img, picture, video, canvas, object, embed').length,
    backgrounds: [...document.querySelectorAll('*')].filter((element) => {
      const image = getComputedStyle(element).backgroundImage;
      return image !== 'none' && image.includes('url(');
    }).length,
  }));
}

const SECTIONS = ['files', 'library', 'playlists', 'radio', 'history', 'settings'] as const;

test.describe('UX contract: always-visible player, no artwork, accessibility', () => {
  test('keeps the bar visible and playback uninterrupted across every screen (SC-011)', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await startPlaying(page, mobile);
    const before = await audioPosition(page);

    for (const section of SECTIONS) {
      await goToSection(page, section, mobile);
      await expectBarUsable(page);
      await expect(playerTitle(page)).toHaveText('Tone 02');
    }

    // The phone's "More" hub is a screen of its own; on desktop /more is only
    // reachable by URL, so the navigation test uses the five sidebar sections.
    if (mobile) {
      await page.getByRole('link', { name: 'More', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();
      await expectBarUsable(page);
      await expect(playerTitle(page)).toHaveText('Tone 02');
    }

    // Playlist detail is a screen too. Create one through the API (no auth by
    // design) and open it through the app shell.
    const playlistName = `UX contract ${Date.now()}`;
    const created = await page.request.post('/api/playlists', { data: { name: playlistName } });
    expect(created.ok()).toBe(true);
    await goToSection(page, 'playlists', mobile);
    await page.getByRole('link', { name: playlistName }).first().click();
    await expect(page.getByRole('heading', { name: playlistName })).toBeVisible();
    await expectBarUsable(page);

    // Zero interruptions: no pause event, one source, position kept advancing.
    const probe = await readAudioProbe(page);
    expect(probe.pauses).toBe(0);
    expect(new Set(probe.srcs).size).toBe(1);
    await expect.poll(async () => (await audioPosition(page)) > before + 1, { timeout: 5_000 }).toBe(true);
  });

  test('keeps the bar visible and usable in dialogs, panels and selection mode', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await startPlaying(page, mobile);
    const before = await audioPosition(page);
    const bar = page.getByTestId('player-bar');

    await expect(bar).toBeVisible();

    // Queue panel (non-modal): open, check geometry, and operate the transport.
    await openQueue(page, mobile);
    await expectBarUsable(page);
    await expectOverlayAboveBar(page);
    await pauseAndResume(page);
    // Clicking the bar is an outside click for the non-modal panel/sheet, which
    // is allowed to collapse; close whichever one is still open.
    await closePlayerOverlays(page);

    // Shortcut help: a dialog whose overlay stops above the bar.
    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcut-help')).toBeVisible();
    await expectBarUsable(page);
    await expectOverlayAboveBar(page);
    await pauseAndResume(page);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('shortcut-help')).toHaveCount(0);

    // A form dialog and the properties panel.
    await page.getByRole('button', { name: 'New folder', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectBarUsable(page);
    await expectOverlayAboveBar(page);
    await pauseAndResume(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

    await openProperties(page, mobile, 'Tone 02');
    await expect(page.getByTestId('properties-dialog')).toBeVisible();
    await expectBarUsable(page);
    await expectOverlayAboveBar(page);
    await pauseAndResume(page);
    await page.getByRole('button', { name: 'Close properties' }).click();
    await expect(page.getByTestId('properties-dialog')).toHaveCount(0);

    // Selection mode: the action bar sits below the player, never over it.
    if (mobile) {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      // The row's checkbox is read-only inside the toggling button.
      const toggle = trackRow(page, 'Tone 02').getByRole('button').first();
      await toggle.click();
      if ((await page.getByTestId('selection-bar').count()) === 0) await toggle.click();
    } else {
      // A first click after a dialog closes can be consumed as focus restore;
      // a second one is idempotent because a plain click selects only.
      await trackRow(page, 'Tone 02').click();
      if ((await page.getByTestId('selection-bar').count()) === 0) {
        await trackRow(page, 'Tone 02').click();
      }
    }
    await expect(page.getByTestId('selection-bar')).toBeVisible();
    await expectBarUsable(page);
    if (mobile) {
      // The phone action bar replaces the bottom navigation, directly below
      // the player bar; on desktop it is the toolbar above the table.
      const barBox = await bar.boundingBox();
      const selectionBox = await page.getByTestId('selection-bar').boundingBox();
      if (barBox && selectionBox) expect(selectionBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height - 1);
    }

    // Delete is a modal AlertDialog: it must still announce permanence and let
    // audio continue underneath.
    await page.getByTestId('selection-bar').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('cannot be undone');
    await expect(bar).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);
    await expectOverlayAboveBar(page);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();

    // The player never restarted across all of that (the manual pauses above
    // are intentional; the source never changed and the position advanced).
    const probe = await readAudioProbe(page);
    expect(new Set(probe.srcs).size).toBe(1);
    await expect.poll(async () => (await audioPosition(page)) > before + 1, { timeout: 5_000 }).toBe(true);
  });

  test('shows zero artwork or decorative images on every screen and overlay (SC-009)', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files');

    for (const section of SECTIONS) {
      await goToSection(page, section, mobile);
      expect(await artworkCount(page), `artwork on ${section}`).toEqual({ elements: 0, backgrounds: 0 });
    }
    if (mobile) {
      await page.getByRole('link', { name: 'More', exact: true }).click();
      expect(await artworkCount(page), 'artwork on More').toEqual({ elements: 0, backgrounds: 0 });
    }

    await goToSection(page, 'files', mobile);
    await openFolder(page, 'Long');
    expect(await artworkCount(page), 'artwork in a music folder').toEqual({ elements: 0, backgrounds: 0 });

    await openProperties(page, mobile, 'Tone 01');
    await expect(page.getByTestId('properties-dialog')).toBeVisible();
    expect(await artworkCount(page), 'artwork in Properties').toEqual({ elements: 0, backgrounds: 0 });
    await page.getByRole('button', { name: 'Close properties' }).click();
  });

  test('renders the empty player bar on a fresh device', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto('/files');
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(page.getByText('Nothing playing — pick a track').filter({ visible: true })).toBeVisible();
      const state = await audioState(page);
      expect(state?.paused).toBe(true);
      expect(state?.src).toBe('');
      expect(await artworkCount(page)).toEqual({ elements: 0, backgrounds: 0 });
    } finally {
      await context.close();
    }
  });

  test('labels icon buttons, exposes table semantics and meets 44 px touch targets', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 01', mobile);
    await waitForPlaying(page);
    await openQueue(page, mobile);
    await closePlayerOverlays(page);

    // Every visible button has an accessible name.
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden';
        })
        .filter((element) => {
          const label = element.getAttribute('aria-label') ?? element.getAttribute('title') ?? '';
          return label.trim() === '' && (element.textContent ?? '').trim() === '';
        })
        .map((element) => element.outerHTML.slice(0, 80)),
    );
    expect(unnamed).toEqual([]);

    // Phones: buttons are at least 44 px tall (ux.md §7).
    if (mobile) {
      const short = await page.evaluate(() =>
        [...document.querySelectorAll('button')]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden';
          })
          .filter((element) => element.getBoundingClientRect().height < 44)
          .map((element) => ({
            label: element.getAttribute('aria-label') ?? (element.textContent ?? '').trim().slice(0, 30),
            height: Math.round(element.getBoundingClientRect().height),
          })),
      );
      expect(short).toEqual([]);
    }

    // Tables expose column headers (scope="col"). The folder view is hidden on
    // phones, where the Library renders cards instead.
    if (!mobile) {
      await goToSection(page, 'library', mobile);
      const headers = page.locator('[data-testid="library-table"] th');
      // count() does not wait: the tracks query shows a skeleton first.
      await expect(headers.first()).toBeVisible();
      const count = await headers.count();
      expect(count).toBeGreaterThan(0);
      for (let index = 0; index < count; index += 1) {
        await expect(headers.nth(index)).toHaveAttribute('scope', 'col');
      }
    }

    // A visible focus ring on keyboard navigation.
    await page.keyboard.press('Tab');
    const focusVisible = await page.evaluate(() => {
      const element = document.activeElement;
      if (element === null || element === document.body) return false;
      const style = getComputedStyle(element);
      return style.outlineStyle !== 'none' || style.boxShadow !== 'none';
    });
    expect(focusVisible).toBe(true);

    // Reduce motion: transitions collapse to a sub-frame duration.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Computed values serialise in seconds ("1e-05s" for 0.01ms).
    const transitionSeconds = await page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.body).transitionDuration),
    );
    expect(transitionSeconds).toBeLessThan(0.001);

    // Text scaling: the frame and the player survive a larger root font size.
    await page.addStyleTag({ content: 'html { font-size: 24px; }' });
    await expect(playerTitle(page)).toBeVisible();
    await expect(page.getByTestId('player-bar')).toBeVisible();
  });
});
