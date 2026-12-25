import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const editor = (page: Page) => page.locator('.program .cm-content');

async function openPanel(page: Page) {
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await page.getByText('Archivos del proyecto', { exact: true }).click();
}

async function create(page: Page, name: string, text: string) {
  await button(page, 'Archivo nuevo').click();
  await page.getByLabel('Nombre del archivo').fill(name);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: new RegExp(`^${name}`) }).first()).toBeVisible();
  await editor(page).click();
  await page.keyboard.type(text);
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openPanel(page);
});

test('a deleted file is recovered after coming back, and so is an older version', async ({ page }) => {
  await create(page, 'notas.md', 'primera');
  await page.reload();
  await openPanel(page);
  await expect(editor(page)).toHaveText('primera');
  await editor(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('segunda');
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
  await page.locator('.files .file').click();
  await button(page, 'Borrar').click();
  await button(page, 'Borrar').click();
  await expect(page.locator('.files .file')).toHaveCount(0);
  await page.reload();
  await openPanel(page);
  await page.getByText('Historial y recuperación').click();
  await page.locator('.history').getByRole('button', { name: /^notas\.md/ }).click();
  await expect(page.getByText('volverá a crearse')).toBeVisible();
  await button(page, 'Recuperar esta versión').click();
  await page.locator('.files .file').click();
  await expect(editor(page)).toHaveText('segunda');
  await page.getByLabel('Mostrar').selectOption({ label: 'Versiones de notas.md' });
  await page.locator('.history').getByRole('button', { name: /antes de la edición/ }).click();
  await expect(page.locator('.comparison pre [data-kind]')).toHaveText([/Volvería: .*primera/, /Se quitaría: .*segunda/]);
  const { violations } = await new AxeBuilder({ page }).include('.history').analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  await button(page, 'Recuperar esta versión').click();
  await expect(editor(page)).toHaveText('primera');
});

test('undo is there after coming back', async ({ page }) => {
  await create(page, 'notas.md', 'importante');
  await page.locator('.files .file').click();
  await button(page, 'Borrar').click();
  await button(page, 'Borrar').click();
  await expect(page.locator('.files .file')).toHaveCount(0);
  await page.reload();
  await openPanel(page);
  await button(page, 'Deshacer el borrado de notas.md').click();
  await page.locator('.files .file').click();
  await expect(editor(page)).toHaveText('importante');
  await page.reload();
  await openPanel(page);
  await expect(button(page, 'Rehacer el borrado de notas.md')).toBeVisible();
});

test('the panel fits in a small screen', async ({ page }) => {
  await create(page, 'un-nombre-de-archivo-bastante-largo.md', 'x');
  await page.locator('.files .file').click();
  await button(page, 'Borrar').click();
  await button(page, 'Borrar').click();
  await expect(button(page, /^Deshacer el borrado/)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByText('Historial y recuperación').click();
  await page.locator('.history').getByRole('button', { name: /^un-nombre/ }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env.SHOT) await page.locator('.history').screenshot({ path: `${process.env.SHOT}/history.png` });
});
