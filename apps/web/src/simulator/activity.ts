import type { ComponentId } from './components';
import type { Isa } from '../workers/protocol';
import { PHASES, type Caches, type End, type MachineState, type Phase, type SimulatorEvent, type Stage } from './decode';
import type { Snapshot } from './session';

/** Component where a value comes from. A latch is not drawn as one. */
const ORIGINS: Record<End, ComponentId[]> = {
  none: [],
  pc: ['cpu.pc'],
  ir: ['cpu.ir'],
  control: ['cpu.control'],
  registers: ['cpu.regs'],
  flags: ['cpu.flags'],
  alu: ['cpu.alu'],
  cache: ['cpu.cache'],
  latch: [],
  ram: ['ram'],
  devices: ['devices'],
  bus: ['bus.data'],
  saved: [],
};

/** Components in which an event is visible. */
export function componentsOf(event: SimulatorEvent): ComponentId[] {
  switch (event.kind) {
    case 'stage':
      return ['cpu.control'];
    case 'busReleased':
      return [];
    case 'read':
    case 'write':
      // During Fetch the address comes from the PC.
      return event.during === 'Fetch'
        ? ['cpu.pc', 'bus.address', 'bus.control']
        : ['bus.address', 'bus.control'];
    case 'data':
      return [...ORIGINS[event.route.from], 'bus.data'];
    case 'registerRead':
      return ['cpu.regs'];
    case 'branch':
      // Without flags, the ALU compares or adds.
      return event.condition ? ['cpu.control', 'cpu.flags'] : event.inputs.some(Boolean) ? ['cpu.control', 'cpu.alu'] : ['cpu.control'];
    case 'loaded':
      return ORIGINS[event.route.from];
    case 'fetched':
      return ['cpu.ir'];
    case 'decoded':
      return ['cpu.ir', 'cpu.control'];
    case 'result':
      return ['cpu.alu'];
    case 'register':
      return ['cpu.regs'];
    case 'flags':
      return event.route.from === 'alu' ? ['cpu.alu', 'cpu.flags'] : ['cpu.flags'];
    case 'memory':
      return ['ram'];
    case 'pc':
      return ['cpu.pc'];
    case 'device':
    case 'interruptRequested':
    case 'characterSent':
    case 'characterReceived':
      return ['devices'];
    case 'cacheHit':
    case 'cacheMiss':
    case 'lineFilled':
      return ['cpu.cache'];
    case 'interruptTaken':
    case 'interruptFinished':
      return ['cpu.control', 'cpu.pc', 'cpu.flags'];
    case 'forwarded':
    case 'flagsComputed':
      return ['cpu.alu'];
    case 'halted':
    case 'faulted':
    case 'stalled':
    case 'flushed':
      return ['cpu.control'];
  }
}

/** Components to mention for an event. A released bus is not highlighted,
 * but its lines do change. */
export function involved(event: SimulatorEvent): ComponentId[] {
  return event.kind === 'busReleased'
    ? ['bus.address', 'bus.data', 'bus.control']
    : componentsOf(event);
}

/** Whether an event concerns a component or any part of it. */
export function concerns(event: SimulatorEvent, id: ComponentId): boolean {
  return involved(event).some((item) => item === id || item.startsWith(`${id}.`));
}

/** Events of the last microphase executed. */
export function latestEvents(events: SimulatorEvent[], state: MachineState): SimulatorEvent[] {
  const next = PHASES.indexOf(state.phase);
  const phase = PHASES[(next + 2) % 3];
  const cycle = next === 0 ? state.cycles - 1 : state.cycles;
  return events.filter((event) => event.cycle === cycle && event.phase === phase);
}

export function activeComponents(events: SimulatorEvent[]): Set<ComponentId> {
  return new Set(events.flatMap(componentsOf));
}

export interface Step {
  cycle: number;
  /** Null in the pipeline, where every stage works at once, or if it is not known. */
  stage: Stage | null;
  phase: Phase;
}

/** Last microphase executed. The state only says which one comes next. */
export function lastStep(events: SimulatorEvent[], state: MachineState, traced = true): Step | null {
  const next = PHASES.indexOf(state.phase);
  if (next === 0 && state.cycles === 0) return null;
  // Changing stage always leaves an event, so without events it is the same,
  // unless they are not being recorded.
  const stage = state.stage && (latestEvents(events, state)[0]?.during ?? (traced ? state.stage : null));
  return { cycle: next === 0 ? state.cycles - 1 : state.cycles, stage, phase: PHASES[(next + 2) % 3]! };
}

export type Wire = 'pc-address' | 'data-ir' | 'data-cache' | 'cache-ir' | 'ir-control' | 'registers-alu' | 'alu-flags';

/** Whether Execute used a value from there. The flags do not go through the ALU. */
const usesFrom = (event: SimulatorEvent, from: End): boolean =>
  (event.kind === 'result' || event.kind === 'flagsComputed' || (event.kind === 'branch' && !event.condition)) &&
  event.inputs.some((input) => input?.from === from);

/** Internal connections of the CPU used by an event, which says where its
 * values come from. */
export function wiresOf(event: SimulatorEvent): Wire[] {
  const { from, to } = event.route;
  switch (event.kind) {
    case 'read':
      return from === 'pc' ? ['pc-address'] : [];
    case 'fetched':
      return [from === 'cache' ? 'cache-ir' : 'data-ir'];
    case 'data':
      return to === 'cache' ? ['data-cache'] : [];
    case 'decoded':
      return ['ir-control'];
    case 'flags':
      return event.restored ? [] : ['alu-flags'];
    default:
      return usesFrom(event, 'registers') ? ['registers-alu'] : [];
  }
}

/** Connections of the functional view, which also draws where data goes. */
export type Path =
  | Wire
  | 'alu-latch'
  | 'data-latch'
  | 'cache-latch'
  | 'load-latch'
  | 'latch-registers'
  | 'latch-address'
  | 'latch-alu'
  | 'registers-data';

/** What each cache serves goes through it. RV32I has no flags. */
export function hasPath(path: Path, caches: Caches | null, isa: Isa): boolean {
  if (path === 'data-ir') return !caches?.code;
  if (path === 'cache-ir') return Boolean(caches?.code);
  if (path === 'data-cache') return caches !== null;
  if (path === 'cache-latch') return Boolean(caches?.data);
  return path !== 'alu-flags' || isa === 'v1';
}

/** Connections used in the last microphase. None when it is a summary. */
export function pathsOf({ aggregated, recent }: Pick<Snapshot, 'aggregated' | 'recent'>): Set<Path> {
  const paths = new Set<Path>();
  if (aggregated) return paths;
  for (const event of recent) {
    const { from } = event.route;
    for (const wire of wiresOf(event)) paths.add(wire);
    if (usesFrom(event, 'latch')) paths.add('latch-alu');
    if (event.kind === 'result') paths.add('alu-latch');
    if ((event.kind === 'read' || event.kind === 'write') && from === 'latch') paths.add('latch-address');
    if (event.kind === 'data' && from === 'registers') paths.add('registers-data');
    if (event.kind === 'register') paths.add('latch-registers');
    if (event.kind === 'loaded') paths.add(from === 'cache' ? 'cache-latch' : 'data-latch').add('load-latch');
  }
  return paths;
}
