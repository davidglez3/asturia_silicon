import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4700', locale: 'es-ES' },
  // Firefox is looked for in PLAYWRIGHT_BROWSERS_PATH, see poc/v86.
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  webServer: {
    command: 'npx vite preview --port 4700 --strictPort',
    port: 4700,
    reuseExistingServer: false,
  },
});
