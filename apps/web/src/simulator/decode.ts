/** Decoding of the numeric formats produced by `crates/silicon-wasm/src/encode.rs`. */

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

export interface MachineState {
  registers: number[];
  pc: number;
  flags: Flags;
  status: 'running' | 'halted' | 'faulted';
  fault: Fault | null;
  /** Stage and microphase that will run next. */
  stage: Stage;
  phase: Phase;
  instructionRegister: number;
  decoded: boolean;
  cycles: number;
  retired: number;
  bus: { address: Lines; control: Lines; cpuData: Lines; ramData: Lines; data: Lines };
}

const FAULTS: FaultKind[] = [
  'FetchMisaligned',
  'FetchOutOfRange',
  'IllegalInstruction',
  'DataMisaligned',
  'DataOutOfRange',
];

export const STATE_WORDS = 28;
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
  return {
    registers: Array.from(words.subarray(0, 8)),
    pc: at(8),
    flags: decodeFlags(at(9)),
    status: status === 0 ? 'running' : status === 1 ? 'halted' : 'faulted',
    fault: status > 1 ? decodeFault(status, at(11)) : null,
    stage: STAGES[at(12)]!,
    phase: PHASES[at(13)]!,
    instructionRegister: at(14),
    decoded: at(15) === 1,
    cycles: wide(at(16), at(17)),
    retired: wide(at(18), at(19)),
    bus: {
      address: lines(20),
      control: lines(22),
      cpuData,
      ramData,
      data: {
        low: (cpuData.low | ramData.low) >>> 0,
        high: (cpuData.high | ramData.high) >>> 0,
      },
    },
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

export type EventBody =
  | { kind: 'stage'; stage: Stage }
  | { kind: 'busReleased' }
  | { kind: 'read'; address: number }
  | { kind: 'write'; address: number }
  | { kind: 'data'; driver: 'cpu' | 'ram'; data: number }
  | { kind: 'fetched'; word: number }
  | { kind: 'decoded'; word: number }
  | { kind: 'result'; result: number }
  | { kind: 'register'; register: number; old: number; new: number }
  | { kind: 'flags'; old: Flags; new: Flags }
  | { kind: 'memory'; address: number; old: number; new: number }
  | { kind: 'pc'; old: number; new: number }
  | { kind: 'halted' }
  | { kind: 'faulted'; fault: Fault };

export type SimulatorEvent = {
  sequence: number;
  cycle: number;
  /** Stage and microphase in which it happened. */
  during: Stage;
  phase: Phase;
} & EventBody;

function decodeBody(kind: number, a: number, b: number, c: number): EventBody {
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
      return { kind: 'data', driver: a === 1 ? 'ram' : 'cpu', data: b };
    case 5:
      return { kind: 'fetched', word: a };
    case 6:
      return { kind: 'decoded', word: a };
    case 7:
      return { kind: 'result', result: a };
    case 8:
      return { kind: 'register', register: a, old: b, new: c };
    case 9:
      return { kind: 'flags', old: decodeFlags(b), new: decodeFlags(c) };
    case 10:
      return { kind: 'memory', address: a, old: b, new: c };
    case 11:
      return { kind: 'pc', old: b, new: c };
    case 12:
      return { kind: 'halted' };
    case 13:
      return { kind: 'faulted', fault: decodeFault(a, b) };
    default:
      throw new Error(`Evento desconocido: ${kind}`);
  }
}

export function decodeEvents(words: Uint32Array): SimulatorEvent[] {
  const events: SimulatorEvent[] = [];
  for (let i = 0; i < words.length; i += EVENT_WORDS) {
    const at = (offset: number) => words[i + offset]!;
    const moment = at(4);
    events.push({
      sequence: wide(at(0), at(1)),
      cycle: wide(at(2), at(3)),
      during: STAGES[(moment >>> 8) & 0xff]!,
      phase: PHASES[(moment >>> 16) & 0xff]!,
      ...decodeBody(moment & 0xff, at(5), at(6), at(7)),
    });
  }
  return events;
}
