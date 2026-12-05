import { expect, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  goToSection,
  isMobile,
  playerTitle,
  playTrack,
  waitForPlaying,
} from './helpers.ts';

/**
 * US10 acceptance scenarios 1–7 (spec.md, ux.md §1a): five presets including
 * greys-only Graphite, a live preview strip, a custom accent (picker + hex)
 * with neutral tone and WCAG auto-adjust, System/Light/Dark and
 * Comfortable/Compact per device, a shared theme across devices, no imagery,
 * and reset.
 *
 * Nothing here touches the internet. Each test starts from the default theme;
 * the last test pins the player bar at 390 × 844 and 1280 × 900 while the
 * appearance screens change the theme (constitution VIII).
 */

const DEFAULT_THEME = { preset: 'blue', accent: null, neutralTone: null };

type SettingsBody = {
  theme: { preset: string; accent: string | null; neutralTone: string | null };
};

async function rootVar(page: Page, variable: string): Promise<string> {
  return page.evaluate(
    (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
    variable,
  );
}

async function rootData(page: Page, key: 'theme' | 'mode' | 'themeMode' | 'density'): Promise<string> {
  return page.evaluate((name) => document.documentElement.dataset[name] ?? '', key);
}

async function previewVar(page: Page, variable: string): Promise<string> {
  return page
    .getByTestId('theme-preview')
    .evaluate((element, name) => (element as HTMLElement).style.getPropertyValue(name).trim(), variable);
}

async function serverTheme(page: Page): Promise<SettingsBody['theme']> {
  const response = await page.request.get('/api/settings');
  expect(response.ok()).toBe(true);
  return ((await response.json()) as SettingsBody).theme;
}

/** WCAG contrast in the page, matching the theme's own maths. */
async function contrast(page: Page, first: string, second: string): Promise<number> {
  return page.evaluate(
    ([a, b]) => {
      const luminance = (hex: string) => {
        const channels = [1, 3, 5].map((offset) => {
          const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
          return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return (
          0.2126 * (channels[0] as number) +
          0.7152 * (channels[1] as number) +
          0.0722 * (channels[2] as number)
        );
      };
      const high = Math.max(luminance(a as string), luminance(b as string));
      const low = Math.min(luminance(a as string), luminance(b as string));
      return (high + 0.05) / (low + 0.05);
    },
    [first, second],
  );
}

async function openSettings(page: Page): Promise<void> {
  await page.goto('/settings');
  await expect(page.getByTestId('appearance-section')).toBeVisible();
  await expect.poll(() => rootVar(page, '--ut-accent')).not.toBe('');
}

test.beforeEach(async ({ page }) => {
  const response = await page.request.patch('/api/settings', { data: { theme: DEFAULT_THEME } });
  expect(response.ok()).toBe(true);
});

test.afterEach(async ({ page }) => {
  await page.request.patch('/api/settings', { data: { theme: DEFAULT_THEME } });
});

test.describe('US10 personalise the look', () => {
  test('previews a preset before applying it, then switches tokens on every screen without imagery', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await openSettings(page);

    // Acceptance 1: the preview strip shows the four samples the owner needs.
    await expect(page.getByTestId('theme-preview')).toBeVisible();
    await expect(page.getByTestId('preview-player')).toBeVisible();
    await expect(page.getByTestId('preview-row')).toBeVisible();
    await expect(page.getByTestId('preview-selected-row')).toBeVisible();
    await expect(page.getByTestId('preview-button')).toBeVisible();
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#2f5bd3');
    expect(await rootData(page, 'theme')).toBe('blue');

    // Hover/focus previews a preset before applying it (pointer devices).
    const graphite = page.getByRole('radio', { name: /Graphite/ });
    if (!mobile) {
      await graphite.hover();
      await expect.poll(() => previewVar(page, '--ut-accent')).toBe('#272727');
      expect(await rootVar(page, '--ut-accent')).toBe('#2f5bd3');
      await expect(page.getByText('Live preview (not yet applied)')).toBeVisible();
    }

    await graphite.check();
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#272727');
    expect(await rootData(page, 'theme')).toBe('graphite');
    await expect(page.getByText('Live preview (not yet applied)')).toHaveCount(0);

    // Graphite is greys only, including the accent.
    const graphiteAccent = await rootVar(page, '--ut-accent');
    expect(Number.parseInt(graphiteAccent.slice(1, 3), 16)).toBe(
      Number.parseInt(graphiteAccent.slice(5, 7), 16),
    );

    // Acceptance 5: the theme is stored on the server for all devices.
    expect((await serverTheme(page)).preset).toBe('graphite');

    // The tokens stay applied on every section, and the bar never moves.
    for (const section of ['files', 'library', 'playlists', 'radio', 'history', 'settings'] as const) {
      await goToSection(page, section, mobile);
      await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#272727');
      await expect(page.getByTestId('player-bar')).toBeVisible();
    }

    // Acceptance 6 / SC-009: no artwork, media or decorative backgrounds.
    const imagery = await page.evaluate(() => ({
      media: document.querySelectorAll('img, picture, video, canvas').length,
      backgrounds: Array.from(document.querySelectorAll('*')).filter((element) => {
        const image = getComputedStyle(element).backgroundImage;
        return image !== 'none' && image !== '';
      }).length,
    }));
    expect(imagery.media).toBe(0);
    expect(imagery.backgrounds).toBe(0);
  });

  test('applies a custom accent from the picker and hex, tints the neutrals, and auto-adjusts low contrast', async ({
    page,
  }) => {
    await openSettings(page);

    // A grey preset makes the neutral tone visible (Blue's background is
    // already slightly cool, so a cool tint could round to the same colour).
    await page.getByRole('radio', { name: /Graphite/ }).check();
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#272727');

    // Acceptance 2: hex input updates the whole interface live.
    await page.getByLabel('Accent hex').fill('#1f6f43');
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#1f6f43');
    await expect(page.getByTestId('accent-note')).toHaveCount(0);
    expect(await rootVar(page, '--ut-selection')).toMatch(/^#[0-9a-f]{6}$/i);

    // The colour picker does the same.
    await page.getByLabel('Accent colour').evaluate((element, value) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, '#a32a4e');
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#a32a4e');

    // Neutral tone: cool is blue-ish, warm is red-ish, and both are subtle.
    await page.getByLabel('Neutral tone').selectOption('cool');
    await expect.poll(() => rootVar(page, '--ut-background')).not.toBe('#f5f5f5');
    const coolBackground = await rootVar(page, '--ut-background');
    expect(Number.parseInt(coolBackground.slice(5, 7), 16)).toBeGreaterThan(
      Number.parseInt(coolBackground.slice(1, 3), 16),
    );

    await page.getByLabel('Neutral tone').selectOption('warm');
    await expect.poll(() => rootVar(page, '--ut-background')).not.toBe(coolBackground);
    const warmBackground = await rootVar(page, '--ut-background');
    expect(Number.parseInt(warmBackground.slice(1, 3), 16)).toBeGreaterThan(
      Number.parseInt(warmBackground.slice(5, 7), 16),
    );

    // Acceptance 3: too little contrast is fixed automatically, with a note.
    await page.getByLabel('Accent hex').fill('#f2f2f2');
    await expect(page.getByTestId('accent-note')).toBeVisible();
    const adjusted = await rootVar(page, '--ut-accent');
    expect(adjusted).not.toBe('#f2f2f2');
    expect(await contrast(page, adjusted, warmBackground)).toBeGreaterThanOrEqual(4.5);
    expect(await contrast(page, await rootVar(page, '--ut-accent-text'), adjusted)).toBeGreaterThanOrEqual(
      4.5,
    );

    // Clearing the custom accent returns to the preset colour (Graphite here).
    await page.getByRole('button', { name: 'Use preset colour' }).click();
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#272727');
    await expect(page.getByTestId('accent-note')).toHaveCount(0);
    expect((await serverTheme(page)).accent).toBeNull();
  });

  test('remembers mode and density per device while the colour theme stays shared', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo);
    await openSettings(page);

    await page.getByRole('radio', { name: /Green/ }).check();
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#1f6f43');

    // Acceptance 4: mode and density.
    await page.getByRole('radio', { name: 'Dark', exact: true }).check();
    await expect.poll(() => rootData(page, 'mode')).toBe('dark');
    expect(await rootVar(page, '--ut-background')).toBe('#121714');

    await page.getByRole('radio', { name: 'Compact', exact: true }).check();
    await expect.poll(() => rootData(page, 'density')).toBe('compact');
    expect(await rootData(page, 'themeMode')).toBe('dark');

    // Compact means tighter table rows on desktop/tablet.
    if (!mobile) {
      await goToSection(page, 'library', mobile);
      const cell = page.locator('[data-testid="track-row"] td').first();
      await expect(cell).toBeVisible();
      const compactPadding = await cell.evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).paddingTop),
      );
      await goToSection(page, 'settings', mobile);
      await page.getByRole('radio', { name: 'Comfortable', exact: true }).check();
      await goToSection(page, 'library', mobile);
      const comfortablePadding = await page
        .locator('[data-testid="track-row"] td')
        .first()
        .evaluate((element) => Number.parseFloat(getComputedStyle(element).paddingTop));
      expect(compactPadding).toBeLessThan(comfortablePadding);
      await goToSection(page, 'settings', mobile);
      await page.getByRole('radio', { name: 'Compact', exact: true }).check();
    }

    // Reload: mode and density are remembered on this device.
    await page.reload();
    await expect.poll(() => rootData(page, 'mode')).toBe('dark');
    await expect.poll(() => rootData(page, 'density')).toBe('compact');
    // Dark mode resolves the green preset to its light-on-dark accent.
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#78c99a');

    // Acceptance 5: a fresh device (cleared storage) keeps the server theme
    // but starts from its own System/Comfortable defaults.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect.poll(() => rootData(page, 'mode')).toBe('light');
    await expect.poll(() => rootData(page, 'density')).toBe('comfortable');
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#1f6f43');
    expect((await serverTheme(page)).preset).toBe('green');

    // System follows the OS without a reload.
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.getByRole('radio', { name: 'System', exact: true }).check();
    await expect.poll(() => rootData(page, 'mode')).toBe('dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => rootData(page, 'mode')).toBe('light');
  });

  test('reset restores the default theme but keeps this device’s mode and density', async ({ page }) => {
    await openSettings(page);
    await page.getByRole('radio', { name: /Graphite/ }).check();
    await page.getByLabel('Accent hex').fill('#a32a4e');
    await page.getByLabel('Neutral tone').selectOption('cool');
    await page.getByRole('radio', { name: 'Dark', exact: true }).check();
    await expect.poll(() => rootData(page, 'theme')).toBe('graphite');

    // Acceptance 7: reset to default.
    await page.getByRole('button', { name: 'Reset to default' }).click();
    await expect.poll(() => rootData(page, 'theme')).toBe('blue');
    // Mode stays Dark, so reset restores the dark Blue tokens.
    await expect.poll(() => rootVar(page, '--ut-accent')).toBe('#8fa9f3');
    await expect.poll(() => rootVar(page, '--ut-background')).toBe('#15181b');
    expect(await rootData(page, 'mode')).toBe('dark');
    await expect(page.getByTestId('accent-note')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /Blue/ })).toBeChecked();

    const theme = await serverTheme(page);
    expect(theme).toEqual({ preset: 'blue', accent: null, neutralTone: null });
  });

  test('keeps the player bar visible and playing while the theme changes at 390 × 844 and 1280 × 900', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'The explicit viewport check runs once.');
    test.setTimeout(120_000);

    for (const viewport of [
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 900, mobile: false },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/files/Long');
      await playTrack(page, 'Tone 01', viewport.mobile);
      await waitForPlaying(page);

      for (const section of ['files', 'library', 'radio', 'history', 'settings'] as const) {
        await goToSection(page, section, viewport.mobile);
        await expect(page.getByTestId('player-bar')).toBeVisible();
        await expect(playerTitle(page)).toHaveText('Tone 01');
        expect((await audioState(page))?.paused).toBe(false);
        const before = await audioPosition(page);
        await expect
          .poll(async () => (await audioPosition(page)) - before, { timeout: 5_000 })
          .toBeGreaterThan(0.5);

        if (section === 'settings') {
          // The story's own screen: changing theme/mode must not interrupt audio.
          await page.getByRole('radio', { name: /Graphite/ }).check();
          await page.getByRole('radio', { name: 'Dark', exact: true }).check();
          await expect.poll(() => rootData(page, 'theme')).toBe('graphite');
          await expect(page.getByTestId('player-bar')).toBeVisible();
          await expect(playerTitle(page)).toHaveText('Tone 01');
          expect((await audioState(page))?.paused).toBe(false);
        }
      }
    }
  });
});
