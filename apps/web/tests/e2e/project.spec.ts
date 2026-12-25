import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

const status = (page: Page) => page.getByRole('region', { name: 'Ejecución' }).getByRole('status');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const code = (page: Page) => page.getByRole('textbox', { name: 'Código ensamblador' });
const files = (page: Page) => page.getByRole('list', { name: /^Archivos de/ });
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Archivos abiertos' });

let problems: string[];

async function openPage(page: Page) {
  await page.goto('/');
  await expect(status(page)).toHaveText('Listo para ejecutar');
  await page.getByText('Archivos del proyecto', { exact: true }).click();
  await expect(button(page, 'Archivo nuevo')).toBeEnabled();
}

async function create(page: Page, name: string, text: string, editor = code(page)) {
  await button(page, 'Archivo nuevo').click();
  await page.getByLabel('Nombre del archivo').fill(name);
  await page.keyboard.press('Enter');
  await expect(tabs(page).getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
  await editor.click();
  await page.keyboard.insertText(text);
}

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await openPage(page);
});
test.afterEach(() => expect(problems).toEqual([]));

test('writes, runs and recovers a program of the project', async ({ page }) => {
  await create(page, 'doble.asm', 'MOV R1, #21\nADD R2, R1, R1\nHALT');
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
  await page.getByLabel('Velocidad').selectOption('max');
  await button(page, 'Ejecutar').click();
  await expect(status(page)).toHaveText('Programa terminado');
  await expect(page.getByTestId('r2')).toHaveText('0x0000002A');

  await create(page, 'suma.s', 'li t0, 5\nebreak');
  await expect(page.getByLabel('Arquitectura')).toHaveValue('rv32i');
  await create(page, 'main.c', 'int main(void) { return 0; }', page.getByRole('textbox', { name: 'Contenido de main.c' }));
  await expect(page.getByText('No hay compilador de C ni de Rust')).toBeVisible();
  await expect(page.getByText('El programa cargado es suma.s.')).toBeVisible();
  await expect(page.locator('.editor .tok-register, .editor .tok-mnemonic').first()).toBeVisible();
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);

  await page.reload();
  await expect(tabs(page).getByRole('button', { name: 'main.c', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('textbox', { name: 'Contenido de main.c' })).toHaveText('int main(void) { return 0; }');
  await tabs(page).getByRole('button', { name: 'doble.asm', exact: true }).click();
  await expect(code(page)).toContainText('ADD R2, R1, R1');
  await expect(status(page)).toHaveText('Listo para ejecutar');
});

test('each tab can be undone on its own', async ({ page }) => {
  await create(page, 'a.asm', 'NOP');
  await create(page, 'b.asm', 'HALT');
  await tabs(page).getByRole('button', { name: 'a.asm', exact: true }).click();
  await expect(code(page)).toHaveText('NOP');
  await code(page).click();
  await page.keyboard.press('Control+Z');
  await expect(code(page)).toHaveText('');
  await tabs(page).getByRole('button', { name: 'b.asm', exact: true }).click();
  await expect(code(page)).toHaveText('HALT');
});

test('helps to write: suggestions, errors and labels', async ({ page }) => {
  await create(page, 'a.asm', 'inicio: NOP\nNOP\nJMP inicio\n');
  await page.keyboard.type('MOVH');
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('MOVHI');
  // CodeMirror ignores the keys during a moment, to avoid accidents.
  await page.waitForTimeout(150);
  await page.keyboard.press('Tab');
  await expect(code(page)).toContainText('MOVHI');
  // A finished word needs no suggestions.
  await expect(page.locator('.cm-tooltip-autocomplete')).toBeHidden();
  await page.keyboard.type(' R1');
  await expect(page.locator('.cm-tooltip-autocomplete')).toBeHidden();
  await page.keyboard.press('Backspace');
  await page.keyboard.type('9, #1');
  // Without assembling it by hand.
  await expect(page.getByText(/^Línea 4, columna \d+/)).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await page.keyboard.press('F12');
  await page.keyboard.type('X');
  await expect(code(page).locator('.cm-line').first()).toHaveText('Xinicio: NOP');
});

test('exports, deletes, imports and goes back', async ({ page }) => {
  await create(page, 'a.asm', 'aqui: JMP aqui');
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
  const downloading = page.waitForEvent('download');
  await button(page, 'Exportar').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Mi proyecto.astur-silicon');
  const archive = readFileSync(await download.path());

  await files(page).getByRole('button', { name: 'a.asm' }).click();
  await button(page, 'Borrar').click();
  await page.getByRole('group', { name: 'Borrar' }).getByRole('button', { name: 'Borrar' }).click();
  await expect(files(page)).toBeHidden();
  await create(page, 'otro.asm', 'HALT');

  await page.getByLabel('Proyecto que se importa').setInputFiles({ name: 'p.astur-silicon', mimeType: 'application/zip', buffer: archive });
  await expect(page.getByText('tiene 1 archivos y sustituirá al proyecto actual')).toBeVisible();
  await page.getByRole('group', { name: 'Importar' }).getByRole('button', { name: 'Importar' }).click();
  await expect(files(page).getByRole('button')).toHaveText(['a.asm']);
  await expect(code(page)).toHaveText('aqui: JMP aqui');
  await expect(page.getByText('No se ha ejecutado nada')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('cycles')).toHaveText('0');
  await page.getByRole('button', { name: /^Deshacer la importación/ }).click();
  await expect(files(page).getByRole('button')).toHaveText(['otro.asm']);
});

test('rejects hostile projects and keeps the present one', async ({ page }) => {
  await create(page, 'mio.asm', 'HALT');
  const zip = (entries: Record<string, Uint8Array>) => Buffer.from(zipSync(entries));
  const cases: [Buffer, RegExp][] = [
    [Buffer.from('no es un zip'), /Falta el manifiesto|dañado/],
    [zip({ 'manifest.json': strToU8('{}'), '../fuera.asm': strToU8('x') }), /Ruta rechazada/],
    [zip({ bomba: new Uint8Array(4 * 1024 * 1024) }), /bomba/],
    [Buffer.alloc(22 * 1024 * 1024), /demasiado grande/],
  ];
  for (const [buffer, message] of cases) {
    await page.getByLabel('Proyecto que se importa').setInputFiles({ name: 'x.astur-silicon', mimeType: 'application/zip', buffer });
    await expect(page.locator('.project').getByRole('alert')).toContainText(message);
    await button(page, 'Entendido').click();
  }
  await expect(files(page).getByRole('button')).toHaveText(['mio.asm']);
});

test('searches in the project and goes to the line', async ({ page }) => {
  await create(page, 'a.asm', 'NOP\nNOP\nMOV R3, #9\nHALT');
  await create(page, 'b.asm', 'HALT');
  await page.getByText('Buscar en el proyecto').click();
  await page.getByLabel('Texto', { exact: true }).fill('mov r3');
  await button(page, 'Buscar').click();
  await page.getByRole('button', { name: /a\.asm:3/ }).click();
  await expect(code(page)).toBeFocused();
  await page.keyboard.type('; ');
  await expect(code(page).locator('.cm-line').nth(2)).toHaveText('; MOV R3, #9');
});

test('a second window only reads', async ({ page, context }) => {
  await create(page, 'a.asm', 'HALT');
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
  const second = await context.newPage();
  await second.goto('/');
  await second.getByText('Archivos del proyecto', { exact: true }).click();
  await expect(second.getByText('Otra ventana está usando el proyecto')).toBeVisible();
  await expect(button(second, 'Archivo nuevo')).toBeDisabled();
  await expect(second.locator('.editor .cm-content')).toHaveText('HALT');
});

test('the panel can be resized and everything is accessible', async ({ page }) => {
  await create(page, 'a.asm', 'HALT');
  await files(page).getByRole('button', { name: 'a.asm' }).click();
  await page.getByText('Buscar en el proyecto').click();
  await page.getByText('Problemas del proyecto').click();
  await button(page, 'Comprobar todos los programas').click();
  await expect(page.getByText('Todos se pueden ensamblar')).toBeVisible();
  const splitter = page.getByRole('separator', { name: 'Ancho del panel del programa' });
  await splitter.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(splitter).toHaveAttribute('aria-valuenow', '410');
  await expect.poll(async () => (await page.locator('.program').boundingBox())!.width).toBeCloseTo(410, 0);
  const { violations } = await new AxeBuilder({ page }).include('.program').include('.splitter').analyze();
  expect(violations).toEqual([]);
  await page.reload();
  await expect(splitter).toHaveAttribute('aria-valuenow', '410');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('the editor of a text shows it after replacing, going back and doing it again', async ({ page }) => {
  const notes = page.getByRole('textbox', { name: 'Contenido de n.md' });
  await create(page, 'n.md', 'gato, y mi trabajo', notes);
  await page.getByText('Buscar en el proyecto').click();
  await page.getByLabel('Texto', { exact: true }).fill('gato');
  await button(page, 'Buscar').click();
  await page.getByLabel('Sustituir por').fill('perro');
  await button(page, 'Sustituir en todos').click();
  await expect(notes).toHaveText('perro, y mi trabajo');
  await page.getByRole('button', { name: /^Deshacer la sust/ }).click();
  await expect(notes).toHaveText('gato, y mi trabajo');
  await page.getByRole('button', { name: /^Rehacer la sust/ }).click();
  await expect(notes).toHaveText('perro, y mi trabajo');
  await page.getByRole('button', { name: /^Deshacer la sust/ }).click();
  await expect(notes).toHaveText('gato, y mi trabajo');
  // It used to be empty, and one key deleted the file.
  await notes.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('Z');
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
  await page.reload();
  await expect(notes).toHaveText('gato, y mi trabajoZ');
});

test('the open file is seen after another one with its name comes back', async ({ page }) => {
  const notes = page.getByRole('textbox', { name: 'Contenido de n.md' });
  await create(page, 'n.md', 'el primero', notes);
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
  await files(page).getByRole('button', { name: 'n.md' }).click();
  await button(page, 'Borrar').click();
  await page.getByRole('group', { name: 'Borrar' }).getByRole('button', { name: 'Borrar' }).click();
  await create(page, 'n.md', 'el segundo', notes);
  await expect(page.getByLabel('sin guardar')).toHaveCount(0);
  await page.getByRole('button', { name: /^Deshacer el borrado/ }).click();
  await expect(files(page).getByRole('listitem')).toHaveCount(2);
  await expect(notes).toHaveText('el primero');
  await files(page).getByRole('button', { name: 'n (más reciente).md' }).click();
  await expect(page.getByRole('textbox', { name: 'Contenido de n (más reciente).md' })).toHaveText('el segundo');
});

test('a project with many files does not block the page', async ({ page }) => {
  const paths = Array.from({ length: 900 }, (_, i) => `f${i}.md`);
  const data = strToU8('0123456789'.repeat(1000));
  const sha256 = await page.evaluate(async (bytes) => {
    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }, [...data]);
  const manifest = {
    format: 'astur-silicon', version: 1, name: 'Muchos', architecture: 'v1',
    configuration: { cpu: 'multicycle', ramSize: 65536, waitStates: 0, cache: false },
    dependencies: [], resources: [], metadata: {}, directories: [],
    files: paths.map((path) => ({ path, size: data.length, sha256 })),
  };
  const buffer = Buffer.from(zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), ...Object.fromEntries(paths.map((path) => [`files/${path}`, [data, { level: 0 }]])) } as Parameters<typeof zipSync>[0]));
  await page.getByLabel('Proyecto que se importa').setInputFiles({ name: 'muchos.astur-silicon', mimeType: 'application/zip', buffer });
  await page.getByRole('group', { name: 'Importar' }).getByRole('button', { name: 'Importar' }).click();
  // It took more than a minute.
  await expect(page.getByRole('button', { name: /^Deshacer la importación/ })).toBeVisible({ timeout: 10_000 });
  await expect(files(page).getByRole('listitem')).toHaveCount(900);
});
