import { zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import type { Outcome, Plan } from '../../../src/experiments/experiment';
import { Experiments, MAX_EXPERIMENTS } from '../../../src/experiments/experiments';
import type { RunPlan } from '../../../src/experiments/run';
import { runPlan } from '../../../src/experiments/runner';
import { exportProject, LIMITS, readProject } from '../../../src/project/project-zip';
import { MemoryVfs } from '../../../src/project/vfs-memory';
import { Workspace } from '../../../src/project/workspace';
import { INITIAL, newIdentity } from '../../../src/simulator/machine';
import { Session } from '../../../src/simulator/session';
import { LocalWorker } from '../local-worker';
import { wasm } from '../wasm';

const local: RunPlan = (plan, progress) => runPlan(wasm, plan, { now: () => 0, progress });
const MACHINES = [{ config: INITIAL, identity: newIdentity('A') }, { config: { ...INITIAL, waitStates: 4 }, identity: newIdentity('B') }];

/** One stored value, which can fail. */
function memory(initial?: unknown) {
  return {
    value: initial,
    fails: false,
    read() {
      return Promise.resolve(structuredClone(this.value));
    },
    write(value: unknown) {
      if (this.fails) return Promise.reject(new Error('sin espacio'));
      this.value = structuredClone(value);
      return Promise.resolve();
    },
  };
}

async function open(store = memory(), run = local, writable = true) {
  const session = new Session(() => new LocalWorker());
  await session.start();
  session.setSource('MOV R1, #7\nHALT');
  const experiments = new Experiments(session, () => Promise.resolve(store as never), run);
  await experiments.start(writable);
  return { session, store, experiments };
}

describe('The experiments', () => {
  it('stay, each one with its project', async () => {
    const { experiments, store } = await open();
    const id = await experiments.run('uno', MACHINES);
    await experiments.run('dos', MACHINES);
    await vi.waitFor(() => expect(experiments.isPending).toBe(false));
    const again = await open(store);
    expect(again.experiments.getState().entries).toEqual(experiments.getState().entries);
    expect(again.experiments.of('uno').map((item) => item.id)).toEqual([id]);
    expect(again.experiments.of('uno')[0]!.program.source).toBe('MOV R1, #7\nHALT');
  });

  it('does not change the program that is open', async () => {
    const { experiments, session } = await open();
    await session.step('cycle');
    const before = session.getState();
    await experiments.run('uno', MACHINES);
    expect(session.getState()).toBe(before);
  });

  it('repeating tells true figures from invented ones', async () => {
    const { experiments, store } = await open();
    const id = (await experiments.run('uno', MACHINES))!;
    await experiments.repeat(id);
    expect(experiments.getState().entries[0]!.check).toBe('same');
    await vi.waitFor(() => expect(experiments.isPending).toBe(false));
    const saved = store.value as { entries: { document: { runs: { counts: { cycles: number } }[]; engine: { timingVersion: number } } }[] };
    saved.entries[0]!.document.runs[1]!.counts.cycles--;
    const lied = await open(memory(structuredClone(saved)));
    await lied.experiments.repeat(id);
    expect(lied.experiments.getState().entries[0]!.check).toBe('different');
    // The figures that were stored are not replaced.
    expect(lied.experiments.getState().entries[0]!.document.runs).toEqual(saved.entries[0]!.document.runs);
    // Another version of the simulator does not make them true, nor false.
    const program = structuredClone(saved) as unknown as { entries: { document: { program: { sha256: string }; engine: { timingVersion: number } } }[] };
    program.entries[0]!.document.engine.timingVersion = 1;
    program.entries[0]!.document.program.sha256 = 'a'.repeat(64);
    const changed = await open(memory(program));
    await changed.experiments.repeat(id);
    expect(changed.experiments.getState().entries[0]!.check).toBe('different');
    saved.entries[0]!.document.engine.timingVersion = 1;
    const old = await open(memory(saved));
    await old.experiments.repeat(id);
    expect(old.experiments.getState().entries[0]!.check).toBe('other-engine');
    // The key has the version inside, so it cannot be the same.
    Object.assign(saved.entries[0]!.document.runs[1]!, { key: 'b'.repeat(64) }).counts.cycles++;
    const equal = await open(memory(saved));
    await equal.experiments.repeat(id);
    expect(equal.experiments.getState().entries[0]!.check).toBe('same');
  });

  it('one at a time, and a cancelled or failed one leaves nothing', async () => {
    const run: RunPlan = (_plan: Plan, _progress, signal) => new Promise<Outcome>((_, reject) => signal.addEventListener('abort', () => reject(new Error('Experimento cancelado'))));
    const { experiments } = await open(memory(), run);
    const first = experiments.run('uno', MACHINES);
    expect(experiments.getState().running).not.toBeNull();
    await experiments.run('uno', MACHINES);
    expect(experiments.getState()).toMatchObject({ error: 'Ya hay un experimento en marcha', running: { of: 2 } });
    experiments.cancel();
    expect(await first).toBeNull();
    expect(experiments.getState()).toMatchObject({ entries: [], running: null, error: 'Experimento cancelado' });
  });

  it('a deleted one comes back to its place', async () => {
    const { experiments } = await open();
    for (let i = 0; i < 3; i++) await experiments.run('uno', MACHINES);
    const { entries } = experiments.getState();
    experiments.remove(entries[1]!.document.id);
    expect(experiments.getState().entries).toHaveLength(2);
    experiments.restore(entries[1]!.document.id);
    expect(experiments.getState()).toMatchObject({ entries, removed: [] });
  });

  it('there are never too many, whatever the order', async () => {
    let release = () => {};
    const slow: RunPlan = async (...args) => {
      await new Promise<void>((resolve) => (release = resolve));
      return local(...args);
    };
    const { experiments } = await open(memory(), slow);
    const first = experiments.run('uno', MACHINES);
    release();
    await first;
    const [document] = experiments.of('uno');
    const others = (length: number, from = 0) => Array.from({ length }, (_, i) => ({ ...document!, id: `n${from + i}` }));
    experiments.remove(document!.id);
    experiments.adopt('uno', others(MAX_EXPERIMENTS));
    experiments.restore(document!.id);
    expect(experiments.getState().entries).toHaveLength(MAX_EXPERIMENTS);
    expect(experiments.getState()).toMatchObject({ error: expect.stringMatching(/Solo caben/) });
    // As the message says: without another one, it comes back.
    experiments.remove('n1');
    experiments.restore(document!.id);
    expect(experiments.of('uno')).toContainEqual(document);
    expect(experiments.getState().removed.map(({ entry }) => entry.document.id)).toEqual(['n1']);
    experiments.remove('n0');
    const second = experiments.run('uno', MACHINES);
    experiments.adopt('uno', others(1, 100));
    release();
    expect(await second).toBeNull();
    expect(experiments.getState().entries).toHaveLength(MAX_EXPERIMENTS);
  });

  it('never keep the files from being exported', async () => {
    const { experiments, session } = await open();
    await experiments.run('default', MACHINES);
    const [document] = experiments.of('default');
    const fs = new MemoryVfs();
    const workspace = new Workspace(session, () => Promise.resolve({ fs, writable: true }), null, null, null, experiments);
    await workspace.start();
    await workspace.create('a.md', 'mío');
    const read = async () => readProject((await workspace.exportArchive())!);
    expect((await read()).experiments).toHaveLength(1);
    expect(workspace.getState().error).toBeNull();
    // Too large for the format.
    experiments.adopt('default', [{ ...document!, id: 'x', program: { ...document!.program, source: 'a'.repeat(LIMITS.experimentBytes) } }]);
    const { files, experiments: list } = await read();
    expect(files.map(({ path }) => path)).toEqual(['a.md']);
    expect(list).toEqual([]);
    expect(workspace.getState().error).toMatch(/no lleva los experimentos .*Comparación/);
  });

  it('it is said that the exported file goes without those that cannot be read', async () => {
    const { experiments, session } = await open(memory({ version: 9 }));
    expect(session.getState().notice).toMatch(/No se tocan, pero no irán/);
    const workspace = new Workspace(session, () => Promise.resolve({ fs: new MemoryVfs(), writable: true }), null, null, null, experiments);
    await workspace.start();
    expect(await workspace.exportArchive()).not.toBeNull();
    expect(workspace.getState().error).toMatch(/no lleva los experimentos, porque no se pueden leer/);
  });

  it('those of another project are never taken for its own, although the page forgets which one it was', async () => {
    const store = memory();
    const fs = new MemoryVfs();
    const enter = async () => {
      const { experiments, session } = await open(store);
      const workspace = new Workspace(session, () => Promise.resolve({ fs, writable: true }), null, null, null, experiments);
      await workspace.start();
      return { experiments, workspace };
    };
    const first = await enter();
    await first.experiments.run('default', MACHINES);
    const archive = await exportProject({ directories: [], files: [{ path: 'b.md', data: new Uint8Array(1) }] }, 'Otro');
    await first.workspace.adopt(await readProject(archive));
    await vi.waitFor(() => expect(first.experiments.isPending).toBe(false));
    const second = await enter();
    expect(second.workspace.getState().project).toBe(first.workspace.getState().project);
    expect(second.experiments.getState().entries).toHaveLength(1);
    expect((await readProject((await second.workspace.exportArchive())!)).experiments).toEqual([]);
  });

  it('the project is remembered as soon as its files are there', async () => {
    const { experiments, session } = await open();
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
    const fs = new MemoryVfs();
    const workspace = new Workspace(session, () => Promise.resolve({ fs, writable: true }), storage, null, null, experiments);
    await workspace.start();
    const seen: unknown[] = [];
    const { list } = fs;
    vi.spyOn(fs, 'list').mockImplementationOnce(() => {
      seen.push((JSON.parse(values.get('asturia-silicon:workspace')!) as { project: string }).project);
      return list.call(fs);
    });
    await workspace.adopt(await readProject(await exportProject({ directories: [], files: [] }, 'Otro')));
    expect(seen).toEqual([workspace.getState().project]);
    expect(seen).not.toEqual(['default']);
  });

  it('do not stay opening if the project cannot be opened', async () => {
    const session = new Session(() => new LocalWorker());
    const experiments = new Experiments(session, () => Promise.resolve(memory() as never), local);
    await new Workspace(session, () => Promise.reject(new Error('no')), null, null, null, experiments).start();
    expect(experiments.getState().phase).toBe('unavailable');
  });

  it('says that they are not stored, and tries again', async () => {
    const { experiments, store } = await open();
    store.fails = true;
    await experiments.run('uno', MACHINES);
    await vi.waitFor(() => expect(experiments.getState().unsaved).toMatch(/sin espacio/));
    expect(experiments.isPending).toBe(true);
    expect(experiments.getState().entries).toHaveLength(1);
    store.fails = false;
    await experiments.save();
    expect(experiments.getState().unsaved).toBeNull();
    expect(experiments.isPending).toBe(false);
  });

  it('what cannot be read is left as it is, and a guest window writes nothing', async () => {
    const strange = { version: 9, entries: [] };
    const newer = await open(memory(strange));
    expect(newer.experiments.getState().phase).toBe('unavailable');
    await newer.experiments.run('uno', MACHINES);
    newer.experiments.adopt('uno', []);
    expect(newer.store.value).toEqual(strange);
    const guest = await open(memory(), local, false);
    expect(await guest.experiments.run('uno', MACHINES)).toBeNull();
    expect(guest.store.value).toBeUndefined();
  });

  it('go with the exported project, and come as not checked', async () => {
    const { experiments } = await open();
    await experiments.run('uno', MACHINES);
    const archive = await exportProject({ directories: [], files: [] }, 'P', MACHINES[0], [MACHINES[0]!], experiments.of('uno'));
    const { experiments: read, machines } = await readProject(archive);
    expect(read).toEqual(experiments.of('uno'));
    expect(machines).toHaveLength(1);
    experiments.adopt('dos', read);
    const [copy, original] = experiments.getState().entries;
    expect(copy).toMatchObject({ project: 'dos', check: 'imported' });
    expect(copy!.document.id).not.toBe(original!.document.id);
  });

  it('in a project, too many, repeated or too large ones are rejected', async () => {
    const { experiments } = await open();
    await experiments.run('uno', MACHINES);
    const [document] = experiments.of('uno');
    const many = (length: number, change = {}) => Array.from({ length }, (_, i) => ({ ...document!, id: `n${i}`, ...change }));
    const exported = (list: typeof document[], files = 0) =>
      exportProject({ directories: [], files: Array.from({ length: files }, (_, i) => ({ path: `${i}`, data: new Uint8Array() })) }, 'P', MACHINES[0], MACHINES, list as never);
    await expect(exported(many(LIMITS.experiments))).resolves.toBeDefined();
    await expect(exported(many(LIMITS.experiments + 1))).rejects.toThrow(/Lista de experimentos/);
    await expect(exported(many(2, { id: 'x' }))).rejects.toThrow(/mismo identificador/);
    // They do not take the place of a file.
    await expect(exported(many(1), LIMITS.entries)).resolves.toBeDefined();
    // The longest programs can still be exported.
    const longest = { program: { ...document!.program, source: ';\n'.repeat(128 * 1024) } };
    const { experiments: read } = await readProject(await exported(many(LIMITS.experiments, longest)));
    expect(read).toHaveLength(LIMITS.experiments);
  });

  it('a small archive with huge experiments is rejected before reading it', async () => {
    const bomb = zipSync({ 'manifest.json': new Uint8Array(1), 'experiments.json': new Uint8Array(LIMITS.experimentBytes - 1) }, { level: 9 });
    await expect(readProject(bomb)).rejects.toThrow(/bomba/);
  });

  it('an imported one is never taken for one that was deleted and came back', async () => {
    const { experiments } = await open();
    const id = (await experiments.run('uno', MACHINES))!;
    const [document] = experiments.of('uno');
    experiments.remove(id);
    const altered = structuredClone(document!);
    altered.runs[0]!.counts.cycles--;
    experiments.adopt('dos', [altered]);
    experiments.restore(id);
    await experiments.repeat(id);
    expect(experiments.getState().entries.map(({ project, check }) => [project, check]).sort()).toEqual([['dos', 'imported'], ['uno', 'same']]);
  });

  it('those that do not fit are told, and never replace others', async () => {
    const { experiments, session } = await open();
    await experiments.run('uno', MACHINES);
    const [document] = experiments.of('uno');
    experiments.adopt('dos', Array.from({ length: MAX_EXPERIMENTS }, (_, i) => ({ ...document!, id: `n${i}` })));
    expect(experiments.getState().entries).toHaveLength(MAX_EXPERIMENTS);
    expect(experiments.of('uno')).toEqual([document]);
    expect(session.getState().notice).toMatch(/No se han importado 1 experimento/);
    expect(await experiments.run('uno', MACHINES)).toBeNull();
    expect(experiments.getState().error).toMatch(/Solo caben 50/);
  });
});
