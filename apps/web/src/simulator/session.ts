import { useSyncExternalStore } from 'react';
import type {
  Command,
  Diagnostic,
  Isa,
  LabKind,
  LabReply,
  MachineConfig,
  Speed,
  StateMessage,
  StepUnit,
  StopReason,
  TraceLevel,
} from '../workers/protocol';
import { MAX_REPLAY, type ExecutionPoint } from '../workers/protocol';
import { MAX_PHASE_SPEED } from '../workers/engine';
import { hasCache, INITIAL, newIdentity, sameMachine, type Identity, type Machine, type Notice } from './machine';
import { readLoose, readPreferences, isRetouched, readPrevious, sameProgram, titleOf, withPrevious, writePreferences, type Loose, type OldProgram } from './saved';
import { activeComponents, lastStep, latestEvents, type Step } from './activity';
import { SimulatorClient, type WorkerLike } from './client';
import { isInstalled, type ComponentId } from './components';
import {
  decodeCaches,
  decodeCycles,
  decodeDevices,
  decodeEvents,
  decodeState,
  STAGES,
  type Caches,
  type CycleView,
  type DevicesState,
  type EventKind,
  type MachineState,
  type SimulatorEvent,
} from './decode';
import { EXAMPLES } from './examples';
import { EVENT_KINDS } from './protocol.generated';
import type { Base } from './format';

export const MEMORY_WINDOW = 256;
/** What the machine looks like after an update. */
export interface Snapshot {
  machine: MachineState;
  events: SimulatorEvent[];
  /** How many of each kind since reset. */
  counts: Record<EventKind, number>;
  /** Those totals include everything since the start. */
  countsEverything: boolean;
  /** Events that the views must show as current. */
  recent: SimulatorEvent[];
  active: Set<ComponentId>;
  /** Last microphase executed; null before the first one. */
  last: Step | null;
  /** At high speed `recent` summarises many cycles instead of a microphase. */
  aggregated: boolean;
  memory: { address: number; bytes: Uint8Array };
  instruction: string | null;
  /** Text of the instruction in Execute, in any processor. */
  executing: string | null;
  /** Null without any. */
  caches: Caches | null;
  devices: DevicesState | null;
  /** Last cycles, oldest first, and the text of each word. Null in other models. */
  pipeline: { cycles: CycleView[]; texts: Map<number, string> } | null;
}

export interface SessionState {
  phase: 'loading' | 'ready' | 'crashed';
  /** Last error, for the user. */
  error: string | null;
  /** Something that changed without being asked for, until it is dismissed. */
  notice: string | null;
  source: string;
  /** File of the project that is the program, or null for the loose one. */
  file: string | null;
  /** Programs of the user that something else replaced, the last one first. */
  previous: OldProgram[];
  exampleId: string | null;
  /** Changes when the editor must be rebuilt with another text. */
  documentId: number;
  /** The loaded program is not the one in the editor. */
  dirty: boolean;
  diagnostics: Diagnostic[];
  /** Source line of each address, and first address of each line. */
  lineOf: Map<number, number>;
  addressOf: Map<number, number>;
  breakpointLines: number[];
  snapshot: Snapshot | null;
  running: boolean;
  stop: StopReason | null;
  speed: Speed;
  trace: TraceLevel;
  /** The machine that is in the simulator. */
  config: MachineConfig;
  identity: Identity;
  memoryAddress: number;
  selected: ComponentId;
  base: Base;
}

export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The program of each architecture, and the last one used. */
const STORAGE_KEYS: Record<Isa, string> = {
  v1: 'asturia-silicon:program',
  rv32i: 'asturia-silicon:program-rv32i',
};
const ISA_KEY = 'asturia-silicon:isa';
const MACHINE_KEY = 'asturia-silicon:machine';
/** Which example is open and its breakpoints, for the program out of the project. */
const LOOSE_KEYS: Record<Isa, string> = {
  v1: 'asturia-silicon:loose',
  rv32i: 'asturia-silicon:loose-rv32i',
};
const PREVIOUS_KEY = 'asturia-silicon:previous';
const MAX_FILE = 4 * 1024 * 1024;
const NAMES: Record<Isa, string> = { v1: 'AsturIA v1', rv32i: 'RISC-V' };

const firstExample = (isa: Isa) => EXAMPLES.find((example) => example.isa === isa)!;

export class Session {
  private state: SessionState;
  private client: SimulatorClient | null = null;
  private readonly listeners = new Set<() => void>();
  /** There was a machine when the page was opened. */
  readonly remembersMachine: boolean;
  /** What was stored about the machine, until something else has to be. */
  private loaded: string | null;
  /** Another window is using the project: the machine it remembers is its own. */
  isGuest = false;
  /** Identifies the latest load, so that older ones are discarded. */
  private loads = 0;
  /** Size of the program in the machine. */
  private programWords = 0;
  /** Something was typed since the start, so repeating the program is not enough. */
  private typed = false;
  /** The same as `loads`, for the files being opened. */
  private openings = 0;
  /** The machine asked for last, while the simulator answers. */
  private wanted: MachineConfig;
  /** What the machines asked for are called, until they are in use: the values of
   * one never appear with the name of another. */
  private readonly names = new WeakMap<MachineConfig, Identity>();
  private isaNotice = '';
  /** What could not be stored, so that it lasts at least as long as the page. */
  private readonly unstored = new Map<string, string>();
  /** What this window left stored. */
  private readonly written = new Map<string, string | null>();
  /** It has been said that the program cannot be stored. */
  private saidFull = false;
  /** What was saved cannot be used, perhaps because it is newer: it stays until
   * the user chooses another machine. */
  private keepsMachine: boolean;
  /** Actions in progress that open several programs. */
  private grouped = 0;
  /** The loose program, while a file is the one in use. */
  private loose: (Pick<SessionState, 'source' | 'exampleId' | 'breakpointLines'> & { isa: Isa }) | null = null;
  private inFlight: {
    client: SimulatorClient;
    source: string;
    config: MachineConfig;
    result: Promise<boolean>;
  } | null = null;

  constructor(
    private readonly createWorker: () => WorkerLike,
    private readonly storage: Storage | null = null,
  ) {
    const { machine, speed, trace, problem } = readPreferences(this.stored(MACHINE_KEY), this.stored(ISA_KEY) === 'rv32i' ? 'rv32i' : 'v1');
    const { config, identity } = machine;
    this.wanted = config;
    this.keepsMachine = problem !== null;
    this.loaded = this.stored(MACHINE_KEY);
    this.remembersMachine = this.loaded !== null;
    this.state = {
      phase: 'loading',
      error: null,
      notice: problem,
      ...this.looseProgram(config.isa),
      previous: readPrevious(this.stored(PREVIOUS_KEY)),
      file: null,
      documentId: 0,
      dirty: true,
      diagnostics: [],
      lineOf: new Map(),
      addressOf: new Map(),
      snapshot: null,
      running: false,
      stop: null,
      speed,
      trace,
      config,
      identity,
      memoryAddress: 0,
      selected: 'cpu',
      base: 'hex',
    };
  }

  readonly getState = (): SessionState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Starts the worker, or replaces one that failed. */
  async start(): Promise<void> {
    this.client?.dispose();
    this.set({ phase: 'loading', error: null, snapshot: null, running: false, stop: null });
    const client = new SimulatorClient(this.createWorker(), {
      state: (message) => {
        if (this.client === client) this.receive(message);
      },
      crashed: (error) => {
        if (this.client === client) this.set({ phase: 'crashed', error, running: false });
      },
    });
    this.client = client;
    const { speed, trace, memoryAddress } = this.state;
    try {
      await this.initialize(client);
      await client.send({ type: 'setSpeed', speed });
      await client.send({ type: 'setTrace', level: trace });
      await client.send({
        type: 'watchMemory',
        window: { address: memoryAddress, length: MEMORY_WINDOW },
      });
      await this.load();
      if (this.client === client && this.state.phase === 'loading') this.set({ phase: 'ready' });
    } catch {
      // `crashed` has already informed about it, or the session was closed.
    }
  }

  dispose(): void {
    this.client?.dispose();
    this.client = null;
  }

  /** Assembles the editor's text and loads it. Returns whether it could. */
  load(): Promise<boolean> {
    const client = this.client;
    if (!client) return Promise.resolve(false);
    const { source } = this.state;
    const config = this.wanted;
    const current = this.inFlight;
    // Quick consecutive actions share a load instead of cancelling it.
    if (current?.client === client && current.source === source && current.config === config) {
      return current.result;
    }
    const result = this.loadInto(client).finally(() => {
      if (this.inFlight?.result === result) this.inFlight = null;
    });
    this.inFlight = { client, source, config, result };
    return result;
  }

  private async loadInto(client: SimulatorClient): Promise<boolean> {
    const ticket = ++this.loads;
    const { source } = this.state;
    const isCurrent = () =>
      this.client === client && ticket === this.loads && source === this.state.source;
    try {
      const { entry, words, lines, diagnostics } = await client.assemble(source);
      if (!isCurrent()) return false;
      if (diagnostics.length > 0) {
        this.set({ diagnostics, error: null });
        return false;
      }
      await client.send({ type: 'load', words, entry });
      if (!isCurrent()) return false;
      this.programWords = words.length;
      const lineOf = new Map<number, number>();
      const addressOf = new Map<number, number>();
      for (let i = 0; i < lines.length; i += 2) {
        const address = lines[i]!;
        const line = lines[i + 1]!;
        lineOf.set(address, line);
        if (!addressOf.has(line)) addressOf.set(line, address);
      }
      this.typed = false;
      // From here on, opening the same program again needs another load.
      this.inFlight = null;
      this.set({ diagnostics, lineOf, addressOf, dirty: false, error: null });
      await this.sendBreakpoints();
      return isCurrent();
    } catch (error) {
      if (isCurrent()) this.report(error);
      return false;
    }
  }

  async run(): Promise<void> {
    if (await this.ensureLoaded()) await this.command({ type: 'run' });
  }

  pause(): Promise<void> {
    return this.command({ type: 'pause' });
  }

  toggleRun(): Promise<void> {
    return this.state.running ? this.pause() : this.run();
  }

  async step(unit: StepUnit): Promise<void> {
    if (await this.ensureLoaded()) await this.command({ type: 'step', unit });
  }

  /** Reset also loads pending changes, which is what the user expects. */
  async reset(): Promise<void> {
    if (this.state.dirty && (await this.load())) return;
    // With errors in the text, the program already loaded starts again.
    this.typed = false;
    await this.command({ type: 'reset' });
  }

  /** The present moment of the loaded program, if repeating it leads here. */
  async point(): Promise<ExecutionPoint | null> {
    if (!this.client || this.typed || this.state.dirty) return null;
    const { loads } = this;
    const point = await this.client.fingerprint();
    return loads === this.loads && !this.typed && !this.state.dirty && point.cycles <= MAX_REPLAY ? point : null;
  }

  /** Repeats the loaded program up to a moment. Only when the user asks. */
  async replay(point: ExecutionPoint): Promise<boolean> {
    if (!this.client || !(await this.ensureLoaded())) return false;
    this.typed = false;
    try {
      const replayed = await this.client.replay(point);
      await this.sendBreakpoints();
      return replayed;
    } catch (error) {
      this.report(error);
      return false;
    }
  }

  /** Sends text to the console, as a keyboard would. */
  type(text: string): Promise<void> {
    this.typed = true;
    return this.command({ type: 'type', text });
  }

  setSpeed(speed: Speed): void {
    this.set({ speed });
    this.storeMachine();
    void this.command({ type: 'setSpeed', speed });
  }

  /** Changes what is recorded. Execution is the same with any level. */
  setTrace(trace: TraceLevel): Promise<void> {
    this.set({ trace });
    this.storeMachine();
    return this.command({ type: 'setTrace', level: trace });
  }

  /** Changes something of the machine, which starts the program again. If the
   * simulator does not accept it, everything stays as it was and it is said. */
  async setConfig(change: Partial<MachineConfig>, identity = this.names.get(this.wanted)): Promise<boolean> {
    // Over what was asked for last, so that quick changes add up.
    const wanted = { ...this.wanted, ...change };
    if (identity) this.names.set(wanted, identity);
    this.wanted = wanted;
    const { client, loads } = this;
    const { dirty, source, phase, config } = this.state;
    // The architecture alone comes from the program.
    const isChosen = Object.keys(change).some((key) => key !== 'isa');
    // Until it is loaded again, the new machine has no program.
    this.set({ dirty: true });
    if (!client || phase === 'crashed') {
      // It will be checked when it starts.
      if (isChosen) this.keepsMachine = false;
      this.show(wanted);
      return true;
    }
    try {
      const applied = await client.initialize(wanted);
      if (isChosen) this.keepsMachine = false;
      this.show(applied, wanted);
    } catch (error) {
      // Nobody has refused it, and the program may already be of its
      // architecture: it will be checked when the simulator starts again.
      if (this.client !== client || this.isCrashed()) {
        if (this.client === client && this.wanted === wanted) {
          if (isChosen) this.keepsMachine = false;
          this.show(wanted);
        }
        return true;
      }
      if (this.wanted === wanted) {
        this.wanted = this.state.config;
        // The program is already of the other architecture.
        if (wanted.isa !== this.state.config.isa) await this.setConfig({ isa: wanted.isa });
        // An earlier change was accepted, and left loading to this one.
        else if (this.state.config !== config) await this.load();
        // The previous machine still has its program.
        else if (loads === this.loads && source === this.state.source) this.set({ dirty });
      }
      this.report(error);
      return false;
    }
    // A later change does the rest.
    if (this.wanted !== wanted) return true;
    this.showMemory(this.state.memoryAddress);
    await this.load();
    return true;
  }

  /** Uses another machine. An open file goes on with its instruction set. */
  async setMachine({ config, identity }: Machine): Promise<boolean> {
    // Changing the architecture changes the program: first, it must be possible.
    if (this.state.file === null && config.isa !== this.wanted.isa && this.client && !this.isCrashed()) {
      try {
        const error = (await this.checkMachine(config, 0)).find(({ severity }) => severity === 'error');
        if (error) throw new Error(error.message);
      } catch (error) {
        if (!this.isCrashed()) {
          this.report(error);
          return false;
        }
      }
    }
    const isa = this.state.file === null ? config.isa : this.wanted.isa;
    if (isa !== this.wanted.isa) this.openLoose(isa);
    return this.setConfig({ ...config, isa }, identity);
  }

  setIdentity(change: Partial<Omit<Identity, 'id'>>): void {
    this.keepsMachine = false;
    this.set({ identity: { ...this.state.identity, ...change } });
    this.storeMachine();
  }

  /** The one that was saved cannot be used, and this one takes its place until
   * the user chooses. */
  get isMachineProvisional(): boolean {
    return this.keepsMachine;
  }

  /** From here on, this window does not store its machine. */
  leaveMachineToOthers(): void {
    this.isGuest = true;
  }

  private isCrashed(): boolean {
    return this.state.phase === 'crashed';
  }

  /** What has to be known about a machine before using it, with the program in
   * the editor unless another size is given. */
  async checkMachine(config: MachineConfig, programBytes?: number): Promise<Notice[]> {
    const { client } = this;
    if (!client) throw new Error('El simulador no está disponible');
    if (programBytes === undefined) {
      const { dirty, source } = this.state;
      // The one that was loaded may have nothing to do with the text.
      programBytes = 4 * (dirty ? (await client.assemble(source, this.wanted.isa)).words.length : this.programWords);
    }
    return client.checkMachine(config, programBytes);
  }

  /** Creates the machine asked for or, if what was saved is not possible, the
   * first one. */
  private async initialize(client: SimulatorClient): Promise<void> {
    const { wanted } = this;
    try {
      this.show(await client.initialize(wanted), wanted);
    } catch (error) {
      if (this.client !== client || this.state.phase === 'crashed') throw error;
      // The architecture may have changed in the meantime, and the program with it.
      this.wanted = { ...INITIAL, isa: this.wanted.isa };
      this.keepsMachine = true;
      this.show(await client.initialize(this.wanted));
      this.set({ identity: newIdentity(), notice: `La máquina guardada no es posible y se ha puesto la inicial. ${(error as Error).message}` });
    }
  }

  /** Shows and remembers the machine that there is now. */
  private show(config: MachineConfig, wanted = config): void {
    const { selected } = this.state;
    const identity = this.names.get(wanted) ?? this.state.identity;
    this.names.delete(wanted);
    // The same object while nothing changes, for those who compare it.
    const same = sameMachine(config, this.state.config);
    this.set({
      config: same ? this.state.config : config,
      identity,
      selected: isInstalled(selected, config.isa, hasCache(config)) ? selected : 'cpu',
    });
    this.storeMachine();
  }

  /** Changes the instruction set, and the program with it. */
  async setIsa(isa: Isa): Promise<void> {
    if (isa === this.wanted.isa) return;
    this.sayIsa(null);
    this.openLoose(isa);
    await this.setConfig({ isa });
  }

  private openLoose(isa: Isa): void {
    this.loose = null;
    this.set({ ...this.looseProgram(isa), file: null, documentId: this.state.documentId + 1, diagnostics: [] });
  }

  /** The program that was opened needs another instruction set. */
  private async changeIsa(isa: Isa): Promise<void> {
    const done = this.setConfig({ isa });
    if (this.grouped === 0) this.sayIsa(isa);
    await done;
  }

  /** Says, or stops saying, that the program changed the architecture. The rest
   * of the notice stays. */
  private sayIsa(isa: Isa | null): void {
    const others = (this.state.notice ?? '').replace(this.isaNotice, '').trim();
    this.isaNotice = isa === null ? '' : `El programa es de ${NAMES[isa]}: la máquina ha cambiado de arquitectura.`;
    this.set({ notice: [others, this.isaNotice].filter(Boolean).join(' ') || null });
  }

  /** Opens and closes several programs as one action: only the architecture at
   * the end matters. */
  async together<T>(action: () => Promise<T>): Promise<T> {
    const { isa } = this.wanted;
    this.grouped++;
    try {
      return await action();
    } finally {
      this.grouped--;
      if (this.grouped === 0 && this.wanted.isa !== isa) this.sayIsa(this.wanted.isa);
    }
  }

  dismissNotice(): void {
    this.set({ notice: null });
  }

  /** Opens a text, or an ELF executable, which is shown as assembly text. */
  async openFile(file: Uint8Array): Promise<void> {
    const { documentId } = this.state;
    const opening = ++this.openings;
    // Another file, example or architecture may be chosen in the meantime.
    const isCurrent = () => opening === this.openings && documentId === this.state.documentId;
    const isExecutable = file[0] === 0x7f && file[1] === 0x45 && file[2] === 0x4c && file[3] === 0x46;
    let source: string;
    try {
      if (file.length > MAX_FILE) throw new Error('El archivo supera 4 MiB');
      if (!isExecutable && file.includes(0)) throw new Error('El archivo no es de texto ni un ELF');
      if (isExecutable && !this.client) throw new Error('El simulador no está disponible');
      source = isExecutable
        ? await this.client!.listExecutable(file)
        : new TextDecoder().decode(file).replaceAll('\r\n', '\n');
    } catch (error) {
      if (isCurrent()) this.report(error);
      return;
    }
    if (!isCurrent()) return;
    await this.openText(source, isExecutable ? 'rv32i' : this.wanted.isa);
  }

  /** From now on, this is the program of the user for that architecture. */
  private async openText(source: string, isa: Isa): Promise<void> {
    this.loose = null;
    this.set({
      source,
      file: null,
      exampleId: null,
      documentId: this.state.documentId + 1,
      breakpointLines: [],
      dirty: true,
      diagnostics: [],
    });
    this.storeProgram(source, isa);
    this.storeLoose(isa);
    if (isa === this.wanted.isa) await this.load();
    else await this.changeIsa(isa);
  }

  /** Brings back a program that was replaced. The present one takes its place. */
  async recover(program: OldProgram): Promise<void> {
    if (!this.state.previous.includes(program)) return;
    this.setPrevious(this.storedPrevious().filter((item) => !sameProgram(item, program)));
    await this.openText(program.source, program.isa);
  }

  /** Stores the program of the user. If the one that was stored is not the one
   * being edited, it is another program: it is not lost. */
  private storeProgram(source: string, isa: Isa, edited?: string): void {
    for (const old of this.storedPrograms(STORAGE_KEYS[isa])) {
      if (old === edited || old === source || old.trim() === '' || EXAMPLES.some((example) => example.source === old)) continue;
      const { list, lost } = withPrevious(this.storedPrevious(), { isa, source: old, date: Date.now(), retouched: isRetouched(old, isa) });
      const fits = this.setPrevious(list);
      const said = `Tu programa anterior de ${NAMES[isa]} está en «Programas anteriores»`;
      if (!fits) this.set({ notice: this.state.notice?.replace(`${said}.`, '').trim() || null });
      this.addNotice(`${said}${fits ? '' : ', pero el navegador no puede guardarlo: se perderá al cerrar la página'}.`);
      this.sayRemoved(lost);
    }
    let fits = this.store(STORAGE_KEYS[isa], source);
    // The program being written matters more than old examples with changes.
    while (!fits) {
      // Not what this window shows: another one may have added some.
      const list = this.storedPrevious();
      const oldest = list.findLast(({ retouched }) => retouched);
      if (!oldest) break;
      if (!this.setPrevious(list.filter((item) => item !== oldest))) {
        this.setPrevious(list);
        break;
      }
      this.sayRemoved([oldest]);
      fits = this.store(STORAGE_KEYS[isa], source);
    }
    if (fits) {
      this.saidFull = false;
    } else if (!this.saidFull) {
      this.saidFull = true;
      this.addNotice('El navegador no puede guardar tu programa, quizá por falta de espacio. Se perderá al cerrar la página: cópialo o guárdalo en un proyecto.');
    }
  }

  private sayRemoved(programs: OldProgram[]): void {
    for (const program of programs) this.addNotice(`«${titleOf(program)}» ya no cabía en «Programas anteriores» y se ha quitado.`);
  }

  /** Another window may have added some. */
  private storedPrevious(): OldProgram[] {
    const stored = readPrevious(this.onDisk(PREVIOUS_KEY));
    const mine = readPrevious(this.unstored.get(PREVIOUS_KEY) ?? null);
    if (mine.length === 0) return stored;
    return [...mine, ...stored.filter((item) => !mine.some((other) => sameProgram(item, other)))].sort((a, b) => b.date - a.date);
  }

  /** What there is under a key: what this window could not store and, if
   * another window wrote it, what is stored. */
  private storedPrograms(key: string): string[] {
    const mine = this.unstored.get(key);
    const disk = this.onDisk(key);
    return [mine, mine !== undefined && disk === this.written.get(key) ? null : disk].filter((text) => typeof text === 'string');
  }

  private setPrevious(previous: OldProgram[]): boolean {
    this.set({ previous });
    return this.store(PREVIOUS_KEY, JSON.stringify(previous));
  }

  /** Adds something to what is being said. */
  addNotice(text: string): void {
    const { notice } = this.state;
    if (!notice?.includes(text)) this.set({ notice: [notice, text].filter(Boolean).join(' ') });
  }

  setSource(source: string): void {
    if (source === this.state.source) return;
    const { source: edited } = this.state;
    this.set({ source, dirty: true, diagnostics: [] });
    // The project saves its own files.
    if (this.state.file !== null) return;
    this.storeProgram(source, this.wanted.isa, edited);
    this.storeLoose();
  }

  /** Problems in a text, without loading it. */
  async check(source: string, isa: Isa = this.wanted.isa): Promise<Diagnostic[]> {
    if (!this.client) throw new Error('El simulador no está disponible');
    return (await this.client.assemble(source, isa)).diagnostics;
  }

  /** Shows the problems of the text being written, if it has not changed since. */
  async checkSource(): Promise<void> {
    const { source } = this.state;
    const config = this.wanted;
    try {
      const diagnostics = await this.check(source);
      const { state } = this;
      if (state.dirty && state.source === source && this.wanted === config) this.set({ diagnostics });
    } catch {
      // Loading it will say what happens.
    }
  }

  /** Uses a file of the project as the program. It is loaded, never run. */
  openDocument(file: string, isa: Isa, source: string, breakpointLines: number[]): Promise<void> {
    const { state } = this;
    if (state.file === null) {
      this.loose = { source: state.source, exampleId: state.exampleId, breakpointLines: state.breakpointLines, isa: this.wanted.isa };
    }
    return this.replaceProgram({ file, source, exampleId: null, breakpointLines }, isa);
  }

  /** Goes back to the loose program. */
  async closeDocument(): Promise<void> {
    if (this.state.file === null || !this.loose) return;
    const { isa, ...program } = this.loose;
    this.loose = null;
    await this.replaceProgram({ file: null, ...program }, isa);
  }

  /** The file in use has another name. */
  renameDocument(file: string): void {
    if (this.state.file !== null) this.set({ file });
  }

  private async replaceProgram(program: Pick<SessionState, 'file' | 'source' | 'exampleId' | 'breakpointLines'>, isa: Isa): Promise<void> {
    const { documentId } = this.state;
    this.set({ ...program, documentId: documentId + 1, dirty: true, diagnostics: [], error: null });
    if (isa === this.wanted.isa) await this.load();
    else await this.changeIsa(isa);
  }

  setBreakpointLines(breakpointLines: number[]): void {
    this.set({ breakpointLines });
    if (this.state.file === null) this.storeLoose();
    if (!this.state.dirty) void this.sendBreakpoints().catch((error) => this.report(error));
  }

  async openExample(id: string): Promise<void> {
    const example = EXAMPLES.find((item) => item.id === id);
    if (!example || example.isa !== this.wanted.isa) return;
    this.loose = null;
    this.set({
      source: example.source,
      file: null,
      exampleId: id,
      documentId: this.state.documentId + 1,
      breakpointLines: example.breakpointLines,
      dirty: true,
      diagnostics: [],
    });
    this.storeLoose();
    await this.load();
  }

  showMemory(address: number): void {
    const last = this.state.config.ramSize - MEMORY_WINDOW;
    const memoryAddress = Math.min(Math.max(0, Math.floor(address / 16) * 16), last);
    this.set({ memoryAddress });
    void this.command({
      type: 'watchMemory',
      window: { address: memoryAddress, length: MEMORY_WINDOW },
    });
  }

  /** Opens a circuit in the worker, which keeps the last one of each kind. */
  openLab(lab: LabKind, circuit: string): Promise<LabReply> {
    return this.sendLab({ type: 'openLab', lab, circuit });
  }

  setLabInput(lab: LabKind, input: number, high: boolean): Promise<LabReply> {
    return this.sendLab({ type: 'setLabInput', lab, input, high });
  }

  private async sendLab(command: Command): Promise<LabReply> {
    const reply = await this.client?.send(command);
    if (!reply || !('trace' in reply)) throw new Error('El simulador no está disponible');
    return reply;
  }

  select(selected: ComponentId): void {
    this.set({ selected });
  }

  setBase(base: Base): void {
    this.set({ base });
  }

  private async ensureLoaded(): Promise<boolean> {
    return !this.state.dirty || (await this.load());
  }

  private async sendBreakpoints(): Promise<void> {
    const { breakpointLines, addressOf } = this.state;
    // On a line without code, the breakpoint applies to the next one with it.
    const lines = [...addressOf.keys()].sort((a, b) => a - b);
    const addresses = breakpointLines.flatMap((line) => {
      const target = lines.find((candidate) => candidate >= line);
      return target === undefined ? [] : (addressOf.get(target) ?? []);
    });
    await this.client?.send({ type: 'setBreakpoints', addresses });
  }

  private async command(command: Command): Promise<void> {
    try {
      await this.client?.send(command);
    } catch (error) {
      this.report(error);
    }
  }

  private report(error: unknown): void {
    if (this.state.phase !== 'crashed') {
      this.set({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  private receive(message: StateMessage): void {
    const machine = decodeState(message.state);
    const events = decodeEvents(message.events, machine.isa);
    const { speed, trace } = this.state;
    const aggregated = message.running && (speed === 'max' || speed > MAX_PHASE_SPEED);
    const cycles = message.pipeline ? decodeCycles(message.pipeline.cycles) : [];
    const texts = message.pipeline?.texts ?? new Map<number, string>();
    const inExecute = cycles.at(-1)?.stages[STAGES.indexOf('Execute')];
    const recent = aggregated ? events : latestEvents(events, machine);
    this.set({
      running: message.running,
      stop: message.stop,
      snapshot: {
        machine,
        events,
        counts: Object.fromEntries(EVENT_KINDS.map((kind, index) => [kind, message.counts[index]!])) as Record<EventKind, number>,
        countsEverything: message.countsEverything,
        recent,
        active: activeComponents(recent),
        last: lastStep(events, machine, trace === 'full'),
        aggregated,
        memory: message.memory,
        instruction: message.instruction,
        pipeline: machine.totals && {
          cycles,
          texts,
        },
        caches: decodeCaches(message.hardware.caches),
        devices: decodeDevices(
          message.hardware.devices,
          message.hardware.screen,
          message.hardware.console,
        ),
        executing: machine.totals
          ? ((inExecute && texts.get(inExecute.word)) ?? null)
          : message.instruction,
      },
    });
  }

  /** The program out of the project, as it was left. */
  private looseProgram(isa: Isa): Pick<SessionState, 'source' | 'exampleId' | 'breakpointLines'> {
    const own = this.stored(STORAGE_KEYS[isa]);
    const saved = readLoose(this.stored(LOOSE_KEYS[isa]));
    // An example that was opened later does not hide what the user wrote.
    if (own !== null) return { source: own, exampleId: null, breakpointLines: saved.own ? saved.breakpointLines : [] };
    const example = EXAMPLES.find((item) => item.id === saved.exampleId && item.isa === isa);
    if (example) return { source: example.source, exampleId: example.id, breakpointLines: saved.breakpointLines };
    const first = firstExample(isa);
    return { source: first.source, exampleId: first.id, breakpointLines: [] };
  }

  private storeLoose(isa = this.wanted.isa): void {
    const { source, exampleId, breakpointLines } = this.state;
    const own = this.stored(STORAGE_KEYS[isa]) === source;
    this.store(LOOSE_KEYS[isa], JSON.stringify({ exampleId, breakpointLines, own } satisfies Loose));
  }

  private storeMachine(): void {
    if (this.keepsMachine || this.isGuest) return;
    const { config, identity, speed, trace } = this.state;
    const text = writePreferences({ config, identity }, speed, trace);
    // Another window may have written since it was read.
    if (text === this.loaded) return;
    this.loaded = null;
    this.store(MACHINE_KEY, text);
  }

  private stored(key: string): string | null {
    try {
      return this.unstored.get(key) ?? this.onDisk(key);
    } catch {
      return null;
    }
  }

  private onDisk(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  /** Returns whether it will be there after closing the page. */
  private store(key: string, value: string): boolean {
    try {
      if (!this.storage) throw new Error('No hay dónde guardar');
      this.storage.setItem(key, value);
      this.unstored.delete(key);
      this.written.set(key, value);
      return true;
    } catch {
      // To tell it later from what another window writes.
      if (!this.unstored.has(key)) this.written.set(key, this.onDisk(key));
      this.unstored.set(key, value);
      return false;
    }
  }

  private set(change: Partial<SessionState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

/** Subscribes to one part of the session, which must be a stable value. */
export function useSession<T>(session: Session, select: (state: SessionState) => T): T {
  return useSyncExternalStore(session.subscribe, () => select(session.getState()));
}
