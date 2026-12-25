import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { applyMachine, openMachine } from './configure';

const machines = (page: Page) => page.getByRole('region', { name: 'Máquinas', exact: true });
const panel = (page: Page) => page.getByRole('region', { name: 'Comparación', exact: true });
const row = (page: Page, name: string) => panel(page).getByRole('row', { name: new RegExp(`^${name}`) });
const compare = (page: Page) => panel(page).getByRole('button', { name: 'Comparar', exact: true });

/** Two machines, of which the second one is a pipeline. */
async function prepare(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await (await openMachine(page)).getByRole('button', { name: 'Mis máquinas' }).click();
  await page.getByRole('button', { name: 'Memoria', exact: true }).first().click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText('Hacen falta al menos dos máquinas');
  await expect(compare(page)).toBeDisabled();
  await machines(page).getByRole('button', { name: 'Crear máquina' }).click();
  await page.getByLabel('Nombre de la máquina nueva').fill('Rápida');
  await page.keyboard.press('Enter');
  await machines(page).getByRole('button', { name: 'Usar Rápida' }).click();
  await expect(machines(page).locator('li[aria-current]')).toContainText('Rápida');
  await machines(page).getByRole('button', { name: 'Configurar Rápida' }).click();
  const dialog = page.getByRole('dialog', { name: 'Máquina' });
  await dialog.getByLabel('Procesador', { exact: true }).selectOption({ label: 'Pipeline' });
  await applyMachine(dialog);
}

test('compares two machines, and the result stays and can be repeated', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await prepare(page);
  await compare(page).click();
  await expect(row(page, 'Ciclos Medida')).toBeVisible();
  await expect(row(page, 'Estado final')).toContainText('Igual');
  await expect(panel(page).getByRole('heading', { name: 'Comparación' })).toBeFocused();
  await expect(row(page, 'Instrucciones descartadas')).toContainText('No hay');
  await expect(panel(page)).toContainText('no modela la frecuencia');
  const cycles = await row(page, 'Ciclos Medida').innerText();
  // The machine in use has not moved.
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();

  // The other machine tells the same number of cycles by itself.
  const cell = (await row(page, 'Ciclos Medida').getByRole('cell').first().innerText()).trim();
  await page.getByRole('button', { name: /^Ejecutar/ }).first().click();
  await expect(page.getByText(new RegExp(`(^|\\D)${cell}(\\D|$)`)).first()).toBeVisible();

  await page.reload();
  await expect(panel(page).locator('.experiment-list > li')).toHaveCount(1);
  await panel(page).locator('.experiment-list summary').click();
  expect(await row(page, 'Ciclos Medida').innerText()).toBe(cycles);
  await panel(page).getByRole('button', { name: 'Repetir y comprobar' }).click();
  await expect(panel(page)).toContainText('sale exactamente lo mismo');

  const download = page.waitForEvent('download');
  await panel(page).getByRole('button', { name: 'Descargar CSV' }).click();
  expect(await readFile(await (await download).path(), 'utf8')).toMatch(/"Métrica";"Tipo";"Rápida";"Mi máquina"/);

  await panel(page).getByRole('button', { name: 'Borrar' }).click();
  await expect(panel(page).locator('.experiment-list > li')).toHaveCount(0);
  await panel(page).getByRole('button', { name: /^Recuperar/ }).click();
  await expect(panel(page).locator('.experiment-list > li')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('an endless program can be cancelled, and leaves nothing', async ({ page }) => {
  await page.goto('/');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText('x: JMP x');
  await prepare(page);
  // As soon as it can be: by hand it could have ended before.
  await panel(page).evaluate((section) => {
    new MutationObserver((_, observer) => {
      const cancel = [...section.querySelectorAll('button')].find(({ textContent }) => textContent === 'Cancelar');
      if (cancel) observer.disconnect();
      cancel?.click();
    }).observe(section, { childList: true, subtree: true });
  });
  await compare(page).click();
  await expect(panel(page).getByRole('alert')).toContainText('Experimento cancelado');
  await expect(panel(page).locator('.experiment-list > li')).toHaveCount(0);

  // And without cancelling, it stops at the limit, and says so.
  await compare(page).click();
  await expect(row(page, 'Final')).toContainText('Sin terminar');
  await expect(row(page, 'Estado final')).toContainText('No se compara');
  await expect(panel(page)).toContainText('sus cifras son de un trabajo a medias');
});

test('is accessible, with results', async ({ page }) => {
  await prepare(page);
  await compare(page).click();
  await expect(row(page, 'Estado final')).toBeVisible();
  // Comparing needs all the columns in view.
  const isCut = await panel(page).locator('.results').evaluate((results) => results.scrollWidth > results.clientWidth);
  expect(isCut).toBe(false);
  const { violations } = await new AxeBuilder({ page }).include('.experiments').analyze();
  expect(violations).toEqual([]);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await panel(page).screenshot({ path: 'test-results/comparison.png' });
});
