import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diff } from '../../../src/project/diff';
import { History, LIMITS } from '../../../src/project/history';
import { openHistory, type HistoryStore } from '../../../src/project/history-db';
import { Library } from '../../../src/project/library';
import { exportProject, readProject } from '../../../src/project/project-zip';
import { MemoryVfs } from '../../../src/project/vfs-memory';
import { Workspace } from '../../../src/project/workspace';
import { INITIAL, newIdentity } from '../../../src/simulator/machine';
import { Session } from '../../../src/simulator/session';
import { LocalWorker } from '../local-worker';

const quota = () => Object.assign(new Error('Sin espacio'), { name: 'QuotaExceededError' });

/** What is read is always a copy, and a commit is all or nothing. */
class MemoryStore implements HistoryStore {
  index: string | undefined;
  contents = new Map<string, Uint8Array>();
  room = Infinity;
  broken = false;
  tries = 0;
  async read() {
    return this.index === undefined ? undefined : (JSON.parse(this.index) as unknown);
  }
  async blob(hash: string) {
    return this.contents.get(hash)?.slice();
  }
  async blobs(hashes: string[]) {
    return new Map(hashes.flatMap((hash) => (this.contents.has(hash) ? [[hash, this.contents.get(hash)!.slice()] as const] : [])));
  }
  async commit(index: object, added: Map<string, Uint8Array>, removed: string[]) {
    this.tries++;
    if (this.broken) throw new Error('roto');
    const blobs = new Map([...this.contents].filter(([hash]) => !removed.includes(hash)));
    for (const [hash, data] of added) blobs.set(hash, data.slice());
    if ([...blobs.values()].reduce((sum, { length }) => sum + length, 0) > this.room) throw quota();
    this.contents = blobs;
    this.index = JSON.stringify(index);
  }
}

let values: Map<string, string>;
let store: MemoryStore;
let fs: MemoryVfs;
let session: Session;
let history: History;
let library: Library;
let workspace: Workspace;
let machines: unknown;

/** Opens the page, again if there was one. */
async function start(writable = true) {
  session?.dispose();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
  session = new Session(() => new LocalWorker(), storage);
  await session.start();
  history = new History(async () => store);
  library = new Library(session, async () => ({ read: async () => structuredClone(machines), write: async (value) => void (machines = structuredClone(value)) }));
  workspace = new Workspace(session, async () => ({ fs, writable }), storage, library, history);
  await workspace.start();
}

beforeEach(async () => {
  values = new Map();
  machines = undefined;
  store = new MemoryStore();
  fs = new MemoryVfs();
  await start();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  session.dispose();
});

const text = async (path: string) => new TextDecoder().decode(await fs.read(path));
const paths = async () => (await fs.list()).map(({ path }) => path);
const versions = (path: string) => history.getState().entries.flatMap((entry) => entry.files.filter((file) => file.path === path && entry.kind !== 'copy'));
const texts = (path: string) => Promise.all(versions(path).map((file) => workspace.readVersion(file)));
const write = async (path: string, value: string) => {
  if (workspace.getState().active !== path) await workspace.activate(path);
  workspace.edit(path, value);
  await workspace.save();
};
/** Each content that is referred to is there, and nothing else. */
function expectWhole() {
  const { entries, undos, redos } = JSON.parse(store.index!) as Record<string, { files: { hash: string }[] }[]>;
  const hashes = new Set([...entries!, ...undos!, ...redos!].flatMap(({ files }) => files.map(({ hash }) => hash)));
  expect([...store.contents.keys()].sort()).toEqual([...hashes].sort());
}

describe('History', () => {
  it('undoes and does again after coming back', async () => {
    await workspace.createFolder('c');
    await workspace.create('c/a.md', 'uno');
    await workspace.create('b.md', 'uno');
    await workspace.replaceEverywhere('uno', 'dos', true);
    await workspace.remove('c');
    await start();
    expect(workspace.getState().undoable).toBe('el borrado de c');
    await workspace.undo();
    await start();
    expect(workspace.getState()).toMatchObject({ undoable: 'la sustitución en todo el proyecto', redoable: 'el borrado de c' });
    // Something written since stays.
    await write('b.md', 'dos y más');
    await workspace.undo();
    expect(await text('c/a.md')).toBe('uno');
    expect(await text('b.md')).toBe('uno');
    expect(await text('b (más reciente).md')).toBe('dos y más');
    await start();
    await workspace.redo();
    expect(await text('c/a.md')).toBe('dos');
    expectWhole();
  });

  it('undoes an import after coming back, with its machines', async () => {
    await library.create('Otra');
    await workspace.create('mio.asm', 'HALT');
    session.setBreakpointLines([1]);
    const other = { config: { ...INITIAL, waitStates: 7 }, identity: newIdentity('Ajena') };
    await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'Ajeno', other)));
    await start();
    expect(session.getState().identity.name).toBe('Ajena');
    await workspace.undo();
    expect(await paths()).toEqual(['mio.asm']);
    expect(library.live().map(({ identity }) => identity.name)).toEqual(['Mi máquina', 'Otra']);
    expect(session.getState()).toMatchObject({ identity: { name: 'Mi máquina' }, config: { waitStates: INITIAL.waitStates } });
    await workspace.activate('mio.asm');
    expect(session.getState().breakpointLines).toEqual([1]);
    await start();
    await workspace.redo();
    expect(session.getState()).toMatchObject({ identity: { name: 'Ajena' }, config: { waitStates: 7 } });
    expect(library.live().map(({ identity }) => identity.name)).toEqual(['Ajena']);
  });

  it('can undo although the page closes just after the change', async () => {
    await workspace.create('a.md', 'uno');
    const { list } = fs;
    let saved = '';
    vi.spyOn(fs, 'list').mockImplementationOnce(async () => {
      saved = store.index!;
      return list.call(fs);
    });
    await workspace.remove('a.md');
    expect((JSON.parse(saved) as { undos: unknown[] }).undos).toHaveLength(1);
  });

  it('stores each content once', async () => {
    const commit = vi.spyOn(store, 'commit');
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'uno');
    for (let i = 0; i < 2; i++) {
      await workspace.remove('a.md');
      await workspace.undo();
    }
    expect(commit.mock.calls.reduce((sum, [, added]) => sum + added.size, 0)).toBe(1);
  });

  it('keeps what is going to change before it changes', async () => {
    await workspace.create('a.md', 'importante');
    const { index } = store;
    const seen: string[] = [];
    // The page closes when the files are about to change.
    for (const method of ['remove', 'replaceAll'] as const) {
      vi.spyOn(fs, method).mockImplementationOnce(async () => {
        seen.push(...((await texts('a.md')) as string[]));
        throw new Error('cerrada');
      });
    }
    await workspace.remove('a.md');
    await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'P')));
    expect(seen).toEqual(['importante', 'importante', 'importante']);
    expect(await text('a.md')).toBe('importante');
    expect(store.index).not.toBe(index);
  });

  it('recovers a deleted file after coming back, with its folder', async () => {
    await workspace.createFolder('c');
    await workspace.create('c/a.md', 'uno');
    await workspace.remove('c');
    await start();
    const [version] = versions('c/a.md');
    expect(await workspace.recoverFile(version!)).toBe(true);
    expect(await text('c/a.md')).toBe('uno');
    await workspace.undo();
    expect(await paths()).toEqual([]);
  });

  it('keeps versions of what is being written, one every five minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000_000_000 });
    await workspace.create('a.md', 'uno');
    for (const value of ['dos', 'tres']) await write('a.md', value);
    expect(await texts('a.md')).toEqual(['uno']);
    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    await write('a.md', 'cuatro');
    await write('a.md', 'cinco');
    expect(await texts('a.md')).toEqual(['tres', 'uno']);
    // Going back to one can be undone, and what there was is kept.
    await workspace.recoverFile(versions('a.md')[1]!);
    expect(await text('a.md')).toBe('uno');
    expect(workspace.textOf('a.md')).toBe('uno');
    expect((await texts('a.md'))[0]).toBe('cinco');
    await workspace.undo();
    expect(await text('a.md')).toBe('cinco');
    expectWhole();
  });

  it('follows a file that has another name', async () => {
    await workspace.createFolder('c');
    await workspace.create('c/a.md', 'uno');
    await write('c/a.md', 'dos');
    await workspace.rename('c', 'd');
    expect(await texts('d/a.md')).toEqual(['uno']);
    expect(versions('c/a.md')).toEqual([]);
  });

  it('copies the project once a day, and goes back to a copy', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000_000_000 });
    const copies = () => history.getState().entries.filter(({ kind }) => kind === 'copy');
    const day = 25 * 60 * 60 * 1000;
    await workspace.create('a.md', 'uno');
    await start();
    expect(copies()).toHaveLength(1);
    await write('a.md', 'dos');
    expect(copies()).toHaveLength(1);
    vi.setSystemTime(Date.now() + day);
    await start();
    expect(copies()).toHaveLength(2);
    // Nothing new: the last copy is still good.
    vi.setSystemTime(Date.now() + day);
    await start();
    expect(copies()).toHaveLength(2);
    await workspace.create('b.md', 'nuevo');
    expect(await workspace.restoreCopy(copies()[1]!)).toBe(true);
    expect([await paths(), await text('a.md')]).toEqual([['a.md'], 'uno']);
    await workspace.undo();
    expect([await paths(), await text('a.md')]).toEqual([['a.md', 'b.md'], 'dos']);
    for (let i = 0; i < 9; i++) {
      vi.setSystemTime(Date.now() + day);
      await write('a.md', `día ${i}`);
    }
    expect(copies()).toHaveLength(LIMITS.copies);
    expectWhole();
  });

  it('forgets the oldest when it has too much, never what can be undone', async () => {
    const big = (byte: number) => new Uint8Array(20 * 1024 * 1024).fill(byte);
    await workspace.create('a.md', 'uno');
    await workspace.remove('a.md');
    for (let i = 0; i < 4; i++) await history.add('action', `${i}`, { directories: [], files: [{ path: 'b', data: big(i) }] });
    expect(history.getState().entries.map(({ title }) => title)).toEqual(['3', '2', '1', 'el borrado de a.md'].slice(0, history.getState().entries.length));
    expect(history.getState().entries.some(({ title }) => title === '0')).toBe(false);
    expectWhole();
    await history.empty();
    expect(history.getState().entries).toEqual([]);
    await start();
    await workspace.undo();
    expect(await text('a.md')).toBe('uno');
  });

  it('makes room for the files, which matter more', async () => {
    await workspace.create('a.md', 'a');
    for (let i = 0; i < 4; i++) await history.add('action', `${i}`, { directories: [], files: [{ path: 'b', data: new Uint8Array(1000).fill(i) }] });
    store.room = 4100;
    // There is no room for one more: the older half goes.
    await history.add('action', 'más', { directories: [], files: [{ path: 'b', data: new Uint8Array(1000).fill(9) }] });
    expect(history.getState().entries.map(({ title }) => title)).toEqual(['más', '3']);
    const { write: original } = fs;
    vi.spyOn(fs, 'write').mockRejectedValueOnce(quota()).mockImplementation((...args) => original.apply(fs, args));
    await write('a.md', 'nuevo');
    expect(workspace.getState().error).toBeNull();
    expect(await text('a.md')).toBe('nuevo');
  });

  it('the files work without it, and it is said', async () => {
    await workspace.create('a.md', 'uno');
    store.broken = true;
    await write('a.md', 'dos');
    await workspace.remove('a.md');
    await workspace.undo();
    expect(await text('a.md')).toBe('dos');
    expect(session.getState().notice).toMatch(/No se puede guardar el historial/);
    expect(workspace.getState().error).toBeNull();
  });

  it('leaves what it cannot read as it is', async () => {
    for (const index of ['{"version":2,"entries":[],"undos":[],"redos":[]}', '{"version":1,"entries":3,"undos":[],"redos":[]}']) {
      store.index = index;
      await start();
      await workspace.create(`${crypto.randomUUID()}.md`, 'x');
      await workspace.remove((await paths())[0]!);
      expect(workspace.getState().undoable).toMatch(/borrado/);
      expect(store.index).toBe(index);
      expect(history.getState().phase).toBe('unavailable');
    }
  });

  it('a step whose contents are missing does not hide the others', async () => {
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'dos');
    await workspace.remove('a.md');
    await workspace.remove('b.md');
    store.contents.delete(versions('a.md')[0]!.hash);
    await start();
    await workspace.undo();
    expect(await paths()).toEqual(['b.md']);
    // This one could not be complete.
    expect(workspace.getState().undoable).toBeNull();
  });

  it('a window that only reads does not touch it', async () => {
    await workspace.create('a.md', 'uno');
    const { index } = store;
    await start(false);
    expect(store.index).toBe(index);
    expect(history.getState().phase).toBe('loading');
  });
});

describe('After the review', () => {
  const day = 25 * 60 * 60 * 1000;
  const copies = () => history.getState().entries.filter(({ kind }) => kind === 'copy');

  it('a copy can be restored whatever has been renamed since', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000_000_000 });
    await workspace.createFolder('c');
    await workspace.createFolder('e');
    for (const path of ['a.md', 'b.md', 'c/x.md', 'e/x.md']) await workspace.create(path, path);
    await start();
    await workspace.createFolder('n');
    await workspace.rename('a.md', 'n/a.md');
    await workspace.remove('b.md');
    await workspace.rename('n/a.md', 'b.md');
    await workspace.remove('e');
    await workspace.rename('c', 'e');
    expect(await workspace.restoreCopy(copies()[0]!)).toBe(true);
    expect(await paths()).toEqual(['a.md', 'b.md', 'c', 'c/x.md', 'e', 'e/x.md']);
    expect(await text('b.md')).toBe('b.md');
  });

  it('gives up all it has before a file does not fit', async () => {
    // The browser has one room for both.
    const room = 10_000;
    const used = async () => (await fs.contents()).files.reduce((sum, { data }) => sum + data.length, 0);
    const stored = () => [...store.contents.values()].reduce((sum, { length }) => sum + length, 0);
    const commit = store.commit.bind(store);
    vi.spyOn(store, 'commit').mockImplementation(async (index, added, removed) => {
      store.room = room - (await used());
      await commit(index, added, removed);
    });
    for (const method of ['create', 'write', 'replaceAll', 'mkdir'] as const) {
      const original = fs[method].bind(fs) as (...args: unknown[]) => Promise<void>;
      vi.spyOn(fs, method).mockImplementation(async (...args: unknown[]) => {
        const old = await fs.contents();
        await original(...args);
        if ((await used()) + stored() <= room) return;
        await MemoryVfs.prototype.replaceAll.call(fs, old);
        throw quota();
      });
    }
    await workspace.create('a.md', 'a'.repeat(4500));
    await workspace.remove('a.md');
    // Only in what can be undone.
    await history.empty();
    expect(stored()).toBe(4500);
    expect(await workspace.create('b.md', 'b'.repeat(9000))).toBe(true);
    expect(workspace.getState().error).toBeNull();
    expect(stored()).toBe(0);
    // In this page it can still be undone, if it fits.
    expect(workspace.getState().undoable).toBe('el borrado de a.md');
    await write('b.md', 'c'.repeat(3000));
    await workspace.undo();
    expect(await text('a.md')).toHaveLength(4500);
    await write('b.md', 'd'.repeat(5000));
    expect(await text('b.md')).toBe('d'.repeat(5000));
    // And when nothing is left, it is said.
    expect(await workspace.create('z.md', 'z'.repeat(9000))).toBe(false);
    expect(workspace.getState().error).toMatch(/Sin espacio/);
  });

  it('empty files do not keep it trying for ever', async () => {
    for (let i = 0; i < 3; i++) await history.add('action', `${i}`, { directories: [], files: [{ path: 'b', data: new Uint8Array() }] });
    vi.spyOn(fs, 'mkdir').mockRejectedValue(quota());
    expect(await workspace.createFolder('c')).toBe(false);
    expect(history.getState().entries).toEqual([]);
  });

  it('says once that it cannot be stored, and does not insist with each letter', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000_000_000 });
    await workspace.create('a.md', 'uno');
    store.broken = true;
    await write('a.md', 'dos');
    expect(session.getState().notice).toMatch(/No se puede guardar el historial/);
    session.dismissNotice();
    const { tries } = store;
    const contents = vi.spyOn(fs, 'contents');
    for (let i = 0; i < 10; i++) await write('a.md', `letra ${i}`);
    expect(session.getState().notice).toBeNull();
    expect(store.tries).toBe(tries);
    expect(contents).not.toHaveBeenCalled();
    // It is tried again after a while, without a word.
    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    await write('a.md', 'letra 9');
    await write('a.md', 'letra');
    expect(store.tries).toBeGreaterThan(tries);
    expect(session.getState().notice).toBeNull();
    // Later on, it may work.
    store.broken = false;
    vi.setSystemTime(Date.now() + day);
    await write('a.md', 'tres');
    expect(copies()).toHaveLength(1);
    expect(await texts('a.md')).toEqual(['letra']);
  });

  it('what is damaged inside is not used nor touched', async () => {
    const good = { id: 'a', date: 1, kind: 'edit', title: 't', files: [], directories: [] };
    for (const [entries, undos] of [[[null], []], [[{}], []], [[{ ...good, files: [null] }], []], [[{ ...good, kind: 'x' }], []], [[good], [{}]], [[good], [null]]]) {
      store.index = JSON.stringify({ version: 1, entries, undos, redos: [] });
      const { index } = store;
      await start();
      expect(history.getState().phase).toBe('unavailable');
      expect(session.getState().notice).toMatch(/está dañado/);
      await workspace.create(`${crypto.randomUUID()}.md`, 'x');
      expect(store.index).toBe(index);
    }
    store.index = JSON.stringify({ version: 1, entries: [good], undos: [], redos: [] });
    await start();
    expect(history.getState().phase).toBe('ready');
  });

  it('keeps what an action left, although a version is recent', async () => {
    await workspace.create('a.md', 'uno');
    await write('a.md', 'dos');
    await workspace.replaceEverywhere('dos', 'sustituido', true);
    await write('a.md', 'tres');
    expect(await texts('a.md')).toEqual(['sustituido', 'dos', 'uno']);
  });

  it('recovers with another name if something has its place', async () => {
    await workspace.createFolder('C');
    await workspace.create('C/x.md', 'dentro');
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'be');
    for (const path of ['a.md', 'b.md', 'C']) await workspace.remove(path);
    await workspace.create('A.md', 'otro');
    await workspace.createFolder('b.md');
    await workspace.create('c', 'archivo');
    for (const path of ['a.md', 'b.md', 'C/x.md']) expect(await workspace.recoverFile(versions(path)[0]!)).toBe(true);
    expect(await paths()).toEqual(expect.arrayContaining(['A.md', 'b.md', 'c', 'a (recuperado).md', 'b (recuperado).md', 'C (recuperado)/x.md']));
    expect(await text('A.md')).toBe('otro');
    expect(await text('c')).toBe('archivo');
    expect(await text('b (recuperado).md')).toBe('be');
    expect(session.getState().notice).toMatch(/otro nombre/);
  });

  it('an import cut in the middle goes back with its machines', async () => {
    await library.create('Otra');
    await workspace.create('mio.asm', 'HALT');
    const { list } = fs;
    let [index, contents] = ['', new Map<string, Uint8Array>()];
    vi.spyOn(fs, 'list').mockImplementationOnce(async () => {
      [index, contents] = [store.index!, new Map(store.contents)];
      return list.call(fs);
    });
    const other = { config: INITIAL, identity: newIdentity('Ajena') };
    await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'Ajeno', other)));
    [store.index, store.contents] = [index, contents];
    await start();
    await workspace.undo();
    expect(await paths()).toEqual(['mio.asm']);
    expect(library.live().map(({ identity }) => identity.name)).toEqual(['Mi máquina', 'Otra']);
  });

  it('compares very long files', () => {
    const lines = (letter: string) => Array.from({ length: 200_000 }, () => letter).join('\n');
    expect(diff(lines('a'), lines('b'))).toHaveLength(400_000);
  });
});

it('the database of the browser keeps the index and the contents', async () => {
  const name = crypto.randomUUID();
  const first = await openHistory(name);
  await first.commit({ version: 1 }, new Map([['a', new Uint8Array([1])], ['b', new Uint8Array([2])]]), []);
  await first.commit({ version: 1, n: 2 }, new Map(), ['a']);
  const second = await openHistory(name);
  expect(await second.read()).toEqual({ version: 1, n: 2 });
  expect(await second.blobs(['a', 'b'])).toEqual(new Map([['b', new Uint8Array([2])]]));
  expect([await second.blob('a'), await second.blob('b')]).toEqual([undefined, new Uint8Array([2])]);
});

it('compares by lines', () => {
  const show = (a: string, b: string) => diff(a, b).map(({ kind, text }) => `${{ same: ' ', old: '-', new: '+' }[kind]}${text}`);
  expect(show('a\nb\nc', 'a\nx\nc')).toEqual([' a', '-b', '+x', ' c']);
  expect(show('a\nb\nc\nd', 'b\nd\ne')).toEqual(['-a', ' b', '-c', ' d', '+e']);
  expect(show('a', 'a')).toEqual([' a']);
  // Whatever they are, both can be rebuilt.
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const [a, b] = [0, 1].map(() => Array.from({ length: random(9) }, () => 'xyz'[random(3)]).join('\n')) as [string, string];
    const lines = diff(a, b);
    const side = (kind: string) => lines.filter((line) => line.kind !== kind).map(({ text }) => text).join('\n');
    expect([side('new'), side('old')]).toEqual([a, b]);
  }
});
