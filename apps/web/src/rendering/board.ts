import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { isInstalled, type ComponentId } from '../simulator/components';
import type { Isa } from '../workers/protocol';
import type { Level } from '../simulator/decode';
import type { Snapshot } from '../simulator/session';
import {
  CELL_COUNT,
  cells,
  isInsideCpu,
  shownWhenIsolated,
  type BusId,
  type CellsId,
  type Detail,
  type Pulse,
} from './model';

const COPPER = 0xe0995f;
const BODY = 0x24332e;

const LEVEL_COLOR: Record<Exclude<Level, '1'>, Color> = {
  '0': new Color(0x33584e),
  Z: new Color(0x262f2c),
  X: new Color(0xff5a44),
};
/** Height also tells the levels apart, not only colour. */
const LEVEL_HEIGHT: Record<Level, number> = { Z: 0.15, '0': 0.4, '1': 1, X: 1.6 };

const ON_COLOR: Record<CellsId, number> = {
  'bus.address': 0xe8c268,
  'bus.data': 0x6cc9d6,
  'bus.control': 0xc5a3ee,
  'cpu.pc': 0xe8c268,
  'cpu.ir': 0x6cc9d6,
  'cpu.regs': 0x9fe0b8,
  'cpu.flags': 0xe0995f,
  'cpu.control': 0xc5a3ee,
  clock: 0xf2f0e6,
  ram: 0x6cc9d6,
  'cpu.cache': 0x9fe0b8,
  devices: 0xf2f0e6,
};

interface BoxSpec {
  /** Centre on the board and size: x, z, width, depth, height. */
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Height of the base. */
  y?: number;
}

const FLOOR = 0.1;
const DIE = FLOOR + 0.12;

/** Position of every component. `bus` is the group of the three buses. */
export const LAYOUT: Record<Exclude<ComponentId, 'bus'>, BoxSpec> = {
  cpu: { x: -3.7, z: 0, w: 6, d: 6, h: 0.12, y: FLOOR },
  'cpu.pc': { x: -5.45, z: -2.05, w: 1.8, d: 1.1, h: 0.14, y: DIE },
  'cpu.ir': { x: -5.45, z: -0.6, w: 1.8, d: 1.1, h: 0.14, y: DIE },
  'cpu.control': { x: -5.45, z: 1.4, w: 1.8, d: 1.9, h: 0.14, y: DIE },
  'cpu.regs': { x: -3.35, z: 0, w: 2, d: 4.9, h: 0.14, y: DIE },
  'cpu.alu': { x: -1.6, z: -1.1, w: 1.1, d: 2.4, h: 0.3, y: DIE },
  'cpu.flags': { x: -1.6, z: 0.85, w: 1.1, d: 0.7, h: 0.14, y: DIE },
  'cpu.cache': { x: -1.6, z: 2, w: 1.1, d: 0.9, h: 0.14, y: DIE },
  'bus.address': { x: 1.75, z: -2, w: 4.9, d: 1.5, h: 0.05, y: FLOOR },
  'bus.data': { x: 1.75, z: 0, w: 4.9, d: 1.5, h: 0.05, y: FLOOR },
  'bus.control': { x: 1.75, z: 1.8, w: 4.9, d: 0.6, h: 0.05, y: FLOOR },
  ram: { x: 6, z: 0, w: 3.6, d: 6, h: 0.3, y: FLOOR },
  devices: { x: 1.75, z: 4.2, w: 4.9, d: 2, h: 0.25, y: FLOOR },
  clock: { x: -3.7, z: 4.1, w: 2.4, d: 0.9, h: 0.25, y: FLOOR },
};

/** Columns and rows of each group of cells. In RV32I there are more registers. */
const GRID: Record<CellsId, [columns: number, rows: number]> = {
  'bus.address': [1, 32],
  'bus.data': [1, 32],
  'bus.control': [1, 2],
  'cpu.pc': [8, 4],
  'cpu.ir': [8, 4],
  'cpu.regs': [32, 8],
  'cpu.flags': [4, 1],
  'cpu.control': [1, 5],
  clock: [3, 1],
  ram: [4, 16],
  'cpu.cache': [8, 2],
  devices: [16, 16],
};

interface Part {
  group: Group;
  body: Mesh<BufferGeometry, MeshStandardMaterial>;
  outline: LineSegments;
  cells: InstancedMesh | null;
}

interface MovingPulse {
  mesh: Mesh;
  from: number;
  to: number;
  start: number;
  duration: number;
}

const matrix = new Matrix4();
const position = new Vector3();
const scale = new Vector3();
const rotation = new Quaternion();

/** The scene graph. It needs no browser, so tests can examine it. */
export class Board {
  readonly scene = new Scene();
  readonly parts = new Map<ComponentId, Part>();
  /** Opaque cover of the CPU, shown when the camera is far away. */
  private readonly lid: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly unit = new BoxGeometry(1, 1, 1);
  private readonly shown = new Map<CellsId, string>();
  private readonly pulses = new Map<BusId, MovingPulse>();
  private detail: Detail = 'system';
  private isolated: ComponentId | null = null;
  private cached = false;
  private isa: Isa = 'v1';

  constructor() {
    this.scene.background = new Color(0x0d1412);
    this.scene.add(new HemisphereLight(0xeaf5ef, 0x1a2420, 2.2));
    const sun = new DirectionalLight(0xffffff, 1.8);
    sun.position.set(-6, 12, 8);
    this.scene.add(sun);

    for (const [id, box] of Object.entries(LAYOUT) as [ComponentId, BoxSpec][]) {
      this.addPart(id, box);
    }
    this.addBusGroup();
    this.addDecoration();

    const { x, z, w, d } = LAYOUT.cpu;
    this.lid = new Mesh(this.unit, new MeshStandardMaterial({ color: 0x9aa8a2, metalness: 0.55, roughness: 0.5 }));
    this.lid.scale.set(w * 0.86, 0.35, d * 0.86);
    this.lid.position.set(x, DIE + 0.175, z);
    this.lid.userData.component = 'cpu';
    this.scene.add(this.lid);
    this.setDetail('system');
  }

  /** Objects that respond to the pointer. */
  pickable(): Object3D[] {
    const bodies = [...this.parts.values()].filter(({ group }) => group.visible).map(({ body }) => body);
    return this.lid.visible ? [...bodies, this.lid] : bodies;
  }

  setDetail(detail: Detail): void {
    this.detail = detail;
    this.updateVisibility();
  }

  setIsolated(isolated: ComponentId | null): void {
    this.isolated = isolated;
    this.updateVisibility();
  }

  /** Whether the inside of the CPU is exposed. */
  get isOpen(): boolean {
    return !this.lid.visible;
  }

  isVisible(id: ComponentId): boolean {
    return this.parts.get(id)?.group.visible ?? false;
  }

  select(selected: ComponentId): void {
    for (const [id, { outline }] of this.parts) outline.visible = id === selected;
  }

  update(snapshot: Snapshot): void {
    const state = cells(snapshot);
    const cached = snapshot.caches !== null;
    if (this.cached !== cached || this.isa !== snapshot.machine.isa) {
      this.cached = cached;
      this.isa = snapshot.machine.isa;
      this.updateVisibility();
    }
    for (const id of Object.keys(state) as CellsId[]) this.showCells(id, state[id]);
    for (const [id, { body }] of this.parts) {
      body.material.emissive.setHex(snapshot.active.has(id) ? COPPER : 0);
    }
    const cpuActive = [...snapshot.active].some(isInsideCpu);
    this.lid.material.emissive.setHex(cpuActive ? COPPER : 0);
  }

  /** Shows a machine without state. */
  clear(): void {
    this.clearPulses();
    for (const [id, { body, cells: mesh }] of this.parts) {
      body.material.emissive.setHex(0);
      if (mesh) this.showCells(id as CellsId, Array<Level>(mesh.count).fill('Z'));
    }
    this.lid.material.emissive.setHex(0);
  }

  startPulse({ bus, from }: Pulse, now: number, duration: number): void {
    this.removePulse(bus);
    const { x, z, w, d } = LAYOUT[bus];
    const mesh = new Mesh(this.unit, new MeshBasicMaterial({ color: ON_COLOR[bus], transparent: true, opacity: 0.55 }));
    mesh.scale.set(0.35, 0.3, d);
    const [cpu, ram] = [x - w / 2, x + w / 2];
    mesh.position.set(from === 'cpu' ? cpu : ram, FLOOR + 0.25, z);
    this.pulses.set(bus, {
      mesh,
      from: from === 'cpu' ? cpu : ram,
      to: from === 'cpu' ? ram : cpu,
      start: now,
      duration,
    });
    mesh.visible = this.isVisible(bus);
    this.scene.add(mesh);
  }

  /** Moves the pulses; returns whether any is still in progress. */
  animate(now: number): boolean {
    for (const [bus, { mesh, from, to, start, duration }] of this.pulses) {
      const progress = (now - start) / duration;
      if (progress >= 1) this.removePulse(bus);
      else mesh.position.x = from + (to - from) * Math.max(0, progress);
    }
    return this.pulses.size > 0;
  }

  clearPulses(): void {
    for (const bus of this.pulses.keys()) this.removePulse(bus);
  }

  dispose(): void {
    this.clearPulses();
    const resources = new Set<BufferGeometry | Material>();
    this.scene.traverse((object) => {
      if (object instanceof InstancedMesh) object.dispose();
      if (object instanceof Mesh || object instanceof LineSegments) {
        resources.add(object.geometry as BufferGeometry);
        resources.add(object.material as Material);
      }
    });
    for (const resource of resources) resource.dispose();
    this.scene.clear();
  }

  private removePulse(bus: BusId): void {
    const pulse = this.pulses.get(bus);
    if (!pulse) return;
    this.scene.remove(pulse.mesh);
    (pulse.mesh.material as Material).dispose();
    this.pulses.delete(bus);
  }

  private updateVisibility(): void {
    const inside = this.detail === 'cpu' || (this.isolated !== null && isInsideCpu(this.isolated));
    for (const [id, { group }] of this.parts) {
      const allowed = this.isolated === null || shownWhenIsolated(id, this.isolated);
      const installed = isInstalled(id, this.isa, this.cached);
      group.visible = allowed && installed && (inside || !isInsideCpu(id));
    }
    this.lid.visible = !inside && this.isVisible('cpu');
    for (const [bus, { mesh }] of this.pulses) mesh.visible = this.isVisible(bus);
  }

  private addPart(id: ComponentId, { x, z, w, d, h, y = 0 }: BoxSpec): void {
    const group = new Group();
    const body = new Mesh<BufferGeometry, MeshStandardMaterial>(
      this.unit,
      new MeshStandardMaterial({ color: BODY, roughness: 0.8, emissiveIntensity: 0.45 }),
    );
    body.scale.set(w, h, d);
    body.position.set(x, y + h / 2, z);
    body.userData.component = id;
    group.add(body);
    group.add(this.outline(body, id));

    let instanced: InstancedMesh | null = null;
    if (id in CELL_COUNT) {
      instanced = this.createCells(id, CELL_COUNT[id as CellsId]);
      group.add(instanced);
    }
    this.parts.set(id, { group, body, outline: group.children[1] as LineSegments, cells: instanced });
    this.scene.add(group);
    if (instanced) {
      this.showCells(id as CellsId, Array<Level>(instanced.count).fill('Z'));
    }
  }

  private createCells(id: ComponentId, count: number): InstancedMesh {
    const mesh = new InstancedMesh(this.unit, new MeshBasicMaterial(), count);
    mesh.userData.component = id;
    // Instances move within the body, which is always in the same place.
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The cells of a part, replaced if there are not as many as needed. */
  private cellsOf(id: CellsId, count: number): InstancedMesh {
    const part = this.parts.get(id)!;
    const current = part.cells!;
    if (current.count === count) return current;
    const mesh = this.createCells(id, count);
    part.group.remove(current);
    (current.material as Material).dispose();
    current.dispose();
    part.group.add(mesh);
    part.cells = mesh;
    return mesh;
  }

  private outline(body: Mesh, id: ComponentId): LineSegments {
    const outline = new LineSegments(new EdgesGeometry(this.unit), new LineBasicMaterial({ color: 0xffffff }));
    outline.scale.copy(body.scale).addScalar(0.08);
    outline.position.copy(body.position);
    outline.userData.component = id;
    outline.visible = false;
    return outline;
  }

  /** An invisible body around the three buses, for selection and framing. */
  private addBusGroup(): void {
    this.addPart('bus', { x: 1.75, z: 0, w: 4.9, d: 5.6, h: 0.02, y: FLOOR - 0.01 });
  }

  /** Parts without a counterpart in the simulation. */
  private addDecoration(): void {
    const decoration = new Group();
    decoration.userData.decorative = true;
    const board = new Mesh(this.unit, new MeshStandardMaterial({ color: 0x12362b, roughness: 0.9 }));
    board.scale.set(17, 0.2, 11);
    board.position.set(0.3, 0, 0);
    decoration.add(board);

    const cylinder = new CylinderGeometry(0.22, 0.22, 0.55, 16);
    const capacitors = new InstancedMesh(
      cylinder,
      new MeshStandardMaterial({ color: 0x55645e, metalness: 0.4, roughness: 0.5 }),
      8,
    );
    for (let i = 0; i < 8; i++) {
      matrix.makeTranslation(-0.5 + i * 0.65, 0.35, -4.4);
      capacitors.setMatrixAt(i, matrix);
    }
    decoration.add(capacitors);

    const connector = new Mesh(this.unit, new MeshStandardMaterial({ color: 0x3a4541, roughness: 0.7 }));
    connector.scale.set(1.8, 0.6, 0.7);
    connector.position.set(6.8, 0.4, 4.4);
    decoration.add(connector);
    decoration.traverse((object) => {
      object.userData.decorative = true;
    });
    this.scene.add(decoration);
  }

  private showCells(id: CellsId, state: Level[]): void {
    const key = state.join('');
    if (this.shown.get(id) === key) return;
    this.shown.set(id, key);
    const mesh = this.cellsOf(id, state.length);
    const { x, z, w, d, h, y = 0 } = LAYOUT[id];
    const [columns] = GRID[id];
    const rows = state.length / columns;
    const isBus = id.startsWith('bus.');
    const [cellW, cellD] = [(w * (isBus ? 1 : 0.86)) / columns, (d * 0.86) / rows];
    const height = isBus ? 0.12 : 0.16;
    const on = new Color(ON_COLOR[id]);
    state.forEach((item, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const tall = height * LEVEL_HEIGHT[item];
      position.set(
        x + (column - (columns - 1) / 2) * cellW,
        y + h + tall / 2,
        z + (row - (rows - 1) / 2) * cellD,
      );
      scale.set(cellW * (isBus ? 1 : 0.8), tall, cellD * (isBus ? 0.55 : 0.75));
      mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
      mesh.setColorAt(index, item === '1' ? on : LEVEL_COLOR[item]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
