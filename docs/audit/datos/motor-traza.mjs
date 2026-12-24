// Cost of storing events in the current engine. From the root of the repository,
// after `npm run wasm` in apps/web: node docs/audit/datos/motor-traza.mjs
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

const PROCESSES = 5, ROUNDS = 6, SLICE = 200;
const CASES = [
  ['multiciclo V1', 0, 0], ['multiciclo RV32I', 1, 0], ['pipeline V1', 0, 1], ['pipeline RV32I', 1, 1],
];
const SOURCES = ['bucle: ADD R1, R1, #1\nSTORE R1, [R0 + #128]\nJMP bucle', 'bucle: addi t0, t0, 1\nsw t0, 128(zero)\nj bucle'];
const median = (list) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

if (process.argv[2] === 'child') {
  const base = new URL('../../../apps/web/src/wasm/', import.meta.url);
  const engine = await import(new URL('silicon.js', base));
  const { memory } = engine.initSync({ module: readFileSync(new URL('silicon_bg.wasm', base)) });
  const words = SOURCES.map((source, set) => {
    const { words, diagnostics } = engine.assemble(set, source);
    if (diagnostics.length) throw new Error(diagnostics[0].message);
    return words;
  });
  const create = (set, model, capacity) => {
    const machine = new engine.Simulator(set, 65536, 0, capacity, model, false, true);
    machine.loadProgram(words[set], 0);
    machine.run(300_000);
    return machine;
  };
  const speeds = {};
  for (let round = 0; round < ROUNDS; round++) {
    const order = CASES.flatMap((item) => [0, 256].map((capacity) => ({ item, capacity, at: Math.random() }))).sort((a, b) => a.at - b.at);
    for (const { item: [name, set, model], capacity } of order) {
      const machine = create(set, model, capacity);
      let cycles = 0;
      const start = performance.now();
      while (performance.now() - start < SLICE) { machine.run(20_000); cycles += 20_000; }
      (speeds[`${name}|${capacity}`] ??= []).push(cycles / (performance.now() - start) / 1000);
      machine.free();
    }
  }
  const machine = create(0, 0, 256);
  const start = performance.now();
  for (let i = 0; i < 2000; i++) machine.events(256);
  const read = (performance.now() - start) / 2;
  machine.free();
  const before = memory.buffer.byteLength;
  create(0, 0, 65_536);
  console.log(JSON.stringify({ speeds, read, before, after: memory.buffer.byteLength }));
} else {
  const runs = Array.from({ length: PROCESSES }, () => {
    const { stdout, stderr, status } = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'child'], { encoding: 'utf8' });
    if (status) throw new Error(stderr);
    return JSON.parse(stdout);
  });
  const show = (list) => `${median(list).toFixed(2)} (${Math.min(...list).toFixed(2)}-${Math.max(...list).toFixed(2)})`;
  console.log(`${cpus()[0].model.trim()}, Node ${process.version}, ${PROCESSES} procesos, ${ROUNDS} tramos de ${SLICE} ms por caso, orden aleatorio`);
  console.log('Millones de ciclos por segundo: mediana (mínimo-máximo) de todos los tramos; coste: mediana y extremos de los cinco procesos');
  for (const [name] of CASES) {
    const all = (capacity) => runs.flatMap(({ speeds }) => speeds[`${name}|${capacity}`]);
    const costs = runs.map(({ speeds }) => 100 * (1 - median(speeds[`${name}|256`]) / median(speeds[`${name}|0`])));
    console.log(`${name.padEnd(17)} sin guardar ${show(all(0))}  con 256 ${show(all(256))}  coste ${show(costs)} %`);
  }
  console.log(`Leer 256 eventos desde JavaScript: ${show(runs.map(({ read }) => read))} microsegundos`);
  console.log(`Memoria WASM, MiB: ${runs[0].before / 2 ** 20} antes y ${runs[0].after / 2 ** 20} después de crear una máquina con 65.536 eventos llenos`);
}
