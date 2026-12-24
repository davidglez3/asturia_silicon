import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
});
test.afterEach(() => expect(problems).toEqual([]));

test('adds with gates and replays the carry', async ({ page }) => {
  await button(page, 'Puertas').click();
  await page.getByLabel('Circuito').and(page.locator('select')).selectOption('adder4');
  for (const name of ['A0', 'A1', 'A2', 'A3', 'Cin']) await button(page, `${name} = 0`).click();
  await expect(page.getByText('15 + 0 + 1 = 16')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('S0 = 0, S1 = 0, S2 = 0, S3 = 0, C3 = 1');
  const time = page.getByRole('slider', { name: 'Instante' });
  await expect(time).toHaveAttribute('aria-valuetext', '16 unidades');
  await time.focus();
  await page.keyboard.press('Home');
  const waves = page.getByRole('group', { name: 'Señales en el tiempo' });
  await expect(waves.locator('.wave').filter({ hasText: 'C3' }).locator('.reading')).toHaveText('0');
  await button(page, 'Ver a cámara lenta').click();
  await expect(time).toHaveAttribute('aria-valuetext', '16 unidades', { timeout: 8000 });
  await expect(waves.locator('.wave').filter({ hasText: 'C3' }).locator('.reading')).toHaveText('1');
});

test('stores a bit with transistors', async ({ page }) => {
  await button(page, 'Transistores').click();
  await page.getByLabel('Celda').and(page.locator('select')).selectOption('sram');
  await button(page, 'D = 0').click();
  await button(page, 'WL = 0').click();
  await expect(page.getByRole('status')).toHaveText("Q = 1, Q' = 0");
  await button(page, 'WL = 1').click();
  await button(page, 'D = 1').click();
  await expect(page.getByRole('status')).toHaveText("Q = 1, Q' = 0");
  await expect(page.getByText(/Carga tomada de la alimentación/)).toBeVisible();
});

test('does not lose changes made in a hurry', async ({ page }) => {
  await button(page, 'Puertas').click();
  await expect(button(page, 'A = 0')).toBeVisible();
  await page.evaluate(() => {
    const find = () => [...document.querySelectorAll('button')].find((item) => item.textContent === 'A = 0');
    const select = document.querySelector<HTMLSelectElement>('.lab select')!;
    for (const id of ['mux', 'gates']) {
      select.value = id;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    find()?.click();
  });
  await button(page, 'A = 0').click();
  await expect(button(page, 'A = 1')).toBeVisible();
  // Twice before the reply: back where it was.
  await button(page, 'A = 1').evaluate((item: HTMLElement) => {
    item.click();
    item.click();
  });
  await expect(page.getByRole('group', { name: 'Señales en el tiempo' })).toBeVisible();
  await expect(button(page, 'A = 1')).toBeVisible();
});

test('says when no gate reacts', async ({ page }) => {
  await button(page, 'Puertas').click();
  await page.getByLabel('Circuito').and(page.locator('select')).selectOption('d-latch');
  await button(page, 'D = 0').click();
  await expect(page.getByText(/ninguna puerta modifica su salida/)).toBeVisible();
});

test('the text of the largest cell can be read on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, 'Transistores').click();
  await page.getByLabel('Celda').and(page.locator('select')).selectOption('sram');
  const scale = await page
    .locator('.schematic')
    .evaluate((svg: SVGSVGElement) => svg.getBoundingClientRect().width / svg.viewBox.baseVal.width);
  expect(scale).toBeGreaterThanOrEqual(1);
});

test('the computer keeps its state', async ({ page }) => {
  await button(page, 'Ciclo').click();
  await button(page, 'Puertas').click();
  await expect(page.getByLabel('Procesador')).toHaveCount(0);
  await page.keyboard.press('F9');
  await button(page, 'Ordenador').click();
  await expect(page.getByTestId('cycles')).toHaveText('1');
  await expect(page.locator('.canvas3d canvas')).toBeVisible();
});

for (const [name, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]] as const) {
  for (const scale of ['Puertas', 'Transistores']) {
    test(`fits and is accessible: ${name}, ${scale}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await button(page, scale).click();
      await button(page, 'A = 0').click();
      await expect(page.locator('.wave').first()).toBeVisible();
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wide).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
    });
  }
}
