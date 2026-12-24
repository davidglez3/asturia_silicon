import { InstancedMesh, LineSegments, Material, Mesh, type BufferGeometry } from 'three';
import { Color } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Board, LAYOUT } from '../../src/rendering/board';
import { CELL_COUNT, cells, pulses, type CellsId } from '../../src/rendering/model';
import { COMPONENT_IDS } from '../../src/simulator/components';
import { Session } from '../../src/simulator/session';
import { LocalWorker } from './local-worker';

let session: Session;
const snapshot = () => session.getState().snapshot!;
const sequence = () => snapshot().events.at(-1)?.sequence ?? -1;

beforeEach(async () => {
  session = new Session(() => new LocalWorker());
  await session.start();
});
afterEach(() => session.dispose());

async function load(source: string) {
  session.setSource(source);
  expect(await session.load()).toBe(true);
}

describe('cells', () => {
  it('show the real bits of every group', async () => {
    await load('LI R3, #0x80000001\nSUB R4, R0, R3\nHALT');
    for (let i = 0; i < 3; i++) await session.step('instruction');
    const state = cells(snapshot());
    for (const id of Object.keys(CELL_COUNT) as CellsId[]) {
      expect(state[id], id).toHaveLength(CELL_COUNT[id]);
    }
    const number = (levels: string[]) => parseInt(levels.join(''), 2);
    const { machine } = snapshot();
    expect(number(state['cpu.pc'])).toBe(12);
    expect(number(state['cpu.ir'])).toBe(machine.instructionRegister);
    machine.registers.forEach((value, i) => {
      expect(number(state['cpu.regs'].slice(i * 32, i * 32 + 32))).toBe(value);
    });
    const { z, n, c, v } = machine.flags;
    expect(state['cpu.flags']).toEqual([z, n, c, v].map((flag) => (flag ? '1' : '0')));
    // SUB has just finished: Writeback and Latch.
    expect(state['cpu.control']).toEqual(['0', '0', '0', '0', '1']);
    expect(state.clock).toEqual(['0', '0', '1']);
    expect(state.ram.slice(0, 6)).toEqual(['1', '1', '1', '1', '0', '0']);
  });

  it('distinguish an idle bus from a bus with zeros', async () => {
    await load('NOP\nHALT');
    expect(new Set(cells(snapshot())['bus.address'])).toEqual(new Set(['Z']));
    await session.step('phase');
    const state = cells(snapshot());
    expect(new Set(state['bus.address'])).toEqual(new Set(['0']));
    expect(new Set(state['bus.data'])).toEqual(new Set(['Z']));
    expect(state['bus.control']).toEqual(['1', '0']);
  });
});

describe('pulses', () => {
  it('appear only with a transfer, in its direction and once', async () => {
    await load('MOV R1, #1\nSTORE R1, [R0 + #64]\nHALT');
    const seen: string[] = [];
    let last = sequence();
    for (let i = 0; i < 30; i++) {
      await session.step('phase');
      const current = pulses(snapshot(), last);
      last = sequence();
      expect(pulses(snapshot(), last)).toEqual([]);
      if (current.length > 0) {
        const { stage, phase } = snapshot().machine;
        seen.push(`${stage} ${phase}: ${current.map(({ bus, from }) => `${bus} ${from}`).join(', ')}`);
      }
    }
    const fetch = ['Fetch Settle: bus.address cpu, bus.control cpu', 'Fetch Latch: bus.data ram'];
    expect(seen).toEqual([
      ...fetch,
      ...fetch,
      'Memory Settle: bus.address cpu, bus.control cpu, bus.data cpu',
      ...fetch,
    ]);
  });

  it('do not appear in aggregated views', async () => {
    await session.step('phase');
    expect(pulses({ ...snapshot(), aggregated: true }, -1)).toEqual([]);
  });
});

describe('Board', () => {
  it('links every object to a component or marks it as decorative', () => {
    const board = new Board();
    expect([...board.parts.keys()].sort()).toEqual([...COMPONENT_IDS].sort());
    let objects = 0;
    board.scene.traverse((object) => {
      if (!(object instanceof Mesh) && !(object instanceof LineSegments)) return;
      objects++;
      const { component, decorative } = object.userData;
      expect(decorative === true || COMPONENT_IDS.includes(component)).toBe(true);
    });
    expect(objects).toBeGreaterThan(COMPONENT_IDS.length);
    board.dispose();
  });

  it('draws each bit with its colour and height', async () => {
    await load('MOV R1, #5\nHALT');
    await session.step('instruction');
    const board = new Board();
    board.update(snapshot());
    const mesh = board.parts.get('cpu.regs')!.cells!;
    const at = (index: number) => {
      const colour = new Color();
      mesh.getColorAt(index, colour);
      return { colour: colour.getHex(), height: mesh.instanceMatrix.array[index * 16 + 5]! };
    };
    const [zero, one] = [at(32 + 30), at(32 + 31)];
    expect(at(32 + 29)).toEqual(one);
    expect(at(0)).toEqual(zero);
    expect(one.colour).not.toBe(zero.colour);
    expect(one.height).toBeGreaterThan(zero.height * 2);
    board.dispose();
  });

  it('highlights exactly the active components', async () => {
    const board = new Board();
    const lit = () =>
      [...board.parts].filter(([, { body }]) => body.material.emissive.getHex() !== 0).map(([id]) => id);
    board.update(snapshot());
    expect(lit()).toEqual([]);
    // MOV R1, #7, one microphase at a time.
    const expected = [
      ['cpu.pc', 'bus.address', 'bus.control'],
      ['bus.data', 'ram'],
      ['cpu.ir', 'cpu.control'],
      [],
      [],
      ['cpu.ir', 'cpu.control'],
      [],
      [],
      ['cpu.alu', 'cpu.control'],
      [],
      [],
      ['cpu.regs', 'cpu.pc', 'cpu.control'],
    ];
    for (const ids of expected) {
      await session.step('phase');
      board.update(snapshot());
      expect(lit().sort()).toEqual(ids.sort());
    }
    board.clear();
    expect(lit()).toEqual([]);
    board.dispose();
  });

  it('reveals the CPU by detail and isolates components', () => {
    const board = new Board();
    const visible = () => COMPONENT_IDS.filter((id) => board.isVisible(id));
    expect(visible()).toEqual(['clock', 'cpu', 'bus', 'bus.address', 'bus.data', 'bus.control', 'ram', 'devices']);
    board.setDetail('cpu');
    // There is no cache until a machine has it.
    expect(visible()).toEqual(COMPONENT_IDS.filter((id) => id !== 'cpu.cache'));
    board.setDetail('system');
    board.setIsolated('cpu.alu');
    expect(visible()).toEqual(['cpu', 'cpu.alu']);
    board.setIsolated('bus');
    expect(visible()).toEqual(['bus', 'bus.address', 'bus.data', 'bus.control']);
    board.setIsolated(null);
    expect(visible()).toHaveLength(8);
    board.dispose();
  });

  it('moves pulses from the driver to the other end and removes them', () => {
    const board = new Board();
    const before = board.scene.children.length;
    board.startPulse({ bus: 'bus.data', from: 'ram' }, 1000, 100);
    const pulse = board.scene.children.at(-1)!;
    const { x, w } = LAYOUT['bus.data'];
    expect(pulse.position.x).toBeCloseTo(x + w / 2);
    expect(board.animate(1050)).toBe(true);
    expect(pulse.position.x).toBeCloseTo(x);
    board.startPulse({ bus: 'bus.data', from: 'cpu' }, 1060, 100);
    expect(board.scene.children).toHaveLength(before + 1);
    expect(board.animate(1200)).toBe(false);
    expect(board.scene.children).toHaveLength(before);
    board.dispose();
  });

  it('disposes of every resource once', () => {
    const board = new Board();
    board.startPulse({ bus: 'bus.data', from: 'ram' }, 0, 100);
    const resources = new Map<BufferGeometry | Material, ReturnType<typeof vi.fn>>();
    const watch = (resource: BufferGeometry | Material) => {
      if (resources.has(resource)) return;
      const listener = vi.fn();
      (resource as Material).addEventListener('dispose', listener);
      resources.set(resource, listener);
    };
    board.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof LineSegments) {
        watch(object.geometry);
        watch(object.material as Material);
      }
      if (object instanceof InstancedMesh) expect(object.count).toBeGreaterThan(0);
    });
    board.dispose();
    for (const listener of resources.values()) expect(listener).toHaveBeenCalledTimes(1);
    expect(board.scene.children).toHaveLength(0);
  });

  it('shows 32 registers and no flags in RV32I', async () => {
    await session.setIsa('rv32i');
    await load('li t6, -1\nebreak');
    await session.step('instruction');
    const board = new Board();
    board.setDetail('cpu');
    board.update(snapshot());
    const registers = board.parts.get('cpu.regs')!;
    expect(registers.cells!.count).toBe(1024);
    expect(registers.group.children.filter((child) => child instanceof InstancedMesh)).toHaveLength(1);
    expect(board.isVisible('cpu.flags')).toBe(false);
    expect(cells(snapshot())['cpu.regs'].slice(31 * 32)).toEqual(Array(32).fill('1'));
    await session.setIsa('v1');
    board.update(snapshot());
    expect(board.parts.get('cpu.regs')!.cells!.count).toBe(256);
    expect(board.isVisible('cpu.flags')).toBe(true);
    board.dispose();
  });
});
