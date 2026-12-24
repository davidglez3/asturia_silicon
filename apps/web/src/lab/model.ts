/** Decoding of the traces of `crates/silicon-wasm/src/lab.rs`, and the
 * geometry of the gate diagrams. Nothing here depends on the page. */

export type Bit = '0' | '1' | 'Z' | 'X';
const BITS: Bit[] = ['0', '1', 'Z', 'X'];

export interface Gate {
  kind: 'NOT' | 'AND' | 'OR' | 'NAND' | 'NOR' | 'XOR' | 'TRI';
  inputs: number[];
  output: number;
  column: number;
  row: number;
  delay: number;
}

export interface Circuit {
  nets: string[];
  /** Net and row in the drawing. */
  inputs: [number, number][];
  outputs: [number, number][];
  gates: Gate[];
}

export interface Change {
  time: number;
  net: number;
  level: Bit;
}

export const decodeLevels = (words: ArrayLike<number>): Bit[] =>
  Array.from(words, (word) => BITS[word]!);

export function decodeChanges(words: ArrayLike<number>): { stable: boolean; changes: Change[] } {
  const changes: Change[] = [];
  for (let i = 1; i < words.length; i += 3) {
    changes.push({ time: words[i]!, net: words[i + 1]!, level: BITS[words[i + 2]!]! });
  }
  return { stable: words[0] === 1, changes };
}

/** Value of every net after the changes up to a time. */
export function levelsAt(before: Bit[], changes: Change[], time: number): Bit[] {
  const levels = [...before];
  for (const change of changes) if (change.time <= time) levels[change.net] = change.level;
  return levels;
}

export interface Cell {
  /** µV */
  supply: number;
  threshold: number;
  inputs: string[];
  /** Capacitance in fF; 0 if its voltage is imposed. */
  nodes: { name: string; capacitance: number }[];
  /** Resistance in kΩ. */
  transistors: { channel: 'N' | 'P'; gate: number; ends: [number, number]; resistance: number }[];
}

export interface Sample {
  /** ps */
  time: number;
  /** V */
  voltages: number[];
  /** µA, positive from the first end to the second. */
  currents: number[];
  conducting: boolean[];
}

export function decodeSamples(words: ArrayLike<number>, cell: Cell): Sample[] {
  const nodes = cell.nodes.length;
  const count = cell.transistors.length;
  const width = 2 + nodes + count;
  return Array.from({ length: words.length / width }, (_, index) => {
    const at = (offset: number) => words[index * width + offset]!;
    return {
      time: at(0),
      voltages: cell.nodes.map((_node, i) => at(1 + i) / 1e6),
      currents: cell.transistors.map((_transistor, i) => at(1 + nodes + i) / 1e3),
      conducting: cell.transistors.map((_transistor, i) => ((at(width - 1) >> i) & 1) === 1),
    };
  });
}

const HEIGHT = { '0': 30, '1': 0, Z: 15 };

/** Strip of a net in a box of `width` × 30: `Z` runs in the middle and `X` is
 * a closed box, as in any timing diagram. */
export function wave(net: number, before: Bit, changes: Change[], end: number, width = 1000): string {
  const own = changes.filter((change) => change.net === net);
  const x = (time: number) => Number(((time / end) * width).toFixed(2));
  let path = '';
  let level = before;
  let joined = false;
  for (let index = 0, from = 0; index <= own.length; index++) {
    const to = own[index]?.time ?? end;
    if (to > from) {
      if (level === 'X') path += `M${x(from)} 0 H${x(to)} V30 H${x(from)} Z `;
      else path += `${joined ? 'V' : `M${x(from)} `}${HEIGHT[level]} H${x(to)} `;
      joined = level !== 'X';
    }
    from = to;
    level = own[index]?.level ?? level;
  }
  return path.trim();
}

/* Geometry */

const PITCH_X = 170;
const PITCH_Y = 92;
export const GATE_W = 64;
export const GATE_H = 44;
const TOP = 60;

export type Point = [number, number];
export interface Wire {
  net: number;
  points: Point[];
}

export interface Drawing {
  width: number;
  height: number;
  gates: Point[];
  inputs: Point[];
  outputs: Point[];
  wires: Wire[];
  /** Where a net splits. */
  joints: { net: number; at: Point }[];
}

/** Top left corner of a cell of the grid. Column 0 holds the inputs. */
const corner = (column: number, row: number): Point => [column * PITCH_X, TOP + row * PITCH_Y];

/** Vertical position of each input of a gate. */
export const pinY = (index: number, count: number) =>
  count === 1 ? GATE_H / 2 : 10 + (index * (GATE_H - 20)) / (count - 1);

/** Points where three or more stretches of a net meet. */
function splits(net: number, wires: Wire[]): Drawing['joints'] {
  const segments = wires
    .filter((wire) => wire.net === net)
    .flatMap(({ points }) => points.slice(1).map((to, index) => [points[index]!, to] as const));
  const across = segments.filter(([from, to]) => from[1] === to[1]);
  const down = segments.filter(([from, to]) => from[0] === to[0]);
  const found = new Map<string, { net: number; at: Point }>();
  for (const [{ 0: x }] of down) {
    for (const [{ 1: y }] of across) {
      const reaches = (lines: typeof segments, axis: 0 | 1, sign: number) =>
        lines.some(([from, to]) => {
          const at = [x, y] as const;
          const fixed = axis === 0 ? 1 : 0;
          if (from[fixed] !== at[fixed]) return false;
          const [low, high] = [Math.min(from[axis], to[axis]), Math.max(from[axis], to[axis])];
          return low <= at[axis] && at[axis] <= high && (sign < 0 ? low < at[axis] : high > at[axis]);
        });
      const arms = [reaches(across, 0, -1), reaches(across, 0, 1), reaches(down, 1, -1), reaches(down, 1, 1)];
      if (arms.filter(Boolean).length > 2) found.set(`${x},${y}`, { net, at: [x, y] });
    }
  }
  return [...found.values()];
}

/** Places the gates and routes the wires: vertical stretches run between two
 * columns and long horizontal ones between two rows, so none crosses a gate. */
export function draw({ gates, inputs, outputs }: Circuit): Drawing {
  const last = Math.max(...gates.map(({ column }) => column)) + 1;
  const rows = Math.max(...gates.map(({ row }) => row), ...inputs.map(([, row]) => row)) + 1;
  const taken = new Set(gates.map(({ column, row }) => `${column},${row}`));
  const middle = GATE_H / 2;

  const sources = new Map<number, { column: number; at: Point }[]>();
  const addSource = (net: number, column: number, [x, y]: Point) =>
    sources.set(net, [...(sources.get(net) ?? []), { column, at: [x + GATE_W, y + middle] }]);
  for (const [net, row] of inputs) addSource(net, 0, corner(0, row));
  for (const { output, column, row } of gates) addSource(output, column, corner(column, row));

  // Each net keeps the same track in every channel that it uses.
  const track = (tracks: Map<string, number[]>, channel: string, net: number) => {
    const nets = tracks.get(channel) ?? [];
    tracks.set(channel, nets);
    if (!nets.includes(net)) nets.push(net);
    return nets.indexOf(net);
  };
  const columns = new Map<string, number[]>();
  const gaps = new Map<string, number[]>();
  const channelX = (column: number, net: number) =>
    corner(column, 0)[0] + GATE_W + 16 + 10 * track(columns, String(column), net);
  const gapY = (row: number, net: number) =>
    corner(0, row)[1] - 10 - 8 * track(gaps, String(row), net);

  const wires: Wire[] = [];
  const connect = (net: number, column: number, row: number, [x, y]: Point) => {
    for (const source of sources.get(net) ?? []) {
      const [sx, sy] = source.at;
      const first = channelX(source.column, net);
      let free = source.column < column;
      for (let c = source.column + 1; c < column; c++) if (taken.has(`${c},${row}`)) free = false;
      if (free) {
        wires.push({ net, points: [[sx, sy], [first, sy], [first, y], [x, y]] });
      } else {
        const second = channelX(column - 1, net);
        const across = gapY(row, net);
        wires.push({
          net,
          points: [[sx, sy], [first, sy], [first, across], [second, across], [second, y], [x, y]],
        });
      }
    }
  };
  for (const { inputs: pins, column, row } of gates) {
    const [x, y] = corner(column, row);
    pins.forEach((net, index) => connect(net, column, row, [x, y + pinY(index, pins.length)]));
  }
  for (const [net, row] of outputs) {
    const [x, y] = corner(last, row);
    connect(net, last, row, [x, y + middle]);
  }

  const joints = [...sources.keys()].flatMap((net) => splits(net, wires));
  return {
    width: corner(last, 0)[0] + GATE_W + 20,
    height: TOP + rows * PITCH_Y - (PITCH_Y - GATE_H) + 16,
    gates: gates.map(({ column, row }) => corner(column, row)),
    inputs: inputs.map(([, row]) => corner(0, row)),
    outputs: outputs.map(([, row]) => corner(last, row)),
    wires,
    joints,
  };
}
