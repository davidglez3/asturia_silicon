import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Library, MAX_MACHINES } from '../../../src/project/library';
import { openLibrary, type LibraryStore } from '../../../src/project/library-db';
import { exportProject, LIMITS, readProject } from '../../../src/project/project-zip';
import { MemoryVfs } from '../../../src/project/vfs-memory';
import { Workspace } from '../../../src/project/workspace';
import { INITIAL, INITIAL_CACHE, newIdentity, toDocument, type Machine } from '../../../src/simulator/machine';
import { Session, type Storage } from '../../../src/simulator/session';
import type { MachineConfig } from '../../../src/workers/protocol';
import { LocalWorker } from '../local-worker';

const KEY = 'asturia-silicon:machine';

/** A store whose writes can fail. What is read is always a copy. */
class MemoryStore implements LibraryStore {
  saved: string | undefined;
  failing = false;
  async read() {
    return this.saved === undefined ? undefined : (JSON.parse(this.saved) as unknown);
  }
  async write(library: object) {
    if (this.failing) throw new Error('Sin espacio');
    this.saved = JSON.stringify(library);
  }
}

let values: Map<string, string>;
let store: MemoryStore;
let fs: MemoryVfs;
let session: Session;
let library: Library;
let workspace: Workspace;

/** Opens the page, again if there was one. */
async function start(writable = true, open: () => Promise<LibraryStore> = async () => store) {
  session?.dispose();
  const storage: Storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
  session = new Session(() => new LocalWorker(), storage);
  await session.start();
  library = new Library(session, open);
  workspace = new Workspace(session, async () => ({ fs, writable }), storage, library);
  await workspace.start();
}

beforeEach(async () => {
  values = new Map();
  store = new MemoryStore();
  fs = new MemoryVfs();
  await start();
});
afterEach(() => session.dispose());

const names = () => library.live().map(({ identity }) => identity.name);
const deleted = () => library.getState().machines.filter((entry) => entry.deleted !== null);
const idOf = (name: string) => library.getState().machines.find(({ identity }) => identity.name === name)!.identity.id;
const machine = (name: string, change: Partial<MachineConfig> = {}): Machine => ({ config: { ...INITIAL, ...change }, identity: newIdentity(name) });
/** The session and the library say the same of the machine in use. */
function expectAgreement() {
  const { config, identity } = session.getState();
  const entry = library.live().find((item) => item.identity.id === library.getState().active);
  expect(entry).toMatchObject({ config, identity });
}

describe('Library', () => {
  it('starts with the machine there was, whose old key is still written', async () => {
    await session.setConfig({ waitStates: 5 });
    session.setIdentity({ name: 'La de siempre' });
    store = new MemoryStore();
    await start();
    expect(names()).toEqual(['La de siempre']);
    expect(library.live()[0]!.config.waitStates).toBe(5);
    expectAgreement();
    await session.setConfig({ waitStates: 6 });
    expect(JSON.parse(values.get(KEY)!).machine).toMatchObject({ name: 'La de siempre', memory: { waitStates: 6 } });
    // And it does not appear twice.
    await start();
    expect(names()).toEqual(['La de siempre']);
    expect(deleted()).toEqual([]);
  });

  it('converts the settings from before there were machines', async () => {
    values = new Map([[KEY, '{"cpu":"pipeline","ramSize":65536,"waitStates":3,"cache":true}']]);
    store = new MemoryStore();
    await start();
    expect(library.live()[0]!.config).toMatchObject({ cpu: 'pipeline', ramSize: 65536, waitStates: 3, caches: { data: INITIAL_CACHE } });
  });

  it('creates, duplicates, renames and puts in use, and all is there after coming back', async () => {
    expect(await library.create('  Rápida ')).toBe(true);
    expect(names()).toEqual(['Mi máquina', 'Rápida']);
    expect(session.getState().identity.name).toBe('Mi máquina');
    expect(await library.use(idOf('Rápida'))).toBe(true);
    await session.setConfig({ cpu: 'pipeline', waitStates: 0 });
    session.setIdentity({ description: 'Para comparar' });
    await library.duplicate(idOf('Rápida'));
    await library.duplicate(idOf('Rápida'));
    expect(names()).toEqual(['Mi máquina', 'Rápida', 'Rápida (copia 2)', 'Rápida (copia)']);
    expect(library.live()[3]).toMatchObject({ config: { cpu: 'pipeline', waitStates: 0 }, identity: { description: 'Para comparar' } });
    // The one in use, and another one.
    await library.rename(idOf('Rápida'), 'A');
    await library.rename(idOf('Rápida (copia)'), 'B');
    expect(session.getState().identity.name).toBe('A');
    const before = library.live();
    await start();
    expect(library.live()).toEqual(before);
    expect(library.getState().active).toBe(idOf('A'));
    expectAgreement();
  });

  it('never gives a machine the values of another', async () => {
    await library.create('Otra');
    const first = library.live()[0]!;
    const seen = new Set<string>();
    library.subscribe(() => library.live().forEach(({ identity, config }) => seen.add(`${identity.name} ${config.waitStates}`)));
    session.subscribe(() => seen.add(`${session.getState().identity.name} ${session.getState().config.waitStates}`));
    await session.setConfig({ waitStates: 7 });
    await library.use(idOf('Otra'));
    await library.use(first.identity.id);
    expect([...seen].sort()).toEqual([`Mi máquina ${INITIAL.waitStates}`, 'Mi máquina 7', `Otra ${INITIAL.waitStates}`]);
  });

  it('keeps what a quick succession of changes asks for', async () => {
    await library.create('Otra');
    const first = library.live()[0]!.identity.id;
    await Promise.all([library.use(idOf('Otra')), session.setConfig({ waitStates: 9 }), library.use(first), library.use(idOf('Otra')), session.setConfig({ cpu: 'pipeline' })]);
    expectAgreement();
    expect(session.getState().identity.name).toBe('Otra');
    expect(library.live()).toHaveLength(2);
  });

  it('the program decides the architecture, and is not changed for another', async () => {
    await library.create('Otra');
    await workspace.create('a.s', 'li t0, 5\nebreak');
    await library.use(idOf('Otra'));
    expect(session.getState()).toMatchObject({ file: 'a.s', dirty: false, config: { isa: 'rv32i' } });
    session.setSource('li t0, 6\nebreak');
    await workspace.activate(null);
    await library.use(idOf('Mi máquina'));
    expect(session.getState()).toMatchObject({ file: null, config: { isa: 'v1' } });
    expectAgreement();
  });

  it('refuses a machine that is too small for the program, and nothing changes', async () => {
    await session.setConfig({ ramSize: 1048576 });
    await library.create('Pequeña');
    await workspace.create('a.asm', `HALT\n${'NOP\n'.repeat(20000)}`);
    expect(await library.use(idOf('Pequeña'))).toBe(false);
    expect(library.getState().error).toMatch(/«Pequeña» no se puede usar con este programa/);
    expect(session.getState()).toMatchObject({ dirty: false, config: { ramSize: 1048576 }, identity: { name: 'Mi máquina' } });
    // Nor is the one in use deleted for it.
    expect(await library.remove(idOf('Mi máquina'))).toBe(false);
    expect(names()).toEqual(['Mi máquina', 'Pequeña']);
    expectAgreement();
  });

  it('deletes without losing: back at once, or after coming back', async () => {
    await library.create('Otra');
    await library.create('Tercera');
    const first = idOf('Mi máquina');
    expect(await library.remove(first)).toBe(true);
    expect(session.getState().identity.name).toBe('Otra');
    expectAgreement();
    await library.restore(first);
    // Where it was, and in use again.
    expect(names()).toEqual(['Mi máquina', 'Otra', 'Tercera']);
    expect(library.getState()).toMatchObject({ active: first, last: null });
    await library.remove(idOf('Otra'));
    await start();
    expect(names()).toEqual(['Mi máquina', 'Tercera']);
    await library.restore(idOf('Otra'));
    expect(names()).toContain('Otra');
    expect(library.getState().active).toBe(first);
  });

  it('there is always one, and emptying only takes the deleted ones', async () => {
    expect(await library.remove(idOf('Mi máquina'))).toBe(false);
    expect(library.getState().error).toMatch(/al menos una/);
    await library.create('Otra');
    await library.remove(idOf('Otra'));
    await library.empty();
    expect(library.getState()).toMatchObject({ last: null });
    await start();
    expect(library.getState().machines).toHaveLength(1);
  });

  it('two deletions at once leave one', async () => {
    await library.create('Otra');
    const done = await Promise.all([library.remove(idOf('Mi máquina')), library.remove(idOf('Otra'))]);
    expect(done).toEqual([true, false]);
    expect(names()).toEqual(['Otra']);
    expectAgreement();
  });

  it('keeps the last hundred deleted ones, and says it', async () => {
    await library.create('0');
    for (let i = 1; i <= 101; i++) {
      await library.create(`${i}`);
      await library.remove(idOf(`${i}`));
    }
    expect(deleted()).toHaveLength(100);
    expect(deleted().map(({ identity }) => identity.name)).not.toContain('1');
    expect(session.getState().notice).toMatch(/se han quitado las más antiguas, «1»/);
    await library.create('102');
    await library.remove(idOf('102'));
    expect(session.getState().notice!.match(/Solo se conservan/g)).toHaveLength(1);
    expect(names()).toEqual(['Mi máquina', '0']);
  });

  it('what changes while it is being stored is still pending', async () => {
    const finish: (() => void)[] = [];
    const { write } = store;
    store.write = (value) => new Promise((resolve) => finish.push(() => resolve(write.call(store, value))));
    await library.create('Otra');
    await library.create('Tercera');
    finish[0]!();
    await new Promise((resolve) => setTimeout(resolve));
    expect(library.isPending).toBe(true);
    finish[1]!();
    await expect.poll(() => library.isPending).toBe(false);
    expect(store.saved).toContain('Tercera');
    // The same contents again, while they are being stored.
    session.setIdentity({ description: 'x' });
    session.setIdentity({ description: 'x' });
    finish.slice(2).forEach((end) => end());
    await expect.poll(() => library.isPending).toBe(false);
  });

  it('a machine asked for just before a crash has its own name', async () => {
    const other = machine('Otra', { cpu: 'pipeline' });
    void session.setMachine(other);
    void session.setConfig({ waitStates: 9 });
    await session.start();
    expect(session.getState()).toMatchObject({ identity: other.identity, config: { cpu: 'pipeline', waitStates: 9 } });
    expect(library.live().map(({ identity, config }) => `${identity.name} ${config.cpu}`)).toEqual(['Mi máquina multicycle', 'Otra pipeline']);
  });

  it('says its limits', async () => {
    for (let i = 1; i < MAX_MACHINES; i++) await library.create(`${i}`);
    expect(await library.create('una más')).toBe(false);
    expect(await library.duplicate(idOf('1'))).toBe(false);
    await library.remove(idOf('1'));
    await library.create('una más');
    expect(await library.restore(idOf('1'))).toBe(false);
    expect(library.getState().error).toMatch(/No caben/);
    expect(deleted()).toHaveLength(1);
    for (const name of ['', '   ', 'a'.repeat(81)]) expect(await library.rename(idOf('2'), name)).toBe(false);
    await library.remove(idOf('3'));
    await library.rename(idOf('2'), `${'a'.repeat(77)}😀`);
    await library.duplicate(idOf(`${'a'.repeat(77)}😀`));
    expect(library.getState().error).toBeNull();
    expect(names()).toContain(`${'a'.repeat(72)} (copia)`);
  });

  it('says when it cannot store, and stores it later', async () => {
    store.failing = true;
    await library.create('Otra');
    await expect.poll(() => library.getState().unsaved).toMatch(/Sin espacio/);
    expect(library.isPending).toBe(true);
    expect(names()).toContain('Otra');
    store.failing = false;
    await library.save();
    expect(library.getState().unsaved).toBeNull();
    expect(library.isPending).toBe(false);
    await start();
    expect(names()).toContain('Otra');
  });

  it('leaves what it cannot read as it is, and the machine works', async () => {
    const good = store.saved!;
    const { machines, ...rest } = JSON.parse(good) as { machines: unknown[] };
    for (const saved of [JSON.stringify({ ...rest, machines: [...machines, ...machines] }), '{"version":2}', '{"version":1}', good.replace('"waitStates"', '"otra"'), 'null']) {
      store.saved = saved;
      await start();
      expect(library.getState().phase).toBe('unavailable');
      expect(await session.setConfig({ waitStates: 8 })).toBe(true);
      await workspace.create(`${crypto.randomUUID()}.md`, 'x');
      expect((await readProject((await workspace.exportArchive())!)).machine.config.waitStates).toBe(8);
      expect(workspace.getState().error).toMatch(/solo lleva la máquina en uso/);
      expect(await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'P')))).toBe(true);
      expect(library.getState().machines).toEqual([]);
      expect(store.saved).toBe(saved);
    }
    await start(true, () => Promise.reject(new Error('No hay')));
    expect(library.getState().error).toMatch(/No hay/);
    expect(session.getState().notice).toMatch(/No hay/);
    expect(workspace.getState().phase).toBe('ready');
    library = new Library(session, async () => store);
    workspace = new Workspace(session, () => Promise.reject(new Error('Nada')), null, library);
    await workspace.start();
    expect(library.getState().phase).toBe('unavailable');
  });

  it('a window that only reads does not write', async () => {
    const { saved } = store;
    await start(false);
    await session.setConfig({ waitStates: 8 });
    await library.save();
    expect(library.getState().phase).toBe('readonly');
    expect(library.isPending).toBe(false);
    expect(store.saved).toBe(saved);
  });

  it('a second window does not change the machine of the first one', async () => {
    const first = values.get(KEY);
    await start(false);
    session.setSpeed(100);
    await session.setConfig({ waitStates: 8 });
    session.setIdentity({ name: 'De la segunda' });
    expect(values.get(KEY)).toBe(first);
    // Nor by just opening, if the first one writes at that moment.
    const other = first!.replace('Mi máquina', 'Más nueva');
    session.dispose();
    session = new Session(() => new LocalWorker(), { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) });
    values.set(KEY, other);
    await session.start();
    expect(values.get(KEY)).toBe(other);
    // But going back to what there was at the start is stored.
    await session.setConfig({ waitStates: 8 });
    await session.setConfig({ waitStates: INITIAL.waitStates });
    expect(JSON.parse(values.get(KEY)!)).toMatchObject({ machine: { memory: { waitStates: INITIAL.waitStates }, name: 'Mi máquina' } });
  });

  it('keeps its version of a machine that was changed without it', async () => {
    await session.setConfig({ waitStates: 5 });
    const old = values.get(KEY)!;
    await session.setConfig({ waitStates: 9 });
    // Another window writes the one that it had.
    values.set(KEY, old);
    await start();
    expect(library.live().map(({ config }) => config.waitStates)).toEqual([5]);
    expect(deleted().map(({ config }) => config.waitStates)).toEqual([9]);
    expect(session.getState().notice).toMatch(/la otra está en «Recuperar»/);
    await start();
    expect(deleted()).toHaveLength(1);
  });

  it('gives back the machine in use when the browser has forgotten it', async () => {
    await library.create('Otra');
    await library.use(idOf('Otra'));
    await session.setConfig({ waitStates: 9 });
    values.clear();
    await start();
    expect(session.getState()).toMatchObject({ identity: { name: 'Otra' }, config: { waitStates: 9 } });
    expect(names()).toEqual(['Mi máquina', 'Otra']);
  });

  it('does not add the machine that replaces one that cannot be used', async () => {
    const newer = values.get(KEY)!.replace('"version":1', '"version":9');
    values.set(KEY, newer);
    for (let i = 0; i < 2; i++) {
      await start();
      expect(names()).toEqual(['Mi máquina']);
      expect(library.getState().active).toBeNull();
      expect(values.get(KEY)).toBe(newer);
    }
    // Until the user chooses, also by giving it a name.
    session.setIdentity({ name: 'Elegida' });
    expect(names()).toEqual(['Mi máquina', 'Elegida']);
    expectAgreement();
  });

  it('goes on when the simulator crashes', async () => {
    await library.create('Otra');
    session.dispose();
    await session.start();
    await library.use(idOf('Otra'));
    expectAgreement();
  });
});

describe('Projects with several machines', () => {
  const FILES = [{ path: 'a.asm', data: new TextEncoder().encode('HALT') }];
  const project = async (machines: Machine[], active = machines[0]!) => readProject(await exportProject({ directories: [], files: FILES }, 'P', active, machines));

  it('come back the same, and with one an earlier application can read them', async () => {
    const machines = [machine('A', { waitStates: 3 }), machine('B', { cpu: 'pipeline', caches: { instruction: null, data: INITIAL_CACHE } })];
    expect(await project(machines, machines[1])).toMatchObject({ machine: machines[1], machines });
    const text = async (list: Machine[]) => new TextDecoder().decode((await import('fflate')).unzipSync(await exportProject({ directories: [], files: FILES }, 'P', list[0], list))['manifest.json']);
    expect(JSON.parse(await text(machines))).toMatchObject({ version: 3, activeMachine: machines[0]!.identity.id });
    const one = JSON.parse(await text([machines[0]!])) as object;
    expect(one).toMatchObject({ version: 2, machine: toDocument(machines[0]!) });
    expect(one).not.toHaveProperty('machines');
  });

  it('are rejected if something is not right', async () => {
    const { zipSync } = await import('fflate');
    const [a, b] = [toDocument(machine('A')), toDocument(machine('B'))];
    const read = (change: object) =>
      readProject(zipSync({ 'manifest.json': new TextEncoder().encode(JSON.stringify({ format: 'astur-silicon', version: 3, name: 'P', machines: [a, b], activeMachine: a.id, dependencies: [], resources: [], metadata: {}, directories: [], files: [], ...change })) }));
    expect((await read({})).machines).toHaveLength(2);
    await expect(read({ machines: [] })).rejects.toThrow(/Lista de máquinas/);
    await expect(read({ machines: {} })).rejects.toThrow(/Lista de máquinas/);
    await expect(read({ machines: Array.from({ length: LIMITS.machines + 1 }, () => toDocument(machine('x'))) })).rejects.toThrow(/Lista de máquinas/);
    await expect(read({ machines: [a, a] })).rejects.toThrow(/mismo identificador/);
    await expect(read({ activeMachine: 'x' })).rejects.toThrow(/en uso no está/);
    await expect(read({ activeMachine: undefined })).rejects.toThrow(/en uso no está/);
    await expect(read({ machines: [a, { ...b, otro: 1 }] })).rejects.toThrow(/campo desconocido/);
    await expect(read({ machine: a })).rejects.toThrow(/mal formado/);
    await expect(read({ version: 2 })).rejects.toThrow(/mal formado/);
  });

  it('replace the machines, which can be recovered, and undo brings them back', async () => {
    await library.create('Otra');
    await library.use(idOf('Otra'));
    const before = library.live();
    const machines = [machine('A', { waitStates: 3 }), machine('B')];
    expect(await workspace.adopt(await project(machines, machines[1]))).toBe(true);
    expect(library.live()).toMatchObject(machines);
    expect(session.getState().identity.name).toBe('B');
    expectAgreement();
    expect(deleted().map(({ identity }) => identity.name)).toEqual(['Mi máquina', 'Otra']);
    // One changed and one created since are not lost either.
    await session.setConfig({ waitStates: 7 });
    await library.create('Nueva');
    await workspace.undo();
    expect(library.live()).toEqual(before);
    expect(session.getState().identity.name).toBe('Otra');
    expect(deleted().map(({ identity, config }) => `${identity.name} ${config.waitStates}`).sort()).toEqual([`A 3`, 'B 7', `Nueva ${INITIAL.waitStates}`]);
    await workspace.redo();
    expect(names()).toEqual(['A', 'B', 'Nueva']);
    expect(session.getState()).toMatchObject({ identity: { name: 'B' }, config: { waitStates: 7 } });
    await start();
    expect(names()).toEqual(['A', 'B', 'Nueva']);
    expect(deleted().map(({ identity }) => identity.name)).toEqual(['Mi máquina', 'Otra']);
  });

  it('with the same identifiers and other contents lose none', async () => {
    const copy = library.live()[0]!;
    const changed = { config: { ...copy.config, waitStates: 11 }, identity: copy.identity };
    await workspace.adopt(await project([changed]));
    expect(library.live()).toMatchObject([changed]);
    expect(deleted()).toMatchObject([{ config: copy.config, identity: { name: copy.identity.name } }]);
    expect(new Set(library.getState().machines.map(({ identity }) => identity.id)).size).toBe(2);
  });

  it('with an impossible machine are not imported', async () => {
    const machines = [machine('A'), machine('Imposible', { caches: { instruction: null, data: { bytes: 48, lineBytes: 16, ways: 1 } } })];
    const before = library.getState().machines;
    expect(await workspace.adopt(await project(machines))).toBe(false);
    expect(workspace.getState().error).toMatch(/su máquina «Imposible» no es posible/);
    expect(library.getState().machines).toBe(before);
  });

  it('a page closed in the middle of an import loses no machine', async () => {
    await library.create('Otra');
    const saved = store.saved!;
    await workspace.adopt(await project([machine('A')]));
    // The library was not stored.
    store.saved = saved;
    await start();
    expect(names()).toEqual(['Mi máquina', 'Otra', 'A']);
    expectAgreement();
  });

  it('export the machines of one moment, although they change meanwhile', async () => {
    await workspace.create('a.asm', 'HALT');
    await library.create('Otra');
    const { contents } = fs;
    fs.contents = async () => {
      await library.remove(idOf('Mi máquina'));
      return contents.call(fs);
    };
    const { machine: active, machines } = await readProject((await workspace.exportArchive())!);
    expect([active, ...machines].map(({ identity }) => identity.name)).toEqual(['Otra', 'Otra']);
  });

  it('can always be exported again', async () => {
    const [first] = library.live();
    const machines = Array.from({ length: LIMITS.machines }, (_, i) => machine(`${i}`));
    const old = values.get(KEY)!;
    await workspace.adopt(await project(machines));
    values.set(KEY, old.replace(first!.identity.id, 'otro'));
    await start();
    expect(library.live()).toHaveLength(LIMITS.machines);
    expect(deleted().map(({ identity }) => identity.name)).toContain(`${LIMITS.machines - 1}`);
    expect(await workspace.exportArchive()).not.toBeNull();
    // Also if the one that comes back had been deleted, or is only provisional.
    await workspace.adopt(await project(machines));
    values.set(KEY, old);
    await start();
    expect(library.live()).toHaveLength(LIMITS.machines);
    values.set(KEY, old.replace('"version":1', '"version":9'));
    await start();
    expect(library.getState().active).toBeNull();
    expect((await readProject((await workspace.exportArchive())!)).machines).toHaveLength(LIMITS.machines);
  });

  it('have names without what could deceive', async () => {
    const [a, b] = [machine('A\u202egnp'), machine('\u200b')];
    expect((await project([a, b])).machines.map(({ identity }) => identity.name)).toEqual(['Agnp', 'Máquina']);
  });

  it('export what the browser could not store', async () => {
    await workspace.create('a.asm', 'HALT');
    store.failing = true;
    await library.create('Otra');
    expect((await readProject((await workspace.exportArchive())!)).machines.map(({ identity }) => identity.name)).toEqual(['Mi máquina', 'Otra']);
  });
});

it('the database of the browser keeps the library', async () => {
  const name = crypto.randomUUID();
  const first = await openLibrary('default', name);
  expect(await first.read()).toBeUndefined();
  await first.write({ version: 1 });
  expect(await (await openLibrary('default', name)).read()).toEqual({ version: 1 });
});
