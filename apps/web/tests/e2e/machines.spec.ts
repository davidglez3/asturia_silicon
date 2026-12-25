import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { applyMachine, openMachine } from './configure';

const panel = (page: Page) => page.getByRole('region', { name: 'Máquinas' });
const inUse = (page: Page) => panel(page).locator('li[aria-current]');
const act = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true }).click();

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
}

/** From the machine, as a user finds it. */
async function openLibrary(page: Page) {
  await open(page);
  await (await openMachine(page)).getByRole('button', { name: 'Mis máquinas' }).click();
  await expect(panel(page).getByRole('heading', { name: 'Máquinas' })).toBeFocused();
}

async function create(page: Page, name: string) {
  await act(page, 'Crear máquina');
  await page.getByLabel('Nombre de la máquina nueva').fill(name);
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name })).toBeVisible();
}

test('several machines, and all is there after coming back', async ({ page }) => {
  await openLibrary(page);
  await create(page, 'Rápida');
  await act(page, 'Usar Rápida');
  await expect(inUse(page)).toContainText('Rápida');
  await act(page, 'Configurar Rápida');
  const dialog = page.getByRole('dialog', { name: 'Máquina' });
  await dialog.getByLabel('Espera de la RAM').fill('0');
  await applyMachine(dialog);
  await expect(inUse(page)).toContainText('espera 0');
  await act(page, 'Duplicar Rápida');
  await act(page, 'Renombrar Rápida (copia)');
  await page.getByLabel('Nombre nuevo').fill('Tercera');
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name: 'Tercera' })).toBeVisible();
  await page.reload();
  await expect(inUse(page)).toContainText('Rápida');
  await expect(panel(page).locator('.machine-list > li')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /^Máquina Rápida/ })).toBeVisible();
});

test('a deleted machine comes back, also after coming back to the page', async ({ page }) => {
  await openLibrary(page);
  await create(page, 'Otra');
  await act(page, 'Borrar Mi máquina');
  await act(page, 'Borrar');
  await expect(inUse(page)).toContainText('Otra');
  await expect(panel(page).getByRole('button', { name: 'Borrar Otra' })).toBeDisabled();
  await act(page, 'Deshacer');
  await expect(inUse(page)).toContainText('Mi máquina');
  await act(page, 'Borrar Otra');
  await act(page, 'Borrar');
  await expect(panel(page).getByText('Has borrado «Otra».')).toBeVisible();
  await page.reload();
  await panel(page).getByText('Recuperar (1)').click();
  await act(page, 'Recuperar Otra');
  await expect(panel(page).getByRole('button', { name: 'Usar Otra' })).toBeVisible();
  await expect(panel(page).getByText(/^Recuperar \(/)).toHaveCount(0);
});

test('holding Enter does not delete for good', async ({ page }) => {
  await openLibrary(page);
  await create(page, 'Otra');
  await act(page, 'Borrar Otra');
  await act(page, 'Borrar');
  await panel(page).getByText('Recuperar (1)').click();
  await panel(page).getByRole('button', { name: 'Vaciar' }).focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(panel(page).getByText('Recuperar (1)')).toBeVisible();
});

test('a second window only looks', async ({ page, context }) => {
  await openLibrary(page);
  await create(page, 'Otra');
  const second = await context.newPage();
  await openLibrary(second);
  await expect(panel(second).getByText('Otra ventana está usando el proyecto')).toBeVisible();
  for (const name of ['Crear máquina', 'Usar Otra', 'Borrar Otra']) await expect(panel(second).getByRole('button', { name, exact: true })).toBeDisabled();
});

for (const [name, width, height] of [['desktop', 1440, 900], ['phone', 390, 844], ['small', 320, 568]] as const) {
  test(`fits, is accessible and works with the keyboard: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openLibrary(page);
    await page.keyboard.press('Tab');
    await expect(panel(page).getByRole('button', { name: 'Crear máquina' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.type('Una máquina con un nombre bastante largo para una pantalla pequeña');
    await page.keyboard.press('Enter');
    await expect(panel(page).getByRole('heading', { name: 'Máquinas' })).toBeFocused();
    await act(page, 'Borrar Mi máquina');
    const { violations } = await new AxeBuilder({ page }).include('.machines').analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(inUse(page)).toContainText('Mi máquina');
  });
}
