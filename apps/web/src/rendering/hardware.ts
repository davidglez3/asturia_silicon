/** Shapes of the parts of the board, in cm. Sizes follow real parts: micro-ATX
 * board, LGA package, 133 mm memory modules, x16 slot, 24-pin connector. */
import {
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Mesh,
  Path,
  PlaneGeometry,
  Shape,
  TorusGeometry,
  Vector2,
  type Group,
  type Material,
} from 'three';
import { Assembly, rounded, type Steps } from './assembly';
import type { Materials } from './materials';
import { BOARD, boardMaterial, inked, random, titles, type Area, type Footprint, type Pad, type Title, type Trace } from './pcb';
import { lines, Prints } from './prints';

/** Heights inside the package. */
export const SUBSTRATE = 0.3;
export const SURFACE = SUBSTRATE + 0.12;

export const CPU = { x: -0.24, z: -3.3 };
/** Centre of the lines between the processor and the memory. */
export const BUSES = { x: CPU.x + 4.46, z: CPU.z };
/** Four slots, with modules in the second and the fourth, as manuals advise. */
const SLOTS = [6.2, 7.14, 8.08, 9.02];
export const MODULES = [SLOTS[1]!, SLOTS[3]!];
export const MODULE_TOP = 3.42;
export const MODULE_Z = -3.4;
export const DISPLAY = { x: -2.4, z: 8.8 };
export const CLOCK = { x: 0.7, z: 2.05 };

const DECOR = { decorative: true };

type Spot = [x: number, z: number];
/** Twelve phases: six over the processor and six beside it. */
const PHASES = [...Array(6).keys()];
const CHOKES: Spot[] = [...PHASES.map((i): Spot => [-3.2 + i * 1.12, -8.3]), ...PHASES.map((i): Spot => [-5.05, -6.25 + i * 1.12]), [10.15, -9.3], [10.15, -8.1]];
interface Can {
  x: number;
  z: number;
  marks: [string, string];
  gold?: boolean;
}
const cans = (marks: [string, string], spots: Spot[], gold = false): Can[] => spots.map(([x, z]) => ({ x, z, marks, gold }));
const CAPACITORS: Can[] = [
  // Output of the regulator, between the chokes and the socket.
  ...cans(['560', '6.3V'], [...[0, 1, 2, 3, 4, 5].map((i): Spot => [-2.75 + i * 1.02, -7.32]), ...[0, 1, 2, 3, 4, 5].map((i): Spot => [-3.8, -5.95 + i * 0.86])]),
  // Input, at 12 V.
  ...cans(['270', '16V'], [[-4.9, -11.5], [-4.1, -11.5], [-8.35, -8.5], [-8.35, -7.7], [-7.3, 5.35]]),
  // Memory, chipset and connectors.
  ...cans(['560', '6.3V'], [[10.2, -6.95], [10.2, -6.2], [10.2, -1.2], [10.2, -0.45], [5.2, 4.75], [9.75, 8.05], [9.75, 8.8], [-9.75, -9.9], [-9.75, 4.95], [3.2, 11.0]]),
  ...cans(['100', '10V'], [[-10.9, 10.5], [-10.1, 10.5], [-10.9, 9.72], [-10.1, 9.72]], true),
];
interface Chip {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Sides with pins; none if they are hidden underneath. */
  sides: 0 | 2 | 4;
  /** From one pin to the next: 0.5 mm unless it says otherwise. */
  pitch?: number;
  marks: [string, number, boolean?][];
  name: string;
}
const CHIPS: Chip[] = [
  { x: 1.45, z: 8.4, w: 1.35, d: 1.35, sides: 4, name: 'U7', marks: [['SIO-6791', 0.17, true], ['2645 A2', 0.13]] },
  { x: 1.3, z: 10.35, w: 0.52, d: 0.54, sides: 2, pitch: 0.127, name: 'M_BIOS', marks: [['FLASH', 0.11, true], ['128 Mb', 0.09]] },
  { x: -9.2, z: -0.7, w: 0.72, d: 0.72, sides: 4, name: 'U3', marks: [['PHY', 0.13, true], ['2.5G', 0.11]] },
  { x: -9.3, z: 7.9, w: 0.82, d: 0.82, sides: 4, name: 'U5', marks: [['AUDIO', 0.12, true], ['7.1', 0.1]] },
  { x: -4.9, z: -9.6, w: 0.62, d: 0.62, sides: 4, name: 'U1', marks: [['PWM-12', 0.1, true], ['26W44', 0.08]] },
  { x: -9.2, z: -5.3, w: 0.62, d: 0.62, sides: 4, name: 'U11', marks: [['HUB', 0.12, true], ['3.2', 0.1]] },
  { x: -9.2, z: -3.1, w: 0.5, d: 0.5, sides: 0, name: 'U12', marks: [['RT10', 0.1, true]] },
  { x: 10.2, z: -5.1, w: 0.5, d: 0.42, sides: 2, pitch: 0.065, name: 'U9', marks: [['74LVC', 0.09]] },
  { x: 10.15, z: -3.1, w: 0.5, d: 0.5, sides: 0, name: 'U10', marks: [['PM81', 0.11, true]] },
  { x: 6, z: 4.75, w: 0.5, d: 0.42, sides: 2, pitch: 0.065, name: 'U14', marks: [['74LVC', 0.09]] },
  { x: 3.05, z: 9.5, w: 0.62, d: 0.62, sides: 4, name: 'U15', marks: [['CLKGEN', 0.09, true]] },
  { x: -8.7, z: 6.1, w: 0.5, d: 0.42, sides: 2, pitch: 0.065, name: 'U16', marks: [['OPA2', 0.1]] },
  // Power stage of each phase, under the heat sinks.
  ...PHASES.map((i): Chip => ({ x: -3.2 + i * 1.12, z: -9.35, w: 0.5, d: 0.5, sides: 0, name: '', marks: [['DR60', 0.1]] })),
  ...PHASES.map((i): Chip => ({ x: -6.1, z: -6.25 + i * 1.12, w: 0.5, d: 0.5, sides: 0, name: '', marks: [['DR60', 0.1]] })),
  // Those of the memory have no heat sink.
  ...[-9.3, -8.1].map((z): Chip => ({ x: 11.25, z, w: 0.5, d: 0.5, sides: 0, name: '', marks: [['DR40', 0.1]] })),
];

const near = (x: number, z: number, radius: number, areas: Area[]) =>
  areas.some((a) => Math.abs(x - a.x) < a.w / 2 + radius && Math.abs(z - a.z) < a.d / 2 + radius);

/** Holes of the cooler, a square of 78 mm around the processor. */
const COOLER = 3.9;
const PCIE = { x: -3.5, z: 6.4, w: 8.9 };
/** The slots of one lane, 20.32 mm from each other. */
const SINGLE = [8.43, 10.46].map((z) => ({ x: -6.7, z, w: 2.5 }));
const M2 = { x: -1.7, z: 4.25, w: 8, d: 2.2 };
const CHIPSET = { x: 6.95, z: 8.3, w: 4.2, d: 5 };
const BATTERY = { x: 10.75, z: 6.05 };
const DISKS = [8.35, 10.05];
const FANS: [number, number, string][] = [[1.6, -11.55, 'CPU_FAN'], [-5.6, 11.55, 'SYS_FAN1'], [6.4, -11.55, 'SYS_FAN2']];
interface Box extends Area {
  name: string;
}
/** Headers with a wall around their pins. */
const SHROUDED: Box[] = [
  { x: 11.35, z: 1.3, w: 0.85, d: 3, name: 'F_USB3' },
  { x: -10.5, z: 11.5, w: 1.6, d: 0.7, name: 'F_AUDIO' },
  { x: -2.9, z: 11.5, w: 1.6, d: 0.7, name: 'F_USB1' },
  { x: -0.9, z: 11.5, w: 1.6, d: 0.7, name: 'F_USB2' },
  { x: 1.2, z: 11.5, w: 1.9, d: 0.7, name: 'TPM' },
  { x: 9.1, z: 11.5, w: 2.7, d: 0.7, name: 'F_PANEL' },
];
const OPEN_PINS: Box[] = [
  { x: -8.1, z: 11.6, w: 1.02, d: 0.26, name: 'D_LED1' },
  { x: 8.2, z: -11.6, w: 1.02, d: 0.26, name: 'D_LED2' },
  { x: 9.8, z: -11.6, w: 1.02, d: 0.26, name: 'LED_C' },
  { x: 5.4, z: 11.6, w: 0.52, d: 0.26, name: 'CLR_CMOS' },
];

/** Everything that sits on the board, for its silkscreen. */
export const FOOTPRINTS: Footprint[] = [
  { ...CPU, w: 5.75, d: 6.6, name: '' },
  ...SLOTS.map((x, i) => ({ x, z: MODULE_Z, w: 0.66, d: 14.6, name: `DDR_${'AABB'[i]}${(i % 2) + 1}` })),
  { x: 11.52, z: -3.6, w: 1.06, d: 5.3, name: 'ATX_PWR1' },
  { ...CHIPSET, bare: true },
  { ...M2, x: -1.5, w: 8.9, d: 2.3, name: 'M2_1' },
  { x: -3.02, z: PCIE.z, w: 9.85, d: 0.74, name: 'PCIEX16' },
  ...SINGLE.map(({ x, z, w }, i) => ({ x, z, w, d: 0.7, name: `PCIEX1_${i + 1}` })),
  { ...DISPLAY, w: 3.3, d: 3.3, name: 'LCD1' },
  { ...BATTERY, w: 2.2, d: 2.2, name: 'BAT' },
  { ...CLOCK, w: 1.9, d: 0.62, name: 'X1' },
  { x: -0.4, z: -9.8, w: 7, d: 1.93, bare: true, over: true },
  { x: -6.55, z: -3.45, w: 1.93, d: 7.5, bare: true, over: true },
  { x: -11.35, z: -4.15, w: 2.35, d: 13.7, bare: true },
  { x: -6.9, z: -11.5, w: 1.75, d: 0.95, name: 'ATX_12V' },
  { x: -7.05, z: 2.95, w: 2.1, d: 0.56, bare: true },
  ...DISKS.map((z, i) => ({ x: 11.4, z, w: 1.7, d: 1.5, name: `SATA3_${i * 2}${i * 2 + 1}` })),
  ...FANS.map(([x, z, name]) => ({ x, z, w: 1.1, d: 0.62, name })),
  ...SHROUDED,
  ...OPEN_PINS,
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ x: CPU.x + sx * COOLER, z: CPU.z + sz * COOLER, w: 0.62, d: 0.62, bare: true }))),
  ...CHIPS.map(({ x, z, w, d, sides, name }) => ({ x, z, w: w + (sides ? 0.36 : 0.1), d: d + (sides ? 0.36 : 0.1), name })),
  ...CHOKES.map(([x, z]) => ({ x, z, w: 0.96, d: 1.06, bare: true })),
  ...CAPACITORS.map(({ x, z }, i) => ({ x, z, w: 0.64, d: 0.64, name: i > 11 ? `EC${i}` : '', bare: true })),
];

/** Where the real buses are drawn: nothing else may cross. */
const KEEP_OUT: Area[] = [{ ...BUSES, w: 3.0, d: 4.6 }];
/** Nine holes of the micro-ATX format. */
const HOLES: Spot[] = [[-9, -11.08], [4.3, -11.08], [11.18, -11.08], [-11.55, 4.2], [4.3, 4.2], [11.18, 4.2], [-11.55, 8.75], [4.3, 8.75], [11.18, 11.65]];

/** Printed on the board; nothing else may be put over them. */
const WORDS: Title[] = [
  { text: 'AsturIA', x: -11.75, z: 6.35, size: 0.66, bold: true },
  { text: 'SILICON', x: -11.72, z: 6.78, size: 0.3, bold: true },
  { text: 'MICRO-ATX   REV 1.0', x: -11.7, z: 7.12, size: 0.17 },
  { text: 'DESIGNED FOR LEARNING', x: -11.7, z: 7.4, size: 0.125 },
  { text: 'SOCKET AS-1207', x: -1.6, z: 0.95, size: 0.2, bold: true },
  { text: 'CPU BUS', x: BUSES.x - 0.35, z: BUSES.z + 2.65, size: 0.17, bold: true },
  { text: 'A31..A0', x: BUSES.x - 1.36, z: BUSES.z - 2.21, size: 0.11 },
  { text: 'D31..D0', x: BUSES.x - 1.36, z: BUSES.z - 0.43, size: 0.11 },
  { text: 'RD  WR', x: BUSES.x - 1.36, z: BUSES.z + 1.46, size: 0.11 },
  { text: '80', x: M2.x - 4.45, z: M2.z + 0.06, size: 0.18 },
];
const TITLES: Title[] = [...WORDS, ...titles(FOOTPRINTS, [...WORDS.map(inked), ...KEEP_OUT, ...HOLES.map(([x, z]) => ({ x, z, w: 0.95, d: 0.95 }))])];

/** Small parts: capacitors are brown and resistors black. */
interface Passive {
  x: number;
  z: number;
  /** Lengthwise along x. */
  along: boolean;
  /** 1 is a 0402 part, drawn somewhat larger than real. */
  size: number;
  resistor: boolean;
}

function passives(): Passive[] {
  const list: Passive[] = [];
  const row = (x: number, z: number, count: number, dx: number, dz: number, size: number, along: boolean, resistor = false) => {
    for (let i = 0; i < count; i++) list.push({ x: x + i * dx, z: z + i * dz, along, size, resistor });
  };
  /** A block of parts, as those next to connectors and regulators. */
  const next = random(21);
  const bank = (x: number, z: number, columns: number, rows: number, along: boolean, size = 0.7) => {
    const [w, d] = along ? [columns * 0.31, rows * 0.21] : [columns * 0.21, rows * 0.31];
    const [dx, dz] = along ? [0.25, 0.145] : [0.145, 0.25];
    // Short rows of the same kind, some of them of larger parts or missing.
    for (let i = 0; i * dx < w; i++) {
      for (let j = 0; j * dz < d; ) {
        const [count, kind] = [2 + Math.floor(next() * 4), next()];
        for (let k = 0; k < count && j * dz < d; k++, j++) {
          if (kind < 0.8) list.push({ x: x + i * dx, z: z + j * dz, along, size: kind < 0.1 ? 1 : size, resistor: kind > 0.45 });
        }
        if (next() < 0.3) j++;
      }
    }
  };
  // Under the socket, and between it and the regulator.
  row(CPU.x - 2.6, 0.25, 18, 0.31, 0, 1.15, false);
  row(CPU.x - 2.4, 0.6, 14, 0.35, 0, 0.9, false, true);
  row(-2.75, -6.78, 12, 0.5, 0, 1.1, true);
  row(-3.28, -5.9, 12, 0, 0.44, 1.1, false);
  // Beside the memory, and between its slots.
  for (const x of [6.67, 7.61, 8.55]) row(x, -9.6, 11, 0, 1.22, 0.85, false, true);
  row(5.72, -9.8, 6, 0, 0.62, 1, true);
  row(5.72, 0.3, 6, 0, 0.6, 1, true);
  bank(9.62, -7.35, 1, 5, true);
  bank(9.62, -2.4, 4, 3, true);
  bank(9.65, 0.4, 3, 8, true);
  bank(9.65, 2.9, 3, 4, true);
  bank(9.6, -10.6, 5, 3, false);
  // Rear connectors: protection and filters.
  for (const [z, rows] of [[-10.6, 3], [-8.4, 6], [-6.6, 3], [-4.35, 4], [-2.35, 4], [0.45, 6], [2.3, 5]] as const) bank(-10.02, z, 3, rows, true);
  bank(-8.6, -6.6, 2, 7, true);
  bank(-8.6, -4.2, 2, 5, true);
  bank(-8.6, -2.3, 2, 4, true);
  bank(-8.5, 0.6, 5, 4, false);
  bank(-7.0, 0.75, 6, 5, false);
  bank(-8.6, 2.6, 4, 5, false);
  // Between the storage slot and the socket.
  bank(-5.1, 1.0, 5, 3, false);
  bank(-3.2, 1.35, 6, 4, false);
  bank(-1.7, 1.35, 5, 4, false);
  bank(2.2, 1.35, 5, 3, false);
  bank(4.85, 1.2, 3, 7, true);
  bank(3.1, 4.95, 4, 3, false);
  bank(6.6, 4.5, 8, 3, false);
  bank(8.6, 4.5, 4, 4, false);
  // Slots, chipset and lower edge.
  row(-7.8, 5.88, 22, 0.4, 0, 0.9, false);
  row(-7.8, 6.95, 9, 0.4, 0, 0.9, false, true);
  bank(2.4, 5.7, 4, 5, false);
  bank(2.9, 7.4, 4, 4, false);
  bank(-0.35, 7.3, 2, 9, true);
  bank(2.5, 10.25, 2, 3, true);
  bank(-8.5, 9.25, 2, 4, true);
  bank(-7.4, 9.15, 7, 2, false);
  bank(-4.9, 10.0, 2, 4, true);
  bank(9.45, 9.5, 4, 5, false);
  bank(9.45, 7.4, 3, 1, false);
  bank(4.9, 11.15, 5, 1, false);
  bank(6.6, 11.2, 4, 2, false);
  for (const { x, z, w, d, sides } of CHIPS) {
    if (sides === 0) continue;
    for (let i = 0; i < 4; i++) {
      list.push({ x: x + (i - 1.5) * 0.25, z: z - d / 2 - 0.36, along: false, size: 0.8, resistor: i % 2 === 1 });
      list.push({ x: x + (i - 1.5) * 0.25, z: z + d / 2 + 0.36, along: false, size: 0.8, resistor: i % 2 === 0 });
      list.push({ x: x + w / 2 + 0.38, z: z + (i - 1.5) * 0.22, along: true, size: 0.8, resistor: i % 3 === 0 });
      list.push({ x: x - w / 2 - 0.38, z: z + (i - 1.5) * 0.22, along: true, size: 0.8, resistor: i % 3 === 1 });
    }
  }
  const solid = [...FOOTPRINTS, ...HOLES.map(([x, z]) => ({ x, z, w: 0.95, d: 0.95 })), ...TITLES.map(inked)];
  const kept: Passive[] = [];
  for (const item of list) {
    const { x, z, along, size } = item;
    if (Math.max(Math.abs(x), Math.abs(z)) > 11.95 || near(x, z, 0.09, solid) || near(x, z, 0.05, KEEP_OUT)) continue;
    // Room for both, whichever way they lie.
    const clash = kept.some((p) => Math.abs(p.x - x) < (along ? 0.1 : 0.055) * size + (p.along ? 0.1 : 0.055) * p.size + 0.03 && Math.abs(p.z - z) < (along ? 0.055 : 0.1) * size + (p.along ? 0.055 : 0.1) * p.size + 0.03);
    if (!clash) kept.push(item);
  }
  return kept;
}

/** Chip with its bent pins, or with its contacts underneath. */
function chip(a: Assembly, m: Materials, { x, z, w, d, sides, pitch = 0.05 }: Chip, pads: Pad[]): void {
  const lift = sides ? 0.035 : 0.012;
  a.box(m.epoxy, x, lift, z, w, 0.12, d, 0.022);
  a.cylinder(m.hole, x - w / 2 + 0.12, lift + 0.114, z - d / 2 + 0.12, 0.04, 0.008, 0.04, 16);
  const thick = pitch * 0.42;
  const pin = (px: number, pz: number, out: number, alongX: boolean) => {
    // Gull wing: a flat foot, and the part that enters the body.
    const [fx, fz] = alongX ? [px + out * 0.13, pz] : [px, pz + out * 0.13];
    const [tw, td] = alongX ? [0.09, thick] : [thick, 0.09];
    a.box(m.tin, fx, 0, fz, tw, 0.014, td);
    a.box(m.tin, alongX ? px + out * 0.075 : px, 0.006, alongX ? pz : pz + out * 0.075, alongX ? 0.018 : thick, 0.085, alongX ? thick : 0.018);
    a.box(m.tin, alongX ? px + out * 0.03 : px, 0.078, alongX ? pz : pz + out * 0.03, tw, 0.014, td);
    pads.push({ x: fx, z: fz, w: alongX ? 0.14 : pitch * 0.55, d: alongX ? pitch * 0.55 : 0.14 });
    // Heel of solder, where the pin bends.
    a.fillet(m.tin, alongX ? px + out * 0.085 : px, 0.012, alongX ? pz : pz + out * 0.085, 0.05, 0.03, thick, `${out < 0 ? '-' : ''}${alongX ? 'x' : 'z'}`);
  };
  if (sides === 0) {
    pads.push({ x, z, w: w + 0.06, d: d * 0.8 }, { x, z, w: w * 0.8, d: d + 0.06 });
    return;
  }
  const along = Math.floor((w - 0.1) / pitch) + 1;
  for (let i = 0; i < along; i++) for (const side of [-1, 1]) pin(x + (i - (along - 1) / 2) * pitch, z + (side * d) / 2, side, false);
  if (sides < 4) return;
  const across = Math.floor((d - 0.1) / pitch) + 1;
  for (let i = 0; i < across; i++) for (const side of [-1, 1]) pin(x + (side * w) / 2, z + (i - (across - 1) / 2) * pitch, side, true);
}

/** Screw with its washer and a cross in the head. */
function screw(a: Assembly, m: Materials, x: number, y: number, z: number, r: number): void {
  a.cylinder(m.steel, x, y, z, r * 1.35, 0.03, r * 1.35, 28);
  const head = [new Vector2(0, 0.6 * r), new Vector2(r * 0.55, 0.56 * r), new Vector2(r * 0.9, 0.36 * r), new Vector2(r, 0.1 * r), new Vector2(r, 0)].reverse();
  a.add(m.steel, new LatheGeometry(head, 28), x, y + 0.03, z);
  a.box(m.hole, x, y + 0.03 + 0.5 * r, z, r * 1.05, r * 0.13, r * 0.22).box(m.hole, x, y + 0.03 + 0.5 * r, z, r * 0.22, r * 0.13, r * 1.05);
}

/** Six layers of copper between glass fibre. The upper face is plain until
 * its drawing is ready. */
export function buildLaminate(m: Materials): Group {
  const a = new Assembly();
  const outline = (h: number, y: number, inset: number, material: Materials[keyof Materials]) =>
    a.plate(material, rounded(BOARD - inset, BOARD - inset, 0.22), 0, y, 0, h);
  outline(0.156, -0.16, 0, m.fibre);
  for (const y of [-0.13, -0.085, -0.05]) outline(0.007, y, -0.004, m.inner);
  outline(0.012, -0.168, -0.002, m.mask);
  outline(0.003, -0.005, 0.02, m.mask);
  return a.build(DECOR);
}

/** Slot of a memory module: walls with ribs, contacts and two latches. */
function memorySlot(a: Assembly, m: Materials, x: number, open: boolean): void {
  a.box(m.black, x, 0, MODULE_Z, 0.5, 0.26, 13.9);
  for (const side of [-1, 1]) {
    a.box(m.black, x + side * 0.215, 0, MODULE_Z, 0.13, 0.62, 13.9, 0.02);
    for (let i = 0; i < 27; i++) a.box(m.black, x + side * 0.29, 0, MODULE_Z - 6.5 + i * 0.5, 0.04, 0.5, 0.08);
    for (let i = 0; i < 130; i++) if (i < 70 || i > 73) a.box(m.contact, x + side * 0.115, 0.3, MODULE_Z - 6.2 + i * 0.0955, 0.05, 0.2, 0.045);
    const end = MODULE_Z + side * 7.02;
    a.box(m.black, x, 0, end, 0.56, 0.95, 0.42, 0.05);
    // The latch leans outwards until a module closes it.
    const latch = new Assembly().box(m.polymer, 0, 0, 0, 0.34, 1.05, 0.24, 0.06).box(m.polymer, 0, 0.92, side * 0.07, 0.46, 0.17, 0.42, 0.07);
    for (const mesh of latch.meshes({})) a.add(m.polymer, mesh.geometry, x, 0.5, end + side * 0.03, open ? { x: side * 0.42 } : undefined);
  }
}

/** Aluminium profile of a regulator: grooves outside, a slope towards the
 * processor, and two slanted cuts. Extruded along Z, with the slope at +X. */
function regulatorSink(a: Assembly, m: Materials, prints: Prints, x: number, z: number, length: number, turned: boolean): void {
  const half = 0.94;
  const section = new Shape().moveTo(half, 0.2).lineTo(half, 0.95).lineTo(half - 0.1, 1.05).lineTo(0.12, 1.5);
  for (let i = 0; i < 4; i++) {
    const at = 0.12 - i * 0.26;
    section.lineTo(at - 0.02, 1.62).lineTo(at - 0.13, 1.62).lineTo(at - 0.15, 0.75).lineTo(at - 0.23, 0.75);
    section.lineTo(at - 0.25, 1.62);
  }
  section.lineTo(-half + 0.06, 1.62).lineTo(-half, 1.56).lineTo(-half, 0.2).closePath();
  const turn = turned ? { y: -Math.PI / 2 } : undefined;
  const cuts = [-length / 2, length * 0.1, length * 0.1 + 0.5, length / 2];
  const gap = 0.09;
  for (let i = 0; i < 3; i++) {
    const geometry = new ExtrudeGeometry(section, { depth: 1, bevelEnabled: false, curveSegments: 1 });
    const position = geometry.getAttribute('position');
    // The inner ends are slanted; the outer ones are straight.
    const ends = [cuts[i]! + (i ? gap : 0), cuts[i + 1]! - (i < 2 ? gap : 0)];
    for (let v = 0; v < position.count; v++) {
      const side = position.getZ(v) > 0.5 ? 1 : 0;
      const straight = (side === 0 && i === 0) || (side === 1 && i === 2);
      position.setZ(v, ends[side]! + (straight ? 0 : position.getX(v) * 0.62));
    }
    geometry.computeVertexNormals();
    a.add(m.coated, geometry, x, 0, z, turn);
  }
  const box = (material: Materials[keyof Materials], u: number, y: number, v: number, w: number, h: number, d: number, round = 0) =>
    turned ? a.box(material, x - v, y, z + u, d, h, w, round) : a.box(material, x + u, y, z + v, w, h, d, round);
  // Continuous base under the cuts, and the thermal pad over the power stages.
  box(m.coated, 0, 0.18, 0, 1.84, 0.5, length - 0.02, 0.02);
  box(m.pad, 0.42, 0.13, 0, 0.8, 0.06, length - 0.4);
  for (const end of [-1, 1]) {
    const v = end * (length / 2 + 0.24);
    box(m.coated, 0, 0.18, v - end * 0.1, 0.62, 0.16, 0.5, 0.04);
    const [px, pz] = turned ? [x - v, z] : [x, z + v];
    screw(a, m, px, 0.34, pz, 0.12);
    a.cylinder(m.black, px, 0, pz, 0.13, 0.18, 0.13, 16);
  }
  if (turned) prints.flat(x - length * 0.2, 1.056, z + 0.885, 1.2, 0.1, lines('rgba(196,198,200,0.5)', ['12 PHASE', 0.078, true]));
}

/** Expansion slot. Only that of 16 lanes has a lock. */
function expansion(a: Assembly, m: Materials, pads: Pad[], { x, z, w }: { x: number; z: number; w: number }): void {
  const key = x - w / 2 + 1.33;
  a.box(m.black, x, 0, z, w, 0.34, 0.66, 0.03);
  for (const side of [-1, 1]) {
    a.box(m.black, x, 0.3, z + side * 0.245, w, 0.78, 0.17, 0.03);
    // Openings that the mould leaves for each contact.
    const count = Math.floor((w - 0.5) / 0.2);
    for (let i = 0; i < count; i++) a.box(m.hole, x + (i - (count - 1) / 2) * 0.2, 1.078, z + side * 0.215, 0.1, 0.004, 0.07);
    for (let i = 0; i < Math.floor(w); i++) a.box(m.black, x - w / 2 + 0.55 + i, 0, z + side * 0.335, 0.16, 0.94, 0.03, 0.01);
  }
  for (const side of [-1, 1]) a.box(m.black, x + side * (w / 2 - 0.06), 0.3, z, 0.18, 0.78, 0.62, 0.03);
  a.box(m.black, key, 0.3, z, 0.17, 0.74, 0.4);
  for (let at = x - w / 2 + 0.22; at < x + w / 2 - 0.2; at += 0.1) {
    if (Math.abs(at - key) < 0.13) continue;
    for (const side of [-1, 1]) a.box(m.contact, at, 0.34, z + side * 0.135, 0.05, 0.5, 0.03);
    pads.push({ x: at, z: z + 0.44, w: 0.07, d: 0.07, drill: 0.02, tight: true }, { x: at + 0.05, z: z - 0.44, w: 0.07, d: 0.07, drill: 0.02, tight: true });
  }
  if (w < 5) return;
  const lock = x + w / 2;
  a.box(m.black, lock + 0.42, 0, z, 0.9, 0.42, 0.42, 0.05).box(m.black, lock + 0.3, 0.42, z, 0.3, 0.62, 0.34, 0.05);
  a.box(m.black, lock + 0.72, 0.36, z, 0.34, 0.2, 0.7, 0.06);
}

/** What has no counterpart in the simulation, one section after another. */
export function* buildBoard(m: Materials): Steps {
  let a = new Assembly();
  const prints = new Prints();
  const pads: Pad[] = [];
  /** Shows what has been made up to now. */
  function* section(): Steps {
    yield* a.meshes(DECOR);
    a = new Assembly();
  }

  for (const [x, z] of CHOKES) {
    a.box(m.ferrite, x, 0.05, z, 0.94, 0.4, 0.94, 0.05).box(m.ferrite, x, 0.47, z, 0.94, 0.22, 0.94, 0.06);
    a.box(m.epoxy, x, 0.43, z, 0.9, 0.06, 0.9);
    // The terminals come out of the seam and bend under the body.
    for (const side of [-1, 1]) {
      a.box(m.tin, x + side * 0.3, 0, z, 0.22, 0.05, 1.04, 0.012);
      for (const end of [-1, 1] as const) {
        a.box(m.tin, x + side * 0.3, 0.02, z + end * 0.485, 0.2, 0.44, 0.03, 0.008);
        a.fillet(m.tin, x + side * 0.3, 0.003, z + end * 0.5, 0.1, 0.12, 0.2, end < 0 ? '-z' : 'z');
      }
    }
    pads.push({ x: x - 0.3, z, w: 0.3, d: 1.24 }, { x: x + 0.3, z, w: 0.3, d: 1.24 });
    prints.flat(x, 0.6925, z, 0.7, 0.4, lines('rgba(214,214,206,0.8)', ['R22', 0.21, true]));
  }
  yield;
  for (const { x, z, marks, gold } of CAPACITORS) {
    // Rolled can: with a groove, a rounded edge and a rubber base.
    const profile = [[0.3, 0.05], [0.31, 0.09], [0.31, 0.15], [0.285, 0.18], [0.31, 0.21], [0.31, 0.72], [0.295, 0.76], [0.26, 0.775], [0.25, 0.765], [0, 0.765]];
    a.box(m.black, x, 0, z, 0.64, 0.06, 0.64, 0.02);
    a.add(gold ? m.sleeve : m.aluminium, new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 40), x, 0, z);
    pads.push({ x: x - 0.3, z, w: 0.22, d: 0.16 }, { x: x + 0.3, z, w: 0.22, d: 0.16 });
    prints.flat(x, 0.767, z, 0.5, 0.5, (context) => {
      context.fillStyle = gold ? 'rgba(28,22,8,0.9)' : 'rgba(22,23,26,0.92)';
      context.beginPath();
      context.arc(0.25, 0.25, 0.235, Math.PI * 0.72, Math.PI * 1.28);
      context.fill();
      context.translate(0.05, 0);
      lines('rgba(32,33,36,0.9)', [marks[0], 0.13, true], [marks[1], 0.1])(context, 0.44, 0.5);
    });
  }

  yield;
  regulatorSink(a, m, prints, -0.4, -9.8, 6.9, true);
  regulatorSink(a, m, prints, -6.55, -3.45, 7.3, false);

  yield* section();
  // Chipset under a flat plate with two bands, held by two pins.
  {
    const { x, z, w, d } = CHIPSET;
    a.box(m.epoxy, x, 0, z, 2.2, 0.2, 2.2);
    a.plate(m.coated, rounded(w, d, 0.1), x, 0.2, z, 0.34, 0.03);
    for (const [from, depth] of [[-d / 2 + 0.4, 0.74], [0, 3.3], [d / 2 - 0.4, 0.74]] as const) a.plate(m.coated, rounded(w - 0.04, depth, 0.05), x, 0.5, z + from, 0.24, 0.03);
    prints.flat(x + 0.1, 0.7435, z + 0.55, 3, 1.2, lines('rgba(214,216,217,0.92)', ['AsturIA', 0.66, true], ['S I L I C O N', 0.2]));
    for (const [sx, sz] of [[-1, -1], [1, 1]] as const) {
      const [px, pz] = [x + sx * 1.72, z + sz * 2.1];
      a.cylinder(m.black, px, 0.74, pz, 0.26, 0.12, 0.23, 28).box(m.hole, px, 0.852, pz, 0.3, 0.012, 0.06).box(m.hole, px, 0.852, pz, 0.06, 0.012, 0.3);
    }
  }

  // Solid-state drive under its plate, with the connector and the screw.
  {
    const { x, z, w, d } = M2;
    a.box(m.black, x + w / 2 + 0.22, 0, z, 0.78, 0.42, 2.25, 0.03);
    for (let i = 0; i < 36; i++) a.box(m.gold, x + w / 2 - 0.2, 0.005, z - 0.95 + i * 0.054, 0.14, 0.02, 0.028);
    a.plate(m.module, rounded(w, d, 0.04), x, 0.2, z, 0.08);
    a.box(m.pad, x + 0.1, 0.28, z, w - 0.6, 0.12, d - 0.2);
    const plate = new Shape();
    const [l, t] = [d / 2 - 0.02, 0.36];
    plate.moveTo(-l, 0).lineTo(l, 0).lineTo(l, t - 0.05).lineTo(l - 0.05, t);
    for (let i = 0; i < 3; i++) plate.lineTo(l - 0.16 - i * 0.14, t).lineTo(l - 0.18 - i * 0.14, t - 0.12).lineTo(l - 0.24 - i * 0.14, t - 0.12).lineTo(l - 0.26 - i * 0.14, t);
    plate.lineTo(-l + 0.05, t).lineTo(-l, t - 0.05).closePath();
    a.add(m.coated, new ExtrudeGeometry(plate, { depth: w - 0.35, bevelEnabled: false }), x + w / 2 - 0.15, 0.4, z, { y: -Math.PI / 2 });
    prints.flat(x + 2.3, 0.7615, z - 0.35, 2, 0.4, lines('rgba(200,202,204,0.8)', ['M.2  2280', 0.24, true]));
    a.cylinder(m.tin, x - w / 2 - 0.08, 0, z, 0.24, 0.2, 0.24, 6);
    screw(a, m, x - w / 2 - 0.08, 0.28, z, 0.15);
    for (const at of [-2, -0.4]) pads.push({ x: x - w / 2 + 2 + at, z, w: 0.5, d: 0.5, drill: 0.15 });
  }

  expansion(a, m, pads, PCIE);
  for (const slot of SINGLE) expansion(a, m, pads, slot);
  yield;
  for (const x of [SLOTS[0]!, SLOTS[2]!]) memorySlot(a, m, x, true);
  yield* section();

  // Power connectors: each contact has its own cell.
  const power = (x: number, z: number, columns: number, rows: number, clip: 1 | -1, alongX: boolean) => {
    const pitch = 0.42;
    a.box(m.black, x, 0, z, columns * pitch + 0.07, 0.3, rows * pitch + 0.07, 0.03);
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const [cx, cz] = [x + (i - (columns - 1) / 2) * pitch, z + (j - (rows - 1) / 2) * pitch];
        // Some are square and others have two corners cut.
        const cut = (i * 7 + j * 3) % 4 < 2 ? 0.02 : 0.1;
        a.plate(m.black, rounded(pitch - 0.02, pitch - 0.02, 0.05, { w: 0.31, d: 0.31, r: cut }), cx, 0.28, cz, 0.72);
        a.box(m.hole, cx, 0.3, cz, 0.32, 0.01, 0.32).box(m.tin, cx, 0.3, cz, 0.1, 0.5, 0.1, 0.015);
      }
    }
    if (alongX) a.box(m.black, x, 0.35, z + clip * (rows * pitch * 0.5 + 0.09), 0.5, 0.5, 0.14, 0.03);
    else a.box(m.black, x + clip * (columns * pitch * 0.5 + 0.09), 0.35, z, 0.14, 0.5, 0.5, 0.03);
  };
  power(11.55, -3.6, 2, 12, -1, false);
  yield;
  power(-6.9, -11.55, 4, 2, 1, true);
  yield* section();

  yield* rear(a, m, prints, pads);
  yield* section();

  // Disk connectors, one over the other, which look to the right.
  for (const z of DISKS) {
    a.box(m.black, 11.4, 0, z, 1.66, 1.62, 1.46, 0.04);
    for (const y of [0.16, 0.9]) {
      a.box(m.hole, 12.232, y, z, 0.01, 0.52, 1.2);
      // The L-shaped key prevents plugging them upside down.
      a.box(m.black, 12.22, y + 0.2, z, 0.06, 0.09, 0.84).box(m.black, 12.22, y + 0.2, z - 0.38, 0.06, 0.2, 0.08);
      for (let i = 0; i < 7; i++) a.box(m.gold, 12.23, y + 0.185, z - 0.34 + i * 0.11, 0.05, 0.016, 0.05);
      a.box(m.black, 12.24, y + 0.5, z, 0.05, 0.12, 0.3, 0.012);
    }
    for (let i = 0; i < 5; i++) a.box(m.black, 10.9, 1.62, z - 0.4 + i * 0.2, 0.3, 0.025, 0.07, 0.008);
    for (const side of [-1, 1]) a.box(m.tin, 11, 0, z + side * 0.745, 0.2, 0.3, 0.03, 0.01);
    prints.flat(11.55, 1.6215, z, 1, 0.3, lines('rgba(180,180,178,0.6)', ['SATA 6G', 0.17]), Math.PI / 2);
  }

  // Battery in its holder, held by a spring.
  {
    const { x, z } = BATTERY;
    a.plate(m.black, rounded(2.2, 2.2, 1.08), x, 0, z, 0.16, 0.02);
    a.add(m.steel, new LatheGeometry([[0, 0.45], [0.86, 0.45], [0.95, 0.43], [0.985, 0.38], [0.985, 0.2], [0.9, 0.14]].reverse().map(([r, y]) => new Vector2(r, y)), 64), x, 0, z);
    a.box(m.gold, x, 0.12, z + 0.95, 0.42, 0.36, 0.2, 0.02).box(m.gold, x, 0.45, z + 0.8, 0.3, 0.025, 0.5, 0.01);
    prints.flat(x, 0.452, z - 0.12, 1.6, 1.4, lines('rgba(70,72,74,0.8)', ['+', 0.42, true], ['CR2032', 0.22, true], ['3V', 0.18]));
  }

  const pins = (x: number, z: number, columns: number, rows: number, y = 0) => {
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const [px, pz] = [x + (i - (columns - 1) / 2) * 0.254, z + (j - (rows - 1) / 2) * 0.254];
        a.box(m.gold, px, y + 0.2, pz, 0.062, 0.62, 0.062, 0.012);
        pads.push({ x: px, z: pz, w: 0.15, d: 0.15, drill: 0.045, tight: true });
      }
    }
  };
  for (const [x, z] of FANS) {
    a.box(m.black, x, 0, z, 1.04, 0.3, 0.42, 0.02).box(m.black, x, 0, z + 0.25, 0.62, 0.95, 0.09, 0.02);
    pins(x, z, 4, 1, 0.08);
  }
  for (const { x, z, w, d, name } of OPEN_PINS) {
    a.box(m.black, x, 0, z, w, 0.24, d, 0.02);
    pins(x, z, name === 'CLR_CMOS' ? 2 : 4, 1);
  }
  for (const { x, z, w, d } of SHROUDED) {
    a.plate(m.black, rounded(w, d, 0.04, { w: w - 0.16, d: d - 0.16, r: 0.02 }), x, 0, z, 0.88);
    a.box(m.black, x, 0, z, w - 0.1, 0.22, d - 0.1);
    if (w > d) pins(x, z, Math.floor((w - 0.3) / 0.254), 2);
    else pins(x, z, 2, Math.floor((d - 0.3) / 0.254));
  }

  // Sticker of the maker.
  prints.flat(-7.05, 0.012, 2.95, 2.1, 0.56, (context, width, height) => {
    context.fillStyle = 'rgba(232,232,228,0.97)';
    context.fillRect(0, 0, width, height);
    const next = random(17);
    context.fillStyle = '#17191b';
    for (let i = 0; i < 84; i++) if (next() > 0.45) context.fillRect(0.12 + i * 0.022, 0.07, 0.013, 0.24);
    context.translate(0, 0.32);
    lines('#17191b', ['AS1207M-26W48-000317', 0.13])(context, width, 0.2);
  });

  for (const item of CHIPS) {
    yield;
    chip(a, m, item, pads);
    prints.flat(item.x, item.sides ? 0.1565 : 0.1335, item.z, item.w * 0.92, item.d * 0.8, lines('rgba(196,196,190,0.72)', ...item.marks));
  }

  yield* section();
  const next = random(5);
  const small = passives();
  // Reference of each part, where there is room for it.
  const names: { text: string; x: number; z: number; size: number }[] = [];
  small.forEach(({ x, z, along, resistor }, i) => {
    const at = along ? { x: x - 0.09, z: z - 0.09 } : { x: x + 0.08, z: z + 0.03 };
    const middle = { x: at.x + 0.1, z: at.z - 0.03 };
    if (small.some((other, j) => j !== i && Math.abs(other.x - middle.x) < 0.2 && Math.abs(other.z - middle.z) < 0.13) || near(middle.x, middle.z, 0.1, FOOTPRINTS) || near(middle.x, middle.z, 0.08, TITLES.map(inked))) return;
    names.push({ ...at, text: `${resistor ? 'R' : 'C'}${i + 1}`, size: 0.085 });
  });
  let made = 0;
  for (const { x, z, along, size, resistor } of small) {
    if (++made % 20 === 0) yield;
    const [l, w, h] = [0.17 * size, 0.09 * size, (resistor ? 0.045 : 0.085) * size];
    const turn = (dx: number, length: number, width: number): [number, number, number, number] =>
      along ? [x + dx, z, length, width] : [x, z + dx, width, length];
    const [bx, bz, bw, bd] = turn(0, l * 0.62, w * 0.96);
    a.box(resistor ? m.resistor : m.ceramic, bx, 0.004, bz, bw, h * 0.98, bd, resistor ? 0 : 0.008 * size);
    for (const end of [-1, 1]) {
      const [ex, ez, ew, ed] = turn(end * l * 0.4, l * 0.24, w);
      a.box(m.tin, ex, 0.004, ez, ew, h, ed, 0.01 * size);
      const [qx, qz, qw, qd] = turn(end * l * 0.46, l * 0.42, w * 1.2);
      pads.push({ x: qx, z: qz, w: qw, d: qd });
      const [sx, sz] = turn(end * l * 0.51, 0, 0);
      a.fillet(m.tin, sx, 0.003, sz, l * 0.17, h * 0.6, w * 0.94, `${end < 0 ? '-' : ''}${along ? 'x' : 'z'}`);
    }
    if (resistor && size > 0.85) prints.flat(x, 0.004 + h, z, bw, bd, lines('rgba(232,232,226,0.8)', [['103', '472', '220', '0'][Math.floor(next() * 4)]!, 0.05]), along ? 0 : Math.PI / 2);
  }

  for (const [x, z] of HOLES) {
    pads.push({ x, z, w: 0.86, d: 0.86, drill: 0.2 });
    for (let i = 0; i < 8; i++) pads.push({ x: x + 0.34 * Math.cos((i * Math.PI) / 4), z: z + 0.34 * Math.sin((i * Math.PI) / 4), w: 0.1, d: 0.1, drill: 0.026 });
    screw(a, m, x, 0.004, z, 0.24);
    a.cylinder(m.brass, x, -1.05, z, 0.27, 0.88, 0.27, 6);
  }
  // Holes for the cooler, around the socket.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pads.push({ x: CPU.x + sx * COOLER, z: CPU.z + sz * COOLER, w: 0.62, d: 0.62, drill: 0.2 });
  for (const x of SLOTS) for (let i = 0; i < 48; i++) pads.push({ x: x + (i % 2 ? 0.36 : -0.36), z: MODULE_Z - 6.4 + i * 0.27, w: 0.075, d: 0.075, drill: 0.02 });

  // Each line of the buses goes down to an inner layer at both ends. Three
  // columns, because the holes are wider than the lines.
  const stubs: Trace[] = [];
  for (const [bus, depth, count] of [[BUSES.z - 1.4, 1.5, 32], [BUSES.z + 0.35, 1.5, 32], [BUSES.z + 1.75, 0.5, 2]] as const) {
    for (let i = 0; i < count; i++) {
      const z = bus + (i - (count - 1) / 2) * ((depth * 0.86) / count);
      for (const [end, side] of [[BUSES.x - 1.45, -1], [BUSES.x + 1.45, 1]] as const) {
        const x = end + side * (0.02 + (i % 3) * 0.062 * (side > 0 ? 0.62 : 1));
        stubs.push({ path: [[end - side * 0.03, z], [x, z]], width: 0.018 });
        pads.push({ x, z, w: 0.05, d: 0.05, drill: 0.011, tight: true });
      }
    }
  }
  // Ground between the groups, sewn to the other layers.
  for (const z of [-0.525, 1.37, 2.15]) for (let i = 0; i < 18; i++) pads.push({ x: BUSES.x - 1.31 + i * 0.155, z: BUSES.z + z, w: 0.055, d: 0.055, drill: 0.014, tight: true });

  // Light of the power supply, which is always on.
  a.box(m.white, 9.75, 0.004, 9.2, 0.2, 0.08, 0.12, 0.01);

  const texts = [...TITLES, ...names];
  yield* section();
  const material = yield* boardMaterial({ footprints: FOOTPRINTS, pads, stubs, keepOut: KEEP_OUT, texts });
  const top = new Mesh(new PlaneGeometry(BOARD - 0.02, BOARD - 0.02).rotateX(-Math.PI / 2), material);
  top.receiveShadow = true;
  Object.assign(top.userData, DECOR);
  yield top;
  yield prints.build(DECOR, 150) ?? undefined;
}

/** Rear connectors, which look to the left: folded steel sheets with real
 * openings, so that their inside is seen. */
function* rear(target: Assembly, m: Materials, marks: Prints, padsOut: Pad[]): Steps {
  const front = -12.42;
  /** Positions here are from the middle of the group. */
  const shift = -4.3;
  const a = new Assembly();
  const pads: Pad[] = [];
  const prints: Pick<Prints, 'flat'> = { flat: (x, y, z, ...rest) => marks.flat(x, y, z + shift, ...rest) };
  const mouth = 0.62;
  type Opening = (path: Path) => void;
  /** Sheet of the front; what is behind the openings is dark. */
  const face = (material: Materials[keyof Materials], z: number, y: number, w: number, h: number, openings: Opening[], x = front, depth = mouth) => {
    const shape = new Shape();
    shape.moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(w / 2, h).lineTo(-w / 2, h).closePath();
    for (const open of openings) {
      const path = new Path();
      open(path);
      shape.holes.push(path);
    }
    a.add(material, new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 }), x, y, z, { y: Math.PI / 2 });
  };
  const slot = (y: number, w: number, h: number, r = 0.03, x = 0): Opening => (path) => {
    const [l, t] = [x - w / 2, y + h];
    path.moveTo(l + r, y).lineTo(l + w - r, y).quadraticCurveTo(l + w, y, l + w, y + r).lineTo(l + w, t - r).quadraticCurveTo(l + w, t, l + w - r, t);
    path.lineTo(l + r, t).quadraticCurveTo(l, t, l, t - r).lineTo(l, y + r).quadraticCurveTo(l, y, l + r, y);
  };
  const shell = (z: number, w: number, h: number, openings: Opening[], depth = 1.95) => {
    face(m.steel, z, 0.03, w, h - 0.03, openings);
    a.box(m.hole, front + mouth + 0.01, 0.05, z, 0.02, h - 0.09, w - 0.04);
    a.box(m.steel, front + mouth + (depth - mouth) / 2 + 0.01, 0.03, z, depth - mouth - 0.02, h - 0.03, w, 0.03);
    // Seam between the two sheets, and the tongues cut in the upper one.
    a.box(m.hole, front + mouth + 0.012, h - 0.002, z, 0.014, 0.004, w - 0.06);
    for (const side of [-1, 1]) {
      const at = z + side * w * 0.24;
      a.box(m.hole, front + 0.34, h, at, 0.44, 0.003, 0.3).box(m.machined, front + 0.36, h + 0.002, at, 0.4, 0.022, 0.24, 0.008);
      a.box(m.hole, front + depth - 0.36, h, at, 0.3, 0.003, 0.16).box(m.steel, front + depth - 0.36, h - 0.004, at, 0.27, 0.014, 0.12, 0.004);
      // Side springs and legs soldered to the board.
      a.box(m.hole, front + 0.32, h * 0.3, z + side * (w / 2 + 0.001), 0.42, h * 0.42, 0.003).box(m.machined, front + 0.34, h * 0.34, z + side * (w / 2 + 0.01), 0.36, h * 0.34, 0.02, 0.008);
      for (const x of [front + 0.55, front + depth - 0.3]) {
        a.box(m.steel, x, 0, z + side * (w / 2 + 0.012), 0.2, 0.2, 0.024);
        a.fillet(m.tin, x, 0.003, z + side * (w / 2 + 0.024), 0.09, 0.09, 0.22, side < 0 ? '-z' : 'z');
        pads.push({ x, z: z + side * (w / 2 + 0.05), w: 0.32, d: 0.18 });
      }
    }
  };
  /** Tongue with its contacts, and the springs that hold the plug. */
  const usb = (z: number, y: number, tongue: Materials[keyof Materials]) => {
    a.box(tongue, front + 0.36, y + 0.27, z, 0.5, 0.17, 1.0, 0.015);
    for (let i = 0; i < 4; i++) a.box(m.gold, front + 0.32, y + 0.262, z - 0.35 + i * 0.235, 0.36, 0.012, 0.11);
    for (let i = 0; i < 5; i++) a.box(m.gold, front + 0.108, y + 0.33, z - 0.36 + i * 0.18, 0.008, 0.05, 0.05);
    for (const side of [-1, 1]) a.box(m.machined, front + 0.3, y + 0.004, z + side * 0.3, 0.34, 0.035, 0.16, 0.012);
  };
  const usbSlot = (y: number) => slot(y - 0.03, 1.28, 0.54);

  // DisplayPort over HDMI: one corner cut, or both lower ones.
  shell(-5.85, 1.62, 1.55, [
    (path) => void path.moveTo(-0.72, 0.62).lineTo(0.72, 0.62).lineTo(0.72, 0.34).lineTo(0.52, 0.14).lineTo(-0.52, 0.14).lineTo(-0.72, 0.34).closePath(),
    (path) => void path.moveTo(-0.76, 0.86).lineTo(0.76, 0.86).lineTo(0.76, 1.36).lineTo(-0.5, 1.36).lineTo(-0.76, 1.12).closePath(),
  ]);
  for (const [y, w, pins] of [[0.38, 1.08, 10], [1.1, 1.1, 10]] as const) {
    a.box(m.black, front + 0.36, y, -5.85, 0.5, 0.09, w, 0.015);
    for (let i = 0; i < pins; i++) a.box(m.gold, front + 0.34, y + 0.088, -5.85 + (i - (pins - 1) / 2) * 0.1, 0.4, 0.008, 0.045);
  }
  for (const z of [-4.05, -2.45]) {
    shell(z, 1.42, 1.58, [usbSlot(0.2), usbSlot(0.9)]);
    for (const y of [0.2, 0.9]) usb(z, y, m.blue);
  }
  yield;
  // Network over two USB ports.
  shell(-0.55, 1.7, 3.0, [
    usbSlot(0.14),
    usbSlot(0.78),
    // Plug of eight wires, with the notch of its latch.
    (path) => void path.moveTo(-0.6, 1.66).lineTo(-0.32, 1.66).lineTo(-0.32, 1.52).lineTo(0.32, 1.52).lineTo(0.32, 1.66).lineTo(0.6, 1.66).lineTo(0.6, 2.48).lineTo(-0.6, 2.48).closePath(),
    slot(2.6, 0.26, 0.17, 0.02, -0.5),
    slot(2.6, 0.26, 0.17, 0.02, 0.5),
  ], 2.2);
  usb(-0.55, 0.14, m.black);
  usb(-0.55, 0.78, m.black);
  for (let i = 0; i < 8; i++) a.add(m.gold, new CylinderGeometry(0.018, 0.018, 0.46, 6), front + 0.34, 2.3, -0.96 + i * 0.117, { z: Math.PI / 2 - 0.42 });
  a.box(m.ceramic, front + 0.06, 2.575, -1.05, 0.12, 0.165, 0.25, 0.015).box(m.white, front + 0.06, 2.575, -0.05, 0.12, 0.165, 0.25, 0.015);
  // USB-C over USB-A.
  shell(1.4, 1.62, 1.58, [usbSlot(0.2), slot(1.0, 0.9, 0.32, 0.158)]);
  usb(1.4, 0.2, m.blue);
  a.box(m.black, front + 0.36, 1.095, 1.4, 0.44, 0.07, 0.62, 0.012);
  for (let i = 0; i < 10; i++) a.box(m.gold, front + 0.3, 1.163, 1.4 + (i - 4.5) * 0.054, 0.24, 0.006, 0.028);

  yield;
  // Audio: moulded block with a cover, and six sockets with a coloured ring.
  const sockets: [number, number][] = [0, 1, 2, 3, 4, 5].map((i) => [0.46 + (i % 3) * 0.82, i < 3 ? -0.67 : 0.67]);
  face(m.black, 4.15, 0, 2.7, 2.6, sockets.map(([y, z]) => (path: Path) => void path.absarc(z, y, 0.2, 0, 2 * Math.PI, false)), front, 0.45);
  a.box(m.hole, front + 0.46, 0.05, 4.15, 0.02, 2.5, 2.6);
  a.box(m.black, front + 1.18, 0, 4.15, 1.42, 2.56, 2.66, 0.04);
  for (let i = 0; i < 9; i++) a.box(m.black, front + 1.18, 2.55, 4.15 - 1.12 + i * 0.28, 1.2, 0.035, 0.1, 0.012);
  sockets.forEach(([y, z], i) => {
    a.add([m.blue, m.green, m.pink, m.copper, m.black, m.white][i]!, new TorusGeometry(0.25, 0.06, 12, 32), front, y, 4.15 - z, { y: Math.PI / 2 });
    a.add(m.gold, new TorusGeometry(0.185, 0.02, 8, 32), front + 0.05, y, 4.15 - z, { y: Math.PI / 2 });
    a.box(m.gold, front + 0.28, y + 0.13, 4.15 - z, 0.3, 0.02, 0.08);
  });
  // Two threaded connectors for the aerials.
  a.box(m.steel, front + 0.75, 0.02, 6.3, 1.1, 0.82, 1.3, 0.04);
  prints.flat(front + 0.78, 0.8415, 6.3, 1, 0.3, lines('rgba(60,62,64,0.75)', ['WI-FI', 0.17, true]), Math.PI / 2);
  for (const z of [5.98, 6.62]) {
    const thread: Vector2[] = [];
    for (let i = 0; i < 9; i++) thread.push(new Vector2(0.185, i * 0.05), new Vector2(0.205, i * 0.05 + 0.025));
    a.add(m.gold, new LatheGeometry(thread, 24), front + 0.22, 0.45, z, { z: Math.PI / 2 });
    a.add(m.gold, new CylinderGeometry(0.27, 0.27, 0.07, 6), front + 0.16, 0.45, z, { z: Math.PI / 2 });
    a.add(m.white, new CylinderGeometry(0.15, 0.15, 0.02, 20), front - 0.18, 0.45, z, { z: Math.PI / 2 });
    a.add(m.gold, new CylinderGeometry(0.035, 0.035, 0.06, 10), front - 0.2, 0.45, z, { z: Math.PI / 2 });
  }

  for (const [z, h, text] of [[-5.85, 1.55, 'DP / HDMI'], [-4.05, 1.58, 'USB 3.2'], [-2.45, 1.58, 'USB 3.2'], [1.4, 1.58, 'USB-C']] as const) {
    prints.flat(front + 1.12, h + 0.0015, z, 1.3, 0.3, lines('rgba(60,62,64,0.75)', [text, 0.17]), Math.PI / 2);
  }
  prints.flat(front + 1.25, 3.0015, -0.55, 1.4, 0.6, lines('rgba(60,62,64,0.75)', ['LAN 2.5G', 0.22, true], ['26W48', 0.15]), Math.PI / 2);
  for (const pad of pads) padsOut.push({ ...pad, z: pad.z + shift });
  for (const mesh of a.meshes({})) target.add(mesh.material as Material, mesh.geometry, 0, 0, shift);
}

/** Socket, its retention frame and the substrate with its small parts. The
 * lid is separate because it can be opened. */
export function buildSocket(m: Materials): Group {
  const { x, z } = CPU;
  const a = new Assembly();
  const prints = new Prints();
  a.plate(m.black, rounded(5.3, 5.9, 0.14, { w: 4.1, d: 4.1, r: 0.06 }), x, 0, z, SUBSTRATE - 0.02, 0.02);
  a.box(m.black, x, 0, z, 4.2, SUBSTRATE - 0.05, 4.2);
  // Contacts of the socket, visible in the gap around the package.
  for (let i = 0; i < 44; i++) for (const side of [-1, 1]) a.box(m.gold, x - 1.95 + i * 0.0907, SUBSTRATE - 0.06, z + side * 2.03, 0.045, 0.03, 0.06);

  // Back frame, load plate with its window, and the hinge.
  const plate = rounded(5.05, 5.35, 0.3, { w: 3.98, d: 3.86, r: 0.34 });
  a.plate(m.steel, plate, x, SURFACE - 0.02, z, 0.12, 0.03);
  a.plate(m.machined, rounded(4.24, 4.12, 0.42, { w: 4.02, d: 3.9, r: 0.36 }), x, SURFACE + 0.092, z, 0.022, 0.006);
  for (const side of [-1, 1]) {
    a.box(m.steel, x + side * 1.55, SURFACE - 0.02, z - 2.78, 0.62, 0.14, 0.42, 0.04);
    a.add(m.steel, new CylinderGeometry(0.075, 0.075, 0.74, 16), x + side * 1.55, SURFACE + 0.08, z - 2.95, { z: Math.PI / 2 });
    a.plate(m.steel, rounded(0.72, 0.72, 0.3), x + side * 2.45, SUBSTRATE - 0.02, z - 2.75, 0.07, 0.015);
    a.plate(m.steel, rounded(0.72, 0.72, 0.3), x + side * 2.45, SUBSTRATE - 0.02, z + 2.75, 0.07, 0.015);
    screw(a, m, x + side * 2.45, SUBSTRATE + 0.05, z - 2.75, 0.15);
    screw(a, m, x + side * 2.45, SUBSTRATE + 0.05, z + 2.75, 0.15);
  }
  a.box(m.steel, x, SURFACE + 0.0, z + 2.72, 0.95, 0.09, 0.34, 0.03);
  // Corner that marks the first contact, and the name of the socket.
  prints.flat(x - 2.2, SURFACE + 0.1035, z + 2.3, 0.26, 0.26, (context) => {
    context.fillStyle = 'rgba(30,31,33,0.85)';
    context.beginPath();
    context.moveTo(0.04, 0.22);
    context.lineTo(0.04, 0.04);
    context.lineTo(0.22, 0.22);
    context.fill();
  });
  prints.flat(x + 1.35, SURFACE + 0.1035, z + 2.36, 1.5, 0.24, lines('rgba(40,41,43,0.8)', ['SOCKET  AS-1207', 0.12, true]));
  // Lever along the right side, with its hook.
  a.add(m.steel, new CylinderGeometry(0.062, 0.062, 5.1, 16), x + 2.83, SUBSTRATE + 0.16, z + 0.05, { x: Math.PI / 2 });
  a.add(m.steel, new TorusGeometry(0.17, 0.062, 12, 20, Math.PI), x + 3.0, SUBSTRATE + 0.16, z + 2.6, { x: Math.PI / 2 });
  a.add(m.steel, new CylinderGeometry(0.062, 0.062, 0.5, 16), x + 3.17, SUBSTRATE + 0.16, z + 2.36, { x: Math.PI / 2 });
  a.box(m.steel, x + 2.83, SUBSTRATE - 0.02, z + 1.75, 0.3, 0.3, 0.26, 0.04);

  const group = a.build({ component: 'cpu' });
  const marks = prints.build({ component: 'cpu' }, 220);
  if (marks) group.add(marks);
  return group;
}

/** Processor without its lid. */
export function buildPackage(m: Materials): Group {
  const { x, z } = CPU;
  const a = new Assembly();
  const prints = new Prints();
  a.box(m.substrate, x, SUBSTRATE, z, 3.92, 0.12, 3.8, 0.02);
  // Decoupling capacitors around the silicon, hidden under the lid.
  for (let i = 0; i < 13; i++) {
    for (const side of [-1, 1]) {
      const px = x - 1.2 + i * 0.2;
      a.box(m.ceramic, px, SURFACE, z + side * 1.18, 0.075, 0.06, 0.09, 0.008).box(m.tin, px, SURFACE, z + side * 1.18 - 0.055, 0.08, 0.062, 0.035).box(m.tin, px, SURFACE, z + side * 1.18 + 0.055, 0.08, 0.062, 0.035);
    }
  }
  // Glue of the lid.
  a.plate(m.epoxy, rounded(3.66, 3.54, 0.3, { w: 3.42, d: 3.3, r: 0.24 }), x, SURFACE, z, 0.02);
  for (let i = 0; i < 6; i++) a.plate(m.gold, rounded(0.09, 0.09, 0.04), x - 1.5 + i * 0.14, SURFACE + 0.001, z + 1.5, 0.004);
  prints.flat(x + 1.0, SURFACE + 0.003, z + 1.48, 1.1, 0.22, lines('rgba(214,196,130,0.85)', ['ASTURIA SILICON', 0.1, true], ['26-48  A1', 0.07]));
  const group = a.build({ component: 'cpu' });
  const marks = prints.build({ component: 'cpu' }, 220);
  if (marks) group.add(marks);
  return group;
}

export function buildLid(m: Materials): Group {
  const { x, z } = CPU;
  const a = new Assembly();
  const prints = new Prints();
  // The frame of the socket presses on the lower step.
  a.plate(m.nickel, rounded(3.8, 3.68, 0.2), x, SURFACE, z, 0.1, 0.02);
  const top = new Shape();
  const [w, d, ear, r] = [1.72, 1.7, 0.16, 0.12];
  // With a notch at each side, as in many processors.
  top.moveTo(-w + r, -d).lineTo(w - r, -d).quadraticCurveTo(w, -d, w, -d + r).lineTo(w, -0.75).quadraticCurveTo(w, -0.6, w - ear, -0.6);
  top.lineTo(w - ear, 0.6).quadraticCurveTo(w, 0.6, w, 0.75).lineTo(w, d - r).quadraticCurveTo(w, d, w - r, d).lineTo(-w + r, d);
  top.quadraticCurveTo(-w, d, -w, d - r).lineTo(-w, 0.75).quadraticCurveTo(-w, 0.6, -w + ear, 0.6).lineTo(-w + ear, -0.6);
  top.quadraticCurveTo(-w, -0.6, -w, -0.75).lineTo(-w, -d + r).quadraticCurveTo(-w, -d, -w + r, -d);
  a.plate(m.nickel, top, x, SURFACE + 0.07, z, 0.25, 0.045);
  prints.flat(x, SURFACE + 0.3215, z, 2.9, 2.9, (context) => {
    const ink = 'rgba(38,38,37,0.78)';
    context.save();
    context.translate(0, 0.12);
    lines(ink, ['AsturIA', 0.62, true], ['S I L I C O N', 0.24], [' ', 0.12], ['32-BIT  ·  EDUCATIONAL', 0.135], ['ISA V1 / RV32I', 0.135])(context, 2.9, 1.9);
    context.restore();
    context.save();
    context.translate(0, 2.1);
    lines(ink, ['L648A1207   ASTURIAS', 0.12])(context, 2.2, 0.5);
    context.restore();
    // Matrix code; it does not hold any data.
    const next = random(3);
    context.fillStyle = ink;
    for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) if (i === 0 || j === 13 || next() > 0.5) context.fillRect(2.2 + i * 0.03, 2.12 + j * 0.03, 0.031, 0.031);
  });
  const group = a.build({ component: 'cpu' });
  const marks = prints.build({ component: 'cpu' }, 420, 0.7);
  if (marks) group.add(marks);
  return group;
}

/** Two modules in their slots. The strip on top shows the simulated words. */
export function buildMemory(m: Materials): Group {
  const a = new Assembly();
  const prints = new Prints();
  const length = 13.33;
  MODULES.forEach((x, index) => {
    memorySlot(a, m, x, false);
    // Module: thin black board with notches at the ends.
    const board = new Shape();
    const [l, b, t] = [length / 2, 0.28, 3.3];
    board.moveTo(-l, b).lineTo(-0.3, b).lineTo(-0.3, b + 0.3).lineTo(-0.14, b + 0.3).lineTo(-0.14, b).lineTo(l, b);
    for (const y of [0.95, 1.9]) board.lineTo(l, y).lineTo(l - 0.16, y + 0.04).lineTo(l - 0.16, y + 0.26).lineTo(l, y + 0.3);
    board.lineTo(l, t).lineTo(-l, t);
    for (const y of [1.9, 0.95]) board.lineTo(-l, y + 0.3).lineTo(-l + 0.16, y + 0.26).lineTo(-l + 0.16, y + 0.04).lineTo(-l, y);
    board.closePath();
    const card = new Assembly().extrude(m.module, board, 0, 0.125).build({}).children[0] as Mesh;
    a.add(m.module, card.geometry, x, 0, MODULE_Z, { y: Math.PI / 2 });

    for (const side of [-1, 1] as const) {
      const face = x + side * 0.0625;
      for (let i = 0; i < 8; i++) {
        const z = MODULE_Z - 5.62 + i * 1.5 + (i > 3 ? 0.74 : 0);
        a.box(m.epoxy, face + side * 0.05, 1.32, z, 0.1, 1.42, 1.08, 0.02);
        // The sticker covers these two.
        const covered = index === 0 && side === -1 && (i === 1 || i === 2);
        if (!covered) prints.side(face + side * 0.1015, 2.03, z, 0.96, 0.9, side, lines('rgba(186,186,180,0.62)', ['ASTURIA', 0.13, true], ['AS8G08-32', 0.13], ['26W45', 0.11]));
        for (let j = 0; j < 4; j++) a.box(m.ceramic, face + side * 0.03, 1.02, z - 0.36 + j * 0.24, 0.06, 0.06, 0.13, 0.008).box(m.tin, face + side * 0.031, 1.018, z - 0.41 + j * 0.24, 0.064, 0.064, 0.035).box(m.tin, face + side * 0.031, 1.018, z - 0.31 + j * 0.24, 0.064, 0.064, 0.035);
      }
      a.box(m.epoxy, face + side * 0.04, 1.75, MODULE_Z, 0.08, 0.42, 0.42, 0.015);
      for (let j = 0; j < 6; j++) a.box(m.resistor, face + side * 0.018, 0.88, MODULE_Z - 5.4 + j * 2.1, 0.036, 0.07, 0.42);
      // Contacts of the edge.
      for (let i = 0; i < 128; i++) if (i < 58 || i > 61) a.box(m.gold, face + side * 0.002, 0.42, MODULE_Z - 6.12 + i * 0.0955, 0.006, 0.36, 0.064);
    }
    if (index === 0) {
      prints.side(x - 0.0625 - 0.1025, 2.02, MODULE_Z - 3.37, 3.1, 1.0, -1, (context, width, height) => {
        context.fillStyle = 'rgba(236,236,230,0.96)';
        context.fillRect(0, 0, width, height);
        context.fillStyle = '#17191b';
        context.fillRect(0, 0, 0.72, height);
        context.save();
        lines('#f2f2ee', ['A', 0.5, true])(context, 0.72, height);
        context.translate(0.74, 0);
        lines('#17191b', ['ASTURIA SILICON MEMORY', 0.13, true], ['32-BIT  ·  EDUCATIONAL', 0.12], ['ASM-U32   26W48', 0.11])(context, 1.75, height);
        context.restore();
        const next = random(9);
        for (let i = 0; i < 26; i++) context.fillRect(2.55 + i * 0.018, 0.14, next() > 0.5 ? 0.014 : 0.006, 0.72);
      });
    }
    // Light guide of the status strip.
    a.box(m.black, x, 3.24, MODULE_Z, 0.26, 0.14, length - 0.16, 0.02);
  });
  const group = a.build({ component: 'ram' });
  const marks = prints.build({ component: 'ram' }, 120);
  if (marks) group.add(marks);
  return group;
}

/** Display of 16 × 16 on its own module. */
export function buildDisplay(m: Materials): Group {
  const { x, z } = DISPLAY;
  const a = new Assembly();
  a.plate(m.module, rounded(3.3, 3.3, 0.12), x, 0.1, z, 0.08);
  a.box(m.black, x, 0, z - 1.5, 2.4, 0.1, 0.2).box(m.black, x, 0, z + 1.5, 2.4, 0.1, 0.2);
  a.plate(m.steel, rounded(3.06, 3.06, 0.1, { w: 2.86, d: 2.86, r: 0.04 }), x, 0.17, z, 0.09, 0.015);
  a.box(m.hole, x, 0.17, z, 2.9, 0.05, 2.9);
  for (let i = 0; i < 16; i++) a.cylinder(m.tin, x - 1.2 + i * 0.16, 0.18, z + 1.59, 0.045, 0.03, 0.02, 12);
  for (const [sx, sz] of [[-1, -1], [1, 1]] as const) screw(a, m, x + sx * 1.55, 0.16, z + sz * 1.55, 0.05);
  return a.build({ component: 'devices' });
}

/** Quartz crystal, with a light for each microphase. */
export function buildClock(m: Materials): Group {
  const { x, z } = CLOCK;
  const a = new Assembly();
  const prints = new Prints();
  a.plate(m.steel, rounded(1.14, 0.46, 0.225), x - 0.32, 0.03, z, 0.05, 0.01);
  a.plate(m.steel, rounded(1.04, 0.36, 0.175), x - 0.32, 0.06, z, 0.3, 0.05);
  a.box(m.black, x + 0.62, 0, z, 0.72, 0.06, 0.3, 0.01);
  prints.flat(x - 0.32, 0.3615, z, 0.8, 0.26, lines('rgba(44,46,48,0.8)', ['25.000 A', 0.13, true]));
  const group = a.build({ component: 'clock' });
  const marks = prints.build({ component: 'clock' }, 260);
  if (marks) group.add(marks);
  return group;
}
