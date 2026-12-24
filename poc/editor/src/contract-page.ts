import { contract } from './vfs-contract';
import type { VirtualFileSystem } from './vfs';
import { IndexedDbVfs } from './vfs-idb';
import { MemoryVfs } from './vfs-memory';

const implementations: [string, () => Promise<VirtualFileSystem>][] = [
  ['memoria', async () => new MemoryVfs()],
  ['indexeddb', () => IndexedDbVfs.open(`contract-${crypto.randomUUID()}`)],
];

const lines: string[] = [];
for (const [name, create] of implementations) {
  for (const [title, run] of contract) {
    try {
      await run(await create());
      lines.push(`OK ${name}: ${title}`);
    } catch (error) {
      lines.push(`FALLO ${name}: ${title}: ${String(error)}`);
    }
  }
}
const out = document.querySelector('#out')!;
out.textContent = lines.join('\n');
out.setAttribute('data-done', 'true');
