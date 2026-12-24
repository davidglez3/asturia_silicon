import type { WorkerLike } from '../../src/simulator/client';
import { Engine } from '../../src/workers/engine';
import type { Request, Response } from '../../src/workers/protocol';
import { wasm } from './wasm';

/** Worker that runs the real engine in this thread, answering asynchronously. */
export class LocalWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<Response>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly received: Request[] = [];
  private readonly engine = new Engine(wasm, (message) => this.emit(message), {
    now: () => performance.now(),
    schedule: (action, delay) => void setTimeout(action, delay),
  });
  postMessage(message: Request) {
    this.received.push(message);
    queueMicrotask(() => {
      try {
        this.emit({ type: 'reply', id: message.id, result: this.engine.execute(message) });
      } catch (error) {
        this.emit({ type: 'error', id: message.id, message: (error as Error).message });
      }
    });
  }
  terminate() {
    this.engine.execute({ type: 'pause' });
  }
  private emit(data: Response) {
    this.onmessage?.({ data } as MessageEvent<Response>);
  }
}
