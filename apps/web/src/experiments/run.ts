import type { Outcome, Plan } from './experiment';
import type { Reply } from './experiment.worker';

const LIMIT_MS = 60_000;

export type RunPlan = (plan: Plan, onProgress: (machine: number, part: number) => void, signal: AbortSignal) => Promise<Outcome>;

/** Runs a plan in its own worker, which is always finished afterwards: the
 * program that is open does not notice. */
export const runInWorker: RunPlan = async (plan, onProgress, signal) => {
  const worker = new Worker(new URL('./experiment.worker.ts', import.meta.url), { type: 'module' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Outcome>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`El experimento ha pasado de ${LIMIT_MS / 1000} segundos y se ha detenido`)), LIMIT_MS);
      signal.addEventListener('abort', () => reject(new Error('Experimento cancelado')), { once: true });
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ('progress' in data) onProgress(data.progress.machine, data.progress.part);
        else if ('outcome' in data) resolve(data.outcome);
        else reject(new Error(data.error));
      };
      worker.onerror = () => reject(new Error('El simulador ha fallado durante el experimento'));
      worker.postMessage(plan);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
};
