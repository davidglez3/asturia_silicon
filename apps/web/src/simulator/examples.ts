import index from '../../../../examples/index.json';
import type { Isa } from '../workers/protocol';
import { isComponentId, type ComponentId } from './components';

export interface Example {
  id: string;
  isa: Isa;
  title: string;
  objective: string;
  result: string;
  explanation: string;
  components: ComponentId[];
  breakpointLines: number[];
  source: string;
}

const sources = import.meta.glob<string>('../../../../examples/*.{asm,s}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const EXAMPLES: Example[] = index.map((item) => {
  const isa: Isa = 'isa' in item ? 'rv32i' : 'v1';
  const source = sources[`../../../../examples/${item.id}.${isa === 'v1' ? 'asm' : 's'}`];
  if (source === undefined) throw new Error(`Falta el ejemplo ${item.id}`);
  return {
    id: item.id,
    isa,
    title: item.title,
    objective: item.objective,
    result: item.result,
    explanation: item.explanation,
    components: item.components.filter(isComponentId),
    breakpointLines: item.breakpointLines,
    source,
  };
});
