import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { VirtualFileSystem } from '../../../src/project/vfs';
import { contract } from './vfs-contract';
import { IndexedDbVfs } from '../../../src/project/vfs-idb';
import { MemoryVfs } from '../../../src/project/vfs-memory';

const implementations: [string, () => Promise<VirtualFileSystem>][] = [
  ['MemoryVfs', async () => new MemoryVfs()],
  ['IndexedDbVfs', () => IndexedDbVfs.open(crypto.randomUUID())],
];

describe.each(implementations)('%s', (_name, create) => {
  it.each(contract)('%s', async (_title, run) => {
    await run(await create());
  });
});

it('IndexedDbVfs keeps the data after reopening', async () => {
  const first = await IndexedDbVfs.open('persist');
  await first.write('a', new Uint8Array([1, 2]));
  first.close();
  const second = await IndexedDbVfs.open('persist');
  expect([...(await second.read('a'))]).toEqual([1, 2]);
});
