import { expect, test } from '@playwright/test';
import { isMobile, saveScreenshot, visibleEmails, waitForList } from './helpers.ts';

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

test.describe('users list', () => {
  test('shows the first page with default sort (newest first)', async ({ page }, testInfo) => {
    await page.goto('/users');
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
    await expect(page.getByText(/^Showing/)).toHaveText(/Showing 1–10 of \d+/);
    expect(await visibleEmails(page)).toHaveLength(10);
    await saveScreenshot(page, testInfo, 'users-list');
  });

  test('paginates, keeps the page in the URL and survives reload', async ({ page }) => {
    await page.goto('/users');
    await waitForList(page);
    const firstPage = await visibleEmails(page);

    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/[?&]page=2/);
    await expect(page.getByText(/^Showing/)).toHaveText(/Showing 11–20 of/);
    const secondPage = await visibleEmails(page);
    expect(secondPage).toHaveLength(10);
    expect(secondPage.some((email) => firstPage.includes(email))).toBe(false);

    await page.reload();
    await expect(page.getByText(/^Showing/)).toHaveText(/Showing 11–20 of/);
    expect(await visibleEmails(page)).toEqual(secondPage);

    // Browser Back returns to page 1.
    await page.goBack();
    await expect(page.getByText(/^Showing/)).toHaveText(/Showing 1–10 of/);
  });

  test('changes the page size and resets to page 1', async ({ page }) => {
    await page.goto('/users?page=3');
    await waitForList(page);
    await page.getByLabel('Rows').click();
    await page.getByRole('option', { name: '25' }).click();
    await expect(page).toHaveURL(/pageSize=25/);
    await expect(page).not.toHaveURL(/page=3/);
    await expect(page.getByText(/^Showing/)).toHaveText(/Showing 1–25 of/);
    expect(await visibleEmails(page)).toHaveLength(25);
  });

  test('sorts by email in both directions', async ({ page }, testInfo) => {
    await page.goto('/users');
    await waitForList(page);

    if (isMobile(testInfo)) {
      await page.getByLabel('Sort by').click();
      await page.getByRole('option', { name: 'Email (A → Z)' }).click();
    } else {
      await page.getByRole('button', { name: /^Email/ }).click();
      await expect(page.getByRole('columnheader', { name: /Email/ })).toHaveAttribute(
        'aria-sort',
        'ascending',
      );
    }
    await expect(page).toHaveURL(/sortBy=email&sortDir=asc/);
    const ascending = await visibleEmails(page);
    expect(ascending).toEqual([...ascending].sort(byCodeUnit));

    if (isMobile(testInfo)) {
      await page.getByLabel('Sort by').click();
      await page.getByRole('option', { name: 'Email (Z → A)' }).click();
    } else {
      await page.getByRole('button', { name: /^Email/ }).click();
      await expect(page.getByRole('columnheader', { name: /Email/ })).toHaveAttribute(
        'aria-sort',
        'descending',
      );
    }
    // sortDir=desc is the default, and default values are stripped from the
    // URL, so only sortBy remains.
    await expect(page).toHaveURL(/\/users\?sortBy=email$/);
    const descending = await visibleEmails(page);
    expect(descending).toEqual([...descending].sort(byCodeUnit).reverse());
    await saveScreenshot(page, testInfo, 'users-sorted');
  });

  test('restores the full state from a shared link', async ({ page }, testInfo) => {
    await page.goto('/users?page=2&pageSize=25&sortBy=email&sortDir=asc');
    await expect(page.getByText(/^Showing/)).toHaveText(/Showing 26–\d+ of/);
    await expect(page.getByLabel('Rows')).toHaveText('25');
    if (isMobile(testInfo)) {
      await expect(page.getByLabel('Sort by')).toHaveText('Email (A → Z)');
    } else {
      await expect(page.getByRole('columnheader', { name: /Email/ })).toHaveAttribute(
        'aria-sort',
        'ascending',
      );
    }
    const emails = await visibleEmails(page);
    expect(emails).toEqual([...emails].sort(byCodeUnit));
  });

  test('falls back to defaults for invalid URL values', async ({ page }) => {
    await page.goto('/users?page=-3&pageSize=999&sortBy=password&sortDir=up');
    await expect(page.getByText(/^Showing/)).toHaveText(/Showing 1–10 of/);
    await expect(page.getByLabel('Rows')).toHaveText('10');
  });

  test('sortable headers work with the keyboard', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'Mobile uses the sort select instead of headers');
    await page.goto('/users');
    await waitForList(page);
    const roleHeader = page.getByRole('button', { name: /^Role/ });
    await roleHeader.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/sortBy=role&sortDir=asc/);
    await expect(page.getByRole('columnheader', { name: /Role/ })).toHaveAttribute('aria-sort', 'ascending');
  });

  test('hides low-priority columns on tablet and shows them on desktop', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'Mobile shows cards, not a table');
    await page.goto('/users');
    await waitForList(page);
    const created = page.getByRole('columnheader', { name: /Created/ });
    if (testInfo.project.name === 'tablet') await expect(created).toBeHidden();
    else await expect(created).toBeVisible();
  });

  test('interactive controls are at least 44px tall', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop', 'Touch target rule applies to touch layouts');
    await page.goto('/users');
    await waitForList(page);
    const controls = page.getByRole('main').locator('button:visible, a:visible, [role="combobox"]:visible');
    for (const box of await controls.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    )) {
      expect(box).toBeGreaterThanOrEqual(44);
    }
  });
});
