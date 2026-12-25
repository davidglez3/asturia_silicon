// Cost of the fixes of the review: the same levels before and after them.
// node docs/audit/datos/eventos-revision.mjs <folder with the earlier silicon.js and silicon_bg.wasm>
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const load = async (folder) => {
  const copy = join(mkdtempSync(join(tmpdir(), 'silicon-')), 'silicon.mjs');
  copyFileSync(join(folder, 'silicon.js'), copy);
  const engine = await import(pathToFileURL(copy));
  engine.initSync({ module: readFileSync(join(folder, 'silicon_bg.wasm')) });
  return engine;
};
const engines = [await load(process.argv[2]), await load(fileURLToPath(new URL('../../../apps/web/src/wasm/', import.meta.url)))];
const SOURCE = 'bucle: ADD R1, R1, #1\nSTORE R1, [R0 + #128]\nJMP bucle';
const cases = [0, 1].flatMap((model) => [0, 1, 2].flatMap((level) => [0, 1].map((version) => ({ model, level, version, speeds: [] }))));
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
for (let round = 0; round < 25; round++) {
  const hashes = {};
  for (const item of cases.toSorted(() => Math.random() - 0.5)) {
    const engine = engines[item.version];
    const machine = new engine.Simulator(0, 65536, 0, 256, item.model, false, true);
    const assembly = engine.assemble(0, SOURCE);
    machine.loadProgram(assembly.words, assembly.entry);
    machine.setTraceLevel(item.level);
    machine.run(300_000);
    const start = performance.now();
    let cycles = 0;
    while (performance.now() - start < 120) cycles += machine.run(20_000) === 0 ? 20_000 : NaN;
    item.speeds.push(cycles / (performance.now() - start) / 1000);
    machine.reset();
    machine.run(50_000);
    if ((hashes[item.model] ??= machine.stateHash()) !== machine.stateHash()) throw new Error('Different states');
    machine.free();
  }
}
const out = ['Millones de ciclos por segundo, mediana de 25 tramos de 120 ms en orden aleatorio: antes y después de la revisión. Mismo estado final en todos.'];
for (const model of [0, 1]) for (const level of [0, 1, 2]) {
  const [a, b] = [0, 1].map((version) => median(cases.find((item) => item.model === model && item.level === level && item.version === version).speeds));
  out.push(`${['multiciclo', 'pipeline  '][model]} ${['off    ', 'summary', 'full   '][level]} ${a.toFixed(2)} -> ${b.toFixed(2)} (${((100 * (b - a)) / a).toFixed(1)} %)`);
}
writeFileSync(new URL('eventos-revision.txt', import.meta.url), out.join('\n') + '\n');
console.log(out.join('\n'));
process.exit(0);
