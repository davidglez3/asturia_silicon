// Baseline of the simulator: node bench/baseline.mjs [startup|speed|drawing]  (after npx vite build)
// Own profile, headless Chrome with the real GPU, production build served locally.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { cpus, totalmem, release } from 'node:os';
import { gzipSync } from 'node:zlib';
import { preview } from 'vite';

const only = process.argv[2];
const port = 4395;
const V1 = 'bucle: ADD R1, R1, #1\nSTORE R1, [R0 + #128]\nJMP bucle';
const RV = 'bucle: addi a0, a0, 1\nsw a0, 128(zero)\nj bucle';
const summary = (values, digits = 1) => {
  const v = [...values].sort((a, b) => a - b);
  const at = (q) => Number((v[Math.min(v.length - 1, Math.floor(q * v.length))] ?? NaN).toFixed(digits));
  return { mean: Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(digits)), median: at(0.5), p95: at(0.95), min: at(0), max: at(1), n: v.length };
};
const print = (name, value) => console.log(name.padEnd(34), JSON.stringify(value));

const server = await preview({ configFile: false, root: new URL('..', import.meta.url).pathname.slice(1), preview: { port, strictPort: true }, logLevel: 'silent' });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] });

async function fresh() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  // The memory of the engine is only visible from inside its worker.
  await page.route(/worker.*\.js/, async (route) => {
    const response = await route.fetch();
    const wrap = `for (const k of ['instantiate', 'instantiateStreaming']) { const f = WebAssembly[k]; WebAssembly[k] = async (...a) => { const r = await f(...a); self.memoryOfEngine = (r.instance ?? r).exports.memory; return r; }; }\n`;
    await route.fulfill({ response, body: wrap + (await response.text()) });
  });
  await page.addInitScript(() => {
    const seen = (globalThis.seen = { long: [], work: [], frames: [] });
    new PerformanceObserver((list) => seen.long.push(...list.getEntries().map((e) => e.duration))).observe({ entryTypes: ['longtask'] });
    const mark = (name, found) => { if (!(name in seen) && found) seen[name] = performance.now(); };
    new MutationObserver(() => {
      mark('ready', document.body?.textContent.includes('Listo para ejecutar'));
      mark('editor', document.querySelector('.cm-content[contenteditable=true]'));
      const built = document.querySelector('.canvas3d')?.dataset.built;
      mark('board', built && built !== 'none' && document.querySelector('.canvas3d').dataset.frames);
      mark('details', built === 'board' || built === 'all');
      mark('all', built === 'all');
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    const request = globalThis.requestAnimationFrame.bind(globalThis);
    globalThis.requestAnimationFrame = (callback) =>
      request((time) => {
        const drawn = () => document.querySelector('.canvas3d')?.dataset.frames;
        const [before, start] = [drawn(), performance.now()];
        callback(time);
        // Only the callbacks that made an image count.
        if (drawn() === before) return;
        const script = performance.now() - start;
        // Reading a pixel waits for the graphics card.
        if (globalThis.waitForCard) globalThis.card.readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4));
        seen.work.push({ at: start, script, whole: performance.now() - start });
      });
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const made = context.call(this, type, ...rest);
      if (type === 'webgl2') globalThis.card = made;
      return made;
    };
    globalThis.watch = (ms) => new Promise((resolve) => {
      seen.work.length = 0;
      setTimeout(() => resolve([...seen.work]), ms);
    });
  });
  await page.goto(`http://localhost:${port}/`);
  await page.locator('.canvas3d[data-built=all]').waitFor({ timeout: 20_000 });
  return { page, context };
}

try {
  const { page: first, context: about } = await fresh();
  print('equipment', { cpu: cpus()[0].model.trim(), ramGiB: Number((totalmem() / 2 ** 30).toFixed(1)), windows: release(), chrome: browser.version(),
    gpu: await first.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); }) });
  await about.close();

  if (!only || only === 'startup') {
    const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/'));
    const size = new Map(files.map((f) => [f.replace(/^.*?dist/, ''), gzipSync(readFileSync(f), { level: 9 }).length / 1024]));
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const asked = new Set();
    context.on('request', (r) => { const { pathname } = new URL(r.url()); asked.add(pathname === '/' ? '/index.html' : pathname); });
    await page.goto(`http://localhost:${port}/`);
    await page.locator('.canvas3d[data-built=all]').waitFor();
    const kb = (keep) => Number([...size].filter(([f]) => keep(f)).reduce((sum, [, s]) => sum + s, 0).toFixed(1));
    print('gzip KB: first visit, with 3D', kb((f) => asked.has(f)));
    print('gzip KB: on demand (laboratories)', kb((f) => !asked.has(f)));
    print('gzip KB: WASM', kb((f) => f.endsWith('.wasm')));
    await context.close();
    const runs = [];
    for (let i = 0; i < 9; i++) { const { page, context } = await fresh(); runs.push(await page.evaluate(() => ({ ...seen, long: Math.max(0, ...seen.long) }))); await context.close(); }
    for (const key of ['ready', 'editor', 'board', 'details', 'all', 'long']) print(`ms, new profile: ${key}`, summary(runs.map((r) => r[key]), 0));
  }

  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const write = async (page, text) => { await page.getByRole('textbox', { name: 'Código ensamblador' }).click(); await page.keyboard.press('Control+A'); await page.keyboard.type(text); };
  if (!only || only === 'speed') {
    for (const [name, isa, processor] of [['multicycle', 'v1'], ['multicycle RV32I', 'rv32i'], ['pipeline', 'v1', 'pipeline']]) {
      const { page, context } = await fresh();
      if (isa === 'rv32i') await page.getByRole('combobox', { name: 'Arquitectura' }).selectOption('rv32i');
      if (processor) { await page.locator('.settings summary').click(); await page.getByLabel('Procesador').selectOption(processor); await page.keyboard.press('Escape'); }
      await write(page, isa === 'v1' ? V1 : RV);
      await page.getByLabel('Velocidad').selectOption('max');
      const cycles = async () => ({ n: Number((await page.getByTestId('cycles').innerText()).replace(/\D/g, '')), t: performance.now() });
      for (const view of ['Esquema', '3D']) {
        await button(page, view).click();
        await button(page, 'Ejecutar').click();
        await page.waitForTimeout(600);
        const speeds = [];
        for (let i = 0; i < 5; i++) { const a = await cycles(); await page.waitForTimeout(900); const b = await cycles(); speeds.push((b.n - a.n) / (b.t - a.t) / 1000); }
        await button(page, 'Pausar').click();
        print(`million cycles/s: ${name}, ${view}`, summary(speeds, 2));
      }
      await context.close();
    }
  }

  if (!only || only === 'drawing') {
    const { page, context } = await fresh();
    const measure = async (name, ms) => {
      const work = await page.evaluate((time) => globalThis.watch(time), ms);
      const gaps = work.slice(1).map(({ at }, i) => at - work[i].at);
      print(`${name}: images per second`, Number((1000 / summary(gaps, 3).mean).toFixed(1)));
      print(`${name}: ms between images`, summary(gaps));
      print(`${name}: ms, script`, summary(work.map((w) => w.script), 2));
      if (await page.evaluate(() => globalThis.waitForCard)) print(`${name}: ms, script and card`, summary(work.map((w) => w.whole), 2));
    };
    await button(page, 'Girar a la derecha').click();
    const box = await page.locator('.canvas3d').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const turn = async (name) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      const turning = measure(name, 3500);
      const end = Date.now() + 3600;
      for (let i = 0; Date.now() < end; i++) await page.mouse.move(x + 200 * Math.sin(i / 60), y);
      await turning;
      await page.mouse.up();
    };
    await turn('camera');
    // Apart, because waiting for the card slows the page.
    await page.evaluate(() => (globalThis.waitForCard = true));
    await turn('camera, waiting');
    await page.evaluate(() => (globalThis.waitForCard = false));
    await write(page, V1);
    await page.getByLabel('Velocidad').selectOption('max');
    await button(page, 'Ejecutar').click();
    await page.waitForTimeout(600);
    await measure('running', 3500);
    await page.evaluate(() => (globalThis.waitForCard = true));
    await measure('running, waiting', 3000);
    await button(page, 'Pausar').click();
    await page.locator('.canvas3d[data-refined=true]').waitFor({ timeout: 20_000 });
    const session = await context.newCDPSession(page);
    await session.send('HeapProfiler.collectGarbage');
    print('MB: JavaScript, main thread', Number((await session.send('Runtime.getHeapUsage')).usedSize / 2 ** 20).toFixed(1));
    const worker = page.workers()[0];
    print('MB: WASM memory', await worker.evaluate(() => self.memoryOfEngine ? Number((self.memoryOfEngine.buffer.byteLength / 2 ** 20).toFixed(2)) : 'unknown'));
    const drawn = () => page.locator('.canvas3d').getAttribute('data-frames');
    const before = await drawn();
    await page.waitForTimeout(2000);
    print('images drawn in 2 s of pause', Number(await drawn()) - Number(before));
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
