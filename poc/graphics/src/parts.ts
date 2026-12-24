/** Parts of a computer, in cm. X goes to the front of the case, Y up and Z to
 * the open side. The board hangs from the tray, with its connectors at -X. */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, MeshPhysicalMaterial, MeshStandardMaterial, Path, Shape, TubeGeometry, Vector3, type Material } from 'three';
import { Assembly, rounded } from '../../../apps/web/src/rendering/assembly';
import { withGrain, type Materials } from '../../../apps/web/src/rendering/materials';
import { lines, Prints } from '../../../apps/web/src/rendering/prints';
import type { PartId } from './catalog';

/** Where the centre of the micro-ATX board hangs. */
export const BOARD_AT = { x: 3.7, y: -3.7 };

/** Inside of the case. */
const BOX = { x0: -8.9, x1: 29, y0: -25, y1: 13, z0: -3, z1: 16.4 };
const TRAY = -1.2;
const SLOT_Y = BOARD_AT.y - 6.4;

export function ownMaterials() {
  const painted = { scale: [40, 40, 40] as [number, number, number], rough: 0.12, tone: 0.08, bump: 0.0016 };
  return {
    paint: withGrain(new MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.55, metalness: 0.35 }), painted),
    shroud: withGrain(new MeshStandardMaterial({ color: 0x24272b, roughness: 0.46 }), painted),
    trim: withGrain(new MeshStandardMaterial({ color: 0x6d747b, roughness: 0.36, metalness: 0.9 }), painted),
    blade: new MeshStandardMaterial({ color: 0x33383d, roughness: 0.42, side: DoubleSide }),
    cable: new MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.62 }),
    rubber: new MeshStandardMaterial({ color: 0x0f1011, roughness: 0.85 }),
    glass: new MeshPhysicalMaterial({ color: 0x9fb0b8, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.05, envMapIntensity: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.03, depthWrite: false }),
  };
}
export type Own = ReturnType<typeof ownMaterials>;

/** Seven twisted blades around a hub, as one geometry. */
function blades(count: number, inner: number, outer: number, depth: number, detail: number): BufferGeometry {
  const [along, across] = detail > 0 ? [14, 10] : [5, 4];
  const [position, index]: [number[], number[]] = [[], []];
  for (let b = 0; b < count; b++) {
    const start = position.length / 3;
    for (let i = 0; i <= along; i++) {
      const t = i / along;
      const r = inner + (outer - inner) * t;
      // Flatter and swept towards the tip.
      const [span, rise, sweep] = [0.86 - 0.16 * t, depth * (1 - 0.35 * t), 0.5 * t * t];
      for (let j = 0; j <= across; j++) {
        const u = j / across;
        const angle = (b / count) * 2 * Math.PI + sweep + (u - 0.5) * span;
        position.push(r * Math.cos(angle), rise * (u - 0.5) + 0.12 * depth * Math.sin(u * Math.PI), r * Math.sin(angle));
      }
    }
    for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
      const a = start + i * (across + 1) + j;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  return geometry;
}

/** Fan lying on its side, blowing along Y. */
function fan(o: Own, size: number, depth: number, detail: number, framed = true): Group {
  const a = new Assembly();
  const r = size * 0.475;
  if (framed) {
    const hole = { w: 2 * r + 0.1, d: 2 * r + 0.1, r: r + 0.05 };
    for (const y of [0, depth - 0.35]) a.plate(o.shroud, rounded(size, size, size * 0.06, hole), 0, y, 0, 0.35, 0.04);
    a.plate(o.shroud, rounded(2 * r + 0.5, 2 * r + 0.5, r + 0.25, hole), 0, 0.3, 0, depth - 0.6);
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) a.cylinder(o.rubber, x * size * 0.44, -0.03, z * size * 0.44, 0.32, depth + 0.06);
    for (let i = 0; i < 4; i++) a.add(o.shroud, new CylinderGeometry(0.16, 0.16, r - 0.6, 8), Math.cos(i * 1.5708 + 0.5) * r * 0.55, 0.16, Math.sin(i * 1.5708 + 0.5) * r * 0.55, { y: -(i * 1.5708 + 0.5), z: Math.PI / 2 });
  }
  a.cylinder(o.shroud, 0, 0.12, 0, r * 0.36, depth - 0.3, r * 0.34, 40);
  a.cylinder(o.trim, 0, depth - 0.18, 0, r * 0.24, 0.012, r * 0.24, 40);
  a.add(o.blade, blades(framed ? 7 : 11, r * 0.34, r * 0.97, depth * 0.8, detail), 0, depth * 0.52, 0);
  return a.build({});
}

const turned = (group: Group, x: number, y: number, z: number, rx = 0, rz = 0): Group => {
  group.position.set(x, y, z);
  group.rotation.set(rx, 0, rz);
  return group;
};

function buildCase(m: Materials, o: Own): Group {
  const a = new Assembly();
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  // Tray with the openings for the cables, seen from the front.
  const tray = new Shape().moveTo(x0, y0).lineTo(x1, y0).lineTo(x1, y1).lineTo(x0, y1).closePath();
  const holes: [number, number, number, number][] = [[16.5, -5, 1.8, 11], [-6.4, 9.6, 5, 1.5], [17.2, -14.5, 6, 1.8], [-1, -4, 9, 7]];
  for (const [x, y, hw, hh] of holes) {
    const hole = new Path();
    hole.moveTo(x, y).lineTo(x + hw, y).lineTo(x + hw, y + hh).lineTo(x, y + hh).closePath();
    tray.holes.push(hole);
  }
  a.add(o.paint, new ExtrudeGeometry(tray, { depth: 0.12, bevelEnabled: false }), 0, 0, TRAY - 0.12);
  for (const [x, y, hw, hh] of holes.slice(0, 3)) {
    a.box(o.rubber, x + hw / 2, y, TRAY - 0.05, hw + 0.4, hh, 0.2, 0.05);
    for (let i = 1; i < 6; i++) hh > hw ? a.box(o.paint, x + hw / 2, y + (i * hh) / 6, TRAY + 0.05, hw, 0.05, 0.03) : a.box(o.paint, x + (i * hw) / 6, y, TRAY + 0.05, 0.05, hh, 0.03);
  }
  a.box(o.paint, cx, y0 - 0.15, cz, w + 0.4, 0.15, d + 0.2, 0.03).box(o.paint, cx, y1, cz, w + 0.4, 0.15, d + 0.2, 0.03);
  a.box(o.paint, cx, y0, z0 - 0.06, w, h, 0.12);
  // Rear sheet. Seen from outside: across is -Z.
  const back = new Shape().moveTo(-z1, y0).lineTo(-z0, y0).lineTo(-z0, y1).lineTo(-z1, y1).closePath();
  const rect = (u0: number, v0: number, u1: number, v1: number) => { const p = new Path(); p.moveTo(u0, v0).lineTo(u1, v0).lineTo(u1, v1).lineTo(u0, v1).closePath(); back.holes.push(p); };
  rect(-3.4, -6.7, 0, 7.6);
  rect(-11.6, SLOT_Y - 4.6, -0.4, SLOT_Y);
  rect(-14.6, -24.3, -0.4, -16.2);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const [u, v] = [-10 + (i - 4) * 1.22 + (j % 2 ? 0.6 : 0), 6.6 + (j - 4) * 1.1];
    if (Math.hypot(u + 10, v - 6.6) > 5.3) continue;
    const p = new Path();
    p.absarc(u, v, 0.5, 0, 2 * Math.PI, false);
    back.holes.push(p);
  }
  a.add(o.paint, new ExtrudeGeometry(back, { depth: 0.12, bevelEnabled: false, curveSegments: 5 }), x0 - 0.12, 0, 0, { y: Math.PI / 2 });
  // Front: a frame and a fine grille.
  a.box(o.paint, x1 + 0.1, y0, z0 + 0.5, 0.4, h, 1, 0.04).box(o.paint, x1 + 0.1, y0, z1 - 0.5, 0.4, h, 1, 0.04).box(o.paint, x1 + 0.1, y0, cz, 0.4, 1, d).box(o.paint, x1 + 0.1, y1 - 1, cz, 0.4, 1, d);
  for (let i = 0; i < 46; i++) a.box(o.trim, x1 + 0.35, y0 + 0.4 + i * ((h - 0.8) / 45), cz, 0.12, 0.3, d - 0.2, 0.03);
  for (const x of [x0 + 3, x1 - 3]) for (const z of [z0 + 2.5, z1 - 2.5]) a.cylinder(o.rubber, x, y0 - 1.6, z, 1.3, 1.5, 1.6, 32).cylinder(o.trim, x, y0 - 0.5, z, 1.65, 0.2, 1.65, 32);
  // Button and front connectors, on top.
  a.cylinder(o.trim, x1 - 2, y1 + 0.13, 2, 0.75, 0.12, 0.7, 40);
  for (const z of [5, 7]) a.box(m.hole, x1 - 2, y1 + 0.148, z, 0.55, 0.01, 1.3).box(m.blue, x1 - 2.05, y1 + 0.15, z, 0.18, 0.02, 1.1);
  return a.build({});
}

function buildGlass(m: Materials, o: Own): Group {
  const a = new Assembly();
  const { x0, x1, y0, y1, z1 } = BOX;
  a.box(o.glass, (x0 + x1) / 2, y0 + 0.2, z1 + 0.3, x1 - x0 - 0.2, y1 - y0 - 0.4, 0.4, 0.08);
  for (const x of [x0 + 1.2, x1 - 1.2]) for (const y of [y0 + 1.4, y1 - 1.4]) a.add(m.steel, new CylinderGeometry(0.55, 0.6, 0.5, 32), x, y, z1 + 0.72, { x: Math.PI / 2 });
  return a.build({}, false);
}

function buildCooler(m: Materials, o: Own, detail: number): Group {
  const a = new Assembly();
  const prints = new Prints();
  const [cx, cy] = [BOARD_AT.x - 0.24, BOARD_AT.y + 3.3];
  a.box(m.nickel, cx, cy - 2, 1.15, 4, 4, 0.7, 0.06);
  // Pipes: up from the base and into the fins.
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
    const y = cy + (i - 2) * 0.72;
    const wide = cy + side * (2.6 + (i % 2) * 1.5) ;
    const x = cx + (i - 2) * 0.85;
    const path = new CatmullRomCurve3([new Vector3(x, y, 1.2), new Vector3(x, y + side * 1.2, 1.35), new Vector3(x, wide - side * 0.3, 2.3), new Vector3(x, wide, 3.6), new Vector3(x, wide, 14.7)], false, 'catmullrom', 0.2);
    a.add(m.nickel, new TubeGeometry(path, detail ? 48 : 16, 0.3, detail ? 14 : 7), 0, 0, 0);
  }
  const fins = detail ? 48 : 14;
  for (let i = 0; i < fins; i++) a.box(m.aluminium, cx, cy - 6, 4.1 + (i * 10.2) / fins, 5, 12, 0.05);
  a.box(o.shroud, cx, cy - 6.05, 14.35, 5.1, 12.1, 0.3, 0.06);
  const group = a.build({});
  const blower = turned(fan(o, 12, 2.5, detail), cx + 2.65, cy, 9.2, 0, -Math.PI / 2);
  group.add(blower);
  prints.flat(0, 0, 0, 7, 2.2, lines('rgba(220,222,222,0.85)', ['AsturIA', 1.3, true], ['TOWER 120', 0.45]), 0);
  const mark = prints.build({}, 60);
  if (mark) { mark.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY'); mark.position.set(cx, cy, 14.67); group.add(mark); }
  return group;
}

function buildGpu(m: Materials, o: Own, detail: number): Group {
  const a = new Assembly();
  const y = SLOT_Y;
  const [x0, x1] = [-8.6, 16.4];
  const cx = (x0 + x1) / 2;
  a.box(m.module, cx, y - 0.08, 6.1, x1 - x0, 0.16, 10.4);
  // Edge connector, inside the slot.
  for (let i = 0; i < 80; i++) a.box(m.gold, BOARD_AT.x - 7.9 + i * 0.1 + (i > 9 ? 0.24 : 0), y - 0.09, 0.75, 0.07, 0.18, 0.6);
  // Backplate with openings through which the air goes.
  const plate = rounded(x1 - x0 - 0.2, 10.4, 0.4);
  for (let i = 0; i < 9; i++) { const p = new Path(); const u = 6 + i * 0.62; p.moveTo(u, -3.4).lineTo(u + 0.3, -3.4).lineTo(u + 0.3, 3.4).lineTo(u, 3.4).closePath(); plate.holes.push(p); }
  a.plate(o.trim, plate, cx, y + 0.18, 6.1, 0.16, 0.04);
  for (const [x, z] of [[-6, 2], [-6, 10], [0, 2], [0, 10], [5, 10], [14.8, 1.8]] as const) a.cylinder(m.steel, x, y + 0.33, z, 0.22, 0.06, 0.2, 20);
  // Fins between the board and the shroud, visible from the side.
  const fins = detail ? 120 : 30;
  for (let i = 0; i < fins; i++) a.box(m.aluminium, x0 + 0.8 + (i * (x1 - x0 - 1.4)) / fins, y - 3.4, 6.1, 0.05, 3.1, 10.6);
  for (const z of [3, 5, 7.4, 9.4]) a.add(m.nickel, new CylinderGeometry(0.3, 0.3, x1 - x0 - 1, 16), cx, y - 1.6, z, { z: Math.PI / 2 });
  // Shroud with three round openings, below.
  const cover = rounded(x1 - x0, 11.6, 0.7);
  const middles = [-8.1, 0, 8.1];
  for (const u of middles) { const p = new Path(); p.absarc(u, 0, 3.95, 0, 2 * Math.PI, false); cover.holes.push(p); }
  a.plate(o.shroud, cover, cx, y - 4.6, 6.1, 1.0, 0.12);
  for (const x of [x0 + 0.5, cx - 4.05, cx + 4.05, x1 - 0.5]) a.box(o.shroud, x, y - 3.7, 11.6, 1.5, 3.3, 0.5, 0.12);
  a.box(o.trim, cx, y - 1.0, 11.78, 8.4, 0.75, 0.2, 0.06);
  // Bracket with its video connectors.
  a.box(m.steel, x0 - 0.3, y - 4.4, 5.9, 0.1, 4.7, 11.4, 0.02);
  for (let i = 0; i < 4; i++) a.box(m.hole, x0 - 0.36, y - 1.5, 2.2 + i * 2.1, 0.03, 0.55, 1.5);
  // Power connector.
  a.box(m.black, 7.4, y - 0.95, 11.2, 3.5, 0.85, 1.1, 0.05);
  const group = a.build({});
  for (const u of middles) group.add(turned(fan(o, 8.2, 1.1, detail, false), cx + u, y - 3.6, 6.1, Math.PI));
  const prints = new Prints();
  prints.flat(cx - 5.4, y + 0.345, 6.1, 8, 2.4, lines('rgba(28,30,33,0.8)', ['AsturIA', 1.5, true], ['GRAPHICS', 0.45]));
  const mark = prints.build({}, 80);
  if (mark) group.add(mark);
  return group;
}

function buildPsu(m: Materials, o: Own): Group {
  const a = new Assembly();
  const [x0, y0] = [-8.7, -24.8];
  a.box(o.paint, x0 + 7, y0, 7.5, 14, 8.6, 15, 0.12);
  a.box(m.hole, x0 - 0.01, y0 + 0.8, 7.5, 0.03, 7, 13.4);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) a.box(o.paint, x0 - 0.03, y0 + 0.75 + j, 1.4 + i * 0.86 + (j % 2) * 0.3, 0.05, 0.12, 0.8);
  a.box(m.black, x0 - 0.05, y0 + 2.6, 13.2, 0.2, 2.2, 2.9, 0.08).box(m.black, x0 - 0.05, y0 + 5.6, 13.2, 0.2, 1.6, 2.2, 0.08);
  // Sockets of the removable cables.
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) a.box(m.black, x0 + 14.06, y0 + 1.6 + j * 3, 2.4 + i * 3.2, 0.24, 1.3, 2.4, 0.05).box(m.hole, x0 + 14.18, y0 + 1.75 + j * 3, 2.4 + i * 3.2, 0.02, 1.0, 2.1);
  const group = a.build({});
  const prints = new Prints();
  prints.flat(0, 0, 0, 10.6, 5.6, (context, width, height) => {
    context.fillStyle = '#dcdcd6';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#1b1d20';
    context.fillRect(0, 0, 3.4, height);
    context.save();
    context.translate(3.5, 0);
    lines('#1b1d20', ['AC 100-240 V   10 A   50/60 Hz', 0.42], ['+12 V 54 A   +5 V 20 A   +3.3 V 20 A', 0.36, true], ['MAX 650 W', 0.6, true])(context, 7, height);
    context.restore();
    lines('#f0f0ea', ['650', 1.3, true], ['WATTS', 0.5])(context, 3.4, height);
  });
  const mark = prints.build({}, 80);
  if (mark) { mark.rotation.x = Math.PI / 2; mark.position.set(x0 + 7, y0 + 4.3, 15.012); group.add(mark); }
  return group;
}

function buildFans(o: Own, detail: number): Group {
  const group = new Group();
  for (const y of [6.3, -6, -18.3]) group.add(turned(fan(o, 12, 2.5, detail), 28.6, y, 7, 0, Math.PI / 2));
  const rear = turned(fan(o, 12, 2.5, detail), -6.2, 6.6, 10, 0, Math.PI / 2);
  // It leaves through the back, not with the others.
  rear.name = 'rear';
  group.add(rear);
  return group;
}

function buildSsd(m: Materials, o: Own): Group {
  const a = new Assembly();
  a.box(o.trim, 22, 1, TRAY + 0.42, 7, 10, 0.7, 0.12);
  a.box(m.black, 21, 0.94, TRAY + 0.42, 4.2, 0.2, 0.5, 0.02);
  const group = a.build({});
  const prints = new Prints();
  prints.flat(0, 0, 0, 5.6, 7, lines('rgba(28,30,33,0.85)', ['AsturIA', 1.2, true], ['SSD  1 TB', 0.6], ['SATA 6 Gb/s', 0.4]));
  const mark = prints.build({}, 80);
  if (mark) { mark.rotation.x = Math.PI / 2; mark.position.set(22, 6.2, TRAY + 0.782); group.add(mark); }
  return group;
}

/** Bundles of wires that leave from a connector in ordered rows. */
function buildCables(m: Materials, o: Own, detail: number): Group {
  const a = new Assembly();
  const bundle = (points: [number, number, number][], columns: number, rows: number, across: 'x' | 'y', plug: [number, number, number]) => {
    a.box(m.black, points[0]![0], points[0]![1] - plug[1] / 2, points[0]![2] - 0.2, ...plug, 0.05);
    for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
      const s = (i - (columns - 1) / 2) * 0.42;
      const t = (j - (rows - 1) / 2) * 0.42;
      const path = points.map(([x, y, z], k) => {
        // The second row goes outside in the curve.
        const lift = k === 0 ? 0 : t;
        return across === 'x' ? new Vector3(x + s, y + (k === 0 ? t : 0), z + lift) : new Vector3(x + (k === 0 ? t : 0), y + s, z + lift);
      });
      a.add(o.cable, new TubeGeometry(new CatmullRomCurve3(path, false, 'catmullrom', 0.5), detail ? 28 : 10, 0.17, detail ? 8 : 5), 0, 0, 0);
    }
  };
  bundle([[15.2, -0.1, 1.5], [15.3, -0.1, 3], [16.4, 0, 3.1], [17.3, 0.3, 1.2], [17.4, 0.4, -2]], 12, 2, 'y', [0.95, 5.1, 1.2]);
  bundle([[-3.2, 7.85, 1.5], [-3.2, 8.0, 2.8], [-3.6, 9.2, 2.9], [-4, 10.3, 0.9], [-4.1, 10.4, -2]], 4, 2, 'x', [1.75, 0.95, 1.2]);
  bundle([[7.4, SLOT_Y - 0.5, 12.2], [7.6, SLOT_Y - 0.7, 13.6], [10, SLOT_Y - 2.6, 14.2], [17, -13.2, 8], [20, -13.6, 0], [20.2, -13.6, -2]], 6, 2, 'x', [3.4, 0.8, 1.0]);
  return a.build({});
}

export function buildParts(m: Materials, o: Own, detail = 1): Record<Exclude<PartId, 'board'>, Group> {
  return {
    case: buildCase(m, o), glass: buildGlass(m, o), cooler: buildCooler(m, o, detail), gpu: buildGpu(m, o, detail),
    psu: buildPsu(m, o), fans: buildFans(o, detail), ssd: buildSsd(m, o), cables: buildCables(m, o, detail),
  };
}

export function nameMaterials(...sets: Record<string, Material>[]): void {
  for (const set of sets) for (const [name, material] of Object.entries(set)) material.name = name;
}
