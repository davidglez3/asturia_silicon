// Start, speed and changes of workspace, in Chrome. From apps/web, after `npm run build`:
// node ../../docs/audit/datos/espacios.mjs [folder of the previous build, to compare]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(join(process.cwd(), 'package.json'))('@playwright/test');
const builds = { ahora: 'dist', ...(process.argv[2] && { antes: process.argv[2] }) };
const servers = Object.entries(builds).map(([name, folder], index) => ({
  name,
  url: `http://localhost:${4330 + index}`,
  process: spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(4330 + index), '--strictPort', '--outDir', folder], { stdio: 'ignore' }),
}));
const median = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];
const out = [];
try {
  for (const { url } of servers) for (let i = 0; i < 50; i++) if (await fetch(url).then(() => true, () => new Promise((done) => setTimeout(done, 100)))) break;
  const browser = await chromium.launch({ channel: 'chrome' });
  out.push(`Chrome ${browser.version()}, 1440 × 900, sin ventana; medianas`);
  const starts = {}, boards = {}, speeds = {};
  for (let round = 0; round < 7; round++) {
    for (const { name, url } of round % 2 ? servers : servers.toReversed()) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const start = performance.now();
      await page.goto(url);
      await page.getByText('Listo para ejecutar').waitFor();
      (starts[name] ??= []).push(performance.now() - start);
      await page.locator('.canvas3d[data-built=board], .canvas3d[data-built=all]').waitFor();
      (boards[name] ??= []).push(performance.now() - start);
      if (round < 5) {
        await page.getByRole('textbox', { name: 'Código ensamblador' }).click();
        await page.keyboard.press('Control+A');
        await page.keyboard.insertText('aqui: ADD R1, R1, #1\nJMP aqui');
        await page.getByLabel('Velocidad').selectOption('max');
        await page.getByRole('button', { name: 'Ejecutar', exact: true }).click();
        const cycles = async () => Number((await page.getByTestId('cycles').innerText()).replace(/\D/g, ''));
        await page.waitForTimeout(700);
        const [first, from] = [await cycles(), performance.now()];
        await page.waitForTimeout(1500);
        (speeds[name] ??= []).push((await cycles() - first) / (performance.now() - from) / 1000);
      }
      await context.close();
    }
  }
  for (const { name } of servers) {
    out.push(`${name}: listo ${median(starts[name]).toFixed(0)} ms, con la placa ${median(boards[name]).toFixed(0)} ms, multiciclo ${median(speeds[name]).toFixed(2)} Mciclos/s (${Math.min(...speeds[name]).toFixed(2)}-${Math.max(...speeds[name]).toFixed(2)})`);
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(servers[0].url);
  await page.locator('.canvas3d canvas').waitFor();
  const client = await page.context().newCDPSession(page);
  const heap = async () => {
    await client.send('HeapProfiler.collectGarbage');
    return (await client.send('Runtime.getHeapUsage')).usedSize / 1e6;
  };
  // From the key to the frame in which the space is drawn, with its 3D if it has it.
  const change = (digit) => page.evaluate(async (key) => {
    // The view is used again: what counts is that it draws once more.
    const drawn = () => Number(document.querySelector('.canvas3d')?.dataset.frames ?? 0);
    window.lastDrawn = Math.max(window.lastDrawn ?? 0, drawn());
    const from = performance.now();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: `Digit${key}`, altKey: true }));
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    const shown = performance.now() - from;
    // The canvas is on the page before anything is drawn on it: the view says what it has built.
    const until = async (...states) => {
      const flat = document.querySelector('.viewport[data-mode="2d"]') || !document.querySelector('.layout .viewport');
      const limit = performance.now() + 20_000;
      while (!flat && !(states.includes(document.querySelector('.canvas3d')?.dataset.built) && drawn() > window.lastDrawn)) {
        if (performance.now() > limit) throw new Error('The view has not been finished');
        await new Promise((done) => setTimeout(done, 5));
      }
      return performance.now() - from;
    };
    return [shown, await until('base', 'board', 'all'), await until('board', 'all')];
  }, digit);
  const names = ['Ordenador', 'Electrónica', 'Procesador', 'Memoria', 'Programación', 'Depuración'];
  const times = names.map(() => []);
  const before = [];
  for (let round = 0; round < 8; round++) {
    for (const index of [1, 2, 3, 4, 5, 0]) times[index].push(await change(index + 1));
    if (round === 1) before.push(await heap());
  }
  names.forEach((name, index) => {
    const known = times[index].slice(2);
    out.push(`${name.padEnd(13)} visible ${median(known.map(([shown]) => shown)).toFixed(0)} ms, primera imagen ${median(known.map(([, first]) => first)).toFixed(0)} ms, completo ${median(known.map(([, , all]) => all)).toFixed(0)} ms (máximo ${Math.max(...known.map(([, , all]) => all)).toFixed(0)})`);
  });
  out.push(`Memoria de JavaScript: ${before[0].toFixed(1)} MB tras 12 cambios, ${(await heap()).toFixed(1)} MB tras 48`);
  await browser.close();
} finally {
  for (const server of servers) server.process.kill();
}
writeFileSync(new URL('espacios.txt', import.meta.url), out.join('\n') + '\n');
console.log(out.join('\n'));
