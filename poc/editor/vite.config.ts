import { defineConfig } from 'vite';

export default defineConfig({
  build: { rollupOptions: { input: ['index.html', 'contract.html'] } },
  // @ts-expect-error: read by Vitest, unknown to Vite's own type.
  test: { include: ['tests/unit/**/*.test.ts'] },
});
