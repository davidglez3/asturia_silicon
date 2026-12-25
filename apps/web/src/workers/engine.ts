import {
  ISAS,
  MAX_REPLAY,
  TRACE_LEVELS,
  type Assembly,
  type Command,
  type ExecutionPoint,
  type LabReply,
  type MachineConfig,
  type MemoryWindow,
  type Result,
  type Speed,
  type StateMessage,
  type StopReason,
} from './protocol';
import { PARAMETERS, SEVERITIES } from '../simulator/catalog.generated';
import { fromValues, toValues, type Notice } from '../simulator/machine';
import type * as Wasm from '../wasm/silicon';

/** Events kept by the machine and sent in each update. */
export const EVENT_LIMIT = 256;
/** Up to this speed every microphase is shown separately. */
export const MAX_PHASE_SPEED = 10;
const UPDATE_MS = 16;
/** Longest uninterrupted burst, so that `pause` is attended promptly. */
const BURST_MS = 8;
const BURST_CYCLES = 20_000;
const MAX_MEMORY_WINDOW = 4096;

const STOPS: (StopReason | null)[] = [null, 'breakpoint', 'halted', 'faulted'];
const STATUS_WORD = 10;
const INSTRUCTION_WORD = 14;
const DECODED_WORD = 15;
const PHASE_WORD = 13;
const CYCLES_WORD = 16;
/** End of a replay that is recorded, so that there is something to show. */
const REPLAY_TAIL = 256;
/** Position of the first instruction word in the encoded cycles, and distance
 * to the next ones. */
const CYCLE_WORDS = 23;
const CYCLE_HEADER = 3;
const STAGE_WORDS = 4;

/** Time source and timer, replaceable in tests. */
export interface Clock {
  now(): number;
  schedule(action: () => void, delay: number): void;
}

/** An array of integers would change what it cannot hold, and the simulator
 * would not know. */
function valuesOf(config: MachineConfig): Uint32Array {
  const values = toValues(config);
  if (!values.every((value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff)) throw new Error('La máquina tiene un valor que no es válido');
  return Uint32Array.from(values);
}

/** Runs the machine in bounded bursts and publishes its state. */
export class Engine {
  private machine: Wasm.Simulator | null = null;
  /** Number of the instruction set. */
  private isa = 0;
  private window: MemoryWindow = { address: 0, length: 256 };
  private speed: Speed = 2;
  /** Survives a change of machine. */
  private trace = TRACE_LEVELS.indexOf('full');
  private running = false;
  private readonly labs: { logic?: Wasm.LogicLab; cmos?: Wasm.CmosLab } = {};
  private stop: StopReason = 'paused';
  /** Invalidates timers scheduled by previous runs. */
  private generation = 0;
  private lastTick = 0;
  /** Fraction of a step not executed yet. */
  private debt = 0;

  constructor(
    private readonly wasm: typeof Wasm,
    private readonly publish: (message: StateMessage) => void,
    private readonly clock: Clock,
  ) {}

  execute(command: Command): Result {
    switch (command.type) {
      case 'initialize': {
        const machine = new this.wasm.Simulator(valuesOf(command.config), EVENT_LIMIT, true);
        machine.setTraceLevel(this.trace);
        this.machine?.free();
        this.machine = machine;
        const applied = fromValues(machine.configuration());
        this.isa = ISAS.indexOf(applied.isa);
        this.halt('paused');
        this.update();
        return { applied };
      }
      case 'checkMachine':
        return { notices: this.check(command.config, command.programBytes) };
      case 'type': {
        const machine = this.required();
        for (const character of command.text.slice(0, 256)) {
          const code = character.charCodeAt(0);
          machine.typeCharacter(code < 256 ? code : 63);
        }
        break;
      }
      case 'openLab':
        return this.openLab(command.lab, command.circuit);
      case 'setLabInput': {
        const lab = this.labs[command.lab];
        if (!lab) throw new Error('No hay ningún circuito abierto');
        const trace = lab.setInput(command.input, command.high);
        return { description: null, trace, charge: 'charge' in lab ? lab.charge() : 0 };
      }
      case 'assemble':
        return this.assemble(command.source, command.isa === undefined ? this.isa : ISAS.indexOf(command.isa));
      case 'listExecutable':
        return { listing: this.wasm.listExecutable(command.file) };
      case 'load':
        this.required().loadProgram(command.words, command.entry);
        this.halt('paused');
        break;
      case 'reset':
        this.required().reset();
        this.halt('paused');
        break;
      case 'step': {
        const machine = this.required();
        if (command.unit === 'phase') machine.stepPhase();
        else if (command.unit === 'cycle') machine.stepCycle();
        else machine.stepInstruction();
        this.halt('paused');
        break;
      }
      case 'run':
        this.required();
        if (this.running) return null;
        this.running = true;
        this.debt = 1;
        this.lastTick = this.clock.now();
        this.tick(++this.generation);
        return null;
      case 'pause':
        this.halt('paused');
        break;
      case 'setSpeed':
        if (command.speed !== 'max' && !(command.speed > 0 && command.speed <= 1e9)) {
          throw new Error('Velocidad no válida');
        }
        this.speed = command.speed;
        this.debt = 0;
        this.lastTick = this.clock.now();
        if (this.running) this.tick(++this.generation);
        return null;
      case 'setTrace': {
        const level = TRACE_LEVELS.indexOf(command.level);
        if (level < 0) throw new Error('Nivel de traza desconocido');
        this.trace = level;
        this.machine?.setTraceLevel(level);
        break;
      }
      case 'setBreakpoints':
        this.required().setBreakpoints(Uint32Array.from(command.addresses));
        return null;
      case 'fingerprint':
        return this.fingerprint(this.required());
      case 'replay': {
        const replayed = this.replay(this.required(), command.point);
        this.halt('paused');
        this.update();
        return { replayed };
      }
      case 'watchMemory': {
        const { address, length } = command.window;
        this.window = {
          address: Math.max(0, Math.floor(address)),
          length: Math.min(MAX_MEMORY_WINDOW, Math.max(0, Math.floor(length))),
        };
        break;
      }
    }
    this.update();
    return null;
  }

  private check(config: MachineConfig, programBytes: number): Notice[] {
    return this.wasm.checkMachine(valuesOf(config), programBytes).map((notice) => {
      const { parameter, code, severity, message, proposal } = notice;
      notice.free();
      return { parameter: PARAMETERS[parameter]!.id, code, severity: SEVERITIES[severity]!, message, proposal: proposal ?? null };
    });
  }

  private openLab(kind: string, id: string): LabReply {
    if (kind === 'logic') {
      const lab = new this.wasm.LogicLab(id);
      this.labs.logic?.free();
      this.labs.logic = lab;
      return { description: lab.describe(), trace: lab.levels(), charge: 0 };
    }
    const lab = new this.wasm.CmosLab(id);
    this.labs.cmos?.free();
    this.labs.cmos = lab;
    return { description: lab.describe(), trace: lab.sample(), charge: 0 };
  }

  private fingerprint(machine: Wasm.Simulator): ExecutionPoint {
    const state = machine.state();
    const cycles = state[CYCLES_WORD + 1]! * 2 ** 32 + state[CYCLES_WORD]!;
    return { cycles, phase: state[PHASE_WORD]!, hash: machine.stateHash() };
  }

  /** The machine is deterministic, so repeating the same cycles gives the same
   * state. It is checked: otherwise the program is left at its start. */
  private replay(machine: Wasm.Simulator, { cycles, phase, hash }: ExecutionPoint): boolean {
    if (!Number.isInteger(cycles) || cycles < 0 || cycles > MAX_REPLAY || ![0, 1, 2].includes(phase)) {
      throw new Error('Punto de ejecución no válido');
    }
    machine.setBreakpoints(new Uint32Array());
    machine.reset();
    const tail = Math.min(cycles, REPLAY_TAIL);
    machine.setTraceLevel(Math.min(this.trace, TRACE_LEVELS.indexOf('summary')));
    machine.run(cycles - tail);
    machine.setTraceLevel(this.trace);
    machine.run(tail);
    for (let i = 0; i < phase; i++) machine.stepPhase();
    if (machine.stateHash() === hash) return true;
    machine.reset();
    return false;
  }

  private required(): Wasm.Simulator {
    if (!this.machine) throw new Error('La máquina no está inicializada');
    return this.machine;
  }

  private assemble(source: string, isa: number): Assembly {
    if (isa < 0) throw new Error('Arquitectura desconocida');
    const assembly = this.wasm.assemble(isa, source);
    const diagnostics = assembly.diagnostics.map((item) => {
      const { line, column, message } = item;
      item.free();
      return { line, column, message };
    });
    const result = { entry: assembly.entry, words: assembly.words, lines: assembly.lines, diagnostics };
    assembly.free();
    return result;
  }

  private halt(reason: StopReason): void {
    this.running = false;
    this.stop = reason;
    this.generation++;
  }

  private tick(generation: number): void {
    if (generation !== this.generation || !this.running) return;
    const now = this.clock.now();
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    const machine = this.required();
    let delay = UPDATE_MS;
    let reason: StopReason | null = null;

    if (this.speed === 'max') {
      do {
        reason = STOPS[machine.run(BURST_CYCLES)] ?? null;
      } while (!reason && this.clock.now() - now < BURST_MS);
      delay = Math.max(0, UPDATE_MS - (this.clock.now() - now));
    } else if (this.speed <= MAX_PHASE_SPEED) {
      const interval = 1000 / (this.speed * 3);
      this.debt = Math.min(this.debt + elapsed / interval, 2);
      // One per tick, so that each microphase is published.
      if (this.debt >= 1) {
        this.debt -= 1;
        // `run(0)` reports a pending breakpoint without advancing.
        reason = STOPS[machine.run(0)] ?? null;
        if (!reason) machine.stepPhase();
      }
      delay = Math.max(1, (1 - this.debt) * interval);
    } else {
      // After a long pause of the timer, do not try to catch up.
      this.debt += (Math.min(elapsed, 100) * this.speed) / 1000;
      const cycles = Math.floor(this.debt);
      this.debt -= cycles;
      let left = cycles;
      while (left > 0 && !reason) {
        const burst = Math.min(left, BURST_CYCLES);
        reason = STOPS[machine.run(burst)] ?? null;
        left -= burst;
        if (this.clock.now() - now >= BURST_MS) break;
      }
    }

    if (!reason) reason = this.finished(machine);
    if (reason) this.halt(reason);
    else this.clock.schedule(() => this.tick(generation), delay);
    this.update();
  }

  /** A machine that just stopped by itself, before `run` reports it. */
  private finished(machine: Wasm.Simulator): StopReason | null {
    const status = machine.state()[STATUS_WORD]!;
    if (status === 0) return null;
    return status === 1 ? 'halted' : 'faulted';
  }

  private update(): void {
    const machine = this.machine;
    if (!machine) return;
    const state = machine.state();
    const { address, length } = this.window;
    this.publish({
      type: 'state',
      state,
      events: machine.events(EVENT_LIMIT),
      counts: machine.eventCounts(),
      countsEverything: machine.countsEverything(),
      memory: { address, bytes: machine.readMemory(address, length) },
      instruction: state[DECODED_WORD]
        ? (this.wasm.disassemble(this.isa, state[INSTRUCTION_WORD]!) ?? null)
        : null,
      pipeline: this.pipeline(machine),
      hardware: {
        caches: machine.caches(),
        devices: machine.devices(),
        screen: machine.screen(),
        console: machine.console(),
      },
      running: this.running,
      stop: this.running ? null : (this.finished(machine) ?? this.stop),
    });
  }

  private pipeline(machine: Wasm.Simulator): StateMessage['pipeline'] {
    const cycles = machine.pipeline();
    if (cycles.length === 0) return null;
    const texts = new Map<number, string>();
    for (let start = 0; start < cycles.length; start += CYCLE_WORDS) {
      for (let at = start + CYCLE_HEADER; at < start + CYCLE_WORDS; at += STAGE_WORDS) {
        const word = cycles[at + 2]!;
        if (texts.has(word)) continue;
        const text = this.wasm.disassemble(this.isa, word);
        if (text) texts.set(word, text);
      }
    }
    return { cycles, texts };
  }
}
