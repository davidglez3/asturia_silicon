/** Decoding of the numeric formats produced by `crates/silicon-wasm/src/encode.rs`. */

import type { Isa } from '../workers/protocol';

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

export const STATE_WORDS = 65;
export const EVENT_WORDS = 8;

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

export type EventBody =
  | { kind: 'stage'; stage: Stage }
  | { kind: 'busReleased' }
  | { kind: 'read'; address: number }
  | { kind: 'write'; address: number }
  | { kind: 'data'; driver: Driver; data: number }
  | { kind: 'fetched'; word: number }
  | { kind: 'decoded'; word: number }
  | { kind: 'result'; result: number }
  | { kind: 'register'; register: number; name: string; old: number; new: number }
  /** `restored`: they come from what an interrupt saved, not from the ALU. */
  | { kind: 'flags'; old: Flags; new: Flags; restored: boolean }
  | { kind: 'memory'; address: number; old: number; new: number }
  | { kind: 'pc'; old: number; new: number }
  | { kind: 'halted' }
  | { kind: 'faulted'; fault: Fault }
  | { kind: 'flagsComputed'; flags: Flags }
  | { kind: 'device'; address: number; value: number }
  | { kind: 'cacheHit'; address: number }
  | { kind: 'cacheMiss'; address: number }
  | { kind: 'lineFilled'; address: number }
  | { kind: 'interruptRequested'; source: Source }
  | { kind: 'interruptTaken'; pc: number; vector: number }
  | { kind: 'interruptFinished'; pc: number }
  | { kind: 'characterSent'; code: number }
  | { kind: 'stalled'; cause: StallCause }
  | { kind: 'flushed'; count: number }
  | { kind: 'forwarded'; operand: Operand; from: Stage };

export type SimulatorEvent = {
  sequence: number;
  cycle: number;
  /** Stage and microphase in which it happened. */
  during: Stage;
  phase: Phase;
} & EventBody;

function decodeBody(isa: Isa, kind: number, a: number, b: number, c: number): EventBody {
  switch (kind) {
    case 0:
      return { kind: 'stage', stage: STAGES[a]! };
    case 1:
      return { kind: 'busReleased' };
    case 2:
      return { kind: 'read', address: a };
    case 3:
      return { kind: 'write', address: a };
    case 4:
      return { kind: 'data', driver: DRIVERS[a]!, data: b };
    case 5:
      return { kind: 'fetched', word: a };
    case 6:
      return { kind: 'decoded', word: a };
    case 7:
      return { kind: 'result', result: a };
    case 8:
      return { kind: 'register', register: a, name: registerName(isa, a), old: b, new: c };
    case 9:
      return { kind: 'flags', old: decodeFlags(b), new: decodeFlags(c), restored: false };
    case 10:
      return { kind: 'memory', address: a, old: b, new: c };
    case 11:
      return { kind: 'pc', old: b, new: c };
    case 12:
      return { kind: 'halted' };
    case 13:
      return { kind: 'faulted', fault: decodeFault(a, b) };
    case 14:
      return { kind: 'stalled', cause: STALLS[a]! };
    case 15:
      return { kind: 'flushed', count: a };
    case 16:
      return { kind: 'forwarded', operand: OPERANDS[a]!, from: STAGES[b]! };
    case 17:
      return { kind: 'flagsComputed', flags: decodeFlags(c) };
    case 18:
      return { kind: 'device', address: a, value: b };
    case 19:
      return { kind: 'cacheHit', address: a };
    case 20:
      return { kind: 'cacheMiss', address: a };
    case 21:
      return { kind: 'lineFilled', address: a };
    case 22:
      return { kind: 'interruptRequested', source: SOURCES[a]! };
    case 23:
      return { kind: 'interruptTaken', pc: a, vector: b };
    case 24:
      return { kind: 'interruptFinished', pc: a };
    case 25:
      return { kind: 'characterSent', code: a };
    default:
      throw new Error(`Evento desconocido: ${kind}`);
  }
}

export function decodeEvents(words: Uint32Array, isa: Isa = 'v1'): SimulatorEvent[] {
  const events: SimulatorEvent[] = [];
  for (let i = 0; i < words.length; i += EVENT_WORDS) {
    const at = (offset: number) => words[i + offset]!;
    const moment = at(4);
    events.push({
      sequence: wide(at(0), at(1)),
      cycle: wide(at(2), at(3)),
      during: STAGES[(moment >>> 8) & 0xff]!,
      phase: PHASES[(moment >>> 16) & 0xff]!,
      ...decodeBody(isa, moment & 0xff, at(5), at(6), at(7)),
    });
  }
  for (const { kind, cycle, phase } of events) {
    if (kind !== 'interruptFinished') continue;
    for (const event of events) {
      if (event.kind === 'flags' && event.cycle === cycle && event.phase === phase) event.restored = true;
    }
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
  words: number[];
}

export interface CacheState {
  /** Reads without using the bus, and those that had to bring a line. */
  hits: number;
  misses: number;
  lines: (CacheLine | null)[];
}

const CACHE_LINES = 8;
const LINE_WORDS = 4;
const CACHE_WORDS = 4 + CACHE_LINES * (2 + LINE_WORDS);

/** Caches of instructions and data, or null without them. */
export function decodeCaches(words: Uint32Array): { code: CacheState; data: CacheState } | null {
  if (words.length === 0) return null;
  const cache = (start: number): CacheState => {
    const at = (offset: number) => words[start + offset]!;
    return {
      hits: wide(at(0), at(1)),
      misses: wide(at(2), at(3)),
      lines: Array.from({ length: CACHE_LINES }, (_, index) => {
        const line = 4 + index * (2 + LINE_WORDS);
        if (at(line) === 0) return null;
        return {
          address: at(line + 1),
          words: Array.from({ length: LINE_WORDS }, (_word, i) => at(line + 2 + i)),
        };
      }),
    };
  };
  return { code: cache(0), data: cache(CACHE_WORDS) };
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
