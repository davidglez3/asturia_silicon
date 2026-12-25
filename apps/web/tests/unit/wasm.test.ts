import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeEvents, decodeState, level, value } from '../../src/simulator/decode';
import { PROTOCOL_VERSION } from '../../src/workers/protocol';
import { exampleIndex, readExample, wasm } from './wasm';

const RUN_ALL = 1_000_000;

function load(source: string, waitStates = 0, devices = false, isa = 0) {
  const assembly = wasm.assemble(isa, source);
  expect(assembly.diagnostics).toHaveLength(0);
  const machine = new wasm.Simulator(Uint32Array.of(isa, 0, 65536, waitStates, 0, 0, 0, 0, 0, 0), 256, devices);
  machine.loadProgram(assembly.words, assembly.entry);
  return machine;
}

describe('WebAssembly module', () => {
  it('uses the protocol version of the page', () => {
    expect(wasm.protocolVersion()).toBe(PROTOCOL_VERSION);
  });

  // The Rust tests check the same hashes on the native build.
  it.each(exampleIndex)('reaches the native state: $id', ({ id, isa, devices, expected }) => {
    const machine = isa
      ? load(readExample(`${id}.s`), 0, devices, 1)
      : load(readExample(`${id}.asm`), 0, devices);
    expect(machine.run(RUN_ALL)).toBe(2);
    expect(machine.stateHash()).toBe(expected.stateHash);
  });

  it('rejects invalid configurations and programs with an explanation', () => {
    const values = (isa: number, ram: number) => Uint32Array.of(isa, 0, ram, 0, 0, 0, 0, 0, 0, 0);
    expect(() => new wasm.Simulator(values(0, 6), 0, false)).toThrow(/RAM/);
    const machine = new wasm.Simulator(values(0, 4096), 0, false);
    expect(() => new wasm.Simulator(values(2, 4096), 0, false)).toThrow(/Arquitectura/);
    expect(() => new wasm.Simulator(values(0, 4096).subarray(1), 0, false)).toThrow(/todos sus valores/);
    expect(() => machine.loadProgram(new Uint32Array(1025), 0)).toThrow(/program/);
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
    // All those of the multicycle processor without devices, but `halted` and
    // those of jumps, loads and comparisons.
    expect(kinds.size).toBe(14);
    expect(kinds).toContain('registerRead');
    expect(decodeState(machine.state()).fault).toEqual({ kind: 'DataMisaligned', detail: 2 });
  });
});

describe('RV32I', () => {
  it('decodes 32 registers and the byte enable lines', () => {
    const machine = load('li t6, -1\nsb t6, 66(zero)\nebreak', 0, false, 1);
    machine.stepInstruction();
    for (let i = 0; i < 3; i++) machine.stepCycle();
    machine.stepPhase();
    const state = decodeState(machine.state());
    expect(state.isa).toBe('rv32i');
    expect(state.registers).toHaveLength(32);
    expect(state.registers[31]).toBe(0xffffffff);
    expect([3, 2, 1, 0].map((line) => level(state.bus.byteEnables, line)).join('')).toBe('0100');
    // Only the lines of that byte are driven.
    expect([15, 16, 23, 24].map((line) => level(state.bus.data, line)).join('')).toBe('Z11Z');
    const events = decodeEvents(machine.events(256), state.isa);
    expect(events.find((event) => event.kind === 'register')).toMatchObject({ register: 31, name: 't6' });
  });

  it('lists an executable that assembles again', () => {
    const file = readFileSync(
      new URL('../../../../crates/silicon-asm/tests/fixtures/rv32.elf', import.meta.url),
    );
    const again = wasm.assemble(1, wasm.listExecutable(file));
    expect(again.diagnostics).toHaveLength(0);
    expect(again.entry).toBe(20);
    expect(() => wasm.listExecutable(file.subarray(0, 60))).toThrow(/incompleto/);
  });
});
