import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeEvent, describeOrigin } from '../../src/simulator/format';
import { EXAMPLES } from '../../src/simulator/examples';
import { componentsOf, pathsOf, wiresOf } from '../../src/simulator/activity';
import { Session, type Storage } from '../../src/simulator/session';
import { LocalWorker } from './local-worker';

let session: Session;
let workers: LocalWorker[];

async function start(storage: Storage | null = null) {
  workers = [];
  session = new Session(() => {
    const worker = new LocalWorker();
    workers.push(worker);
    return worker;
  }, storage);
  await session.start();
  expect(session.getState().phase).toBe('ready');
}

/** Opens an example of any architecture. */
async function open(id: string) {
  await session.setIsa(EXAMPLES.find((example) => example.id === id)!.isa);
  await session.openExample(id);
}

const machine = () => session.getState().snapshot!.machine;
const until = (stop: string) =>
  vi.waitFor(() => expect(session.getState()).toMatchObject({ running: false, stop }));

afterEach(() => session.dispose());

/** Programs that wait for a device execute another number of instructions. */
const UNTIMED = EXAMPLES.map(({ id }) => id).filter((id) => !/^1[12]|consola/.test(id));

describe('Session', () => {
  it('loads the first example on start', async () => {
    await start();
    expect(session.getState()).toMatchObject({ dirty: false, stop: 'paused' });
    expect(session.getState().snapshot!.memory.bytes[0]).toBe(7);
  });

  it.each(EXAMPLES.map((example) => example.id))('runs example %s', async (id) => {
    await start();
    session.setSpeed('max');
    await open(id);
    const stops = session.getState().breakpointLines.length * 5;
    for (let i = 0; i < stops; i++) {
      await session.run();
      await until('breakpoint');
    }
    await session.run();
    await until('halted');
  });

  it('assembles pending changes before running', async () => {
    await start();
    session.setSpeed('max');
    session.setSource('MOV R1, #123\nHALT');
    expect(session.getState().dirty).toBe(true);
    await session.run();
    await until('halted');
    expect(machine().registers[1]).toBe(123);
  });

  it('does not run a program with errors and recovers when fixed', async () => {
    await start();
    session.setSource('MOV R9, #1');
    await session.run();
    await session.step('cycle');
    expect(session.getState()).toMatchObject({ dirty: true, running: false });
    expect(session.getState().diagnostics).toHaveLength(1);
    expect(machine().cycles).toBe(0);
    session.setSource('HALT');
    expect(session.getState().diagnostics).toHaveLength(0);
    await session.step('instruction');
    expect(machine().status).toBe('halted');
  });

  it('does not lose quick steps while the program is loading', async () => {
    await start();
    session.setSource('NOP\nNOP\nNOP\nHALT');
    await Promise.all([1, 2, 3].map(() => session.step('instruction')));
    expect(machine().retired).toBe(3);
    // Opening an example again during its load must also leave it ready.
    await Promise.all([session.openExample('02-resta'), session.openExample('02-resta')]);
    expect(session.getState()).toMatchObject({ dirty: false, stop: 'paused' });
  });

  it('resets the loaded program when the text has errors', async () => {
    await start();
    session.setSource('aqui: JMP aqui');
    session.setSpeed('max');
    await session.run();
    await vi.waitFor(() => expect(machine().cycles).toBeGreaterThan(0));
    session.setSource('MOV R9, #1');
    await session.reset();
    expect(session.getState()).toMatchObject({ running: false, stop: 'paused' });
    expect(session.getState().diagnostics).toHaveLength(1);
    expect(machine().cycles).toBe(0);
  });

  it('applies a breakpoint without code to the next instruction', async () => {
    await start();
    session.setSource('NOP\nbucle:\n; nada\nMOV R1, #1\nHALT\n; fin');
    session.setBreakpointLines([2, 6]);
    session.setSpeed('max');
    await session.run();
    await until('breakpoint');
    expect(machine().pc).toBe(4);
    await session.run();
    await until('halted');
  });

  it('keeps showing memory after reducing the RAM', async () => {
    await start();
    session.showMemory(60000);
    await session.setConfig({ isa: 'v1', ramSize: 4096, waitStates: 0, cpu: 'multicycle', cache: false });
    expect(session.getState().memoryAddress).toBe(4096 - 256);
    expect(session.getState().snapshot!.memory).toMatchObject({ address: 4096 - 256 });
    expect(session.getState().snapshot!.memory.bytes).toHaveLength(256);
  });

  it('activates each wire with the event that uses it', async () => {
    await start();
    session.setSource('MOV R1, #1\nADD R2, R1, R1\nHALT');
    const used: string[] = [];
    for (let i = 0; i < 24; i++) {
      await session.step('phase');
      const { recent, last } = session.getState().snapshot!;
      for (const wire of recent.flatMap(wiresOf)) {
        used.push(`${last!.stage} ${last!.phase} ${wire}`);
      }
    }
    const fetch = ['Fetch Drive pc-address', 'Fetch Latch data-ir', 'Decode Latch ir-control'];
    expect(used).toEqual([
      ...fetch,
      ...fetch,
      'Execute Latch registers-alu',
      'Writeback Latch alu-flags',
    ]);
    await session.step('instruction');
    expect(session.getState().snapshot!.last).toEqual({ cycle: 10, stage: 'Execute', phase: 'Latch' });
  });

  it.each(['multicycle', 'pipeline'] as const)('says where data goes: %s', async (cpu) => {
    await start();
    session.setSource('MOV R1, #64\nMOV R2, #5\nSTORE R2, [R1 + #0]\nLOAD R3, [R1 + #0]\nHALT');
    for (const cache of [false, true]) {
      await session.setConfig({ ...session.getState().config, cpu, cache });
      await session.load();
      const written: Record<string, string[]> = {};
      const seen = new Set<string>();
      const latched = new Set<string>();
      for (let i = 0; i < 200 && !session.getState().snapshot!.recent.some(({ kind }) => kind === 'halted'); i++) {
        await session.step('phase');
        const snapshot = session.getState().snapshot!;
        const paths = pathsOf(snapshot);
        for (const path of paths) seen.add(path);
        for (const event of snapshot.recent) {
          // What reaches the latch, until the register is written.
          for (const path of paths) if (path.endsWith('-latch')) latched.add(path);
          if (event.kind !== 'register') continue;
          expect(paths).toContain('latch-registers');
          written[event.name] = [...latched].sort();
          if (cpu === 'multicycle') latched.clear();
        }
        expect(pathsOf({ ...snapshot, aggregated: true }).size).toBe(0);
      }
      const loaded = [cache ? 'cache-latch' : 'data-latch', 'load-latch'];
      expect(written).toEqual({ R1: ['alu-latch'], R2: ['alu-latch'], R3: ['alu-latch', ...loaded] });
      expect(seen).toContain('latch-address');
      // In the pipeline R2 has not been written yet: its value is forwarded.
      expect(seen.has('registers-data')).toBe(cpu === 'multicycle');
    }
  });

  it.each(UNTIMED)('gets the same result in the pipeline: %s', async (id) => {
    await start();
    session.setSpeed('max');
    await open(id);
    session.setBreakpointLines([]);
    await session.run();
    await until('halted');
    const expected = machine();
    for (const cpu of ['pipeline', 'pipeline-stalls'] as const) {
      await session.setConfig({ ...session.getState().config, cpu });
      await session.run();
      await until('halted');
      const { registers, flags, pc, retired, cycles } = machine();
      expect({ registers, flags, pc, retired }).toEqual({
        registers: expected.registers,
        flags: expected.flags,
        pc: expected.pc,
        retired: expected.retired,
      });
      expect(cycles).toBeLessThan(expected.cycles);
    }
  });

  it('shows what each stage of the pipeline did', async () => {
    await start();
    session.setSource('LOAD R1, [R0 + #64]\nADD R2, R1, R1\nHALT');
    await session.setConfig({ ...session.getState().config, cpu: 'pipeline' });
    expect(session.getState().snapshot).toMatchObject({ last: null, pipeline: { cycles: [] } });
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      await session.step('cycle');
      const { pipeline } = session.getState().snapshot!;
      const { stages } = pipeline!.cycles.at(-1)!;
      seen.push(stages.map(({ word, activity }) =>
        activity === 'empty' ? '-' : `${pipeline!.texts.get(word)?.split(' ')[0] ?? '?'}:${activity}`).join(' '));
    }
    expect(seen).toEqual([
      'LOAD:active - - - -',
      'ADD:active LOAD:active - - -',
      '?:blocked ADD:data LOAD:active - -',
      '?:bus ADD:active - LOAD:active -',
      'HALT:active - ADD:active - LOAD:active',
    ]);
    const { machine: state, pipeline, events, last } = session.getState().snapshot!;
    expect(last).toEqual({ cycle: 4, stage: null, phase: 'Latch' });
    expect(state).toMatchObject({ current: 4, pc: 12, stage: null });
    expect(state.totals).toEqual({ dataStalls: 1, memoryWaits: 0, busConflicts: 1, flushed: 0 });
    expect(pipeline!.cycles.at(-1)!.forwarded).toEqual([
      { operand: 'a', from: 'Writeback' },
      { operand: 'b', from: 'Writeback' },
    ]);
    expect(events.filter(({ kind }) => kind === 'stalled').map(describeEvent)).toEqual([
      'Decode espera un dato que aún no está listo',
      'Fetch encuentra el bus ocupado por Memory',
    ]);
  });

  it('knows what will wait before the end of the cycle', async () => {
    await start();
    session.setSource('LOAD R1, [R0 + #64]\nADD R2, R1, R1\nHALT');
    await session.setConfig({ ...session.getState().config, cpu: 'pipeline' });
    for (let i = 0; i < 2; i++) await session.step('cycle');
    await session.step('phase');
    const { pipeline, machine: state } = session.getState().snapshot!;
    expect(state.cycles).toBe(2);
    expect(pipeline!.cycles.at(-1)!.stages.map(({ activity }) => activity).slice(0, 3)).toEqual([
      'blocked',
      'data',
      'active',
    ]);
  });

  it('shows the ALU at work in the pipeline, also in comparisons', async () => {
    await start();
    session.setSource('CMP R1, #0\nADD R2, R1, R1\nHALT');
    await session.setConfig({ ...session.getState().config, cpu: 'pipeline' });
    for (const [kind, text] of [['flagsComputed', 'CMP R1, #0'], ['result', 'ADD R2, R1, R1']]) {
      do await session.step('cycle');
      while (!session.getState().snapshot!.recent.some((event) => event.kind === kind));
      const { recent, executing } = session.getState().snapshot!;
      const event = recent.find((item) => item.kind === kind)!;
      expect(executing).toBe(text);
      expect(wiresOf(event)).toEqual(['registers-alu']);
      expect(componentsOf(event)).toContain('cpu.alu');
    }
  });

  it('shows forwarded operands coming from the latch, not from the registers', async () => {
    await start();
    session.setSource('MOV R1, #1\nADD R2, R1, R1\nHALT');
    await session.setConfig({ ...session.getState().config, cpu: 'pipeline' });
    const forwards = () => session.getState().snapshot!.pipeline!.cycles.some(({ forwarded }) => forwarded.length > 0);
    for (let i = 0; i < 12 && !forwards(); i++) await session.step('cycle');
    expect(forwards()).toBe(true);
    const paths = pathsOf(session.getState().snapshot!);
    expect(paths).toContain('latch-alu');
    expect(paths).not.toContain('registers-alu');
  });

  it.each([
    // Only the base is forwarded, which is all that the ALU uses.
    ['MOV R2, #5\nNOP\nNOP\nNOP\nMOV R1, #64\nSTORE R2, [R1 + #0]\nHALT', { alu: ['latch-alu'], data: ['registers-data'] }],
    // Only the word to write.
    ['MOV R2, #5\nSTORE R2, [R0 + #64]\nHALT', { alu: ['registers-alu'], data: [] }],
    ['MOV R1, #64\nMOV R2, #5\nSTORE R2, [R1 + #0]\nHALT', { alu: ['latch-alu'], data: [] }],
    ['MOV R1, #64\nMOV R2, #5\nNOP\nNOP\nNOP\nSTORE R2, [R1 + #0]\nHALT', { alu: ['registers-alu'], data: ['registers-data'] }],
  ])('a store takes each value from where the engine does: %#', async (source, expected) => {
    await start();
    session.setSource(source);
    for (const cache of [false, true]) {
      await session.setConfig({ ...session.getState().config, cpu: 'pipeline', cache });
      await session.load();
      const used = { alu: new Set<string>(), data: new Set<string>() };
      for (let i = 0; i < 200 && !session.getState().snapshot!.recent.some(({ kind }) => kind === 'halted'); i++) {
        await session.step('phase');
        const snapshot = session.getState().snapshot!;
        const paths = pathsOf(snapshot);
        if (snapshot.executing?.startsWith('STORE') && snapshot.recent.some(({ kind }) => kind === 'result')) {
          for (const path of ['registers-alu', 'latch-alu'] as const) if (paths.has(path)) used.alu.add(path);
        }
        if (paths.has('registers-data')) used.data.add('registers-data');
      }
      expect({ alu: [...used.alu], data: [...used.data] }).toEqual(expected);
    }
  });

  it('describes the caches', async () => {
    await start();
    session.setSource('LOAD R1, [R0 + #64]\nHALT');
    expect(session.getState().snapshot!.caches).toBeNull();
    await session.setConfig({ ...session.getState().config, cache: true });
    const { cycles } = machine();
    expect(cycles).toBe(0);
    await session.step('phase');
    let { recent } = session.getState().snapshot!;
    expect(recent.map(describeEvent)).toEqual([
      'Fallo de caché en 0x00000000: hay que traer su línea',
      'La CPU pide leer 0x00000000',
    ]);
    for (let i = 0; i < 4; i++) await session.step('cycle');
    await session.step('cycle');
    ({ recent } = session.getState().snapshot!);
    // The word comes from the cache, not from the bus.
    const fetched = recent.find(({ kind }) => kind === 'fetched')!;
    expect(wiresOf(fetched)).toEqual(['cache-ir']);
    await session.step('instruction');
    const { caches } = session.getState().snapshot!;
    expect(caches!.code.lines[0]).toMatchObject({ address: 0 });
    expect(caches!.code.misses).toBe(1);
    expect(caches!.data).toMatchObject({ hits: 0, misses: 1 });
    expect(caches!.data.lines[4]).toEqual({ address: 64, words: [0, 0, 0, 0] });
    expect(caches!.data.lines.filter(Boolean)).toHaveLength(1);
  });

  it('receives text and shows the devices', async () => {
    await start();
    // Echo of one character.
    session.setSource('LOAD R1, [R0 - #256]\nSTORE R1, [R0 - #256]\nyo: JMP yo');
    await session.step('phase');
    await session.type('ñ€');
    expect(session.getState().snapshot!.devices!.console).toMatchObject({ waiting: 2, text: '' });
    expect(session.getState().snapshot!.devices!.interrupts.pending).toEqual(['console']);
    for (let i = 0; i < 12; i++) await session.step('instruction');
    expect(session.getState().snapshot!.devices!.console).toEqual({
      text: 'ñ', sent: 1, waiting: 1, free: true,
    });
    await session.reset();
    expect(session.getState().snapshot!.devices!.console).toMatchObject({ waiting: 0, text: '' });
  });

  it('shows an interrupt while it is handled', async () => {
    await start();
    await session.openExample('12-interrupciones');
    const kinds = new Set<string>();
    while (!session.getState().snapshot!.devices!.interrupts.returnTo) {
      await session.step('cycle');
      for (const event of session.getState().snapshot!.recent) kinds.add(event.kind);
    }
    expect([...kinds]).toEqual(expect.arrayContaining(['interruptRequested', 'interruptTaken', 'device']));
    const { devices } = session.getState().snapshot!;
    expect(devices).toMatchObject({
      timer: { period: 100 },
      interrupts: { enabled: ['timer'], pending: ['timer'], vector: machine().pc },
    });
  });

  it('keeps only the last of several simultaneous loads', async () => {
    await start();
    await Promise.all(['04-bucle', '02-resta', '01-suma'].map((id) => session.openExample(id)));
    expect(session.getState()).toMatchObject({ exampleId: '01-suma', dirty: false });
    session.setSpeed('max');
    await session.run();
    await until('halted');
    expect(machine().registers[3]).toBe(12);
  });

  it('opens the same example again just after it has been loaded', async () => {
    await start();
    let again: Promise<void> | null = null;
    // The first load is still sending the breakpoints.
    const stop = session.subscribe(() => {
      if (session.getState().dirty || again) return;
      again = session.openExample('04-bucle');
    });
    await session.openExample('04-bucle');
    stop();
    await again;
    expect(again).not.toBeNull();
    expect(session.getState().dirty).toBe(false);
  });

  it('marks the program as pending if it changes while loading', async () => {
    await start();
    session.setSource('NOP\nHALT');
    const loading = session.load();
    session.setSource('HALT');
    expect(await loading).toBe(false);
    expect(session.getState().dirty).toBe(true);
  });

  it('applies the configuration and keeps the program and breakpoints', async () => {
    await start();
    await session.openExample('10-breakpoint');
    await session.setConfig({ isa: 'v1', ramSize: 4096, waitStates: 2, cpu: 'multicycle', cache: false });
    expect(session.getState()).toMatchObject({ dirty: false, error: null });
    session.setSpeed('max');
    await session.run();
    await until('breakpoint');
    expect(machine().pc).toBe(8);
    expect(machine().cycles).toBe(2 * (4 + 2));
  });

  it('reports a program that does not fit', async () => {
    await start();
    await session.setConfig({ isa: 'v1', ramSize: 4096, waitStates: 0, cpu: 'multicycle', cache: false });
    session.setSource('.org 4096\nHALT');
    expect(await session.load()).toBe(false);
    expect(session.getState().error).toMatch(/no cabe/);
    session.setSource('HALT');
    expect(await session.load()).toBe(true);
    expect(session.getState().error).toBeNull();
  });

  it('keeps the memory window inside the memory', async () => {
    await start();
    session.showMemory(0x123);
    expect(session.getState().memoryAddress).toBe(0x120);
    session.showMemory(1e9);
    expect(session.getState().memoryAddress).toBe(65536 - 256);
    session.showMemory(-5);
    expect(session.getState().memoryAddress).toBe(0);
  });

  it('separates the current microphase from aggregated activity', async () => {
    await start();
    await session.step('phase');
    let { snapshot } = session.getState();
    expect(snapshot!.aggregated).toBe(false);
    expect(snapshot!.recent.map((event) => event.kind)).toEqual(['read']);
    expect([...snapshot!.active]).toEqual(['cpu.pc', 'bus.address', 'bus.control']);
    await session.step('phase');
    expect([...session.getState().snapshot!.active]).toEqual(['ram', 'bus.data']);

    session.setSource('aqui: JMP aqui');
    session.setSpeed(1000);
    await session.run();
    await vi.waitFor(() => expect(machine().cycles).toBeGreaterThan(5));
    snapshot = session.getState().snapshot;
    expect(snapshot!.aggregated).toBe(true);
    await session.pause();
    expect(session.getState().snapshot!.aggregated).toBe(false);
  });

  it('restarts after a crash without losing the text', async () => {
    await start();
    session.setSource('MOV R1, #9\nHALT');
    workers[0]!.onerror!({ message: 'unreachable' } as ErrorEvent);
    expect(session.getState()).toMatchObject({ phase: 'crashed', error: 'unreachable' });
    await session.start();
    expect(session.getState()).toMatchObject({ phase: 'ready', error: null, dirty: false });
    await session.step('instruction');
    expect(machine().registers[1]).toBe(9);
  });

  it('saves the text and tolerates a storage that fails', async () => {
    const values = new Map<string, string>();
    const storage: Storage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
    };
    await start(storage);
    session.setSource('NOP\nHALT');
    session.dispose();
    await start(storage);
    expect(session.getState()).toMatchObject({ source: 'NOP\nHALT', exampleId: null });
    session.dispose();

    const broken = () => {
      throw new Error('denied');
    };
    await start({ getItem: broken, setItem: broken });
    session.setSource('HALT');
    expect(session.getState().source).toBe('HALT');
  });

  it('keeps one program for each architecture', async () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    };
    await start(storage);
    session.setSource('MOV R1, #9\nHALT');
    session.select('cpu.flags');
    await session.setIsa('rv32i');
    expect(session.getState()).toMatchObject({ exampleId: 'rv-01-suma', dirty: false, selected: 'cpu' });
    // An example of the other one cannot be opened.
    await session.openExample('01-suma');
    expect(session.getState().exampleId).toBe('rv-01-suma');
    session.setSource('nop\n_start: li a0, 3\nebreak');
    await session.step('instruction');
    const { snapshot, lineOf } = session.getState();
    expect(snapshot!.machine.registers[10]).toBe(3);
    expect(snapshot!.instruction ?? 'none').toBe('none');
    expect(lineOf.get(snapshot!.machine.current)).toBe(3);
    await session.setIsa('v1');
    expect(session.getState().source).toBe('MOV R1, #9\nHALT');
    await session.setIsa('rv32i');
    const later = new Session(() => new LocalWorker(), storage);
    expect(later.getState()).toMatchObject({ source: 'nop\n_start: li a0, 3\nebreak' });
    expect(later.getState().config.isa).toBe('rv32i');
  });

  it('opens executables and texts, and explains what it cannot open', async () => {
    await start();
    const elf = readFileSync(
      new URL('../../../../crates/silicon-asm/tests/fixtures/rv32.elf', import.meta.url),
    );
    await session.openFile(new Uint8Array(elf));
    let state = session.getState();
    expect(state).toMatchObject({ dirty: false, diagnostics: [], error: null, exampleId: null });
    expect(state.config.isa).toBe('rv32i');
    expect(state.snapshot!.machine.pc).toBe(20);
    await session.openFile(new TextEncoder().encode('li a0, 1\r\nebreak'));
    expect(session.getState().source).toBe('li a0, 1\nebreak');
    await session.openFile(new Uint8Array(elf.subarray(0, 60)));
    state = session.getState();
    expect(state.error).toMatch(/incompleto/);
    expect(state.source).toBe('li a0, 1\nebreak');
    await session.openFile(new Uint8Array([1, 0, 2]));
    expect(session.getState().error).toMatch(/ni un ELF/);
  });

  it('does not open a file over a later choice, and keeps later settings', async () => {
    await start();
    const elf = new Uint8Array(
      readFileSync(new URL('../../../../crates/silicon-asm/tests/fixtures/rv32.elf', import.meta.url)),
    );
    await session.setIsa('rv32i');
    const opening = session.openFile(elf);
    await Promise.all([opening, session.setIsa('v1')]);
    expect(session.getState()).toMatchObject({ exampleId: '01-suma', dirty: false, diagnostics: [] });
    expect(session.getState().config.isa).toBe('v1');

    session.select('cpu.flags');
    const again = session.openFile(elf);
    await Promise.all([again, session.setConfig({ ...session.getState().config, waitStates: 4 })]);
    expect(session.getState()).toMatchObject({ exampleId: null, dirty: false, selected: 'cpu' });
    expect(session.getState().config).toMatchObject({ isa: 'rv32i', waitStates: 4 });
  });

  it.each(['multicycle', 'pipeline'] as const)('RTI does not use the ALU for the flags: %s', async (cpu) => {
    await start();
    await session.setConfig({ ...session.getState().config, cpu });
    await session.openExample('12-interrupciones');
    let found = 0;
    for (let i = 0; i < 1500 && found < 1; i++) {
      await session.step('phase');
      const { recent } = session.getState().snapshot!;
      if (!recent.some((event) => event.kind === 'interruptFinished')) continue;
      for (const event of recent) {
        if (event.kind !== 'flags') continue;
        found++;
        expect(componentsOf(event)).toEqual(['cpu.flags']);
        expect(wiresOf(event)).toEqual([]);
      }
    }
    expect(found).toBe(1);
  });

  it('says why a stage waits and where each value comes from', async () => {
    await start();
    session.setSource('LOAD R1, [R0 + #64]\nADD R2, R1, R1\nHALT');
    await session.setConfig({ ...session.getState().config, cpu: 'pipeline' });
    for (let i = 0; i < 5; i++) await session.step('cycle');
    const { events } = session.getState().snapshot!;
    const waiting = events.find(({ kind }) => kind === 'stalled')!;
    expect(waiting).toMatchObject({ by: { id: 1, pc: 4 }, on: { instruction: 0, name: 'R1' } });
    expect(describeOrigin(waiting)).toBe('depende de R1, de la instrucción n.º 1');
    const added = events.findLast(({ kind }) => kind === 'result')!;
    expect(added).toMatchObject({ by: { id: 1 }, inputs: [{ value: 0, from: 'latch' }, { value: 0, from: 'latch' }] });
    expect(events.find(({ kind }) => kind === 'loaded')).toMatchObject({ address: 64, route: { from: 'ram', to: 'latch' } });
  });

  it('uses the ALU to compare in RISC-V, and the flags in ISA V1', async () => {
    await start();
    const branch = async (source: string) => {
      session.setSource(source);
      const resolved = () => session.getState().snapshot!.recent.some(({ kind }) => kind === 'branch');
      for (let i = 0; i < 30 && (i === 0 || !resolved()); i++) await session.step('phase');
      expect(session.getState().diagnostics).toEqual([]);
      const { recent } = session.getState().snapshot!;
      return { event: recent.find(({ kind }) => kind === 'branch')!, paths: pathsOf(session.getState().snapshot!) };
    };
    const byFlags = await branch('CMP R0, #0\nJEQ fin\nfin: HALT');
    expect(byFlags.event).toMatchObject({ taken: true, next: 8, condition: { z: true } });
    expect(componentsOf(byFlags.event)).toEqual(['cpu.control', 'cpu.flags']);
    expect(byFlags.paths).not.toContain('registers-alu');
    await session.setIsa('rv32i');
    const byRegisters = await branch('bne zero, zero, fin\nfin: ebreak');
    expect(byRegisters.event).toMatchObject({ taken: false, next: 4, condition: null });
    expect(componentsOf(byRegisters.event)).toEqual(['cpu.control', 'cpu.alu']);
    expect(byRegisters.paths).toContain('registers-alu');
  });

  it('records less without changing the execution', async () => {
    await start();
    session.setSpeed('max');
    const results = [];
    for (const level of ['full', 'summary', 'off'] as const) {
      await session.setTrace(level);
      // The level survives a new machine.
      await session.setConfig({ ...session.getState().config });
      await session.run();
      await until('halted');
      const { events, counts, machine: state } = session.getState().snapshot!;
      results.push({ stored: events.length > 0, halted: counts.halted, writes: counts.register, state });
    }
    const [full, summary, off] = results;
    expect(full).toMatchObject({ stored: true, halted: 1 });
    expect(summary).toEqual({ ...full, stored: false });
    expect(off).toEqual({ ...full, stored: false, halted: 0, writes: 0 });
  });

  it('does not invent the stage when nothing is recorded', async () => {
    await start();
    await session.setTrace('off');
    await session.step('cycle');
    expect(session.getState().snapshot!.last).toEqual({ cycle: 0, stage: null, phase: 'Latch' });
  });
});
