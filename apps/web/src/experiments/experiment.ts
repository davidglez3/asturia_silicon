/** An experiment: the same program, from the same state, in several machines.
 * It has copies of everything it needs, so it can be repeated another day. */
import { cleanName } from '../project/paths';
import { fields, isObject, readDocument, whole, type MachineDocument } from '../simulator/machine';
import { ISAS, type Isa } from '../workers/protocol';

export const FORMAT = 'asturia-silicon-experiment';
export const LIMITS = {
  machines: 8,
  /** Of each machine. */
  cycles: 10_000_000,
  source: 256 * 1024,
  name: 80,
};

/** What the simulator counts. Null is what it cannot tell, never zero. */
export const COUNTERS = ['cycles', 'instructions', 'codeHits', 'codeMisses', 'dataHits', 'dataMisses', 'dataStalls', 'memoryWaits', 'busConflicts', 'flushed'] as const;
export type Counter = (typeof COUNTERS)[number];
export type Counts = Record<Counter, number | null> & { cycles: number; instructions: number };

export const STOPS = ['halted', 'faulted', 'limit'] as const;
export type Stop = (typeof STOPS)[number];

/** What is not the same as in the first machine when the program ends. */
export interface Difference {
  registers: string[];
  flags: boolean;
  pc: boolean;
  console: boolean;
  screen: boolean;
  /** Bytes of the RAM, and the address of the first ones. */
  memory: { count: number; first: number[] };
}

export interface Run {
  /** Two runs with the same key must give the same. */
  key: string;
  machine: MachineDocument;
  stop: Stop;
  /** What went wrong in the program. */
  fault: string | null;
  counts: Counts;
  /** Of registers, flags, PC, RAM and outputs, without what depends on the machine. */
  final: string;
  /** Null for the first one, or if some did not end. */
  difference: Difference | null;
  /** How long it took in this computer: it says nothing about the machine. */
  milliseconds: number;
}

export interface Experiment {
  format: typeof FORMAT;
  version: 1;
  id: string;
  name: string;
  created: string;
  program: { path: string; isa: Isa; source: string; sha256: string };
  inputs: { console: string };
  limits: { cycles: number };
  engine: { timingVersion: number; protocol: number };
  runs: Run[];
}

/** What is asked for. */
export interface Plan {
  source: string;
  isa: Isa;
  machines: MachineDocument[];
  cycles: number;
}

export type Outcome = Pick<Experiment, 'engine' | 'runs'> & { sha256: string };

export interface Metric {
  id: string;
  name: string;
  /** Counted by the simulator, or calculated with `formula` from what it counts. */
  kind: 'measured' | 'derived';
  formula?: string;
  value(counts: Counts): number | null;
  /** Why there may be no value. */
  absent?: string;
}

const NO_PIPELINE = 'Solo lo cuenta el pipeline';
const rate = (hits: number | null, misses: number | null) => (hits === null || misses === null || hits + misses === 0 ? null : (100 * hits) / (hits + misses));
const counter = (id: Counter, name: string, absent?: string): Metric => ({ id, name, kind: 'measured', value: (counts) => counts[id], ...(absent && { absent }) });

export const METRICS: Metric[] = [
  counter('cycles', 'Ciclos'),
  counter('instructions', 'Instrucciones completadas'),
  { id: 'cpi', name: 'Ciclos por instrucción (CPI)', kind: 'derived', formula: 'ciclos ÷ instrucciones', value: ({ cycles, instructions }) => (instructions === 0 ? null : cycles / instructions), absent: 'No terminó ninguna instrucción' },
  counter('dataHits', 'Caché de datos: aciertos', 'Sin caché de datos'),
  counter('dataMisses', 'Caché de datos: fallos', 'Sin caché de datos'),
  { id: 'dataRate', name: 'Caché de datos: % de aciertos', kind: 'derived', formula: '100 × aciertos ÷ (aciertos + fallos)', value: ({ dataHits, dataMisses }) => rate(dataHits, dataMisses), absent: 'Sin lecturas en esa caché' },
  counter('codeHits', 'Caché de instrucciones: aciertos', 'Sin caché de instrucciones'),
  counter('codeMisses', 'Caché de instrucciones: fallos', 'Sin caché de instrucciones'),
  { id: 'codeRate', name: 'Caché de instrucciones: % de aciertos', kind: 'derived', formula: '100 × aciertos ÷ (aciertos + fallos)', value: ({ codeHits, codeMisses }) => rate(codeHits, codeMisses), absent: 'Sin lecturas en esa caché' },
  counter('dataStalls', 'Ciclos parados por un dato', NO_PIPELINE),
  counter('memoryWaits', 'Ciclos parados por la RAM', NO_PIPELINE),
  counter('busConflicts', 'Ciclos parados por el bus', NO_PIPELINE),
  counter('flushed', 'Instrucciones descartadas', NO_PIPELINE),
];

/** What has to be known to read the figures. */
export function remarks({ runs }: Experiment): string[] {
  const said: string[] = [];
  const differ = <T,>(value: (run: Run) => T) => new Set(runs.map(value)).size > 1;
  if (runs.some(({ stop }) => stop === 'faulted')) said.push('Alguna máquina se detuvo por un fallo del programa: sus cifras solo llegan hasta ahí.');
  if (runs.some(({ stop }) => stop === 'limit')) said.push('Alguna máquina llegó al límite de ciclos sin terminar: sus cifras son de un trabajo a medias y no se compara el estado final.');
  else if (runs.every(({ stop }) => stop === 'halted') && differ(({ counts }) => counts.instructions)) said.push('No completaron las mismas instrucciones, así que el CPI no compara el mismo trabajo. Es normal si el programa consulta el temporizador o la consola.');
  if (differ(({ machine }) => machine.processor.model === 'multicycle') && runs.some(({ counts }) => counts.codeHits !== null)) {
    said.push('El pipeline también lee instrucciones que después descarta: su porcentaje de aciertos de instrucciones no es comparable con el del multiciclo.');
  }
  if (runs.some(({ counts }) => counts.dataHits !== null || counts.codeHits !== null)) said.push('Un acierto cuesta 1 ciclo con cualquier tamaño de caché: el simulador no representa que una mayor sea más lenta.');
  said.push('Menos ciclos no significa menos tiempo: el simulador no modela la frecuencia de cada máquina.');
  return said;
}

const text = (value: unknown, limit: number, name: string): string => {
  if (typeof value !== 'string' || value.length > limit) throw new Error(`El experimento: «${name}» no es un texto válido`);
  return value;
};
const choice = <T,>(value: unknown, options: readonly T[], name: string): T => {
  if (!options.includes(value as T)) throw new Error(`El experimento: «${name}» no se admite`);
  return value as T;
};
const HASH = /^[0-9a-f]{64}$/;
const hash = (value: unknown, name: string) => {
  if (typeof value !== 'string' || !HASH.test(value)) throw new Error(`El experimento: «${name}» no es válido`);
  return value;
};
const natural = (value: unknown, name: string): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error(`El experimento: «${name}» no es un número válido`);
  return value as number;
};

function readDifference(value: unknown): Difference | null {
  if (value === null) return null;
  const d = fields(value, ['registers', 'flags', 'pc', 'console', 'screen', 'memory'], 'El experimento, diferencias');
  const memory = fields(d.memory, ['count', 'first'], 'El experimento, memoria');
  if (!Array.isArray(d.registers) || d.registers.length > 32 || !Array.isArray(memory.first) || memory.first.length > 8) throw new Error('El experimento: diferencias no válidas');
  const flag = (name: string) => choice(d[name], [true, false], name);
  return {
    registers: d.registers.map((name) => text(name, 8, 'registro')),
    flags: flag('flags'), pc: flag('pc'), console: flag('console'), screen: flag('screen'),
    memory: { count: natural(memory.count, 'bytes'), first: memory.first.map((address) => whole(address, 'dirección')) },
  };
}

function readRun(value: unknown): Run {
  const run = fields(value, ['key', 'machine', 'stop', 'fault', 'counts', 'final', 'difference', 'milliseconds'], 'El experimento, ejecución');
  const raw = fields(run.counts, [...COUNTERS], 'El experimento, medidas');
  readDocument(run.machine);
  const machine = run.machine as MachineDocument;
  if (!Number.isFinite(run.milliseconds) || (run.milliseconds as number) < 0) throw new Error('El experimento: tiempo no válido');
  const counts = Object.fromEntries(COUNTERS.map((id) => [id, raw[id] === null && id !== 'cycles' && id !== 'instructions' ? null : natural(raw[id], id)])) as Counts;
  return {
    key: hash(run.key, 'key'),
    machine: { ...machine, name: cleanName(machine.name) || 'Máquina' },
    stop: choice(run.stop, STOPS, 'stop'),
    fault: run.fault === null ? null : text(run.fault, 200, 'fault'),
    counts,
    final: hash(run.final, 'final'),
    difference: readDifference(run.difference),
    milliseconds: run.milliseconds as number,
  };
}

/** Reads a document that may come from anywhere. Its figures may be invented:
 * only repeating it tells. */
export function readExperiment(value: unknown): Experiment {
  if (!isObject(value) || value.format !== FORMAT) throw new Error('No es un experimento de AsturIA Silicon');
  if (value.version !== 1) throw new Error('El experimento usa un formato que esta aplicación no conoce');
  const e = fields(value, ['format', 'version', 'id', 'name', 'created', 'program', 'inputs', 'limits', 'engine', 'runs'], 'El experimento');
  const program = fields(e.program, ['path', 'isa', 'source', 'sha256'], 'El experimento, programa');
  const inputs = fields(e.inputs, ['console'], 'El experimento, entradas');
  const limits = fields(e.limits, ['cycles'], 'El experimento, límites');
  const engine = fields(e.engine, ['timingVersion', 'protocol'], 'El experimento, motor');
  if (inputs.console !== '') throw new Error('El experimento: no se admiten entradas de consola');
  const cycles = natural(limits.cycles, 'cycles');
  if (cycles === 0 || cycles > LIMITS.cycles) throw new Error('El experimento: límite de ciclos no válido');
  if (!Array.isArray(e.runs) || e.runs.length < 2 || e.runs.length > LIMITS.machines) throw new Error('El experimento: número de máquinas no válido');
  return {
    format: FORMAT, version: 1,
    id: text(e.id, 80, 'id'),
    name: cleanName(text(e.name, LIMITS.name, 'name')) || 'Experimento',
    created: text(e.created, 40, 'created'),
    program: { path: cleanName(text(program.path, 240, 'path')), isa: choice(program.isa, ISAS, 'isa'), source: text(program.source, LIMITS.source, 'source'), sha256: hash(program.sha256, 'sha256') },
    inputs: { console: '' },
    limits: { cycles },
    engine: { timingVersion: natural(engine.timingVersion, 'timingVersion'), protocol: natural(engine.protocol, 'protocol') },
    runs: e.runs.map(readRun),
  };
}

/** Everything but how long it took, and the key, which also has the version of
 * the simulator. */
export const resultOf = ({ runs }: Pick<Experiment, 'runs'>): string => JSON.stringify(runs.map((run) => ({ ...run, milliseconds: 0, key: '' })));

/** For a spreadsheet, which must not take a name for a formula. */
export function toCsv({ runs }: Experiment, origin: string): string {
  const cell = (value: string | number | null) => {
    if (typeof value === 'number') return String(value).replace('.', ',');
    const safe = /^[=+\-@\t\r]/.test(value ?? '') ? `'${value}` : (value ?? '');
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const rows: (string | number | null)[][] = [
    ['Origen de las cifras', origin, ...runs.map(() => '')],
    ['Métrica', 'Tipo', ...runs.map(({ machine }) => machine.name)],
    ['Final', '', ...runs.map(({ stop, fault }) => fault ?? { halted: 'Terminado', faulted: 'Fallo', limit: 'Sin terminar' }[stop])],
    ...METRICS.map(({ name, kind, value }) => [name, kind === 'measured' ? 'Medida' : 'Derivada', ...runs.map(({ counts }) => value(counts))]),
  ];
  return `\ufeff${rows.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}
