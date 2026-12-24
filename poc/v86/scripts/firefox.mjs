// Boot time in Firefox: PLAYWRIGHT_BROWSERS_PATH=<...>/.browsers node scripts/firefox.mjs
import { firefox } from '@playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4741, strictPort: true } });
const times = [];
try {
  for (let i = 0; i < 3; i++) {
    const browser = await firefox.launch();
    const page = await browser.newPage();
    await page.goto('http://localhost:4741/');
    times.push(
      await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const terminal = document.getElementById('terminal');
            setTimeout(() => reject(new Error('sin arrancar en 60 s')), 60_000);
            const start = performance.now();
            new MutationObserver(() => {
              if (terminal.textContent.includes('asturia# ')) resolve(Math.round(performance.now() - start));
            }).observe(terminal, { childList: true, characterData: true, subtree: true });
            document.getElementById('start').click();
          }),
      ),
    );
    if (i === 0) console.log('Firefox', browser.version());
    await browser.close();
  }
  console.log('boot ms', times);
} finally {
  await server.close();
}
