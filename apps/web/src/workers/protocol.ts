/** Messages between the page and the worker. See docs/architecture/WASM_PROTOCOL.md. */
import type { Notice } from '../simulator/machine';

export { PROTOCOL_VERSION } from '../simulator/protocol.generated';

/** What is kept of each event: nothing, how many, or also the last ones. */
export const TRACE_LEVELS = ['off', 'summary', 'full'] as const;
export type TraceLevel = (typeof TRACE_LEVELS)[number];

/** Instruction set: the educational one, or RISC-V. */
export const ISAS = ['v1', 'rv32i'] as const;
export type Isa = (typeof ISAS)[number];

/** One instruction at a time, or overlapped in five stages. */
export const CPU_MODELS = ['multicycle', 'pipeline', 'pipeline-stalls'] as const;
export type CpuModel = (typeof CPU_MODELS)[number];

export interface MachineConfig {
  isa: Isa;
  ramSize: number;
  waitStates: number;
  cpu: CpuModel;
  /** Null where there is none. */
  caches: { instruction: CacheShape | null; data: CacheShape | null };
}

export interface CacheShape {
  bytes: number;
  lineBytes: number;
  /** Lines in which an address can be. */
  ways: number;
}

export interface MemoryWindow {
  address: number;
  length: number;
}

export type StepUnit = 'phase' | 'cycle' | 'instruction';

/** Cycles per second, or as many as possible. */
export type Speed = number | 'max';

export type Command =
  /** The answer is the machine that was created. If it cannot be, the previous
   * one goes on. */
  | { type: 'initialize'; config: MachineConfig }
  /** Says what is wrong with a machine, without creating it. */
  | { type: 'checkMachine'; config: MachineConfig; programBytes: number }
  /** With the instruction set of the machine, unless another is given. */
  | { type: 'assemble'; source: string; isa?: Isa }
  | { type: 'load'; words: Uint32Array; entry: number }
  /** Turns an ELF executable into assembly text. */
  | { type: 'listExecutable'; file: Uint8Array }
  | { type: 'reset' }
  | { type: 'step'; unit: StepUnit }
  | { type: 'run' }
  | { type: 'pause' }
  | { type: 'setSpeed'; speed: Speed }
  | { type: 'setTrace'; level: TraceLevel }
  | { type: 'setBreakpoints'; addresses: number[] }
  | { type: 'watchMemory'; window: MemoryWindow }
  /** Characters for the console. */
  | { type: 'type'; text: string }
  | { type: 'openLab'; lab: LabKind; circuit: string }
  /** The last circuit of each kind stays open. */
  | { type: 'setLabInput'; lab: LabKind; input: number; high: boolean }
  /** Identifies the present state, to come back to it another day. */
  | { type: 'fingerprint' }
  /** Repeats the loaded program up to a point. Breakpoints are removed. */
  | { type: 'replay'; point: ExecutionPoint };

/** A moment of an execution: whole cycles, microphases of the next one, and
 * the hash of the state. */
export interface ExecutionPoint {
  cycles: number;
  phase: number;
  hash: string;
}

/** The longest execution that is repeated. */
export const MAX_REPLAY = 10_000_000;

/** Gate-level circuits and transistor-level cells, apart from the computer. */
export type LabKind = 'logic' | 'cmos';

export interface LabReply {
  /** JSON text, only when it is opened. */
  description: string | null;
  /** What happened, or the present state when it is opened. */
  trace: Uint32Array | Int32Array;
  /** Charge taken from the supply, in aC; only for transistors. */
  charge: number;
}

export type Result = { applied: MachineConfig } | { notices: Notice[] } | Assembly | Listing | LabReply | ExecutionPoint | { replayed: boolean } | null;

export interface Diagnostic {
  line: number;
  column: number;
  message: string;
}

export interface Listing {
  listing: string;
}

export interface Assembly {
  /** Address of the first instruction. */
  entry: number;
  words: Uint32Array;
  /** Pairs of address and source line. */
  lines: Uint32Array;
  diagnostics: Diagnostic[];
}

export type StopReason = 'paused' | 'breakpoint' | 'halted' | 'faulted';

export interface StateMessage {
  type: 'state';
  state: Uint32Array;
  events: Uint32Array;
  /** Events of each kind since reset, in the order of `EVENT_KINDS`. */
  counts: Float64Array;
  /** Those totals include everything since the start. */
  countsEverything: boolean;
  memory: { address: number; bytes: Uint8Array };
  /** Assembly text of the instruction register, once decoded. */
  instruction: string | null;
  /** Last cycles of the pipeline, and the text of the words in them. */
  pipeline: { cycles: Uint32Array; texts: Map<number, string> } | null;
  hardware: {
    /** Empty without caches. */
    caches: Uint32Array;
    devices: Uint32Array;
    screen: Uint32Array;
    /** Last characters sent, in Latin-1. */
    console: Uint8Array;
  };
  running: boolean;
  /** Why execution is not advancing; null while running. */
  stop: StopReason | null;
}

export type Request = { version: number; id: number } & Command;

export type Response =
  | { type: 'ready'; version: number }
  | { type: 'reply'; id: number; result: Result }
  | { type: 'error'; id: number | null; message: string }
  | StateMessage;
