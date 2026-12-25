import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { configure } from './configure';

const DRAWN_MS = process.env.SOFTWARE_3D ? 60_000 : 20_000;

const status = (page: Page) => page.getByRole('region', { name: 'Ejecución' }).getByRole('status');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const code = (page: Page) => page.getByRole('textbox', { name: 'Código ensamblador' });
const nav = (page: Page) => page.getByRole('navigation', { name: 'Espacios de trabajo' });
const go = async (page: Page, name: string) => {
  await nav(page).getByRole('button', { name }).click();
  await expect(nav(page).getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
};
const NAMES = ['Ordenador', 'Electrónica', 'Procesador', 'Memoria', 'Programación', 'Depuración'];

let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await expect(status(page)).toHaveText('Listo para ejecutar');
});
test.afterEach(() => expect(problems).toEqual([]));

test('each space has its own panels over the same computer', async ({ page }) => {
  let loads = 0;
  page.on('load', () => loads++);
  await page.getByLabel('Abrir un ejemplo').selectOption('04-bucle');
  await go(page, 'Programación');
  await expect(page.locator('.viewport')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Escala' })).toHaveCount(0);
  expect((await page.locator('.program').boundingBox())!.width).toBeGreaterThan(700);
  await button(page, 'Instrucción').click();
  await go(page, 'Memoria');
  await expect(page.locator('.program')).toHaveCount(0);
  await expect(page.getByTestId('retired')).toHaveText('1');
  await expect(page.getByRole('region', { name: 'Contenido de la memoria' })).toBeVisible();
  // Every panel follows the machine, also those that were not there.
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  for (const name of ['Procesador', 'Depuración', 'Programación', 'Ordenador']) {
    await go(page, name);
    await expect(page.getByTestId('r2')).toHaveText('0x00000037');
    await expect(status(page)).toHaveText('Programa terminado');
  }
  expect(loads).toBe(0);
});

test('a program goes on running while the space changes', async ({ page }) => {
  await code(page).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('aqui: JMP aqui');
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  const cycles = async () => Number((await page.getByTestId('cycles').innerText()).replace(/\D/g, ''));
  let last = 0;
  for (const name of ['Depuración', 'Memoria', 'Procesador', 'Programación', 'Ordenador']) {
    await go(page, name);
    await expect(status(page)).toHaveText('En marcha');
    await expect.poll(cycles).toBeGreaterThan(last);
    last = await cycles();
  }
  await button(page, 'Pausar').click();
});

test('comes back after closing: space, panels, sizes, machine, cursor and place in the text', async ({ page, context }) => {
  await configure(page, 'Procesador', 'pipeline');
  await go(page, 'Depuración');
  await code(page).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(`${Array.from({ length: 200 }, (_, i) => `MOV R1, #${i}`).join('\n')}\nHALT`);
  await page.keyboard.press('Control+Home');
  for (let i = 0; i < 119; i++) await page.keyboard.press('ArrowDown');
  const scroller = page.locator('.cm-scroller');
  const top = await scroller.evaluate((element) => element.scrollTop);
  expect(top).toBeGreaterThan(500);
  const splitter = page.getByRole('separator', { name: 'Alto de la vista' });
  await splitter.focus();
  await page.keyboard.press('ArrowDown');
  await expect(splitter).toHaveAttribute('aria-valuenow', '65');
  await page.locator('.panels summary').click();
  await page.locator('.panels').getByLabel('Periféricos').check();
  await page.keyboard.press('Escape');
  await button(page, 'Dec').click();
  for (let i = 0; i < 6; i++) await button(page, 'Ciclo').click();
  // Going and coming back keeps the place too.
  await go(page, 'Memoria');
  await go(page, 'Depuración');
  await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(top - 40);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('asturia-silicon:point') ?? '')).toContain('"cycles":6');

  await page.close();
  const again = await context.newPage();
  again.on('pageerror', (error) => problems.push(error.message));
  await again.goto('/');
  await expect(nav(again).getByRole('button', { name: 'Depuración' })).toHaveAttribute('aria-current', 'page');
  await expect(again.getByRole('separator', { name: 'Alto de la vista' })).toHaveAttribute('aria-valuenow', '65');
  await expect(again.getByRole('heading', { name: 'Periféricos' })).toBeAttached();
  await expect(button(again, 'Dec')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(again, 'Etapas')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => again.locator('.cm-scroller').evaluate((element) => element.scrollTop)).toBeGreaterThan(top - 40);
  // Nothing has been executed until it is asked for.
  await expect(again.getByTestId('cycles')).toHaveText('0');
  await button(again, 'Repetir hasta ahí').click();
  await expect(again.getByTestId('cycles')).toHaveText('6');
  await expect(button(again, 'Repetir hasta ahí')).toHaveCount(0);
  await code(again).focus();
  await again.keyboard.type('X');
  await expect(again.locator('.cm-line', { hasText: 'XMOV R1, #119' })).toBeVisible();
});

test('each space keeps its camera, and the laboratories what was done in them', async ({ page }) => {
  const canvas = page.locator('.canvas3d canvas');
  await expect(canvas).toBeVisible();
  await button(page, 'Etiquetas').click();
  await button(page, 'Chip').click();
  await go(page, 'Procesador');
  await expect(button(page, 'Arquitectura')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Etiquetas')).toHaveAttribute('aria-pressed', 'true');
  await go(page, 'Electrónica');
  await page.getByRole('combobox', { name: 'Circuito' }).selectOption({ index: 1 });
  const input = page.locator('.lab-inputs button').first();
  await input.click();
  await expect(input).toHaveAttribute('aria-pressed', 'true');
  const circuit = await page.getByRole('combobox', { name: 'Circuito' }).inputValue();
  await button(page, 'Transistores').click();
  await button(page, 'A = 0').click();
  await go(page, 'Ordenador');
  await expect(button(page, 'Chip')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Etiquetas')).toHaveAttribute('aria-pressed', 'false');
  await go(page, 'Electrónica');
  await expect(button(page, 'A = 1')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Puertas').click();
  await expect(page.getByRole('combobox', { name: 'Circuito' })).toHaveValue(circuit);
  await expect(input).toHaveAttribute('aria-pressed', 'true');
  // It answers with its own circuit, not with the last one that was opened.
  await input.click();
  await expect(input).toHaveAttribute('aria-pressed', 'false');
});

test('works with the keyboard only', async ({ page }) => {
  await expect(page.locator('.canvas3d canvas')).toBeVisible();
  for (const [index, name] of NAMES.entries()) {
    await page.keyboard.press(`Alt+Digit${index + 1}`);
    await expect(nav(page).getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
  }
  // AltGr writes characters: it must not change the space.
  await code(page).focus();
  await page.keyboard.press('Control+Alt+Digit1');
  await expect(nav(page).getByRole('button', { name: 'Depuración' })).toHaveAttribute('aria-current', 'page');
  // The focus is not lost with the panel that had it.
  await page.keyboard.press('Alt+Digit4');
  await expect(nav(page).getByRole('button', { name: 'Memoria' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(nav(page).getByRole('button', { name: 'Programación' })).toHaveAttribute('aria-current', 'page');
  for (const [name, key] of [['Ancho del panel del programa', 'ArrowLeft']] as const) {
    const bar = page.getByRole('separator', { name });
    const before = Number(await bar.getAttribute('aria-valuenow'));
    await bar.focus();
    await page.keyboard.press(key);
    expect(Number(await bar.getAttribute('aria-valuenow'))).toBeLessThan(before);
  }
});

test('the separators follow the pointer and leave room for the centre', async ({ page }) => {
  await button(page, 'Hardware').click();
  const drag = async (name: string, dx: number, dy: number) => {
    const box = (await page.getByRole('separator', { name }).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + dx, box.y + dy, { steps: 6 });
    await page.mouse.up();
  };
  const size = async (selector: string) => (await page.locator(selector).boundingBox())!;
  const before = [await size('.program'), await size('.side'), await size('.scene')] as const;
  await drag('Ancho del panel del programa', 60, 0);
  await drag('Ancho del panel de hardware', -40, 0);
  await drag('Alto de la vista', 0, -150);
  expect((await size('.program')).width).toBeGreaterThan(before[0].width + 40);
  expect((await size('.side')).width).toBeGreaterThan(before[1].width + 20);
  expect((await size('.scene')).height).toBeLessThan(before[2].height - 100);
  await drag('Ancho del panel del programa', 3000, 0);
  expect((await size('.stage')).width).toBeGreaterThan(330);
  await page.locator('.panels summary').click();
  await button(page, 'Restaurar este espacio').click();
  await expect.poll(async () => (await size('.program')).width).toBeCloseTo(before[0].width, 0);
  await expect(page.locator('.side')).toHaveCount(0);
});

test('changing the space many times does not leak or slow down', async ({ page }) => {
  test.setTimeout(60_000);
  await button(page, 'Ciclo').click();
  for (let i = 0; i < 40; i++) await page.keyboard.press(`Alt+Digit${(i % 6) + 1}`);
  await page.keyboard.press('Alt+Digit1');
  await expect(page.locator('.canvas3d canvas')).toBeVisible();
  await expect(page.getByTestId('cycles')).toHaveText('1');
  await expect(page.locator('.canvas3d canvas:visible')).toHaveCount(1);
  await expect(page.getByText('no puede mostrar gráficos 3D')).toHaveCount(0);
});

test('the same 3D view serves every space, and does nothing out of sight', async ({ page }) => {
  const canvas = page.getByTestId('canvas3d');
  const frames = async () => Number(await canvas.getAttribute('data-frames'));
  await expect(canvas).toHaveAttribute('data-built', 'all', { timeout: DRAWN_MS });
  await canvas.evaluate((element) => ((window as unknown as { first: Element }).first = element));
  await expect(canvas).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
  await go(page, 'Programación');
  const out = () => page.evaluate(() => Number((window as unknown as { first: HTMLElement }).first.dataset.frames));
  const before = await out();
  // It neither draws nor follows the machine.
  await button(page, 'Ciclo').click();
  await button(page, 'Ciclo').click();
  await page.waitForTimeout(300);
  expect(await out()).toBe(before);
  await go(page, 'Procesador');
  await expect(canvas).toHaveCount(1);
  expect(await canvas.evaluate((element) => element === (window as unknown as { first: Element }).first)).toBe(true);
  await expect.poll(frames).toBeGreaterThan(before);
  // It is up to date, in the scale of this space, and answers.
  await expect(page.locator('.labels3d')).toContainText('PC');
  await expect(page.locator('.labels3d')).toContainText('Resultado');
  await go(page, 'Ordenador');
  await expect(page.locator('.labels3d')).toContainText('CPU');
  await expect(button(page, 'Placa')).toHaveAttribute('aria-pressed', 'true');
});

for (const [size, width, height] of [['desktop', 1440, 900], ['laptop', 1280, 720], ['phone', 390, 844]] as const) {
  test(`every space fits and is accessible: ${size}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await configure(page, 'Caché', 'si');
    for (const name of NAMES) {
      await go(page, name);
      const wide = await page.evaluate(() => {
        const limit = document.documentElement.clientWidth;
        const found = document.documentElement.scrollWidth > limit ? ['page'] : [];
        for (const panel of document.querySelectorAll('.stage, .panel, .controls')) if (panel.scrollWidth > panel.clientWidth + 1) found.push(panel.className);
        return found;
      });
      expect(wide, name).toEqual([]);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${name}: ${id}: ${nodes[0]?.html}`)).toEqual([]);
    }
  });
}
