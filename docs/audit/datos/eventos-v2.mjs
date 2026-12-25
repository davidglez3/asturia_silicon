// Speed of the engine with each trace level, compared with an earlier build:
// node docs/audit/datos/eventos-v2.mjs <folder with the earlier silicon.js and silicon_bg.wasm>
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PROCESSES = 4, ROUNDS = 5, SLICE = 120;
const CASES = [
  ['multiciclo V1', 0, 0], ['multiciclo RV32I', 1, 0], ['pipeline V1', 0, 1], ['pipeline RV32I', 1, 1],
];
const VARIANTS = ['antes sin', 'antes 256', 'off', 'summary', 'full'];
const SOURCES = ['bucle: ADD R1, R1, #1\nSTORE R1, [R0 + #128]\nJMP bucle', 'bucle: addi t0, t0, 1\nsw t0, 128(zero)\nj bucle'];
const median = (list) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const now = fileURLToPath(new URL('../../../apps/web/src/wasm/', import.meta.url));

if (process.argv[2] === 'child') {
  const load = async (folder) => {
    // As a module, wherever it is.
    const copy = join(mkdtempSync(join(tmpdir(), 'silicon-')), 'silicon.mjs');
    copyFileSync(join(folder, 'silicon.js'), copy);
    const engine = await import(pathToFileURL(copy));
    engine.initSync({ module: readFileSync(join(folder, 'silicon_bg.wasm')) });
    return engine;
  };
  const engines = [await load(process.argv[3]), await load(now)];
  const speeds = {}, hashes = {};
  for (let round = 0; round < ROUNDS; round++) {
    const order = CASES.flatMap((item) => VARIANTS.map((variant, i) => ({ item, variant, i, at: Math.random() }))).sort((a, b) => a.at - b.at);
    for (const { item: [name, set, model], variant, i } of order) {
      const engine = engines[i < 2 ? 0 : 1];
      const machine = new engine.Simulator(set, 65536, 0, i === 0 ? 0 : 256, model, false, true);
      if (i >= 2) machine.setTraceLevel(i - 2);
      machine.loadProgram(engine.assemble(set, SOURCES[set]).words, 0);
      machine.run(300_000);
      (hashes[name] ??= new Set()).add(machine.state().join());
      let cycles = 0;
      const start = performance.now();
      while (performance.now() - start < SLICE) { machine.run(20_000); cycles += 20_000; }
      (speeds[`${name}|${variant}`] ??= []).push(cycles / (performance.now() - start) / 1000);
      machine.free();
    }
  }
  const same = Object.values(hashes).every((set) => set.size === 1);
  const read = engines.map((engine) => {
    const machine = new engine.Simulator(0, 65536, 0, 256, 1, false, true);
    machine.loadProgram(engine.assemble(0, SOURCES[0]).words, 0);
    machine.run(1000);
    const start = performance.now();
    for (let i = 0; i < 2000; i++) machine.events(256);
    return (performance.now() - start) / 2;
  });
  console.log(JSON.stringify({ speeds, same, read }));
} else {
  const before = process.argv[2];
  const runs = Array.from({ length: PROCESSES }, () => {
    const { stdout, stderr, status } = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'child', before], { encoding: 'utf8' });
    if (status) throw new Error(stderr);
    return JSON.parse(stdout);
  });
  const out = [`${cpus()[0].model.trim()}, Node ${process.version}, ${PROCESSES} procesos, ${ROUNDS} tramos de ${SLICE} ms por caso, orden aleatorio`,
    'Millones de ciclos por segundo: mediana (mínimo-máximo)'];
  for (const [name] of CASES) {
    const all = Object.fromEntries(VARIANTS.map((variant) => [variant, runs.flatMap(({ speeds }) => speeds[`${name}|${variant}`])]));
    out.push(name);
    for (const variant of VARIANTS) out.push(`  ${variant.padEnd(10)} ${median(all[variant]).toFixed(2)} (${Math.min(...all[variant]).toFixed(2)}-${Math.max(...all[variant]).toFixed(2)})`);
    const change = (a, b) => `${((median(all[a]) / median(all[b]) - 1) * 100).toFixed(1)} %`;
    out.push(`  off frente a antes sin: ${change('off', 'antes sin')}; summary frente a antes 256: ${change('summary', 'antes 256')}; full frente a antes 256: ${change('full', 'antes 256')}`);
  }
  out.push(`Mismo estado tras 300.000 ciclos en todas las variantes: ${runs.every(({ same }) => same) ? 'sí' : 'NO'}`);
  out.push(`Codificar 256 eventos, en µs: antes ${median(runs.map(({ read }) => read[0])).toFixed(1)}, ahora ${median(runs.map(({ read }) => read[1])).toFixed(1)}`);
  out.push(`Tamaño del WASM: antes ${statSync(join(before, 'silicon_bg.wasm')).size}, ahora ${statSync(join(now, 'silicon_bg.wasm')).size} bytes`);
  writeFileSync(new URL('eventos-v2.txt', import.meta.url), out.join('\n') + '\n');
  console.log(out.join('\n'));
}
