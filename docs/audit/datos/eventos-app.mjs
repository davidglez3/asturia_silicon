// Speed inside the application with each trace level, in Chrome. From apps/web, after
// `npm run build`: node ../../docs/audit/datos/eventos-app.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(join(process.cwd(), 'package.json'))('@playwright/test');
const PORT = 4319, ROUNDS = 4, WINDOW = 1500;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const out = [];
try {
  const url = `http://localhost:${PORT}`;
  for (let i = 0; i < 50; i++) if (await fetch(url).then(() => true, () => new Promise((done) => setTimeout(done, 100)))) break;
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url);
  const status = page.getByRole('region', { name: 'Ejecución' }).getByRole('status');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.getByText('Listo para ejecutar').waitFor();
  const type = async () => {
    await page.getByRole('textbox', { name: 'Código ensamblador' }).click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('aqui: ADD R1, R1, #1\nJMP aqui');
  };
  const cycles = async () => Number((await page.getByTestId('cycles').innerText()).replace(/\D/g, ''));
  await type();
  await page.getByLabel('Velocidad').selectOption('max');
  for (const cpu of ['multicycle', 'pipeline']) {
    await page.locator('.settings summary').click();
    await page.locator('.settings').getByLabel('Procesador').selectOption(cpu);
    await page.keyboard.press('Escape');
    const speeds = { full: [], summary: [], off: [] };
    for (let round = 0; round < ROUNDS; round++) {
      for (const level of Object.keys(speeds).sort(() => Math.random() - 0.5)) {
        await page.getByLabel('Traza').selectOption(level);
        await button('Ejecutar').click();
        await page.waitForTimeout(400);
        const [before, start] = [await cycles(), performance.now()];
        await page.waitForTimeout(WINDOW);
        speeds[level].push((await cycles() - before) / (performance.now() - start) / 1000);
        await button('Pausar').click();
        if (await status.innerText() !== 'En pausa') await page.getByText('En pausa').waitFor();
      }
    }
    for (const [level, list] of Object.entries(speeds)) {
      const sorted = list.sort((a, b) => a - b);
      out.push(`${cpu.padEnd(10)} ${level.padEnd(8)} mediana ${((sorted[1] + sorted[2]) / 2).toFixed(2)}, mínimo ${sorted[0].toFixed(2)}, máximo ${sorted.at(-1).toFixed(2)}`);
    }
  }
  out.unshift(`Chrome ${browser.version()}, vista inicial, ISA V1; millones de ciclos por segundo, ${ROUNDS} tramos de ${WINDOW} ms`);
  await browser.close();
} finally {
  server.kill();
}
writeFileSync(new URL('eventos-app.txt', import.meta.url), out.join('\n') + '\n');
console.log(out.join('\n'));
