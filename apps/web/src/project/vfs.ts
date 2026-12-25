import { keyOf, parentOf, pathError } from './paths';

export interface Entry {
  path: string;
  type: 'file' | 'dir';
  size: number;
  modified: number;
}

export interface ProjectContents {
  directories: string[];
  files: { path: string; data: Uint8Array }[];
}

export interface VirtualFileSystem {
  list(): Promise<Entry[]>;
  read(path: string): Promise<Uint8Array>;
  /** Everything at one moment, to export it or to be able to go back. */
  contents(): Promise<ProjectContents>;
  /** Creates a file. It never overwrites. */
  create(path: string, data: Uint8Array): Promise<void>;
  /** Creates or overwrites a file. The parent directory must exist. */
  write(path: string, data: Uint8Array): Promise<void>;
  mkdir(path: string): Promise<void>;
  /** Moves a file or a directory with its contents. Never overwrites. */
  rename(from: string, to: string): Promise<void>;
  /** Deletes a file or a directory with its contents. */
  remove(path: string): Promise<void>;
  /** Replaces the whole tree atomically: on error, nothing changes. */
  replaceAll(contents: ProjectContents): Promise<void>;
}

export class VfsError extends Error {
  constructor(
    readonly code: 'invalid' | 'not-found' | 'exists' | 'not-a-file' | 'not-a-directory',
    message: string,
  ) {
    super(message);
    this.name = 'VfsError';
  }
}

export interface Node {
  path: string;
  type: 'file' | 'dir';
  data: Uint8Array;
  modified: number;
}

/** Changes made inside one atomic transaction. */
export interface Tx {
  all(): Promise<Node[]>;
  put(node: Node): void;
  delete(path: string): void;
}

const EMPTY = new Uint8Array();

/** File system rules. Subclasses only provide atomic storage. */
export abstract class BaseVfs implements VirtualFileSystem {
  protected abstract transaction<T>(write: boolean, body: (tx: Tx) => Promise<T>): Promise<T>;

  list(): Promise<Entry[]> {
    return this.transaction(false, async (tx) =>
      (await tx.all())
        .map(({ path, type, data, modified }) => ({ path, type, size: data.length, modified }))
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    );
  }

  read(path: string): Promise<Uint8Array> {
    return this.transaction(false, async (tx) => {
      const node = find(await tx.all(), path);
      if (node.type !== 'file') throw new VfsError('not-a-file', `No es un archivo: ${path}`);
      return node.data.slice();
    });
  }

  contents(): Promise<ProjectContents> {
    // One transaction: reading each file apart would read all of them each time.
    return this.transaction(false, async (tx) => {
      const nodes = (await tx.all()).sort((a, b) => (a.path < b.path ? -1 : 1));
      return {
        directories: nodes.filter(({ type }) => type === 'dir').map(({ path }) => path),
        files: nodes.filter(({ type }) => type === 'file').map(({ path, data }) => ({ path, data: data.slice() })),
      };
    });
  }

  write(path: string, data: Uint8Array): Promise<void> {
    const copy = data.slice();
    return this.transaction(true, async (tx) => {
      const nodes = await tx.all();
      const old = nodes.find((n) => n.path === path);
      if (old?.type === 'dir') throw new VfsError('not-a-file', `No es un archivo: ${path}`);
      if (!old) checkNew(nodes, path);
      tx.put({ path, type: 'file', data: copy, modified: Date.now() });
    });
  }

  create(path: string, data: Uint8Array): Promise<void> {
    const copy = data.slice();
    return this.transaction(true, async (tx) => {
      checkNew(await tx.all(), path);
      tx.put({ path, type: 'file', data: copy, modified: Date.now() });
    });
  }

  mkdir(path: string): Promise<void> {
    return this.transaction(true, async (tx) => {
      checkNew(await tx.all(), path);
      tx.put({ path, type: 'dir', data: EMPTY, modified: Date.now() });
    });
  }

  rename(from: string, to: string): Promise<void> {
    return this.transaction(true, async (tx) => {
      const nodes = await tx.all();
      find(nodes, from);
      if (to === from) return;
      if (to.startsWith(`${from}/`)) {
        throw new VfsError('invalid', 'No se puede mover una carpeta dentro de sí misma');
      }
      const moved = nodes.filter((n) => isWithin(n.path, from));
      // The source is excluded so that a change of case only is allowed.
      checkNew(
        nodes.filter((n) => !isWithin(n.path, from)),
        to,
      );
      for (const n of moved) {
        const path = to + n.path.slice(from.length);
        const error = pathError(path);
        if (error) throw new VfsError('invalid', `${path}: ${error}`);
        tx.delete(n.path);
        tx.put({ ...n, path });
      }
    });
  }

  remove(path: string): Promise<void> {
    return this.transaction(true, async (tx) => {
      const nodes = await tx.all();
      find(nodes, path);
      for (const n of nodes) if (isWithin(n.path, path)) tx.delete(n.path);
    });
  }

  replaceAll({ directories, files }: ProjectContents): Promise<void> {
    return this.transaction(true, async (tx) => {
      const old = await tx.all();
      // A name that an earlier version accepted can stay.
      const known = new Set(old.map((n) => n.path));
      for (const n of old) tx.delete(n.path);
      const added = new Set<string>();
      const keys = new Set<string>();
      const folders = new Set(['']);
      const add = (node: Node): void => {
        const { path } = node;
        const error = known.has(path) ? null : pathError(path);
        if (error) throw new VfsError('invalid', `${path}: ${error}`);
        if (added.has(path) || (keys.has(keyOf(path)) && !known.has(path))) throw new VfsError('exists', `Ya existe: ${path}`);
        if (!folders.has(parentOf(path))) throw new VfsError('not-a-directory', `No existe la carpeta: ${parentOf(path)}`);
        added.add(path);
        keys.add(keyOf(path));
        if (node.type === 'dir') folders.add(path);
        tx.put(node);
      };
      const modified = Date.now();
      // Parents sort before their children.
      for (const path of [...directories].sort()) add({ path, type: 'dir', data: EMPTY, modified });
      for (const f of files) add({ path: f.path, type: 'file', data: f.data.slice(), modified });
    });
  }
}

export const isWithin = (path: string, root: string): boolean =>
  path === root || path.startsWith(`${root}/`);

function find(nodes: Node[], path: string): Node {
  const node = nodes.find((n) => n.path === path);
  if (!node) throw new VfsError('not-found', `No existe: ${path}`);
  return node;
}

function checkNew(nodes: Node[], path: string): void {
  const error = pathError(path);
  if (error) throw new VfsError('invalid', `${path}: ${error}`);
  const key = keyOf(path);
  if (nodes.some((n) => keyOf(n.path) === key)) throw new VfsError('exists', `Ya existe: ${path}`);
  const parent = parentOf(path);
  if (parent && !nodes.some((n) => n.path === parent && n.type === 'dir')) {
    throw new VfsError('not-a-directory', `No existe la carpeta: ${parent}`);
  }
}
