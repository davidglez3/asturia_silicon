/** Catalogue of the simulated hardware. The identifiers are shared by the
 * inspector, the 2D diagram, the 3D scene and the examples. */

import type { Isa } from '../workers/protocol';

export const COMPONENT_IDS = [
  'clock',
  'cpu',
  'cpu.pc',
  'cpu.ir',
  'cpu.control',
  'cpu.regs',
  'cpu.alu',
  'cpu.flags',
  'cpu.cache',
  'bus',
  'bus.address',
  'bus.data',
  'bus.control',
  'ram',
  'devices',
] as const;

export type ComponentId = (typeof COMPONENT_IDS)[number];

export const isComponentId = (id: string): id is ComponentId =>
  (COMPONENT_IDS as readonly string[]).includes(id);

/** How faithful the model is (SPEC.md, section 5). */
export type Rigor = 'exact' | 'timing' | 'conceptual';

export const RIGOR_TEXT: Record<Rigor, string> = {
  exact: 'Lógica exacta según la ISA',
  timing: 'Modelo temporal digital',
  conceptual: 'Representación conceptual',
};

export interface ComponentInfo {
  name: string;
  type: string;
  parent: ComponentId | null;
  rigor: Rigor;
  description: string;
  inputs: string;
  outputs: string;
}

export const COMPONENTS: Record<ComponentId, ComponentInfo> = {
  clock: {
    name: 'Reloj',
    type: 'Reloj',
    parent: null,
    rigor: 'timing',
    description:
      'Marca el ritmo de la máquina. Cada ciclo tiene tres microfases: Drive (se activan señales), Settle (la lógica y la memoria responden) y Latch (se guardan los resultados).',
    inputs: '—',
    outputs: 'Microfase actual, hacia toda la máquina',
  },
  cpu: {
    name: 'CPU',
    type: 'Procesador',
    parent: null,
    rigor: 'exact',
    description:
      'Lee instrucciones de la memoria y las ejecuta de una en una. Cada instrucción pasa por entre tres y cinco etapas.',
    inputs: 'Bus de datos, reloj',
    outputs: 'Bus de direcciones, de datos y de control',
  },
  'cpu.pc': {
    name: 'Contador de programa (PC)',
    type: 'Registro',
    parent: 'cpu',
    rigor: 'exact',
    description:
      'Contiene la dirección de la instrucción en curso. Al terminarla avanza 4 bytes o, si hay un salto, toma la dirección de destino.',
    inputs: 'PC + 4 o destino del salto',
    outputs: 'Bus de direcciones, durante Fetch',
  },
  'cpu.ir': {
    name: 'Registro de instrucción (IR)',
    type: 'Registro',
    parent: 'cpu',
    rigor: 'exact',
    description: 'Guarda los 32 bits de la instrucción leída mientras se decodifica y ejecuta.',
    inputs: 'Bus de datos',
    outputs: 'Unidad de control',
  },
  'cpu.control': {
    name: 'Unidad de control',
    type: 'Control',
    parent: 'cpu',
    rigor: 'timing',
    description:
      'Interpreta la instrucción y decide qué hace cada parte de la CPU en cada etapa.',
    inputs: 'IR, flags, reloj',
    outputs: 'Etapa actual, señales de lectura y escritura',
  },
  'cpu.regs': {
    name: 'Banco de registros',
    type: 'Memoria interna',
    parent: 'cpu',
    rigor: 'exact',
    description:
      'Ocho registros de 32 bits, R0 a R7. Son la memoria más rápida de la máquina y el origen y destino de las operaciones.',
    inputs: 'Resultado de la ALU o dato leído, en Writeback',
    outputs: 'Operandos de la ALU, dato que se escribe en la RAM',
  },
  'cpu.alu': {
    name: 'ALU',
    type: 'Lógica combinacional',
    parent: 'cpu',
    rigor: 'exact',
    description:
      'Unidad aritmético-lógica: suma, resta, desplaza y opera bit a bit. También calcula las direcciones de memoria.',
    inputs: 'Dos operandos: registros o un valor inmediato',
    outputs: 'Resultado y nuevos flags',
  },
  'cpu.flags': {
    name: 'Flags',
    type: 'Registro',
    parent: 'cpu',
    rigor: 'exact',
    description:
      'Cuatro bits sobre la última operación: Z (cero), N (negativo), C (acarreo; en una resta, sin préstamo) y V (desbordamiento con signo). Los saltos condicionales los consultan.',
    inputs: 'ALU',
    outputs: 'Unidad de control',
  },
  'cpu.cache': {
    name: 'Caché',
    type: 'Memoria interna',
    parent: 'cpu',
    rigor: 'timing',
    description:
      'Guarda copias de lo último leído de la RAM: una para instrucciones, otra para datos o las dos, según la máquina. Si el dato está, la lectura no usa el bus. Las escrituras van siempre a la RAM y actualizan la copia.',
    inputs: 'Dirección que se lee, bus de datos',
    outputs: 'IR en Fetch, dato leído en Memory',
  },
  bus: {
    name: 'Bus del sistema',
    type: 'Bus',
    parent: null,
    rigor: 'exact',
    description:
      'Conjunto de líneas que comunica la CPU con la RAM y los periféricos. Cada línea vale 0, 1, Z si nadie la activa o X si hay conflicto.',
    inputs: 'CPU y RAM',
    outputs: 'CPU y RAM',
  },
  'bus.address': {
    name: 'Bus de direcciones',
    type: 'Bus de 32 líneas',
    parent: 'bus',
    rigor: 'exact',
    description: 'Indica qué posición de la memoria se quiere leer o escribir. Solo lo activa la CPU.',
    inputs: 'CPU',
    outputs: 'RAM',
  },
  'bus.data': {
    name: 'Bus de datos',
    type: 'Bus de 32 líneas',
    parent: 'bus',
    rigor: 'exact',
    description:
      'Transporta el dato. En una lectura lo activa la RAM; en una escritura, la CPU. El resto del tiempo queda en Z.',
    inputs: 'CPU o RAM, nunca a la vez',
    outputs: 'La otra parte',
  },
  'bus.control': {
    name: 'Bus de control',
    type: 'Bus de 2 líneas',
    parent: 'bus',
    rigor: 'exact',
    description: 'Dos líneas indican si el acceso es de lectura (RD) o de escritura (WR).',
    inputs: 'CPU',
    outputs: 'RAM',
  },
  ram: {
    name: 'RAM',
    type: 'Memoria',
    parent: null,
    rigor: 'exact',
    description:
      'Guarda el programa y los datos. Se direcciona por bytes, pero se lee y escribe en palabras de 4 bytes, con el byte menos significativo primero.',
    inputs: 'Bus de direcciones, de datos y de control',
    outputs: 'Bus de datos',
  },
  devices: {
    name: 'Periféricos',
    type: 'Entrada y salida',
    parent: null,
    rigor: 'timing',
    description:
      'Consola serie, temporizador, controlador de interrupciones y pantalla. La CPU los maneja con LOAD y STORE en direcciones reservadas, como si fueran memoria.',
    inputs: 'Bus de direcciones, de datos y de control; teclado',
    outputs: 'Bus de datos, petición de interrupción',
  },
};

/** RV32I has no flags; the cache is optional. */
export const isInstalled = (id: ComponentId, isa: Isa, cache: boolean): boolean =>
  id === 'cpu.flags' ? isa === 'v1' : id === 'cpu.cache' ? cache : true;

/** What changes in RV32I. */
export const RV32I_INFO: Partial<Record<ComponentId, Partial<ComponentInfo>>> = {
  'cpu.regs': {
    description:
      'Treinta y dos registros de 32 bits, x0 a x31, con los nombres del convenio de llamadas. x0 (zero) siempre vale 0. Son el origen y destino de todas las operaciones.',
  },
  'cpu.control': { inputs: 'IR, comparación de la ALU, reloj' },
  'cpu.alu': {
    description:
      'Unidad aritmético-lógica: suma, resta, desplaza, compara y opera bit a bit. También calcula las direcciones de memoria y de los saltos. En RISC-V no hay flags: los saltos comparan dos registros.',
    outputs: 'Resultado, o si se cumple la condición de un salto',
  },
  'bus.control': {
    type: 'Bus de 6 líneas',
    description:
      'Dos líneas indican si el acceso es de lectura (RD) o de escritura (WR). Otras cuatro (BE) indican qué bytes de la palabra intervienen, porque RV32I también maneja datos de 8 y 16 bits.',
  },
  ram: {
    description:
      'Guarda el programa y los datos. El bus transporta palabras de 4 bytes, con el byte menos significativo primero; en una escritura solo cambian los bytes señalados.',
  },
  devices: {
    description:
      'Consola serie, temporizador, controlador de interrupciones y pantalla. La CPU los maneja con lw y sw en direcciones reservadas, como si fueran memoria.',
  },
};

/** Descriptions that change when the processor is the pipeline. */
export const PIPELINE_DESCRIPTIONS: Partial<Record<ComponentId, string>> = {
  cpu: 'Trabaja con hasta cinco instrucciones a la vez, cada una en una etapa distinta. Todas terminan en orden, así que el resultado es el mismo que ejecutándolas de una en una.',
  'cpu.pc':
    'Contiene la dirección de la próxima instrucción que se va a leer, que va por delante de las que se están ejecutando. Un salto tomado lo cambia y descarta lo leído de más.',
  'cpu.ir': 'Muestra los 32 bits de la última instrucción leída.',
  'cpu.control':
    'Hace avanzar las cinco etapas y detecta los riesgos: detiene Decode si falta un dato, adelanta resultados a Execute y descarta instrucciones tras un salto.',
  'cpu.flags':
    'Se actualizan en Writeback, en orden. Un salto condicional puede recibir antes los valores nuevos mediante forwarding.',
};
