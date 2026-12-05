import { expect, type Page, type TestInfo } from '@playwright/test';

// The deterministic music folder and helpers that change it externally.
export {
  addFileToMusicDir,
  E2E_MUSIC_DIR,
  listMusicDir,
  musicFileExists,
  musicFilePath,
  removeFileFromMusicDir,
  writeFileToMusicDir,
} from './music-fixtures.ts';

export const isMobile = (testInfo: TestInfo) => testInfo.project.name === 'mobile';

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
