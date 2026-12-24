import type { ComponentId } from './components';
import { PHASES, type MachineState, type Phase, type SimulatorEvent, type Stage } from './decode';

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
      return [({ cpu: 'cpu.regs', ram: 'ram', device: 'devices' } as const)[event.driver], 'bus.data'];
    case 'fetched':
      return ['cpu.ir'];
    case 'decoded':
      return ['cpu.ir', 'cpu.control'];
    case 'result':
      return ['cpu.alu'];
    case 'register':
      return ['cpu.regs'];
    case 'flags':
      // CMP writes them directly from Execute.
      return event.during === 'Execute' && !event.restored ? ['cpu.alu', 'cpu.flags'] : ['cpu.flags'];
    case 'memory':
      return ['ram'];
    case 'pc':
      return ['cpu.pc'];
    case 'device':
    case 'interruptRequested':
    case 'characterSent':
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
  /** Null in the pipeline, where every stage works at once. */
  stage: Stage | null;
  phase: Phase;
}

/** Last microphase executed. The state only says which one comes next. */
export function lastStep(events: SimulatorEvent[], state: MachineState): Step | null {
  const next = PHASES.indexOf(state.phase);
  if (next === 0 && state.cycles === 0) return null;
  // Changing stage always leaves an event, so without events it is the same.
  const stage = state.stage && (latestEvents(events, state)[0]?.during ?? state.stage);
  return { cycle: next === 0 ? state.cycles - 1 : state.cycles, stage, phase: PHASES[(next + 2) % 3]! };
}

export type Wire = 'pc-address' | 'data-ir' | 'data-cache' | 'cache-ir' | 'ir-control' | 'registers-alu' | 'alu-flags';

/** Internal connections of the CPU used by an event. `instruction` is the text
 * of the one in Execute. With a cache, everything that is read goes through it. */
export function wiresOf(event: SimulatorEvent, instruction: string | null, cached: boolean): Wire[] {
  switch (event.kind) {
    case 'read':
      return event.during === 'Fetch' ? ['pc-address'] : [];
    case 'fetched':
      return [cached ? 'cache-ir' : 'data-ir'];
    case 'data':
      return cached && event.driver === 'ram' ? ['data-cache'] : [];
    case 'decoded':
      return ['ir-control'];
    case 'result':
      // A register after the destination, or MOVHI, which keeps half of its own.
      // In RV32I, all but those that only use the PC or an immediate.
      return /,.*R\d|^MOVHI|^(?!lui|auipc|jal\b)[a-z]/.test(instruction ?? '') ? ['registers-alu'] : [];
    case 'flags':
      if (event.restored) return [];
      return event.during === 'Execute' ? ['registers-alu', 'alu-flags'] : ['alu-flags'];
    case 'flagsComputed':
      return ['registers-alu'];
    default:
      return [];
  }
}
