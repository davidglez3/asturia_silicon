import { readFileSync } from 'node:fs';
import { INITIAL_CACHE } from '../../src/simulator/machine';
import * as wasm from '../../src/wasm/silicon';

wasm.initSync({ module: readFileSync(new URL('../../src/wasm/silicon_bg.wasm', import.meta.url)) });

export { wasm };

/** Both caches as they are when added, or none. */
export const CACHED = { instruction: INITIAL_CACHE, data: INITIAL_CACHE };
export const NO_CACHE = { instruction: null, data: null };

const examples = new URL('../../../../examples/', import.meta.url);
export const readExample = (name: string) => readFileSync(new URL(name, examples), 'utf8');

export interface ExampleIndex {
  id: string;
  isa?: 'rv32i';
  devices?: boolean;
  expected: { stateHash: string };
}
export const exampleIndex = JSON.parse(readExample('index.json')) as ExampleIndex[];
