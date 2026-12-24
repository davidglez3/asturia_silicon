// Builds are compared in the installed Chrome: gzip size, time to editable, keyboard.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { preview } from 'vite';

const RUNS = 9;
const PORT = 4701;
const dist = join(import.meta.dirname, '../dist/bench');
const variants = ['cm', 'monaco', 'monaco-full'];
const gz = (path) => gzipSync(readFileSync(path), { level: 9 }).length;
const kb = (bytes) => Math.round(bytes / 102.4) / 10;
const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];

const server = await preview({
  root: import.meta.dirname,
  configFile: false,
  build: { outDir: '../dist/bench' },
  preview: { port: PORT, strictPort: true },
});
const browser = await chromium.launch({ channel: 'chrome' });

async function load(name, throttled) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests = new Set();
  const errors = [];
  context.on('request', (r) => requests.add(new URL(r.url()).pathname));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (throttled) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 40,
      downloadThroughput: 10e6 / 8,
      uploadThroughput: 10e6 / 8,
    });
  }
  await page.goto(`http://localhost:${PORT}/${name}.html`);
  await page.waitForFunction(() => window.readyAt, null, { timeout: 60_000 });
  const ms = await page.evaluate(() => window.readyAt);
  return { context, page, ms, requests, errors };
}

const results = Object.fromEntries(variants.map((v) => [v, { fast: [], slow: [] }]));
// Interleaved, so that drift affects all variants alike.
for (let run = 0; run < RUNS; run++) {
  for (const name of variants) {
    for (const [mode, throttled] of [['fast', false], ['slow', true]]) {
      const { context, ms } = await load(name, throttled);
      results[name][mode].push(ms);
      await context.close();
    }
  }
}

const emitted = readdirSync(dist, { recursive: true })
  .map((f) => join(dist, f))
  .filter((f) => statSync(f).isFile());

for (const name of variants) {
  const { context, page, requests, errors } = await load(name, false);
  await page.waitForTimeout(1500); // late requests: worker, fonts
  const loaded = [...requests].map((p) => join(dist, p)).filter((f) => emitted.includes(f));
  const check = {};
  const focused = () => page.evaluate(() => !!document.activeElement?.closest('#editor'));
  const has = async (text) => (await page.locator('#editor').innerText()).includes(text);
  check.roleAndName = await page.getByRole('textbox', { name: /Código/ }).count();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('zzz');
  check.type = await has('zzz');
  await page.keyboard.press('Control+z');
  check.undo = !(await has('zzz'));
  const find = name === 'cm' ? page.locator('.cm-search') : page.locator('.find-widget.visible');
  await page.keyboard.press('Control+f');
  check.findOpens = await find.waitFor({ timeout: 3000 }).then(() => true, () => false);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check.escapeReturnsFocus = (await find.count()) === 0 && (await focused());
  await page.keyboard.press('F8');
  check.f8ShowsDiagnostic = await page
    .getByText('Registro inexistente: r9')
    .first()
    .waitFor({ timeout: 3000 })
    .then(() => true, () => false);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Tab');
  check.tabLeavesByDefault = !(await focused());
  if (!check.tabLeavesByDefault && name !== 'cm') {
    await page.keyboard.press('Control+m');
    await page.keyboard.press('Tab');
    check.tabLeavesAfterCtrlM = !(await focused());
  }
  console.log(
    JSON.stringify({
      name,
      requested: loaded.map((f) => `${f.slice(dist.length + 1)} ${kb(gz(f))} kB`),
      requestedGzipKB: kb(loaded.reduce((n, f) => n + gz(f), 0)),
      readyMs: Object.fromEntries(
        Object.entries(results[name]).map(([mode, v]) => [
          mode,
          { median: Math.round(median(v)), min: Math.round(Math.min(...v)), max: Math.round(Math.max(...v)) },
        ]),
      ),
      check,
      errors,
    }),
  );
  await context.close();
}
const response = await fetch(`http://localhost:${PORT}/cm.html`, { headers: { 'accept-encoding': 'gzip' } });
console.log({ runs: RUNS, chrome: browser.version(), encoding: response.headers.get('content-encoding') });
console.log(
  'emitted (all files, gzip kB):',
  kb(emitted.reduce((n, f) => n + gz(f), 0)),
  'files:',
  emitted.length,
);
await browser.close();
await server.close();
