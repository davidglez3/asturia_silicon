import { beforeEach, describe, expect, it } from 'vitest';
import { decodeEvents, decodeState } from '../../src/simulator/decode';
import { Engine, EVENT_LIMIT } from '../../src/workers/engine';
import type { Assembly, StateMessage } from '../../src/workers/protocol';
import { NO_CACHE, readExample, wasm } from './wasm';

/** Clock that only advances when told to; `now` can also cost time. */
class FakeClock {
  time = 0;
  cost = 0;
  tasks: { at: number; action: () => void }[] = [];
  now() {
    this.time += this.cost;
    return this.time;
  }
  schedule(action: () => void, delay: number) {
    this.tasks.push({ at: this.time + delay, action });
  }
  advance(ms: number) {
    const end = this.time + ms;
    for (;;) {
      this.tasks.sort((a, b) => a.at - b.at);
      const next = this.tasks[0];
      if (!next || next.at > end) break;
      this.tasks.shift();
      this.time = Math.max(this.time, next.at);
      next.action();
    }
    this.time = Math.max(this.time, end);
  }
}

const LOOP = 'aqui: JMP aqui';

let clock: FakeClock;
let messages: StateMessage[];
let engine: Engine;
const last = () => messages.at(-1)!;
const state = () => decodeState(last().state);

function load(source: string) {
  const assembly = engine.execute({ type: 'assemble', source }) as Assembly;
  expect(assembly.diagnostics).toEqual([]);
  engine.execute({ type: 'load', words: assembly.words, entry: 0 });
}

beforeEach(() => {
  clock = new FakeClock();
  messages = [];
  engine = new Engine(wasm, (message) => messages.push(message), clock);
  engine.execute({ type: 'initialize', config: { isa: 'v1', ramSize: 65536, waitStates: 0, cpu: 'multicycle', caches: NO_CACHE } });
});

describe('Engine', () => {
  it('runs a program to the end at any speed', () => {
    for (const speed of [1, 10, 11, 1000, 1e6, 'max'] as const) {
      load(readExample('04-bucle.asm'));
      engine.execute({ type: 'setSpeed', speed });
      engine.execute({ type: 'run' });
      clock.advance(200_000);
      expect(last()).toMatchObject({ running: false, stop: 'halted' });
      expect(state().registers[2]).toBe(55);
      expect(clock.tasks).toHaveLength(0);
    }
  });

  it('shows every microphase at low speed', () => {
    load(LOOP);
    engine.execute({ type: 'setSpeed', speed: 1 });
    messages.length = 0;
    engine.execute({ type: 'run' });
    clock.advance(999);
    const phases = messages.map((message) => {
      const { cycles, phase } = decodeState(message.state);
      return `${cycles} ${phase}`;
    });
    expect(phases).toEqual(['0 Settle', '0 Latch', '1 Drive']);
  });

  it('publishes every microphase even if the timer is late', () => {
    load(LOOP);
    engine.execute({ type: 'setSpeed', speed: 10 });
    messages.length = 0;
    engine.execute({ type: 'run' });
    for (let i = 0; i < 20; i++) {
      clock.time += 70; // More than two intervals.
      clock.advance(0);
      clock.advance(1);
    }
    const steps = messages.map((message) => {
      const { cycles, phase } = decodeState(message.state);
      return cycles * 3 + ['Drive', 'Settle', 'Latch'].indexOf(phase);
    });
    expect(steps.length).toBeGreaterThan(20);
    expect(steps).toEqual(steps.map((_, index) => index + 1));
  });

  it.each([5, 100, 50_000])('respects a speed of %i cycles per second', (speed) => {
    load(LOOP);
    engine.execute({ type: 'setSpeed', speed });
    engine.execute({ type: 'run' });
    clock.advance(10_000);
    expect(state().cycles / 10).toBeGreaterThan(speed * 0.95);
    expect(state().cycles / 10).toBeLessThan(speed * 1.05);
  });

  it('pauses an endless program and yields between bursts', () => {
    load(LOOP);
    clock.cost = 3;
    engine.execute({ type: 'setSpeed', speed: 'max' });
    engine.execute({ type: 'run' });
    const first = state().cycles;
    expect(last()).toMatchObject({ running: true, stop: null });
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(3 * 20_000); // Burst limited by time.
    expect(clock.tasks).toHaveLength(1);

    engine.execute({ type: 'pause' });
    const paused = state().cycles;
    expect(last()).toMatchObject({ running: false, stop: 'paused' });
    clock.advance(1000);
    expect(state().cycles).toBe(paused);
  });

  it('does not run twice as fast after repeated commands', () => {
    load(LOOP);
    engine.execute({ type: 'run' });
    engine.execute({ type: 'run' });
    engine.execute({ type: 'setSpeed', speed: 100 });
    engine.execute({ type: 'setSpeed', speed: 100 });
    clock.advance(10_000);
    expect(state().cycles).toBeGreaterThan(950);
    expect(state().cycles).toBeLessThan(1050);
    expect(clock.tasks).toHaveLength(1);
  });

  it.each([2, 100, 'max'] as const)('stops at breakpoints and resumes at speed %s', (speed) => {
    load(readExample('10-breakpoint.asm'));
    engine.execute({ type: 'setBreakpoints', addresses: [8] });
    engine.execute({ type: 'setSpeed', speed });
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      engine.execute({ type: 'run' });
      clock.advance(20_000);
      expect(last().stop).toBe('breakpoint');
      expect(state().pc).toBe(8);
      seen.push(state().registers[1]!);
    }
    expect(seen).toEqual([1, 2, 4, 8, 16]);
    engine.execute({ type: 'run' });
    clock.advance(20_000);
    expect(last().stop).toBe('halted');
  });

  it('steps by phase, cycle and instruction', () => {
    load('MOV R1, #1\nHALT');
    engine.execute({ type: 'step', unit: 'phase' });
    expect(state()).toMatchObject({ cycles: 0, phase: 'Settle' });
    engine.execute({ type: 'step', unit: 'cycle' });
    expect(state()).toMatchObject({ cycles: 1, stage: 'Decode' });
    expect(last().instruction).toBeNull();
    engine.execute({ type: 'step', unit: 'cycle' });
    expect(last().instruction).toBe('MOV R1, #1');
    engine.execute({ type: 'step', unit: 'instruction' });
    expect(state()).toMatchObject({ retired: 1, pc: 4 });
    engine.execute({ type: 'step', unit: 'instruction' });
    expect(last().stop).toBe('halted');
    engine.execute({ type: 'reset' });
    expect(state()).toMatchObject({ cycles: 0, status: 'running' });
    expect(last().stop).toBe('paused');
  });

  it('publishes the memory window and a bounded history', () => {
    load(readExample('06-escritura.asm'));
    engine.execute({ type: 'watchMemory', window: { address: 0x104, length: 8 } });
    engine.execute({ type: 'setSpeed', speed: 'max' });
    engine.execute({ type: 'run' });
    clock.advance(100);
    expect([...last().memory.bytes]).toEqual([1, 0, 0, 0, 4, 0, 0, 0]);
    const events = decodeEvents(last().events);
    expect(events).toHaveLength(EVENT_LIMIT);
    expect(events.at(-1)!.kind).toBe('halted');
    expect(events[0]!.sequence).toBeGreaterThan(0);
  });

  it('reports errors without losing the machine', () => {
    load('MOV R1, #3\nHALT');
    const config = { isa: 'v1', ramSize: 65536, waitStates: 0, cpu: 'multicycle', caches: NO_CACHE } as const;
    expect(() => engine.execute({ type: 'initialize', config: { ...config, ramSize: 7 } })).toThrow();
    expect(() => engine.execute({ type: 'initialize', config: { ...config, waitStates: 256 } })).toThrow();
    // An array of integers would turn these into valid ones.
    for (const waitStates of [2 ** 32, 1.5, -(2 ** 32), Number.NaN]) {
      expect(() => engine.execute({ type: 'initialize', config: { ...config, waitStates } })).toThrow(/no es válido/);
    }
    expect(() => engine.execute({ type: 'setSpeed', speed: 0 })).toThrow();
    // The worker takes a RangeError for a full stack, and would restart.
    for (const speed of [0, Number.NaN]) {
      expect(() => engine.execute({ type: 'setSpeed', speed })).not.toThrow(RangeError);
    }
    expect(() => engine.execute({ type: 'setSpeed', speed: Number.NaN })).toThrow();
    engine.execute({ type: 'step', unit: 'instruction' });
    expect(state().registers[1]).toBe(3);

    const empty = new Engine(wasm, () => undefined, clock);
    expect(() => empty.execute({ type: 'run' })).toThrow(/inicializada/);
  });

  it('returns diagnostics', () => {
    const { diagnostics, words } = (engine.execute({ type: 'assemble', source: 'NOP\nMOV R9, #1' }) as Assembly);
    expect(words).toHaveLength(0);
    expect(diagnostics).toEqual([
      { line: 2, column: 5, message: 'se esperaba un registro de R0 a R7' },
    ]);
  });
});
