import type { VirtualFileSystem } from './vfs';

export const isFull = (error: unknown) => error instanceof Error && error.name === 'QuotaExceededError';

/** The same files. When there is no room for a change, `makeRoom` gives up
 * something and it is tried again, until it fits or nothing is left. Each
 * change is all or nothing, so it can be repeated. */
export function withRoom(fs: VirtualFileSystem, makeRoom: () => Promise<boolean>): VirtualFileSystem {
  const insist = async (change: () => Promise<void>): Promise<void> => {
    for (;;) {
      try {
        return await change();
      } catch (error) {
        if (!isFull(error) || !(await makeRoom().catch(() => false))) throw error;
      }
    }
  };
  return {
    list: () => fs.list(),
    read: (path) => fs.read(path),
    contents: () => fs.contents(),
    create: (path, data) => insist(() => fs.create(path, data)),
    write: (path, data) => insist(() => fs.write(path, data)),
    mkdir: (path) => insist(() => fs.mkdir(path)),
    rename: (from, to) => insist(() => fs.rename(from, to)),
    remove: (path) => insist(() => fs.remove(path)),
    replaceAll: (contents) => insist(() => fs.replaceAll(contents)),
  };
}
