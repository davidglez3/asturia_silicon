import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // The examples live at the root of the repository.
  server: { fs: { allow: ['../..'] } },
  worker: { format: 'es' },
  build: { target: 'es2023' },
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'] },
});
