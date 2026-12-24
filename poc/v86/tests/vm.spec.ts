import { expect, test, type Page } from '@playwright/test';

const terminal = (page: Page) => page.locator('#terminal');

async function boot(page: Page) {
  await page.getByRole('button', { name: 'Encender' }).click();
  await expect(terminal(page)).toContainText('asturia# ', { timeout: 180_000 });
}

async function run(page: Page, command: string) {
  await terminal(page).focus();
  await page.keyboard.type(command);
  await page.keyboard.press('Enter');
}

const instructions = async (page: Page) => Number(await page.locator('#instructions').textContent());

test('arranca Linux, ejecuta órdenes, se pausa y restaura el estado, sin red externa', async ({ page, baseURL }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.context().on('request', (request) => requests.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (line) => line.type() === 'error' && errors.push(line.text()));

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(requests.filter((url) => url.includes('/vm'))).toEqual([]);

  await boot(page);
  await run(page, 'uname -a');
  await expect(terminal(page)).toContainText(/Linux asturia 7\.3\.9-0-virt .*i686 Linux/);
  await run(page, 'echo suma=$((1234+4321))');
  await expect(terminal(page)).toContainText('suma=5555');
  await run(page, 'echo "archivo de Ast""urias" > /root/nota.txt; cat /root/nota.txt');
  await expect(terminal(page)).toContainText('archivo de Asturias');
  // Only loopback may exist: the machine has no network card.
  await run(page, 'echo redes=$(ls /sys/class/net | tr "\\n" ,)');
  await expect(terminal(page)).toContainText(/redes=(lo,)?\s*asturia#/);

  // Pause: neither the guest output nor the instruction counter advance.
  await run(page, 'i=0; while [ $i -lt 100000 ]; do i=$((i+1)); echo tic$i; sleep 1; done');
  await expect(terminal(page)).toContainText('tic2', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.locator('#state')).toHaveText('en pausa');
  await page.waitForTimeout(500);
  const frozen = { text: await terminal(page).textContent(), count: await instructions(page) };
  await page.waitForTimeout(3000);
  expect(await terminal(page).textContent()).toBe(frozen.text);
  expect(await instructions(page)).toBe(frozen.count);
  await page.getByRole('button', { name: 'Reanudar' }).click();
  await expect.poll(() => terminal(page).textContent()).not.toBe(frozen.text);
  await expect.poll(() => instructions(page)).not.toBe(frozen.count);
  await terminal(page).focus();
  await page.keyboard.press('Control+c');
  await run(page, 'echo fin$((1+1))');
  await expect(terminal(page)).toContainText('fin2');

  // Save, destroy the file, restore: the file is back.
  await page.getByRole('button', { name: 'Guardar estado' }).click();
  await expect(page.locator('#message')).toContainText('Estado guardado', { timeout: 60_000 });
  await run(page, 'rm /root/nota.txt; cat /root/nota.txt');
  await expect(terminal(page)).toContainText("can't open '/root/nota.txt'");
  await page.getByRole('button', { name: 'Restaurar estado' }).click();
  await expect(page.locator('#message')).toContainText('Estado restaurado', { timeout: 60_000 });
  await run(page, 'echo recuperado:; cat /root/nota.txt');
  await expect(terminal(page)).toContainText(/\[estado restaurado\][\s\S]*recuperado:\s+archivo de Asturias/);

  // Cold reboot loses the RAM filesystem; power off returns to the initial state.
  await page.getByRole('button', { name: 'Reiniciar' }).click();
  await expect(terminal(page)).toContainText('asturia# ', { timeout: 180_000 });
  await run(page, 'cat /root/nota.txt');
  await expect(terminal(page)).toContainText("can't open '/root/nota.txt'");
  await page.getByRole('button', { name: 'Apagar' }).click();
  await expect(page.locator('#state')).toHaveText('apagada');
  await expect.poll(() => page.workers().length).toBe(0);

  // The listener does see the worker's downloads, so an empty external list means something.
  expect(requests.some((url) => url.endsWith('/vm/vmlinuz'))).toBe(true);
  const origin = new URL(baseURL!).origin;
  expect(requests.filter((url) => !/^(data|blob):/.test(url) && new URL(url).origin !== origin)).toEqual([]);
  expect(errors).toEqual([]);
});

test('el navegador bloquea las peticiones a otros orígenes', async ({ page }) => {
  await page.goto('/');
  const blocked = await page.evaluate(() => fetch('https://example.com/').then(() => false, () => true));
  expect(blocked).toBe(true);
});
