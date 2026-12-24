import index from '../../../../examples/index.json';
import { isComponentId, type ComponentId } from './components';

export interface Example {
  id: string;
  title: string;
  objective: string;
  result: string;
  explanation: string;
  components: ComponentId[];
  breakpointLines: number[];
  source: string;
}

const sources = import.meta.glob<string>('../../../../examples/*.asm', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const EXAMPLES: Example[] = index.map((item) => {
  const source = sources[`../../../../examples/${item.id}.asm`];
  if (source === undefined) throw new Error(`Falta el ejemplo ${item.id}`);
  return {
    id: item.id,
    title: item.title,
    objective: item.objective,
    result: item.result,
    explanation: item.explanation,
    components: item.components.filter(isComponentId),
    breakpointLines: item.breakpointLines,
    source,
  };
});
