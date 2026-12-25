import { TRACE_LEVELS, type Isa, type Speed, type TraceLevel } from '../workers/protocol';
import { fromOldSettings, INITIAL, newIdentity, readDocument, toDocument, type Machine, type MachineDocument } from './machine';

/** What is remembered: the machine and how it is watched. */
export interface Preferences {
  machine: MachineDocument;
  speed: Speed;
  trace: TraceLevel;
}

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

/** `isa` is only for what was saved before there were machines. `problem` tells
 * what could not be used. */
export function readPreferences(text: string | null, isa: Isa): { machine: Machine; speed: Speed; trace: TraceLevel; problem: string | null } {
  const { machine: document, speed, trace, ...old } = parse(text);
  const watching = {
    speed: speed === 'max' || (typeof speed === 'number' && speed > 0 && speed <= 1e9) ? speed : (2 as Speed),
    trace: known(trace, TRACE_LEVELS, 'full'),
  };
  if (document !== undefined) {
    try {
      return { ...watching, machine: readDocument(document), problem: null };
    } catch (error) {
      const problem = `La máquina guardada no se puede usar y se ha puesto la inicial. ${(error as Error).message}.`;
      return { ...watching, machine: { config: { ...INITIAL, isa }, identity: newIdentity() }, problem };
    }
  }
  const { config, replaced } = fromOldSettings(isa, old);
  const damaged = text !== null && replaced.length > 0;
  return {
    ...watching,
    machine: { config, identity: newIdentity() },
    problem: damaged ? `Parte de la máquina guardada no era válida y tiene su valor inicial: ${replaced.join(', ')}.` : null,
  };
}

export const writePreferences = (machine: Machine, speed: Speed, trace: TraceLevel): string =>
  JSON.stringify({ machine: toDocument(machine), speed, trace } satisfies Preferences);

export function readLoose(text: string | null): Loose {
  const { exampleId, breakpointLines, own } = parse(text);
  const valid = Array.isArray(breakpointLines) && breakpointLines.every((line) => Number.isInteger(line) && line > 0);
  return { exampleId: typeof exampleId === 'string' ? exampleId : null, breakpointLines: valid ? breakpointLines : [], own: own === true };
}
