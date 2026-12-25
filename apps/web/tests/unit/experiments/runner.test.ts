import { describe, expect, it } from 'vitest';
import { readExperiment, METRICS, resultOf, toCsv, remarks, type Experiment, type Plan } from '../../../src/experiments/experiment';
import { runPlan } from '../../../src/experiments/runner';
import { INITIAL, INITIAL_CACHE, newIdentity, toDocument } from '../../../src/simulator/machine';
import { Session } from '../../../src/simulator/session';
import type { MachineConfig } from '../../../src/workers/protocol';
import { LocalWorker } from '../local-worker';
import { CACHED, exampleIndex, readExample, wasm } from '../wasm';

const machine = (name: string, change: Partial<MachineConfig> = {}) => toDocument({ config: { ...INITIAL, ...change }, identity: newIdentity(name) });
const run = (plan: Partial<Plan>) => runPlan(wasm, { source: '', isa: 'v1', machines: [], cycles: 5_000_000, ...plan }, { now: () => performance.now(), progress: () => undefined });
const MACHINES = [machine('Base'), machine('Caché', { waitStates: 4, caches: CACHED }), machine('Pipeline', { cpu: 'pipeline', caches: CACHED }), machine('Sin adelantos', { cpu: 'pipeline-stalls', waitStates: 1 })];
const sourceOf = ({ id, isa }: (typeof exampleIndex)[number]) => readExample(`${id}${isa ? '.s' : '.asm'}`);
const experiment = async (plan: Partial<Plan>): Promise<Experiment> => {
  const { sha256, ...rest } = await run(plan);
  return { format: 'asturia-silicon-experiment', version: 1, id: 'x', name: 'P', created: '2026-12-25', program: { path: 'a.asm', isa: 'v1', source: plan.source!, sha256 }, inputs: { console: '' }, limits: { cycles: 5_000_000 }, ...rest };
};

describe('An experiment', () => {
  it('gives the figures that the session shows, with every example', async () => {
    for (const example of exampleIndex) {
      const isa = example.isa ?? 'v1';
      const source = sourceOf(example);
      const { runs } = await run({ source, isa, machines: MACHINES });
      for (const { machine: { memory, processor, caches }, counts, stop } of runs) {
        const session = new Session(() => new LocalWorker());
        await session.start();
        await session.setMachine({ config: { isa, cpu: processor.model, ramSize: memory.ramBytes, waitStates: memory.waitStates, caches }, identity: newIdentity() });
        session.setSource(source);
        session.setSpeed('max');
        await session.run();
        await expect.poll(() => session.getState().stop, { timeout: 20_000 }).toBe(stop);
        const { machine: state, caches: shown } = session.getState().snapshot!;
        expect(counts, example.id).toEqual({
          cycles: state.cycles, instructions: state.retired,
          codeHits: shown?.code?.hits ?? null, codeMisses: shown?.code?.misses ?? null,
          dataHits: shown?.data?.hits ?? null, dataMisses: shown?.data?.misses ?? null,
          dataStalls: state.totals?.dataStalls ?? null, memoryWaits: state.totals?.memoryWaits ?? null, busConflicts: state.totals?.busConflicts ?? null, flushed: state.totals?.flushed ?? null,
        });
        session.dispose();
      }
    }
  }, 60_000);

  it('gives the figures that were calculated by hand for the ways', async () => {
    const shape = { ...INITIAL_CACHE };
    const cache = (ways: number) => ({ instruction: null, data: { ...shape, ways } });
    const { runs } = await run({ source: readExample('15-vias.asm'), machines: [machine('1', { waitStates: 0, caches: cache(1) }), machine('2', { waitStates: 0, caches: cache(2) })] });
    expect(runs.map(({ counts }) => [counts.cycles, counts.dataMisses])).toEqual([[353, 20], [281, 2]]);
    // 18 misses less, of 4 words each.
    expect(runs[0]!.counts.cycles - runs[1]!.counts.cycles).toBe(18 * 4);
  });

  it('does not depend on the order, and repeats the same', async () => {
    const source = readExample('15-vias.asm');
    const [a, b, again] = [await run({ source, machines: MACHINES }), await run({ source, machines: MACHINES.toReversed() }), await run({ source, machines: MACHINES })];
    expect(resultOf(again)).toBe(resultOf(a));
    expect(b.runs.toReversed().map(({ key, counts, final }) => ({ key, counts, final }))).toEqual(a.runs.map(({ key, counts, final }) => ({ key, counts, final })));
    expect(new Set(a.runs.map(({ key }) => key)).size).toBe(4);
    expect(new Set(a.runs.map(({ final }) => final)).size).toBe(1);
    // Comments are not the program; another limit is another run.
    const commented = await run({ source: `; nada\n${source}`, machines: MACHINES });
    expect(commented.sha256).toBe(a.sha256);
    expect((await run({ source, machines: MACHINES, cycles: 4_000_000 })).runs[0]!.key).not.toBe(a.runs[0]!.key);
    // As many instructions and the same entry, but others.
    const [one, two] = [await run({ source: 'MOV R1, #1\nHALT', machines: MACHINES }), await run({ source: 'MOV R1, #2\nHALT', machines: MACHINES })];
    expect(one.sha256).not.toBe(two.sha256);
    expect(one.runs[0]!.key).not.toBe(two.runs[0]!.key);
  });

  it('says what is different at the end', async () => {
    for (const item of exampleIndex) {
      const { runs } = await run({ source: sourceOf(item), isa: item.isa ?? 'v1', machines: MACHINES });
      for (const { difference, final } of runs.slice(1)) {
        const { registers, flags, pc, console, screen, memory } = difference!;
        const isSame = registers.length === 0 && !flags && !pc && !console && !screen && memory.count === 0;
        expect(isSame, item.id).toBe(final === runs[0]!.final);
      }
    }
    // The timer tells how many cycles there have been, which depends on the machine.
    // Only the RAM tells that the value was stored: R2 ends the same.
    const quiet = await run({ source: 'MOV R1, #1000\nSTORE R1, [R0 - #240]\nNOP\nLOAD R2, [R0 - #236]\nLI R3, dato\nSTORE R2, [R3]\nMOV R2, #0\nHALT\ndato: .word 0', machines: MACHINES });
    expect(quiet.runs[1]!.difference).toMatchObject({ registers: [], memory: { count: 1 } });
    expect(quiet.runs[1]!.final).not.toBe(quiet.runs[0]!.final);
    const { runs } = await run({ source: 'MOV R1, #1000\nSTORE R1, [R0 - #240]\nNOP\nLOAD R2, [R0 - #236]\nLI R3, dato\nSTORE R2, [R3]\nHALT\ndato: .word 0', machines: MACHINES });
    expect(runs[1]!.difference).toMatchObject({ registers: ['R2'], console: false, screen: false, memory: { count: 1 } });
    expect(runs[1]!.final).not.toBe(runs[0]!.final);
  });

  it('a larger RAM is not a difference by itself', async () => {
    const { runs } = await run({ source: 'MOV R1, #7\nHALT', machines: [machine('A'), machine('B', { ramSize: 1048576 })] });
    expect(runs[1]).toMatchObject({ final: runs[0]!.final, difference: { registers: [], memory: { count: 0 } } });
  });

  it('a fault is a result, and an endless program stops at the limit', async () => {
    const fault = await run({ source: 'MOV R1, #1\nLOAD R2, [R1]\nHALT', machines: MACHINES });
    expect(fault.runs.map(({ stop }) => stop)).toEqual(['faulted', 'faulted', 'faulted', 'faulted']);
    expect(fault.runs[0]!.fault).toBeTruthy();
    const endless = await run({ source: 'x: JMP x', machines: MACHINES, cycles: 300_000 });
    expect(endless.runs.map(({ stop, counts, difference }) => [stop, counts.cycles, difference])).toEqual(Array.from({ length: 4 }, () => ['limit', 300_000, null]));
  });

  it('ending in the last cycle allowed is ending', async () => {
    const machines = [machine('A'), machine('B')];
    const { cycles } = (await run({ source: 'HALT', machines })).runs[0]!.counts;
    expect((await run({ source: 'HALT', machines, cycles })).runs.map(({ stop }) => stop)).toEqual(['halted', 'halted']);
    expect((await run({ source: 'HALT', machines, cycles: cycles - 1 })).runs.map(({ stop }) => stop)).toEqual(['limit', 'limit']);
  });

  it('calculates with the formula it shows', () => {
    const counts = { cycles: 300, instructions: 100, codeHits: 3, codeMisses: 1, dataHits: 1, dataMisses: 4, dataStalls: null, memoryWaits: null, busConflicts: null, flushed: null };
    const value = (id: string) => METRICS.find((metric) => metric.id === id)!.value(counts);
    expect([value('cpi'), value('codeRate'), value('dataRate')]).toEqual([3, 75, 20]);
    expect(METRICS.find(({ id }) => id === 'cpi')!.value({ ...counts, instructions: 0 })).toBeNull();
  });

  it('runs nothing if something is not possible', async () => {
    await expect(run({ source: 'NADA', machines: MACHINES })).rejects.toThrow(/tiene errores\. Línea 1/);
    await expect(run({ source: '', machines: MACHINES })).rejects.toThrow(/vacío/);
    await expect(run({ source: `HALT\n${'NOP\n'.repeat(20_000)}`, machines: [machine('Grande', { ramSize: 1048576 }), machine('Pequeña')] })).rejects.toThrow(/«Pequeña» no puede ejecutar este programa/);
    await expect(run({ source: 'HALT', machines: [machine('A')] })).rejects.toThrow(/no es válido/);
  });

  it('never shows as zero what it cannot count', async () => {
    const { runs } = await run({ source: 'HALT', machines: [machine('A'), machine('B', { cpu: 'pipeline', caches: CACHED })] });
    const values = runs.map(({ counts }) => Object.fromEntries(METRICS.map(({ id, value }) => [id, value(counts)])));
    expect(values[0]).toMatchObject({ dataHits: null, codeRate: null, dataStalls: null, flushed: null });
    // It has a data cache that was not read.
    expect(values[1]).toMatchObject({ dataHits: 0, dataRate: null, dataStalls: 0 });
  });
});

describe('The document', () => {
  it('comes back the same, and a hostile one is rejected', async () => {
    const good = await experiment({ source: 'HALT', machines: MACHINES });
    const copy = () => JSON.parse(JSON.stringify(good)) as Experiment;
    expect(readExperiment(copy())).toEqual(good);
    const bad: ((value: any) => void)[] = [
      (e) => (e.version = 2), (e) => (e.format = 'x'), (e) => (e.extra = 1), (e) => delete e.name, (e) => (e.name = 'a'.repeat(81)),
      (e) => (e.runs = []), (e) => (e.runs.length = 1), (e) => (e.runs = Array.from({ length: 9 }, () => e.runs[0])), (e) => (e.runs[0].counts.cycles = null),
      (e) => (e.runs[0].counts.cycles = -1), (e) => (e.runs[0].counts.cycles = 1.5), (e) => (e.runs[0].counts.dataHits = '1'), (e) => (e.runs[0].counts.otra = 1),
      (e) => (e.runs[0].stop = 'x'), (e) => (e.runs[0].final = 'z'), (e) => (e.runs[0].machine.memory.ramBytes = -1), (e) => (e.runs[1].difference.registers = Array(99).fill('a')),
      (e) => (e.runs[1].difference.pc = 'sí'), (e) => (e.program.isa = 'x86'), (e) => (e.program.source = 'a'.repeat(256 * 1024 + 1)), (e) => (e.limits.cycles = 1e9), (e) => (e.limits.cycles = 0),
      (e) => (e.inputs.console = 'a'), (e) => (e.runs[0].milliseconds = null), (e) => (e.runs[0].milliseconds = Infinity), (e) => (e.runs[0].milliseconds = -1), (e) => (e.engine = null),
    ];
    for (const change of bad) {
      const value = copy();
      change(value);
      expect(() => readExperiment(value), change.toString()).toThrow();
    }
  });

  it('has no deceptive names', async () => {
    const good = await experiment({ source: 'HALT', machines: MACHINES });
    const { runs, name, program } = readExperiment({ ...good, name: 'a\u202eb\n', program: { ...good.program, path: 'x\u200b.asm' }, runs: good.runs.map((run) => ({ ...run, machine: { ...run.machine, name: '\u202eM' } })) });
    expect([name, program.path, runs[0]!.machine.name]).toEqual(['ab', 'x.asm', 'M']);
  });

  it('as a table is not taken for a formula', async () => {
    const data = await experiment({ source: 'HALT', machines: [machine('=1+1'), machine('Con "comillas"; y más', { cpu: 'pipeline' })] });
    const csv = toCsv(data, 'Importadas');
    expect(csv).toContain('"Origen de las cifras";"Importadas";"";""');
    expect(csv).toContain(`"'=1+1";"Con ""comillas""; y más"`);
    expect(csv.split('\r\n')).toHaveLength(METRICS.length + 4);
    expect(csv).toMatch(/"Ciclos parados por un dato";"Medida";"";0/);
  });

  it('does not blame the timer for a fault', async () => {
    const [large, small] = [machine('Grande', { ramSize: 1048576 }), machine('Pequeña')];
    const data = await experiment({ source: 'LI R1, #131072\nLOAD R2, [R1]\nHALT', machines: [large, small] });
    expect(data.runs.map(({ stop }) => stop)).toEqual(['halted', 'faulted']);
    expect(remarks(data).join(' ')).toMatch(/se detuvo por un fallo/);
    expect(remarks(data).join(' ')).not.toMatch(/temporizador/);
  });

  it('says what the figures do not say', async () => {
    const all = await experiment({ source: 'HALT', machines: MACHINES });
    expect(remarks(all).join(' ')).toMatch(/descarta.*1 ciclo.*frecuencia/s);
    const plain = await experiment({ source: 'HALT', machines: [machine('A'), machine('B', { waitStates: 3 })] });
    expect(remarks(plain)).toHaveLength(1);
  });
});
