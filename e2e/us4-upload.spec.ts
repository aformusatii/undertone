import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  E2E_MUSIC_DIR,
  folderRow,
  goToSection,
  isMobile,
  musicFileExists,
  openFolder,
  playTrack,
  trackRow,
  waitForPlaying,
} from './helpers.ts';

/**
 * US4 acceptance scenarios 1–7 (spec.md): upload by drag and drop and by the
 * "Upload files"/"Upload folder" pickers, the progress panel with per-file
 * statuses, single/all cancel, name conflicts with "apply to all", skipped
 * non-audio files, and immediate indexing without a rescan.
 *
 * The suite runs in the shared deterministic music folder, inside its own
 * US4/ tree. Source files live in a throw-away folder outside the music root,
 * exactly like files on the owner's computer.
 */

const US4 = 'US4';
const FIXTURES_DIR = fileURLToPath(new URL('../apps/api/src/test-support/fixtures/', import.meta.url));

let sources: string;

function resetUs4Folder(): void {
  rmSync(path.join(E2E_MUSIC_DIR, US4), { recursive: true, force: true });
  mkdirSync(path.join(E2E_MUSIC_DIR, US4, 'Incoming'), { recursive: true });
  mkdirSync(path.join(E2E_MUSIC_DIR, US4, 'Other'), { recursive: true });
}

function us4Path(relativePath: string): string {
  return path.join(E2E_MUSIC_DIR, US4, relativePath);
}

/** A source file on the "owner's computer": outside the music folder. */
function sourceFile(relativePath: string, fixture = 'tagged.mp3'): string {
  const target = path.join(sources, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(path.join(FIXTURES_DIR, fixture), target);
  return target;
}

function sourceText(relativePath: string): string {
  const target = path.join(sources, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, 'not audio');
  return target;
}

test.beforeEach(({ browserName: _browserName }, testInfo) => {
  if (testInfo.project.name === 'tablet') test.skip();
  resetUs4Folder();
  sources = mkdtempSync(path.join(tmpdir(), 'undertone-e2e-us4-'));
});

test.afterEach(() => {
  rmSync(path.join(E2E_MUSIC_DIR, US4), { recursive: true, force: true });
  if (sources) rmSync(sources, { recursive: true, force: true });
});

function uploadPanel(page: Page) {
  return page.getByTestId('upload-panel');
}

function uploadRow(page: Page, name: string) {
  return page.getByTestId('upload-row').filter({ hasText: name }).first();
}

/** Slows the upload request so progress/statuses and cancel are observable. */
async function delayUploads(page: Page, ms = 2_000): Promise<void> {
  await page.route('**/api/files/upload', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue().catch(() => {});
  });
}

async function pickFiles(page: Page, files: string[]): Promise<void> {
  await page.getByTestId('upload-files-input').setInputFiles(files);
}

async function pickFolder(page: Page, folder: string): Promise<void> {
  await page.getByTestId('upload-folder-input').setInputFiles(folder);
}

/**
 * Dispatches one OS drag event on the window or on a named folder row. Drag in
 * and drop are separate calls so the test can see the drop zone in between.
 */
async function dispatchOsDrag(
  page: Page,
  phase: 'dragenter' | 'dragover' | 'drop',
  target: 'window' | string,
  name: string,
  fixture: string,
) {
  const source = path.join(sources, `drop-${name}`);
  cpSync(path.join(FIXTURES_DIR, fixture), source);
  const bytes = readFileSync(source).toString('base64');
  await page.evaluate(
    ({ eventName, fileName, data, onto }) => {
      const binary = atob(data);
      const buffer = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) buffer[index] = binary.charCodeAt(index);
      const transfer = new DataTransfer();
      transfer.items.add(new File([buffer], fileName, { type: 'audio/mpeg' }));
      const options = { bubbles: true, cancelable: true, dataTransfer: transfer };
      if (onto === 'window') {
        window.dispatchEvent(new DragEvent(eventName, options));
        return;
      }
      const rows = Array.from(document.querySelectorAll('[data-testid="folder-row"]'));
      const row = rows.find((element) => element.textContent?.includes(onto));
      row?.dispatchEvent(new DragEvent(eventName, options));
    },
    { eventName: phase, fileName: name, data: bytes, onto: target },
  );
}

test.describe('US4 upload by drag and drop', () => {
  test('uploads picker files, reports statuses and plays them immediately', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo);
    // Untagged: the file name is the displayed Title, so the row is findable.
    const one = sourceFile('one/Upload One.mp3', 'untagged.mp3');
    const two = sourceFile('one/Upload Two.flac', 'untagged.flac');
    const notes = sourceText('one/notes.txt');

    await page.goto(`/files/${US4}/Incoming`);
    await pickFiles(page, [one, two, notes]);

    // Acceptance 2 + 3 + 5: overall and per-file statuses, skipped with reason.
    const panel = uploadPanel(page);
    await expect(panel).toBeVisible();
    await expect(uploadRow(page, 'Upload One.mp3')).toContainText('Done', { timeout: 15_000 });
    await expect(uploadRow(page, 'Upload Two.flac')).toContainText('Done', { timeout: 15_000 });
    await expect(uploadRow(page, 'notes.txt')).toContainText('Skipped', { timeout: 15_000 });
    await expect(uploadRow(page, 'notes.txt')).toContainText(/not a supported audio file/i);

    // Acceptance 6: the files appear and play without a manual rescan.
    await expect(trackRow(page, 'Upload One')).toBeVisible({ timeout: 15_000 });
    expect(musicFileExists(`${US4}/Incoming/Upload One.mp3`)).toBe(true);
    // The panel is a sheet on phones; close it to reach the list again.
    await panel.getByRole('button', { name: 'Close uploads' }).click();
    await playTrack(page, 'Upload One', mobile);
    await waitForPlaying(page);
    expect((await audioState(page))?.paused).toBe(false);
  });

  test('uploads a whole folder and preserves the dropped folder structure', async ({ page }) => {
    const folder = path.join(sources, 'My Album');
    mkdirSync(path.join(folder, 'Disc 1'), { recursive: true });
    cpSync(path.join(FIXTURES_DIR, 'tagged.mp3'), path.join(folder, 'First.mp3'));
    cpSync(path.join(FIXTURES_DIR, 'tagged.flac'), path.join(folder, 'Disc 1', 'Second.flac'));

    await page.goto(`/files/${US4}/Incoming`);
    await pickFolder(page, folder);

    // Acceptance 1 + 2: webkitRelativePath keeps "My Album/Disc 1/…".
    await expect(uploadRow(page, 'First.mp3')).toContainText('Done', { timeout: 15_000 });
    await expect(uploadRow(page, 'Second.flac')).toContainText('Done', { timeout: 15_000 });
    await expect
      .poll(() => musicFileExists(`${US4}/Incoming/My Album/Disc 1/Second.flac`), { timeout: 15_000 })
      .toBe(true);
    await expect(folderRow(page, 'My Album')).toBeVisible({ timeout: 15_000 });
  });

  test('drops OS files onto the window and onto a folder row', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'drag and drop from the OS is a desktop interaction');
    mkdirSync(us4Path('Incoming/Target'), { recursive: true });
    await page.goto(`/files/${US4}/Incoming`);
    // The window drop listener is mounted with the Files page.
    await expect(page.getByRole('table', { name: 'Folder contents' })).toBeVisible();

    // Acceptance 1: the window highlights while dragging and uploads on drop.
    await dispatchOsDrag(page, 'dragenter', 'window', 'Dropped Incoming.mp3', 'untagged.mp3');
    await expect(page.getByTestId('drop-zone')).toBeVisible();
    await dispatchOsDrag(page, 'drop', 'window', 'Dropped Incoming.mp3', 'untagged.mp3');
    await expect(page.getByTestId('drop-zone')).toBeHidden();
    await expect(uploadRow(page, 'Dropped Incoming.mp3')).toContainText('Done', { timeout: 15_000 });
    expect(musicFileExists(`${US4}/Incoming/Dropped Incoming.mp3`)).toBe(true);

    // Dropped on a folder row, it uploads into that folder only.
    await dispatchOsDrag(page, 'drop', 'Target', 'Dropped Other.mp3', 'untagged.mp3');
    await expect(uploadRow(page, 'Dropped Other.mp3')).toContainText('Done', { timeout: 15_000 });
    expect(musicFileExists(`${US4}/Incoming/Target/Dropped Other.mp3`)).toBe(true);
    expect(musicFileExists(`${US4}/Incoming/Dropped Other.mp3`)).toBe(false);
  });

  test('shows per-file progress and cancels one or all uploads', async ({ page }) => {
    const files = [1, 2, 3].map((index) => sourceFile(`cancel/Cancel ${index}.mp3`));
    await page.goto(`/files/${US4}/Incoming`);
    await delayUploads(page);

    await pickFiles(page, files);
    const panel = uploadPanel(page);
    await expect(panel).toBeVisible();

    // Acceptance 3: waiting/uploading are visible while the queue runs.
    await expect(uploadRow(page, 'Cancel 1.mp3')).toContainText(/Uploading|Waiting/, { timeout: 10_000 });
    await page.getByRole('button', { name: 'Cancel Cancel 2.mp3' }).click();
    await expect(uploadRow(page, 'Cancel 2.mp3')).toContainText('Cancelled');

    await panel.getByRole('button', { name: 'Cancel all' }).click();
    await expect(uploadRow(page, 'Cancel 1.mp3')).toContainText('Cancelled', { timeout: 10_000 });
    await expect(uploadRow(page, 'Cancel 3.mp3')).toContainText('Cancelled', { timeout: 10_000 });
    expect(musicFileExists(`${US4}/Incoming/Cancel 2.mp3`)).toBe(false);
    expect(musicFileExists(`${US4}/Incoming/Cancel 3.mp3`)).toBe(false);
  });

  test('asks about name conflicts and applies "keep both" to all of them', async ({ page }) => {
    // A picked folder keeps its own name, so files land under Incoming/Uploads.
    mkdirSync(us4Path('Incoming/Uploads/Album A'), { recursive: true });
    mkdirSync(us4Path('Incoming/Uploads/Album B'), { recursive: true });
    cpSync(path.join(FIXTURES_DIR, 'tagged.mp3'), us4Path('Incoming/Uploads/Album A/Same Name.mp3'));
    cpSync(path.join(FIXTURES_DIR, 'tagged.mp3'), us4Path('Incoming/Uploads/Album B/Same Name.mp3'));

    const folder = path.join(sources, 'Uploads');
    mkdirSync(path.join(folder, 'Album A'), { recursive: true });
    mkdirSync(path.join(folder, 'Album B'), { recursive: true });
    cpSync(path.join(FIXTURES_DIR, 'untagged.mp3'), path.join(folder, 'Album A', 'Same Name.mp3'));
    cpSync(path.join(FIXTURES_DIR, 'untagged.mp3'), path.join(folder, 'Album B', 'Same Name.mp3'));

    await page.goto(`/files/${US4}/Incoming`);
    await pickFolder(page, folder);

    // Acceptance 4: one question, then the same choice for the rest.
    const conflict = page.getByRole('dialog').filter({ hasText: 'already exists' });
    await expect(conflict).toBeVisible({ timeout: 15_000 });
    await conflict.getByLabel(/Do this for all remaining conflicts/).check();
    await conflict.getByRole('button', { name: 'Keep both', exact: true }).click();

    await expect
      .poll(
        () =>
          musicFileExists(`${US4}/Incoming/Uploads/Album A/Same Name (2).mp3`) &&
          musicFileExists(`${US4}/Incoming/Uploads/Album B/Same Name (2).mp3`),
        { timeout: 15_000 },
      )
      .toBe(true);
    // The originals are untouched.
    expect(musicFileExists(`${US4}/Incoming/Uploads/Album A/Same Name.mp3`)).toBe(true);
  });

  test.describe('390 × 844 phone viewport', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('player bar stays visible and playing across uploads and the conflict dialog', async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'one explicit 390 px run');

      await page.goto('/files/Long');
      await playTrack(page, 'Tone 01', true);
      await waitForPlaying(page);
      const before = await audioPosition(page);

      await goToSection(page, 'files', true);
      await openFolder(page, US4);
      await openFolder(page, 'Incoming');

      // A conflict dialog stops above the player bar while audio keeps playing.
      mkdirSync(us4Path('Incoming/Conflict/Album A'), { recursive: true });
      cpSync(path.join(FIXTURES_DIR, 'tagged.mp3'), us4Path('Incoming/Conflict/Album A/Conflict.mp3'));
      const folder = path.join(sources, 'Conflict');
      mkdirSync(path.join(folder, 'Album A'), { recursive: true });
      cpSync(path.join(FIXTURES_DIR, 'untagged.mp3'), path.join(folder, 'Album A', 'Conflict.mp3'));
      await page.getByTestId('upload-folder-input').setInputFiles(folder);

      const bar = page.getByTestId('player-bar');
      await expect(uploadPanel(page)).toBeVisible();
      await expect(bar).toBeVisible();
      expect((await audioState(page))?.paused).toBe(false);

      const dialog = page.getByRole('dialog').filter({ hasText: 'already exists' });
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      const barBox = await bar.boundingBox();
      const dialogBox = await dialog.boundingBox();
      expect((barBox?.y ?? 0) + (barBox?.height ?? 0)).toBeLessThanOrEqual(844);
      expect((dialogBox?.y ?? 0) + (dialogBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);
      expect((await audioState(page))?.paused).toBe(false);
      await dialog.getByRole('button', { name: 'Skip', exact: true }).click();

      // The upload panel, too, stops above the bar; navigating away and back
      // never interrupts playback or loses the upload queue (acceptance 3).
      const panelBox = await uploadPanel(page).boundingBox();
      expect((panelBox?.y ?? 0) + (panelBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);

      await goToSection(page, 'library', true);
      await expect(bar).toBeVisible();
      await goToSection(page, 'files', true);
      await expect(bar).toBeVisible();
      await expect.poll(async () => (await audioPosition(page)) > before, { timeout: 8_000 }).toBe(true);
      expect((await audioState(page))?.paused).toBe(false);
    });
  });

  test('player bar stays visible and playing on desktop while uploads run', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'desktop layout check');
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', false);
    await waitForPlaying(page);
    const before = await audioPosition(page);

    await goToSection(page, 'files', false);
    await openFolder(page, US4);
    await openFolder(page, 'Incoming');
    await delayUploads(page, 1_500);
    await pickFiles(page, [sourceFile('desktop/While Playing.mp3')]);

    const bar = page.getByTestId('player-bar');
    await expect(uploadPanel(page)).toBeVisible();
    await expect(bar).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);

    const barBox = await bar.boundingBox();
    const panelBox = await uploadPanel(page).boundingBox();
    expect((panelBox?.y ?? 0) + (panelBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);

    await goToSection(page, 'library', false);
    await expect(bar).toBeVisible();
    await goToSection(page, 'files', false);
    await expect(bar).toBeVisible();
    await expect.poll(async () => (await audioPosition(page)) > before, { timeout: 8_000 }).toBe(true);
    expect((await audioState(page))?.paused).toBe(false);
  });
});
