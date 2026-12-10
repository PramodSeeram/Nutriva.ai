import { expect, test } from '@playwright/test';
import { INVITE_CODE } from './env';

// Next.js renders its own empty role="alert" route announcer, so match ours by content.
const appAlert = (page: import('@playwright/test').Page) =>
  page.getByRole('alert').filter({ hasText: /\S/ });

test('new member verifies invite, onboards with a blank budget and uses the dashboard', async ({ page }) => {
  await page.goto('/login');
  const invite = page.locator('#invite-code');
  await invite.fill('wrong-code');
  await page.getByRole('button', { name: 'Verify invite' }).click();
  await expect(appAlert(page)).toBeVisible();

  await invite.fill(INVITE_CODE);
  await page.getByRole('button', { name: 'Verify invite' }).click();
  await page.locator('#login-email').fill(`e2e-${Date.now()}@family.local`);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/onboarding/);

  // Empty form is rejected with a clear message instead of saving placeholder stats.
  await page.getByRole('button', { name: /Save & Open Dashboard/ }).click();
  await expect(appAlert(page)).toContainText('name');

  await page.locator('#ob-name').fill('Ravi Test');
  await page.locator('#ob-age').fill('32');
  await page.locator('#ob-height').fill('175');
  await page.locator('#ob-weight').fill('82');
  await page.locator('#ob-target').fill('76');
  await page.getByRole('button', { name: /Save & Open Dashboard/ }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole('heading', { name: /Ravi/ })).toBeVisible();

  await page.getByRole('button', { name: 'Add one glass of water' }).click();
  await expect(page.getByRole('article', { name: 'Water' })).toContainText('0.25');

  // Returning member skips onboarding.
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard/);
});
