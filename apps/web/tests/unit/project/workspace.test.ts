import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportProject, readProject } from '../../../src/project/project-zip';
import { contentsOf } from '../../../src/project/vfs';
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
    const project = await readProject(await exportProject(await contentsOf(other), 'Ajeno', { config: { ...INITIAL, isa: 'rv32i', cpu: 'pipeline', caches: CACHED }, identity: { id: 'x', name: 'Rápida', description: '' } }));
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
    const project = await readProject(await exportProject({ directories: [], files: [] }, 'Vacío'));
    await workspace.adopt(project);
    expect(state()).toMatchObject({ name: 'Vacío', entries: [], active: null });
    await workspace.undo();
    expect(await text('mio.asm')).toBe('HALT');
    expect(state()).toMatchObject({ name: 'Mi proyecto', undoable: 'la vuelta atrás' });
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
    await workspace.undo();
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
    await workspace.adopt(await readProject(await exportProject(await contentsOf(other), 'Otro')));
    await workspace.activate('mio.md');
    workspace.edit('mio.md', 'ajeno y cambiado');
    await workspace.undo();
    expect(await text('mio.md')).toBe('mío');
    await workspace.undo();
    expect(await text('mio.md')).toBe('ajeno y cambiado');
    expect(state().name).toBe('Otro');
  });

  it('does not rename, delete or replace while something could not be saved', async () => {
    await fresh();
    await workspace.create('a.md', 'uno');
    await workspace.create('b.md', 'dos');
    vi.spyOn(fs, 'write').mockRejectedValue(new Error('Sin espacio'));
    workspace.edit('b.md', 'escrito');
    expect(await workspace.rename('b.md', 'c.md')).toBe(false);
    expect(await workspace.remove('a.md')).toBe(false);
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
