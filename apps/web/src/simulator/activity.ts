import type { ComponentId } from './components';
import { PHASES, type MachineState, type SimulatorEvent } from './decode';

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
      return event.driver === 'ram' ? ['ram', 'bus.data'] : ['cpu.regs', 'bus.data'];
    case 'fetched':
      return ['cpu.ir'];
    case 'decoded':
      return ['cpu.ir', 'cpu.control'];
    case 'result':
      return ['cpu.alu'];
    case 'register':
      return ['cpu.regs'];
    case 'flags':
      return ['cpu.alu', 'cpu.flags'];
    case 'memory':
      return ['ram'];
    case 'pc':
      return ['cpu.pc'];
    case 'halted':
    case 'faulted':
      return ['cpu.control'];
  }
}

/** Whether an event concerns a component or any part of it. */
export function concerns(event: SimulatorEvent, id: ComponentId): boolean {
  return componentsOf(event).some((item) => item === id || item.startsWith(`${id}.`));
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
