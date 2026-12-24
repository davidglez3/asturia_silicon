import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const canvas = (page: Page) => page.getByTestId('canvas3d');
const frames = async (page: Page) => Number(await canvas(page).getAttribute('data-frames'));

/** Waits until the view stops drawing. */
async function idle(page: Page) {
  let before = -1;
  await expect
    .poll(async () => {
      const now = await frames(page);
      const still = now === before;
      before = now;
      return still;
    }, { intervals: [200] })
    .toBe(true);
  return before;
}

let problems: string[];

test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text());
  });
});

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await expect(page.locator('.canvas3d canvas')).toBeVisible();
}

/** Driver notes about slow test readbacks are not problems of the page. */
const relevant = () => problems.filter((text) => !/GPU stall|GL Driver Message/.test(text));

test('draws only when something changes', async ({ page }) => {
  await open(page);
  const before = await idle(page);
  await page.waitForTimeout(500);
  expect(await frames(page)).toBe(before);
  await button(page, 'Microfase').click();
  await expect.poll(() => frames(page)).toBeGreaterThan(before);
  await idle(page);
  expect(relevant()).toEqual([]);
});

test('selects with a click but not when dragging', async ({ page }) => {
  await open(page);
  await idle(page);
  const label = page.locator('.labels3d span', { hasText: 'RAM' });
  const box = (await label.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height + 40];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: 'CPU', exact: true })).toBeVisible();
  await button(page, 'Sistema').click();
  await idle(page);
  await page.mouse.click(x, y);
  await expect(page.getByRole('heading', { name: 'RAM', exact: true })).toBeVisible();
});

test('zooms into the CPU and back', async ({ page }) => {
  await open(page);
  const registers = page.locator('.labels3d span', { hasText: 'Registros' });
  await expect(registers).toBeHidden();
  await button(page, 'Interior de la CPU').click();
  await expect(registers).toBeVisible();
  await expect(button(page, 'Interior de la CPU')).toHaveAttribute('aria-pressed', 'true');
  for (let i = 0; i < 3; i++) {
    await button(page, 'Alejar').click();
    await idle(page);
  }
  await expect(registers).toBeHidden();
  await expect(button(page, 'Sistema')).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('navigation').getByRole('button', { name: 'ALU' }).click();
  await button(page, 'Aislar selección').click();
  await expect(page.locator('.labels3d span:visible')).toHaveText(['ALU']);
  await button(page, 'Etiquetas').click();
  await expect(page.locator('.labels3d span:visible')).toHaveCount(0);
});

test('can be opened many times without leaking contexts', async ({ page }) => {
  await open(page);
  // Chrome warns when more than 16 contexts are alive.
  for (let i = 0; i < 20; i++) {
    await button(page, 'Esquema').click();
    await expect(page.locator('.canvas3d canvas')).toHaveCount(0);
    await button(page, '3D').click();
    await expect(page.locator('.canvas3d canvas')).toBeVisible();
  }
  expect(relevant()).toEqual([]);
});

test('falls back to the diagram without WebGL2', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByText('no puede mostrar gráficos 3D')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Esquema de la máquina' })).toBeVisible();
  await button(page, 'Instrucción').click();
  await expect(page.getByTestId('retired')).toHaveText('1');
});

test('falls back if the graphics context is lost', async ({ page }) => {
  await open(page);
  await page.locator('.canvas3d canvas').evaluate((element: HTMLCanvasElement) => {
    element.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(page.getByText('La tarjeta gráfica ha dejado de responder.')).toBeVisible();
  await button(page, '3D').click();
  await expect(page.locator('.canvas3d canvas')).toBeVisible();
});

test('respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const before = await idle(page);
  await button(page, 'Microfase').click();
  await idle(page);
  await button(page, 'Interior de la CPU').click();
  await idle(page);
  // One or two drawings per action, not an animation.
  expect((await frames(page)) - before).toBeLessThanOrEqual(6);
});

test('explains a failed download and recovers', async ({ page }) => {
  await page.route('**/*.wasm', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByText('El simulador ha dejado de funcionar.')).toBeVisible();
  await page.unroute('**/*.wasm');
  await button(page, 'Reiniciar el simulador').click();
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
});

test('pulses last long enough to be seen step by step at any speed', async ({ page }) => {
  await open(page);
  await page.getByLabel('Velocidad').selectOption('1000000');
  await idle(page);
  await button(page, 'Microfase').click();
  // Still moving after a while, however slowly this computer draws.
  await page.waitForTimeout(200);
  const before = await frames(page);
  expect(before).toBeLessThan(await idle(page));
});
