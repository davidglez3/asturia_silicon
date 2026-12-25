// Coste de la placa 3D. Desde apps/web, tras `npm run build`: node ../../docs/audit/datos/placa.mjs
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const from = createRequire(pathToFileURL(`${process.cwd()}/package.json`));
const load = async (name) => import(pathToFileURL(from.resolve(name)).href);
const { chromium } = (await load('@playwright/test')).default ?? (await load('@playwright/test'));
const { preview } = await import(pathToFileURL(`${process.cwd()}/node_modules/vite/dist/node/index.js`).href);

const ROUNDS = 5;
const median = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];
const server = await preview({ preview: { port: 4395, strictPort: true } });

async function round(software, phone) {
  const browser = await chromium.launch({ channel: 'chrome', args: software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] });
  const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.6 } : { viewport: { width: 1440, height: 900 } });
  // Counts what is asked of the graphics card, without touching the application.
  await page.addInitScript(() => {
    const count = (window.count = { draws: 0, triangles: 0, textures: 0, buffers: 0 });
    const proto = WebGL2RenderingContext.prototype;
    const wrap = (name, note) => { const old = proto[name]; proto[name] = function (...a) { note(a, this); return old.apply(this, a); }; };
    const tris = (gl, mode, n) => (mode === gl.TRIANGLES ? n / 3 : 0);
    wrap('drawElements', ([m, n], gl) => { count.draws++; count.triangles += tris(gl, m, n); });
    wrap('drawArrays', ([m, , n], gl) => { count.draws++; count.triangles += tris(gl, m, n); });
    wrap('drawElementsInstanced', ([m, n, , , k], gl) => { count.draws++; count.triangles += tris(gl, m, n) * k; });
    wrap('drawArraysInstanced', ([m, , n, k], gl) => { count.draws++; count.triangles += tris(gl, m, n) * k; });
    wrap('createTexture', () => count.textures++);
    wrap('bufferData', ([, data]) => (count.buffers += typeof data === 'number' ? data : (data?.byteLength ?? 0)));
    window.marks = {};
    const look = () => {
      const h = document.querySelector('[data-testid=canvas3d]');
      const mark = (name, yes) => yes && (marks[name] ??= performance.now());
      mark('listo', document.body?.textContent.includes('Listo para ejecutar'));
      mark('base', h && ['base', 'board', 'all'].includes(h.dataset.built));
      mark('placa', h && ['board', 'all'].includes(h.dataset.built));
      mark('todo', h?.dataset.built === 'all');
      mark('acabada', h?.dataset.built === 'all' && h.dataset.refined === 'true');
      if (!marks.acabada) setTimeout(look, 5);
    };
    look();
  });
  await page.goto('http://localhost:4395/');
  await page.waitForFunction(() => window.marks.acabada, null, { timeout: 60000 });
  const marks = await page.evaluate(() => marks);
  // Images per second and work of each one while the camera turns.
  const turning = await page.evaluate(async () => {
    const h = document.querySelector('[data-testid=canvas3d]');
    const turn = [...document.querySelectorAll('button')].find((b) => /Girar a la derecha/.test(b.title + b.ariaLabel + b.textContent));
    const before = { ...count, frames: Number(h.dataset.frames), at: performance.now() };
    for (let i = 0; i < 6; i++) { turn.click(); await new Promise((r) => setTimeout(r, 400)); }
    const frames = Number(h.dataset.frames) - before.frames;
    return { fps: (frames * 1000) / (performance.now() - before.at), draws: (count.draws - before.draws) / frames, triangles: (count.triangles - before.triangles) / frames, textures: count.textures, buffers: count.buffers / 1048576 };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const heap = (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576;
  await browser.close();
  return { ...marks, ...turning, heap };
}

console.log(`Medianas de ${ROUNDS} rondas alternadas. Tiempos en ms desde la navegación, servidor local. «móvil»: solo el tamaño de pantalla, en este mismo equipo.`);
const cases = [['tarjeta', false, false], ['móvil', false, true], ['sin tarjeta', true, false]];
const all = new Map(cases.map(([name]) => [name, []]));
for (let i = 0; i < ROUNDS; i++) for (const [name, software, phone] of cases) all.get(name).push(await round(software, phone));
for (const [name, list] of all) console.log(name.padEnd(12), Object.keys(list[0]).map((k) => `${k} ${median(list.map((r) => r[k])).toFixed(k === 'fps' || k === 'heap' || k === 'buffers' ? 1 : 0)}`).join(' · '));
await server.close();
process.exit(0);
