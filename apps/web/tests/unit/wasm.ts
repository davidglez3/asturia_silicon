import { readFileSync } from 'node:fs';
import * as wasm from '../../src/wasm/silicon';

wasm.initSync({ module: readFileSync(new URL('../../src/wasm/silicon_bg.wasm', import.meta.url)) });

export { wasm };

const examples = new URL('../../../../examples/', import.meta.url);
export const readExample = (name: string) => readFileSync(new URL(name, examples), 'utf8');

export interface ExampleIndex {
  id: string;
  isa?: 'rv32i';
  devices?: boolean;
  expected: { stateHash: string };
}
export const exampleIndex = JSON.parse(readExample('index.json')) as ExampleIndex[];
