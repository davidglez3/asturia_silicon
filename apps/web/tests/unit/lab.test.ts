import { describe, expect, it } from 'vitest';
import {
  decodeChanges,
  decodeLevels,
  decodeSamples,
  draw,
  GATE_H,
  GATE_W,
  levelsAt,
  type Cell,
  type Circuit,
} from '../../src/lab/model';
import { CMOS, LOGIC } from '../../src/lab/texts';
import { wasm } from './wasm';

const open = (id: string) => {
  const lab = new wasm.LogicLab(id);
  return { lab, circuit: JSON.parse(lab.describe()) as Circuit };
};

describe('gate circuits', () => {
  it.each(LOGIC.map(({ id }) => id))('%s: no wire crosses a gate or runs over another', (id) => {
    const { circuit } = open(id);
    const drawing = draw(circuit);
    const segments = drawing.wires.flatMap(({ net, points }) =>
      points.slice(1).map((to, index) => ({ net, from: points[index]!, to })),
    );
    for (const { from, to } of segments) {
      expect(from[0] === to[0] || from[1] === to[1]).toBe(true);
      const [left, right] = [Math.min(from[0], to[0]), Math.max(from[0], to[0])];
      const [top, bottom] = [Math.min(from[1], to[1]), Math.max(from[1], to[1])];
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(drawing.width);
      expect(bottom).toBeLessThanOrEqual(drawing.height);
      for (const [x, y] of drawing.gates) {
        const crosses = left < x + GATE_W && right > x && top < y + GATE_H && bottom > y;
        expect(crosses, `${id}: ${from} - ${to}`).toBe(false);
      }
    }
    // Two different nets may cross, but not share a stretch.
    for (const a of segments) {
      for (const b of segments) {
        if (a.net >= b.net) continue;
        for (const axis of [0, 1] as const) {
          const other = axis === 0 ? 1 : 0;
          const vertical = (s: typeof a) => s.from[axis] === s.to[axis] && s.from[other] !== s.to[other];
          if (!vertical(a) || !vertical(b) || a.from[axis] !== b.from[axis]) continue;
          const start = Math.max(Math.min(a.from[other], a.to[other]), Math.min(b.from[other], b.to[other]));
          const end = Math.min(Math.max(a.from[other], a.to[other]), Math.max(b.from[other], b.to[other]));
          expect(end - start, `${id}: ${circuit.nets[a.net]} and ${circuit.nets[b.net]}`).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  it('replays the changes in time', () => {
    const { lab, circuit } = open('full-adder');
    const before = decodeLevels(lab.levels());
    const { stable, changes } = decodeChanges(lab.setInput(0, true));
    expect(stable).toBe(true);
    const sum = circuit.nets.indexOf('S');
    expect(levelsAt(before, changes, 0)[sum]).toBe('0');
    expect(levelsAt(before, changes, 5)[sum]).toBe('0');
    expect(levelsAt(before, changes, 6)[sum]).toBe('1');
    expect(levelsAt(before, changes, Infinity)).toEqual(decodeLevels(lab.levels()));
  });

  it('reads the four-bit sum', () => {
    const { lab, circuit } = open('adder4');
    // A=5, B=6 and a carry.
    for (const name of ['A0', 'A2', 'B1', 'B2', 'Cin']) {
      lab.setInput(circuit.inputs.findIndex(([net]) => circuit.nets[net] === name), true);
    }
    const info = LOGIC.find(({ id }) => id === 'adder4')!;
    expect(info.read!(decodeLevels(lab.levels()), circuit.nets)).toBe('5 + 6 + 1 = 12');
  });

  it('rejects what is not in the catalogue', () => {
    expect(() => new wasm.LogicLab('none')).toThrow(/circuito/);
    expect(() => new wasm.CmosLab('none')).toThrow(/celda/);
    expect(() => open('mux').lab.setInput(9, true)).toThrow(/entrada/);
  });
});

/** Ends of the lines of a path made of M, H and V commands. */
function ends(d: string): [number, number][] {
  const points: [number, number][] = [];
  let at: [number, number] = [0, 0];
  for (const [, command, text] of d.matchAll(/([MHVh])([^MHVh]*)/g)) {
    const numbers = text!.trim().split(/\s+/).map(Number);
    if (command === 'M') at = [numbers[0]!, numbers[1]!];
    else if (command === 'H') at = [numbers[0]!, at[1]];
    else if (command === 'V') at = [at[0], numbers[0]!];
    else at = [at[0] + numbers[0]!, at[1]];
    points.push(at);
  }
  return points;
}

describe('transistor cells', () => {
  it.each(CMOS)('$id: the drawing matches the simulated connections', ({ id, outputs, drawing }) => {
    const cell = JSON.parse(new wasm.CmosLab(id).describe()) as Cell;
    expect(drawing.transistors).toHaveLength(cell.transistors.length);
    expect(drawing.labels).toHaveLength(cell.transistors.length);
    for (const name of outputs) expect(cell.nodes.map((node) => node.name)).toContain(name);
    cell.transistors.forEach((transistor, index) => {
      const [x, y, turn, side] = drawing.transistors[index]!;
      // Same transformation as the SVG: mirror, rotate and move.
      const place = (px: number, py: number) => {
        const angle = (turn * Math.PI) / 180;
        const mirrored = px * side;
        return [
          Math.round(x + mirrored * Math.cos(angle) - py * Math.sin(angle)),
          Math.round(y + mirrored * Math.sin(angle) + py * Math.cos(angle)),
        ];
      };
      const touches = (node: number, point: number[]) =>
        drawing.wires.some((wire) => wire.node === node && ends(wire.d).some((end) => String(end) === String(point)));
      expect(touches(transistor.gate, place(-30, 0)), `${id} gate ${index}`).toBe(true);
      expect(touches(transistor.ends[0], place(0, -30)), `${id} upper end ${index}`).toBe(true);
      expect(touches(transistor.ends[1], place(0, 30)), `${id} lower end ${index}`).toBe(true);
    });
  });

  it('decodes the samples', () => {
    const lab = new wasm.CmosLab('inverter');
    const cell = JSON.parse(lab.describe()) as Cell;
    const samples = decodeSamples(lab.setInput(0, true), cell);
    expect(samples).toHaveLength(251);
    expect(samples[0]!.voltages[3]).toBeCloseTo(1.8, 2);
    expect(samples[0]!.conducting).toEqual([true, false]);
    expect(samples.at(-1)!.voltages[3]).toBeCloseTo(0, 2);
    // It discharges to ground through the N transistor.
    expect(samples[3]!.currents[1]).toBeGreaterThan(50);
    expect(samples.at(-1)!.conducting).toEqual([false, true]);
  });
});
