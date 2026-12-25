import {
  PROTOCOL_VERSION,
  type Isa,
  type Assembly,
  type Command,
  type ExecutionPoint,
  type MachineConfig,
  type Request,
  type Response,
  type Result,
  type StateMessage,
} from '../workers/protocol';

import type { Notice } from './machine';

/** The part of `Worker` that the client needs. */
export interface WorkerLike {
  postMessage(message: Request): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<Response>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface ClientEvents {
  state(message: StateMessage): void;
  /** The worker stopped working; the client can no longer be used. */
  crashed(message: string): void;
}

interface Pending {
  resolve(result: Result): void;
  reject(error: Error): void;
}

/** Request and reply communication with the simulation worker. */
export class SimulatorClient {
  private nextId = 1;
  private failure: string | null = null;
  private readonly pending = new Map<number, Pending>();

  constructor(
    private readonly worker: WorkerLike,
    private readonly events: ClientEvents,
  ) {
    worker.onmessage = ({ data }) => this.receive(data);
    worker.onerror = (event) => {
      event.preventDefault?.();
      this.crash(event.message || 'No se ha podido cargar el simulador');
    };
  }

  send(command: Command): Promise<Result> {
    if (this.failure !== null) return Promise.reject(new Error(this.failure));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ version: PROTOCOL_VERSION, id, ...command });
    });
  }

  async assemble(source: string, isa?: Isa): Promise<Assembly> {
    const result = await this.send({ type: 'assemble', source, isa });
    if (!result || !('words' in result)) throw new Error('Respuesta inesperada del simulador');
    return result;
  }

  /** Returns the machine that was created. */
  async initialize(config: MachineConfig): Promise<MachineConfig> {
    const result = await this.send({ type: 'initialize', config });
    if (!result || !('applied' in result)) throw new Error('Respuesta inesperada del simulador');
    return result.applied;
  }

  async checkMachine(config: MachineConfig, programBytes: number): Promise<Notice[]> {
    const result = await this.send({ type: 'checkMachine', config, programBytes });
    if (!result || !('notices' in result)) throw new Error('Respuesta inesperada del simulador');
    return result.notices;
  }

  async fingerprint(): Promise<ExecutionPoint> {
    const result = await this.send({ type: 'fingerprint' });
    if (!result || !('hash' in result)) throw new Error('Respuesta inesperada del simulador');
    return result;
  }

  async replay(point: ExecutionPoint): Promise<boolean> {
    const result = await this.send({ type: 'replay', point });
    return result !== null && 'replayed' in result && result.replayed;
  }

  async listExecutable(file: Uint8Array): Promise<string> {
    const result = await this.send({ type: 'listExecutable', file });
    if (!result || !('listing' in result)) throw new Error('Respuesta inesperada del simulador');
    return result.listing;
  }

  dispose(): void {
    this.failure ??= 'El simulador está cerrado';
    this.rejectAll(this.failure);
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
  }

  private receive(message: Response): void {
    switch (message.type) {
      case 'ready':
        break;
      case 'state':
        this.events.state(message);
        break;
      case 'reply':
        this.pending.get(message.id)?.resolve(message.result);
        this.pending.delete(message.id);
        break;
      case 'error':
        if (message.id === null) {
          this.crash(message.message);
        } else {
          this.pending.get(message.id)?.reject(new Error(message.message));
          this.pending.delete(message.id);
        }
    }
  }

  private crash(message: string): void {
    if (this.failure !== null) return;
    this.failure = message;
    this.dispose();
    this.events.crashed(message);
  }

  private rejectAll(message: string): void {
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
  }
}
