import { afterEach, expect, it, vi } from 'vitest';
import { readProjectFile } from '../../../src/project/import';

afterEach(() => vi.unstubAllGlobals());

it('does not start to import if it was cancelled while reading the file', async () => {
  const create = vi.fn();
  vi.stubGlobal('Worker', create);
  const controller = new AbortController();
  const file = {
    size: 1,
    arrayBuffer: async () => {
      controller.abort();
      return new ArrayBuffer(1);
    },
  } as unknown as File;
  await expect(readProjectFile(file, controller.signal)).rejects.toThrow('Importación cancelada');
  expect(create).not.toHaveBeenCalled();
});
