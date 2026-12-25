import type { End, EventKind, Fault, Lines, Operand, SimulatorEvent, StallCause } from './decode';
import { level, value } from './decode';

export type Base = 'hex' | 'dec' | 'bin';

export const hex = (word: number, digits = 8) =>
  `0x${(word >>> 0).toString(16).toUpperCase().padStart(digits, '0')}`;

/** Binary in groups of 8 bits. */
export const bin = (word: number, digits = 32) =>
  (word >>> 0)
    .toString(2)
    .padStart(digits, '0')
    .replace(/\B(?=(\d{8})+$)/g, ' ');

/** Signed decimal, with the unsigned value when it differs. */
export function dec(word: number): string {
  const signed = word | 0;
  return signed < 0 ? `${signed} (${word >>> 0} sin signo)` : String(signed);
}

export function word(value: number, base: Base): string {
  return base === 'hex' ? hex(value) : base === 'bin' ? bin(value) : String(value | 0);
}

/** Bytes, in the unit in which they are a small whole number. */
export const size = (bytes: number): string =>
  bytes >= 1048576 ? `${bytes / 1048576} MiB` : bytes >= 1024 ? `${bytes / 1024} KiB` : `${bytes} bytes`;

export const count = (value: number) => value.toLocaleString('es-ES', { useGrouping: 'always' });

/** A group of lines: its number, or its individual levels if it has none. */
export function lines(group: Lines, width = 32): string {
  const number = width === 32 ? value(group) : null;
  if (number !== null) return hex(number);
  const levels = Array.from({ length: width }, (_, i) => level(group, width - 1 - i));
  return levels.every((item) => item === 'Z') ? 'Z (sin señal)' : levels.join('');
}

export function describeFault({ kind, detail }: Fault): string {
  switch (kind) {
    case 'FetchMisaligned':
      return `el PC (${hex(detail)}) no es múltiplo de 4`;
    case 'FetchOutOfRange':
      return `el PC (${hex(detail)}) está fuera de la memoria`;
    case 'IllegalInstruction':
      return detail === 0
        ? 'se ha intentado ejecutar memoria vacía; ¿falta detener el programa?'
        : `${hex(detail)} no es una instrucción válida`;
    case 'DataMisaligned':
      return `la dirección ${hex(detail)} no es múltiplo del tamaño del dato`;
    case 'DataOutOfRange':
      return `la dirección ${hex(detail)} está fuera de la memoria`;
  }
}

const STAGE_TEXT = {
  Fetch: 'Fetch: leer la instrucción',
  Decode: 'Decode: interpretar la instrucción',
  Execute: 'Execute: operar',
  Memory: 'Memory: acceder a la RAM',
  Writeback: 'Writeback: guardar el resultado',
};

export const STALL_TEXT: Record<StallCause, string> = {
  data: 'espera un dato que aún no está listo',
  memory: 'espera a que responda la RAM',
  bus: 'encuentra el bus ocupado por Memory',
};

export const OPERAND_TEXT: Record<Operand, string> = {
  a: 'el primer operando',
  b: 'el segundo operando',
  flags: 'los flags',
};

const DRIVER_TEXT = { cpu: 'La CPU', ram: 'La RAM', device: 'Un periférico' };

export const SOURCE_TEXT = { timer: 'temporizador', console: 'consola' };

const flagText = (flags: { z: boolean; n: boolean; c: boolean; v: boolean }) =>
  `Z=${+flags.z} N=${+flags.n} C=${+flags.c} V=${+flags.v}`;

export function describeEvent(event: SimulatorEvent): string {
  switch (event.kind) {
    case 'stage':
      return `Comienza ${STAGE_TEXT[event.stage]}`;
    case 'busReleased':
      return 'El bus queda libre';
    case 'read':
      return `La CPU pide leer ${hex(event.address)}`;
    case 'write':
      return `La CPU pide escribir en ${hex(event.address)}`;
    case 'data':
      return `${DRIVER_TEXT[event.driver]} pone ${hex(event.data)} en el bus de datos`;
    case 'fetched':
      return `IR ← ${hex(event.word)}`;
    case 'decoded':
      return `Instrucción reconocida: ${hex(event.word)}`;
    case 'result':
      return `Resultado de Execute: ${hex(event.result)}`;
    case 'register':
      return `${event.name}: ${hex(event.old)} → ${hex(event.new)}`;
    case 'flags':
      return `Flags: ${flagText(event.new)}`;
    case 'memory':
      return `Memoria ${hex(event.address)}: ${hex(event.old)} → ${hex(event.new)}`;
    case 'pc':
      return `PC: ${hex(event.old)} → ${hex(event.new)}`;
    case 'halted':
      return 'Fin del programa: la máquina se detiene';
    case 'faulted':
      return `Fallo: ${describeFault(event.fault)}`;
    case 'flagsComputed':
      return `Execute calcula los flags: ${flagText(event.flags)}`;
    case 'device':
      return `Periférico ${hex(event.address)} ← ${hex(event.value)}`;
    case 'cacheHit':
      return `Acierto de caché en ${hex(event.address)}: conjunto ${event.set}, vía ${event.way}`;
    case 'cacheMiss':
      return `Fallo de caché en ${hex(event.address)}: hay que traer su línea al conjunto ${event.set}`;
    case 'lineFilled':
      return `La caché guarda la línea ${hex(event.address)} en el conjunto ${event.set}, vía ${event.way}${event.evicted === null ? '' : `, y sale ${hex(event.evicted)}`}`;
    case 'interruptRequested':
      return `Petición de interrupción: ${SOURCE_TEXT[event.source]}`;
    case 'interruptTaken':
      return `Interrupción: se guarda el PC ${hex(event.pc)} y se salta a ${hex(event.vector)}`;
    case 'interruptFinished':
      return `Fin de la interrupción: se vuelve a ${hex(event.pc)}`;
    case 'characterSent':
      return `La consola termina de enviar ${hex(event.code, 2)}`;
    case 'characterReceived':
      return `La consola recibe ${hex(event.code, 2)}${event.accepted ? '' : ', pero se pierde: hay demasiados sin leer'}`;
    case 'stalled':
      return `${event.during} ${STALL_TEXT[event.cause]}`;
    case 'flushed':
      return event.count === 1
        ? 'Se descarta una instrucción que no tocaba ejecutar'
        : `Se descartan ${event.count} instrucciones que no tocaba ejecutar`;
    case 'registerRead':
      return `Se lee ${event.name}: ${hex(event.value)}`;
    case 'branch':
      return `Salto ${event.taken ? 'tomado' : 'no tomado'}: sigue en ${hex(event.next)}`;
    case 'loaded':
      return `Dato leído de ${hex(event.address)}: ${hex(event.value)}`;
    case 'forwarded':
      return `Forwarding: Execute recibe ${OPERAND_TEXT[event.operand]} desde ${event.from}`;
  }
}

const END_TEXT: Record<Exclude<End, 'none'>, string> = {
  pc: 'PC',
  ir: 'IR',
  control: 'control',
  registers: 'registros',
  flags: 'flags',
  alu: 'ALU',
  cache: 'caché',
  latch: 'registro intermedio',
  ram: 'RAM',
  devices: 'periféricos',
  bus: 'bus',
  saved: 'copia de la interrupción',
};

/** Where the values of an event come from and go to, as the engine tells it. */
export function describeOrigin(event: SimulatorEvent): string | null {
  const { from, to } = event.route;
  const parts: string[] = [];
  if ('inputs' in event) {
    const used = event.inputs.filter((input) => input !== null);
    if (used.length > 0) parts.push(used.map(({ value, from: origin }) => `${hex(value)} de ${END_TEXT[origin as Exclude<End, 'none'>]}`).join(' y '));
  } else if (from !== 'none' && to !== 'none') {
    parts.push(`${END_TEXT[from]} → ${END_TEXT[to]}`);
  }
  if (event.kind === 'stalled' && event.on) parts.push(`depende de ${event.on.name}, de la instrucción n.º ${event.on.instruction + 1}`);
  if (event.kind === 'forwarded') parts.push(`${hex(event.value)}, de la instrucción n.º ${event.producer + 1}`);
  if (event.kind === 'flushed') parts.push(`desde la n.º ${event.oldest + 1}`);
  return parts.length > 0 ? parts.join('; ') : null;
}

/** Name of each kind of event in the totals. */
export const EVENT_TEXT: Record<EventKind, string> = {
  stage: 'Cambios de etapa',
  busReleased: 'Bus liberado',
  read: 'Peticiones de lectura',
  write: 'Peticiones de escritura',
  data: 'Datos en el bus',
  fetched: 'Instrucciones leídas',
  decoded: 'Instrucciones decodificadas',
  result: 'Resultados de Execute',
  register: 'Registros escritos',
  flags: 'Flags escritos',
  memory: 'Palabras escritas en la RAM',
  pc: 'Cambios del PC',
  halted: 'Paradas',
  faulted: 'Fallos',
  stalled: 'Esperas de una etapa',
  flushed: 'Descartes',
  forwarded: 'Datos adelantados',
  flagsComputed: 'Flags calculados',
  device: 'Escrituras en periféricos',
  cacheHit: 'Aciertos de caché',
  cacheMiss: 'Fallos de caché',
  lineFilled: 'Líneas de caché guardadas',
  interruptRequested: 'Peticiones de interrupción',
  interruptTaken: 'Interrupciones atendidas',
  interruptFinished: 'Interrupciones terminadas',
  characterSent: 'Caracteres enviados',
  characterReceived: 'Caracteres recibidos',
  registerRead: 'Registros leídos',
  branch: 'Saltos resueltos',
  loaded: 'Datos leídos',
};
