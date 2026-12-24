import type { Command, Report } from './protocol';

// v86 places the initrd at the 64 MiB mark (src/kernel.js), and with 64 MiB nothing boots.
export const RAM_OPTIONS_MIB = [128, 256, 512] as const;
export const RAM_LIMITS_MIB = { min: 128, max: 512 } as const;

export type MachineState = 'apagada' | 'arrancando' | 'en marcha' | 'en pausa';

export interface MachineEvents {
  serial(text: string): void;
  state(state: MachineState, instructions: number): void;
  error(message: string): void;
}

type Pending = { resolve(state?: ArrayBuffer): void; reject(error: Error): void };

/** Snapshot of a machine; only restorable with the same RAM size and v86 version. */
export interface Snapshot {
  ramMiB: number;
  data: ArrayBuffer;
}

export class VirtualMachine {
  state: MachineState = 'apagada';
  #worker: Worker | undefined;
  #ramMiB = 0;
  #nextId = 0;
  #pending = new Map<number, Pending>();

  constructor(private readonly events: MachineEvents) {}

  /** Creates the worker: nothing of the emulator is downloaded before this call. */
  start(ramMiB: number): void {
    if (this.#worker) return;
    if (!Number.isInteger(ramMiB) || ramMiB < RAM_LIMITS_MIB.min || ramMiB > RAM_LIMITS_MIB.max) {
      throw new RangeError(`RAM fuera de límites: ${ramMiB} MiB`);
    }
    this.#ramMiB = ramMiB;
    this.#worker = new Worker(new URL('./vm.worker.ts', import.meta.url), { type: 'module' });
    this.#worker.onmessage = (event: MessageEvent<Report>) => this.#receive(event.data);
    this.#worker.onerror = (event) => this.events.error(event.message);
    this.#set('arrancando', 0);
    this.#send({ type: 'boot', ramMiB });
  }

  pause(): void {
    this.#send({ type: 'pause' });
  }

  resume(): void {
    this.#send({ type: 'resume' });
  }

  /** Keyboard input, through the serial port. */
  type(text: string): void {
    this.#send({ type: 'send', text });
  }

  /** Cold reboot with a fresh instance: everything in the guest RAM is lost. */
  reset(): void {
    const ramMiB = this.#ramMiB;
    this.powerOff();
    if (ramMiB) this.start(ramMiB);
  }

  powerOff(): void {
    this.#worker?.terminate();
    this.#worker = undefined;
    for (const { reject } of this.#pending.values()) reject(new Error('Máquina apagada'));
    this.#pending.clear();
    this.#set('apagada', 0);
  }

  async save(): Promise<Snapshot> {
    const ramMiB = this.#ramMiB;
    const data = await this.#request((id) => ({ type: 'save', id }));
    return { ramMiB, data: data! };
  }

  async restore(snapshot: Snapshot): Promise<void> {
    if (snapshot.ramMiB !== this.#ramMiB) throw new Error('El estado se guardó con otra cantidad de RAM.');
    // A copy is sent, so the same snapshot can be restored again.
    await this.#request((id) => ({ type: 'restore', id, state: snapshot.data }));
  }

  #request(command: (id: number) => Command): Promise<ArrayBuffer | undefined> {
    if (!this.#worker) return Promise.reject(new Error('La máquina está apagada.'));
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#send(command(id));
    });
  }

  #send(command: Command): void {
    this.#worker?.postMessage(command);
  }

  #set(state: MachineState, instructions: number): void {
    this.state = state;
    this.events.state(state, instructions);
  }

  #receive(report: Report): void {
    if (report.type === 'serial') this.events.serial(report.text);
    else if (report.type === 'status') this.#set(report.running ? 'en marcha' : 'en pausa', report.instructions);
    else {
      const pending = report.id === undefined ? undefined : this.#pending.get(report.id);
      if (report.id !== undefined) this.#pending.delete(report.id);
      if (report.type === 'done') pending?.resolve(report.state);
      else if (pending) pending.reject(new Error(report.message));
      else this.events.error(report.message);
    }
  }
}
