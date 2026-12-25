import { sha256 } from '../project/hash';
import { decodeCaches, decodeState, type MachineState } from '../simulator/decode';
import { describeFault } from '../simulator/format';
import { readDocument, TIMING_VERSION, toValues } from '../simulator/machine';
import { SEVERITIES } from '../simulator/catalog.generated';
import { ISAS, PROTOCOL_VERSION } from '../workers/protocol';
import type * as Wasm from '../wasm/silicon';
import { LIMITS, type Counts, type Difference, type Outcome, type Plan, type Run, type Stop } from './experiment';

const BURST = 200_000;
const STOPS: (Stop | null)[] = [null, null, 'halted', 'faulted'];

interface Final {
  state: MachineState;
  memory: Uint8Array;
  console: Uint8Array;
  screen: Uint32Array;
}

const bytes = (words: Uint32Array) => new Uint8Array(words.buffer, words.byteOffset, words.byteLength);
const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (value, index) => value === b[index]);

function compare(a: Final, b: Final, names: (index: number) => string): Difference {
  const memory = { count: 0, first: [] as number[] };
  // What only one of them has counts as zero, which is how it starts.
  for (let i = 0; i < Math.max(a.memory.length, b.memory.length); i++) {
    if ((a.memory[i] ?? 0) === (b.memory[i] ?? 0)) continue;
    if (memory.count++ < 8) memory.first.push(i);
  }
  return {
    registers: a.state.registers.flatMap((value, index) => (value === b.state.registers[index] ? [] : [names(index)])),
    flags: JSON.stringify(a.state.flags) !== JSON.stringify(b.state.flags),
    pc: a.state.pc !== b.state.pc,
    console: !same(a.console, b.console),
    screen: !same(a.screen, b.screen),
    memory,
  };
}

function hashOf({ state, memory, console, screen }: Final): Promise<string> {
  let end = memory.length;
  while (end > 0 && memory[end - 1] === 0) end--;
  const head = new TextEncoder().encode(JSON.stringify([state.registers, state.flags, state.pc, state.status, [...console], [...screen]]));
  const all = new Uint8Array(head.length + end);
  all.set(head);
  all.set(memory.subarray(0, end), head.length);
  return sha256(all);
}

/** Runs the plan, one machine after another, each one new. It only returns
 * complete results. */
export async function runPlan(
  wasm: typeof Wasm,
  { source, isa, machines, cycles }: Plan,
  { now, progress }: { now(): number; progress(machine: number, part: number): void },
): Promise<Outcome> {
  if (machines.length < 2 || machines.length > LIMITS.machines || !(cycles > 0 && cycles <= LIMITS.cycles)) throw new Error('El experimento no es válido');
  const isaNumber = ISAS.indexOf(isa);
  const assembly = wasm.assemble(isaNumber, source);
  const { words, entry } = assembly;
  const [problem] = assembly.diagnostics;
  const failure = problem && `El programa tiene errores. Línea ${problem.line}: ${problem.message}`;
  assembly.free();
  if (failure) throw new Error(failure);
  if (words.length === 0) throw new Error('El programa está vacío');
  // All of them, before running any.
  const plans = machines.map((machine) => {
    // The program decides the architecture.
    const values = Uint32Array.from(toValues({ ...readDocument(machine).config, isa }));
    for (const { severity, message } of wasm.checkMachine(values, 4 * words.length)) {
      if (SEVERITIES[severity] === 'error') throw new Error(`«${machine.name}» no puede ejecutar este programa. ${message}`);
    }
    return { machine: { ...machine, processor: { ...machine.processor, isa } }, values };
  });
  const program = new Uint8Array(8 + words.byteLength);
  program.set(bytes(Uint32Array.of(isaNumber, entry)));
  program.set(bytes(words), 8);
  const hash = await sha256(program);
  const names = (index: number) => (isa === 'v1' ? `R${index}` : `x${index}`);
  let first: Final | null = null;
  const runs: Run[] = [];
  for (const [index, { machine, values }] of plans.entries()) {
    progress(index, 0);
    // Without recording events: only what the machine always counts.
    const simulator = new wasm.Simulator(values, 0, true);
    try {
      simulator.setTraceLevel(0);
      simulator.loadProgram(words, entry);
      let stop: Stop | null = null;
      const start = now();
      let left = cycles;
      while (stop === null && left > 0) {
        const burst = Math.min(left, BURST);
        stop = STOPS[simulator.run(burst)] ?? null;
        left -= burst;
        progress(index, 1 - left / cycles);
      }
      const milliseconds = now() - start;
      const state = decodeState(simulator.state());
      stop ??= 'limit';
      const caches = decodeCaches(simulator.caches());
      const counts: Counts = {
        cycles: state.cycles,
        instructions: state.retired,
        codeHits: caches?.code?.hits ?? null,
        codeMisses: caches?.code?.misses ?? null,
        dataHits: caches?.data?.hits ?? null,
        dataMisses: caches?.data?.misses ?? null,
        dataStalls: state.totals?.dataStalls ?? null,
        memoryWaits: state.totals?.memoryWaits ?? null,
        busConflicts: state.totals?.busConflicts ?? null,
        flushed: state.totals?.flushed ?? null,
      };
      const end: Final = { state, memory: simulator.readMemory(0, machine.memory.ramBytes), console: simulator.console(), screen: simulator.screen() };
      const key = await sha256(new TextEncoder().encode(JSON.stringify([hash, '', cycles, TIMING_VERSION, [...values]])));
      runs.push({ key, machine, stop, fault: state.fault && describeFault(state.fault), counts, final: await hashOf(end), difference: null, milliseconds });
      first ??= end;
      if (index > 0) runs[index]!.difference = compare(first, end, names);
    } finally {
      simulator.free();
    }
  }
  // Unfinished work has no final state to compare.
  if (runs.some(({ stop }) => stop === 'limit')) for (const run of runs) run.difference = null;
  return { sha256: hash, engine: { timingVersion: TIMING_VERSION, protocol: PROTOCOL_VERSION }, runs };
}
