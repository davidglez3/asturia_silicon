import type { Isa } from '../workers/protocol';
import type { ComponentId } from './components';
import { PHASES, STAGES, type MachineState, type Operand, type Phase, type SimulatorEvent, type Stage } from './decode';
import type { Snapshot } from './session';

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

const isStore = (name: string) => /^(STORE|s[bhw])$/.test(name);

/** How many registers reach the ALU, from the text of the instruction. */
function sourcesOf(instruction: string | null): number {
  const [name = '', ...rest] = (instruction ?? '').split(/[\s,()[\]+]+/);
  const used = rest.filter((item) => /^(R\d|x\d+|zero|ra|sp|gp|tp|fp|[ast]\d+)$/.test(item)).length;
  // The first one is the destination, except in these. MOVHI keeps half of it.
  // That of a store is the word to write, which does not go through the ALU.
  return /^(CMP|MOVHI|J[A-Z]*|b[a-z]+)$/.test(name) ? used : Math.max(0, used - 1);
}

/** Operands that the instruction in a stage did not take from the registers,
 * in any of its cycles in Execute. Null if that is no longer known. */
export function forwardedIn({ pipeline }: Pick<Snapshot, 'pipeline'>, stage: Stage = 'Execute'): Operand[] | null {
  if (!pipeline) return [];
  const { cycles } = pipeline;
  const at = (cycle: (typeof cycles)[number] | undefined, name: Stage) => cycle?.stages[STAGES.indexOf(name)]?.id;
  const id = at(cycles.at(-1), stage);
  if (!cycles.some((cycle) => at(cycle, 'Decode') === id)) return null;
  const found = cycles.filter((cycle) => at(cycle, 'Execute') === id).flatMap(({ forwarded }) => forwarded.map(({ operand }) => operand));
  return [...new Set(found)].filter((operand) => operand !== 'flags');
}

/** Of those, the ones that the ALU uses: in a store, only the base. */
const forwardedToAlu = (instruction: string | null, forwarded: Operand[]) =>
  isStore((instruction ?? '').split(/\s/)[0]!) ? forwarded.filter((operand) => operand === 'a') : forwarded;

/** Internal connections of the CPU used by an event. `instruction` is the text
 * of the one in Execute, and `forwarded` its operands that do not come from the
 * registers, or null if it is not known. With a cache, everything that is read goes through it. */
export function wiresOf(event: SimulatorEvent, instruction: string | null, cached: boolean, forwarded: Operand[] | null = []): Wire[] {
  const read = (): Wire[] =>
    forwarded && sourcesOf(instruction) > forwardedToAlu(instruction, forwarded).length ? ['registers-alu'] : [];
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
      return read();
    case 'flags':
      if (event.restored) return [];
      return event.during === 'Execute' ? ['registers-alu', 'alu-flags'] : ['alu-flags'];
    case 'flagsComputed':
      return read();
    default:
      return [];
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

const isLoad = (word: number, isa: Isa) => (isa === 'v1' ? word >>> 26 === 0x08 : (word & 0x7f) === 0x03);

/** Connections used in the last microphase. None when it is a summary. Like
 * the engine, results and loaded words wait in a latch before Writeback. */
export function pathsOf(snapshot: Pick<Snapshot, 'aggregated' | 'caches' | 'executing' | 'machine' | 'pipeline' | 'recent'>): Set<Path> {
  const { aggregated, caches, executing, machine, pipeline, recent } = snapshot;
  const paths = new Set<Path>();
  if (aggregated) return paths;
  const forwarded = forwardedIn(snapshot);
  // The instruction in Memory: in the pipeline, the fourth one.
  const word = pipeline ? pipeline.cycles.at(-1)?.stages[3]!.word : machine.instructionRegister;
  const loading = word !== undefined && isLoad(word, machine.isa);
  for (const event of recent) {
    for (const wire of wiresOf(event, executing, caches !== null, forwarded)) paths.add(wire);
    const inMemory = event.during === 'Memory';
    if (event.kind === 'result') paths.add('alu-latch');
    // They were taken earlier in the cycle, but are used now.
    if ((event.kind === 'result' || event.kind === 'flagsComputed') && forwarded && forwardedToAlu(executing, forwarded).length > 0) paths.add('latch-alu');
    if ((event.kind === 'read' || event.kind === 'write') && inMemory) paths.add('latch-address');
    // A forwarded word did not come from the registers either.
    if (event.kind === 'data' && event.driver === 'cpu' && forwardedIn(snapshot, 'Memory')?.includes('b') === false) paths.add('registers-data');
    if (event.kind === 'register') paths.add('latch-registers');
    if (!inMemory || !loading) continue;
    // Devices are read without going through the cache.
    if (event.kind === 'data' && (!caches || event.driver === 'device')) paths.add('data-latch').add('load-latch');
    if (event.kind === 'cacheHit' || event.kind === 'lineFilled') paths.add('cache-latch').add('load-latch');
  }
  return paths;
}
