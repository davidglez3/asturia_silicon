import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { configure } from './configure';

const status = (page: Page) => page.getByRole('region', { name: 'Ejecución' }).getByRole('status');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await expect(status(page)).toHaveText('Listo para ejecutar');
  // The 3D view is downloaded separately.
  await expect(page.locator('.canvas3d canvas')).toBeVisible();
});

test.afterEach(() => expect(problems).toEqual([]));

test('runs an example at full speed', async ({ page }) => {
  await page.getByLabel('Abrir un ejemplo').selectOption('04-bucle');
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  await expect(page.getByTestId('r2')).toHaveText('0x00000037');
  await button(page, 'Dec').click();
  await expect(page.getByTestId('r2')).toHaveText('55');
  await expect(button(page, 'Ejecutar')).toBeDisabled();
  await button(page, 'Reiniciar').click();
  await expect(page.getByTestId('r2')).toHaveText('0');
  await expect(button(page, 'Ejecutar')).toBeEnabled();
});

test('steps through an instruction', async ({ page }) => {
  await button(page, 'Microfase').click();
  await expect(page.getByTestId('next')).toHaveText('Fetch · Settle');
  await expect(page.getByText('La CPU pide leer 0x00000000.')).toBeVisible();
  await button(page, 'Ciclo').click();
  await expect(page.getByTestId('cycles')).toHaveText('1');
  await button(page, 'Instrucción').click();
  await expect(page.getByTestId('retired')).toHaveText('1');
  await expect(page.getByTestId('r1')).toHaveText('0x00000007');
});

test('an endless program does not block the page', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Código ensamblador' });
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('aqui: JMP aqui');
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('En marcha');
  const cycles = () => page.getByTestId('cycles').innerText();
  const before = await cycles();
  await expect.poll(cycles).not.toBe(before);
  await button(page, 'Pausar').click();
  await expect(status(page)).toHaveText('En pausa');
  const paused = await cycles();
  await page.waitForTimeout(300);
  expect(await cycles()).toBe(paused);
});

test('shows errors in the program and recovers', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Código ensamblador' });
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('NOP\nMOV R9, #1');
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('.cm-line')).toHaveCount(2);
  await expect(page.getByText('Línea 2, columna 5: se esperaba un registro de R0 a R7')).toBeVisible();
  await expect(status(page)).toHaveText('El programa tiene un error');
  await expect(page.locator('.cm-lintRange-error')).toHaveCount(1);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('MOV R1, #1\nLOAD R2, [R1]\nHALT');
  await page.keyboard.press('F10');
  await page.keyboard.press('F10');
  await expect(status(page)).toHaveText('Fallo: la dirección 0x00000001 no es múltiplo del tamaño del dato');
});

test('is usable with the keyboard only', async ({ page }) => {
  await page.keyboard.press('F9');
  await expect(page.getByTestId('next')).toHaveText('Fetch · Settle');
  await page.keyboard.press('Shift+F9');
  await page.keyboard.press('F10');
  await expect(page.getByTestId('retired')).toHaveText('1');

  // Breakpoint on the third instruction, from the editor.
  await page.getByRole('textbox', { name: 'Código ensamblador' }).focus();
  await page.keyboard.press('Control+Home');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('F7');
  await page.getByLabel('Velocidad').selectOption('max');
  await page.keyboard.press('F8');
  await expect(status(page)).toHaveText('Detenido en un breakpoint');
  await expect(page.getByTestId('pc')).toHaveText('0x00000008');

  await button(page, 'Esquema').click();
  const alu = page.locator('.part[data-id="cpu.alu"]');
  await alu.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'ALU' })).toBeVisible();
  await expect(alu).toHaveAttribute('aria-pressed', 'true');
});

test('breakpoints follow the text and stop every iteration', async ({ page }) => {
  await page.getByLabel('Abrir un ejemplo').selectOption('10-breakpoint');
  await page.getByRole('textbox', { name: 'Código ensamblador' }).focus();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('NOP\n');
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(page.getByTestId('pc')).toHaveText('0x0000000C');
  await expect(page.locator('.cm-running')).toContainText('SHL');
  await button(page, 'Ejecutar').click();
  await expect(page.getByTestId('r1')).toHaveText('0x00000002');
});

test('editing while running does not move breakpoints of the loaded program', async ({ page }) => {
  await page.getByRole('textbox', { name: 'Código ensamblador' }).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('; uno\na: NOP\nJMP a\nHALT');
  // HALT, on line 4, is never reached.
  await page.keyboard.press('F7');
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('En marcha');
  // Without the comment, HALT is on line 3, which was JMP when loading.
  await page.getByRole('textbox', { name: 'Código ensamblador' }).focus();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Delete');
  await expect(page.getByText('Breakpoint en la línea 3.')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(status(page)).toHaveText('En marcha');
});

test('shows the stages of the pipeline', async ({ page }) => {
  await page.getByLabel('Abrir un ejemplo').selectOption('07-lectura');
  await configure(page, 'Procesador', 'pipeline');
  await expect(button(page, 'Etapas')).toHaveAttribute('aria-pressed', 'true');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+F9');
  await expect(page.getByTestId('cycles')).toHaveText('7');
  const chart = page.getByRole('region', { name: 'Instrucciones por ciclo' });
  await expect(chart.getByRole('row')).toHaveCount(8);
  await expect(chart.getByRole('row').nth(1)).toHaveText(/MOV R1, #128\s*IFIDEXMEMWB/);
  await expect(chart.getByRole('columnheader', { name: '6', exact: true })).toBeInViewport();
  await expect(chart.getByRole('row').last()).toBeInViewport();
  // A new column is visible from the first microphase.
  await button(page, 'Microfase').click();
  await expect(chart.getByRole('columnheader', { name: '7', exact: true })).toBeInViewport();
  await page.keyboard.press('Shift+F9');
  // The machine is the same in the other views.
  await button(page, 'Esquema').click();
  await expect(page.getByText('5 etapas a la vez')).toBeVisible();
  await button(page, 'Etapas').click();
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  await expect(page.getByTestId('r3')).toHaveText('0x0000002A');
  await expect(page.getByTestId('cycles')).toHaveText('43');

  await configure(page, 'Procesador', 'pipeline-stalls');
  await button(page, 'Ejecutar').click();
  await expect(page.getByTestId('cycles')).toHaveText('53');

  await configure(page, 'Procesador', 'multicycle');
  await expect(button(page, 'Etapas')).toHaveCount(0);
  await expect(page.locator('.viewport .diagram')).toBeVisible();
  await button(page, 'Ejecutar').click();
  await expect(page.getByTestId('cycles')).toHaveText('99');
  await button(page, 'Esquema').click();
  await configure(page, 'Procesador', 'pipeline');
  await expect(button(page, 'Etapas')).toHaveAttribute('aria-pressed', 'true');
});

test('restores a modified example', async ({ page }) => {
  await expect(button(page, 'Restaurar ejemplo')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Código ensamblador' }).click();
  await page.keyboard.type('NOP ');
  await button(page, 'Restaurar ejemplo').click();
  await expect(button(page, 'Restaurar ejemplo')).toHaveCount(0);
  await expect(page.getByText('Programa cargado')).toBeVisible();
});

test('reaches the controls with the Tab key', async ({ page }) => {
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Saltar a los controles' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(button(page, 'Ejecutar')).toBeFocused();
  // The editor must not trap the keyboard.
  await page.getByRole('textbox', { name: 'Código ensamblador' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: 'Código ensamblador' })).not.toBeFocused();
});

test('inspects memory and components', async ({ page }) => {
  await page.getByLabel('Abrir un ejemplo').selectOption('06-escritura');
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  await page.getByLabel('Dirección', { exact: true }).fill('0x104');
  await button(page, 'Ir').click();
  await expect(page.getByTestId('m272')).toHaveText('0x00000010');
  await page.getByLabel('Dirección', { exact: true }).fill('0x10000');
  await button(page, 'Ir').click();
  await expect(page.getByText('Escribe una dirección entre 0x0 y 0xFFFF.')).toBeVisible();

  await button(page, 'Hardware').click();
  await page.getByRole('navigation').getByRole('button', { name: 'RAM', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'RAM', exact: true })).toBeVisible();
  await expect(page.locator('.history')).toContainText('Memoria 0x00000110: 0x00000000 → 0x00000010');
});

test('keeps the program after reloading', async ({ page }) => {
  await page.getByRole('textbox', { name: 'Código ensamblador' }).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('MOV R4, #44');
  await page.reload();
  await expect(status(page)).toHaveText('Listo para ejecutar');
  await button(page, 'Instrucción').click();
  await expect(page.getByTestId('r4')).toHaveText('0x0000002C');
});

test('makes no requests while simulating', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.getByLabel('Velocidad').selectOption('100');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  expect(requests).toEqual([]);
});

for (const [name, width, height] of [['desktop', 1440, 900], ['laptop', 1280, 720], ['tablet', 1100, 760], ['phone', 390, 844]] as const) {
  for (const view of ['3D', 'Esquema', 'Etapas']) {
  test(`fits and is accessible: ${name}, ${view}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    if (view === 'Etapas') await configure(page, 'Procesador', 'pipeline');
    await button(page, view).click();
    if (view === '3D') await expect(page.locator('.canvas3d canvas')).toBeVisible();
    await button(page, 'Microfase').click();
    const overflow = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth;
      const wide = document.documentElement.scrollWidth > limit ? ['page'] : [];
      for (const panel of document.querySelectorAll('.stage, .panel, .controls')) {
        if (panel.scrollWidth > panel.clientWidth + 1) wide.push(panel.className);
      }
      return wide;
    });
    expect(overflow).toEqual([]);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
    await button(page, 'Ayuda').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const dialog = await new AxeBuilder({ page }).include('dialog').analyze();
    expect(dialog.violations.map(({ id }) => id)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  });
  }
}

test('says where each value comes from, and records less on request', async ({ page }) => {
  await page.getByLabel('Abrir un ejemplo').selectOption('04-bucle');
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  const list = page.getByRole('region', { name: 'Lista de eventos' });
  await expect(list).toContainText('Salto no tomado');
  await expect(list).toContainText('registro intermedio → registros');
  await expect(list).toContainText(/instrucción n\.º \d+/);

  const trace = page.getByLabel('Traza');
  await trace.selectOption('summary');
  await expect(list).toBeHidden();
  const totals = page.getByRole('region', { name: 'Totales de eventos' });
  await expect(totals.locator('div', { hasText: 'Paradas' })).toHaveText('Paradas1');
  const before = await totals.innerText();
  // The same program has the same totals, without storing anything.
  await button(page, 'Reiniciar').click();
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  expect(await totals.innerText()).toBe(before);
  const { violations } = await new AxeBuilder({ page }).include('.events').analyze();
  expect(violations).toEqual([]);

  await trace.selectOption('off');
  await expect(page.getByText('No se guarda lo que ocurre')).toBeVisible();
  await button(page, 'Reiniciar').click();
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  await expect(page.getByTestId('r2')).toHaveText('0x00000037');
});
