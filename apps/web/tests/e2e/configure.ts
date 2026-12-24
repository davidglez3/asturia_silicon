import type { Page } from '@playwright/test';

/** Changes a setting of the machine, as a user does. */
export async function configure(page: Page, name: string, value: string): Promise<void> {
  const settings = page.locator('.settings');
  await settings.locator('summary').click();
  await settings.getByLabel(name).selectOption(value);
  await page.keyboard.press('Escape');
}
