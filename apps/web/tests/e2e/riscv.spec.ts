import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { configure } from './configure';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const elf = fileURLToPath(
  new URL('../../../../crates/silicon-asm/tests/fixtures/rv32.elf', import.meta.url),
);

let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('/');
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await page.getByLabel('Velocidad').selectOption('max');
  await page.getByLabel('Arquitectura').selectOption('rv32i');
  await expect(page.getByText('Programa cargado')).toBeVisible();
});
test.afterEach(() => expect(problems).toEqual([]));

async function run(page: Page, example: string) {
  await page.getByLabel('Abrir un ejemplo').selectOption(example);
  await expect(page.getByText('Programa cargado')).toBeVisible();
  await button(page, 'Ejecutar').click();
  await expect(page.getByText('Programa terminado')).toBeVisible();
}

test('runs RISC-V programs on both processors', async ({ page }) => {
  await run(page, 'rv-04-funcion');
  await expect(page.getByTestId('r10')).toHaveText('0x00000037');
  await configure(page, 'Procesador', 'pipeline');
  await run(page, 'rv-06-consola');
  await expect(page.getByTestId('console')).toHaveText('Hola, RISC-V');
});

test('keeps the architecture and its program after reloading', async ({ page }) => {
  await page.getByLabel('Código ensamblador').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('li a0, 42\nebreak');
  await page.reload();
  await expect(page.getByLabel('Arquitectura')).toHaveValue('rv32i');
  await button(page, 'Ejecutar').click();
  await expect(page.getByTestId('r10')).toHaveText('0x0000002A');
  await page.getByLabel('Arquitectura').selectOption('v1');
  await expect(page.getByLabel('Abrir un ejemplo')).toHaveValue('01-suma');
  await expect(page.getByTestId('r10')).toHaveCount(0);
});

test('opens an ELF executable', async ({ page }) => {
  await page.getByLabel('Archivo del programa').setInputFiles(elf);
  await expect(page.getByLabel('Código ensamblador')).toContainText('_start:');
  await expect(page.getByText('Programa cargado')).toBeVisible();
  await expect(page.getByTestId('pc')).toHaveText('0x00000014');
});

for (const [name, width, height] of [['desktop', 1440, 900], ['laptop', 1280, 720], ['small', 1100, 800], ['tablet', 768, 1024], ['phone', 390, 844]] as const) {
  test(`fits and is accessible with 32 registers: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await run(page, 'rv-05-ordenar');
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
