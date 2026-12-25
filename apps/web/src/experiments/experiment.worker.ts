import init, * as wasm from '../wasm/silicon';
import type { Outcome, Plan } from './experiment';
import { runPlan } from './runner';

export type Reply = { progress: { machine: number; part: number } } | { outcome: Outcome } | { error: string };

const scope = self as unknown as { postMessage(reply: Reply): void; onmessage: ((event: MessageEvent<Plan>) => void) | null };

scope.onmessage = ({ data }) => {
  let said = 0;
  init()
    .then(() =>
      runPlan(wasm, data, {
        now: () => performance.now(),
        progress: (machine, part) => {
          if (part > 0 && performance.now() - said < 100) return;
          said = performance.now();
          scope.postMessage({ progress: { machine, part } });
        },
      }),
    )
    .then(
      (outcome) => scope.postMessage({ outcome }),
      (error: unknown) => scope.postMessage({ error: error instanceof Error ? error.message : String(error) }),
    );
};
