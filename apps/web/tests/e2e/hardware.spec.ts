import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('/');
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await page.getByLabel('Velocidad').selectOption('max');
});
test.afterEach(() => expect(problems).toEqual([]));

async function run(page: Page, example: string) {
  await page.getByLabel('Abrir un ejemplo').selectOption(example);
  await expect(page.getByText('Programa cargado')).toBeVisible();
  await button(page, 'Ejecutar').click();
  await expect(page.getByText('Programa terminado')).toBeVisible();
}

test('uses the console, the screen and the timer', async ({ page }) => {
  await run(page, '11-consola');
  await expect(page.getByTestId('console')).toHaveText('HOLA');
  await run(page, '12-interrupciones');
  await expect(page.getByTestId('r7')).toHaveText('0x00000005');
  await run(page, '13-pantalla');
  // The first pixel is black.
  await expect(page.getByRole('img', { name: '255 píxeles encendidos' })).toBeVisible();
  const corner = await page.locator('.devices canvas').evaluate((canvas: HTMLCanvasElement) => [
    ...canvas.getContext('2d')!.getImageData(15, 15, 1, 1).data,
  ]);
  expect(corner).toEqual([240, 0, 240, 255]);
});

test('types into the console', async ({ page }) => {
  await page.getByLabel('Velocidad').selectOption('2');
  await button(page, 'Microfase').click();
  await page.getByLabel('Texto para la consola').fill('hola');
  await page.keyboard.press('Enter');
  await expect(page.locator('.devices')).toContainText('4 por leer');
});

test('a cache saves cycles with a slow memory', async ({ page }) => {
  await page.getByLabel('Espera').selectOption('8');
  await run(page, '14-cache');
  const cycles = async () => Number((await page.getByTestId('cycles').textContent())!.replace(/\D/g, ''));
  const slow = await cycles();
  await page.getByRole('combobox', { name: 'Caché' }).selectOption('si');
  await run(page, '14-cache');
  expect(await cycles()).toBeLessThan(slow / 2);
  await expect(page.locator('.panel.cache caption').first()).toHaveText(/aciertos.*9\d %/);
  await button(page, 'Esquema').click();
  await expect(page.locator('[data-id="cpu.cache"]')).toBeVisible();
});

for (const [name, width, height] of [['desktop', 1440, 900], ['laptop', 1280, 720], ['phone', 390, 844]] as const) {
  test(`fits and is accessible with every device: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.getByRole('combobox', { name: 'Caché' }).selectOption('si');
    await run(page, '14-cache');
    await button(page, 'Esquema').click();
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll('html, .stage, .panel, .topbar')]
        .filter((item) => item.scrollWidth > item.clientWidth + 1)
        .map((item) => item.className || 'page'),
    );
    expect(wide).toEqual([]);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  });
}
