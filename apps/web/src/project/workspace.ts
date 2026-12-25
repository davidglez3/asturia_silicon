import { useSyncExternalStore } from 'react';
import type { Machine } from '../simulator/machine';
import type { Session, Storage } from '../simulator/session';
import type { Diagnostic, Isa } from '../workers/protocol';
import type { ImportedProject } from './import';
import { keyOf, MAX_SEGMENT, parentOf } from './paths';
import { exportProject, LIMITS } from './project-zip';
import { contentsOf, isWithin, type Entry, type ProjectContents, type VirtualFileSystem } from './vfs';

export interface Match {
  path: string;
  line: number;
  column: number;
  text: string;
}

export interface Problem extends Diagnostic {
  path: string;
}

export interface WorkspaceState {
  /** `readonly`: another window is using the project. */
  phase: 'loading' | 'ready' | 'readonly' | 'unavailable';
  name: string;
  entries: Entry[];
  /** Open files. The loose program is always open and is not one of them. */
  tabs: string[];
  /** File being shown; null for the loose program. */
  active: string | null;
  /** Files with changes that are not stored yet. */
  unsaved: string[];
  /** Changes when the text of the active file is replaced from outside. */
  revision: number;
  /** It comes from outside and has not been run yet. */
  imported: boolean;
  /** Why the last action failed. */
  error: string | null;
  /** What `undo` would bring back. */
  undoable: string | null;
}

interface Saved {
  name: string;
  tabs: string[];
  active: string | null;
  imported: boolean;
  breakpoints: Record<string, number[]>;
}

const KEY = 'asturia-silicon:workspace';
const SAVE_MS = 400;
/** Larger files are kept, but are not text to be written by hand. */
const MAX_TEXT = 1024 * 1024;
const MAX_MATCHES = 500;

/** Instruction set of a program, by its extension. Other files are only edited. */
export function isaOf(path: string): Isa | null {
  if (/\.asm$/i.test(path)) return 'v1';
  return /\.s$/i.test(path) ? 'rv32i' : null;
}

const encode = (text: string) => new TextEncoder().encode(text);

/** Null when it is not text. */
function decode(data: Uint8Array): string | null {
  if (data.length > MAX_TEXT || data.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data).replaceAll('\r\n', '\n');
  } catch {
    return null;
  }
}

function readSaved(text: string | null): Saved {
  const empty: Saved = { name: 'Mi proyecto', tabs: [], active: null, imported: false, breakpoints: {} };
  try {
    const value = JSON.parse(text ?? '') as Partial<Saved>;
    return {
      name: typeof value.name === 'string' && value.name ? value.name.slice(0, MAX_SEGMENT) : empty.name,
      tabs: Array.isArray(value.tabs) ? value.tabs.filter((path) => typeof path === 'string') : [],
      active: typeof value.active === 'string' ? value.active : null,
      imported: value.imported === true,
      breakpoints: Object.fromEntries(
        Object.entries(value.breakpoints ?? {}).filter(([, lines]) => Array.isArray(lines) && lines.every(Number.isInteger)),
      ),
    };
  } catch {
    return empty;
  }
}

/** The project before an action, and the paths that the action changed. */
interface Before {
  contents: ProjectContents;
  name: string;
  imported: boolean;
  breakpoints: Record<string, number[]>;
  touched: Set<string>;
  /** Only if the action changed it. */
  machine?: Machine;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, index) => byte === b[index]);

/** Paths that are only in one of them, or have other contents. */
function changedPaths(before: ProjectContents, after: ProjectContents): Set<string> {
  const index = ({ directories, files }: ProjectContents) =>
    new Map<string, Uint8Array | null>([...directories.map((path) => [path, null] as const), ...files.map(({ path, data }) => [path, data] as const)]);
  const [old, now] = [index(before), index(after)];
  const same = (path: string) => {
    const [a, b] = [old.get(path), now.get(path)];
    return a === b || Boolean(a && b && sameBytes(a, b));
  };
  return new Set([...old.keys(), ...now.keys()].filter((path) => !same(path)));
}

/** `now` with the touched paths as they were. The rest is not lost. */
function revert(now: ProjectContents, { contents, touched }: Before): ProjectContents {
  const pick = <T,>(present: T[], old: T[], path: (item: T) => string) => [
    ...present.filter((item) => !touched.has(path(item))),
    ...old.filter((item) => touched.has(path(item))),
  ];
  const files = pick(now.files, contents.files, ({ path }) => path);
  const directories = new Set(pick(now.directories, contents.directories, (path) => path));
  // Something created later may be in a folder that would disappear.
  for (const path of [...directories, ...files.map((file) => file.path)]) {
    for (let parent = parentOf(path); parent; parent = parentOf(parent)) directories.add(parent);
  }
  return { directories: [...directories], files };
}

/** The files of the project and what is open. It never runs anything. */
export class Workspace {
  private state: WorkspaceState;
  private readonly listeners = new Set<() => void>();
  private fs: VirtualFileSystem | null = null;
  /** Text of the open files, with the changes not stored yet. */
  private readonly texts = new Map<string, string>();
  private breakpoints: Record<string, number[]>;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private before: Before | null = null;
  /** What changes the files goes one after another. */
  private turn: Promise<unknown> = Promise.resolve();
  /** The latest tab change wins. */
  private changes = 0;
  /** While a program is being changed, the session does not describe the file. */
  private opening = false;

  constructor(
    private readonly session: Session,
    private readonly open: () => Promise<{ fs: VirtualFileSystem; writable: boolean }>,
    private readonly storage: Storage | null = null,
  ) {
    const { breakpoints, tabs, active, name, imported } = readSaved(this.stored());
    this.breakpoints = breakpoints;
    this.state = {
      phase: 'loading', name, entries: [], tabs, active, unsaved: [], revision: 0, imported, error: null, undoable: null,
    };
  }

  readonly getState = (): WorkspaceState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async start(): Promise<void> {
    const { active, tabs } = this.state;
    try {
      const { fs, writable } = await this.open();
      this.fs = fs;
      const entries = await fs.list();
      const exists = (path: string) => entries.some((entry) => entry.type === 'file' && entry.path === path);
      this.set({ entries, tabs: tabs.filter(exists), active: null, phase: writable ? 'ready' : 'readonly' });
      this.session.subscribe(() => this.follow());
      if (active !== null && exists(active)) await this.activate(active);
    } catch (error) {
      this.set({ phase: 'unavailable', tabs: [], active: null, error: `No se pueden guardar archivos en este navegador: ${message(error)}` });
    }
  }

  /** Text of an open file. */
  textOf(path: string): string {
    return this.texts.get(path) ?? '';
  }

  /** Opens a file, or the loose program with null. */
  async activate(path: string | null): Promise<void> {
    const change = ++this.changes;
    if (path === null) {
      this.set({ active: null, error: null });
      this.opening = true;
      await this.session.closeDocument();
      this.opening = false;
      this.remember();
      return;
    }
    await this.attempt(async () => {
      if (!this.texts.has(path)) {
        const text = decode(await this.required().read(path));
        if (text === null) throw new Error(`${path} no es un archivo de texto, o supera 1 MiB`);
        this.texts.set(path, text);
      }
      if (change !== this.changes) return;
      const { tabs } = this.state;
      this.set({ active: path, tabs: tabs.includes(path) ? tabs : [...tabs, path], error: null });
      this.remember();
      const isa = isaOf(path);
      if (isa !== null && this.session.getState().file !== path) await this.loadProgram(path, isa);
    });
  }

  private async loadProgram(path: string, isa: Isa): Promise<void> {
    this.opening = true;
    const loading = this.session.openDocument(path, isa, this.textOf(path), this.breakpoints[path] ?? []);
    this.opening = false;
    await loading;
  }

  async close(path: string): Promise<void> {
    await this.save();
    if (this.state.unsaved.includes(path)) return; // It could not be saved.
    const { tabs, active } = this.state;
    const index = tabs.indexOf(path);
    const rest = tabs.filter((tab) => tab !== path);
    this.set({ tabs: rest });
    if (active === path) await this.activate(rest[Math.min(index, rest.length - 1)] ?? null);
    // Another kind of file does not replace the program: it goes on with no tab.
    if (this.session.getState().file === path) await this.session.closeDocument();
    this.texts.delete(path);
    this.remember();
  }

  /** New text for an open file. It is stored a moment later. */
  edit(path: string, text: string): void {
    if (this.state.phase !== 'ready' || this.texts.get(path) === text) return;
    this.texts.set(path, text);
    const { unsaved } = this.state;
    if (!unsaved.includes(path)) this.set({ unsaved: [...unsaved, path] });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), SAVE_MS);
  }

  /** Stores what is pending. */
  save(): Promise<void> {
    return this.exclusive(() => this.store());
  }

  private async store(): Promise<void> {
    clearTimeout(this.timer);
    const pending = this.state.unsaved;
    if (pending.length === 0) return;
    await this.attempt(async () => {
      for (const path of pending) {
        const text = this.texts.get(path);
        if (text === undefined) continue;
        await this.required().write(path, encode(text));
        // It may have changed while it was being stored.
        if (this.texts.get(path) === text) this.set({ unsaved: this.state.unsaved.filter((item) => item !== path) });
      }
      await this.refresh();
    });
  }

  create(path: string, text = ''): Promise<boolean> {
    return this.changing(async () => {
      this.checkSpace(encode(text).length, 1);
      if (this.state.entries.some((entry) => keyOf(entry.path) === keyOf(path))) throw new Error(`Ya existe: ${path}`);
      await this.required().write(path, encode(text));
      await this.refresh();
      await this.activate(path);
    });
  }

  createFolder(path: string): Promise<boolean> {
    return this.changing(async () => {
      this.checkSpace(0, 1);
      await this.required().mkdir(path);
      await this.refresh();
    });
  }

  rename(from: string, to: string): Promise<boolean> {
    return this.changing(async () => {
      await this.storeAll();
      await this.required().rename(from, to);
      const moved = (path: string) => (isWithin(path, from) ? to + path.slice(from.length) : path);
      const renamed = Array.from(this.texts, ([path, text]) => [moved(path), text] as const);
      this.texts.clear();
      for (const [path, text] of renamed) this.texts.set(path, text);
      this.breakpoints = Object.fromEntries(Object.entries(this.breakpoints).map(([path, lines]) => [moved(path), lines]));
      const { active, tabs } = this.state;
      const { file } = this.session.getState();
      const next = active === null ? null : moved(active);
      this.opening = true;
      if (file !== null && isaOf(file) === isaOf(moved(file))) this.session.renameDocument(moved(file));
      else if (file !== null) await this.session.closeDocument();
      this.opening = false;
      this.set({ tabs: tabs.map(moved), active: next, unsaved: this.state.unsaved.map(moved) });
      await this.refresh();
      if (next !== null) await this.activate(next);
    });
  }

  remove(path: string): Promise<boolean> {
    return this.replacing(`el borrado de ${path}`, async () => {
      await this.required().remove(path);
    });
  }

  /** Lines with a text, in every file that is text. */
  async search(query: string, matchCase: boolean): Promise<Match[]> {
    const matches: Match[] = [];
    if (query === '') return matches;
    const pattern = literal(query, matchCase);
    for (const { path, text } of await this.allTexts()) {
      for (const [index, line] of text.split('\n').entries()) {
        for (const { index: at } of line.matchAll(pattern)) {
          matches.push({ path, line: index + 1, column: at + 1, text: line.trim().slice(0, 200) });
          if (matches.length === MAX_MATCHES) return matches;
        }
      }
    }
    return matches;
  }

  /** Changes a text in every file. Returns how many files changed. */
  async replaceEverywhere(query: string, replacement: string, matchCase: boolean): Promise<number> {
    let changed = 0;
    if (query === '') return changed;
    await this.replacing('la sustitución en todo el proyecto', async () => {
      const pattern = literal(query, matchCase);
      const contents = await contentsOf(this.required());
      for (const file of contents.files) {
        const text = decode(file.data);
        // Not as a pattern: `$1` must stay as it is.
        const result = text?.replace(pattern, () => replacement);
        if (result === undefined || result === text) continue;
        file.data = encode(result);
        changed++;
      }
      await this.required().replaceAll(contents);
    });
    return changed;
  }

  /** Assembles every program, without loading any. */
  async problems(): Promise<Problem[]> {
    const found: Problem[] = [];
    await this.attempt(async () => {
      for (const { path, text } of await this.allTexts()) {
        const isa = isaOf(path);
        if (isa === null) continue;
        found.push(...(await this.session.check(text, isa)).map((problem) => ({ ...problem, path })));
      }
    });
    return found;
  }

  async exportArchive(): Promise<Uint8Array | null> {
    let archive: Uint8Array | null = null;
    await this.save();
    await this.attempt(async () => {
      const { config, identity } = this.session.getState();
      archive = await exportProject(await contentsOf(this.required()), this.state.name, { config, identity });
    });
    return archive;
  }

  /** Replaces the project with one already validated. Nothing of it is run. */
  adopt(project: ImportedProject): Promise<boolean> {
    return this.session.together(() => this.replaceWith(project));
  }

  private async replaceWith({ name, machine, notes, directories, files }: ImportedProject): Promise<boolean> {
    // Before touching anything: a project with a machine that is not possible
    // must not take the place of this one.
    let error: string | undefined;
    try {
      error = (await this.session.checkMachine(machine.config, 0)).find(({ severity }) => severity === 'error')?.message;
    } catch (failure) {
      error = message(failure);
    }
    if (error !== undefined) {
      this.set({ error: `El proyecto no se ha importado, porque su máquina no es posible. ${error}` });
      return false;
    }
    const { config, identity } = this.session.getState();
    const done = await this.replacing(`el proyecto «${this.state.name}»`, async () => {
      await this.session.pause();
      await this.required().replaceAll({ directories, files });
      this.set({ name: name || 'Proyecto importado', imported: true, tabs: [], active: null });
      this.breakpoints = {};
    });
    if (!done) return false;
    await this.session.closeDocument();
    await this.session.setMachine(machine);
    if (this.before) this.before.machine = { config, identity };
    if (notes.length > 0) this.session.tell(notes.join(' '));
    const program = files.find(({ path }) => isaOf(path) === machine.config.isa) ?? files[0];
    if (program) await this.activate(program.path);
    return true;
  }

  /** Reverts what the last deletion, replacement or import changed, and nothing
   * else: an import also changed the machine. It can be undone too. */
  undo(): Promise<void> {
    return this.session.together(() => this.goBack());
  }

  private async goBack(): Promise<void> {
    const { before } = this;
    if (!before) return;
    const { config, identity } = this.session.getState();
    const done = await this.replacing('la vuelta atrás', async () => {
      await this.required().replaceAll(revert(await contentsOf(this.required()), before));
      const { name, imported, breakpoints, touched } = before;
      const lines = (from: Record<string, number[]>, old: boolean) => Object.entries(from).filter(([path]) => touched.has(path) === old);
      this.breakpoints = Object.fromEntries([...lines(this.breakpoints, false), ...lines(breakpoints, true)]);
      this.set({ name, imported });
    });
    if (!done || !before.machine) return;
    await this.session.setMachine(before.machine);
    if (this.before) this.before.machine = { config, identity };
  }

  setName(name: string): void {
    this.set({ name: name.trim().slice(0, MAX_SEGMENT) || this.state.name });
    this.remember();
  }

  dismissError(): void {
    this.set({ error: null });
  }

  /** Keeps a copy of everything, does it and shows the result. */
  private replacing(name: string, action: () => Promise<void>): Promise<boolean> {
    const change = async () => {
      await this.storeAll();
      const { name: project, imported } = this.state;
      const breakpoints = { ...this.breakpoints };
      const contents = await contentsOf(this.required());
      await action();
      const touched = changedPaths(contents, await contentsOf(this.required()));
      this.before = { contents, name: project, imported, breakpoints, touched };
      this.set({ undoable: name });
      await this.reload(touched);
    };
    return this.session.together(() => this.changing(change));
  }

  /** Some files have changed: if they are open, they are read again. */
  private async reload(touched: Set<string>): Promise<void> {
    await this.refresh();
    const { entries, tabs, active, revision, unsaved } = this.state;
    const exists = (path: string) => entries.some((entry) => entry.type === 'file' && entry.path === path);
    for (const path of touched) this.texts.delete(path);
    this.set({ tabs: tabs.filter(exists), unsaved: unsaved.filter((path) => !touched.has(path)), revision: revision + 1 });
    if (this.session.getState().file !== null) await this.session.closeDocument();
    await this.activate(active !== null && exists(active) ? active : null);
  }

  private async refresh(): Promise<void> {
    this.set({ entries: await this.required().list() });
  }

  private async allTexts(): Promise<{ path: string; text: string }[]> {
    const found = [];
    for (const { path, data } of (await contentsOf(this.required())).files) {
      const text = this.texts.get(path) ?? decode(data);
      if (text !== null) found.push({ path, text });
    }
    return found;
  }

  /** What is written in the program editor goes to its file. */
  private follow(): void {
    const { file, source, breakpointLines, running } = this.session.getState();
    if (running && this.state.imported) {
      this.set({ imported: false });
      this.remember();
    }
    if (this.opening) return;
    const { active } = this.state;
    if (file === null) {
      // An example or another architecture was chosen.
      if (active !== null && isaOf(active) !== null) {
        this.set({ active: null });
        this.remember();
      }
      return;
    }
    this.edit(file, source);
    if ((this.breakpoints[file] ?? []).join() !== breakpointLines.join()) {
      this.breakpoints[file] = breakpointLines;
      this.remember();
    }
  }

  /** What cannot be exported later is not accepted now. */
  private checkSpace(size: number, entries: number): void {
    const total = this.state.entries.reduce((sum, entry) => sum + entry.size, size);
    if (size > LIMITS.file || total > LIMITS.total) throw new Error('El proyecto sería demasiado grande');
    if (this.state.entries.length + entries > LIMITS.entries) throw new Error('El proyecto tiene demasiados archivos');
  }

  private required(): VirtualFileSystem {
    if (!this.fs) throw new Error('El proyecto no está disponible');
    return this.fs;
  }

  private exclusive<T>(action: () => Promise<T>): Promise<T> {
    const next = this.turn.then(action);
    this.turn = next.catch(() => undefined);
    return next;
  }

  private changing(action: () => Promise<void>): Promise<boolean> {
    return this.exclusive(() => this.attempt(action));
  }

  /** What could not be stored must not be lost by what comes next. */
  private async storeAll(): Promise<void> {
    do await this.store();
    while (this.state.unsaved.length > 0 && this.state.error === null); // It changed meanwhile.
    const { unsaved, error } = this.state;
    if (unsaved.length > 0) throw new Error(`No se ha podido guardar ${unsaved.join(', ')}: ${error}`);
  }

  private async attempt(action: () => Promise<void>): Promise<boolean> {
    try {
      this.set({ error: null });
      await action();
      return true;
    } catch (error) {
      this.opening = false;
      this.set({ error: message(error) });
      return false;
    }
  }

  private stored(): string | null {
    try {
      return this.storage?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  }

  private remember(): void {
    if (this.state.phase !== 'ready') return;
    const { name, tabs, active, imported } = this.state;
    try {
      this.storage?.setItem(KEY, JSON.stringify({ name, tabs, active, imported, breakpoints: this.breakpoints } satisfies Saved));
    } catch {
      // Which files were open is not essential.
    }
  }

  private set(change: Partial<WorkspaceState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const literal = (text: string, matchCase: boolean) =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'gu' : 'giu');

/** Subscribes to one part of the project, which must be a stable value. */
export function useWorkspace<T>(workspace: Workspace, select: (state: WorkspaceState) => T): T {
  return useSyncExternalStore(workspace.subscribe, () => select(workspace.getState()));
}
