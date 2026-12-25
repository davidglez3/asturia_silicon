import { BaseVfs, type Node, type Tx } from './vfs';

const STORE = 'nodes';

export const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export class IndexedDbVfs extends BaseVfs {
  private constructor(private readonly db: IDBDatabase) {
    super();
  }

  static async open(name: string): Promise<IndexedDbVfs> {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'path' });
    const db = await done(request);
    db.onversionchange = () => db.close();
    return new IndexedDbVfs(db);
  }

  close(): void {
    this.db.close();
  }

  // The body must only await requests of this transaction, or it auto-commits.
  protected async transaction<T>(write: boolean, body: (tx: Tx) => Promise<T>): Promise<T> {
    const tx = this.db.transaction(STORE, write ? 'readwrite' : 'readonly');
    const store = tx.objectStore(STORE);
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada'));
    });
    committed.catch(() => {});
    let result: T;
    try {
      result = await body({
        all: () => done(store.getAll() as IDBRequest<Node[]>),
        put: (node) => void store.put(node),
        delete: (path) => void store.delete(path),
      });
    } catch (error) {
      tx.abort();
      throw error;
    }
    await committed;
    return result;
  }
}
