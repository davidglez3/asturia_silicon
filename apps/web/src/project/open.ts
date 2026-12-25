import type { VirtualFileSystem } from './vfs';
import { IndexedDbVfs } from './vfs-idb';

/** The project of this browser. Only one window can write in it: the others
 * would overwrite its changes without knowing. */
export async function openProject(): Promise<{ fs: VirtualFileSystem; writable: boolean }> {
  const fs = await IndexedDbVfs.open('asturia-silicon-project');
  const writable = await new Promise<boolean>((resolve, reject) => {
    navigator.locks
      .request('asturia-silicon-project', { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        // Kept until the window is closed.
        return lock && new Promise(() => undefined);
      })
      .catch(reject);
  });
  return { fs, writable };
}
