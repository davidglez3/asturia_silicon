import type { Bit } from './model';

interface LogicInfo {
  id: string;
  title: string;
  text: string;
  task: string;
  /** What the settled signals mean together. */
  read?: (levels: Bit[], nets: string[]) => string;
}

/** Explanations of `crates/silicon-core/src/logic/circuits.rs`. */
export const LOGIC: LogicInfo[] = [
  {
    id: 'gates',
    title: 'Puertas básicas',
    text: 'Cada puerta calcula una función de sus entradas. Con ellas se construye todo lo demás. NAND y NOR son más sencillas de fabricar que AND y OR, que son esas mismas con un inversor y por eso tardan más.',
    task: 'recorre las cuatro combinaciones de A y B, y compara AND con NAND.',
  },
  {
    id: 'mux',
    title: 'Multiplexor',
    text: 'Elige cuál de dos datos pasa a la salida: con S=0 sale A y con S=1 sale B. Una CPU los usa para decidir de dónde viene cada operando.',
    task: 'pon A=1 y B=0, y cambia S.',
  },
  {
    id: 'decoder',
    title: 'Decodificador 2 a 4',
    text: 'Activa una sola salida: la que indica el número binario A1 A0. Así se selecciona un registro o una fila de memoria.',
    task: 'recorre los números de 0 a 3 y comprueba que solo hay una salida a 1.',
  },
  {
    id: 'full-adder',
    title: 'Sumador de un bit',
    text: 'Suma dos bits y el acarreo que llega. Devuelve la suma S y el acarreo C. La puerta XOR detecta un número impar de unos; las AND, que hay al menos dos.',
    task: 'activa las tres entradas: 1 + 1 + 1 = 3, que en binario es 11.',
  },
  {
    id: 'adder4',
    title: 'Sumador de 4 bits',
    text: 'Cuatro sumadores encadenados. Cada uno espera el acarreo del anterior, así que el último bit es el más lento. La ALU del simulador suma 32 bits; este circuito enseña el principio, no su diseño exacto.',
    task: 'pon A=15 y después Cin=1. Reproduce el cambio a cámara lenta y verás avanzar el acarreo.',
    read: (levels, nets) => {
      const value = (names: string[]) =>
        names.reduce((sum, name, bit) => sum + (levels[nets.indexOf(name)] === '1' ? 2 ** bit : 0), 0);
      const word = (name: string) => value([0, 1, 2, 3].map((bit) => name + bit));
      return `${word('A')} + ${word('B')} + ${value(['Cin'])} = ${value(['S0', 'S1', 'S2', 'S3', 'C3'])}`;
    },
  },
  {
    id: 'sr-latch',
    title: 'Latch SR',
    text: 'Dos puertas NOR que se realimentan recuerdan un bit. S lo pone a 1 y R, a 0. Al empezar, nada determina su valor: por eso vale X. Con S y R a 1 a la vez, Q y Q′ valen 0 y dejan de ser opuestos: esa combinación se evita.',
    task: 'pon S a 1 y devuélvelo a 0: Q conserva el 1. Haz lo mismo con R.',
  },
  {
    id: 'd-latch',
    title: 'Latch D',
    text: 'Mientras E vale 1, Q sigue a D. Cuando E baja, Q conserva el último valor.',
    task: 'con E=1 cambia D varias veces; después baja E y vuelve a cambiar D.',
  },
  {
    id: 'd-flip-flop',
    title: 'Biestable D',
    text: 'Dos latches seguidos: el primero sigue a D con el reloj bajo y el segundo lo copia cuando el reloj sube. Q solo cambia en ese flanco. Los registros de una CPU se construyen con biestables.',
    task: 'cambia D sin tocar CLK: Q no se mueve. Ahora sube CLK.',
  },
  {
    id: 'bus',
    title: 'Línea compartida',
    text: 'Dos puertas triestado comparten una línea, como los componentes del bus. Si ninguna está habilitada, la línea queda en Z; si lo están las dos con datos distintos, hay un conflicto y vale X.',
    task: 'pon A=1, EA=1 y EB=1 para provocar un conflicto.',
  },
];

type TransistorPlace = [x: number, y: number, turn: number, side: 1 | -1];

interface Drawing {
  width: number;
  height: number;
  /** In the order of `crates/silicon-core/src/cmos.rs`. `side` -1 puts the
   * gate on the right. */
  transistors: TransistorPlace[];
  /** Position of the text of each transistor. */
  labels: [x: number, y: number, anchor: 'start' | 'middle' | 'end'][];
  wires: { node: number; d: string }[];
  names: { node: number; x: number; y: number }[];
}

export interface CmosInfo {
  id: string;
  title: string;
  text: string;
  task: string;
  outputs: string[];
  drawing: Drawing;
}

/** Small square that marks a connection. */
const dot = (x: number, y: number) =>
  [-2, 0, 2].map((row) => ` M${x - 4} ${y + row} h8`).join('');

export const CMOS: CmosInfo[] = [
  {
    id: 'inverter',
    title: 'Inversor',
    text: 'Un transistor P une la salida con la alimentación cuando la entrada es baja, y uno N la une con tierra cuando es alta. En reposo solo conduce uno, y casi no se consume energía.',
    task: 'cambia A y lleva el instante a 10 ps: ahí conducen los dos a la vez.',
    outputs: ['Y'],
    drawing: {
      width: 420,
      height: 320,
      transistors: [[200, 100, 0, 1], [200, 220, 0, 1]],
      labels: [[222, 104, 'start'], [222, 224, 'start']],
      wires: [
        { node: 1, d: 'M140 50 H260 M200 50 V70' },
        { node: 0, d: 'M140 270 H260 M200 270 V250' },
        { node: 2, d: `M70 160 H140 M140 100 V220 M140 100 H170 M140 220 H170${dot(140, 160)}` },
        { node: 3, d: `M200 130 V190 M200 160 H300${dot(200, 160)}` },
      ],
      names: [
        { node: 1, x: 150, y: 40 },
        { node: 0, x: 150, y: 292 },
        { node: 2, x: 20, y: 150 },
        { node: 3, x: 306, y: 165 },
      ],
    },
  },
  {
    id: 'nand',
    title: 'NAND',
    text: 'Los dos transistores N están en serie: la salida solo baja si conducen ambos, es decir, con A y B a 1. Los P están en paralelo: basta uno para subirla.',
    task: 'activa las dos entradas y luego baja una.',
    outputs: ['Y'],
    drawing: {
      width: 540,
      height: 410,
      transistors: [[180, 100, 0, 1], [320, 100, 0, -1], [250, 220, 0, 1], [250, 300, 0, -1]],
      labels: [[202, 88, 'start'], [298, 118, 'end'], [272, 212, 'start'], [228, 318, 'end']],
      wires: [
        { node: 1, d: 'M140 50 H360 M180 50 V70 M320 50 V70' },
        { node: 0, d: 'M190 360 H310 M250 360 V330' },
        { node: 2, d: `M60 160 H120 M120 100 V220 M120 100 H150 M120 220 H220${dot(120, 160)}` },
        { node: 3, d: `M440 250 H390 M390 100 V300 M390 100 H350 M390 300 H280${dot(390, 250)}` },
        { node: 4, d: `M180 130 V160 H440 M320 130 V160 M250 160 V190${dot(250, 160)}${dot(320, 160)}` },
        { node: 5, d: 'M250 250 V270' },
      ],
      names: [
        { node: 1, x: 200, y: 40 },
        { node: 0, x: 205, y: 384 },
        { node: 2, x: 14, y: 150 },
        { node: 3, x: 446, y: 255 },
        { node: 4, x: 446, y: 165 },
        { node: 5, x: 262, y: 264 },
      ],
    },
  },
  {
    id: 'nor',
    title: 'NOR',
    text: 'Es la imagen inversa de la NAND: los P están en serie y los N, en paralelo. Los P resisten más y aquí se suman, así que la salida sube despacio. Por eso se prefieren las NAND.',
    task: 'sube y baja A, y compara lo que tarda Y en cada sentido.',
    outputs: ['Y'],
    drawing: {
      width: 540,
      height: 410,
      transistors: [[250, 100, 0, 1], [250, 180, 0, -1], [180, 300, 0, 1], [320, 300, 0, -1]],
      labels: [[272, 92, 'start'], [228, 184, 'end'], [202, 288, 'start'], [298, 318, 'end']],
      wires: [
        { node: 1, d: 'M190 50 H310 M250 50 V70' },
        { node: 0, d: 'M140 360 H360 M180 360 V330 M320 360 V330' },
        { node: 2, d: `M60 200 H120 M120 100 V300 M120 100 H220 M120 300 H150${dot(120, 200)}` },
        { node: 3, d: `M440 180 H390 M280 180 H390 M390 180 V300 H350${dot(390, 180)}` },
        { node: 4, d: `M250 210 V240 M180 270 V240 H440 M320 270 V240${dot(250, 240)}${dot(320, 240)}` },
        { node: 5, d: 'M250 130 V150' },
      ],
      names: [
        { node: 1, x: 205, y: 40 },
        { node: 0, x: 205, y: 384 },
        { node: 2, x: 14, y: 190 },
        { node: 3, x: 446, y: 185 },
        { node: 4, x: 446, y: 245 },
        { node: 5, x: 262, y: 145 },
      ],
    },
  },
  {
    id: 'sram',
    title: 'Celda SRAM',
    text: 'Dos inversores que se realimentan guardan un bit con seis transistores. Al subir WL, las líneas BL y BL′ imponen un valor nuevo, porque los transistores de acceso pueden más que los P. Con WL a 0 la celda queda aislada. Aquí empieza guardando un 0; en un chip real, el valor al encender es imprevisible.',
    task: 'pon D=1, sube WL y bájala. Después cambia D: Q conserva el 1.',
    outputs: ['Q', "Q'"],
    drawing: {
      width: 640,
      height: 400,
      transistors: [
        [240, 110, 0, -1], [240, 260, 0, -1], [400, 110, 0, 1], [400, 260, 0, 1],
        [150, 170, -90, 1], [490, 200, 90, -1],
      ],
      labels: [
        [220, 114, 'end'], [220, 264, 'end'], [420, 114, 'start'], [420, 264, 'start'],
        [150, 150, 'middle'], [490, 180, 'middle'],
      ],
      wires: [
        { node: 1, d: 'M200 60 H440 M240 60 V80 M400 60 V80' },
        { node: 0, d: 'M200 310 H440 M240 310 V290 M400 310 V290' },
        { node: 2, d: 'M70 120 V220 M70 170 H120' },
        { node: 3, d: 'M570 120 V250 M570 200 H520' },
        { node: 4, d: 'M70 350 H570 M150 200 V350 M490 230 V350' },
        { node: 5, d: `M240 140 V230 M180 170 H350 M350 110 V260 M350 110 H370 M350 260 H370${dot(240, 170)}${dot(350, 170)}` },
        { node: 6, d: `M400 140 V230 M460 200 H290 M290 110 V260 M290 110 H270 M290 260 H270${dot(400, 200)}${dot(290, 200)}` },
      ],
      names: [
        { node: 1, x: 285, y: 50 },
        { node: 0, x: 285, y: 332 },
        { node: 2, x: 30, y: 110 },
        { node: 3, x: 530, y: 110 },
        { node: 4, x: 285, y: 374 },
        { node: 5, x: 180, y: 190 },
        { node: 6, x: 410, y: 192 },
      ],
    },
  },
];
