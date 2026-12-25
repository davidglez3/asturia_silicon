import { useSyncExternalStore } from 'react';
import type { LibraryStore } from '../project/library-db';
import { TIMING_VERSION, toDocument, type Machine } from '../simulator/machine';
import type { Session } from '../simulator/session';
import { FORMAT, LIMITS, readExperiment, resultOf, type Experiment, type Plan } from './experiment';
import type { RunPlan } from './run';

/** What is known about the figures of an experiment. */
export type Check =
  /** They come from this simulator. */
  | 'own'
  /** They come from a file, and could be invented. */
  | 'imported'
  /** It has been repeated, and is the same or not. */
  | 'same'
  | 'different'
  /** Not the same, but it was done with another version of the simulator:
   * whether it was true cannot be known. */
  | 'other-engine';

export interface Entry {
  /** Project to which it belongs. */
  project: string;
  check: Check;
  document: Experiment;
}

export interface ExperimentsState {
  phase: 'loading' | 'ready' | 'readonly' | 'unavailable';
  /** The last one first, of every project. */
  entries: Entry[];
  running: { name: string; machine: number; of: number; part: number } | null;
  error: string | null;
  /** Why the last change is not stored, although it is here. */
  unsaved: string | null;
  /** Those deleted in this page, to take them back. */
  removed: { entry: Entry; index: number }[];
}

export const MAX_EXPERIMENTS = 50;
const CHECKS: Check[] = ['own', 'imported', 'same', 'different', 'other-engine'];
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function readSaved(value: unknown): Entry[] {
  const { version, entries } = value as { version?: unknown; entries?: unknown };
  if (version !== 1) throw new Error('son de una versión más nueva de la aplicación');
  if (!Array.isArray(entries)) throw new Error('están dañados');
  return entries.map((entry: Entry) => ({ project: String(entry.project), check: CHECKS.includes(entry.check) ? entry.check : 'imported', document: readExperiment(entry.document) }));
}

/** The experiments that have been done. The program that is open is not touched. */
export class Experiments {
  private state: ExperimentsState = { phase: 'loading', entries: [], running: null, error: null, unsaved: null, removed: [] };
  private readonly listeners = new Set<() => void>();
  private store: LibraryStore | null = null;
  private abort: AbortController | null = null;
  private pending = false;
  /** The project that is open, for when the page forgets which one it was. */
  project = 'default';

  constructor(
    private readonly session: Session,
    private readonly open: () => Promise<LibraryStore>,
    private readonly runPlan: RunPlan,
  ) {}

  readonly getState = (): ExperimentsState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Never fails: the rest works without experiments. */
  async start(writable: boolean): Promise<void> {
    try {
      this.store = await this.open();
      const saved = await this.store.read();
      const { project } = (saved ?? {}) as { project?: unknown };
      if (typeof project === 'string' && project) this.project = project;
      this.set({ entries: saved === undefined ? [] : readSaved(saved), phase: writable ? 'ready' : 'readonly' });
    } catch (error) {
      // What could not be read is left as it is.
      const problem = `No se pueden usar los experimentos guardados: ${message(error)}`;
      this.fail(problem);
      this.session.addNotice(`${problem}. No se tocan, pero no irán en el proyecto exportado.`);
    }
  }

  fail(error: string): void {
    this.set({ phase: 'unavailable', error });
  }

  /** Something would be lost by closing the page. */
  get isPending(): boolean {
    return this.pending;
  }

  of(project: string): Experiment[] {
    return this.state.entries.filter((entry) => entry.project === project).map(({ document }) => document);
  }

  /** Another project is open. */
  follow(project: string): void {
    if (this.state.phase !== 'ready' || project === this.project) return;
    this.project = project;
    this.change(this.state.entries);
  }

  /** The program that is open, in several machines. */
  run(project: string, machines: Machine[], cycles = LIMITS.cycles): Promise<string | null> {
    return this.attempt(async () => {
      this.checkRoom();
      const { source, config, file } = this.session.getState();
      if (source.length > LIMITS.source) throw new Error(`El programa supera ${LIMITS.source / 1024} KiB`);
      const path = file ?? 'Programa suelto';
      const plan: Plan = { source, isa: config.isa, machines: machines.map(toDocument), cycles };
      const { sha256, engine, runs } = await this.execute(path, plan);
      // An import may have filled it meanwhile.
      this.checkRoom();
      const created = new Date();
      const document: Experiment = {
        format: FORMAT, version: 1,
        id: crypto.randomUUID(),
        name: `${path.slice(path.lastIndexOf('/') + 1).slice(0, 50)}, ${created.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}`,
        created: created.toISOString(),
        program: { path, isa: config.isa, source, sha256 },
        inputs: { console: '' },
        limits: { cycles },
        engine, runs,
      };
      this.change([{ project, check: 'own', document }, ...this.state.entries]);
      return document.id;
    });
  }

  /** Does it again with the same program and machines, to see if the figures are true. */
  repeat(id: string): Promise<string | null> {
    return this.attempt(async () => {
      const { document } = this.find(id);
      const { program, runs, limits } = document;
      const outcome = await this.execute(document.name, { source: program.source, isa: program.isa, machines: runs.map(({ machine }) => machine), cycles: limits.cycles });
      const isProgram = outcome.sha256 === program.sha256;
      const isSame = isProgram && resultOf(outcome) === resultOf(document);
      const check: Check = isSame ? 'same' : isProgram && document.engine.timingVersion !== TIMING_VERSION ? 'other-engine' : 'different';
      this.change(this.state.entries.map((entry) => (entry.document.id === id ? { ...entry, check } : entry)));
      return id;
    });
  }

  cancel(): void {
    this.abort?.abort();
  }

  remove(id: string): void {
    const index = this.state.entries.findIndex(({ document }) => document.id === id);
    const entry = this.state.entries[index];
    if (!entry || this.state.phase !== 'ready') return;
    this.set({ removed: [...this.state.removed, { entry, index }] });
    this.change(this.state.entries.filter((item) => item !== entry));
  }

  /** Brings back one that was deleted. */
  restore(id: string): void {
    const { removed, entries } = this.state;
    const item = removed.find(({ entry }) => entry.document.id === id);
    if (!item) return;
    try {
      this.checkRoom();
    } catch (error) {
      // It can still be brought back after deleting another one.
      this.set({ error: message(error) });
      return;
    }
    this.set({ removed: removed.filter((other) => other !== item) });
    this.change(entries.toSpliced(item.index, 0, item.entry));
  }

  dismissRemoved(): void {
    this.set({ removed: [] });
  }

  dismissError(): void {
    this.set({ error: null });
  }

  /** Those of a project that has been imported. */
  adopt(project: string, documents: Experiment[]): void {
    if (documents.length === 0) return;
    const { entries, phase } = this.state;
    const room = phase === 'ready' ? MAX_EXPERIMENTS - entries.length : 0;
    // Also the deleted ones, which can come back.
    const known = new Set([...entries, ...this.state.removed.map(({ entry }) => entry)].map(({ document }) => document.id));
    const added = documents.slice(0, Math.max(0, room)).map((document): Entry => ({ project, check: 'imported', document: known.has(document.id) ? { ...document, id: crypto.randomUUID() } : document }));
    if (added.length > 0) this.change([...added, ...entries]);
    if (added.length < documents.length) this.session.addNotice(`No se han importado ${documents.length - added.length} experimentos del proyecto, porque ${phase === 'ready' ? 'no caben' : 'aquí no se pueden guardar'}. Siguen en su archivo.`);
  }

  /** Stores what is pending. */
  async save(): Promise<void> {
    if (!this.pending) return;
    const { entries } = this.state;
    const { project } = this;
    try {
      await this.store!.write({ version: 1, entries, project });
      // It may have changed while it was being stored.
      if (this.state.entries !== entries || this.project !== project) return;
      this.pending = false;
      if (this.state.unsaved !== null) this.set({ unsaved: null });
    } catch (error) {
      this.set({ unsaved: `No se han podido guardar los experimentos: ${message(error)}` });
    }
  }

  private async execute(name: string, plan: Plan) {
    if (this.abort) throw new Error('Ya hay un experimento en marcha');
    const abort = new AbortController();
    this.abort = abort;
    const of = plan.machines.length;
    try {
      this.set({ running: { name, machine: 0, of, part: 0 } });
      return await this.runPlan(plan, (machine, part) => this.abort === abort && this.set({ running: { name, machine, of, part } }), abort.signal);
    } finally {
      this.abort = null;
      this.set({ running: null });
    }
  }

  private async attempt(action: () => Promise<string>): Promise<string | null> {
    try {
      if (this.state.phase !== 'ready') throw new Error('Aquí no se pueden guardar experimentos');
      this.set({ error: null });
      return await action();
    } catch (error) {
      this.set({ error: message(error) });
      return null;
    }
  }

  private find(id: string): Entry {
    const entry = this.state.entries.find(({ document }) => document.id === id);
    if (!entry) throw new Error('El experimento ya no está');
    return entry;
  }

  private checkRoom(): void {
    if (this.state.entries.length >= MAX_EXPERIMENTS) throw new Error(`Solo caben ${MAX_EXPERIMENTS} experimentos: borra alguno`);
  }

  private change(entries: Entry[]): void {
    this.pending = true;
    this.set({ entries });
    void this.save();
  }

  private set(change: Partial<ExperimentsState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

/** Subscribes to one part, which must be a stable value. */
export function useExperiments<T>(experiments: Experiments, select: (state: ExperimentsState) => T): T {
  return useSyncExternalStore(experiments.subscribe, () => select(experiments.getState()));
}
