// One battery for every VirtualFileSystem, run by Vitest and inside the browser.
import { VfsError, type VirtualFileSystem } from '../../../src/project/vfs';

const bytes = (text: string) => new TextEncoder().encode(text);
const text = async (fs: VirtualFileSystem, path: string) => new TextDecoder().decode(await fs.read(path));
const paths = async (fs: VirtualFileSystem) => (await fs.list()).map((e) => e.path);

function equal(actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`esperado ${e}, obtenido ${a}`);
}

async function fails(operation: Promise<unknown>, code: VfsError['code']): Promise<void> {
  try {
    await operation;
  } catch (error) {
    if (error instanceof VfsError && error.code === code) return;
    throw error;
  }
  throw new Error(`se esperaba el error «${code}»`);
}

export const contract: [string, (fs: VirtualFileSystem) => Promise<void>][] = [
  [
    'replaces everything only with folders that exist and names that do not clash',
    async (fs) => {
      await fs.write('a', bytes('uno'));
      const file = (path: string) => ({ path, data: bytes('x') });
      await fails(fs.replaceAll({ directories: [], files: [file('falta/a')] }), 'not-a-directory');
      await fails(fs.replaceAll({ directories: [], files: [file('B'), file('b')] }), 'exists');
      // The sigma at the end of a word is the same letter.
      await fails(fs.replaceAll({ directories: [], files: [file('ας'), file('ασ')] }), 'exists');
      equal(await paths(fs), ['a']);
      await fs.replaceAll({ directories: ['d'], files: [file('d/a')] });
      equal(await fs.contents(), { directories: ['d'], files: [file('d/a')] });
    },
  ],
  [
    'starts empty, writes, reads and overwrites',
    async (fs) => {
      equal(await paths(fs), []);
      await fs.write('a.txt', bytes('uno'));
      await fs.write('a.txt', bytes('añadido'));
      equal(await text(fs, 'a.txt'), 'añadido');
      const [entry] = await fs.list();
      equal([entry?.type, entry?.size], ['file', 8]);
    },
  ],
  [
    'does not share buffers with the caller',
    async (fs) => {
      const data = bytes('abc');
      await fs.write('a', data);
      data[0] = 0;
      (await fs.read('a'))[1] = 0;
      equal(await text(fs, 'a'), 'abc');
    },
  ],
  [
    'requires parent directories',
    async (fs) => {
      await fails(fs.write('dir/a', bytes('')), 'not-a-directory');
      await fails(fs.mkdir('x/y'), 'not-a-directory');
      await fs.write('f', bytes(''));
      await fails(fs.write('f/a', bytes('')), 'not-a-directory');
    },
  ],
  [
    'rejects unsafe paths and collisions',
    async (fs) => {
      for (const path of ['../a', '/a', 'C:/a', 'a/../b', 'con', 'NUL.txt', 'a\\b', 'a.', '']) {
        await fails(fs.write(path, bytes('')), 'invalid');
      }
      await fs.mkdir('Dir');
      await fails(fs.mkdir('dir'), 'exists');
      await fails(fs.write('DIR', bytes('')), 'exists');
      await fails(fs.write('Dir', bytes('')), 'not-a-file');
      await fails(fs.read('Dir'), 'not-a-file');
      await fails(fs.read('nada'), 'not-found');
    },
  ],
  [
    'renames a directory with its contents, never overwriting',
    async (fs) => {
      await fs.mkdir('a');
      await fs.mkdir('a/b');
      await fs.write('a/b/f', bytes('x'));
      await fs.write('ab', bytes('y'));
      await fails(fs.rename('a', 'ab'), 'exists');
      await fails(fs.rename('a', 'a/c'), 'invalid');
      await fails(fs.rename('zzz', 'w'), 'not-found');
      await fs.rename('a', 'c');
      equal(await paths(fs), ['ab', 'c', 'c/b', 'c/b/f']);
      equal(await text(fs, 'c/b/f'), 'x');
      await fs.rename('ab', 'AB');
      equal(await text(fs, 'AB'), 'y');
    },
  ],
  [
    'creates a file without overwriting another one',
    async (fs) => {
      await fs.create('a', bytes('uno'));
      await fails(fs.create('A', bytes('dos')), 'exists');
      await fails(fs.create('x/a', bytes('')), 'not-a-directory');
      equal(await paths(fs), ['a']);
      equal(await text(fs, 'a'), 'uno');
    },
  ],
  [
    'removes a directory recursively without touching similar names',
    async (fs) => {
      await fs.mkdir('a');
      await fs.write('a/f', bytes(''));
      await fs.write('ab', bytes(''));
      await fs.remove('a');
      equal(await paths(fs), ['ab']);
      await fails(fs.remove('a'), 'not-found');
    },
  ],
  [
    'replaces the whole tree, or nothing on error',
    async (fs) => {
      await fs.write('old', bytes('keep'));
      await fails(
        fs.replaceAll({ directories: [], files: [{ path: 'ok', data: bytes('') }, { path: '../x', data: bytes('') }] }),
        'invalid',
      );
      equal(await paths(fs), ['old']);
      await fs.replaceAll({ directories: ['d/e', 'd'], files: [{ path: 'd/e/f', data: bytes('n') }] });
      equal(await paths(fs), ['d', 'd/e', 'd/e/f']);
    },
  ],
  [
    'serialises concurrent writes without losing any',
    async (fs) => {
      await Promise.all(Array.from({ length: 20 }, (_, i) => fs.write(`f${i}`, bytes(`${i}`))));
      equal((await fs.list()).length, 20);
    },
  ],
];
