// Turns the generated parts into a compressed file: node make-glb.mjs (after `npm run build`).
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))('@playwright/test');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((request, response) => {
  const path = request.url.split('?')[0];
  const file = join('dist', path === '/' ? 'index.html' : path);
  if (!existsSync(file)) return void response.writeHead(404).end();
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(0);
await new Promise((done) => server.once('listening', done));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${server.address().port}/?noboard`);
  await page.locator('#view[data-ready=true]').waitFor({ timeout: 60_000 });
  const raw = Buffer.from(await page.evaluate(() => window.poc.export()), 'base64');
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const model = await io.readBinary(new Uint8Array(raw));
  await model.transform(dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: 'high' }), prune());
  const small = await io.writeBinary(model);
  mkdirSync('public', { recursive: true });
  writeFileSync('public/pc.glb', small);
  const kb = (bytes) => `${Math.round(bytes.length / 1024)} KB (gzip ${Math.round(gzipSync(bytes).length / 1024)} KB)`;
  console.log(`GLB sin comprimir: ${kb(raw)}; con Meshopt: ${kb(small)}`);
} finally {
  await browser.close();
  server.close();
}
