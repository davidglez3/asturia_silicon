import { defineConfig } from 'vite';

const file = (name: string) => `${import.meta.dirname}/${name}.html`;

export default defineConfig({
  root: import.meta.dirname,
  build: {
    outDir: '../dist/bench',
    emptyOutDir: true,
    rollupOptions: { input: [file('cm'), file('monaco'), file('monaco-full')] },
  },
});
