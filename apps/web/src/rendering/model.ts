/** Translation from machine state to what the scene shows, without Three.js. */
import type { ComponentId } from '../simulator/components';
import { level, STAGES, PHASES, type CacheState, type Driver, type Level, type Lines } from '../simulator/decode';
import type { Snapshot } from '../simulator/session';

export type BusId = 'bus.address' | 'bus.data' | 'bus.control';

/** Groups of cells: each one shows a bit, a line or a memory word. */
export type CellsId = BusId | 'cpu.pc' | 'cpu.ir' | 'cpu.regs' | 'cpu.flags' | 'cpu.control' | 'cpu.cache' | 'clock' | 'ram' | 'devices';

/** The registers of RV32I need more; they are added when they appear. */
export const CELL_COUNT: Record<CellsId, number> = {
  'bus.address': 32,
  'bus.data': 32,
  'bus.control': 2,
  'cpu.pc': 32,
  'cpu.ir': 32,
  'cpu.regs': 256,
  'cpu.flags': 4,
  'cpu.control': STAGES.length,
  clock: PHASES.length,
  ram: 64,
  'cpu.cache': 16,
  devices: 256,
};

/** Most significant bit first, as numbers are written. */
const bits = (word: number): Level[] =>
  Array.from({ length: 32 }, (_, i) => ((word >>> (31 - i)) & 1 ? '1' : '0'));

const levels = (lines: Lines, width: number): Level[] =>
  Array.from({ length: width }, (_, i) => level(lines, width - 1 - i));

const oneOf = (names: readonly string[], current: string): Level[] =>
  names.map((name) => (name === current ? '1' : '0'));

/** Half of the cells for each cache. With more lines, each cell stands for
 * several and is lit when any is in use; with fewer, the rest are not there. */
function cacheCells(cache: CacheState | null): Level[] {
  const count = CELL_COUNT['cpu.cache'] / 2;
  const lines = cache?.lines ?? [];
  const each = Math.max(1, lines.length / count);
  return Array.from({ length: count }, (_, i) => {
    const group = lines.slice(i * each, (i + 1) * each);
    return group.length === 0 ? 'Z' : group.some(Boolean) ? '1' : '0';
  });
}

export function cells({ machine, memory, last, pipeline, caches, devices }: Snapshot): Record<CellsId, Level[]> {
  const { bus, flags } = machine;
  return {
    'bus.address': levels(bus.address, 32),
    'bus.data': levels(bus.data, 32),
    // Read first, then write.
    'bus.control': [level(bus.control, 0), level(bus.control, 1)],
    'cpu.pc': bits(machine.pc),
    'cpu.ir': bits(machine.instructionRegister),
    // 8 or 32 rows.
    'cpu.regs': machine.registers.flatMap(bits),
    'cpu.flags': [flags.z, flags.n, flags.c, flags.v].map((flag) => (flag ? '1' : '0')),
    // In the pipeline several stages hold an instruction at the same time.
    'cpu.control': pipeline
      ? STAGES.map((_, i) => ((pipeline.cycles.at(-1)?.stages[i]!.activity ?? 'empty') === 'empty' ? '0' : '1'))
      : oneOf(STAGES, last?.stage ?? ''),
    clock: oneOf(PHASES, last?.phase ?? ''),
    // Lines in use: instructions first, then data.
    'cpu.cache': [caches?.code, caches?.data].flatMap((cache) => cacheCells(cache ?? null)),
    // The screen: a pixel is 1 when it is not black.
    devices: Array.from({ length: CELL_COUNT.devices }, (_, i) =>
      devices ? (devices.screen[i] ? '1' : '0') : 'Z',
    ),
    // A memory word is shown as 1 when it holds something other than zero.
    ram: Array.from({ length: CELL_COUNT.ram }, (_, i) => {
      const word = memory.bytes.subarray(i * 4, i * 4 + 4);
      if (word.length === 0) return 'Z';
      return word.some((byte) => byte !== 0) ? '1' : '0';
    }),
  };
}

export interface Pulse {
  bus: BusId;
  from: Driver;
}

/** Transfers that happened after the given event. There are none without an
 * event, and none when the view summarises many cycles. */
export function pulses({ recent, aggregated }: Snapshot, after: number): Pulse[] {
  if (aggregated) return [];
  return recent
    .filter((event) => event.sequence > after)
    .flatMap((event): Pulse[] => {
      switch (event.kind) {
        case 'read':
        case 'write':
          return [
            { bus: 'bus.address', from: 'cpu' },
            { bus: 'bus.control', from: 'cpu' },
          ];
        case 'data':
          return [{ bus: 'bus.data', from: event.driver }];
        default:
          return [];
      }
    });
}

/** What is shown: the board, the silicon of the processor as it looks, or how
 * the CPU works. */
export type Detail = 'system' | 'die' | 'cpu';

export const isInsideCpu = (id: ComponentId) => id.startsWith('cpu.');

/** Whether a component is visible while another one is isolated. */
export function shownWhenIsolated(id: ComponentId, isolated: ComponentId): boolean {
  return id === isolated || id.startsWith(`${isolated}.`) || isolated.startsWith(`${id}.`);
}
