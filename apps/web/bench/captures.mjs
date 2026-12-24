// Definitive captures: node bench/captures.mjs <folder> [name...]   (after npx vite build)
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';

const [out, ...names] = process.argv.slice(2);
const port = 4396 + Math.floor(Math.random() * 300);
mkdirSync(out, { recursive: true });
/** name: [steps, only the scene, size]. Steps move the camera with the mouse, like a person. */
const SHOTS = {
  '01-cenital': [['plain', 'drag -82 420', 'wheel 1'], true],
  '02-isometrica': [['plain'], true],
  '03-cpu-vrm': [['plain', 'wheel -15', 'pan 90 170', 'drag 40 -30'], true],
  '04-ram': [['plain', 'ram', 'wheel -2'], true],
  '05-chipset-pcie': [['plain', 'wheel -12', 'pan -90 -420', 'drag 60 10'], true],
  '06-nivel-de-placa': [['plain', 'wheel -16', 'drag 60 -105', 'pan 60 180'], true],
  '07-conectores': [['plain', 'drag 230 -55', 'wheel -9', 'pan 60 60'], true],
  '08-pistas-soldaduras': [['plain', 'wheel -21', 'pan 120 -60', 'wheel -6'], true],
  '09-chip': [['Chip'], true],
  '10-arquitectura': [['Arquitectura', 'run'], true],
  '11-interfaz-escritorio': [['run'], false],
  '12-interfaz-movil': [[], false, { width: 390, height: 844 }],
  '13-tableta-arquitectura': [['Arquitectura'], false, { width: 820, height: 1180 }],
  '14-mosfet': [['lab Inversor'], false],
  '15-finfet': [['lab Inversor', 'FinFET (ilustración)'], false],
};

const server = await preview({ configFile: false, root: new URL('..', import.meta.url).pathname.slice(1), preview: { port }, logLevel: 'silent' });
const { port: used } = server.httpServer.address();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] });
let failed = 0;
try {
  for (const [name, [steps, scene, viewport]] of Object.entries(SHOTS)) {
    if (names.length > 0 && !names.some((wanted) => name.startsWith(wanted))) continue;
    const page = await browser.newPage({ viewport: viewport ?? (scene ? { width: 2100, height: 1300 } : { width: 1600, height: 1000 }) });
    page.setDefaultTimeout(15_000);
    page.on('pageerror', (error) => console.log(name, error.message));
    try {
      await page.goto(`http://localhost:${used}/`);
      await page.locator('.canvas3d[data-built=all]').waitFor();
      const button = (label) => page.getByRole('button', { name: label, exact: true });
      const refined = async () => {
        await page.waitForTimeout(500);
        await page.locator('.canvas3d[data-refined=true]').first().waitFor({ timeout: 30_000 });
      };
      const box = await page.locator('.canvas3d').boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const drag = async (dx, dy, which) => {
        await page.mouse.move(x, y);
        await page.mouse.down({ button: which });
        await page.mouse.move(x + dx, y + dy, { steps: 10 });
        await page.mouse.up({ button: which });
        await page.waitForTimeout(400);
      };
      for (const step of steps) {
        const [verb, ...rest] = step.split(' ');
        const [a, b] = rest.map(Number);
        if (verb === 'plain') await button('Etiquetas').click();
        else if (verb === 'drag') await drag(a, b, 'left');
        else if (verb === 'pan') await drag(a, b, 'right');
        else if (verb === 'wheel') {
          await page.mouse.move(x, y);
          for (let i = 0; i < Math.abs(a); i++) { await page.mouse.wheel(0, Math.sign(a) * 100); await page.waitForTimeout(40); }
          await page.waitForTimeout(400);
        } else if (verb === 'ram') {
          await button('Hardware').click();
          await page.getByRole('navigation').getByRole('button', { name: 'RAM', exact: true }).click();
          await button('Centrar selección').click();
          await page.waitForTimeout(1200);
        } else if (verb === 'run') for (const order of ['Instrucción', 'Instrucción', 'Microfase', 'Microfase', 'Microfase']) await button(order).click();
        else if (verb === 'lab') {
          await button('Transistores').click();
          await page.locator('.canvas3d[data-built], .cell3d canvas').first().waitFor();
        } else await button(step).click();
        await page.waitForTimeout(200);
      }
      await refined();
      const path = `${out}/${name}.jpg`;
      await (scene ? page.locator('.canvas3d') : page).screenshot({ path, type: 'jpeg', quality: 90 });
      console.log(path);
    } catch (error) {
      failed++;
      console.log(name, String(error).split('\n').slice(0, 3).join(' '));
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
