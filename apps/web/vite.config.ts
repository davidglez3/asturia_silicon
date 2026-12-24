import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import vercel from '../../vercel.json' with { type: 'json' };

/** Production headers for every page, so that the browser tests use them. */
const headers = Object.fromEntries(
  vercel.headers[0]!.headers.map(({ key, value }) => [key, value]),
);

export default defineConfig({
  plugins: [react()],
  // The examples live at the root of the repository.
  server: { fs: { allow: ['../..'] } },
  preview: { headers },
  worker: { format: 'es' },
  build: { target: 'es2023' },
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'] },
});
