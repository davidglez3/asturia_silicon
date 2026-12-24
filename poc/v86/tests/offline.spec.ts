import { expect, test } from '@playwright/test';
import { preview } from 'vite';

// A server of its own that is really switched off: emulated disconnection does not reach every worker.
test('una vez descargada, arranca con el servidor apagado', async ({ page, browserName }) => {
  const port = browserName === 'firefox' ? 4732 : 4731;
  const server = await preview({ preview: { port, strictPort: true } });
  let open = true;
  const close = async () => {
    if (!open) return;
    open = false;
    await server.close();
  };
  try {
    await page.goto(`http://localhost:${port}/`);
    await expect(page.locator('#offline')).toContainText('solo la página');
    await page.getByRole('button', { name: 'Encender' }).click();
    await expect(page.locator('#terminal')).toContainText('asturia# ', { timeout: 120_000 });
    await expect(page.locator('#offline')).toContainText('página y máquina guardadas');
    await close();
    await expect(fetch(`http://localhost:${port}/`)).rejects.toThrow();

    await page.reload();
    await page.getByRole('button', { name: 'Encender' }).click();
    await expect(page.locator('#terminal')).toContainText('asturia# ', { timeout: 120_000 });
    await page.locator('#terminal').focus();
    await page.keyboard.type('echo sin red $((40+2)) > /tmp/a; cat /tmp/a');
    await page.keyboard.press('Enter');
    await expect(page.locator('#terminal')).toContainText('sin red 42');
  } finally {
    await close();
  }
});

test('sin sitio para guardar, la máquina arranca igual', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#offline')).toContainText('solo la página');
  // As when the quota is used up: every attempt to keep something fails.
  const worker = page.context().serviceWorkers()[0];
  test.skip(!worker, 'Este navegador no deja tocar el service worker desde la prueba');
  await worker!.evaluate(() => {
    Cache.prototype.put = () => Promise.reject(new DOMException('Sin sitio', 'QuotaExceededError'));
  });
  await page.getByRole('button', { name: 'Encender' }).click();
  await expect(page.locator('#terminal')).toContainText('asturia# ', { timeout: 60_000 });
  await expect(page.locator('#offline')).toContainText('solo la página');
});
