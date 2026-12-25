import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { expect, test } from '@playwright/test';

// A plain host: the site is in a folder and no header can be configured.
// With SITE_URL, the same checks are made on a published site.

const FOLDER = '/some-folder/';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

let server: Server | undefined;
let site = '';

test.beforeAll(async () => {
  // One process may run this more than once, always with a new server.
  site = process.env.SITE_URL ?? '';
  if (site) return;
  server = createServer(async (request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname;
    try {
      if (!path.startsWith(FOLDER)) throw new Error('outside the folder');
      const file = normalize(path.slice(FOLDER.length) || 'index.html');
      const body = await readFile(join('dist', file));
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'text/plain' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}${FOLDER}`;
});

test.afterAll(() => server?.close());

test('works in a folder of a host without headers', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(site);
  const step = page.getByRole('button', { name: 'Instrucción', exact: true });
  await expect(step).toBeEnabled();
  await expect(page.locator('.viewport canvas').first()).toBeVisible({ timeout: 20_000 });
  await step.click();
  await expect(page.locator('body')).not.toContainText('El motor no responde');
  expect(problems).toEqual([]);
});

test('the page forbids other sites by itself', async ({ page }) => {
  await page.goto(site);
  const blocked = await page.evaluate(
    () =>
      new Promise<string>((done) => {
        document.addEventListener('securitypolicyviolation', (event) =>
          done(event.effectiveDirective),
        );
        fetch('https://example.invalid/').catch(() => setTimeout(() => done('nothing'), 1000));
      }),
  );
  expect(blocked).toBe('connect-src');
});
