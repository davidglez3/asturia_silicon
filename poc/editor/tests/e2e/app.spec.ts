import { expect, test, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { readFile } from 'node:fs/promises';

const editor = (page: Page) => page.locator('.cm-content');
const status = (page: Page) => page.getByRole('status');
const file = (page: Page, path: string) => page.locator(`#tree [data-path="${path}"]`);

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(status(page)).toHaveText('Listo.');
});
test.afterEach(() => expect(errors).toEqual([]));

/** Answers the next dialog. */
const answer = (page: Page, value?: string) => page.once('dialog', (d) => void d.accept(value));

async function newFile(page: Page, path: string) {
  answer(page, path);
  await page.getByRole('button', { name: 'Nuevo archivo' }).click();
  await expect(editor(page)).toHaveAttribute('aria-label', `Contenido de ${path}`);
}

test('the storage battery passes in real Chrome, IndexedDB included', async ({ page }) => {
  await page.goto('/contract.html');
  await expect(page.locator('#out[data-done]')).toBeAttached();
  const lines = (await page.locator('#out').innerText()).split('\n');
  expect(lines.filter((l) => !l.startsWith('OK '))).toEqual([]);
  expect(lines.length).toBe(16);
});

test('creates, renames and deletes files and folders', async ({ page }) => {
  answer(page, 'docs');
  await page.getByRole('button', { name: 'Nueva carpeta' }).click();
  await expect(file(page, 'docs')).toBeVisible();
  await newFile(page, 'docs/nota.txt');
  await editor(page).pressSequentially('hola');
  answer(page, 'docs/apunte.txt');
  await page.getByRole('button', { name: 'Renombrar' }).click();
  await expect(file(page, 'docs/apunte.txt')).toBeVisible();
  await expect(file(page, 'docs/nota.txt')).toHaveCount(0);
  await expect(editor(page)).toHaveText('hola');
  await file(page, 'docs').click();
  answer(page);
  await page.getByRole('button', { name: 'Borrar' }).click();
  await expect(file(page, 'docs')).toHaveCount(0);
  await expect(editor(page)).toBeHidden();

  answer(page, '../fuera');
  await page.getByRole('button', { name: 'Nuevo archivo' }).click();
  await expect(status(page)).toContainText('Error');
});

test('keeps tabs with independent undo, saves and survives a reload', async ({ page }) => {
  await newFile(page, 'a.txt');
  await editor(page).pressSequentially('alfa');
  await newFile(page, 'b.txt');
  await editor(page).pressSequentially('beta');
  await page.locator('#tabs').getByRole('button', { name: /^a\.txt/ }).click();
  await expect(editor(page)).toHaveText('alfa');
  await editor(page).click();
  await page.keyboard.press('Control+z');
  await expect(editor(page)).not.toHaveText('alfa');
  await page.keyboard.press('Control+y');
  await expect(editor(page)).toHaveText('alfa');
  await page.locator('#tabs').getByRole('button', { name: /^b\.txt/ }).click();
  await expect(editor(page)).toHaveText('beta');
  // Autosave.
  await expect(page.locator('#tabs')).not.toContainText('•');
  await page.reload();
  await expect(status(page)).toHaveText('Listo.');
  await file(page, 'b.txt').click();
  await expect(editor(page)).toHaveText('beta');
});

test('with autosave off, saves on Ctrl+S and warns about unsaved changes', async ({ page }) => {
  await page.getByLabel('Autoguardado').uncheck();
  await newFile(page, 'c.txt');
  await editor(page).pressSequentially('uno');
  await expect(page.locator('#tabs')).toContainText('•');
  await page.keyboard.press('Control+s');
  await expect(status(page)).toHaveText('Guardado: c.txt');
  await editor(page).pressSequentially(' dos');
  let warned = false;
  page.once('dialog', (d) => {
    warned = d.type() === 'beforeunload';
    void d.accept();
  });
  await page.reload();
  expect(warned).toBe(true);
  await file(page, 'c.txt').click();
  await expect(editor(page)).toHaveText('uno');
});

test('edits RISC-V, C and Rust, each with its colours, which are kept after a reload', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => request.resourceType() === 'script' && scripts.push(request.url()));
  /** Colour with which a word is written. */
  const colour = (word: string) =>
    editor(page).evaluate((content, text) => {
      const span = Array.from(content.querySelectorAll('.cm-line span')).find((s) => s.textContent === text);
      return span ? getComputedStyle(span).color : null;
    }, word);
  const plain = () => editor(page).evaluate((content) => getComputedStyle(content).color);
  const cases = [
    { path: 'programs/suma.s', words: ['# Suma de 1 a 10', 'addi', '-1'], added: 'mul a0, a0, t0', word: 'mul', modules: 0 },
    { path: 'programs/suma.c', words: ['/* Suma de 1 a n */', 'while', '0'], added: 'struct par { int a; };', word: 'struct', modules: 1 },
    { path: 'programs/suma.rs', words: ['/// Suma de 1 a n.', 'fn', '1'], added: 'enum Fin { A }', word: 'enum', modules: 1 },
  ];
  for (const { path, words, added, word, modules } of cases) {
    scripts.length = 0;
    await file(page, path).click();
    await expect(editor(page)).toHaveAttribute('aria-label', `Contenido de ${path}`);
    for (const text of words) {
      await expect.poll(() => colour(text), { message: `${path}: ${text}` }).not.toBeNull();
      expect(await colour(text)).not.toBe(await plain());
    }
    // C and Rust arrive only when they are needed.
    expect(scripts.length >= modules).toBe(true);
    if (modules === 0) expect(scripts).toEqual([]);
    await editor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(added);
    await expect.poll(() => colour(word)).not.toBeNull();
    await page.keyboard.press('Control+s');
    await expect(page.locator('#tabs')).not.toContainText('•');
  }
  await page.reload();
  for (const { path, added, word } of cases) {
    await file(page, path).click();
    await expect(editor(page)).toContainText(added);
    await expect.poll(() => colour(word)).not.toBeNull();
  }
  // A renamed file takes the language of its new extension.
  answer(page, 'programs/suma.txt');
  await page.getByRole('button', { name: 'Renombrar' }).click();
  await expect(editor(page)).toHaveAttribute('aria-label', 'Contenido de programs/suma.txt');
  expect(await colour('enum')).toBeNull();
});

test('shows assembly diagnostics, searches and replaces', async ({ page }) => {
  await file(page, 'programs/suma.asm').click();
  await expect(page.locator('.cm-lintRange-error')).toHaveCount(2);
  await editor(page).click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('F8');
  await expect(page.locator('.cm-tooltip')).toContainText('Registro inexistente: r9');
  await page.keyboard.press('Control+f');
  await page.getByRole('textbox', { name: 'Buscar', exact: true }).fill('r9');
  await page.getByRole('textbox', { name: 'Sustituir' }).fill('r2');
  await page.getByRole('button', { name: 'sustituir todo' }).click();
  await expect(page.locator('.cm-lintRange-error')).toHaveCount(1);
  await page.getByLabel('Buscar en el proyecto').fill('jmp');
  await page.getByLabel('Buscar en el proyecto').press('Enter');
  await page.getByRole('list', { name: 'Resultados' }).getByRole('button').click();
  await expect(page.locator('.cm-activeLine, .cm-selectionBackground').first()).toBeAttached();
});

test('works with the keyboard alone and Tab leaves the editor', async ({ page }) => {
  await file(page, 'README.md').focus();
  await page.keyboard.press('Enter');
  await expect(editor(page)).toBeVisible();
  await editor(page).focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('teclado');
  await expect(editor(page)).toContainText('teclado');
  await page.keyboard.press('Tab');
  await expect(editor(page)).not.toBeFocused();
});

test('exports, imports in a clean profile and rejects a hostile archive', async ({ page, browser }) => {
  await newFile(page, 'viaje.txt');
  await editor(page).pressSequentially('ida y vuelta');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('mi-computador.astur-silicon');
  const archive = await readFile(await download.path());

  const context = await browser.newContext({ baseURL: 'http://localhost:4700' });
  const other = await context.newPage();
  await other.goto('/');
  await expect(status(other)).toHaveText('Listo.');
  const upload = async (buffer: Buffer) => {
    answer(other);
    await other
      .locator('#import')
      .setInputFiles({ name: 'p.astur-silicon', mimeType: 'application/zip', buffer });
  };
  await upload(archive);
  await expect(status(other)).toHaveText('Importado: mi-computador');
  await file(other, 'viaje.txt').click();
  await expect(editor(other)).toHaveText('ida y vuelta');

  await upload(Buffer.from(zipSync({ '../evil': strToU8('x') })));
  await expect(status(other)).toContainText('Ruta rechazada');
  await expect(file(other, 'viaje.txt')).toBeVisible();
  await context.close();
});

/** Grammars take as long as in a slow network. */
const slowly = (page: Page) =>
  page.route(/dist-|lang/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });

test('the last file asked for wins, and what is written stays in it', async ({ page }) => {
  await slowly(page);
  await file(page, 'programs/suma.c').click();
  await file(page, 'README.md').click();
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('mi nota larga', { delay: 150 });
  await page.waitForTimeout(500);
  await expect(editor(page)).toContainText('mi nota larga');
  await file(page, 'programs/suma.c').click();
  await expect(editor(page)).toContainText('int suma');
  await expect(editor(page)).not.toContainText('nota');
});

test('who goes on writing stays in the same file', async ({ page }) => {
  await slowly(page);
  await file(page, 'README.md').click();
  await expect(editor(page)).toBeVisible();
  await file(page, 'programs/suma.c').click();
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('sigo escribiendo', { delay: 150 });
  await expect(editor(page)).toContainText('sigo escribiendo');
  await expect(editor(page)).toHaveAttribute('aria-label', 'Contenido de README.md');
});

test('nothing written while a file is renamed is lost', async ({ page }) => {
  await newFile(page, 'nota.txt');
  await editor(page).pressSequentially('antes ');
  await slowly(page);
  answer(page, 'nota.c');
  await page.getByRole('button', { name: 'Renombrar' }).click();
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('ESCRITO MIENTRAS TANTO', { delay: 110 });
  await expect(status(page)).toContainText('Renombrado');
  await expect(editor(page)).toContainText('antes ESCRITO MIENTRAS TANTO');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.reload();
  await file(page, 'nota.c').click();
  await expect(editor(page)).toContainText('antes ESCRITO');
  await expect(file(page, 'nota.txt')).toHaveCount(0);
});

test('a file removed while it was opening is not opened', async ({ page }) => {
  await slowly(page);
  await file(page, 'programs/suma.c').click();
  await file(page, 'programs').click();
  answer(page);
  await page.getByRole('button', { name: 'Borrar' }).click();
  await expect(status(page)).toContainText('Borrado');
  await page.waitForTimeout(2000);
  await expect(page.locator('#tabs button')).toHaveCount(0);
});
