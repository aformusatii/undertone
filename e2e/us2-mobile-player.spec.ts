import { expect, type Page, test } from '@playwright/test';
import {
  audioPosition,
  audioState,
  goToSection,
  isMobile,
  openFullPlayer,
  playerTitle,
  playTrack,
  setRange,
  waitForPlaying,
} from './helpers.ts';

/**
 * US2 acceptance scenarios 1–6 (spec.md): installable PWA, background playback
 * that advances the queue, OS media controls with no artwork, desktop media
 * keys and in-app shortcuts, and network-loss resilience. Every test that
 * navigates also proves the player bar stays visible and audio keeps playing
 * (constitution VIII).
 */

type MediaSessionSpy = {
  metadata: Record<string, unknown> | null;
  playbackState: string;
  handlers: Record<string, (details?: { seekTime?: number }) => void>;
};

const SPY = '__undertoneMediaSessionSpy';

/** Replaces navigator.mediaSession so the test can read and drive it. */
async function installMediaSessionSpy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spy: MediaSessionSpy = { metadata: null, playbackState: 'none', handlers: {} };
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: {
        get metadata() {
          return spy.metadata;
        },
        set metadata(value: Record<string, unknown> | null) {
          spy.metadata = value;
        },
        get playbackState() {
          return spy.playbackState;
        },
        set playbackState(value: string) {
          spy.playbackState = value;
        },
        setActionHandler(action: string, handler: (details?: { seekTime?: number }) => void) {
          spy.handlers[action] = handler;
        },
      },
    });
    // The app uses the real MediaMetadata when the browser has one.
    class FakeMediaMetadata {
      constructor(init: Record<string, unknown>) {
        Object.assign(this, init);
      }
    }
    Object.defineProperty(globalThis, 'MediaMetadata', {
      configurable: true,
      value: FakeMediaMetadata,
    });
    (window as unknown as Record<string, unknown>).__undertoneMediaSessionSpy = spy;
  });
}

async function readMediaSession(page: Page): Promise<Pick<MediaSessionSpy, 'metadata' | 'playbackState'>> {
  return page.evaluate((key) => {
    const spy = (window as unknown as Record<string, MediaSessionSpy | undefined>)[key];
    if (!spy) throw new Error('the media session spy is not installed');
    return { metadata: spy.metadata, playbackState: spy.playbackState };
  }, SPY);
}

async function callMediaAction(page: Page, action: string, details?: { seekTime: number }): Promise<void> {
  await page.evaluate(
    ({ key, action: name, details: args }) => {
      const spy = (window as unknown as Record<string, MediaSessionSpy | undefined>)[key];
      const handler = spy?.handlers[name];
      if (!handler) throw new Error(`no media session handler for ${name}`);
      handler(args);
    },
    { key: SPY, action, details },
  );
}

async function storedDeviceState(
  page: Page,
): Promise<{ deviceName?: string; queue?: { trackIds?: number[] } }> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('undertone.device.v1');
    return raw === null ? {} : (JSON.parse(raw) as { deviceName?: string; queue?: { trackIds?: number[] } });
  });
}

test.describe('US2 listen on the phone like a native player', () => {
  test('installs to the home screen with its own name, icons and full-screen display', async ({
    page,
    request,
  }) => {
    await page.goto('/files');

    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const response = await request.get(new URL(href as string, page.url()).href);
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      theme_color: string;
      background_color: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };

    // Acceptance 1: own icon and name, opens without browser chrome.
    expect(manifest).toMatchObject({
      name: 'Undertone',
      short_name: 'Undertone',
      display: 'standalone',
      start_url: '/',
    });
    expect(manifest.theme_color).toMatch(/^#/);
    expect(manifest.background_color).toMatch(/^#/);
    expect(manifest.icons.some((icon) => icon.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose !== 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      expect((await request.get(`/${icon.src}`)).ok(), icon.src).toBe(true);
    }

    // iOS home screen: standalone mode, its own title and touch icon.
    for (const selector of [
      'meta[name="apple-mobile-web-app-capable"]',
      'meta[name="mobile-web-app-capable"]',
      'meta[name="apple-mobile-web-app-title"]',
      'link[rel="apple-touch-icon"]',
    ]) {
      expect(await page.locator(selector).count(), selector).toBe(1);
    }
    expect(await page.locator('meta[name="theme-color"]').count()).toBeGreaterThanOrEqual(1);
    expect(await page.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute('content')).toBe(
      'yes',
    );
    expect(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content')).toBe(
      'Undertone',
    );

    // The installed shell already owns the persistent player.
    await expect(page.getByTestId('player-bar')).toBeVisible();
  });

  test('publishes title, artist and album to the OS controls, without artwork', async ({
    page,
  }, testInfo) => {
    await installMediaSessionSpy(page);
    await page.goto('/files/Rock/1990s');
    await playTrack(page, 'Song 05', isMobile(testInfo));
    await waitForPlaying(page);

    await expect.poll(async () => (await readMediaSession(page)).metadata?.title).toBe('Song 05');

    const session = await readMediaSession(page);
    // Acceptance 3: the OS surface shows title, artist and album.
    expect(session.metadata).toMatchObject({
      title: 'Song 05',
      artist: 'Unknown artist',
      album: '',
    });
    // Acceptance 4: no artwork is ever supplied.
    expect(session.metadata).not.toHaveProperty('artwork');

    const handlers = await page.evaluate((key) => {
      const spy = (window as unknown as Record<string, MediaSessionSpy | undefined>)[key];
      return Object.keys(spy?.handlers ?? {}).sort();
    }, SPY);
    expect(handlers).toEqual(['nexttrack', 'pause', 'play', 'previoustrack', 'seekto', 'stop']);
    expect(session.playbackState).toBe('playing');

    // ux.md §6: the tab title mirrors the OS media controls.
    await expect(page).toHaveTitle('▶ Song 05 — Unknown artist');

    // The same handlers drive playback: pause, play, next, previous, seek.
    await callMediaAction(page, 'pause');
    await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
    await expect.poll(async () => (await readMediaSession(page)).playbackState).toBe('paused');

    await callMediaAction(page, 'play');
    await waitForPlaying(page);

    await callMediaAction(page, 'nexttrack');
    await expect(playerTitle(page)).toHaveText('Song 06');

    await callMediaAction(page, 'previoustrack');
    await expect(playerTitle(page)).toHaveText('Song 05');

    await callMediaAction(page, 'seekto', { seekTime: 10 });
    await expect.poll(async () => Math.round(await audioPosition(page))).toBeGreaterThanOrEqual(9);
  });

  test('keeps playing with the screen locked and advances the queue when a track ends', async ({
    page,
  }, testInfo) => {
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 01', isMobile(testInfo));
    await waitForPlaying(page);

    // Mark the element: it must be the same one after backgrounding and
    // navigation (constitution VIII, acceptance 2).
    await page.evaluate(() => {
      const element = document.querySelector('#undertone-audio');
      if (element instanceof HTMLElement) element.dataset.survives = 'yes';
    });

    // The OS hides the app / locks the screen.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('blur'));
    });

    const before = await audioPosition(page);
    await page.waitForTimeout(1_000);
    expect(await audioPosition(page)).toBeGreaterThan(before + 0.2);
    expect((await audioState(page))?.paused).toBe(false);

    for (const section of ['library', 'settings', 'files'] as const) {
      await goToSection(page, section, isMobile(testInfo));
      await expect(page.getByTestId('player-bar')).toBeVisible();
      expect((await audioState(page))?.paused).toBe(false);
      expect(
        await page.evaluate(() => document.querySelector('#undertone-audio')?.getAttribute('data-survives')),
      ).toBe('yes');
    }

    // Acceptance 2: when a track finishes in the background, the next queued
    // track starts without any user interaction.
    await goToSection(page, 'files', isMobile(testInfo));
    await openFullPlayer(page, isMobile(testInfo));
    await setRange(page, 'Seek', 29);
    await expect(playerTitle(page)).toHaveText('Tone 02', { timeout: 10_000 });
    await waitForPlaying(page);
  });

  test('desktop: keyboard shortcuts and media keys control playback', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'desktop keyboard shortcuts');

    await page.goto('/files/Rock/1990s');
    await playTrack(page, 'Song 02', false);
    await waitForPlaying(page);

    // Space toggles playback; the bar stays usable.
    await page.keyboard.press('Space');
    await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
    await page.keyboard.press('Space');
    await waitForPlaying(page);

    // ← / → seek by 10 s; Ctrl/Cmd + arrows change track.
    await setRange(page, 'Seek', 1);
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => Math.round(await audioPosition(page))).toBeGreaterThanOrEqual(10);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => Math.round(await audioPosition(page))).toBeLessThanOrEqual(2);

    await page.keyboard.press('Control+ArrowRight');
    await expect(playerTitle(page)).toHaveText('Song 03');
    await page.keyboard.press('Control+ArrowLeft');
    await expect(playerTitle(page)).toHaveText('Song 02');

    // Ctrl/Cmd + ↑/↓ change the volume, M mutes.
    const volumeBefore = (await audioState(page))?.volume ?? 0;
    await page.keyboard.press('Control+ArrowUp');
    expect((await audioState(page))?.volume).toBeGreaterThan(volumeBefore);
    await page.keyboard.press('Control+ArrowDown');
    await page.keyboard.press('m');
    expect((await audioState(page))?.muted).toBe(true);
    await page.keyboard.press('m');
    expect((await audioState(page))?.muted).toBe(false);

    // S shuffle, R repeat, Q queue, ? shortcut help.
    await page.keyboard.press('s');
    await expect(page.getByRole('button', { name: 'Shuffle on', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.press('s');
    await page.keyboard.press('r');
    await expect(page.getByRole('button', { name: 'Repeat all', exact: true })).toBeVisible();

    await page.keyboard.press('q');
    await expect(page.getByTestId('queue-panel')).toBeVisible();
    await page.keyboard.press('q');
    await expect(page.getByTestId('queue-panel')).toHaveCount(0);

    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcut-help')).toBeVisible();
    await expect(page.getByTestId('player-bar')).toBeVisible();
    const barBox = await page.getByTestId('player-bar').boundingBox();
    const overlayBox = await page.locator('[data-slot="dialog-overlay"]:visible').first().boundingBox();
    expect(barBox).not.toBeNull();
    expect(overlayBox).not.toBeNull();
    if (barBox && overlayBox) expect(overlayBox.y + overlayBox.height).toBeLessThanOrEqual(barBox.y + 1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('shortcut-help')).toHaveCount(0);

    // Backspace goes to the parent folder.
    await page.keyboard.press('Backspace');
    await expect(page).toHaveURL(/\/files\/Rock$/);

    // Acceptance 5: the keyboard media keys work too.
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaPlayPause' })));
    await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaPlayPause' })));
    await waitForPlaying(page);

    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaTrackNext' })));
    await expect(playerTitle(page)).toHaveText('Song 03');
    await expect(page.getByTestId('player-bar')).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);
  });

  test('survives a network loss and resumes at the same position with the queue intact', async ({
    page,
    context,
  }, testInfo) => {
    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', isMobile(testInfo));
    await waitForPlaying(page);
    await openFullPlayer(page, isMobile(testInfo));
    await setRange(page, 'Seek', 5);
    await expect.poll(async () => Math.round(await audioPosition(page))).toBeGreaterThanOrEqual(4);
    expect((await storedDeviceState(page)).queue?.trackIds).toHaveLength(3);

    // Acceptance 6: the connection drops mid-track.
    await context.setOffline(true);
    await expect(page.locator('[data-testid="player-notice"]:visible').first()).toBeVisible();
    await expect(page.getByText('You are offline.').first()).toBeVisible();
    await expect.poll(async () => (await audioState(page))?.paused).toBe(true);
    // The queue is kept, not restarted.
    expect((await storedDeviceState(page)).queue?.trackIds).toHaveLength(3);
    await expect(page.getByTestId('player-bar')).toBeVisible();

    // The connection returns: the same track resumes from the same position.
    await context.setOffline(false);
    await expect.poll(async () => (await audioState(page))?.paused, { timeout: 15_000 }).toBe(false);
    await expect(playerTitle(page)).toHaveText('Tone 02');
    await expect.poll(async () => Math.round(await audioPosition(page))).toBeGreaterThanOrEqual(4);
    expect((await storedDeviceState(page)).queue?.trackIds).toHaveLength(3);
  });

  test('the bar stays visible and audio keeps playing on every screen and overlay this story touches', async ({
    page,
  }, testInfo) => {
    test.skip(isMobile(testInfo), 'the phone layout has its own test below');

    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', false);
    await waitForPlaying(page);

    for (const section of ['library', 'playlists', 'radio', 'history', 'settings', 'files'] as const) {
      await goToSection(page, section, false);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Tone 02');
      await expect(page.getByTestId('player-bar')).toContainText('Tone 02');
      expect((await audioState(page))?.paused).toBe(false);
    }

    // The device-name field belongs to this story (FR-047).
    await goToSection(page, 'settings', false);
    await page.getByLabel('Device name').fill('Kitchen phone');
    await page.getByRole('button', { name: 'Save on this device' }).click();
    expect((await storedDeviceState(page)).deviceName).toBe('Kitchen phone');

    // The shortcut help stops above the bar (constitution VIII).
    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcut-help')).toBeVisible();
    await expect(page.getByTestId('player-bar')).toBeVisible();
    const barBox = await page.getByTestId('player-bar').boundingBox();
    const overlayBox = await page.locator('[data-slot="dialog-overlay"]:visible').first().boundingBox();
    if (barBox && overlayBox) expect(overlayBox.y + overlayBox.height).toBeLessThanOrEqual(barBox.y + 1);
    await page.keyboard.press('Escape');

    // Nothing above restarted playback.
    const before = await audioPosition(page);
    await page.waitForTimeout(900);
    expect(await audioPosition(page)).toBeGreaterThan(before + 0.2);
    expect((await audioState(page))?.paused).toBe(false);
  });
});

// The owner's phone profile is 390 x 844 (iPhone 12-class), not the 375 px
// project width. This describe overrides the viewport inside the mobile project.
test.describe('US2 phone 390 x 844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('mini player stays visible above the bottom navigation on every screen this story touches', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'phone layout only');

    await page.goto('/files/Long');
    await playTrack(page, 'Tone 02', true);
    await waitForPlaying(page);

    for (const section of ['library', 'playlists', 'radio', 'history', 'settings', 'files'] as const) {
      await goToSection(page, section, true);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(page.getByTestId('mini-player')).toBeVisible();
      await expect(playerTitle(page)).toHaveText('Tone 02');
      expect((await audioState(page))?.paused).toBe(false);

      const bar = await page.getByTestId('player-bar').boundingBox();
      const nav = await page.getByRole('navigation', { name: 'Sections' }).last().boundingBox();
      expect(bar).not.toBeNull();
      expect(nav).not.toBeNull();
      // The bar sits directly above the bottom navigation, never below it.
      if (bar && nav) expect(bar.y + bar.height).toBeLessThanOrEqual(nav.y + 1);
    }

    // The full player sheet (this story's phone surface) opens over the
    // content, not over the bar, and audio keeps playing.
    await goToSection(page, 'settings', true);
    await openFullPlayer(page, true);
    await expect(page.getByTestId('player-sheet')).toBeVisible();
    await expect(page.getByTestId('player-bar')).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);

    const before = await audioPosition(page);
    await page.waitForTimeout(900);
    expect(await audioPosition(page)).toBeGreaterThan(before + 0.2);
    await page.getByRole('button', { name: 'Close player', exact: true }).click();
    await expect(page.getByTestId('player-bar')).toBeVisible();
    expect((await audioState(page))?.paused).toBe(false);
  });
});
