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

test('shows the structure of the inverter in 3D and its diagram', async ({ page }) => {
  await button(page, 'Transistores').click();
  const view = page.getByTestId('cell3d');
  await expect(view.locator('canvas')).toBeVisible();
  await expect(view.getByText('NMOS · corte')).toBeAttached();
  await button(page, 'A = 0').click();
  await page.getByRole('slider', { name: 'Instante' }).focus();
  await page.keyboard.press('End');
  await expect(view.getByText('NMOS · conduce')).toBeAttached();
  await expect(view.getByText('PMOS · corte')).toBeAttached();
  await expect(view.getByText(/^Y\s+0,00 V$/)).toBeAttached();
  // It has really been drawn, and at rest nothing else is.
  await expect(view).toHaveAttribute('data-refined', 'true');
  expect(Number(await view.getAttribute('data-frames'))).toBeGreaterThan(0);
  await page.waitForTimeout(900);
  const frames = await view.getAttribute('data-frames');
  await page.waitForTimeout(400);
  expect(await view.getAttribute('data-frames')).toBe(frames);

  // Only an illustration: it says so, and there are no values near it.
  await button(page, 'FinFET (ilustración)').click();
  await expect(page.getByText('Ilustración, sin simulación.')).toBeVisible();
  await expect(view).toHaveAttribute('data-refined', 'true');
  await expect(view.getByText('Aleta de silicio')).toBeAttached();
  await expect(button(page, 'A = 1')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(view.getByText(/ V$| µA$/)).toHaveCount(0);
  await expect(page.getByRole('slider', { name: 'Instante' })).toHaveCount(0);

  await button(page, 'Esquema').click();
  await expect(page.locator('.schematic')).toBeVisible();
  await expect(view).toHaveCount(0);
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
  await button(page, 'Placa').click();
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
      // Its contrast is measured when it can be read, not while it fades.
      await page.locator('.jump').evaluate((text) => {
        for (const fade of text.getAnimations()) {
          fade.pause();
          fade.currentTime = 2000;
        }
      });
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
    });
  }
}

test('a laboratory that cannot be downloaded leaves the rest working', async ({ page }) => {
  await page.route(/LogicLab/, (route) => route.abort());
  await button(page, 'Puertas').click();
  await expect(page.getByRole('alert')).toContainText('No se ha podido descargar esta parte');
  await expect(button(page, 'Reintentar')).toBeVisible();
  await button(page, 'Placa').click();
  await expect(page.locator('.canvas3d canvas')).toBeVisible();
  expect(problems.splice(0).length).toBeGreaterThan(0);
});

test('without its 3D view, the transistors are shown as a diagram', async ({ page }) => {
  await page.route(/Cell3D/, (route) => route.abort());
  await button(page, 'Transistores').click();
  await expect(page.getByRole('alert')).toContainText('No se ha podido descargar la vista 3D');
  await expect(page.getByRole('region', { name: 'Esquema de la celda' })).toBeVisible();
  expect(problems.splice(0).length).toBeGreaterThan(0);
});
