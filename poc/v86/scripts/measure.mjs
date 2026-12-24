// Sizes and timings of the built page (run «npm run build» first). Writes results/.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';
import { gzipSync } from 'node:zlib';

const REPEATS = Number(process.env.REPEATS ?? 5);
const summary = (v) => {
  const s = [...v].sort((a, b) => a - b);
  return { median: s[Math.floor(s.length / 2)], min: s[0], max: s.at(-1), n: s.length };
};
const size = (path) => {
  const data = readFileSync(path);
  return { bytes: data.length, gzip: gzipSync(data, { level: 9 }).length };
};

const worker = readdirSync('dist/assets').find((f) => f.startsWith('vm.worker'));
const results = {
  sizes: {
    'v86 JS (worker)': size(`dist/assets/${worker}`),
    ...Object.fromEntries(['v86.wasm', 'seabios.bin', 'vgabios.bin', 'vmlinuz', 'initramfs.gz'].map((f) => [f, size(`dist/vm/${f}`)])),
  },
};

const server = await preview({ preview: { port: 4740, strictPort: true } });
const samples = {};
const add = (key, value) => (samples[key] ??= []).push(value);
try {
  for (const ram of [128, 256, 512]) {
    for (let i = 0; i < (ram === 128 ? REPEATS : 3); i++) {
      const browser = await chromium.launch({ channel: 'chrome' });
      results.chrome = browser.version();
      const page = await browser.newPage();
      await page.goto('http://localhost:4740/');
      await page.selectOption('#ram', String(ram));
      // Private memory of the page's renderer process (includes its workers and wasm memory). Windows only.
      const cdp = await browser.newBrowserCDPSession();
      const memory = async () => {
        const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
        const ids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
        const command = `(Get-Process -Id ${ids.join(',')} | Measure-Object PrivateMemorySize64 -Sum).Sum`;
        return Number(execFileSync('powershell', ['-NoProfile', '-Command', command])) / 2 ** 20;
      };
      const before = await memory();
      const boot = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const tasks = [];
            const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries().map((e) => e.duration)));
            observer.observe({ type: 'longtask' });
            const terminal = document.getElementById('terminal');
            setTimeout(() => resolve({ failed: terminal.textContent.slice(-1500) }), 90_000);
            const start = performance.now();
            new MutationObserver((_, self) => {
              if (!terminal.textContent.includes('asturia# ')) return;
              self.disconnect();
              resolve({ ms: performance.now() - start, longTasks: tasks.length, longest: Math.max(0, ...tasks) });
            }).observe(terminal, { childList: true, characterData: true, subtree: true });
            document.getElementById('start').click();
          }),
      );
      if (boot.failed !== undefined) {
        results.failures = [...(results.failures ?? []), { ram, tail: boot.failed }];
        console.log('sin intérprete', ram, boot.failed);
        await browser.close();
        break;
      }
      console.log('arranque', ram, Math.round(boot.ms), new Date().toISOString());
      add(`${ram} boot ms`, Math.round(boot.ms));
      add(`${ram} main long tasks`, boot.longTasks);
      add(`${ram} longest task ms`, boot.longest);
      add(`${ram} renderer before MiB`, Math.round(before));
      add(`${ram} renderer booted MiB`, Math.round(await memory()));
      const message = page.locator('#message');
      for (const [button, label] of [['#save', 'Estado guardado'], ['#restore', 'Estado restaurado']]) {
        await page.click(button);
        await page.waitForFunction((l) => document.getElementById('message').textContent.startsWith(l), label);
        const text = await message.textContent();
        add(`${ram} ${button.slice(1)} ms`, Number(/en (\d+) ms/.exec(text)[1]));
        const bytes = /\((\d+) bytes\)/.exec(text)?.[1];
        if (bytes) add(`${ram} state bytes`, Number(bytes));
      }
      if (ram === 128 && i === 0) {
        await page.click('#terminal');
        for (const command of ['uname -a', 'echo suma=$((1234+4321))', 'free -m; ls /sys/class/net']) {
          await page.keyboard.type(command);
          await page.keyboard.press('Enter');
          await page.waitForTimeout(800);
        }
        mkdirSync('results', { recursive: true });
        writeFileSync('results/terminal.txt', await page.locator('#terminal').textContent());
        await page.screenshot({ path: 'results/pantalla.png', fullPage: true });
      }
      await browser.close();
    }
  }
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
results.samples = Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, summary(v)]));
mkdirSync('results', { recursive: true });
writeFileSync('results/medidas.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results));
