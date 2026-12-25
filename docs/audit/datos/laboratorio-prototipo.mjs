import { readFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
import * as w from '../../../apps/web/src/wasm/silicon.js';
w.initSync({ module: readFileSync(new URL('../../../apps/web/src/wasm/silicon_bg.wasm', import.meta.url)) });
const D = 'examples/'; const list = JSON.parse(readFileSync(D + 'index.json', 'utf8'));
const sha = (...p) => { const h = createHash('sha256'); p.forEach((x) => h.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength))); return h.digest('hex').slice(0, 12); };
const machines = { base: [0, 4, 0, 0, 0, 0, 0, 0], 'I+D 128/16/1': [0, 4, 128, 16, 1, 128, 16, 1], pipe: [1, 4, 128, 16, 1, 128, 16, 2], 'pipe sin fwd': [2, 0, 0, 0, 0, 64, 4, 8] };
function run(p, isa, v) { const [model, wait, ...c] = v; const m = new w.Simulator(Uint32Array.of(isa, model, 65536, wait, ...c), 0, true); m.loadProgram(p.words, p.entry); const stop = m.run(5e6); const s = m.state();
  const mem = m.readMemory(0, 65536); const r = { stop, hash: m.stateHash(), state: s, mem, console: Buffer.from(m.console()).toString('latin1'), screen: m.screen() }; m.free(); return r; }
let same = 0, diff = [], repeat = 0;
for (const e of list) { const isa = e.isa === 'rv32i' ? 1 : 0; const p = w.assemble(isa, readFileSync(D + e.id + (isa ? '.s' : '.asm'), 'utf8')); const prog = { words: p.words, entry: p.entry };
  const all = Object.entries(machines).map(([n, v]) => [n, run(prog, isa, v), run(prog, isa, v)]);
  for (const [n, a, b] of all) if (a.hash === b.hash) repeat++; else console.log('NO REPITE', e.id, n);
  const base = all[0][1]; const words = [];
  for (const [n, a] of all.slice(1)) { const d = []; a.state.forEach((x, i) => { if (x !== base.state[i]) d.push(i); }); words.push(...d);
    const memSame = Buffer.compare(a.mem, base.mem) === 0; const out = a.console === base.console && String(a.screen) === String(base.screen);
    if (memSame && out && a.stop === base.stop) same++; else diff.push([e.id, n, 'memoria', memSame, 'salida', out, 'fin', a.stop, base.stop]); }
  console.log(e.id, 'palabras de estado que cambian entre máquinas:', [...new Set(words)].sort((a, b) => a - b).join(','));
}
console.log('repiten huella', repeat, 'de', list.length * 4, '| iguales a la base en memoria, salida y fin:', same, 'de', list.length * 3); console.log(diff);
