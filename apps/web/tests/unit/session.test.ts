import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkerLike } from '../../src/simulator/client';
import { EXAMPLES } from '../../src/simulator/examples';
import { Session, type Storage } from '../../src/simulator/session';
import { Engine } from '../../src/workers/engine';
import type { Request, Response } from '../../src/workers/protocol';
import { wasm } from './wasm';

/** Worker that runs the real engine in this thread, answering asynchronously. */
class LocalWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<Response>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly received: Request[] = [];
  private readonly engine = new Engine(wasm, (message) => this.emit(message), {
    now: () => performance.now(),
    schedule: (action, delay) => void setTimeout(action, delay),
  });
  postMessage(message: Request) {
    this.received.push(message);
    queueMicrotask(() => {
      try {
        this.emit({ type: 'reply', id: message.id, result: this.engine.execute(message) });
      } catch (error) {
        this.emit({ type: 'error', id: message.id, message: (error as Error).message });
      }
    });
  }
  terminate() {
    this.engine.execute({ type: 'pause' });
  }
  private emit(data: Response) {
    this.onmessage?.({ data } as MessageEvent<Response>);
  }
}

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

const machine = () => session.getState().snapshot!.machine;
const until = (stop: string) =>
  vi.waitFor(() => expect(session.getState()).toMatchObject({ running: false, stop }));

afterEach(() => session.dispose());

describe('Session', () => {
  it('loads the first example on start', async () => {
    await start();
    expect(session.getState()).toMatchObject({ dirty: false, stop: 'paused' });
    expect(session.getState().snapshot!.memory.bytes[0]).toBe(7);
  });

  it.each(EXAMPLES.map((example) => example.id))('runs example %s', async (id) => {
    await start();
    session.setSpeed('max');
    await session.openExample(id);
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

  it('keeps only the last of several simultaneous loads', async () => {
    await start();
    await Promise.all(['04-bucle', '02-resta', '01-suma'].map((id) => session.openExample(id)));
    expect(session.getState()).toMatchObject({ exampleId: '01-suma', dirty: false });
    session.setSpeed('max');
    await session.run();
    await until('halted');
    expect(machine().registers[3]).toBe(12);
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
    await session.setConfig({ ramSize: 4096, waitStates: 2 });
    expect(session.getState()).toMatchObject({ dirty: false, error: null });
    session.setSpeed('max');
    await session.run();
    await until('breakpoint');
    expect(machine().pc).toBe(8);
    expect(machine().cycles).toBe(2 * (4 + 2));
  });

  it('reports a program that does not fit', async () => {
    await start();
    await session.setConfig({ ramSize: 4096, waitStates: 0 });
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
});
