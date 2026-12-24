import { expect, test } from '@playwright/test';

test('shows, separates and isolates the parts', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    if (!/^(http:\/\/localhost|blob:|data:)/.test(request.url())) problems.push(request.url());
  });
  await page.goto('/');
  const view = page.getByTestId('view');
  await expect(view).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  const list = page.getByRole('list', { name: 'Piezas' });
  await expect(list.getByRole('button')).toHaveCount(9);
  await list.getByRole('button', { name: 'Tarjeta gráfica' }).click();
  await expect(page.getByRole('heading', { name: 'Tarjeta gráfica' })).toBeVisible();
  await expect(page.getByText('Ilustración, sin simulación')).toBeVisible();
  const still = () => expect(view).toHaveAttribute('data-refined', 'true', { timeout: 30_000 });
  await still();
  const whole = await view.screenshot();
  await page.getByRole('button', { name: 'Aislar pieza' }).click();
  await still();
  const alone = await view.screenshot();
  expect(alone.equals(whole)).toBe(false);
  await page.getByRole('button', { name: 'Aislar pieza' }).click();
  await page.getByLabel('Separar piezas').fill('100');
  await still();
  expect((await view.screenshot()).equals(whole)).toBe(false);
  expect(problems).toEqual([]);
});
