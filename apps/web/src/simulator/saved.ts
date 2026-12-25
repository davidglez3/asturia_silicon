import { ISAS, TRACE_LEVELS, type Isa, type Speed, type TraceLevel } from '../workers/protocol';
import { EXAMPLES } from './examples';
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

/** A program of the user that something else replaced. */
export interface OldProgram {
  isa: Isa;
  source: string;
  /** When, in milliseconds. */
  date: number;
  /** It is an example with changes. There are many, and they do not expel the others. */
  retouched: boolean;
}

/** Whether at least two of every three lines are those of one example. */
export function isRetouched(source: string, isa: Isa): boolean {
  const lines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);
  const mine = lines(source);
  return EXAMPLES.some((example) => {
    if (example.isa !== isa) return false;
    const its = new Set(lines(example.source));
    return 3 * mine.filter((line) => its.has(line)).length >= 2 * mine.length;
  });
}

const MAX_OWN = 20;
const MAX_RETOUCHED = 10;
export const sameProgram = (a: OldProgram, b: OldProgram): boolean => a.isa === b.isa && a.source === b.source;

/** Its first line, to recognise it. */
export const titleOf = ({ source }: OldProgram): string => source.trim().split('\n')[0]!.slice(0, 40);

/** Puts a program first. `lost` are those that no longer fit. */
export function withPrevious(list: OldProgram[], program: OldProgram): { list: OldProgram[]; lost: OldProgram[] } {
  const all = [program, ...list.filter((item) => !sameProgram(item, program))];
  let [own, retouched] = [0, 0];
  const kept = all.filter((item) => (item.retouched ? ++retouched <= MAX_RETOUCHED : ++own <= MAX_OWN));
  return { list: kept, lost: all.filter((item) => !kept.includes(item)) };
}

export function readPrevious(text: string | null): OldProgram[] {
  try {
    const value: unknown = JSON.parse(text ?? '');
    if (!Array.isArray(value)) return [];
    return (value as Partial<OldProgram>[]).flatMap((item) => {
      const { isa, source, date, retouched } = item ?? {};
      return ISAS.includes(isa as Isa) && typeof source === 'string' && Number.isFinite(date) ? [{ isa: isa!, source, date: date!, retouched: retouched === true }] : [];
    });
  } catch {
    return [];
  }
}
