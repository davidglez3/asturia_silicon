import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import headers from './security-headers.json' with { type: 'json' };

/** For hosts that cannot send headers. A page cannot set frame-ancestors by itself. */
const policy = headers['Content-Security-Policy'].replace(/; frame-ancestors [^;]+/, '');

const policyInPage: Plugin = {
  name: 'policy-in-page',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
      injectTo: 'head-prepend',
    },
    {
      tag: 'meta',
      attrs: { name: 'referrer', content: headers['Referrer-Policy'] },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  // Relative: the same build works at the root of a domain and in a folder.
  base: './',
  plugins: [react(), policyInPage],
  // The examples live at the root of the repository.
  server: { fs: { allow: ['../..'] } },
  // The browser tests use the headers of production.
  preview: { headers },
  worker: { format: 'es' },
  build: { target: 'es2023' },
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'] },
});
