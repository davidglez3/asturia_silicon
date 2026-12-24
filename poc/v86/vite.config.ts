import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Same-origin only: the browser itself blocks any external request, also from the workers.
// blob: is needed by v86's timer worker, wasm-unsafe-eval by its x86-to-wasm JIT.
const headers = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data:",
};

/** Changes with the files of the machine, which are kept in the browser by name. */
const folder = new URL('./public/vm/', import.meta.url);
const hash = createHash('sha256');
for (const name of existsSync(folder) ? readdirSync(folder).sort() : []) hash.update(name).update(readFileSync(new URL(name, folder)));

export default defineConfig({
  define: { __MACHINE__: JSON.stringify(hash.digest('hex').slice(0, 12)) },
  preview: { headers },
  worker: { format: 'es' },
});
