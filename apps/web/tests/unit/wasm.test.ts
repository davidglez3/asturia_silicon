import { describe, expect, it } from 'vitest';
import { decodeEvents, decodeState, level, value } from '../../src/simulator/decode';
import { PROTOCOL_VERSION } from '../../src/workers/protocol';
import { exampleIndex, readExample, wasm } from './wasm';

const RUN_ALL = 1_000_000;

function load(source: string, waitStates = 0, devices = false) {
  const assembly = wasm.assemble(source);
  expect(assembly.diagnostics).toHaveLength(0);
  const machine = new wasm.Simulator(65536, waitStates, 256, 0, false, devices);
  machine.loadProgram(assembly.words);
  return machine;
}

describe('WebAssembly module', () => {
  it('uses the protocol version of the page', () => {
    expect(wasm.protocolVersion()).toBe(PROTOCOL_VERSION);
  });

  // The Rust tests check the same hashes on the native build.
  it.each(exampleIndex)('reaches the native state: $id', ({ id, devices, expected }) => {
    const machine = load(readExample(`${id}.asm`), 0, devices);
    expect(machine.run(RUN_ALL)).toBe(2);
    expect(machine.stateHash()).toBe(expected.stateHash);
  });

  it('rejects invalid configurations and programs with an explanation', () => {
    expect(() => new wasm.Simulator(6, 0, 0, 0, false, false)).toThrow(/RAM/);
    const machine = new wasm.Simulator(8, 0, 0, 0, false, false);
    expect(() => machine.loadProgram(new Uint32Array(3))).toThrow(/program/);
  });
});

describe('decoding', () => {
  it('decodes a store on the bus', () => {
    const machine = load('MOV R7, #9\nCMP R7, #9\nSTORE R7, [R0 + #64]\nHALT');
    machine.stepInstruction();
    machine.stepInstruction();
    for (let i = 0; i < 3; i++) machine.stepCycle();
    machine.stepPhase();
    const state = decodeState(machine.state());
    expect(state).toMatchObject({
      pc: 8,
      flags: { z: true, n: false, c: true, v: false },
      status: 'running',
      stage: 'Memory',
      phase: 'Settle',
      cycles: 10,
      retired: 2,
    });
    expect(state.registers).toEqual([0, 0, 0, 0, 0, 0, 0, 9]);
    expect(value(state.bus.address)).toBe(64);
    expect(value(state.bus.data)).toBe(9);
    expect([level(state.bus.control, 0), level(state.bus.control, 1)]).toEqual(['0', '1']);
  });

  it('distinguishes floating and contended lines', () => {
    expect(level({ low: 0, high: 0 }, 31)).toBe('Z');
    expect(level({ low: 1 << 31, high: 1 << 31 }, 31)).toBe('X');
    expect(value({ low: 0, high: 0 })).toBeNull();
    expect(value({ low: 0xffffffff, high: 1 })).toBeNull();
    expect(value({ low: 0, high: 0xffffffff })).toBe(0xffffffff);
  });

  it('decodes every kind of event', () => {
    const machine = load('LI R1, #0x80000000\nADD R2, R1, R1\nSTORE R1, [R0 + #64]\nLOAD R3, [R0 + #2]');
    machine.run(RUN_ALL);
    const events = decodeEvents(machine.events(256));
    expect(events.map((event) => event.sequence)).toEqual(events.map((_, index) => index));
    const last = events.at(-1)!;
    expect(last).toMatchObject({
      kind: 'faulted',
      fault: { kind: 'DataMisaligned', detail: 2 },
      during: 'Memory',
      phase: 'Latch',
    });
    expect(events.find((event) => event.kind === 'register' && event.register === 2)).toMatchObject({
      old: 0,
      new: 0,
    });
    expect(events.find((event) => event.kind === 'flags')).toMatchObject({
      new: { z: true, n: false, c: true, v: true },
    });
    expect(events.find((event) => event.kind === 'memory')).toMatchObject({
      address: 64,
      old: 0,
      new: 0x80000000,
    });
    const kinds = new Set(events.map((event) => event.kind));
    expect(kinds.size).toBe(13); // All but `halted`.
    expect(decodeState(machine.state()).fault).toEqual({ kind: 'DataMisaligned', detail: 2 });
  });
});
