import {
  BoxGeometry,
  Color,
  EdgesGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShadowMaterial,
  ShapeGeometry,
  Texture,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { pathsOf } from '../simulator/activity';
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
import { buildPlan, PLAN, planGeometry, planMaterial, type BoxSpec, type Plan } from './architecture';
import { atOnce, rounded, type Steps } from './assembly';
import { buildDie } from './die';
import {
  buildBoard,
  buildClock,
  buildDisplay,
  buildLaminate,
  buildLid,
  buildMemory,
  buildPackage,
  buildSocket,
  BUSES,
  CLOCK,
  CPU,
  DISPLAY,
  MODULE_TOP,
  MODULE_Z,
  MODULES,
  SUBSTRATE,
} from './hardware';
import { createMaterials, SIGNAL } from './materials';

const LEVEL_COLOR: Record<'Z' | 'X', Color> = {
  Z: new Color(0x1d2524),
  X: new Color(SIGNAL.conflict),
};
/** Copper under the mask. */
const TRACE = new Color(0x171512);
/** Height also tells the levels apart, not only colour. */
const LEVEL_HEIGHT: Record<Level, number> = { Z: 0.15, '0': 0.4, '1': 1, X: 1.6 };

const ON_COLOR: Record<CellsId, number> = {
  'bus.address': SIGNAL.address,
  'bus.data': SIGNAL.data,
  'bus.control': SIGNAL.control,
  'cpu.pc': SIGNAL.address,
  'cpu.ir': SIGNAL.data,
  'cpu.regs': SIGNAL.value,
  'cpu.flags': SIGNAL.active,
  'cpu.control': SIGNAL.control,
  clock: SIGNAL.light,
  ram: SIGNAL.data,
  'cpu.cache': SIGNAL.value,
  devices: SIGNAL.light,
};

const lines = (z: number, d: number): BoxSpec => ({ x: BUSES.x, z: BUSES.z + z, w: 2.9, d, h: 0.004, y: 0 });

type Placed = Exclude<ComponentId, 'bus'>;

/** Position of every component on the board, in cm. Those inside the CPU have
 * no place of their own on it: they belong to the functional view. */
export const LAYOUT: Record<Placed, BoxSpec> = {
  ...PLAN,
  cpu: { ...CPU, w: 5.75, d: 6.6, h: 0.02, y: 0, top: 0.8 },
  'bus.address': lines(-1.4, 1.5),
  'bus.data': lines(0.35, 1.5),
  'bus.control': lines(1.75, 0.5),
  ram: { x: (MODULES[0]! + MODULES[1]!) / 2, z: MODULE_Z, w: 2.62, d: 14.7, h: 0.02, y: 0, top: MODULE_TOP + 0.05 },
  devices: { ...DISPLAY, w: 3.5, d: 3.5, h: 0.02, y: 0, top: 0.3 },
  clock: { ...CLOCK, w: 2.1, d: 0.8, h: 0.02, y: 0, top: 0.4 },
};

/** Where the cells go, if it is not all over the component. */
const CELL_AREA: Partial<Record<CellsId, BoxSpec>> = {
  ram: { x: (MODULES[0]! + MODULES[1]!) / 2, z: MODULE_Z, w: 2 * (MODULES[1]! - MODULES[0]!), d: 15, h: 0, y: MODULE_TOP - 0.05 },
  devices: { ...DISPLAY, w: 3.2, d: 3.2, h: 0, y: 0.222 },
  clock: { x: CLOCK.x + 0.62, z: CLOCK.z, w: 0.66, d: 0.2, h: 0, y: 0.06 },
};

/** The registers leave room for their names. */
const PLAN_CELLS: Partial<Record<CellsId, BoxSpec>> = {
  'cpu.regs': { ...PLAN['cpu.regs'], x: PLAN['cpu.regs'].x + 1.0, w: 3.7 },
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
  // One column for each memory module.
  ram: [2, 32],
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
  /** Real parts, hidden in the functional view. */
  private readonly hardware = new Group();
  private readonly floor = this.addFloor();
  private readonly models = new Map<ComponentId, Group>();
  /** Metal cover of the CPU, shown when the camera is far away. */
  private readonly lid = new Group();
  private readonly socket = new Group();
  private readonly die = new Group();
  private readonly silicon: Steps;
  private readonly plan: Plan;
  private readonly looks = new Map<ComponentId, { plate: BufferGeometry; block: BufferGeometry; frame: MeshStandardMaterial; slab: MeshStandardMaterial }>();
  private snapshot: Snapshot | null = null;
  private readonly halo: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly materials = createMaterials();
  private readonly unit = new BoxGeometry(1, 1, 1);
  private readonly shown = new Map<CellsId, string>();
  private readonly pulses = new Map<BusId, MovingPulse>();
  private detail: Detail = 'system';
  private isolated: ComponentId | null = null;
  private selected: ComponentId | null = null;
  private cached = false;
  private isa: Isa = 'v1';

  /** With `staged`, the real parts are left for `base` and `details`. */
  constructor(private readonly staged = false) {
    this.plan = buildPlan();
    this.scene.add(this.hardware, this.floor, this.plan.group);

    for (const id of Object.keys(LAYOUT) as Placed[]) this.addPart(id);
    this.addPart('bus');
    this.halo = new Mesh(this.frame(LAYOUT.cpu), this.frameMaterial());
    this.halo.position.set(LAYOUT.cpu.x, 0.004, LAYOUT.cpu.z);
    this.halo.userData.component = 'cpu';
    for (const id of ['cpu', 'ram', 'devices', 'clock'] as const) this.addModel(id, new Group());
    this.models.get('cpu')!.add(this.socket, this.lid, this.halo, this.die);
    this.silicon = buildDie(this.materials);
    this.setDetail('system');
    if (!staged) {
      atOnce(this.base());
      atOnce(this.details());
    }
  }

  /** The least that can be recognised as the board. Like the others, it hands
   * over each object before adding it, so that it can be prepared. */
  *base(): Steps {
    const m = this.materials;
    yield* this.adding(this.hardware, buildLaminate(m));
    yield* this.adding(this.socket, buildSocket(m));
    yield* this.adding(this.models.get('cpu')!, buildPackage(m));
    yield* this.adding(this.lid, buildLid(m));
    yield* this.adding(this.models.get('ram')!, buildMemory(m));
    yield* this.adding(this.models.get('devices')!, buildDisplay(m));
    yield* this.adding(this.models.get('clock')!, buildClock(m));
  }

  /** Everything else on the board. */
  *details(): Steps {
    for (const object of buildBoard(this.materials)) {
      if (object) yield* this.adding(this.hardware, object);
      else yield;
    }
  }

  /** The silicon under the lid, for after the board. */
  *inside(): Steps {
    // Not `for of`: it would close the work that `setDetail` may finish.
    for (let step = this.silicon.next(); !step.done; step = this.silicon.next()) {
      if (step.value) yield* this.adding(this.die, step.value);
      else yield;
    }
  }

  private *adding(parent: Group, object: Object3D): Steps {
    yield object;
    parent.add(object);
  }

  /** Objects that respond to the pointer. */
  pickable(): Object3D[] {
    const found: Object3D[] = [];
    this.scene.traverseVisible((object) => {
      if (object instanceof Mesh && object.userData.component) found.push(object);
    });
    return found;
  }

  setDetail(detail: Detail): void {
    if (detail === 'die' && !this.staged) atOnce(this.inside());
    this.detail = detail;
    this.updateVisibility();
  }

  setIsolated(isolated: ComponentId | null): void {
    this.isolated = isolated;
    this.updateVisibility();
  }

  /** Whether blocks are shown instead of the real parts. */
  get isFunctional(): boolean {
    return this.detail === 'cpu';
  }

  /** Where a component is in the current view. */
  place(id: ComponentId): BoxSpec {
    if (id !== 'bus') return (this.isFunctional ? PLAN : LAYOUT)[id];
    return this.isFunctional ? { x: 7.6, z: -1.5, w: 5, d: 8.6, h: 0.02, y: 0 } : { ...BUSES, w: 2.95, d: 4.5, h: 0.003, y: 0 };
  }

  isVisible(id: ComponentId): boolean {
    return this.parts.get(id)?.group.visible ?? false;
  }

  select(selected: ComponentId): void {
    this.selected = selected;
    this.outline();
  }

  update(snapshot: Snapshot): void {
    this.snapshot = snapshot;
    const state = cells(snapshot);
    const cached = snapshot.caches !== null;
    if (this.cached !== cached || this.isa !== snapshot.machine.isa) {
      this.cached = cached;
      this.isa = snapshot.machine.isa;
      this.updateVisibility();
    }
    for (const id of Object.keys(state) as CellsId[]) this.showCells(id, state[id]);
    for (const [id, { body }] of this.parts) {
      body.material.emissive.setHex(snapshot.active.has(id) ? SIGNAL.active : 0);
    }
    // With the lid on, a frame around the CPU stands for its parts.
    this.halo.material.emissive.setHex([...snapshot.active].some(isInsideCpu) ? SIGNAL.active : 0);
    const used = pathsOf(snapshot);
    for (const [wire, meshes] of this.plan.wires) {
      for (const { material, userData } of meshes) material.emissive.setHex(used.has(wire) ? userData.colour : 0);
      const visible = cached ? wire !== 'data-ir' : !wire.includes('cache');
      for (const mesh of meshes) mesh.visible = visible && (wire !== 'alu-flags' || this.isa === 'v1');
    }
  }

  /** Shows a machine without state. */
  clear(): void {
    this.clearPulses();
    this.snapshot = null;
    this.halo.material.emissive.setHex(0);
    for (const meshes of this.plan.wires.values()) for (const { material } of meshes) material.emissive.setHex(0);
    for (const [id, { body, cells: mesh }] of this.parts) {
      body.material.emissive.setHex(0);
      if (mesh) this.showCells(id as CellsId, Array<Level>(mesh.count).fill('Z'));
    }
  }

  startPulse({ bus, from }: Pulse, now: number, duration: number): void {
    this.removePulse(bus);
    const { x, z, w, d, y = 0 } = this.place(bus);
    const mesh = new Mesh(this.unit, new MeshBasicMaterial({ color: ON_COLOR[bus], transparent: true, opacity: 0.55 }));
    mesh.scale.set(w * 0.13, 0.03, d);
    const [cpu, ram] = [x - w / 2, x + w / 2];
    mesh.position.set(from === 'cpu' ? cpu : ram, y + 0.1, z);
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
    const resources = new Set<BufferGeometry | Material | Texture>(Object.values(this.materials));
    for (const look of this.looks.values()) for (const resource of Object.values(look)) resources.add(resource);
    this.scene.traverse((object) => {
      if (object instanceof InstancedMesh) object.dispose();
      if (object instanceof Mesh || object instanceof LineSegments) {
        const material = object.material as Material;
        resources.add(object.geometry as BufferGeometry).add(material);
        for (const value of Object.values(material)) if (value instanceof Texture) resources.add(value);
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

  /** The silicon fills its view: a frame around it would say nothing. */
  private outline(): void {
    for (const [id, { outline }] of this.parts) outline.visible = id === this.selected && this.detail !== 'die';
  }

  private updateVisibility(): void {
    const functional = this.isFunctional;
    // The silicon is shown on its own, without the board around it.
    const alone = this.detail === 'die';
    // The parts of the CPU are not on the board: there, only as a whole.
    const isolated = !functional && this.isolated && isInsideCpu(this.isolated) ? 'cpu' : this.isolated;
    for (const [id, part] of this.parts) {
      const allowed = alone || isolated === null || shownWhenIsolated(id, isolated);
      const installed = isInstalled(id, this.isa, this.cached);
      part.group.visible = allowed && installed && (functional || !isInsideCpu(id)) && (!alone || id === 'cpu');
      this.dress(id, part, functional);
      part.body.visible = !alone;
    }
    for (const model of this.models.values()) model.visible = !functional;
    // Isolated, a part is shown without the board around it.
    this.hardware.visible = !functional && !alone && isolated === null;
    this.floor.visible = !functional;
    this.floor.position.y = alone ? SUBSTRATE : isolated === null ? -1.06 : -0.006;
    this.plan.group.visible = functional && this.isolated === null;
    this.lid.visible = this.detail !== 'die';
    this.halo.visible = this.socket.visible = this.lid.visible;
    this.die.visible = this.detail === 'die';
    this.outline();
    this.clearPulses();
    const state = this.snapshot ? cells(this.snapshot) : null;
    for (const [id, { cells: mesh }] of this.parts) {
      if (mesh) this.showCells(id as CellsId, state?.[id as CellsId] ?? Array<Level>(mesh.count).fill('Z'));
    }
  }

  /** On the board, a component is marked with a frame; in the functional view
   * it is a block. */
  private dress(id: ComponentId, { body, outline }: Part, functional: boolean): void {
    const { plate, block, frame, slab } = this.looks.get(id)!;
    const { x, z, w, d, h, y = 0 } = this.place(id);
    const lit = body.material.emissive.getHex();
    body.geometry = functional ? block : plate;
    body.material = functional ? slab : frame;
    body.material.emissive.setHex(lit);
    body.position.set(x, functional ? y + h / 2 : y + 0.004, z);
    body.castShadow = functional && !id.startsWith('bus');
    outline.scale.set(w + 0.1, 0.001, d + 0.1);
    outline.position.set(x, y + h + 0.02, z);
  }

  private frame({ w, d }: BoxSpec): BufferGeometry {
    const hole = { w, d, r: 0.12 };
    return new ShapeGeometry(rounded(w + 0.16, d + 0.16, 0.18, hole), 8).rotateX(-Math.PI / 2);
  }

  private frameMaterial(): MeshStandardMaterial {
    // Without activity it is almost the same as the board.
    return new MeshStandardMaterial({ color: 0x1a1a1b, roughness: 0.5, emissiveIntensity: 1.3 });
  }

  private addModel(id: ComponentId, model: Group): void {
    this.models.set(id, model);
    this.parts.get(id)!.group.add(model);
  }

  private addPart(id: ComponentId): void {
    const group = new Group();
    const onBoard = id === 'bus' ? { ...BUSES, w: 2.95, d: 4.5, h: 0.003 } : LAYOUT[id];
    const inPlan = id === 'bus' ? { x: 7.6, z: -1.5, w: 5, d: 8.6, h: 0.02 } : PLAN[id];
    const isBus = id.startsWith('bus');
    const look = {
      plate: isBus ? new PlaneGeometry(onBoard.w, onBoard.d).rotateX(-Math.PI / 2) : this.frame(onBoard),
      block: planGeometry(id, inPlan),
      frame: this.frameMaterial(),
      slab: planMaterial(id),
    };
    // The group of the three buses is only for selecting it.
    if (isBus) for (const material of [look.frame, look.slab]) Object.assign(material, { transparent: true, opacity: id === 'bus' ? 0 : 0.35, depthWrite: false });
    this.looks.set(id, look);
    const body = new Mesh<BufferGeometry, MeshStandardMaterial>(look.plate, look.frame);
    body.userData.component = id;
    body.receiveShadow = true;
    const outline = new LineSegments(new EdgesGeometry(this.unit), new LineBasicMaterial({ color: SIGNAL.active, transparent: true, opacity: 0.8 }));
    outline.userData.component = id;
    outline.visible = false;
    group.add(body, outline);

    let instanced: InstancedMesh | null = null;
    if (id in CELL_COUNT) {
      instanced = this.createCells(id, CELL_COUNT[id as CellsId]);
      group.add(instanced);
    }
    this.parts.set(id, { group, body, outline, cells: instanced });
    this.scene.add(group);
  }

  private createCells(id: ComponentId, count: number): InstancedMesh {
    const mesh = new InstancedMesh(this.unit, new MeshBasicMaterial({ toneMapped: false }), count);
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

  /** Table of the studio: only the shadow on it is visible. */
  private addFloor(): Mesh {
    const floor = new Mesh(new PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.62 }));
    floor.receiveShadow = true;
    floor.userData.decorative = true;
    return floor;
  }

  private showCells(id: CellsId, state: Level[]): void {
    const functional = this.isFunctional;
    const isBus = id.startsWith('bus.');
    // In the functional view colour is kept for what is in use.
    const quiet = functional && !isBus && !this.snapshot?.active.has(id);
    const key = `${functional}${quiet}${state.join('')}`;
    if (this.shown.get(id) === key) return;
    this.shown.set(id, key);
    const mesh = this.cellsOf(id, state.length);
    const { x, z, w, d, h, y = 0 } = (functional ? PLAN_CELLS[id] : CELL_AREA[id]) ?? this.place(id);
    const [columns] = GRID[id];
    const rows = state.length / columns;
    const strip = id === 'ram' && !functional;
    const [cellW, cellD] = [(w * (isBus || strip ? 1 : 0.86)) / columns, (d * 0.86) / rows];
    const isScreen = id === 'devices';
    const height = functional ? (isBus ? 0.12 : 0.26) : isBus || isScreen ? 0.02 : strip ? 0.12 : 0.05;
    const on = new Color(quiet ? 0xa9b6c0 : ON_COLOR[id]);
    // A zero is the same light, almost off.
    const off = on.clone().multiplyScalar(isScreen ? 0.02 : isBus ? 0.24 : functional ? 0.11 : 0.05);
    // An idle line of the board looks like any other trace.
    const idle = isBus && !functional ? TRACE : LEVEL_COLOR.Z;
    state.forEach((item, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const tall = height * LEVEL_HEIGHT[item];
      position.set(
        x + (column - (columns - 1) / 2) * cellW,
        y + h + tall / 2,
        z + (row - (rows - 1) / 2) * cellD,
      );
      scale.set(isBus ? cellW : strip ? 0.13 : cellW * 0.8, tall, cellD * (isBus ? 0.5 : strip ? 0.96 : 0.75));
      mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
      mesh.setColorAt(index, item === '1' ? on : item === '0' ? off : item === 'Z' ? idle : LEVEL_COLOR.X);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
