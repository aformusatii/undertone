import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';

// The deterministic music folder and helpers that change it externally.
export {
  addFileToMusicDir,
  E2E_MUSIC_DIR,
  listMusicDir,
  musicFileExists,
  musicFilePath,
  removeFileFromMusicDir,
  writeFileToMusicDir,
  writeToneWav,
} from './music-fixtures.ts';

export const isMobile = (testInfo: TestInfo) => testInfo.project.name === 'mobile';

// ---------------------------------------------------------------------------
// US1 helpers: browsing, the always-visible player and real audio assertions.
// The single <audio> element is part of the app shell (constitution VIII), so
// its DOM state is the honest proof that playback did not stop on navigation.
// ---------------------------------------------------------------------------

export type AudioState = {
  paused: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  src: string;
};

export async function audioState(page: Page): Promise<AudioState | null> {
  return page.evaluate(() => {
    const element = document.querySelector('#undertone-audio') as HTMLAudioElement | null;
    if (!element) return null;
    return {
      paused: element.paused,
      currentTime: element.currentTime,
      duration: Number.isFinite(element.duration) ? element.duration : 0,
      volume: element.volume,
      muted: element.muted,
      src: element.getAttribute('src') ?? '',
    };
  });
}

export async function audioPosition(page: Page): Promise<number> {
  return (await audioState(page))?.currentTime ?? -1;
}

export async function waitForPlaying(page: Page, options: { timeout?: number } = {}): Promise<void> {
  await expect
    .poll(async () => (await audioState(page))?.paused ?? true, { timeout: options.timeout ?? 15_000 })
    .toBe(false);
}

/** The visible title element (the bar on desktop, the mini player on phones). */
export function playerTitle(page: Page): Locator {
  return page.locator('[data-testid="player-title"]:visible').first();
}

export function trackRow(page: Page, title: string): Locator {
  return page.locator('[data-testid="track-row"]:visible').filter({ hasText: title }).first();
}

export function queueRows(page: Page): Locator {
  return page.locator('[data-testid="queue-row"]:visible');
}

/** Plays a track the way the platform expects: double-click or tap. */
export async function playTrack(page: Page, title: string, mobile: boolean): Promise<void> {
  const row = trackRow(page, title);
  await row.scrollIntoViewIfNeeded();
  const text = row.getByText(title, { exact: true }).first();
  if (mobile) await text.click();
  else await text.dblclick();
}

/** Sets a range input through its React onChange handler. */
export async function setRange(page: Page, label: string, value: number): Promise<void> {
  const input = page.getByRole('slider', { name: label });
  await input.evaluate((element, next) => {
    const range = element as HTMLInputElement;
    // React tracks the native value setter, so assigning `.value` directly
    // would be swallowed as "no change". Use the prototype setter instead.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(range, String(next));
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** Navigates the app shell itself (never a full page load, so audio survives). */
export async function goToSection(
  page: Page,
  section: 'files' | 'library' | 'playlists' | 'radio' | 'history' | 'settings',
  mobile: boolean,
): Promise<void> {
  const label = section === 'files' ? 'Files' : section.charAt(0).toUpperCase() + section.slice(1);
  if (mobile && (section === 'history' || section === 'settings')) {
    await page.getByRole('link', { name: 'More', exact: true }).click();
  }
  await page.getByRole('link', { name: label, exact: true }).click();
}

/** On phones the full controls live in the player sheet. */
export async function openFullPlayer(page: Page, mobile: boolean): Promise<void> {
  if (!mobile) return;
  await page.getByRole('button', { name: 'Open player', exact: true }).click();
  await expect(page.getByTestId('player-sheet')).toBeVisible();
}

/** Opens a folder from the folder view, not from the sidebar tree. */
export async function openFolder(page: Page, name: string): Promise<void> {
  const row = page.locator('[data-testid="folder-row"]:visible').filter({ hasText: name }).first();
  // The phone row puts the track count inside the link, so match the first
  // link of the row instead of its full accessible name.
  await row.getByRole('link').first().click();
}

/** A folder row in the visible listing (table on desktop, list on phones). */
export function folderRow(page: Page, name: string): Locator {
  return page.locator('[data-testid="folder-row"]:visible').filter({ hasText: name }).first();
}

/**
 * Long-press on a touch device: pointer events start the 500 ms timer that
 * opens the same context menu as right-click (US3 acceptance 9).
 */
export async function longPress(page: Page, locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = Math.round((box?.x ?? 8) + 24);
  const y = Math.round((box?.y ?? 8) + 16);
  const point = { pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true };
  await locator.dispatchEvent('pointerdown', point);
  await page.waitForTimeout(650);
  await locator.dispatchEvent('pointerup', point);
  await expect(page.getByTestId('context-menu')).toBeVisible();
}

/** The controls surface: the desktop bar or the open phone sheet. */
export function playerControls(page: Page, mobile: boolean): Locator {
  return mobile ? page.getByTestId('player-sheet') : page.getByTestId('player-bar');
}

/** The queue panel on desktop, or the up-next list inside the phone sheet. */
export async function openQueue(page: Page, mobile: boolean): Promise<void> {
  if (mobile) {
    if ((await page.getByTestId('player-sheet').count()) === 0) await openFullPlayer(page, mobile);
    return;
  }
  await page.getByRole('button', { name: 'Queue', exact: true }).click();
}

export async function queueTitles(page: Page): Promise<string[]> {
  return queueRows(page)
    .locator('[data-testid="queue-title"]')
    .allInnerTexts()
    .then((titles) => titles.map((title) => title.trim()));
}

/**
 * Saves a screenshot to docs/screenshots/<project>-<name>.png.
 * Use `fullPage: false` while a modal is open: fixed overlays only cover the
 * viewport, so a full-page capture would look broken.
 */
export async function saveScreenshot(page: Page, testInfo: TestInfo, name: string, { fullPage = true } = {}) {
  await page.screenshot({
    path: `docs/screenshots/${testInfo.project.name}-${name}.png`,
    fullPage,
    animations: 'disabled',
  });
}

/** Emails of the users currently shown, in display order (table or cards). */
export async function visibleEmails(page: Page): Promise<string[]> {
  return page
    .getByRole('region', { name: 'Users list' })
    .getByText(/@example\.com$/)
    .filter({ visible: true })
    .allInnerTexts();
}

export async function waitForList(page: Page) {
  await expect(page.getByText(/^Showing/)).toBeVisible();
}

/** A unique email per test run, so reruns never collide (409). */
export function uniqueEmail(prefix: string) {
  return `${prefix}.${Date.now()}@example.com`;
}
