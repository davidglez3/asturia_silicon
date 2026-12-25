import { readFileSync } from 'node:fs';
import * as w from '../../../apps/web/src/wasm/silicon.js';
const mod = new WebAssembly.Module(readFileSync(new URL('../../../apps/web/src/wasm/silicon_bg.wasm', import.meta.url)));
const out = w.initSync({ module: mod });
const med = (v) => v.sort((a, b) => a - b)[v.length >> 1];
const time = (f, n = 200) => { const t = []; for (let i = 0; i < n; i++) { const a = performance.now(); f(); t.push(performance.now() - a); } return med(t); };
const p = w.assemble(0, 'MOV R1, #0\nMOV R2, #0\nbucle:\nLOAD R3, [R2 + #512]\nADD R1, R1, R3\nSTORE R1, [R2 + #768]\nADD R2, R2, #4\nAND R2, R2, #255\nMOV R4, R1\nXOR R4, R4, R2\nJMP bucle');
const words = p.words;
for (const ram of [4096, 65536, 1048576]) console.log('crear+cargar+liberar, RAM', ram, time(() => { const m = new w.Simulator(Uint32Array.of(0, 1, ram, 4, 1024, 4, 8, 1024, 4, 8), 0, true); m.loadProgram(words, 0); m.free(); }).toFixed(3), 'ms');
console.log('memoria WASM', out.memory.buffer.byteLength / 1048576, 'MiB');
for (const [n, model, c] of [['multiciclo', 0, [128,16,1]], ['pipeline', 1, [128,16,1]], ['pipeline 1024/4/8', 1, [1024,4,8]]]) for (const cap of [0, 256]) for (const lvl of cap ? [0, 1, 2] : [0]) {
  const m = new w.Simulator(Uint32Array.of(0, model, 65536, 4, ...c, ...c), cap, true); m.loadProgram(words, 0); m.setTraceLevel(lvl); m.run(3e5);
  const t = time(() => m.run(1e6), 9); 
  const parts = cap === 256 && lvl === 2 ? { state: () => m.state(), events: () => m.events(256), counts: () => m.eventCounts(), memory: () => m.readMemory(0, 256), pipeline: () => m.pipeline(), caches: () => m.caches(), devices: () => m.devices(), screen: () => m.screen(), console: () => m.console() } : {};
  const msg = Object.fromEntries(Object.entries(parts).map(([k, f]) => [k, f()]));
  console.log(n, 'traza', lvl, 'cap', cap, (1000 / t).toFixed(1), 'M ciclos/s', Object.entries(parts).map(([k, f]) => `${k} ${(time(f, 2000) * 1000).toFixed(1)}µs`).join(' '), parts.state ? `structuredClone ${(time(() => structuredClone(msg), 500) * 1000).toFixed(0)}µs` : '');
}
