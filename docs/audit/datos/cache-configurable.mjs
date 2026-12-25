// Compara la velocidad del motor con la de una versión anterior, alternando las dos.
// Uso: node cache-configurable.mjs <carpeta con el WASM del commit 72cb724>
import { readFileSync } from 'node:fs';
import * as neu from '../../../apps/web/src/wasm/silicon.js';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const folder = resolve(process.argv[2]);
const old = await import(pathToFileURL(`${folder}/silicon.js`));
neu.initSync({ module: readFileSync(new URL('../../../apps/web/src/wasm/silicon_bg.wasm', import.meta.url)) });
old.initSync({ module: readFileSync(`${folder}/silicon_bg.wasm`) });
const p = neu.assemble(0, 'MOV R1, #0\nMOV R2, #0\nbucle:\nLOAD R3, [R2 + #512]\nADD R1, R1, R3\nSTORE R1, [R2 + #768]\nADD R2, R2, #4\nAND R2, R2, #255\nMOV R4, R1\nXOR R4, R4, R2\nJMP bucle');
const N = 1_500_000, median = (v) => v.sort((a, b) => a - b)[v.length >> 1];
for (const [name, model, cache] of [['multiciclo', 0, false], ['multiciclo con caché', 0, true], ['pipeline', 1, false], ['pipeline con caché', 1, true]]) for (const trace of [0, 2]) {
  const c = cache ? [128, 16, 1] : [0, 0, 0];
  const machines = [new old.Simulator(0, 65536, 0, 256, model, cache, true), new neu.Simulator(Uint32Array.of(0, model, 65536, 0, ...c, ...c), 256, true)];
  for (const m of machines) { m.loadProgram(p.words, p.entry); m.setTraceLevel(trace); m.run(N); }
  const r = [], t = [[], []];
  for (let k = 0; k < 24; k++) { const s = []; for (const i of k % 2 ? [0, 1] : [1, 0]) { const t0 = performance.now(); machines[i].run(N); s[i] = performance.now() - t0; t[i].push(s[i]); } r.push((s[1] / s[0] - 1) * 100); }
  r.sort((a, b) => a - b); console.log(`${name}, traza ${trace}: ${r[12].toFixed(1)} % (${r[6].toFixed(1)} a ${r[18].toFixed(1)}); ${(N / median(t[0]) / 1000).toFixed(0)} -> ${(N / median(t[1]) / 1000).toFixed(0)} M ciclos/s`);
}
