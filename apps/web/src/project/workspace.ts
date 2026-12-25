import { useSyncExternalStore } from 'react';
import type { Machine } from '../simulator/machine';
import type { Experiment } from '../experiments/experiment';
import type { Experiments } from '../experiments/experiments';
import type { Before, FileRef, History, HistoryEntry } from './history';
import type { Session, Storage } from '../simulator/session';
import type { Diagnostic, Isa } from '../workers/protocol';
import type { ImportedProject } from './import';
import type { Library } from './library';
import { cleanName, keyOf, MAX_SEGMENT, parentOf, pathError } from './paths';
import { exportProject, LIMITS } from './project-zip';
import { withRoom } from './vfs-room';
import { isWithin, VfsError, type Entry, type ProjectContents, type VirtualFileSystem } from './vfs';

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
  /** Identifies the project, to know which experiments are its own. */
  project: string;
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
  /** What `redo` would do again. */
  redoable: string | null;
}

interface Saved {
  name: string;
  project: string;
  tabs: string[];
  active: string | null;
  imported: boolean;
  breakpoints: Record<string, number[]>;
}

interface Change {
  /** List in which the way back is kept. */
  to?: 'new' | 'undos' | 'redos';
  done?: Before;
  /** What is going to be deleted. */
  removed?: string;
  machines?: Pick<Before, 'machine' | 'machines'>;
}

const KEY = 'asturia-silicon:workspace';
const SAVE_MS = 400;
/** Larger files are kept, but are not text to be written by hand. */
const MAX_TEXT = 1024 * 1024;
const MAX_MATCHES = 500;
const MAX_UNDO = 100;
/** A file being written keeps what it was this often. */
const VERSION_MS = 5 * 60 * 1000;
const COPY_MS = 24 * 60 * 60 * 1000;
/** After a copy that failed. */
const RETRY_MS = 60 * 60 * 1000;
/** Of all the copies together, except the last one. */
const MAX_UNDO_BYTES = 64 * 1024 * 1024;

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
  const empty: Saved = { name: 'Mi proyecto', project: '', tabs: [], active: null, imported: false, breakpoints: {} };
  try {
    const value = JSON.parse(text ?? '') as Partial<Saved>;
    return {
      name: typeof value.name === 'string' && value.name ? value.name.slice(0, MAX_SEGMENT) : empty.name,
      project: typeof value.project === 'string' && value.project ? value.project : empty.project,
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

/** To know whether a file is still what an action left, without a copy of it. */
function fingerprint(data: Uint8Array): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const byte of data) {
    a = Math.imul(a ^ byte, 2654435761);
    b = Math.imul(b ^ byte, 1597334677);
  }
  return `${data.length}:${a >>> 0}:${b >>> 0}`;
}

/** `path` with a mark in its name, cut where needed for it to be valid. */
function marked(path: string, mark: string, isFolder: boolean): string {
  const parent = parentOf(path);
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = isFolder ? -1 : name.lastIndexOf('.');
  const [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  // By characters: half an emoji is not a name.
  for (let letters = Array.from(stem); letters.length > 0; letters = letters.slice(0, -1)) {
    const result = `${parent ? `${parent}/` : ''}${letters.join('')}${mark}${end}`;
    if (pathError(result) === null) return result;
  }
  return `archivo${mark}`;
}

/** `now` with the touched paths as they were. Nothing written later is lost: a
 * file with later changes stays with another name, and what comes back takes
 * another one if its place is taken. */
function revert(now: ProjectContents, { contents, touched, left }: Pick<Before, 'contents' | 'touched' | 'left'>): ProjectContents & { renamed: string[] } {
  const files = now.files.filter(({ path }) => !touched.has(path));
  const directories = new Set(now.directories.filter((path) => !touched.has(path)));
  const old = new Map(contents.files.map(({ path, data }) => [path, data]));
  const newer = now.files.filter(({ path, data }) => {
    if (!touched.has(path) || left.get(path) === fingerprint(data)) return false;
    const before = old.get(path);
    return !before || !sameBytes(before, data);
  });
  // Something created later may be in a folder that would disappear.
  for (const path of [...directories, ...files.map((file) => file.path)]) {
    for (let parent = parentOf(path); parent; parent = parentOf(parent)) directories.add(parent);
  }
  const taken = new Map<string, { path: string; isFolder: boolean }>([...files.map(({ path }) => [keyOf(path), { path, isFolder: false }] as const), ...[...directories].map((path) => [keyOf(path), { path, isFolder: true }] as const)]);
  const folders = new Map<string, string>([['', '']]);
  const renamed: string[] = [];
  const place = (path: string, isFolder: boolean, word = 'recuperado'): string => {
    const known = isFolder ? folders.get(path) : undefined;
    if (known !== undefined) return known;
    const parent = place(parentOf(path), true);
    const name = path.slice(path.lastIndexOf('/') + 1);
    const wanted = parent ? `${parent}/${name}` : name;
    let result = wanted;
    for (let n = 1; ; n++) {
      const other = taken.get(keyOf(result));
      if (isFolder && other?.isFolder) result = other.path;
      if ((!other || (isFolder && other.isFolder)) && pathError(result) === null) break;
      result = marked(wanted, ` (${word}${n > 1 ? ` ${n}` : ''})`, isFolder);
      // Too deep or too long even so: at the top.
      if (pathError(result) !== null || !result.startsWith(parent)) result = marked(name, ` (${word}${n > 1 ? ` ${n}` : ''})`, isFolder);
    }
    if (result !== path && parent === parentOf(path)) renamed.push(`«${path}» → «${result}»`);
    taken.set(keyOf(result), { path: result, isFolder });
    if (isFolder) {
      folders.set(path, result);
      directories.add(result);
    }
    return result;
  };
  for (const path of [...contents.directories].sort()) place(path, true);
  for (const { path, data } of contents.files) files.push({ path: place(path, false), data });
  for (const { path, data } of newer) files.push({ path: place(path, false, 'más reciente'), data });
  return { directories: [...directories], files, renamed };
}

/** The files of the project and what is open. It never runs anything. */
export class Workspace {
  private state: WorkspaceState;
  private readonly listeners = new Set<() => void>();
  private fs: VirtualFileSystem | null = null;
  /** Text of the open files, with the changes not stored yet. */
  private readonly texts = new Map<string, string>();
  /** Put aside and never stored: they cannot take the place of another file. */
  private readonly fresh = new Set<string>();
  private breakpoints: Record<string, number[]>;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What can be undone and what can be done again, the last one at the end. */
  private undos: Before[] = [];
  private redos: Before[] = [];
  /** Imports and returns, which have several parts, go one after another. */
  private big: Promise<unknown> = Promise.resolve();
  /** What changes the files goes one after another. */
  private turn: Promise<unknown> = Promise.resolve();
  /** The latest tab change wins. */
  private changes = 0;
  /** While a program is being changed, the session does not describe the file. */
  private opening = false;
  /** When each file being written was last kept. */
  private readonly kept = new Map<string, number>();
  private askedToPersist = false;
  /** Once is enough: it would come back with each thing written. */
  private saidHistory = false;
  private copyTried = -Infinity;

  constructor(
    private readonly session: Session,
    private readonly open: () => Promise<{ fs: VirtualFileSystem; writable: boolean }>,
    private readonly storage: Storage | null = null,
    private readonly library: Library | null = null,
    readonly history: History | null = null,
    readonly experiments: Experiments | null = null,
  ) {
    const { breakpoints, tabs, active, name, project, imported } = readSaved(this.stored());
    this.breakpoints = breakpoints;
    this.state = {
      phase: 'loading', name, project, entries: [], tabs, active, unsaved: [], revision: 0, imported, error: null, undoable: null, redoable: null,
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
      const { history } = this;
      this.fs = history ? withRoom(fs, () => history.makeRoom()) : fs;
      if (!writable) this.session.leaveMachineToOthers();
      await this.library?.start(writable);
      // Before anything can change: what is done from now on goes after it.
      if (writable) await this.startHistory();
      await this.experiments?.start(writable);
      const entries = await fs.list();
      const exists = (path: string) => entries.some((entry) => entry.type === 'file' && entry.path === path);
      const project = this.state.project || this.experiments?.project || 'default';
      this.set({ entries, project, tabs: tabs.filter(exists), active: null, phase: writable ? 'ready' : 'readonly' });
      this.session.subscribe(() => this.follow());
      this.remember();
      if (active !== null && exists(active)) await this.activate(active);
      if (writable) await this.exclusive(() => this.copyIfDue()).catch((error: unknown) => this.sayHistory(error));
    } catch (error) {
      if (this.library?.getState().phase === 'loading') this.library.fail('No se puede usar la biblioteca de máquinas, porque el proyecto no se puede abrir. La máquina en uso sí funciona.');
      if (this.experiments?.getState().phase === 'loading') this.experiments.fail('No se pueden usar los experimentos, porque el proyecto no se puede abrir.');
      this.set({ phase: 'unavailable', tabs: [], active: null, error: `No se pueden guardar archivos en este navegador: ${message(error)}` });
    }
  }

  /** The files work without it. */
  private async startHistory(): Promise<void> {
    if (!this.history) return;
    try {
      const { undos, redos } = await this.history.start();
      this.undos = undos;
      this.redos = redos;
      this.showUndo();
    } catch (error) {
      this.sayHistory(error);
    }
  }

  private sayHistory(error: unknown): void {
    if (this.saidHistory) return;
    this.saidHistory = true;
    this.session.addNotice(`No se puede guardar el historial de los archivos: ${message(error)}. Los archivos sí se guardan, pero no podrás recuperar versiones anteriores después de recargar.`);
  }

  /** The whole project, once a day. */
  private async copyIfDue(): Promise<void> {
    if (!this.history?.isReady || this.state.entries.length === 0) return;
    const last = this.history.getState().entries.find(({ kind }) => kind === 'copy');
    if (last && Math.abs(Date.now() - last.date) < COPY_MS) return;
    // Reading everything again each time would not help.
    if (Math.abs(Date.now() - this.copyTried) < RETRY_MS) return;
    this.copyTried = Date.now();
    await this.history.add('copy', this.state.name, await this.required().contents());
  }

  /** What a file was, before writing in it. */
  private async keepVersion(path: string, data: Uint8Array): Promise<void> {
    if (!this.history?.isReady || Math.abs(Date.now() - (this.kept.get(path) ?? 0)) < VERSION_MS) return;
    const old = await this.required().read(path).catch(() => null);
    if (old && sameBytes(old, data)) return;
    // Also if it fails: it is not tried again with each letter.
    this.kept.set(path, Date.now());
    if (old && old.length > 0) await this.history.add('edit', 'la edición', { directories: [], files: [{ path, data: old }] });
  }

  private async write(path: string, data: Uint8Array): Promise<void> {
    await this.keepVersion(path, data).catch((error: unknown) => this.sayHistory(error));
    await this.required().write(path, data);
  }

  /** Text of a version, or null if it is not text. */
  async readVersion(file: FileRef): Promise<string | null> {
    return decode(await this.history!.read(file));
  }

  /** Text of a file as it is now, or null if there is none. */
  async currentText(path: string): Promise<string | null> {
    return this.texts.get(path) ?? this.required().read(path).then(decode, () => null);
  }

  /** Brings back a version, with another name if a folder or another file has
   * its place. What there is now can be recovered too. */
  recoverFile(file: FileRef): Promise<boolean> {
    return this.replacing(`la recuperación de ${file.path}`, async (log) => {
      const data = await this.history!.read(file);
      const contents = await this.required().contents();
      const directories: string[] = [];
      for (let parent = parentOf(file.path); parent; parent = parentOf(parent)) directories.push(parent);
      const now = contents.files.find(({ path }) => path === file.path);
      const { renamed, ...result } = revert(contents, {
        contents: { directories, files: [{ path: file.path, data }] },
        touched: new Set(now && [now.path]),
        left: new Map(now && [[now.path, fingerprint(now.data)]]),
      });
      await this.replaceAll(result, log);
      this.sayRenamed(renamed);
    }).then((done) => done !== null);
  }

  /** The whole project as it was in a copy. */
  restoreCopy({ title, files, directories }: HistoryEntry): Promise<boolean> {
    return this.replacing(`la restauración de una copia de «${title}»`, async (log) => {
      const contents: ProjectContents = { directories, files: [] };
      for (const file of files) contents.files.push({ path: file.path, data: await this.history!.read(file) });
      await this.replaceAll(contents, log);
    }).then((done) => done !== null);
  }

  private async replaceAll(contents: ProjectContents, log: (after: ProjectContents) => Promise<void>): Promise<void> {
    const total = contents.files.reduce((sum, { data }) => sum + data.length, 0);
    if (total > LIMITS.total || contents.files.length + contents.directories.length > LIMITS.entries) throw new Error('El proyecto sería demasiado grande');
    await log(contents);
    await this.required().replaceAll(contents);
  }

  /** Text of an open file. */
  textOf(path: string): string {
    return this.texts.get(path) ?? '';
  }

  /** Whether it can be written: over a text that is not known, it would be lost. */
  isEditable(path: string): boolean {
    return this.state.phase === 'ready' && this.texts.has(path);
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
    if (active === path) await this.activate(rest[Math.min(index, rest.length - 1)] ?? null);
    // Another kind of file does not replace the program: it goes on with no tab.
    if (this.state.active !== path && this.session.getState().file === path) await this.session.closeDocument();
    // It may have been written while the next one was being read.
    if (this.state.unsaved.includes(path)) await this.save();
    // The next one could not be read, or this one is wanted again.
    if (this.state.active === path || this.state.unsaved.includes(path)) return;
    this.set({ tabs: this.state.tabs.filter((tab) => tab !== path) });
    this.texts.delete(path);
    this.remember();
  }

  /** New text for an open file. It is stored a moment later. */
  edit(path: string, text: string): void {
    if (this.state.phase !== 'ready' || this.texts.get(path) === text) return;
    this.texts.set(path, text);
    const { unsaved } = this.state;
    if (!unsaved.includes(path)) this.set({ unsaved: [...unsaved, path] });
    this.saveSoon();
  }

  private saveSoon(): void {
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
      const problems = new Set<string>();
      for (let path of pending) {
        const text = this.texts.get(path);
        if (text === undefined) {
          // There is nothing to store.
          this.set({ unsaved: this.state.unsaved.filter((item) => item !== path) });
          continue;
        }
        try {
          const data = encode(text);
          if (data.length > MAX_TEXT) throw new Error(`${path} supera 1 MiB`);
          this.checkSpace(data.length, 0, path);
          if (this.fresh.has(path)) path = await this.storeFresh(path, data);
          else await this.write(path, data);
        } catch (error) {
          // The others can still be saved.
          problems.add(message(error));
          continue;
        }
        // It may have changed while it was being stored.
        if (this.texts.get(path) === text) this.set({ unsaved: this.state.unsaved.filter((item) => item !== path) });
      }
      await this.refresh();
      await this.copyIfDue().catch((error: unknown) => this.sayHistory(error));
      if (problems.size > 0) throw new Error([...problems].join('. '));
    });
  }

  /** Returns the name with which it has been stored. */
  private async storeFresh(path: string, data: Uint8Array): Promise<string> {
    for (let n = 1; ; n++) {
      const to = n === 1 ? path : marked(path, ` ${n}`, false);
      try {
        await this.required().create(to, data);
      } catch (error) {
        if (error instanceof VfsError && error.code === 'exists') continue;
        throw error;
      }
      this.fresh.delete(path);
      if (to === path) return path;
      const moved = (item: string) => (item === path ? to : item);
      this.texts.set(to, this.texts.get(path)!);
      this.texts.delete(path);
      const { tabs, active, unsaved } = this.state;
      this.opening = true;
      if (this.session.getState().file === path) this.session.renameDocument(to);
      this.opening = false;
      this.set({ tabs: tabs.map(moved), active: active && moved(active), unsaved: unsaved.map(moved) });
      this.session.addNotice(`«${path}» ya existía: lo que escribías está en «${to}».`);
      return to;
    }
  }

  create(path: string, text = ''): Promise<boolean> {
    return this.changing(async () => {
      // The list may be old, if it could not be read after something.
      await this.refresh();
      this.checkSpace(encode(text).length, 1);
      if (this.state.entries.some((entry) => keyOf(entry.path) === keyOf(path))) throw new Error(`Ya existe: ${path}`);
      await this.required().create(path, encode(text));
      // Otherwise, the browser may delete everything when it runs out of room.
      if (!this.askedToPersist && typeof navigator !== 'undefined') void navigator.storage?.persist?.().catch(() => undefined);
      this.askedToPersist = true;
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
      for (const path of this.kept.keys()) if (isWithin(path, from)) this.kept.delete(path);
      if (this.history?.isReady) await this.history.rename(from, to).catch((error: unknown) => this.sayHistory(error));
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
    return this.replacing(`el borrado de ${path}`, async (log) => {
      const { files } = await this.required().contents();
      await log({ directories: [], files: files.filter((file) => !isWithin(file.path, path)) });
      await this.required().remove(path);
    }, { removed: path }).then((done) => {
      // There may be room now for what could not be stored.
      if (done && this.state.unsaved.length > 0) this.saveSoon();
      return done !== null;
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
    await this.replacing('la sustitución en todo el proyecto', async (log) => {
      const pattern = literal(query, matchCase);
      const contents = await this.required().contents();
      const sizes = new Map(contents.files.map(({ path, data }) => [path, data]));
      for (const file of contents.files) {
        const text = decode(file.data);
        // Not as a pattern: `$1` must stay as it is.
        const result = text?.replace(pattern, () => replacement);
        if (result === undefined || result === text) continue;
        file.data = encode(result);
        changed++;
      }
      const total = contents.files.reduce((sum, { data }) => sum + data.length, 0);
      if (total > LIMITS.total || contents.files.some(({ path, data }) => data.length > MAX_TEXT && decode(sizes.get(path)!) !== null)) {
        changed = 0;
        throw new Error('El proyecto sería demasiado grande');
      }
      await log(contents);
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
    /** What the file does not have. */
    const missing: string[] = [];
    await this.save();
    // Not what is written from now on, which will be stored.
    const failed = this.state.error === null ? [] : this.state.unsaved;
    await this.attempt(async () => {
      const contents = await this.required().contents();
      // The copy has everything, also what the browser could not store.
      for (const path of this.state.unsaved) {
        const text = this.texts.get(path);
        if (text === undefined) continue;
        const data = encode(text);
        const file = contents.files.find((item) => item.path === path);
        if (file && !this.fresh.has(path)) {
          file.data = data;
          continue;
        }
        const taken = new Set([...contents.directories, ...contents.files.map((item) => item.path)].map(keyOf));
        let name = path;
        for (let n = 2; taken.has(keyOf(name)); n++) name = marked(path, ` ${n}`, false);
        contents.files.push({ path: name, data });
      }
      // Both at once: they can change while the files are being read.
      const { machine, machines } = this.machinesNow();
      const active = machines.find(({ identity }) => identity.id === machine.identity.id) ?? machines[0]!;
      const { name, project } = this.state;
      const experiments = this.experiments?.of(project) ?? [];
      const pack = (list: Experiment[]) => exportProject(contents, name, active, machines, list);
      try {
        archive = await pack(experiments);
      } catch (error) {
        // The files matter more. If they are the problem, it is said now.
        if (experiments.length === 0) throw error;
        archive = await pack([]);
        missing.push(`no lleva los experimentos (${message(error)}): puedes descargarlos en «Comparación»`);
      }
    });
    if (this.library?.getState().phase === 'unavailable') missing.push('solo lleva la máquina en uso: la biblioteca de máquinas no se puede leer');
    if (this.experiments?.getState().phase === 'unavailable') missing.push('no lleva los experimentos, porque no se pueden leer');
    if (failed.length > 0) missing.push(`${missing.length > 0 ? 'lleva todos los archivos' : 'está completo'}, pero el navegador no ha podido guardar ${failed.join(', ')}`);
    if (archive && missing.length > 0) this.set({ error: `El archivo exportado ${missing.join('. Además, ')}` });
    return archive;
  }

  /** Replaces the project with one already validated. Nothing of it is run. */
  adopt(project: ImportedProject): Promise<boolean> {
    return this.serial(() => this.replaceWith(project));
  }

  private async replaceWith({ name, machine, machines, experiments, notes, directories, files }: ImportedProject): Promise<boolean> {
    // Before touching anything: a project with a machine that is not possible
    // must not take the place of this one.
    let error: string | undefined;
    try {
      for (const { config, identity } of machines) {
        const problem = (await this.session.checkMachine(config, 0)).find(({ severity }) => severity === 'error');
        if (problem) error ??= machines.length === 1 ? `su máquina no es posible. ${problem.message}` : `su máquina «${identity.name}» no es posible. ${problem.message}`;
      }
    } catch (failure) {
      error = `no se ha podido comprobar su máquina. ${message(failure)}`;
    }
    if (error !== undefined) {
      this.set({ error: `El proyecto no se ha importado, porque ${error}` });
      return false;
    }
    const old = this.machinesNow();
    const before = await this.replacing(`la importación que sustituyó a «${this.state.name}»`, async (log) => {
      await this.session.pause();
      await log({ directories, files });
      await this.required().replaceAll({ directories, files });
      this.set({ name: name || 'Proyecto importado', project: crypto.randomUUID(), imported: true, tabs: [], active: null });
      this.breakpoints = {};
    }, { machines: old });
    if (!before) return false;
    await this.session.closeDocument();
    await this.setMachines(machine, machines);
    this.experiments?.adopt(this.state.project, experiments);
    await this.keepSteps();
    if (notes.length > 0) this.session.addNotice(notes.join(' '));
    const program = files.find(({ path }) => isaOf(path) === machine.config.isa) ?? files[0];
    if (program) await this.activate(program.path);
    return true;
  }

  /** Reverts what the last deletion, replacement or import changed, and nothing
   * else: an import also changed the machine. */
  undo(): Promise<void> {
    return this.serial(() => this.goTo('undos', 'redos'));
  }

  /** Does again what `undo` reverted. */
  redo(): Promise<void> {
    return this.serial(() => this.goTo('redos', 'undos'));
  }

  private sayRenamed(renamed: string[]): void {
    if (renamed.length > 0) this.session.addNotice(`Para no perder nada, hay archivos con otro nombre: ${renamed.slice(0, 3).join(', ')}${renamed.length > 3 ? '…' : ''}.`);
  }

  private serial<T>(action: () => Promise<T>): Promise<T> {
    const next = this.big.then(() => this.session.together(action));
    this.big = next.catch(() => undefined);
    return next;
  }

  private async goTo(from: 'undos' | 'redos', to: 'undos' | 'redos'): Promise<void> {
    const before = this[from].at(-1);
    if (!before) return;
    const old = this.machinesNow();
    const now = await this.replacing(before.title, async (log) => {
      const { renamed, ...contents } = revert(await this.required().contents(), before);
      await log(contents);
      await this.required().replaceAll(contents);
      this.sayRenamed(renamed);
      // Those stored before projects had an identifier have none.
      const { name, project = 'default', imported, breakpoints, touched } = before;
      const lines = (from: Record<string, number[]>, old: boolean) => Object.entries(from).filter(([path]) => touched.has(path) === old);
      this.breakpoints = Object.fromEntries([...lines(this.breakpoints, false), ...lines(breakpoints, true)]);
      this.set({ name, project, imported });
    }, { to, done: before, ...(before.machine && { machines: old }) });
    if (!now || !before.machine) return;
    await this.setMachines(before.machine, before.machines ?? [before.machine]);
    await this.keepSteps();
  }

  private machinesNow(): Required<Pick<Before, 'machine' | 'machines'>> {
    const { config, identity } = this.session.getState();
    const machine = { config, identity };
    return { machine, machines: this.library?.exported() ?? [machine] };
  }

  private async setMachines(machine: Machine, machines: Machine[]): Promise<void> {
    const apply = () => this.session.setMachine(machine);
    await (this.library ? this.library.replace(machines, apply) : apply());
  }

  setName(name: string): void {
    this.set({ name: cleanName(name).slice(0, MAX_SEGMENT) || this.state.name });
    this.remember();
  }

  dismissError(): void {
    this.set({ error: null });
  }

  /** Keeps a copy of what changes, does it and shows the result. Returns the
   * copy, or null if nothing has been done. `done` leaves the other list, and
   * `machines` are those that will also change. */
  private async replacing(title: string, action: (log: (after: ProjectContents) => Promise<void>) => Promise<void>, { to = 'new', done, removed, machines }: Change = {}): Promise<Before | null> {
    let before: Before | null = null;
    const change = async () => {
      try {
        await this.storeAll();
      } catch (error) {
        // Deleting another file may be what makes room.
        if (removed === undefined || this.state.unsaved.some((path) => isWithin(path, removed))) throw error;
      }
      const { name, project, imported } = this.state;
      const breakpoints = { ...this.breakpoints };
      const contents = await this.required().contents();
      // What it is going to delete or replace is kept before doing it.
      await action(async (after) => {
        const next = new Map(after.files.map(({ path, data }) => [path, data]));
        const files = contents.files.filter(({ path, data }) => !next.has(path) || !sameBytes(next.get(path)!, data));
        if (files.length === 0 || !this.history?.isReady) return;
        const word = { new: '', undos: 'rehacer ', redos: 'deshacer ' }[to];
        await this.history.add('action', word + title, { directories: contents.directories.filter((path) => !after.directories.includes(path)), files }).catch((error: unknown) => this.sayHistory(error));
      });
      // Already done: whatever fails from here on, it can be undone.
      const read = await this.required().contents().catch(() => null);
      const after = read ?? { directories: [], files: [] };
      const touched = changedPaths(contents, after);
      const old = { directories: contents.directories.filter((path) => touched.has(path)), files: contents.files.filter(({ path }) => touched.has(path)) };
      before = { title, contents: old, name, project, imported, breakpoints, touched, left: new Map(after.files.filter(({ path }) => touched.has(path)).map(({ path, data }) => [path, fingerprint(data)])), ...machines };
      // What it leaves is worth keeping, however little ago there was a version.
      for (const path of touched) this.kept.delete(path);
      if (to === 'new') this.redos = [];
      this.undos = this.undos.filter((item) => item !== done);
      this.redos = this.redos.filter((item) => item !== done);
      this.keep(to === 'redos' ? 'redos' : 'undos', before);
      // Now, as the page may close, and later with what was being written.
      await this.keepSteps();
      await this.reload(before, read, to === 'redos').finally(() => this.keepSteps());
    };
    await this.session.together(() => this.changing(change));
    return before;
  }

  /** What was written during an import or a replacement, in files that are now
   * others, goes to the copy: going back brings it too. */
  private keepTyped({ contents, touched }: Before): void {
    const kept = this.typed(touched).filter((path) => {
      const file = contents.files.find((item) => item.path === path);
      if (file) file.data = encode(this.texts.get(path)!);
      return file;
    });
    if (kept.length > 0) this.session.addNotice(`Lo que escribías mientras tanto en ${kept.join(', ')} vuelve al pulsar «Deshacer».`);
  }

  private typed(touched: Set<string>): string[] {
    return this.state.unsaved.filter((path) => touched.has(path) && this.texts.has(path));
  }

  /** What was written while something was being undone becomes another file,
   * still to be stored: any new action empties what can be done again. */
  private putAside({ contents, touched }: Before, after: ProjectContents | null): string[] {
    const known = [...this.state.entries, ...contents.files, ...(after?.files ?? [])].map(({ path }) => path);
    const taken = new Set([...known, ...(after?.directories ?? []), ...this.texts.keys()].map(keyOf));
    const folders = new Set(['', ...(after?.directories ?? [])]);
    const word = after ? 'más reciente' : 'sin guardar'; // Not a name that may be there without being known.
    return this.typed(touched).map((path) => {
      for (let n = 1; ; n++) {
        const mark = ` (${word}${n > 1 ? ` ${n}` : ''})`;
        let name = marked(path, mark, false);
        if (!folders.has(parentOf(name))) name = marked(path.slice(path.lastIndexOf('/') + 1), mark, false);
        if (taken.has(keyOf(name))) continue;
        taken.add(keyOf(name));
        this.texts.set(name, this.texts.get(path)!);
        this.fresh.add(name);
        return name;
      }
    });
  }

  private keep(list: 'undos' | 'redos', before: Before): void {
    const all = [...this[list], before];
    const size = ({ contents }: Before) => contents.files.reduce((sum, { data }) => sum + data.length, 0);
    const kept = all.slice(-MAX_UNDO);
    while (kept.length > 1 && kept.slice(0, -1).reduce((sum, item) => sum + size(item), 0) > MAX_UNDO_BYTES) kept.shift();
    if (kept.length < all.length) this.session.addNotice('Los pasos más antiguos ya no se pueden deshacer.');
    this[list] = kept;
    this.showUndo();
  }

  /** To be able to go back after closing the page. */
  private async keepSteps(): Promise<void> {
    if (this.history?.isReady) await this.history.setSteps(this.undos, this.redos).catch((error: unknown) => this.sayHistory(error));
  }

  private showUndo(): void {
    this.set({ undoable: this.undos.at(-1)?.title ?? null, redoable: this.redos.at(-1)?.title ?? null });
  }

  /** Some files have changed: if they are open, they are read again. `after` is
   * what there is now, or null if it could not be read. */
  private async reload(before: Before, after: ProjectContents | null, isUndo: boolean): Promise<void> {
    const { touched } = before;
    let failure: unknown;
    await this.refresh().catch((error: unknown) => (failure = error));
    // From here to the end of the change nothing is waited for: an editor never
    // sees a file without its text, and nothing can be written in between.
    const aside = isUndo ? this.putAside(before, after) : [];
    if (!isUndo) this.keepTyped(before);
    if (aside.length > 0) this.session.addNotice(`Lo que escribías mientras tanto está en ${aside.map((name) => `«${name}»`).join(', ')}.`);
    for (const path of touched) this.texts.delete(path);
    const { active, entries, tabs, revision, unsaved } = this.state;
    const data = after?.files.find(({ path }) => path === active)?.data;
    const text = data && decode(data);
    if (active !== null && touched.has(active) && typeof text === 'string') this.texts.set(active, text);
    const next = active !== null && this.texts.has(active) ? active : null;
    const pending = [...unsaved.filter((path) => !touched.has(path)), ...aside];
    const exists = (path: string) => pending.includes(path) || entries.some((entry) => entry.type === 'file' && entry.path === path);
    this.set({ tabs: [...tabs, ...aside].filter(exists), active: next, unsaved: pending, revision: revision + 1 });
    if (aside.length > 0) this.saveSoon();
    if (this.session.getState().file !== null) await this.session.closeDocument();
    await this.activate(next);
    if (failure !== undefined) throw failure;
  }

  private async refresh(): Promise<void> {
    this.set({ entries: await this.required().list() });
  }

  private async allTexts(): Promise<{ path: string; text: string }[]> {
    const found = [];
    for (const { path, data } of (await this.required().contents()).files) {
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
  private checkSpace(size: number, entries: number, replaced?: string): void {
    // What does not grow can always be stored.
    if (this.state.entries.some((entry) => entry.path === replaced && entry.size >= size)) return;
    const total = this.state.entries.reduce((sum, entry) => (entry.path === replaced ? sum : sum + entry.size), size);
    if (size > LIMITS.file || total > LIMITS.total) throw new Error('El proyecto sería demasiado grande');
    if (entries > 0 && this.state.entries.length + entries > LIMITS.entries) throw new Error('El proyecto tiene demasiados archivos');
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
    const { name, project, tabs, active, imported } = this.state;
    try {
      this.storage?.setItem(KEY, JSON.stringify({ name, project, tabs, active, imported, breakpoints: this.breakpoints } satisfies Saved));
    } catch {
      // Which files were open is not essential.
    }
  }

  private set(change: Partial<WorkspaceState>): void {
    this.state = { ...this.state, ...change };
    if (change.project !== undefined) {
      // At once: if the page closes now, the files are already of this one.
      this.remember();
      this.experiments?.follow(change.project);
    }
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
