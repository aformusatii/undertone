import { expect, test } from '@playwright/test';
import { folderRow } from './helpers.ts';

// Installability = a valid manifest + a service worker that controls the
// page. Runs only in the desktop project (see playwright.config.ts).
test.describe('PWA', () => {
  test.use({ serviceWorkers: 'allow' });

  test('has a valid manifest with the required icons', async ({ page, request }) => {
    await page.goto('/files');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();

    const response = await request.get(new URL(href as string, page.url()).href);
    expect(response.ok()).toBe(true);
    const manifest = await response.json();
    expect(manifest).toMatchObject({
      name: 'Undertone',
      short_name: 'Undertone',
      display: 'standalone',
      start_url: '/',
      scope: '/',
    });
    expect(manifest.theme_color).toMatch(/^#/);
    expect(manifest.background_color).toMatch(/^#/);

    const icons: { src: string; sizes: string; purpose?: string }[] = manifest.icons;
    expect(icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose !== 'maskable')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
    for (const icon of icons) {
      expect((await request.get(`/${icon.src}`)).ok(), icon.src).toBe(true);
    }

    for (const selector of ['link[rel="apple-touch-icon"]', 'link[rel="icon"][href$=".ico"]']) {
      const iconHref = await page.locator(selector).getAttribute('href');
      expect((await request.get(iconHref as string)).ok(), selector).toBe(true);
    }
  });

  test('registers a service worker and works offline as an app shell', async ({ page, context }) => {
    await page.goto('/files');
    await expect(folderRow(page, 'Rock')).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    // The first visit installs the worker; it controls the page after a reload.
    await page.reload();
    await expect(folderRow(page, 'Rock')).toBeVisible();
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    // API responses must never be cached: the library is the server's truth.
    const cachedApiUrls = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        for (const request of await (await caches.open(name)).keys())
          urls.push(new URL(request.url).pathname);
      }
      return urls.filter((path) => path.startsWith('/api'));
    });
    expect(cachedApiUrls).toEqual([]);

    await context.setOffline(true);
    // A deep link works offline thanks to navigateFallback -> index.html, and
    // the shell (including the player bar) still renders.
    await page.goto('/files/Long');
    await expect(page.getByText('You are offline.')).toBeVisible();
    await expect(page.getByText('Could not load this folder.')).toBeVisible();
    await expect(page.getByTestId('player-bar')).toBeVisible();

    await page.goto('/files');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    await expect(page.getByText('You are offline.')).toBeVisible();
    await expect(page.getByText('Could not load this folder.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

    // Back online: data loads again through the same shell.
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(folderRow(page, 'Rock')).toBeVisible();
    await expect(page.getByText('You are offline.')).toHaveCount(0);
  });
});
