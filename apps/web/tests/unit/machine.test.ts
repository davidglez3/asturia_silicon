import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CacheState } from '../../src/simulator/decode';
import { CATALOG, fromValues, INITIAL, INITIAL_CACHE, newIdentity, readDocument, sameMachine, toDocument, toValues, type Machine } from '../../src/simulator/machine';
import { readPreferences, writePreferences } from '../../src/simulator/saved';
import { Session, type Storage } from '../../src/simulator/session';
import type { MachineConfig } from '../../src/workers/protocol';
import { LocalWorker } from './local-worker';
import { CACHED, NO_CACHE } from './wasm';

const FULL: Machine = {
  config: {
    isa: 'rv32i',
    cpu: 'pipeline-stalls',
    ramSize: 4096,
    waitStates: 7,
    caches: { instruction: { bytes: 256, lineBytes: 32, ways: 2 }, data: { bytes: 64, lineBytes: 8, ways: 4 } },
  },
  identity: { id: 'una', name: 'Completa', description: 'Todo distinto' },
};

describe('machine document', () => {
  it('returns what was written', () => {
    for (const machine of [FULL, { config: INITIAL, identity: newIdentity() }]) {
      expect(readDocument(JSON.parse(JSON.stringify(toDocument(machine))))).toEqual(machine);
      expect(fromValues(toValues(machine.config))).toEqual(machine.config);
    }
  });

  it('sends the values in the order of the catalogue', () => {
    expect(CATALOG.map(({ id }) => id)).toEqual([
      'processor.isa', 'processor.model', 'memory.ramBytes', 'memory.waitStates',
      'caches.instruction.bytes', 'caches.instruction.lineBytes', 'caches.instruction.ways',
      'caches.data.bytes', 'caches.data.lineBytes', 'caches.data.ways',
    ]);
    expect(toValues(FULL.config)).toEqual([1, 2, 4096, 7, 256, 32, 2, 64, 8, 4]);
  });

  const document = toDocument(FULL) as unknown as Record<string, Record<string, unknown>>;
  const { memory: _, ...withoutMemory } = document;
  it.each([
    ['null', null, /No es una máquina/],
    ['an array', [], /No es una máquina/],
    ['another format', { ...document, format: 'x' }, /No es una máquina/],
    ['a newer version', { ...document, version: 2 }, /más nuevo/],
    ['no version', { ...document, version: undefined }, /desconocida/],
    ['an extra field', { ...document, autorun: true }, /«autorun»/],
    ['a missing part', withoutMemory, /falta «memory»/],
    ['an inherited name', { ...document, processor: { isa: 'v1', model: 'toString' } }, /«model»/],
    ['another processor', { ...document, processor: { isa: 'x86', model: 'pipeline' } }, /«isa»/],
    ['a hidden setting', { ...document, processor: { ...document.processor, cores: 4 } }, /«cores»/],
    ['a text as a number', { ...document, memory: { ramBytes: '4096', waitStates: 0 } }, /«ramBytes»/],
    ['a fraction', { ...document, memory: { ramBytes: 4096, waitStates: 0.5 } }, /«waitStates»/],
    ['a number that would turn round', { ...document, memory: { ramBytes: 4096, waitStates: 2 ** 32 } }, /«waitStates»/],
    ['a cache without a line', { ...document, caches: { instruction: null, data: { bytes: 64, ways: 1 } } }, /falta «lineBytes»/],
    ['a cache that is not there', { ...document, caches: { instruction: null, data: { bytes: 0, lineBytes: 0, ways: 0 } } }, /se escribe null/],
    ['a missing cache', { ...document, caches: { instruction: null } }, /falta «data»/],
    ['a huge name', { ...document, name: 'x'.repeat(81) }, /«name»/],
    ['a name that is not a text', { ...document, name: 3 }, /«name»/],
  ])('rejects %s', (_name, value, message) => {
    expect(() => readDocument(value)).toThrow(message);
  });
});

describe('preferences', () => {
  it('keep the whole machine', () => {
    expect(readPreferences(writePreferences(FULL, 'max', 'off'), 'v1')).toEqual({ machine: FULL, speed: 'max', trace: 'off', problem: null });
  });

  it('convert the ones before there were machines', () => {
    const { machine, problem } = readPreferences('{"ramSize":4096,"waitStates":3,"cpu":"pipeline","cache":true,"speed":2,"trace":"full"}', 'rv32i');
    expect(machine.config).toEqual({ isa: 'rv32i', cpu: 'pipeline', ramSize: 4096, waitStates: 3, caches: CACHED });
    expect(problem).toBeNull();
    expect(readPreferences(null, 'v1').problem).toBeNull();
  });

  it('say what cannot be used', () => {
    expect(readPreferences('{"machine":{"format":"asturia-silicon-machine","version":9}}', 'v1')).toMatchObject({ machine: { config: INITIAL }, problem: expect.stringMatching(/más nuevo/) });
  });
});

let session: Session;
const storage = () => {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) } satisfies Storage & { values: Map<string, string> };
};
async function start(store: Storage | null = null) {
  session?.dispose();
  session = new Session(() => new LocalWorker(), store);
  await session.start();
}
async function run() {
  session.setSpeed('max');
  await session.reset();
  await session.run();
  await vi.waitFor(() => expect(session.getState()).toMatchObject({ running: false, stop: 'halted' }));
  return session.getState().snapshot!;
}
const shape = ({ sets, ways, lineBytes }: CacheState) => ({ sets, ways, lineBytes });

afterEach(() => session?.dispose());

describe('Session with machines', () => {
  it('shows the machine that the simulator has, with each cache in its place', async () => {
    await start();
    expect(await session.setMachine(FULL)).toBe(true);
    expect(session.getState()).toMatchObject(FULL);
    const { code, data } = session.getState().snapshot!.caches!;
    expect([shape(code!), shape(data!)]).toEqual([{ sets: 4, ways: 2, lineBytes: 32 }, { sets: 2, ways: 4, lineBytes: 8 }]);
    await session.setConfig({ caches: { instruction: null, data: INITIAL_CACHE } });
    expect(session.getState().snapshot!.caches).toMatchObject({ code: null, data: { sets: 8, ways: 1 } });
    await session.setConfig({ caches: NO_CACHE });
    expect(session.getState().snapshot!.caches).toBeNull();
  });

  it('keeps everything as it was if the machine is not possible, and says so', async () => {
    const store = storage();
    await start(store);
    await session.setConfig({ waitStates: 3 });
    await session.step('cycle');
    const before = session.getState();
    const saved = store.values.get('asturia-silicon:machine');
    const impossible: Partial<MachineConfig>[] = [
      { waitStates: 256 }, { waitStates: -1 }, { ramSize: 5000 }, { cpu: 'x' as 'pipeline' },
      { caches: { instruction: null, data: { bytes: 32, lineBytes: 32, ways: 2 } } },
    ];
    for (const change of impossible) {
      expect(await session.setConfig(change)).toBe(false);
      const { config, dirty, error, snapshot } = session.getState();
      expect(config).toBe(before.config);
      expect(dirty).toBe(false);
      expect(error).toBeTruthy();
      expect(snapshot!.machine.cycles).toBe(1);
      expect(store.values.get('asturia-silicon:machine')).toBe(saved);
    }
    await session.step('cycle');
    expect(session.getState().snapshot!.machine.cycles).toBe(2);
    // What was refused does not come back with the next change.
    expect(await session.setConfig({ cpu: 'pipeline' })).toBe(true);
    expect(session.getState().config).toMatchObject({ cpu: 'pipeline', waitStates: 3 });
  });

  it('loads the program if an accepted change is followed by a refused one', async () => {
    await start();
    const done = await Promise.all([session.setConfig({ waitStates: 5 }), session.setConfig({ waitStates: 300 })]);
    expect(done).toEqual([true, false]);
    expect(session.getState()).toMatchObject({ dirty: false, config: { waitStates: 5 }, error: expect.stringMatching(/300|válid/) });
  });

  it('does not change the program if a machine of another architecture is not possible', async () => {
    const store = storage();
    await start(store);
    session.setSource('NOP\nHALT');
    expect(await session.setMachine({ ...FULL, config: { ...FULL.config, ramSize: 5000 } })).toBe(false);
    expect(session.getState()).toMatchObject({ source: 'NOP\nHALT', config: { isa: 'v1' }, error: expect.stringMatching(/5000/) });
    session.setSource('HALT');
    expect(store.values.get('asturia-silicon:program')).toBe('HALT');
  });

  it.each(['setIsa', 'openDocument'] as const)('keeps each program with its architecture if the simulator fails: %s', async (how) => {
    const store = storage();
    let fails = false;
    class Fragile extends LocalWorker {
      onerror: ((event: ErrorEvent) => void) | null = null;
      override postMessage(message: Parameters<LocalWorker['postMessage']>[0]) {
        if (fails && message.type === 'initialize') queueMicrotask(() => this.onerror?.({ message: 'roto' } as ErrorEvent));
        else super.postMessage(message);
      }
    }
    session = new Session(() => new Fragile(), store);
    await session.start();
    session.setSource('NOP\nHALT');
    fails = true;
    await (how === 'setIsa' ? session.setIsa('rv32i') : session.openDocument('b.s', 'rv32i', 'ebreak', []));
    expect(session.getState().phase).toBe('crashed');
    fails = false;
    await session.start();
    expect(session.getState()).toMatchObject({ phase: 'ready', dirty: false, diagnostics: [], config: { isa: 'rv32i' } });
    session.setSource('nop\nebreak');
    expect(store.values.get('asturia-silicon:program')).toBe('NOP\nHALT');
  });

  it('adds up quick changes', async () => {
    await start();
    await Promise.all([session.setConfig({ waitStates: 5 }), session.setConfig({ cpu: 'pipeline' }), session.setConfig({ caches: CACHED })]);
    expect(session.getState()).toMatchObject({ dirty: false, config: { waitStates: 5, cpu: 'pipeline', caches: CACHED } });
  });

  it('starts with the first machine if the saved one is not possible', async () => {
    const store = storage();
    const impossible = { ...FULL, config: { ...FULL.config, ramSize: 5000 } };
    store.values.set('asturia-silicon:machine', writePreferences(impossible, 2, 'full'));
    await start(store);
    expect(session.getState()).toMatchObject({ phase: 'ready', dirty: false, config: { ...INITIAL, isa: 'rv32i' }, notice: expect.stringMatching(/5000/) });
  });

  it('remembers any possible machine after closing the page', async () => {
    const store = storage();
    await start(store);
    await session.setMachine(FULL);
    await start(store);
    expect(session.getState()).toMatchObject({ ...FULL, notice: null });
    expect(sameMachine(session.getState().config, FULL.config)).toBe(true);
  });

  it('knows the program when it says what is wrong', async () => {
    await start();
    session.setSource('.org 5000\nHALT');
    await session.load();
    const [notice] = await session.checkMachine({ ...INITIAL, ramSize: 4096 });
    expect(notice).toMatchObject({ parameter: 'memory.ramBytes', code: 'program-too-large', severity: 'error', proposal: 65536 });
    expect(await session.checkMachine(INITIAL)).toEqual([]);
    // It is about the text there is now, even if it is not loaded.
    session.setSource('HALT');
    expect(await session.checkMachine({ ...INITIAL, ramSize: 4096 })).toEqual([]);
  });

  it('says that opening a program of another architecture changes the machine', async () => {
    await start();
    await session.openDocument('a.s', 'rv32i', 'ebreak', []);
    expect(session.getState()).toMatchObject({ config: { isa: 'rv32i' }, notice: expect.stringMatching(/RISC-V/) });
    // The machine is another one, but the file is still what it is.
    await session.setMachine({ ...FULL, config: { ...FULL.config, isa: 'v1' } });
    expect(session.getState()).toMatchObject({ file: 'a.s', config: { ...FULL.config, isa: 'rv32i' } });
  });

  it('needs two ways for two addresses that collide', async () => {
    await start();
    await session.openExample('15-vias');
    const misses = async (ways: number, waitStates = 4) => {
      await session.setConfig({ waitStates, caches: { instruction: null, data: { ...INITIAL_CACHE, ways } } });
      const { caches, machine } = await run();
      expect(machine.registers[3]).toBe(80);
      return { misses: caches!.data!.misses, hits: caches!.data!.hits, cycles: machine.cycles };
    };
    const [one, two] = [await misses(1), await misses(2)];
    expect([one.misses, one.hits, two.misses, two.hits]).toEqual([20, 0, 2, 18]);
    // Each miss brings 4 words of 5 cycles.
    expect(one.cycles - two.cycles).toBe(18 * 4 * 5);
  });
});
