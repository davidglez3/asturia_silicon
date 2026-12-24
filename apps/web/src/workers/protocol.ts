/** Messages between the page and the worker. See docs/architecture/WASM_PROTOCOL.md. */
export const PROTOCOL_VERSION = 1;

export interface MachineConfig {
  ramSize: number;
  waitStates: number;
}

export interface MemoryWindow {
  address: number;
  length: number;
}

export type StepUnit = 'phase' | 'cycle' | 'instruction';

/** Cycles per second, or as many as possible. */
export type Speed = number | 'max';

export type Command =
  | { type: 'initialize'; config: MachineConfig }
  | { type: 'assemble'; source: string }
  | { type: 'load'; words: Uint32Array }
  | { type: 'reset' }
  | { type: 'step'; unit: StepUnit }
  | { type: 'run' }
  | { type: 'pause' }
  | { type: 'setSpeed'; speed: Speed }
  | { type: 'setBreakpoints'; addresses: number[] }
  | { type: 'watchMemory'; window: MemoryWindow };

export interface Diagnostic {
  line: number;
  column: number;
  message: string;
}

export interface Assembly {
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
  memory: { address: number; bytes: Uint8Array };
  /** Assembly text of the instruction register, once decoded. */
  instruction: string | null;
  running: boolean;
  /** Why execution is not advancing; null while running. */
  stop: StopReason | null;
}

export type Request = { version: number; id: number } & Command;

export type Response =
  | { type: 'ready'; version: number }
  | { type: 'reply'; id: number; result: Assembly | null }
  | { type: 'error'; id: number | null; message: string }
  | StateMessage;
