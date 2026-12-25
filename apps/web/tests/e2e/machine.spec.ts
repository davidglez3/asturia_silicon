import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { applyMachine, openMachine } from './configure';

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

const caption = (page: Page, name: string) => page.getByRole('region', { name: `Caché de ${name}` }).locator('caption');

async function run(page: Page) {
  await button(page, 'Reiniciar').click();
  await button(page, 'Ejecutar').click();
  await expect(page.getByText('Programa terminado')).toBeVisible();
}

test('two ways avoid that two addresses expel each other', async ({ page }) => {
  await page.getByLabel('Abrir un ejemplo').selectOption('15-vias');
  let dialog = await openMachine(page);
  const data = dialog.getByRole('group', { name: 'Caché de datos' });
  await data.getByLabel('Instalada').check();
  await expect(data).toContainText('8 conjuntos de 1 vía');
  await applyMachine(dialog);
  await run(page);
  await expect(caption(page, 'Datos')).toContainText('0 aciertos, 20 fallos');
  await expect(page.locator('.panel.cache')).toContainText('Instrucciones: esta máquina no tiene');
  // The third read expels the second one, and it is seen when it happens.
  await button(page, 'Reiniciar').click();
  const leaves = page.locator('.panel.cache .evicted');
  await expect(async () => {
    await button(page, 'Ciclo').click();
    await expect(leaves).toHaveText(/sale 0x00(100|180)/, { timeout: 60 });
  }).toPass({ intervals: [0] });

  dialog = await openMachine(page);
  await data.getByText('Avanzado').click();
  await data.getByLabel('Vías').selectOption('2');
  await expect(data).toContainText('4 conjuntos de 2 vías');
  await applyMachine(dialog);
  await run(page);
  await expect(caption(page, 'Datos')).toContainText('18 aciertos, 2 fallos (90 % de aciertos, derivado)');
  await expect(caption(page, 'Datos')).toContainText('4 conjuntos de 2 vías');
});

test('each setting reaches the machine, and is there after coming back', async ({ page }) => {
  let dialog = await openMachine(page);
  const cache = (name: string) => dialog.getByRole('group', { name });
  await dialog.getByLabel('Nombre').fill('De prueba');
  await dialog.getByLabel('Procesador', { exact: true }).selectOption({ label: 'Pipeline' });
  await dialog.getByLabel('RAM', { exact: true }).selectOption('4096');
  await dialog.getByLabel('Espera de la RAM').fill('3');
  for (const [name, bytes, line, ways] of [['Caché de instrucciones', '256', '32', '4'], ['Caché de datos', '64', '8', '2']] as const) {
    await cache(name).getByLabel('Instalada').check();
    await cache(name).getByLabel('Tamaño').selectOption(bytes);
    await cache(name).getByText('Avanzado').click();
    await cache(name).getByLabel('Línea').selectOption(line);
    await cache(name).getByLabel('Vías').selectOption(ways);
  }
  await applyMachine(dialog);
  await expect(button(page, 'Etapas')).toBeVisible();
  const expected = async () => {
    await expect(caption(page, 'Instrucciones')).toContainText('256 bytes, líneas de 32 bytes, 2 conjuntos de 4 vías');
    await expect(caption(page, 'Datos')).toContainText('64 bytes, líneas de 8 bytes, 4 conjuntos de 2 vías');
  };
  await expected();
  await page.reload();
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await expected();
  await expect(button(page, 'Máquina De prueba')).toBeVisible();
  dialog = await openMachine(page);
  await expect(dialog.getByLabel('Espera de la RAM')).toHaveValue('3');
  await expect(dialog.getByLabel('RAM', { exact: true })).toHaveValue('4096');
  await expect(dialog.getByLabel('Vías').first()).toHaveValue('4');
});

test('an impossible machine cannot be applied, and says how to solve it', async ({ page }) => {
  const dialog = await openMachine(page);
  const data = dialog.getByRole('group', { name: 'Caché de datos' });
  await data.getByLabel('Instalada').check();
  await data.getByText('Avanzado').click();
  await data.getByLabel('Línea').selectOption('64');
  await data.getByLabel('Vías').selectOption('4');
  const apply = dialog.getByRole('button', { name: 'Aplicar' });
  await expect(data.getByRole('alert')).toContainText('4 vías de 64 bytes ocupan 256 bytes');
  await expect(apply).toBeDisabled();
  await data.getByRole('button', { name: 'Poner 256 bytes' }).click();
  await expect(data.getByRole('alert')).toBeHidden();
  await expect(apply).toBeEnabled();
  await dialog.getByLabel('Espera de la RAM').fill('300');
  await expect(dialog.getByRole('alert')).toContainText('300');
  await expect(apply).toBeDisabled();
  await dialog.getByLabel('Espera de la RAM').fill('-1');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByLabel('Espera de la RAM').fill('4');
  await expect(dialog.getByRole('alert')).toBeHidden();
  // Going back to the initial values does not close what is being used.
  await data.getByLabel('Línea').selectOption('16');
  await data.getByLabel('Vías').selectOption('1');
  await expect(data.getByLabel('Vías')).toBeVisible();
  await dialog.getByLabel('Espera de la RAM').fill('');
  await expect(apply).toBeDisabled();
  // Nothing of this has happened.
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('.panel.cache')).toBeHidden();
});

test('any wait that was saved is shown as it is', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('asturia-silicon:machine', '{"ramSize":65536,"waitStates":3,"cpu":"multicycle","cache":false,"speed":"max","trace":"full"}');
  });
  await page.reload();
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await run(page);
  await expect(page.getByTestId('cycles')).toHaveText('27');
  const dialog = await openMachine(page);
  await expect(dialog.getByLabel('Espera de la RAM')).toHaveValue('3');
});

test('a big cache shows the present as soon as the program stops', async ({ page }) => {
  await page.evaluate(() => {
    const cache = { bytes: 1024, lineBytes: 4, ways: 8 };
    const machine = {
      format: 'asturia-silicon-machine', version: 1, id: 'x', name: 'Grande', description: '',
      processor: { isa: 'v1', model: 'multicycle' }, memory: { ramBytes: 65536, waitStates: 0 }, caches: { instruction: cache, data: cache },
    };
    localStorage.setItem('asturia-silicon:machine', JSON.stringify({ machine, speed: 'max', trace: 'full' }));
  });
  await page.reload();
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await page.locator('.cm-content').fill('yo: JMP yo');
  for (let i = 0; i < 4; i++) {
    await button(page, 'Ejecutar').click();
    await page.waitForTimeout(300);
    await button(page, 'Pausar').click();
    await expect(page.getByText('En pausa')).toBeVisible();
    const cycles = await page.getByTestId('cycles').textContent();
    await expect(page.locator('.panel.cache')).toContainText(`${cycles} ciclos`, { timeout: 1000 });
  }
});

for (const [name, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]] as const) {
  test(`the machine fits, is accessible and works with the keyboard: ${name}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.getByRole('button', { name: /^Máquina/ }).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Máquina' });
    for (const cache of await dialog.getByLabel('Instalada').all()) {
      await cache.focus();
      await page.keyboard.press('Space');
      await expect(cache).toBeChecked();
    }
    for (const text of await dialog.getByText(/^Avanzado|^Lo que no/).all()) {
      await text.focus();
      await page.keyboard.press('Enter');
    }
    // Other systems have wider letters.
    const spacing = await page.addStyleTag({ content: 'dialog * { letter-spacing: 0.08em }' });
    const wide = await dialog.evaluate((item) => [item, ...item.querySelectorAll('*')].filter((part) => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).display !== 'inline').map((part) => part.className || part.tagName));
    expect(wide).toEqual([]);
    await spacing.evaluate((style) => (style as Element).remove());
    const { violations } = await new AxeBuilder({ page }).include('dialog.machine').analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
    await info.attach('machine', { body: await page.screenshot(), contentType: 'image/png' });
    await dialog.getByRole('button', { name: 'Aplicar' }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    // The largest cache has 256 lines.
    const again = await openMachine(page);
    const data = again.getByRole('group', { name: 'Caché de datos' });
    await data.getByLabel('Tamaño').selectOption('1024');
    await data.getByText('Avanzado').click();
    await data.getByLabel('Línea').selectOption('4');
    await data.getByLabel('Vías').selectOption('8');
    await applyMachine(again);
    await run(page);
    await expect(page.getByRole('region', { name: 'Caché de Datos' }).locator('tbody tr')).toHaveCount(256);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

for (const [width, height] of [[320, 568], [390, 844], [844, 390]] as const) {
  test(`what has the focus is never under the footer: ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const dialog = await openMachine(page);
    for (const cache of await dialog.getByLabel('Instalada').all()) await cache.check();
    for (const summary of await dialog.getByText(/^Avanzado|^Lo que no/).all()) await summary.click();
    await dialog.getByRole('button', { name: 'Cancelar' }).focus();
    let seen = 0;
    for (;;) {
      await page.keyboard.press('Tab');
      const place = await page.evaluate(() => {
        const footer = document.querySelector('.machine-form footer')!;
        const item = document.activeElement!;
        if (footer.contains(item)) return null;
        const isOver = getComputedStyle(footer).position === 'sticky';
        return { name: item.id || item.tagName, hidden: isOver && item.getBoundingClientRect().bottom > footer.getBoundingClientRect().top + 1 };
      });
      if (!place) break;
      expect(place).toEqual({ name: place.name, hidden: false });
      seen++;
    }
    expect(seen).toBeGreaterThan(12);
  });
}

test('the focus goes to the setting that has been corrected', async ({ page }) => {
  const dialog = await openMachine(page);
  const data = dialog.getByRole('group', { name: 'Caché de datos' });
  await data.getByLabel('Instalada').check();
  await data.getByText('Avanzado').click();
  await data.getByLabel('Línea').selectOption('64');
  await data.getByLabel('Vías').selectOption('4');
  await data.getByRole('button', { name: 'Poner 256 bytes' }).press('Enter');
  await expect(data.getByLabel('Tamaño')).toBeFocused();
});

test('a program replaced by an example can be recovered', async ({ page }) => {
  const code = page.getByRole('textbox', { name: 'Código ensamblador' });
  await code.fill('; el mío\nMOV R1, #7\nHALT');
  await page.getByLabel('Abrir un ejemplo').selectOption('02-resta');
  await code.press('End');
  await page.keyboard.type(' ');
  await expect(page.locator('.banner.notice')).toContainText('«Programas anteriores»');
  await page.reload();
  await expect(page.getByText('Listo para ejecutar')).toBeVisible();
  await page.getByText('Programas anteriores (1)').click();
  await page.getByRole('button', { name: /^Recuperar «; el mío»/ }).click();
  await expect(code).toContainText('MOV R1, #7');
  await expect(code).toBeFocused();
  await run(page);
  await expect(page.getByTestId('r1')).toHaveText('0x00000007');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
});

for (const width of [320, 360]) {
  test(`the page fits after running, and with little height the dialog can be used: ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 568 });
    const excess = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await run(page);
    expect(await excess()).toBe(0);
    await page.setViewportSize({ width: 667, height: width });
    const dialog = await openMachine(page);
    expect(await dialog.locator('footer').evaluate((node) => getComputedStyle(node).position)).toBe('static');
  });
}

test('the dialog opens again right after closing it with Escape', async ({ page }) => {
  for (let i = 0; i < 10; i++) {
    const dialog = await openMachine(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
  await openMachine(page);
});
