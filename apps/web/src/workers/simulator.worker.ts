import init, * as wasm from '../wasm/silicon';
import { Engine } from './engine';
import { PROTOCOL_VERSION, type Request, type Response } from './protocol';

const scope = self as unknown as {
  postMessage(message: Response, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<Request>) => void) | null;
};

const engine = new Engine(
  wasm,
  (message) => {
    const { state, events, memory } = message;
    scope.postMessage(message, [state.buffer, events.buffer, memory.bytes.buffer]);
  },
  {
    now: () => performance.now(),
    schedule: (action, delay) => {
      setTimeout(() => {
        try {
          action();
        } catch (error) {
          fail(null, error);
        }
      }, delay);
    },
  },
);

/** A WebAssembly trap or a full stack leaves the module unusable: the page must
 * restart it. */
const isFatal = (error: unknown) => error instanceof WebAssembly.RuntimeError || error instanceof RangeError;

function fail(id: number | null, error: unknown): void {
  if (isFatal(error)) throw error;
  scope.postMessage({ type: 'error', id, message: error instanceof Error ? error.message : String(error) });
}

const ready = init().then(() => {
  if (wasm.protocolVersion() !== PROTOCOL_VERSION) {
    throw new Error('La versión del simulador no coincide con la de la página');
  }
  scope.postMessage({ type: 'ready', version: PROTOCOL_VERSION });
});
ready.catch((error: unknown) => fail(null, error));

scope.onmessage = ({ data }) => {
  void ready.then(
    () => {
      try {
        if (data.version !== PROTOCOL_VERSION) throw new Error('Versión de protocolo no admitida');
        scope.postMessage({ type: 'reply', id: data.id, result: engine.execute(data) });
      } catch (error) {
        if (isFatal(error)) {
          // Rethrown outside the promise so that the page receives `onerror`.
          setTimeout(() => {
            throw error;
          });
        } else {
          fail(data.id, error);
        }
      }
    },
    () => undefined,
  );
};
