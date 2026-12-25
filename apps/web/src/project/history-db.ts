import { done } from './vfs-idb';

/** Where the history is kept: an index, and each different content once. */
export interface HistoryStore {
  /** Undefined if there is nothing yet. */
  read(): Promise<unknown>;
  blob(hash: string): Promise<Uint8Array | undefined>;
  /** Those that are there. */
  blobs(hashes: string[]): Promise<Map<string, Uint8Array>>;
  /** All of it, or nothing. */
  commit(index: object, added: Map<string, Uint8Array>, removed: string[]): Promise<void>;
}

const [INDEX, BLOBS] = ['index', 'blobs'];
const PROJECT = 'default';

/** Apart from the files: a page of an earlier version can still open those. */
export async function openHistory(name = 'asturia-silicon-history'): Promise<HistoryStore> {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => [INDEX, BLOBS].forEach((store) => request.result.createObjectStore(store));
  const db = await done(request);
  db.onversionchange = () => db.close();
  return {
    read: () => done(db.transaction(INDEX).objectStore(INDEX).get(PROJECT)),
    blob: (hash) => done(db.transaction(BLOBS).objectStore(BLOBS).get(hash) as IDBRequest<Uint8Array | undefined>),
    blobs: async (hashes) => {
      const store = db.transaction(BLOBS).objectStore(BLOBS);
      const found = await Promise.all(hashes.map(async (hash) => [hash, await done(store.get(hash) as IDBRequest<Uint8Array | undefined>)] as const));
      return new Map(found.filter((item): item is [string, Uint8Array] => item[1] !== undefined));
    },
    commit: (index, added, removed) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction([INDEX, BLOBS], 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada'));
        tx.objectStore(INDEX).put(index, PROJECT);
        for (const [hash, data] of added) tx.objectStore(BLOBS).put(data, hash);
        for (const hash of removed) tx.objectStore(BLOBS).delete(hash);
      }),
  };
}
