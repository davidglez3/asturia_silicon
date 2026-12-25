import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Recovery } from '../../../src/simulator/recovery';
import { Session, type Storage } from '../../../src/simulator/session';
import { SPACE_IDS, SPACES, Spaces } from '../../../src/spaces/spaces';
import { LocalWorker } from '../local-worker';
import { CACHED, NO_CACHE } from '../wasm';

function memory(): Storage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return { values, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

let storage: ReturnType<typeof memory>;
let session: Session;
let spaces: Spaces;
let recovery: Recovery;

/** Opens the page, again if there was one. */
async function start() {
  spaces?.flush();
  session?.dispose();
  session = new Session(() => new LocalWorker(), storage);
  spaces = new Spaces(session, storage);
  recovery = new Recovery(session, storage);
  await session.start();
  recovery.start();
}
const current = () => spaces.getState().spaces[spaces.getState().active];
const machine = () => session.getState().snapshot!.machine;

beforeEach(async () => {
  storage = memory();
  await start();
});
afterEach(() => {
  spaces.flush();
  session.dispose();
});

describe('Spaces', () => {
  it('arranges each one on its own', () => {
    spaces.show('events', false);
    spaces.resize('program', 500);
    session.setBase('dec');
    spaces.open('memory');
    expect(session.getState().base).toBe('hex');
    expect(current()).toEqual(SPACES.memory.initial);
    session.showMemory(0x100);
    spaces.showScale('cpu');
    spaces.open('computer');
    expect(session.getState()).toMatchObject({ base: 'dec', memoryAddress: 0 });
    expect(current()).toMatchObject({ scale: 'system', base: 'dec', sizes: { program: 500 } });
    expect(current().panels).not.toContain('events');
    spaces.open('memory');
    expect(session.getState()).toMatchObject({ base: 'hex', memoryAddress: 0x100 });
    expect(current().scale).toBe('cpu');
  });

  it('comes back after closing the page, except what is damaged', async () => {
    spaces.open('debugging');
    spaces.show('devices', true);
    spaces.resize('scene', 70);
    session.setBase('bin');
    session.showMemory(0x200);
    spaces.camera('debugging').current = {
      labels: false, isolated: true, jump: null,
      place: { detail: 'system', pose: { position: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 0 } } },
    };
    const before = spaces.getState();
    await start();
    expect(spaces.getState()).toMatchObject({ active: 'debugging', spaces: before.spaces, moved: false });
    expect(session.getState()).toMatchObject({ base: 'bin', memoryAddress: 0x200 });
    expect(spaces.camera('debugging').current).toMatchObject({ labels: false, isolated: true, place: { pose: { position: { x: 1, y: 2, z: 3 } } } });
    // The view must take it for the scale that is being shown.
    expect(spaces.camera('debugging').current.jump).toBe(spaces.getState().jumps.debugging);

    const saved = JSON.parse(storage.values.get('asturia-silicon:spaces')!);
    saved.active = 'constructor';
    saved.spaces.debugging = { ...saved.spaces.debugging, scale: 'logic', panels: ['memory', 'nothing'], sizes: { program: 1e9, hardware: 'x', scene: -5 }, memoryAddress: null };
    saved.spaces.memory = 7;
    saved.cameras.debugging.place.pose.position.x = 'far';
    spaces.flush();
    storage.values.set('asturia-silicon:spaces', JSON.stringify(saved));
    const damaged = new Spaces(session, storage).getState();
    expect(damaged.active).toBe('computer');
    expect(damaged.spaces.memory).toEqual(SPACES.memory.initial);
    expect(damaged.spaces.debugging).toMatchObject({ scale: 'system', panels: ['memory'], sizes: { program: 1400, hardware: 280, scene: 25 }, memoryAddress: 0 });
    for (const text of ['', '{', '[]', 'null', '{"version":2,"active":"memory"}']) {
      storage.values.set('asturia-silicon:spaces', text);
      expect(new Spaces(session, storage).getState().active).toBe('computer');
    }
  });

  it('changes many times without moving the machine or leaving anything behind', async () => {
    await session.step('cycle');
    const { snapshot, source, config } = session.getState();
    const initial = spaces.getState().spaces;
    for (let i = 0; i < 600; i++) spaces.open(SPACE_IDS[(i * 7 + 1) % SPACE_IDS.length]!);
    spaces.open('computer');
    await session.pause();
    expect(machine()).toEqual(snapshot!.machine);
    expect(session.getState()).toMatchObject({ source, config, dirty: false });
    expect(spaces.getState().spaces).toEqual(initial);
  });

  it('pauses the computer when nobody would see it, and goes back where it was', async () => {
    session.setSource('aqui: JMP aqui');
    spaces.open('processor');
    await session.run();
    spaces.open('memory');
    expect(session.getState().running).toBe(true);
    spaces.showScale('logic');
    await vi.waitFor(() => expect(session.getState().running).toBe(false));
    expect(spaces.getState().active).toBe('electronics');
    spaces.showScale('die');
    expect(spaces.getState()).toMatchObject({ active: 'memory', moved: true });
    expect(current()).toMatchObject({ scale: 'die', view: '3d' });
    // The programming space has no scene in which to show a scale.
    spaces.open('programming');
    spaces.showScale('cmos');
    spaces.showScale('system');
    expect(spaces.getState().active).toBe('computer');
  });

  it('puts a space as at the start, and only that one', () => {
    spaces.open('processor');
    spaces.show('registers', false);
    spaces.open('memory');
    spaces.show('memory', false);
    session.setBase('dec');
    spaces.restore();
    expect(current()).toEqual(SPACES.memory.initial);
    expect(session.getState().base).toBe('hex');
    spaces.open('processor');
    expect(current().panels).not.toContain('registers');
  });

  it('keeps the address inside a smaller memory', async () => {
    spaces.open('memory');
    session.showMemory(0xff00);
    spaces.open('computer');
    await session.setConfig({ ramSize: 4096 });
    spaces.open('memory');
    expect(session.getState().memoryAddress).toBe(4096 - 256);
    expect(current().memoryAddress).toBe(4096 - 256);
  });
});

describe('what is remembered of the machine', () => {
  it('recovers its configuration, the example and the breakpoints', async () => {
    await session.openExample('04-bucle');
    session.setBreakpointLines([3]);
    await session.setConfig({ cpu: 'pipeline', caches: CACHED, waitStates: 4, ramSize: 4096 });
    session.setSpeed('max');
    await session.setTrace('summary');
    const { config } = session.getState();
    await start();
    expect(session.getState()).toMatchObject({ config, speed: 'max', trace: 'summary', exampleId: '04-bucle', breakpointLines: [3], dirty: false });
    // What the user writes goes before an example, with its own breakpoints.
    session.setSource('NOP\nNOP\nHALT');
    session.setBreakpointLines([2]);
    await start();
    expect(session.getState()).toMatchObject({ source: 'NOP\nNOP\nHALT', breakpointLines: [2], exampleId: null });
    await session.openExample('01-suma');
    await start();
    expect(session.getState()).toMatchObject({ source: 'NOP\nNOP\nHALT', breakpointLines: [] });
  });

  it('ignores a damaged configuration', async () => {
    storage.values.set('asturia-silicon:machine', '{"ramSize":1e9,"waitStates":-1,"cpu":"x","cache":1,"speed":0,"trace":"todo"}');
    storage.values.set('asturia-silicon:loose', '{"exampleId":"../x","breakpointLines":[0.5]}');
    await start();
    expect(session.getState()).toMatchObject({
      phase: 'ready', speed: 2, trace: 'full', exampleId: '01-suma', breakpointLines: [],
      config: { ramSize: 65536, waitStates: 0, cpu: 'multicycle', caches: NO_CACHE },
      notice: expect.stringMatching(/procesador, RAM, espera, caché/),
    });
  });
});

describe('totals of events', () => {
  it('says when something is missing in them', async () => {
    const complete = () => session.getState().snapshot!.countsEverything;
    await session.step('cycle');
    expect(complete()).toBe(true);
    await session.setTrace('off');
    await session.step('cycle');
    await session.setTrace('summary');
    expect(complete()).toBe(false);
    await session.reset();
    expect(complete()).toBe(true);
  });
});

describe('Recovery', () => {
  const KEY = 'asturia-silicon:point';
  const stored = () => vi.waitFor(() => expect(storage.values.get(KEY)).toBeTruthy());

  it('goes back to the same state, on every processor, only when asked', async () => {
    for (const cpu of ['multicycle', 'pipeline', 'pipeline-stalls'] as const) {
      await session.setConfig({ cpu, caches: CACHED, waitStates: 2 });
      await session.openExample('04-bucle');
      // Neither this nor the breakpoints may change where it arrives.
      session.setBreakpointLines([3, 4]);
      for (let i = 0; i < 40; i++) await session.step('cycle');
      await session.step('phase');
      const { snapshot } = session.getState();
      storage.values.delete(KEY);
      await session.step('phase');
      await stored();
      const left = session.getState().snapshot!;
      expect(left.machine).not.toEqual(snapshot!.machine);
      await start();
      expect(machine().cycles).toBe(0);
      expect(recovery.getState()).toEqual({ offer: 40, phase: 'idle' });
      await recovery.accept();
      expect(recovery.getState()).toEqual({ offer: null, phase: 'idle' });
      const now = session.getState();
      expect(now).toMatchObject({ running: false, breakpointLines: [3, 4] });
      expect(now.snapshot).toMatchObject({ machine: left.machine, memory: left.memory, caches: left.caches, counts: left.counts, recent: left.recent });
    }
  });

  it('is not offered for another program or machine, nor after starting again', async () => {
    await session.step('instruction');
    await stored();
    await start();
    expect(recovery.getState().offer).toBeGreaterThan(0);
    await session.openExample('04-bucle');
    expect(recovery.getState().offer).toBeNull();
    await session.openExample('01-suma');
    expect(recovery.getState().offer).toBeGreaterThan(0);
    await session.setConfig({ waitStates: 1 });
    expect(recovery.getState().offer).toBeNull();
    // Executing something forgets the last time.
    await session.step('instruction');
    await stored();
    await session.reset();
    expect(recovery.getState().offer).toBeNull();
    expect(storage.values.get(KEY)).toBe('');
  });

  it('does not promise what it cannot repeat', async () => {
    await session.openExample('11-consola');
    await session.type('a');
    await session.step('instruction');
    await new Promise((done) => setTimeout(done, 350));
    expect(storage.values.get(KEY) ?? '').toBe('');
    // A state that does not coincide is not shown as if it did.
    await session.reset();
    await session.step('instruction');
    await stored();
    const saved = JSON.parse(storage.values.get(KEY)!);
    storage.values.set(KEY, JSON.stringify({ ...saved, point: { ...saved.point, hash: '0' } }));
    await start();
    await recovery.accept();
    expect(recovery.getState()).toEqual({ offer: null, phase: 'failed' });
    expect(machine().cycles).toBe(0);
    storage.values.set(KEY, JSON.stringify({ ...saved, point: { ...saved.point, cycles: 1e12 } }));
    await start();
    await recovery.accept();
    expect(recovery.getState().phase).toBe('failed');
  });

  it('does not take the state of a program for that of the text being written', async () => {
    await session.step('instruction');
    session.setSource(`${session.getState().source}\nNOP`);
    await new Promise((done) => setTimeout(done, 350));
    expect(storage.values.get(KEY) ?? '').toBe('');
    await start();
    expect(recovery.getState().offer).toBeNull();
  });

  it('dismissing it is for ever', async () => {
    await session.step('cycle');
    await stored();
    await start();
    recovery.dismiss();
    await start();
    expect(recovery.getState().offer).toBeNull();
  });
});
