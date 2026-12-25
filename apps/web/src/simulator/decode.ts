/** Decoding of the numeric formats produced by `crates/silicon-wasm/src/encode.rs`. */

import type { Isa } from '../workers/protocol';
import { ENDS, EVENT_KINDS, EVENT_WORDS, NO_INSTRUCTION, NO_REGISTER, STATE_WORDS } from './protocol.generated';

export const STAGES = ['Fetch', 'Decode', 'Execute', 'Memory', 'Writeback'] as const;
export const PHASES = ['Drive', 'Settle', 'Latch'] as const;
export type Stage = (typeof STAGES)[number];
export type Phase = (typeof PHASES)[number];

export interface Flags {
  z: boolean;
  n: boolean;
  c: boolean;
  v: boolean;
}

export type FaultKind =
  | 'FetchMisaligned'
  | 'FetchOutOfRange'
  | 'IllegalInstruction'
  | 'DataMisaligned'
  | 'DataOutOfRange';

export interface Fault {
  kind: FaultKind;
  /** Offending address, or word for an illegal instruction. */
  detail: number;
}

/** Lines as masks: neither bit is `Z`, both are `X`. */
export interface Lines {
  low: number;
  high: number;
}

/** Why a stage of the pipeline could not advance. */
export type StallCause = 'data' | 'memory' | 'bus';
const STALLS: StallCause[] = ['data', 'memory', 'bus'];

export interface PipelineTotals {
  dataStalls: number;
  memoryWaits: number;
  busConflicts: number;
  flushed: number;
}

/** Names of the RISC-V registers in the standard calling convention. */
const ABI_NAMES =
  'zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6'.split(' ');

export const registerName = (isa: Isa, index: number): string =>
  isa === 'v1' ? `R${index}` : ABI_NAMES[index]!;

export interface MachineState {
  isa: Isa;
  /** 8, or 32 in RV32I. */
  registers: number[];
  /** Address of the next fetch. */
  pc: number;
  /** Address of the oldest instruction in progress. */
  current: number;
  flags: Flags;
  status: 'running' | 'halted' | 'faulted';
  fault: Fault | null;
  /** Stage and microphase that will run next. The pipeline has no single stage. */
  stage: Stage | null;
  phase: Phase;
  instructionRegister: number;
  decoded: boolean;
  cycles: number;
  retired: number;
  bus: { address: Lines; control: Lines; byteEnables: Lines; cpuData: Lines; ramData: Lines; data: Lines };
  /** Only in the pipeline. */
  totals: PipelineTotals | null;
}

const FAULTS: FaultKind[] = [
  'FetchMisaligned',
  'FetchOutOfRange',
  'IllegalInstruction',
  'DataMisaligned',
  'DataOutOfRange',
];

const wide = (low: number, high: number) => high * 2 ** 32 + low;

export function decodeFlags(bits: number): Flags {
  return { z: (bits & 8) !== 0, n: (bits & 4) !== 0, c: (bits & 2) !== 0, v: (bits & 1) !== 0 };
}

function decodeFault(code: number, detail: number): Fault {
  const kind = FAULTS[code - 2];
  if (!kind) throw new Error(`Código de fallo desconocido: ${code}`);
  return { kind, detail };
}

export function decodeState(words: Uint32Array): MachineState {
  if (words.length !== STATE_WORDS) throw new Error('Estado con un formato inesperado');
  const at = (index: number) => words[index]!;
  const lines = (index: number): Lines => ({ low: at(index), high: at(index + 1) });
  const status = at(10);
  const cpuData = lines(24);
  const ramData = lines(26);
  const pipelined = at(28) === 1;
  const registerCount = at(40);
  return {
    isa: registerCount === 8 ? 'v1' : 'rv32i',
    registers: [...words.subarray(0, 8), ...words.subarray(41, 33 + registerCount)],
    pc: at(8),
    current: at(29),
    flags: decodeFlags(at(9)),
    status: status === 0 ? 'running' : status === 1 ? 'halted' : 'faulted',
    fault: status > 1 ? decodeFault(status, at(11)) : null,
    stage: pipelined ? null : STAGES[at(12)]!,
    phase: PHASES[at(13)]!,
    instructionRegister: at(14),
    decoded: at(15) === 1,
    cycles: wide(at(16), at(17)),
    retired: wide(at(18), at(19)),
    bus: {
      address: lines(20),
      control: lines(22),
      byteEnables: lines(38),
      cpuData,
      ramData,
      data: {
        low: (cpuData.low | ramData.low) >>> 0,
        high: (cpuData.high | ramData.high) >>> 0,
      },
    },
    totals: pipelined
      ? {
          dataStalls: wide(at(30), at(31)),
          memoryWaits: wide(at(32), at(33)),
          busConflicts: wide(at(34), at(35)),
          flushed: wide(at(36), at(37)),
        }
      : null,
  };
}

export type Level = '0' | '1' | 'Z' | 'X';

export function level(lines: Lines, line: number): Level {
  const low = (lines.low >>> line) & 1;
  const high = (lines.high >>> line) & 1;
  if (low && high) return 'X';
  return low ? '0' : high ? '1' : 'Z';
}

/** Value of 32 lines, or null if any is `Z` or `X`. */
export function value(lines: Lines): number | null {
  return (lines.low ^ lines.high) >>> 0 === 0xffffffff ? lines.high : null;
}

/** Value consumed by Execute: first and second register read, or the flags. */
export const OPERANDS = ['a', 'b', 'flags'] as const;
export type Operand = (typeof OPERANDS)[number];

/** What puts a value on the data lines. */
export const DRIVERS = ['cpu', 'ram', 'device'] as const;
export type Driver = (typeof DRIVERS)[number];

/** What can request an interrupt, by bit. */
export const SOURCES = ['timer', 'console'] as const;
export type Source = (typeof SOURCES)[number];

/** Part of the computer that sends or receives a value; `none` is not known. */
export type End = (typeof ENDS)[number];

/** A value used by Execute, and where it was taken from. */
export interface Input {
  value: number;
  from: End;
}
export type Inputs = [Input | null, Input | null];

export type EventBody =
  | { kind: 'stage'; stage: Stage }
  | { kind: 'busReleased' }
  | { kind: 'read'; address: number }
  | { kind: 'write'; address: number }
  | { kind: 'data'; driver: Driver; data: number }
  | { kind: 'fetched'; word: number }
  | { kind: 'decoded'; word: number }
  | { kind: 'result'; result: number; inputs: Inputs }
  | { kind: 'register'; register: number; name: string; old: number; new: number }
  /** `restored`: they come from what an interrupt saved, not from the ALU. */
  | { kind: 'flags'; old: Flags; new: Flags; restored: boolean }
  | { kind: 'memory'; address: number; old: number; new: number }
  | { kind: 'pc'; old: number; new: number }
  | { kind: 'halted' }
  | { kind: 'faulted'; fault: Fault }
  | { kind: 'flagsComputed'; flags: Flags; inputs: Inputs }
  | { kind: 'device'; address: number; value: number }
  | { kind: 'cacheHit'; address: number; set: number; way: number }
  | { kind: 'cacheMiss'; address: number; set: number }
  /** `evicted`: address of the line that was there. */
  | { kind: 'lineFilled'; address: number; set: number; way: number; evicted: number | null }
  | { kind: 'interruptRequested'; source: Source }
  | { kind: 'interruptTaken'; pc: number; vector: number }
  | { kind: 'interruptFinished'; pc: number }
  | { kind: 'characterSent'; code: number }
  /** Typed by the user. If it is not accepted, it was lost. */
  | { kind: 'characterReceived'; code: number; accepted: boolean }
  /** `on`: number of the instruction that produces the value, and the register. */
  | { kind: 'stalled'; cause: StallCause; on: { instruction: number; name: string } | null }
  | { kind: 'flushed'; count: number; oldest: number }
  | { kind: 'forwarded'; operand: Operand; from: Stage; value: number; producer: number }
  | { kind: 'registerRead'; operand: Operand; register: number; name: string; value: number }
  /** `condition`: the flags that decided it, only in ISA V1. */
  | { kind: 'branch'; taken: boolean; next: number; condition: Flags | null; inputs: Inputs }
  | { kind: 'loaded'; address: number; value: number; bytes: number };

export type EventKind = EventBody['kind'];

export type SimulatorEvent = {
  sequence: number;
  cycle: number;
  /** Stage and microphase in which it happened. */
  during: Stage;
  phase: Phase;
  /** Instruction that caused it: its number, in fetch order, and its address. */
  by: { id: number; pc: number } | null;
  route: { from: End; to: End };
} & EventBody;

function decodeBody(isa: Isa, kind: EventKind, inputs: Inputs, values: Uint32Array): EventBody {
  const [a = 0, b = 0, c = 0, d = 0, e = 0] = values;
  switch (kind) {
    case 'stage':
      return { kind, stage: STAGES[a]! };
    case 'busReleased':
    case 'halted':
      return { kind };
    case 'read':
    case 'write':
      return { kind, address: a };
    case 'cacheHit':
      return { kind, address: a, set: b, way: c };
    case 'cacheMiss':
      return { kind, address: a, set: b };
    case 'lineFilled':
      return { kind, address: a, set: b, way: c, evicted: d === 1 ? e : null };
    case 'data':
      return { kind, driver: DRIVERS[a]!, data: b };
    case 'fetched':
    case 'decoded':
      return { kind, word: a };
    case 'result':
      return { kind, result: a, inputs };
    case 'register':
      return { kind, register: a, name: registerName(isa, a), old: b, new: c };
    case 'flags':
      return { kind, old: decodeFlags(b), new: decodeFlags(c), restored: a === 1 };
    case 'memory':
      return { kind, address: a, old: b, new: c };
    case 'pc':
      return { kind, old: b, new: c };
    case 'faulted':
      return { kind, fault: decodeFault(a, b) };
    case 'stalled': {
      const name = c === NO_REGISTER ? 'flags' : registerName(isa, c);
      return { kind, cause: STALLS[a]!, on: b === NO_INSTRUCTION ? null : { instruction: b, name } };
    }
    case 'flushed':
      return { kind, count: a, oldest: b };
    case 'forwarded':
      return { kind, operand: OPERANDS[a]!, from: STAGES[b]!, value: c, producer: d };
    case 'flagsComputed':
      return { kind, flags: decodeFlags(a), inputs };
    case 'device':
      return { kind, address: a, value: b };
    case 'interruptRequested':
      return { kind, source: SOURCES[a]! };
    case 'interruptTaken':
      return { kind, pc: a, vector: b };
    case 'interruptFinished':
      return { kind, pc: a };
    case 'characterSent':
      return { kind, code: a };
    case 'characterReceived':
      return { kind, code: a, accepted: b === 1 };
    case 'registerRead':
      return { kind, operand: OPERANDS[a]!, register: b, name: registerName(isa, b), value: c };
    case 'branch': {
      // In ISA V1 the first input of a branch is the flags.
      const [first] = inputs;
      const condition = isa === 'v1' && first ? decodeFlags(first.value) : null;
      return { kind, taken: a === 1, next: d, condition, inputs };
    }
    case 'loaded':
      return { kind, address: a, value: b, bytes: c };
  }
}

const end = (code: number): End => ENDS[code] ?? 'none';

export function decodeEvents(words: Uint32Array, isa: Isa = 'v1'): SimulatorEvent[] {
  const events: SimulatorEvent[] = [];
  for (let i = 0; i < words.length; i += EVENT_WORDS) {
    const at = (offset: number) => words[i + offset]!;
    const moment = at(4);
    const route = at(7);
    const kind = EVENT_KINDS[moment & 0xff];
    if (!kind) throw new Error(`Evento desconocido: ${moment & 0xff}`);
    const input = (shift: number, value: number): Input | null => {
      const from = end((route >>> shift) & 0xff);
      return from === 'none' ? null : { value, from };
    };
    const instruction = at(5);
    events.push({
      sequence: wide(at(0), at(1)),
      cycle: wide(at(2), at(3)),
      during: STAGES[(moment >>> 8) & 0xff]!,
      phase: PHASES[(moment >>> 16) & 0xff]!,
      by: instruction === NO_INSTRUCTION ? null : { id: instruction, pc: at(6) },
      route: { from: end(route & 0xff), to: end((route >>> 8) & 0xff) },
      ...decodeBody(isa, kind, [input(16, at(9)), input(24, at(10))], words.subarray(i + 8, i + EVENT_WORDS)),
    });
  }
  return events;
}

/** What a stage did during a cycle; a stall is named after its cause. */
export type Activity = 'empty' | 'active' | StallCause | 'blocked' | 'flushed';
const ACTIVITIES: Activity[] = ['empty', 'active', ...STALLS, 'blocked', 'flushed'];

export interface StageView {
  /** Number of the instruction, in fetch order. */
  id: number;
  pc: number;
  word: number;
  activity: Activity;
}

export interface CycleView {
  cycle: number;
  /** In the order of `STAGES`. */
  stages: StageView[];
  forwarded: { operand: Operand; from: Stage }[];
}

const CYCLE_WORDS = 3 + 4 * STAGES.length;

export function decodeCycles(words: Uint32Array): CycleView[] {
  const cycles: CycleView[] = [];
  for (let i = 0; i < words.length; i += CYCLE_WORDS) {
    const at = (offset: number) => words[i + offset]!;
    cycles.push({
      cycle: wide(at(0), at(1)),
      stages: STAGES.map((_, stage) => {
        const start = 3 + stage * 4;
        return {
          id: at(start),
          pc: at(start + 1),
          word: at(start + 2),
          activity: ACTIVITIES[at(start + 3)]!,
        };
      }),
      forwarded: OPERANDS.flatMap((operand, index) => {
        const from = (at(2) >>> (4 * index)) & 15;
        return from === 0 ? [] : [{ operand, from: STAGES[from]! }];
      }),
    });
  }
  return cycles;
}

export interface CacheLine {
  address: number;
  /** Lines of its set used after it. */
  age: number;
  words: number[];
}

export interface CacheState {
  sets: number;
  ways: number;
  lineBytes: number;
  /** Reads without using the bus, and those that had to bring a line. */
  hits: number;
  misses: number;
  /** By sets, and inside each one by ways. */
  lines: (CacheLine | null)[];
}

export interface Caches {
  code: CacheState | null;
  data: CacheState | null;
}

/** Caches of instructions and data, or null without any. */
export function decodeCaches(words: Uint32Array): Caches | null {
  if (words.length === 0) return null;
  let position = 0;
  const next = () => words[position++]!;
  const cache = (): CacheState | null => {
    const sets = next();
    if (sets === 0) return null;
    const [ways, lineWords] = [next(), next()];
    const [hits, misses] = [wide(next(), next()), wide(next(), next())];
    const lines = Array.from({ length: sets * ways }, () => {
      const [valid, address, age] = [next(), next(), next()];
      const contents = [...words.subarray(position, (position += lineWords))];
      return valid === 1 ? { address, age, words: contents } : null;
    });
    return { sets, ways, lineBytes: 4 * lineWords, hits, misses, lines };
  };
  return { code: cache(), data: cache() };
}

export interface DevicesState {
  console: { text: string; sent: number; waiting: number; free: boolean };
  timer: { period: number; count: number };
  interrupts: {
    enabled: Source[];
    pending: Source[];
    vector: number;
    /** Address to return to, while one is being handled. */
    returnTo: number | null;
  };
  /** 16 × 16 colours, by rows. */
  screen: Uint32Array;
}

export function decodeDevices(
  words: Uint32Array,
  screen: Uint32Array,
  output: Uint8Array,
): DevicesState | null {
  if (words.length === 0) return null;
  const at = (index: number) => words[index]!;
  const sources = (mask: number) => SOURCES.filter((_, bit) => (mask >>> bit) & 1);
  return {
    console: {
      text: Array.from(output, (code) => String.fromCharCode(code)).join(''),
      sent: wide(at(10), at(11)),
      waiting: at(1),
      free: (at(0) & 2) !== 0,
    },
    timer: { period: at(2), count: at(3) },
    interrupts: {
      enabled: sources(at(4)),
      pending: sources(at(5)),
      vector: at(6),
      returnTo: at(7) === 1 ? at(8) : null,
    },
    screen,
  };
}
