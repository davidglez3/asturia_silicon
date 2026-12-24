import { defineConfig } from '@playwright/test';

const PORT = 4730;

export default defineConfig({
  testDir: 'tests',
  timeout: 240_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'es-ES' },
  // Edge: add { name: 'edge', use: { channel: 'msedge' } } where it is installed.
  // Firefox: PLAYWRIGHT_BROWSERS_PATH=<...>/poc/v86/.browsers npx playwright install firefox
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
