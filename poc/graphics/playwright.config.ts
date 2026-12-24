import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 90_000,
  use: { baseURL: 'http://localhost:4760', channel: 'chrome' },
  webServer: { command: 'node ../../apps/web/node_modules/vite/bin/vite.js preview --port 4760 --strictPort', url: 'http://localhost:4760' },
});
