import { BaseVfs, type Node, type Tx } from './vfs';

export class MemoryVfs extends BaseVfs {
  private nodes = new Map<string, Node>();
  private queue: Promise<unknown> = Promise.resolve();

  protected transaction<T>(_write: boolean, body: (tx: Tx) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const draft = new Map(this.nodes);
      const result = await body({
        all: async () => [...draft.values()],
        put: (node) => void draft.set(node.path, node),
        delete: (path) => void draft.delete(path),
      });
      this.nodes = draft;
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }
}
