import { CPU_MODELS, TRACE_LEVELS, type MachineConfig, type Speed, type TraceLevel } from '../workers/protocol';

/** What is remembered of the machine. What is not valid is as at the start. */
export type Machine = Omit<MachineConfig, 'isa'> & { speed: Speed; trace: TraceLevel };
const INITIAL: Machine = { ramSize: 65536, waitStates: 0, cpu: 'multicycle', cache: false, speed: 2, trace: 'full' };
export const RAM_SIZES = [4096, 65536, 1048576];

export interface Loose {
  exampleId: string | null;
  breakpointLines: number[];
  /** The breakpoints are those of the text of the user. */
  own: boolean;
}

function parse(text: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text ?? '');
    return typeof value === 'object' && value !== null ? { ...value } : {};
  } catch {
    return {};
  }
}

const known = <T,>(value: unknown, options: readonly T[], otherwise: T): T => (options.includes(value as T) ? (value as T) : otherwise);

export function readMachine(text: string | null): Machine {
  const { ramSize, waitStates, cpu, cache, speed, trace } = parse(text);
  return {
    ramSize: known(ramSize, RAM_SIZES, INITIAL.ramSize),
    waitStates: Number.isInteger(waitStates) && (waitStates as number) >= 0 && (waitStates as number) <= 255 ? (waitStates as number) : 0,
    cpu: known(cpu, CPU_MODELS, INITIAL.cpu),
    cache: cache === true,
    speed: speed === 'max' || (typeof speed === 'number' && speed > 0 && speed <= 1e9) ? speed : INITIAL.speed,
    trace: known(trace, TRACE_LEVELS, INITIAL.trace),
  };
}

export function readLoose(text: string | null): Loose {
  const { exampleId, breakpointLines, own } = parse(text);
  const valid = Array.isArray(breakpointLines) && breakpointLines.every((line) => Number.isInteger(line) && line > 0);
  return { exampleId: typeof exampleId === 'string' ? exampleId : null, breakpointLines: valid ? breakpointLines : [], own: own === true };
}
