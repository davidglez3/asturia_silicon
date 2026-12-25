import { expect, test, type Page } from '@playwright/test';

const DRAWN_MS = process.env.SOFTWARE_3D ? 60_000 : 20_000;
/** Longer than the time between two images. */
const STILL_MS = process.env.SOFTWARE_3D ? 2000 : 200;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const canvas = (page: Page) => page.getByTestId('canvas3d');
const frames = async (page: Page) => Number(await canvas(page).getAttribute('data-frames'));

/** Waits until the view stops drawing. */
async function idle(page: Page) {
  // The details of the board are added while it can already be used.
  // Without a graphics card, preparing the silicon holds the images back.
  await expect(canvas(page)).toHaveAttribute('data-built', process.env.SOFTWARE_3D ? 'all' : /board|all/, { timeout: DRAWN_MS });
  let before = -1;
  await expect
    .poll(async () => {
      const now = await frames(page);
      const still = now === before;
      before = now;
      return still;
    }, { intervals: [STILL_MS] })
    .toBe(true);
  if (!process.env.SOFTWARE_3D) return before;
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
  return frames(page);
}

/** The camera has arrived and the image is finished. */
async function settled(page: Page) {
  await expect(canvas(page)).toHaveAttribute('data-refined', 'false');
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
  await idle(page);
}

/** Waits for the last image, which is the best one. */
async function finished(page: Page) {
  await idle(page);
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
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

/** Share of the pixels that are clearly different, and the largest difference
 * between two values, of 255. */
const compare = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async (images) => {
      const [p, q] = await Promise.all(
        images.map(async (image) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(image), (c) => c.charCodeAt(0))]));
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      let [count, largest] = [0, 0];
      for (let i = 0; i < p!.length; i++) {
        const change = Math.abs(p![i]! - q![i]!);
        largest = Math.max(largest, change);
        if (i % 4 === 0 && change > 24) count++;
      }
      return { share: count / (p!.length / 4), largest };
    },
    [a.toString('base64'), b.toString('base64')],
  );
const different = async (page: Page, a: Buffer, b: Buffer) => (await compare(page, a, b)).share;

test('draws only when something changes', async ({ page }) => {
  await open(page);
  // Under load, compiling the details can take longer than two looks.
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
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
  const label = page.locator('.labels3d').getByText('RAM', { exact: true });
  const box = (await label.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height + 40];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  await page.mouse.up();
  // Nothing at all is selected, so the inspector stays closed.
  await expect(page.getByRole('complementary', { name: 'Hardware' })).toBeHidden();
  await button(page, 'Encuadrar todo').click();
  await idle(page);
  await page.mouse.click(x, y);
  await expect(page.getByRole('heading', { name: 'RAM', exact: true })).toBeVisible();
});

test('zooms into the CPU and back', async ({ page }) => {
  await open(page);
  const registers = page.locator('.labels3d span', { hasText: 'Registros' });
  await expect(registers).toBeHidden();
  // The silicon is an illustration: it has none of the simulated parts.
  const layer = page.locator('.labels3d span', { hasText: 'Metal 1' });
  await button(page, 'Chip').click();
  await expect(layer).toBeVisible({ timeout: DRAWN_MS });
  await expect(registers).toBeHidden();
  for (let i = 0; i < 4; i++) {
    await button(page, 'Alejar').click();
    await idle(page);
  }
  await expect(layer).toBeHidden();
  await expect(button(page, 'Placa')).toHaveAttribute('aria-pressed', 'true');

  await button(page, 'Arquitectura').click();
  await expect(registers).toBeVisible();
  await expect(layer).toBeHidden();
  await expect(button(page, 'Arquitectura')).toHaveAttribute('aria-pressed', 'true');

  await button(page, 'Hardware').click();
  await page.getByRole('navigation').getByRole('button', { name: 'ALU' }).click();
  await button(page, 'Aislar selección').click();
  await expect(page.locator('.labels3d span:visible')).toHaveText(['ALU']);
  await button(page, 'Etiquetas').click();
  await expect(page.locator('.labels3d span:visible')).toHaveCount(0);
});

test('shows the scale that is marked, also after interrupting a change', async ({ page }) => {
  await open(page);
  await idle(page);
  const shown = (name: string) => page.locator('.labels3d span', { hasText: name });
  const marked = (name: string) => expect(button(page, name)).toHaveAttribute('aria-pressed', 'true');
  // A turn while the camera flies.
  await button(page, 'Arquitectura').click();
  await page.waitForTimeout(150);
  await button(page, 'Girar a la derecha').click();
  await expect(shown('Registros')).toBeVisible();
  await marked('Arquitectura');
  // Second thoughts while the image is dark: the last one wins.
  await button(page, 'Placa').click();
  await page.waitForTimeout(60);
  await button(page, 'Arquitectura').click();
  await page.waitForTimeout(1500);
  await expect(shown('Registros')).toBeVisible();
  await marked('Arquitectura');
  await button(page, 'Placa').click();
  await expect(shown('Registros')).toBeHidden();
  await marked('Placa');
  // Reached by moving the camera, and kept after going through the diagram.
  for (let i = 0; i < 12 && (await button(page, 'Chip').getAttribute('aria-pressed')) !== 'true'; i++) {
    await button(page, 'Centrar selección').click();
    await settled(page);
    // Centring alone never opens it.
    await marked('Placa');
    await button(page, 'Acercar').click();
    await settled(page);
  }
  await marked('Chip');
  await button(page, 'Esquema').click();
  await button(page, '3D').click();
  await expect(shown('Metal 1')).toBeVisible();
  await marked('Chip');
});

test('isolates each part in the view where it exists', async ({ page }) => {
  await open(page);
  await button(page, 'Hardware').click();
  const choose = (name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
  const names = page.locator('.labels3d span:visible');
  await button(page, 'Chip').click();
  await expect(names.filter({ hasText: 'Metal 1' })).toBeVisible();
  await choose('RAM');
  await button(page, 'Aislar selección').click();
  await expect(names).toHaveText(['RAM']);
  await expect(button(page, 'Placa')).toHaveAttribute('aria-pressed', 'true');
  await choose('ALU');
  await expect(names).toHaveText(['ALU']);
  await expect(button(page, 'Arquitectura')).toHaveAttribute('aria-pressed', 'true');
});

test('isolating on the way to another view decides where to go', async ({ page }) => {
  await open(page);
  await button(page, 'Hardware').click();
  await idle(page);
  await button(page, 'Chip').click();
  // The camera is still flying: the view has not changed yet.
  await page.getByRole('navigation').getByRole('button', { name: 'RAM', exact: true }).click();
  await button(page, 'Aislar selección').click();
  await expect(button(page, 'Placa')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.labels3d span:visible')).toHaveText(['RAM']);
});

test('the functional view is kept when 3D is opened again', async ({ page }) => {
  await open(page);
  await button(page, 'Arquitectura').click();
  await expect(page.locator('.labels3d span:visible').filter({ hasText: 'ALU' })).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await button(page, 'Esquema').click();
    await button(page, '3D').click();
    // Longer than a change of scale takes.
    await page.waitForTimeout(700);
    await expect(button(page, 'Arquitectura')).toHaveAttribute('aria-pressed', 'true');
  }
});

test('turning to the diagram and back keeps the camera and the names', async ({ page }) => {
  await open(page);
  await expect(canvas(page)).toHaveAttribute('data-built', 'all', { timeout: DRAWN_MS });
  await button(page, 'Etiquetas').click();
  for (let i = 0; i < 3; i++) await button(page, 'Girar a la derecha').click();
  await settled(page);
  const before = await canvas(page).screenshot();
  await button(page, 'Esquema').click();
  await button(page, '3D').click();
  await expect(button(page, 'Etiquetas')).toHaveAttribute('aria-pressed', 'false');
  await expect(canvas(page)).toHaveAttribute('data-built', 'all', { timeout: DRAWN_MS });
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
  expect(await different(page, before, await canvas(page).screenshot())).toBeLessThan(0.01);
});

test('a scale asked for from the diagram is the one that is shown', async ({ page }) => {
  await open(page);
  await expect(canvas(page)).toHaveAttribute('data-built', 'all', { timeout: DRAWN_MS });
  await button(page, 'Aislar selección').click();
  await button(page, 'Esquema').click();
  await button(page, 'Arquitectura').click();
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
  await expect(button(page, 'Arquitectura')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Aislar selección')).toHaveAttribute('aria-pressed', 'false');
});

test('the light does not tremble while the machine runs', async ({ page }) => {
  await open(page);
  // Long enough not to finish meanwhile: the image would be refined.
  await page.getByLabel('Abrir un ejemplo').selectOption('04-bucle');
  await expect(canvas(page)).toHaveAttribute('data-built', 'all', { timeout: DRAWN_MS });
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
  await idle(page);
  await button(page, 'Etiquetas').click();
  const start = await frames(page);
  await button(page, 'Ejecutar').click();
  // The still image fades into the first ones: counted, since a busy computer draws fewer.
  await expect.poll(() => frames(page)).toBeGreaterThan(start + (process.env.SOFTWARE_3D ? 10 : 30));
  const { x, y, width, height } = (await page.locator('.canvas3d').boundingBox())!;
  // Shadow of the board on the table, where nothing depends on the data.
  const clip = { x: x + width * 0.5, y: y + height * 0.8, width: width * 0.3, height: height * 0.15 };
  const images: Buffer[] = [];
  for (let i = 0; i < 5; i++) {
    images.push(await page.screenshot({ clip }));
    await page.waitForTimeout(90);
  }
  for (const [i, body] of images.entries()) await test.info().attach(`light-${i}`, { body, contentType: 'image/png' });
  await test.info().attach('page', { body: await page.screenshot(), contentType: 'image/png' });
  // One level is the rounding of the image that fades out.
  for (const image of images.slice(1)) expect((await compare(page, images[0]!, image)).largest).toBeLessThanOrEqual(1);
});

// The letters of Linux and Android are wider than those of Windows: with them,
// each step changed the size of the drawing, and emptied it for a moment.
test('neither the size nor the drawing jump with long sentences and wide letters', async ({ page }) => {
  await page.goto('/');
  await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important }' });
  await page.getByLabel('Abrir un ejemplo').selectOption('04-bucle');
  await finished(page);
  const host = page.locator('.canvas3d');
  await host.evaluate((element) => {
    const seen = { heights: new Set<number>(), sentences: new Set<number>() };
    Object.assign(window, { seen });
    const look = () => {
      seen.heights.add(element.clientHeight);
      const text = document.querySelector('.narration')!;
      const range = document.createRange();
      range.selectNodeContents(text);
      seen.sentences.add(new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size);
      requestAnimationFrame(look);
    };
    look();
  });
  for (let i = 0; i < 12; i++) {
    await button(page, 'Ciclo').click();
    await expect(page.getByTestId('cycles')).toHaveText(String(i + 1));
    await page.waitForTimeout(100);
  }
  const seen = await page.evaluate(() => {
    const { heights, sentences } = (window as unknown as { seen: { heights: Set<number>; sentences: Set<number> } }).seen;
    return { heights: heights.size, sentences: Math.max(...sentences) };
  });
  // Otherwise nothing would have been proved.
  expect(seen.sentences).toBeGreaterThan(1);
  expect(seen.heights).toBe(1);
});

test('the canvas is never empty while its size changes', async ({ page }) => {
  await open(page);
  await finished(page);
  const empty = await page.locator('.canvas3d').evaluate(async (host) => {
    const canvas = host.querySelector('canvas')!;
    const context = new OffscreenCanvas(4, 4).getContext('2d', { willReadFrequently: true })!;
    let count = 0;
    // The size of a canvas empties it: whoever changes it has to draw at once.
    const observer = new MutationObserver(() => {
      context.clearRect(0, 0, 4, 4);
      context.drawImage(canvas, 0, 0, 4, 4);
      if (context.getImageData(0, 0, 4, 4).data.every((value, i) => i % 4 !== 3 || value === 0)) count++;
    });
    observer.observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] });
    const sizes = new Set<number>();
    for (let i = 0; i < 12; i++) {
      host.parentElement!.style.maxHeight = `${300 + (i % 2) * 60}px`;
      await new Promise((done) => setTimeout(done, 400));
      sizes.add(canvas.height);
    }
    return { count, sizes: sizes.size };
  });
  expect(empty.sizes).toBeGreaterThan(1);
  expect(empty.count).toBe(0);
});

test('the rows of registers are never named wrongly', async ({ page }) => {
  for (const size of [{ width: 820, height: 1180 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(size);
    await open(page);
    await button(page, 'Arquitectura').click();
    await idle(page);
    const tops = await page.locator('.labels3d .row:visible').evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().top));
    expect([0, 8]).toContain(tops.length);
    const steps = tops.slice(1).map((top, i) => top - tops[i]!);
    // Perspective changes the step little by little; a moved row, suddenly.
    for (const [i, step] of steps.slice(1).entries()) expect(Math.abs(step - steps[i]!)).toBeLessThanOrEqual(2);
  }
});

test('quick turns add up', async ({ page }) => {
  await open(page);
  await finished(page);
  await button(page, 'Etiquetas').click();
  await page.waitForTimeout(500);
  await finished(page);
  const canvas = page.locator('.canvas3d');
  const before = await canvas.screenshot();
  // Sixteen steps are a whole turn.
  for (let i = 0; i < 16; i++) await button(page, 'Girar a la derecha').click();
  await page.waitForTimeout(1200);
  await finished(page);
  const after = await canvas.screenshot();
  expect(await different(page, before, after)).toBeLessThan(0.01);
  await canvas.locator('canvas').focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(1200);
  await finished(page);
  expect(await different(page, before, await canvas.screenshot())).toBeGreaterThan(0.05);
});

test('a narrow screen has the key and the values', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const key = page.getByRole('list', { name: 'Partes y valores' });
  await button(page, 'Chip').click();
  await expect(key.getByText('Metal 1', { exact: true })).toBeVisible();
  await button(page, 'Arquitectura').click();
  await button(page, 'Instrucción').click();
  await expect(key.getByText('PC 0x00000004')).toBeVisible();
  await expect(key.getByText('R1 7')).toBeVisible();
  await expect(button(page, 'Etiquetas')).toBeVisible();
  // No control is under another one.
  for (const width of [360, 390, 640, 820]) {
    await page.setViewportSize({ width, height: 844 });
    const hidden = await page.locator('.viewport button:visible').evaluateAll((buttons) =>
      buttons.flatMap((element) => {
        element.scrollIntoView({ block: 'center' });
        const { x, y, width: w, height: h } = element.getBoundingClientRect();
        const top = document.elementFromPoint(x + w / 2, y + h / 2);
        return !element.contains(top) ? [element.textContent] : [];
      }),
    );
    expect(hidden, `${width} px`).toEqual([]);
  }
});

test('the list of panels closes when the scene is touched', async ({ page }) => {
  await open(page);
  const item = page.locator('.panels').getByLabel('Eventos');
  await page.locator('.panels summary').click();
  await expect(item).toBeVisible();
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await expect(item).toBeHidden();
});

test('the blocks say what the engine says', async ({ page }) => {
  await open(page);
  await button(page, 'Arquitectura').click();
  const label = (name: string) => page.locator('.labels3d span', { hasText: new RegExp(`^${name}`) });
  await button(page, 'Instrucción').click();
  await expect(label('PC')).toHaveText('PC0x00000004');
  await expect(label('IR')).toHaveText('IR0x0C810007');
  await expect(label('Flags')).toHaveText('FlagsZ0 N0 C0 V0');
});

test('refines the image and then stops', async ({ page }) => {
  await open(page);
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
  await button(page, 'Girar a la derecha').click();
  await expect(canvas(page)).toHaveAttribute('data-refined', 'false');
  await expect(canvas(page)).toHaveAttribute('data-refined', 'true', { timeout: DRAWN_MS });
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
  const changes = async () => Number(await canvas(page).getAttribute('data-changes'));
  await idle(page);
  const before = await changes();
  await button(page, 'Microfase').click();
  await idle(page);
  await button(page, 'Arquitectura').click();
  await idle(page);
  // One or two different images per action, not an animation.
  expect((await changes()) - before).toBeLessThanOrEqual(6);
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
