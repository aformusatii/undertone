import { expect, type Page, test } from '@playwright/test';
import { saveScreenshot, uniqueEmail, visibleEmails, waitForList } from './helpers.ts';

async function fillUserForm(page: Page, values: { firstName: string; lastName: string; email: string }) {
  await page.getByLabel('First name').fill(values.firstName);
  await page.getByLabel('Last name').fill(values.lastName);
  await page.getByLabel('Email').fill(values.email);
}

test.describe('users CRUD', () => {
  test('adds, edits and deletes a user', async ({ page }, testInfo) => {
    const email = uniqueEmail(`crud.${testInfo.project.name}`);

    // --- Add ---------------------------------------------------------------
    await page.goto('/users');
    await waitForList(page);
    await page.getByRole('link', { name: 'Add user' }).click();
    await expect(page).toHaveURL(/\/users\/new$/);

    await fillUserForm(page, { firstName: 'Playwright', lastName: 'Tester', email });
    await page.getByLabel('Role').click();
    await page.getByRole('option', { name: 'Editor' }).click();
    await saveScreenshot(page, testInfo, 'user-form');
    await page.getByRole('button', { name: 'Create user' }).click();

    await expect(page.getByText('Playwright Tester was added.')).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    // Newest first: the new user is the first row.
    await expect.poll(async () => (await visibleEmails(page))[0]).toBe(email);

    // --- Edit --------------------------------------------------------------
    await page.getByRole('link', { name: 'Edit Playwright Tester' }).click();
    await expect(page).toHaveURL(/\/users\/\d+\/edit$/);
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await page.getByLabel('Last name').fill('Edited');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Playwright Edited was updated.')).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    await expect(
      page.getByText('Playwright Edited', { exact: true }).filter({ visible: true }),
    ).toBeVisible();

    // --- Delete ------------------------------------------------------------
    await page.getByRole('button', { name: 'Delete Playwright Edited' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Delete Playwright Edited?');
    await saveScreenshot(page, testInfo, 'delete-dialog', { fullPage: false });

    // Cancel keeps the user.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect(await visibleEmails(page)).toContain(email);

    await page.getByRole('button', { name: 'Delete Playwright Edited' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete user' }).click();
    await expect(page.getByText('Playwright Edited was deleted.')).toBeVisible();
    await expect.poll(() => visibleEmails(page)).not.toContain(email);
  });

  test('shows client-side validation errors inline', async ({ page }) => {
    await page.goto('/users/new');
    await page.getByRole('button', { name: 'Create user' }).click();
    await expect(page.getByText('First name is required')).toBeVisible();
    await expect(page.getByText('Last name is required')).toBeVisible();
    await expect(page.getByText('Email is required')).toBeVisible();
    await expect(page.getByLabel('First name')).toHaveAttribute('aria-invalid', 'true');
  });

  test('shows the server 409 (duplicate email) inline under the email field', async ({ page }, testInfo) => {
    // The seed always contains this user.
    await page.goto('/users/new');
    await fillUserForm(page, { firstName: 'Dup', lastName: 'Licate', email: 'ada.lovelace.1@example.com' });
    await page.getByRole('button', { name: 'Create user' }).click();

    await expect(page.getByText('This email is already in use.')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Email')).toBeFocused();
    await expect(page).toHaveURL(/\/users\/new$/);
    await saveScreenshot(page, testInfo, 'form-duplicate-email');
  });

  test('shows "not found" for an unknown user', async ({ page }) => {
    await page.goto('/users/999999/edit');
    await expect(page.getByRole('heading', { name: 'User not found' })).toBeVisible();
  });
});
