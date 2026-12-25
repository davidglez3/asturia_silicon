/** The document that describes a machine, and how its values travel to the
 * simulator. What is possible is decided by the catalogue, which is generated. */
import { CPU_MODELS, ISAS, type CacheShape, type MachineConfig } from '../workers/protocol';
import { PARAMETERS, SEVERITIES } from './catalog.generated';

export { TIMING_VERSION } from './catalog.generated';

export type ParameterId = (typeof PARAMETERS)[number]['id'];
export type Severity = (typeof SEVERITIES)[number];

export interface Parameter {
  id: ParameterId;
  name: string;
  unit: string;
  names?: readonly (readonly [id: string, name: string])[];
  numbers?: readonly number[];
  range?: readonly [number, number];
  initial: number;
  optional: boolean;
  fidelity: 'exact' | 'timing';
  effect: string;
}

export const CATALOG: readonly Parameter[] = PARAMETERS;
export const parameter = (id: ParameterId): Parameter => CATALOG.find((item) => item.id === id)!;

/** What a machine is called. It does not affect execution. */
export interface Identity {
  id: string;
  name: string;
  description: string;
}

export interface MachineDocument extends Identity {
  format: 'asturia-silicon-machine';
  version: 1;
  processor: { isa: MachineConfig['isa']; model: MachineConfig['cpu'] };
  memory: { ramBytes: number; waitStates: number };
  caches: MachineConfig['caches'];
}

export interface Machine {
  config: MachineConfig;
  identity: Identity;
}

const FORMAT = 'asturia-silicon-machine';
const VERSION = 1;
export const MAX_NAME = 80;
const MAX_DESCRIPTION = 500;

export const INITIAL: MachineConfig = {
  isa: 'v1',
  cpu: 'multicycle',
  ramSize: parameter('memory.ramBytes').initial,
  waitStates: parameter('memory.waitStates').initial,
  caches: { instruction: null, data: null },
};

/** A cache that is added. */
export const INITIAL_CACHE: CacheShape = {
  bytes: parameter('caches.data.bytes').initial,
  lineBytes: parameter('caches.data.lineBytes').initial,
  ways: parameter('caches.data.ways').initial,
};

export const newIdentity = (name = 'Mi máquina'): Identity => ({ id: crypto.randomUUID(), name, description: '' });

export const hasCache = ({ caches }: MachineConfig): boolean => caches.instruction !== null || caches.data !== null;

const shapeValues = (cache: CacheShape | null) => (cache ? [cache.bytes, cache.lineBytes, cache.ways] : [0, 0, 0]);

/** Values in the order of the catalogue. */
export function toValues({ isa, cpu, ramSize, waitStates, caches }: MachineConfig): number[] {
  return [ISAS.indexOf(isa), CPU_MODELS.indexOf(cpu), ramSize, waitStates, ...shapeValues(caches.instruction), ...shapeValues(caches.data)];
}

/** The machine that has some values, which come from the simulator. */
export function fromValues(values: ArrayLike<number>): MachineConfig {
  const at = (index: number) => values[index]!;
  const cache = (first: number) => (at(first) === 0 ? null : { bytes: at(first), lineBytes: at(first + 1), ways: at(first + 2) });
  return {
    isa: ISAS[at(0)]!,
    cpu: CPU_MODELS[at(1)]!,
    ramSize: at(2),
    waitStates: at(3),
    caches: { instruction: cache(4), data: cache(7) },
  };
}

export const sameMachine = (a: MachineConfig, b: MachineConfig): boolean => toValues(a).join() === toValues(b).join();

export function toDocument({ config, identity }: Machine): MachineDocument {
  const { isa, cpu, ramSize, waitStates, caches } = config;
  return {
    format: FORMAT,
    version: VERSION,
    ...identity,
    processor: { isa, model: cpu },
    memory: { ramBytes: ramSize, waitStates },
    caches,
  };
}

/** All but the identifier, and the architecture, which the program decides. */
export function contentOf({ config, identity }: Machine): string {
  return JSON.stringify(toDocument({ config: { ...config, isa: 'v1' }, identity: { id: '', name: identity.name, description: identity.description } }));
}

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Exactly these fields: what is not known is rejected, and nothing is missing. */
export function fields(value: unknown, names: string[], where: string): Record<string, unknown> {
  if (!isObject(value)) throw new Error(`${where}: formato no válido`);
  const extra = Object.keys(value).find((key) => !names.includes(key));
  if (extra !== undefined) throw new Error(`${where}: campo desconocido «${extra.slice(0, 40)}»`);
  const missing = names.find((name) => !Object.hasOwn(value, name));
  if (missing !== undefined) throw new Error(`${where}: falta «${missing}»`);
  return value;
}

function text(value: unknown, name: string, limit: number): string {
  if (typeof value !== 'string' || value.length > limit) throw new Error(`La máquina: «${name}» no es un texto válido`);
  return value;
}

function one<T extends string>(value: unknown, options: readonly T[], name: string): T {
  const found = options.find((option) => option === value);
  if (found === undefined) throw new Error(`La máquina: «${name}» no se admite`);
  return found;
}

/** Whether the simulator accepts a value is not decided here, only that it is
 * a number that can reach it unchanged. */
export function whole(value: unknown, name: string): number {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 0xffffffff) throw new Error(`La máquina: «${name}» no es un número válido`);
  return value as number;
}

function cacheShape(value: unknown, name: string): CacheShape | null {
  if (value === null) return null;
  const cache = fields(value, ['bytes', 'lineBytes', 'ways'], `La máquina, ${name}`);
  const shape = { bytes: whole(cache.bytes, 'bytes'), lineBytes: whole(cache.lineBytes, 'lineBytes'), ways: whole(cache.ways, 'ways') };
  // For the simulator, this would be the absence of the cache.
  if (shape.bytes === 0) throw new Error(`La máquina, ${name}: una caché ausente se escribe null`);
  return shape;
}

/** Reads a document that may come from anywhere. The simulator has to accept
 * its values later. */
export function readDocument(value: unknown): Machine {
  if (!isObject(value) || value.format !== FORMAT) throw new Error('No es una máquina de AsturIA Silicon');
  if (value.version !== VERSION) {
    const newer = Number.isInteger(value.version) && (value.version as number) > VERSION;
    throw new Error(newer ? 'La máquina usa un formato más nuevo que esta aplicación' : 'La máquina tiene una versión desconocida');
  }
  const m = fields(value, ['format', 'version', 'id', 'name', 'description', 'processor', 'memory', 'caches'], 'La máquina');
  const processor = fields(m.processor, ['isa', 'model'], 'La máquina, procesador');
  const memory = fields(m.memory, ['ramBytes', 'waitStates'], 'La máquina, memoria');
  const caches = fields(m.caches, ['instruction', 'data'], 'La máquina, cachés');
  return {
    identity: { id: text(m.id, 'id', MAX_NAME), name: text(m.name, 'name', MAX_NAME), description: text(m.description, 'description', MAX_DESCRIPTION) },
    config: {
      isa: one(processor.isa, ISAS, 'isa'),
      cpu: one(processor.model, CPU_MODELS, 'model'),
      ramSize: whole(memory.ramBytes, 'ramBytes'),
      waitStates: whole(memory.waitStates, 'waitStates'),
      caches: { instruction: cacheShape(caches.instruction, 'caché de instrucciones'), data: cacheShape(caches.data, 'caché de datos') },
    },
  };
}

/** Settings before there were machines: `cache` was both or none. */
export interface OldSettings {
  cpu?: unknown;
  ramSize?: unknown;
  waitStates?: unknown;
  cache?: unknown;
}

const isAccepted = ({ numbers, range }: Parameter, value: unknown): value is number =>
  Number.isInteger(value) && (numbers ? numbers.includes(value as number) : (value as number) >= range![0] && (value as number) <= range![1]);

/** Machine of some old settings, and the names of what was not valid or was
 * missing, which has its initial value. */
export function fromOldSettings(isa: MachineConfig['isa'], { cpu, ramSize, waitStates, cache }: OldSettings): { config: MachineConfig; replaced: string[] } {
  const replaced: string[] = [];
  const use = <T,>(name: string, valid: boolean, value: unknown, otherwise: T): T => {
    if (!valid) replaced.push(name);
    return valid ? (value as T) : otherwise;
  };
  return {
    config: {
      isa,
      cpu: use('procesador', CPU_MODELS.some((model) => model === cpu), cpu, INITIAL.cpu),
      ramSize: use('RAM', isAccepted(parameter('memory.ramBytes'), ramSize), ramSize, INITIAL.ramSize),
      waitStates: use('espera', isAccepted(parameter('memory.waitStates'), waitStates), waitStates, INITIAL.waitStates),
      caches: use('caché', typeof cache === 'boolean', cache, false) ? { instruction: INITIAL_CACHE, data: INITIAL_CACHE } : INITIAL.caches,
    },
    replaced,
  };
}

/** Something to know about a machine before using it. */
export interface Notice {
  parameter: ParameterId;
  code: string;
  severity: Severity;
  message: string;
  /** Value of the parameter that solves it. */
  proposal: number | null;
}
