import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportProject, readProject } from '../../../src/project/project-zip';
import { MemoryVfs } from '../../../src/project/vfs-memory';
import { Workspace } from '../../../src/project/workspace';
import { Session, type Storage } from '../../../src/simulator/session';
import { INITIAL } from '../../../src/simulator/machine';
import { LocalWorker } from '../local-worker';
import { CACHED, NO_CACHE } from '../wasm';

function memory(): Storage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return { values, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

let session: Session;
let workspace: Workspace;
let fs: MemoryVfs;
let storage: ReturnType<typeof memory>;

/** Opens the page, again if there was one, with the same stored files. */
async function start(writable = true) {
  session?.dispose();
  session = new Session(() => new LocalWorker(), storage);
  await session.start();
  workspace = new Workspace(session, async () => ({ fs, writable }), storage);
  await workspace.start();
}
async function fresh() {
  fs = new MemoryVfs();
  storage = memory();
  await start();
}
const state = () => workspace.getState();
const text = async (path: string) => new TextDecoder().decode(await fs.read(path));

afterEach(() => session.dispose());

describe('Workspace', () => {
  it('edits a program that the simulator loads but does not run', async () => {
    await fresh();
    const loose = session.getState().source;
    expect(await workspace.create('a.asm', 'MOV R1, #7\nHALT')).toBe(true);
    expect(session.getState()).toMatchObject({ file: 'a.asm', dirty: false, running: false, exampleId: null });
    expect(session.getState().snapshot!.machine.cycles).toBe(0);
    session.setSource('MOV R1, #8\nHALT');
    expect(state().unsaved).toEqual(['a.asm']);
    await vi.waitFor(() => expect(state().unsaved).toEqual([]));
    expect(await text('a.asm')).toBe('MOV R1, #8\nHALT');
    await session.step('instruction');
    expect(session.getState().snapshot!.machine.registers[1]).toBe(8);
    // The loose program is still there, and was not mixed with the file.
    await workspace.activate(null);
    expect(session.getState()).toMatchObject({ file: null, source: loose, exampleId: '01-suma' });
    expect(storage.values.has('asturia-silicon:program')).toBe(false);
  });

  it('changes the architecture with the extension, and comes back', async () => {
    await fresh();
    await workspace.create('b.s', 'li t0, 5\nebreak');
    expect(session.getState().config.isa).toBe('rv32i');
    expect(session.getState()).toMatchObject({ dirty: false, diagnostics: [] });
    await workspace.create('notas.md', 'hola');
    // Notes do not replace the program.
    expect(state().active).toBe('notas.md');
    expect(session.getState().file).toBe('b.s');
    workspace.edit('notas.md', 'adiós');
    await workspace.save();
    expect(await text('notas.md')).toBe('adiós');
    await workspace.close('b.s');
    expect(session.getState()).toMatchObject({ file: null, config: { isa: 'v1' } });
  });

  it('recovers what was open, with its breakpoints', async () => {
    await fresh();
    await workspace.create('uno.asm', 'NOP\nNOP\nHALT');
    session.setBreakpointLines([2]);
    await workspace.create('dos.asm', 'HALT');
    await workspace.activate('uno.asm');
    expect(session.getState().breakpointLines).toEqual([2]);
    await start();
    expect(state()).toMatchObject({ tabs: ['uno.asm', 'dos.asm'], active: 'uno.asm' });
    expect(session.getState()).toMatchObject({ file: 'uno.asm', breakpointLines: [2], running: false });
    // A list that was damaged, or files that are gone, do no harm.
    storage.setItem('asturia-silicon:workspace', '{"tabs":["nada.asm",3],"active":"nada.asm","breakpoints":{"a":"x"}}');
    await start();
    expect(state()).toMatchObject({ tabs: [], active: null, phase: 'ready' });
  });

  it('goes to the loose program when an example is chosen', async () => {
    await fresh();
    await workspace.create('a.asm', 'HALT');
    await session.openExample('02-resta');
    expect(state().active).toBeNull();
    expect(await text('a.asm')).toBe('HALT');
    await workspace.activate('a.asm');
    expect(session.getState().source).toBe('HALT');
  });

  it('renames open files and folders, keeping what was written', async () => {
    await fresh();
    await workspace.createFolder('p');
    await workspace.create('p/a.asm', 'NOP\nHALT');
    session.setBreakpointLines([1]);
    session.setSource('NOP\nNOP\nHALT');
    expect(await workspace.rename('p', 'q')).toBe(true);
    expect(state()).toMatchObject({ tabs: ['q/a.asm'], active: 'q/a.asm', error: null });
    expect(session.getState()).toMatchObject({ file: 'q/a.asm', breakpointLines: [1] });
    expect(await text('q/a.asm')).toBe('NOP\nNOP\nHALT');
    // Another extension is another architecture.
    expect(await workspace.rename('q/a.asm', 'q/a.s')).toBe(true);
    expect(session.getState()).toMatchObject({ file: 'q/a.s', config: { isa: 'rv32i' } });
    expect(await workspace.rename('q/a.s', '../x')).toBe(false);
    expect(state().error).toMatch(/«\.\.»/);
    expect(await workspace.create('q/A.S')).toBe(false);
    expect(state().error).toMatch(/Ya existe/);
  });

  it('searches and replaces literally in all the files, and goes back', async () => {
    await fresh();
    await workspace.create('a.asm', 'MOV R1, #1 ; $x.*\nHALT');
    await workspace.create('b.md', 'mov');
    await fs.write('datos.bin', new Uint8Array([0, 1, 2]));
    expect(await workspace.search('mov', false)).toMatchObject([
      { path: 'a.asm', line: 1, column: 1 },
      { path: 'b.md', line: 1, column: 1 },
    ]);
    expect(await workspace.search('mov', true)).toHaveLength(1);
    expect(await workspace.search('.*', false)).toHaveLength(1);
    expect(await workspace.replaceEverywhere('$x.*', '$& $1', false)).toBe(1);
    expect(await text('a.asm')).toBe('MOV R1, #1 ; $& $1\nHALT');
    await workspace.activate('a.asm');
    expect(session.getState().source).toContain('$& $1');
    await workspace.undo();
    expect(await text('a.asm')).toContain('$x.*');
    expect(session.getState().source).toContain('$x.*');
    expect([...(await fs.read('datos.bin'))]).toEqual([0, 1, 2]);
  });

  it('finds the problems of every program without loading them', async () => {
    await fresh();
    await workspace.create('bien.s', 'li t0, 1\nebreak');
    await workspace.create('mal.asm', 'NOP\nMOV R9, #1');
    await workspace.create('codigo.c', 'int x');
    await workspace.activate(null);
    expect(await workspace.problems()).toMatchObject([{ path: 'mal.asm', line: 2 }]);
    expect(session.getState()).toMatchObject({ file: null, dirty: false });
  });

  it('shows errors while writing, unless the text has changed again', async () => {
    await fresh();
    session.setSource('MOV R9, #1');
    const old = session.checkSource();
    session.setSource('HALT');
    await old;
    expect(session.getState().diagnostics).toEqual([]);
    session.setSource('MOV R9, #1');
    await session.checkSource();
    expect(session.getState()).toMatchObject({ dirty: true, diagnostics: [{ line: 1 }] });
  });

  it('imports without running, and can go back', async () => {
    await fresh();
    await workspace.create('mio.asm', 'HALT');
    const other = new MemoryVfs();
    await other.write('aqui.s', new TextEncoder().encode('aqui: j aqui'));
    const project = await readProject(await exportProject(await other.contents(), 'Ajeno', { config: { ...INITIAL, isa: 'rv32i', cpu: 'pipeline', caches: CACHED }, identity: { id: 'x', name: 'Rápida', description: '' } }));
    session.setSpeed('max');
    expect(await workspace.adopt(project)).toBe(true);
    expect(state()).toMatchObject({ name: 'Ajeno', imported: true, active: 'aqui.s', tabs: ['aqui.s'] });
    expect(session.getState()).toMatchObject({ running: false, config: { isa: 'rv32i', cpu: 'pipeline', caches: CACHED }, identity: { id: 'x', name: 'Rápida' } });
    await new Promise((done) => setTimeout(done, 50));
    expect(session.getState().snapshot!.machine.cycles).toBe(0);
    // The notice survives a reload, until it is run.
    await start();
    expect(state().imported).toBe(true);
    await session.run();
    expect(state().imported).toBe(false);
    await session.pause();
  });

  it('gives back the previous project after an import', async () => {
    await fresh();
    await workspace.create('mio.asm', 'HALT');
    await workspace.create('otro.md');
    await workspace.remove('otro.md');
    const project = await readProject(await exportProject({ directories: [], files: [] }, 'Vacío'));
    await workspace.adopt(project);
    expect(state()).toMatchObject({ name: 'Vacío', entries: [], active: null });
    await workspace.undo();
    expect(await text('mio.asm')).toBe('HALT');
    expect(state()).toMatchObject({ name: 'Mi proyecto', undoable: 'el borrado de otro.md' });
  });

  it('gives back the machine too, and can change its mind', async () => {
    await fresh();
    await workspace.create('mio.asm', 'HALT');
    await session.setConfig({ waitStates: 3 });
    session.setIdentity({ name: 'La mía' });
    const theirs = { config: { ...INITIAL, isa: 'rv32i' as const, waitStates: 9, caches: CACHED }, identity: { id: 'x', name: 'Ajena', description: '' } };
    await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'Otro', theirs)));
    expect(session.getState()).toMatchObject(theirs);
    await workspace.undo();
    expect(session.getState()).toMatchObject({ config: { isa: 'v1', waitStates: 3, caches: NO_CACHE }, identity: { name: 'La mía' } });
    await workspace.redo();
    expect(session.getState()).toMatchObject(theirs);
    // An action that has nothing to do with the machine does not touch it.
    await workspace.create('nota.md', '');
    await workspace.remove('nota.md');
    await session.setConfig({ waitStates: 1 });
    await workspace.undo();
    expect(session.getState().config.waitStates).toBe(1);
  });

  it('does not judge a project by the program that it replaces', async () => {
    await fresh();
    await workspace.create('grande.asm', '.org 5000\nHALT');
    const small = { config: { ...INITIAL, ramSize: 4096 }, identity: { id: 'x', name: 'x', description: '' } };
    const files = [{ path: 'a.asm', data: new TextEncoder().encode('HALT') }];
    expect(await workspace.adopt(await readProject(await exportProject({ directories: [], files }, 'Otro', small)))).toBe(true);
    expect(session.getState()).toMatchObject({ file: 'a.asm', dirty: false, config: { ramSize: 4096 } });
  });

  it('says the architecture that there is at the end, and keeps the notes', async () => {
    await fresh();
    await workspace.create('mio.s', 'ebreak');
    session.dismissNotice();
    const project = async (isa: 'v1' | 'rv32i') => ({
      ...(await readProject(await exportProject({ directories: [], files: [] }, 'Otro', { config: { ...INITIAL, isa }, identity: { id: 'x', name: 'x', description: '' } }))),
      notes: ['Una nota.'],
    });
    await workspace.adopt(await project('rv32i'));
    expect(session.getState()).toMatchObject({ config: { isa: 'rv32i' }, notice: 'Una nota.' });
    await workspace.adopt(await project('v1'));
    expect(session.getState().config.isa).toBe('v1');
    expect(session.getState().notice).toMatch(/^Una nota\. El programa es de AsturIA v1: [^:]*$/);
    await workspace.undo();
    expect(session.getState().notice).toMatch(/^Una nota\. El programa es de RISC-V: [^:]*$/);
    await session.setIsa('v1');
    expect(session.getState().notice).toBe('Una nota.');
    // Without a note to cover it: going through v1 is not said.
    session.dismissNotice();
    await workspace.create('suyo.s', 'ebreak');
    session.dismissNotice();
    await workspace.adopt({ ...(await project('rv32i')), notes: [] });
    expect(session.getState()).toMatchObject({ config: { isa: 'rv32i' }, notice: null });
  });

  it('does not touch the files if the machine is not possible', async () => {
    await fresh();
    await workspace.create('mio.asm', 'HALT');
    const { config } = session.getState();
    const impossible = { ...INITIAL, caches: { instruction: null, data: { bytes: 32, lineBytes: 64, ways: 1 } } };
    const project = await readProject(await exportProject({ directories: [], files: [] }, 'Malo', { config: impossible, identity: { id: 'x', name: 'x', description: '' } }));
    expect(await workspace.adopt(project)).toBe(false);
    expect(state()).toMatchObject({ name: 'Mi proyecto', active: 'mio.asm', error: expect.stringMatching(/no se ha importado.*No cabe/) });
    expect(await text('mio.asm')).toBe('HALT');
    expect(session.getState().config).toBe(config);
  });

  it('keeps what could not be saved and says so', async () => {
    await fresh();
    await workspace.create('a.asm', 'HALT');
    const write = vi.spyOn(fs, 'write').mockRejectedValue(new Error('Sin espacio'));
    session.setSource('NOP\nHALT');
    await workspace.save();
    expect(state()).toMatchObject({ unsaved: ['a.asm'], error: 'Sin espacio' });
    await workspace.close('a.asm');
    expect(state().tabs).toEqual(['a.asm']);
    write.mockRestore();
    await workspace.save();
    expect(state().unsaved).toEqual([]);
    expect(await text('a.asm')).toBe('NOP\nHALT');
  });

  it('only reads while another window has the project', async () => {
    await fresh();
    await workspace.create('a.asm', 'HALT');
    await start(false);
    expect(state().phase).toBe('readonly');
    workspace.edit('a.asm', 'NOP');
    await workspace.save();
    expect(await text('a.asm')).toBe('HALT');
  });

  it('undoes a deletion without losing what was written afterwards', async () => {
    await fresh();
    await workspace.create('a.asm', 'NOP');
    await workspace.create('notas.md', 'antes');
    await workspace.remove('a.asm');
    await workspace.activate('notas.md');
    workspace.edit('notas.md', 'mucho después');
    await workspace.create('nuevo.md', 'otro');
    await workspace.undo();
    expect(await text('a.asm')).toBe('NOP');
    expect(await text('notas.md')).toBe('mucho después');
    expect(await text('nuevo.md')).toBe('otro');
  });

  it('can go back from going back, also after an import', async () => {
    await fresh();
    await workspace.create('mio.md', 'mío');
    const other = new MemoryVfs();
    await other.write('mio.md', new TextEncoder().encode('ajeno'));
    await workspace.adopt(await readProject(await exportProject(await other.contents(), 'Otro')));
    await workspace.activate('mio.md');
    workspace.edit('mio.md', 'ajeno y cambiado');
    await workspace.undo();
    expect(await text('mio.md')).toBe('mío');
    await workspace.redo();
    expect(await text('mio.md')).toBe('ajeno y cambiado');
    expect(state().name).toBe('Otro');
  });

  it('undoes and redoes several actions, one by one', async () => {
    await fresh();
    for (const name of ['a.md', 'b.md', 'c.md']) await workspace.create(name, name);
    const paths = async () => (await fs.list()).map(({ path }) => path).join(' ');
    await workspace.remove('a.md');
    await workspace.adopt(await readProject(await exportProject({ directories: [], files: [{ path: 'suyo.md', data: new Uint8Array() }] }, 'Otro')));
    await workspace.remove('suyo.md');
    const steps = ['suyo.md', 'b.md c.md', 'a.md b.md c.md'];
    for (const expected of steps) {
      await workspace.undo();
      expect(await paths()).toBe(expected);
    }
    expect(state()).toMatchObject({ name: 'Mi proyecto', undoable: null, redoable: 'el borrado de a.md' });
    for (const expected of ['b.md c.md', 'suyo.md', '']) {
      await workspace.redo();
      expect(await paths()).toBe(expected);
    }
    expect(state()).toMatchObject({ name: 'Otro', redoable: null });
    // Something new leaves nothing to do again.
    await workspace.undo();
    await workspace.remove('suyo.md');
    expect(state().redoable).toBeNull();
  });

  it('keeps for the undo what was written during an import', async () => {
    await fresh();
    await workspace.create('mio.md', 'uno');
    const { replaceAll } = fs;
    vi.spyOn(fs, 'replaceAll').mockImplementationOnce(async (contents) => {
      workspace.edit('mio.md', 'uno y dos');
      await replaceAll.call(fs, contents);
    });
    await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'Otro')));
    expect(session.getState().notice).toMatch(/mio\.md vuelve al pulsar «Deshacer»/);
    await workspace.undo();
    expect(await text('mio.md')).toBe('uno y dos');
    vi.restoreAllMocks();
  });

  it('puts two imports one after another', async () => {
    await fresh();
    await workspace.create('mio.md', 'mío');
    const project = async (name: string, waitStates: number) =>
      readProject(await exportProject({ directories: [], files: [{ path: `${name}.md`, data: new Uint8Array() }] }, name, { config: { ...INITIAL, waitStates }, identity: { id: name, name, description: '' } }));
    const [a, b] = [await project('A', 1), await project('B', 2)];
    await Promise.all([workspace.adopt(a), workspace.adopt(b)]);
    expect(state().name).toBe('B');
    await workspace.undo();
    expect(state()).toMatchObject({ name: 'A', active: null });
    expect(session.getState()).toMatchObject({ config: { waitStates: 1 }, identity: { name: 'A' } });
    await workspace.undo();
    expect(await text('mio.md')).toBe('mío');
  });

  it('saves the other files when one of them cannot be', async () => {
    await fresh();
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'dos');
    workspace.edit('a.md', 'x'.repeat(1024 * 1024 + 1));
    workspace.edit('b.md', 'cambiado');
    await workspace.save();
    expect(await text('b.md')).toBe('cambiado');
    expect(await text('a.md')).toBe('uno');
    expect(state()).toMatchObject({ unsaved: ['a.md'], error: 'a.md supera 1 MiB' });
  });

  it('copies a big project without reading all of it for each file', async () => {
    await fresh();
    const files = Array.from({ length: 900 }, (_, i) => ({ path: `${i}.md`, data: new Uint8Array(100) }));
    const read = vi.spyOn(fs, 'read');
    await workspace.adopt(await readProject(await exportProject({ directories: [], files }, 'Grande')));
    await workspace.remove('5.md');
    expect(read.mock.calls.length).toBeLessThan(5);
    vi.restoreAllMocks();
  });

  it('says the real cause when the simulator cannot check a machine', async () => {
    await fresh();
    await workspace.create('mio.asm', 'HALT');
    vi.spyOn(session, 'checkMachine').mockRejectedValue(new Error('roto'));
    expect(await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'Otro')))).toBe(false);
    expect(state().error).toMatch(/no se ha podido comprobar su máquina. roto/);
    vi.restoreAllMocks();
  });

  it('gives another name to what comes back if its place is taken', async () => {
    await fresh();
    await workspace.create('x.asm', 'HALT');
    await workspace.create('a.asm', 'vieja');
    await workspace.createFolder('d');
    await workspace.create('d/f.md', 'dentro');
    await workspace.remove('x.asm');
    await workspace.remove('a.asm');
    await workspace.remove('d');
    await workspace.create('A.asm', 'nueva');
    await workspace.create('D', 'ahora es un archivo');
    await workspace.undo();
    expect(session.getState().notice).toContain('«d» → «d (recuperado)»');
    expect(await text('d (recuperado)/f.md')).toBe('dentro');
    await workspace.undo();
    expect(await text('a (recuperado).asm')).toBe('vieja');
    expect(await text('A.asm')).toBe('nueva');
    await workspace.undo();
    expect(await text('x.asm')).toBe('HALT');
    expect(state()).toMatchObject({ undoable: null, error: null });
    // And it can all be done again.
    for (let i = 0; i < 3; i++) await workspace.redo();
    expect((await fs.list()).map(({ path }) => path).sort()).toEqual(['A.asm', 'D']);
  });

  it('gives back with redo a file created again in the same place', async () => {
    await fresh();
    await workspace.create('a.md', 'vieja');
    await workspace.remove('a.md');
    await workspace.create('a.md', 'nueva');
    await workspace.undo();
    expect(await text('a.md')).toBe('vieja');
    await workspace.redo();
    expect(await text('a.md')).toBe('nueva');
  });

  it('goes back a hundred steps, and says which ones it forgets', async () => {
    await fresh();
    await fs.replaceAll({ directories: [], files: Array.from({ length: 102 }, (_, i) => ({ path: `${i}.md`, data: new Uint8Array(1) })) });
    await start();
    session.dismissNotice();
    for (let i = 0; i < 100; i++) await workspace.remove(`${i}.md`);
    expect(session.getState().notice).toBeNull();
    await workspace.remove('100.md');
    expect(session.getState().notice).toMatch(/más antiguos ya no se pueden deshacer/);
    for (let i = 0; i < 100; i++) await workspace.undo();
    expect(state().undoable).toBeNull();
    expect((await fs.list()).length).toBe(101);
  });

  it('forgets the oldest steps when the copies are too big', async () => {
    await fresh();
    const machine = { config: INITIAL, identity: { id: 'm', name: 'm', description: '' } };
    const big = (name: string) => ({ name, machine, machines: [machine], experiments: [], notes: [], directories: [], files: Array.from({ length: 5 }, (_, i) => ({ path: `${name}${i}.bin`, data: new Uint8Array(3.9 * 1024 * 1024) })) });
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) await workspace.adopt(big(name));
    expect(state().name).toBe('f');
    expect(session.getState().notice).toMatch(/más antiguos/);
    let steps = 0;
    while (state().undoable && steps < 10) {
      await workspace.undo();
      steps++;
    }
    expect(steps).toBeGreaterThanOrEqual(3);
    expect(steps).toBeLessThan(6);
  });

  it('can still save and delete in a project that is over the limit', async () => {
    await fresh();
    await fs.replaceAll({ directories: [], files: Array.from({ length: 1050 }, (_, i) => ({ path: `${i}.md`, data: new Uint8Array(1) })) });
    await start();
    await workspace.activate('3.md');
    workspace.edit('3.md', 'más largo que antes');
    await workspace.save();
    expect(state()).toMatchObject({ unsaved: [], error: null });
    expect(await text('3.md')).toBe('más largo que antes');
    expect(await workspace.create('nuevo.md')).toBe(false);
    expect(await workspace.remove('3.md')).not.toBe(false);
    expect(state().entries).toHaveLength(1049);
  });

  it('does not make a text so big that it cannot be opened', async () => {
    await fresh();
    await workspace.create('a.md', 'x'.repeat(600 * 1024));
    expect(await workspace.replaceEverywhere('x', 'xx', true)).toBe(0);
    expect(state().error).toMatch(/demasiado grande/);
    expect(await text('a.md')).toHaveLength(600 * 1024);
  });

  it('can undo even if the project cannot be read again after the change', async () => {
    await fresh();
    await workspace.create('mio.md', 'mío');
    const { contents } = fs;
    vi.spyOn(fs, 'contents').mockImplementationOnce(() => contents.call(fs)).mockRejectedValueOnce(new Error('roto'));
    await workspace.remove('mio.md');
    vi.restoreAllMocks();
    await workspace.undo();
    expect(await text('mio.md')).toBe('mío');
  });

  it('keeps what was written while the list was being read, and names the right button', async () => {
    await fresh();
    await workspace.create('mio.md', 'uno');
    const project = await readProject(await exportProject({ directories: [], files: [{ path: 'mio.md', data: new Uint8Array([97]) }] }, 'Otro'));
    const { list } = fs;
    const typeWhenListing = (text: string) =>
      vi.spyOn(fs, 'list').mockImplementationOnce(async () => {
        workspace.edit('mio.md', text);
        return list.call(fs);
      });
    typeWhenListing('uno y dos');
    await workspace.adopt(project);
    vi.restoreAllMocks();
    session.dismissNotice();
    await workspace.activate('mio.md');
    typeWhenListing('a y b');
    await workspace.undo();
    vi.restoreAllMocks();
    expect(await text('mio.md')).toBe('uno y dos');
    // Not only in what can be done again, which any other action empties.
    expect(session.getState().notice).toContain('«mio (más reciente).md»');
    await workspace.save();
    await workspace.create('otro.md');
    await workspace.remove('otro.md');
    expect(state().redoable).toBeNull();
    expect(await text('mio (más reciente).md')).toBe('a y b');
  });

  it('keeps with its own tab what is written during an undo, even if it cannot be stored', async () => {
    await fresh();
    await workspace.create('mio.md', 'gato');
    await workspace.create('otro.md');
    await workspace.activate('mio.md');
    await workspace.replaceEverywhere('gato', 'perro', true);
    const { list, contents } = fs;
    for (const isUnreadable of [false, true]) {
      vi.spyOn(fs, 'write').mockRejectedValue(new Error('Sin espacio'));
      vi.spyOn(fs, 'create').mockRejectedValue(new Error('Sin espacio'));
      vi.spyOn(fs, 'list').mockImplementationOnce(async () => {
        workspace.edit('mio.md', `texto ${isUnreadable}`);
        return list.call(fs);
      });
      let reads = 0;
      vi.spyOn(fs, 'contents').mockImplementation(() => (isUnreadable && ++reads === 3 ? Promise.reject(new Error('roto')) : contents.call(fs)));
      await workspace.undo();
      const name = `mio (${isUnreadable ? 'sin guardar' : 'más reciente'}).md`;
      expect(state().unsaved).toEqual([name]);
      expect(state().tabs).toContain(name);
      expect(session.getState().notice).toContain(`«${name}»`);
      await workspace.save();
      expect(state()).toMatchObject({ unsaved: [name], error: 'Sin espacio' });
      vi.restoreAllMocks();
      // Nothing else can be done until it is stored.
      expect(await workspace.remove('otro.md')).toBe(true);
      expect(await text(name)).toBe(`texto ${isUnreadable}`);
      await workspace.undo();
      await workspace.activate('mio.md');
      if (!isUnreadable) await workspace.replaceEverywhere('gato', 'perro', true);
    }
  });

  it('never empties a file that the list does not show', async () => {
    await fresh();
    await workspace.create('n.md', 'MI TRABAJO');
    await workspace.remove('n.md');
    vi.spyOn(fs, 'list').mockRejectedValueOnce(new Error('roto'));
    await workspace.undo();
    expect(state().entries).toEqual([]);
    expect(await workspace.create('n.md')).toBe(false);
    expect(state().error).toMatch(/Ya existe/);
    expect(await text('n.md')).toBe('MI TRABAJO');
    // And now it is seen.
    expect(state().entries.map(({ path }) => path)).toEqual(['n.md']);
  });

  it('stores by itself, with a free name, what is written during each undo', async () => {
    await fresh();
    await workspace.create('mio.md', 'gato');
    const { list } = fs;
    for (const typed of ['uno', 'dos']) {
      await workspace.replaceEverywhere('gato', 'perro', true);
      vi.spyOn(fs, 'list').mockImplementationOnce(async () => {
        workspace.edit('mio.md', typed);
        return list.call(fs);
      });
      await workspace.undo();
      vi.restoreAllMocks();
      await vi.waitFor(() => expect(state().unsaved).toEqual([]));
    }
    expect(await text('mio (más reciente).md')).toBe('uno');
    expect(await text('mio (más reciente 2).md')).toBe('dos');
    // Once stored, it is a file like any other.
    await workspace.activate('mio (más reciente).md');
    workspace.edit('mio (más reciente).md', 'uno y más');
    await workspace.save();
    expect(await text('mio (más reciente).md')).toBe('uno y más');
    expect(state().entries).toHaveLength(3);
  });

  it('never puts what is written aside over a file that it could not know', async () => {
    for (const extension of ['md', 'asm']) {
      await fresh();
      await workspace.create(`n.${extension}`, '; gato');
      await workspace.create(`n (sin guardar).${extension}`, '; MI TRABAJO');
      await workspace.adopt(await readProject(await exportProject({ directories: [], files: [{ path: `n.${extension}`, data: new TextEncoder().encode('; ajeno') }] }, 'Otro')));
      await workspace.activate(`n.${extension}`);
      const { contents } = fs;
      vi.spyOn(fs, 'list').mockImplementationOnce(async () => {
        workspace.edit(`n.${extension}`, '; escrito');
        throw new Error('roto');
      });
      let reads = 0;
      vi.spyOn(fs, 'contents').mockImplementation(() => (++reads === 3 ? Promise.reject(new Error('roto')) : contents.call(fs)));
      await workspace.undo();
      // The names in the copy are known; one that nobody knows appears now.
      const [name] = state().unsaved;
      vi.restoreAllMocks();
      if (!(await fs.list()).some(({ path }) => path === name)) await fs.create(name!, new TextEncoder().encode('; de otro'));
      await workspace.activate(name!);
      // If it cannot be stored either, the exported copy has both.
      const other = await text(name!);
      vi.spyOn(fs, 'create').mockRejectedValue(new Error('Sin espacio'));
      const { files } = await readProject((await workspace.exportArchive())!);
      vi.restoreAllMocks();
      const exported = new Map(files.map(({ path, data }) => [path, new TextDecoder().decode(data)]));
      expect([exported.get(name!), exported.get(name!.replace(')', ') 2'))]).toEqual([other, '; escrito']);
      await workspace.save();
      expect(state().unsaved).toEqual([]);
      expect(state().active).toBe(name!.replace(')', ') 2'));
      expect(session.getState().file).toBe(extension === 'asm' ? state().active : null);
      expect(await text(state().active!)).toBe('; escrito');
      expect(await text(`n (sin guardar).${extension}`)).toBe('; MI TRABAJO');
      // From now on it is a file like any other.
      workspace.edit(state().active!, '; escrito y más');
      await workspace.save();
      expect(await text(state().active!)).toBe('; escrito y más');
    }
  });

  it('puts aside what is written in a folder that the undo removes', async () => {
    await fresh();
    await workspace.adopt(await readProject(await exportProject({ directories: ['d'], files: [{ path: 'd/n.md', data: new TextEncoder().encode('ajeno') }] }, 'Otro')));
    await workspace.activate('d/n.md');
    const { list } = fs;
    vi.spyOn(fs, 'list').mockImplementationOnce(async () => {
      workspace.edit('d/n.md', 'escrito');
      return list.call(fs);
    });
    await workspace.undo();
    vi.restoreAllMocks();
    await workspace.save();
    expect((await fs.list()).map(({ path }) => path)).toEqual(['n (más reciente).md']);
    expect(await text('n (más reciente).md')).toBe('escrito');
  });

  it('does not overwrite a file even if the list is wrong', async () => {
    await fresh();
    await workspace.create('n.md', 'MI TRABAJO');
    vi.spyOn(fs, 'list').mockResolvedValueOnce([]);
    expect(await workspace.create('n.md')).toBe(false);
    vi.restoreAllMocks();
    expect(await text('n.md')).toBe('MI TRABAJO');
  });

  it('never tells an editor to change before its text is known', async () => {
    await fresh();
    await workspace.create('n.md', 'gato');
    const seen: string[] = [];
    let { revision } = state();
    const stop = workspace.subscribe(() => {
      if (state().revision === revision) return;
      ({ revision } = state());
      seen.push(`${workspace.textOf('n.md')} ${workspace.isEditable('n.md')}`);
    });
    await workspace.replaceEverywhere('gato', 'perro', true);
    await workspace.undo();
    await workspace.redo();
    stop();
    expect(seen).toEqual(['perro true', 'gato true', 'perro true']);
    expect(workspace.isEditable('otro.md')).toBe(false);
  });

  it('keeps what is written while a tab closes', async () => {
    await fresh();
    await workspace.create('b.md', 'b');
    await workspace.create('a.md', 'uno');
    await start();
    expect(state()).toMatchObject({ active: 'a.md', tabs: ['b.md', 'a.md'] });
    const { read } = fs;
    vi.spyOn(fs, 'read').mockImplementationOnce(async (path) => {
      workspace.edit('a.md', 'uno y dos');
      return read.call(fs, path);
    });
    await workspace.close('a.md');
    expect(state()).toMatchObject({ active: 'b.md', tabs: ['b.md'], unsaved: [] });
    expect(await text('a.md')).toBe('uno y dos');
    vi.restoreAllMocks();
  });

  it('does not close a tab if the next one cannot be read', async () => {
    await fresh();
    await workspace.create('b.md', 'b');
    await workspace.create('a.md', 'uno');
    await start();
    vi.spyOn(fs, 'read').mockRejectedValueOnce(new Error('roto'));
    await workspace.close('a.md');
    vi.restoreAllMocks();
    expect(state()).toMatchObject({ active: 'a.md', tabs: ['b.md', 'a.md'], error: 'roto' });
    expect(workspace.textOf('a.md')).toBe('uno');
  });

  it('exports what the browser could not store, and says it', async () => {
    await fresh();
    await workspace.create('n.md', 'viejo');
    vi.spyOn(fs, 'write').mockRejectedValue(new Error('Sin espacio'));
    workspace.edit('n.md', 'trabajo nuevo');
    const archive = await workspace.exportArchive();
    vi.restoreAllMocks();
    const { files } = await readProject(archive!);
    expect(files.map(({ data }) => new TextDecoder().decode(data))).toEqual(['trabajo nuevo']);
    expect(state()).toMatchObject({ unsaved: ['n.md'], error: expect.stringContaining('no ha podido guardar n.md') });
  });

  it('goes back in a project with names that were accepted before', async () => {
    await fresh();
    await workspace.create('b.md', 'trabajo');
    await workspace.create('x.md');
    await workspace.create('ας.md');
    const { nodes } = fs as unknown as { nodes: Map<string, { path: string }> };
    for (const path of ['conin$.md', 'ασ.md']) nodes.set(path, { ...nodes.get('x.md')!, path });
    await workspace.remove('b.md');
    await workspace.undo();
    expect(state().error).toBeNull();
    expect(await text('b.md')).toBe('trabajo');
    expect((await fs.list()).map(({ path }) => path)).toEqual(expect.arrayContaining(['conin$.md', 'ας.md', 'ασ.md']));
  });

  it('tries again to store what did not fit after making room', async () => {
    await fresh();
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'dos');
    vi.spyOn(fs, 'write').mockRejectedValue(new Error('Sin espacio'));
    workspace.edit('b.md', 'escrito');
    await workspace.save();
    await workspace.remove('a.md');
    vi.restoreAllMocks();
    await vi.waitFor(() => expect(state().unsaved).toEqual([]));
    expect(await text('b.md')).toBe('escrito');
  });

  it('can store a text that does not grow in a project that is too big', async () => {
    await fresh();
    const data = new Uint8Array(5 * 1024 * 1024);
    const big = ['a', 'b', 'c', 'd', 'e'].map((name) => ({ path: `${name}.bin`, data }));
    await fs.replaceAll({ directories: [], files: [...big, { path: 'n.md', data: new TextEncoder().encode('largo') }] });
    await start();
    await workspace.activate('n.md');
    workspace.edit('n.md', 'corto');
    await workspace.save();
    expect(state()).toMatchObject({ unsaved: [], error: null });
    expect(await text('n.md')).toBe('corto');
  });

  it('can delete another file to make room, without losing what is not saved', async () => {
    await fresh();
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'dos');
    vi.spyOn(fs, 'write').mockRejectedValue(new Error('Sin espacio'));
    workspace.edit('b.md', 'escrito');
    await workspace.save();
    expect(await workspace.remove('a.md')).toBe(true);
    expect(state().unsaved).toEqual(['b.md']);
    expect(workspace.textOf('b.md')).toBe('escrito');
    vi.restoreAllMocks();
    await workspace.save();
    expect(await text('b.md')).toBe('escrito');
    await workspace.undo();
    expect(await text('a.md')).toBe('uno');
  });

  it('keeps what was written after the action that is undone', async () => {
    await fresh();
    await workspace.create('a.md', 'gato');
    await workspace.create('b.md', 'gato');
    await workspace.create('otro.md', 'x');
    await workspace.replaceEverywhere('gato', 'perro', true);
    workspace.edit('a.md', 'perro y una hora de trabajo');
    await workspace.undo();
    expect(await text('a.md')).toBe('gato');
    expect(await text('b.md')).toBe('gato');
    expect(await text('a (más reciente).md')).toBe('perro y una hora de trabajo');
    expect(session.getState().notice).toContain('«a.md» → «a (más reciente).md»');
    // A new action empties what could be done again. The work goes on there.
    await workspace.remove('otro.md');
    expect(state().redoable).toBeNull();
    expect(await text('a (más reciente).md')).toBe('perro y una hora de trabajo');
  });

  it('comes back with a valid name in any case', async () => {
    const long = Array.from({ length: 3 }, () => 'c'.repeat(75)).join('/');
    for (const path of [`a.${'e'.repeat(77)}`, `${'😀'.repeat(38)}.md`, `${long}/abcdef.md`]) {
      await fresh();
      const directories = path.includes('/') ? [long.slice(0, 75), long.slice(0, 151), long] : [];
      await fs.replaceAll({ directories, files: [{ path, data: new TextEncoder().encode('vieja') }] });
      await start();
      await workspace.remove(path);
      await workspace.create(path, 'nueva');
      await workspace.undo();
      expect(state()).toMatchObject({ error: null, undoable: null });
      const texts = await Promise.all((await fs.list()).filter(({ type }) => type === 'file').map(({ path: file }) => text(file)));
      expect(texts.sort()).toEqual(['nueva', 'vieja']);
      // Where there is no room for the mark, at the top, with its extension.
      if (path.startsWith(long)) expect((await fs.list()).map((entry) => entry.path)).toContain('abcdef (más reciente).md');
    }
  });

  it('does not rename, delete or replace while something could not be saved', async () => {
    await fresh();
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'dos');
    vi.spyOn(fs, 'write').mockRejectedValue(new Error('Sin espacio'));
    workspace.edit('b.md', 'escrito');
    expect(await workspace.rename('b.md', 'c.md')).toBe(false);
    expect(await workspace.remove('b.md')).toBe(false);
    await workspace.undo();
    expect(state()).toMatchObject({ unsaved: ['b.md'], error: expect.stringContaining('Sin espacio') });
    expect(workspace.textOf('b.md')).toBe('escrito');
    vi.restoreAllMocks();
    expect(await workspace.rename('b.md', 'c.md')).toBe(true);
    expect((await fs.list()).map(({ path }) => path)).toEqual(['a.md', 'c.md']);
    expect(await text('c.md')).toBe('escrito');
  });

  it('keeps what is written while a file is being renamed', async () => {
    await fresh();
    await workspace.create('a.md', 'uno');
    const renaming = workspace.rename('a.md', 'b.md');
    await Promise.resolve();
    workspace.edit('a.md', 'dos');
    expect(await renaming).toBe(true);
    await workspace.save();
    expect((await fs.list()).map(({ path }) => path)).toEqual(['b.md']);
    expect(await text('b.md')).toBe('dos');
  });
});
