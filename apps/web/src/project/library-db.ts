import { done } from './vfs-idb';

/** Where the library is kept. */
export interface LibraryStore {
  /** Undefined if there is nothing yet. */
  read(): Promise<unknown>;
  write(library: object): Promise<void>;
}

const STORE = 'libraries';
/** There is one project so far. The experiments are of all of them. */
type Key = 'default' | 'experiments';

/** Apart from the files: a page of an earlier version can still open those. */
export async function openLibrary(key: Key = 'default', name = 'asturia-silicon-lab'): Promise<LibraryStore> {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  const db = await done(request);
  db.onversionchange = () => db.close();
  return {
    read: () => done(db.transaction(STORE).objectStore(STORE).get(key)),
    write: (library) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada'));
        tx.objectStore(STORE).put(library, key);
      }),
  };
}
