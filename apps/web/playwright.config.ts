import { defineConfig } from '@playwright/test';

const PORT = 4317;
/** Without a graphics card, like the computers of GitHub: the same checks, with more time. */
const software = Boolean(process.env.SOFTWARE_3D);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: software ? 120_000 : 30_000,
  expect: { timeout: software ? 20_000 : 5_000 },
  fullyParallel: true,
  workers: software ? 1 : 3,
  // On CI, each failure is also an annotation, readable without the logs.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    screenshot: 'only-on-failure',
    locale: 'es-ES',
    launchOptions: software ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {},
  },
  webServer: {
    // The production build is tested, not the development server.
    command: `npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    // Several parts of the suite can share one server.
    reuseExistingServer: Boolean(process.env.SHARED_SERVER),
  },
});
