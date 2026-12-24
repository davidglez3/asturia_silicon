/** Functional view of the computer: blocks and connections, not silicon. */
import {
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Path } from '../simulator/activity';
import type { ComponentId } from '../simulator/components';
import { SIGNAL } from './materials';

export interface BoxSpec {
  /** Centre on the board and size: x, z, width, depth, height. */
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Height of the base. */
  y?: number;
  /** Height of what stands on it, if it is more than its own. */
  top?: number;
}

const block = (x: number, z: number, w: number, d: number, h = 0.42): BoxSpec => ({ x, z, w, d, h, y: 0.3 });

export const PLAN: Record<Exclude<ComponentId, 'bus'>, BoxSpec> = {
  cpu: { x: -4.1, z: 0.1, w: 18.4, d: 14.6, h: 0.3, y: 0 },
  'cpu.pc': block(-10.2, -4.9, 4.6, 2.2),
  'cpu.ir': block(-10.2, -1.3, 4.6, 2.2),
  'cpu.control': block(-10.2, 3.4, 4.6, 4.8),
  'cpu.regs': block(-3.6, -0.3, 5.4, 11.2),
  'cpu.alu': block(2.3, -2.1, 3.0, 4.4, 0.6),
  'cpu.flags': block(2.3, 2.2, 3.2, 1.5),
  'cpu.cache': block(2.3, 5, 3.2, 2.2),
  'bus.address': { x: 7.6, z: -4.4, w: 4.9, d: 2.6, h: 0.05, y: 0.02 },
  'bus.data': { x: 7.6, z: -0.6, w: 4.9, d: 2.6, h: 0.05, y: 0.02 },
  'bus.control': { x: 7.6, z: 2.4, w: 4.9, d: 0.7, h: 0.05, y: 0.02 },
  ram: { x: 12.6, z: -1.9, w: 5.2, d: 10.4, h: 0.7, y: 0 },
  devices: { x: 12.6, z: 5.7, w: 5.2, d: 3.8, h: 0.7, y: 0 },
  clock: { x: -10.2, z: 8.9, w: 4.6, d: 1.4, h: 0.5, y: 0 },
};

/** Paths of the connections inside the CPU. The engine says which are used. */
const PATHS: Record<Path, { colour: number; paths: [number, number][][] }> = {
  'pc-address': { colour: SIGNAL.address, paths: [[[-7.9, -5.4], [-7.1, -5.4], [-7.1, -6.5], [4.6, -6.5], [4.6, -4.4], [5.1, -4.4]]] },
  'data-ir': { colour: SIGNAL.data, paths: [[[5.1, -0.4], [4.6, -0.4], [4.6, 6.7], [-6.7, 6.7], [-6.7, -1.7], [-7.8, -1.7]]] },
  'data-cache': { colour: SIGNAL.data, paths: [[[5.1, 0], [4.6, 0], [4.6, 4.7], [4, 4.7]]] },
  'cache-ir': { colour: SIGNAL.data, paths: [[[0.7, 5.3], [-0.4, 5.3], [-0.4, 6.35], [-7.1, 6.35], [-7.1, -0.9], [-7.8, -0.9]]] },
  'ir-control': { colour: SIGNAL.control, paths: [[[-10.2, -0.2], [-10.2, 0.9]]] },
  'registers-alu': { colour: SIGNAL.value, paths: [[[-0.9, -3.5], [0.7, -3.5]], [[-0.9, -0.8], [0.7, -0.8]]] },
  'alu-flags': { colour: SIGNAL.active, paths: [[[2.3, 0.1], [2.3, 1.35]]] },
  'alu-latch': { colour: SIGNAL.value, paths: [[[2.9, -3.5], [2.9, -4.85]]] },
  'latch-alu': { colour: SIGNAL.active, paths: [[[1.4, -4.9], [1.4, -4.1]]] },
  'latch-registers': { colour: SIGNAL.value, paths: [[[1.1, -5.4], [-0.85, -5.4]]] },
  'latch-address': { colour: SIGNAL.address, paths: [[[3.5, -5.65], [4.36, -5.65], [4.36, -3.75], [5.1, -3.75]]] },
  'data-latch': { colour: SIGNAL.data, paths: [[[5.1, -1.2], [4.16, -1.2]]] },
  'load-latch': { colour: SIGNAL.data, paths: [[[4.07, -1.02], [4.07, -5.2], [3.55, -5.2]]] },
  'registers-data': { colour: SIGNAL.data, paths: [[[-0.9, 3.64], [4.3, 3.64], [4.3, -0.8], [5.1, -0.8]]] },
  'cache-latch': { colour: SIGNAL.data, paths: [[[3.95, 4.3], [4.07, 4.3], [4.07, -1.0]]] },
};

/** Where results and loaded words wait before Writeback. */
export const LATCH: BoxSpec = block(2.3, -5.4, 2.4, 0.9, 0.3);

const WIDTH = 0.16;

/** Flat track with round corners and an arrow at the end. */
function track(path: [number, number][]): Shape {
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  path.forEach(([x, z], i) => {
    const [px, pz] = path[i - 1] ?? path[i]!;
    const [nx, nz] = path[i + 1] ?? path[i]!;
    const [ax, az] = [Math.sign(x - px), Math.sign(z - pz)];
    const [bx, bz] = [Math.sign(nx - x), Math.sign(nz - z)];
    const [ox, oz] = [-(i ? az : bz) - (path[i + 1] && i ? bz : 0), (i ? ax : bx) + (path[i + 1] && i ? bx : 0)];
    const k = Math.hypot(ox, oz) > 1.9 ? 0.5 : 1;
    left.push([x + ox * WIDTH * 0.5 * k, z + oz * WIDTH * 0.5 * k]);
    right.push([x - ox * WIDTH * 0.5 * k, z - oz * WIDTH * 0.5 * k]);
  });
  const [ex, ez] = path.at(-1)!;
  const [sx, sz] = path.at(-2)!;
  const [dx, dz] = [Math.sign(ex - sx), Math.sign(ez - sz)];
  // Seen from above, the depth of the scene is the negative of the height.
  const shape = new Shape();
  const back = 0.34;
  const cut = ([x, z]: [number, number], i: number): [number, number] => (i === path.length - 1 ? [x - dx * back, z - dz * back] : [x, z]);
  left.map(cut).forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
  shape.lineTo(ex - dx * back - dz * 0.21, -(ez - dz * back + dx * 0.21));
  shape.lineTo(ex, -ez);
  shape.lineTo(ex - dx * back + dz * 0.21, -(ez - dz * back - dx * 0.21));
  right.map(cut).reverse().forEach(([x, z]) => shape.lineTo(x, -z));
  shape.closePath();
  return shape;
}

export interface Plan {
  group: Group;
  wires: Map<Path, Mesh<BufferGeometry, MeshStandardMaterial>[]>;
}

/** Table and connections of the functional view. */
export function buildPlan(): Plan {
  const group = new Group();
  const wires: Plan['wires'] = new Map();
  for (const [wire, { colour, paths }] of Object.entries(PATHS) as [Path, (typeof PATHS)[Path]][]) {
    wires.set(
      wire,
      paths.map((path) => {
        const geometry = new ExtrudeGeometry(track(path), { depth: 0.07, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
        const mesh = new Mesh(geometry.rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x65717d, roughness: 0.5, metalness: 0.4, emissive: 0 }));
        mesh.position.y = 0.33;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData = { decorative: true, colour };
        group.add(mesh);
        return mesh;
      }),
    );
  }
  const latch = new Mesh(planGeometry('cpu.flags', LATCH), planMaterial('cpu.flags'));
  latch.position.set(LATCH.x, LATCH.y! + LATCH.h / 2, LATCH.z);
  latch.castShadow = latch.receiveShadow = true;
  latch.userData.decorative = true;
  group.add(latch);
  const table = new Mesh(new PlaneGeometry(90, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x14181d, roughness: 0.8 }));
  table.position.y = -0.004;
  table.receiveShadow = true;
  table.userData.decorative = true;
  group.add(table);
  return { group, wires };
}

/** Shape of each block. The arithmetic unit keeps its usual symbol. */
export function planGeometry(id: ComponentId, { w, h, d }: BoxSpec): BufferGeometry {
  if (id !== 'cpu.alu') return new RoundedBoxGeometry(w, h, d, 3, Math.min(0.14, h * 0.4));
  const [x, z] = [w / 2, d / 2];
  const shape = new Shape();
  shape.moveTo(-x, z).lineTo(x, z * 0.52).lineTo(x, -z * 0.52).lineTo(-x, -z).lineTo(-x, -z * 0.24).lineTo(-x + 0.62, 0).lineTo(-x, z * 0.24).closePath();
  const bevel = 0.06;
  return new ExtrudeGeometry(shape, { depth: h - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 3 })
    .rotateX(-Math.PI / 2)
    .translate(0, -h / 2 + bevel, 0);
}

export const planMaterial = (id: ComponentId) =>
  new MeshPhysicalMaterial(
    id === 'cpu'
      ? { color: 0x1f262d, roughness: 0.6, emissiveIntensity: 0.1 }
      : { color: 0x3b4651, roughness: 0.42, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.25, emissiveIntensity: 0.14 },
  );
