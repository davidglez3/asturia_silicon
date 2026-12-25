import { useSyncExternalStore } from 'react';
import { readDocument, toDocument, type Machine, type MachineDocument } from '../simulator/machine';
import type { HistoryStore } from './history-db';
import { sha256 } from './hash';
import { isWithin, type ProjectContents } from './vfs';
import { isFull } from './vfs-room';

/** A file as it was. Its contents are apart. */
export interface FileRef {
  path: string;
  hash: string;
  size: number;
}

export interface HistoryEntry {
  id: string;
  date: number;
  /** `edit`: a file before writing in it. `action`: what an action deleted or
   * replaced. `copy`: the whole project. */
  kind: 'edit' | 'action' | 'copy';
  title: string;
  files: FileRef[];
  directories: string[];
}

/** The project before an action, and the paths that the action changed. */
export interface Before {
  /** Of the action, for the user. */
  title: string;
  /** Only the touched paths. */
  contents: ProjectContents;
  name: string;
  /** Identifier of the project. */
  project: string;
  imported: boolean;
  breakpoints: Record<string, number[]>;
  touched: Set<string>;
  /** The touched files as the action left them. */
  left: Map<string, string>;
  /** Only if the action changed it. */
  machine?: Machine;
  /** All of them, with the one in use. */
  machines?: Machine[];
}

interface Step extends Pick<Before, 'title' | 'name' | 'project' | 'imported' | 'breakpoints'> {
  directories: string[];
  files: FileRef[];
  touched: string[];
  left: [string, string][];
  machine: MachineDocument | null;
  machines: MachineDocument[] | null;
}

interface Index {
  version: 1;
  entries: HistoryEntry[];
  undos: Step[];
  redos: Step[];
}

export interface HistoryState {
  phase: 'loading' | 'ready' | 'unavailable';
  /** The last one first. */
  entries: HistoryEntry[];
}

export const LIMITS = { entries: 500, copies: 7, bytes: 64 * 1024 * 1024 };
const EMPTY: Index = { version: 1, entries: [], undos: [], redos: [] };

const refsOf = ({ entries, undos, redos }: Index): FileRef[] => [...entries, ...undos, ...redos].flatMap(({ files }) => files);

const isText = (value: unknown) => typeof value === 'string';
const isListOf = (value: unknown, test: (item: never) => boolean) => Array.isArray(value) && value.every((item) => item !== null && test(item as never));
const hasFiles = ({ files, directories }: Partial<HistoryEntry>) =>
  isListOf(files, ({ path, hash, size }: Partial<FileRef>) => isText(path) && isText(hash) && Number.isFinite(size)) && isListOf(directories, isText);

/** Half understood, it would be stored again without the rest. */
const isIndex = ({ entries, undos, redos }: Partial<Index>) =>
  isListOf(entries, (entry: HistoryEntry) => isText(entry.id) && Number.isFinite(entry.date) && isText(entry.title) && ['edit', 'action', 'copy'].includes(entry.kind) && hasFiles(entry)) &&
  [undos, redos].every((steps) => isListOf(steps, (step: Step) => isText(step.title) && hasFiles(step)));

/** What fits, without the oldest. The last one always stays. */
function fitting(entries: HistoryEntry[], bytes: number): HistoryEntry[] {
  const known = new Set<string>();
  const counts = { copy: 0, other: 0 };
  let total = 0;
  return entries.filter(({ kind, files }, index) => {
    const isCopy = kind === 'copy';
    if (isCopy ? counts.copy >= LIMITS.copies : counts.other >= LIMITS.entries) return false;
    const added = new Map(files.filter(({ hash }) => !known.has(hash)).map(({ hash, size }) => [hash, size]));
    const size = [...added.values()].reduce((sum, item) => sum + item, 0);
    if (index > 0 && total + size > bytes) return false;
    total += size;
    for (const hash of added.keys()) known.add(hash);
    counts[isCopy ? 'copy' : 'other']++;
    return true;
  });
}

function readSteps(steps: Step[], blobs: Map<string, Uint8Array>): Before[] {
  return steps.flatMap(({ files, directories, touched, left, machine, machines, ...rest }): Before[] => {
    try {
      const contents: ProjectContents = { directories, files: files.map(({ path, hash }) => ({ path, data: blobs.get(hash)! })) };
      // Without all of it, it cannot be undone. The others are still good.
      if (contents.files.some(({ data }) => !data)) return [];
      return [{
        ...rest, contents,
        touched: new Set(touched),
        left: new Map(left),
        ...(machine && { machine: readDocument(machine) }),
        ...(machines && { machines: machines.map(readDocument) }),
      }];
    } catch {
      return [];
    }
  });
}

/** What the files were. It is written before they change, so closing the page
 * in the middle of something loses nothing. */
export class History {
  private state: HistoryState = { phase: 'loading', entries: [] };
  private readonly listeners = new Set<() => void>();
  private store: HistoryStore | null = null;
  private index = EMPTY;
  /** So that nothing is read or hashed twice. */
  private readonly hashes = new WeakMap<Uint8Array, string>();
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private readonly open: () => Promise<HistoryStore>) {}

  readonly getState = (): HistoryState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** What could be undone and done again when the page was closed. */
  async start(): Promise<{ undos: Before[]; redos: Before[] }> {
    try {
      this.store = await this.open();
      const saved = (await this.store.read()) as Index | undefined;
      // What could not be read is left as it is.
      if (saved && saved.version !== 1) throw new Error('es de una versión más nueva de la aplicación');
      if (saved && !isIndex(saved)) throw new Error('está dañado');
      const index = saved ?? EMPTY;
      // All at once: one by one, a large project would take seconds to open.
      const blobs = await this.store.blobs([...new Set(refsOf({ ...index, entries: [] }).map(({ hash }) => hash))]);
      for (const [hash, data] of blobs) this.hashes.set(data, hash);
      const steps = { undos: readSteps(index.undos, blobs), redos: readSteps(index.redos, blobs) };
      this.set(index);
      return steps;
    } catch (error) {
      this.state = { phase: 'unavailable', entries: [] };
      this.listeners.forEach((listener) => listener());
      throw error;
    }
  }

  get isReady(): boolean {
    return this.state.phase === 'ready';
  }

  add(kind: HistoryEntry['kind'], title: string, { files, directories }: ProjectContents): Promise<void> {
    return this.exclusive(async () => {
      const [refs, blobs] = await this.refs(files);
      const entry: HistoryEntry = { id: crypto.randomUUID(), date: Date.now(), kind, title, files: refs, directories };
      const last = this.index.entries.find((item) => item.kind === 'copy');
      const content = (list: FileRef[]) => list.map(({ path, hash }) => `${hash} ${path}`).join('\n');
      // A copy like the last one only says that it is still good.
      const rest = kind === 'copy' && last && content(last.files) === content(refs) ? this.index.entries.filter((item) => item !== last) : this.index.entries;
      const change = (bytes: number) => this.commit({ ...this.index, entries: fitting([entry, ...rest], bytes) }, blobs);
      try {
        await change(LIMITS.bytes);
      } catch (error) {
        if (!isFull(error)) throw error;
        // Without the older half.
        await change(this.size() / 2);
      }
    });
  }

  /** What can be undone, to be there after closing the page. */
  setSteps(undos: Before[], redos: Before[]): Promise<void> {
    return this.exclusive(async () => {
      const blobs = new Map<string, Uint8Array>();
      const write = async (list: Before[]) => {
        const steps: Step[] = [];
        for (const { contents, touched, left, machine, machines, title, name, project, imported, breakpoints } of list) {
          const [files, data] = await this.refs(contents.files);
          data.forEach((value, hash) => blobs.set(hash, value));
          steps.push({
            title, name, project, imported, breakpoints, files,
            directories: contents.directories,
            touched: [...touched],
            left: [...left],
            machine: machine ? toDocument(machine) : null,
            machines: machines?.map(toDocument) ?? null,
          });
        }
        return steps;
      };
      await this.commit({ ...this.index, undos: await write(undos), redos: await write(redos) }, blobs);
    });
  }

  /** Files and folders that have another name go on with their history. The
   * copies stay as they were: the names of a whole project fit together. */
  rename(from: string, to: string): Promise<void> {
    return this.exclusive(async () => {
      const isMoved = ({ kind, files }: HistoryEntry) => kind !== 'copy' && files.some(({ path }) => isWithin(path, from));
      if (!this.index.entries.some(isMoved)) return;
      const moved = (path: string) => (isWithin(path, from) ? to + path.slice(from.length) : path);
      const entries = this.index.entries.map((entry) => (isMoved(entry) ? { ...entry, files: entry.files.map((file) => ({ ...file, path: moved(file.path) })), directories: entry.directories.map(moved) } : entry));
      await this.commit({ ...this.index, entries }, new Map());
    });
  }

  /** Leaves room for the files, which matter more: first without the oldest,
   * then without any, and then without what can be undone, which is still in
   * the page. False when there is nothing left. */
  makeRoom(): Promise<boolean> {
    return this.exclusive(async () => {
      const { entries, undos, redos } = this.index;
      if (!this.isReady || entries.length + undos.length + redos.length === 0) return false;
      if (entries.length === 0) await this.commit(EMPTY, new Map());
      else {
        const rest = fitting(entries, this.size() / 2);
        await this.commit({ ...this.index, entries: rest.length < entries.length ? rest : [] }, new Map());
      }
      return true;
    });
  }

  /** Deletes for good all but what can be undone. */
  empty(): Promise<void> {
    return this.exclusive(() => this.commit({ ...this.index, entries: [] }, new Map()));
  }

  async read({ hash, path }: FileRef): Promise<Uint8Array> {
    const data = await this.store?.blob(hash);
    if (!data) throw new Error(`No se encuentra el contenido de ${path}`);
    this.hashes.set(data, hash);
    return data;
  }

  private size(): number {
    return [...new Map(refsOf({ ...this.index, undos: [], redos: [] }).map(({ hash, size }) => [hash, size])).values()].reduce((sum, item) => sum + item, 0);
  }

  private async refs(files: ProjectContents['files']): Promise<[FileRef[], Map<string, Uint8Array>]> {
    const blobs = new Map<string, Uint8Array>();
    const refs: FileRef[] = [];
    for (const { path, data } of files) {
      const hash = this.hashes.get(data) ?? (await sha256(data));
      this.hashes.set(data, hash);
      blobs.set(hash, data);
      refs.push({ path, hash, size: data.length });
    }
    return [refs, blobs];
  }

  private async commit(index: Index, blobs: Map<string, Uint8Array>): Promise<void> {
    if (!this.store || !this.isReady) throw new Error('El historial no está disponible');
    const known = new Set(refsOf(this.index).map(({ hash }) => hash));
    const wanted = new Set(refsOf(index).map(({ hash }) => hash));
    const added = new Map([...blobs].filter(([hash]) => !known.has(hash)));
    await this.store.commit(index, added, [...known].filter((hash) => !wanted.has(hash)));
    this.set(index);
  }

  private exclusive<T>(action: () => Promise<T>): Promise<T> {
    const next = this.turn.then(action);
    this.turn = next.catch(() => undefined);
    return next;
  }

  private set(index: Index): void {
    this.index = index;
    this.state = { phase: 'ready', entries: index.entries };
    for (const listener of this.listeners) listener();
  }
}

export function useHistory<T>(history: History, select: (state: HistoryState) => T): T {
  return useSyncExternalStore(history.subscribe, () => select(history.getState()));
}
