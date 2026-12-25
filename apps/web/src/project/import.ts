import { ImportError, LIMITS, type Manifest } from './project-zip';
import type { ProjectContents } from './vfs';

export type ImportedProject = ProjectContents & { manifest: Manifest };
const LIMIT_MS = 10_000;

/** Reads a project in its own worker, which is always finished afterwards. */
export async function readProjectFile(file: File, signal?: AbortSignal): Promise<ImportedProject> {
  // Before reading it: a huge file must not reach the memory.
  if (file.size > LIMITS.archive) throw new ImportError('El archivo es demasiado grande');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<ImportedProject>((resolve, reject) => {
      timer = setTimeout(() => reject(new ImportError('La lectura ha tardado demasiado y se ha cancelado')), LIMIT_MS);
      signal?.addEventListener('abort', () => reject(new ImportError('Importación cancelada')), { once: true });
      worker.onmessage = ({ data }: MessageEvent<{ project?: ImportedProject; error?: string }>) =>
        data.project ? resolve(data.project) : reject(new ImportError(data.error ?? 'No se ha podido leer el proyecto'));
      worker.onerror = () => reject(new ImportError('No se ha podido leer el proyecto'));
      worker.postMessage(bytes, [bytes.buffer]);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}
