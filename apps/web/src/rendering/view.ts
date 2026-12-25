import { Vector3 } from 'three';
import { COMPONENTS, isComponentId, type ComponentId } from '../simulator/components';
import { level } from '../simulator/decode';
import { hex, lines } from '../simulator/format';
import type { Snapshot } from '../simulator/session';
import type { Steps } from './assembly';
import { Board, LAYOUT } from './board';
import { LATCH, PLAN } from './architecture';
import { DIE, DIE_NAMES, SAMPLE, SAMPLE_NAMES } from './die';
import type { Label } from './labels';
import { isInsideCpu, pulses, type Detail } from './model';
import { breathe, Stage, type Mood, type Pose } from './stage';

/** Distance from the camera to the CPU at which the lid is removed. */
const REVEAL_DISTANCE = 16;
const PULSE_MS = 450;
/** Longest piece of the construction, so that the page always responds. */
const SLICE_MS = 6;

const SHORT_NAME: Partial<Record<ComponentId, string>> = {
  'cpu.pc': 'PC',
  'cpu.ir': 'IR',
  'cpu.control': 'Control',
  'cpu.regs': 'Registros',
  'bus.address': 'Direcciones',
  'bus.data': 'Datos',
  'bus.control': 'Control',
};

/** Studio for the real parts, and a drawing board for the functional view. */
const STUDIO: Mood = {
  background: ['#b3b6b8', '#4d5154'],
  exposure: 1.75,
  environment: 0.7,
  key: { from: new Vector3(-0.75, 1, -0.45), intensity: 2.6, size: 0.24 },
  dome: 1.5,
  // The whole board is in focus, as in the photograph of a product.
  aperture: 0.0007,
};
const MOODS: Record<Detail, Pick<Mood, 'background' | 'exposure' | 'environment' | 'aperture'>> = {
  system: STUDIO,
  die: { background: ['#39424a', '#0e1114'], exposure: 1.45, environment: 0.75, aperture: 0.003 },
  cpu: { background: ['#2a323a', '#14181c'], exposure: 1.5, environment: 0.5, aperture: 0 },
};

/** Where the camera was, to go back to it. */
export interface Place {
  detail: Detail;
  pose: Pose;
}

export interface ViewEvents {
  select(id: ComponentId): void;
  detail(detail: Detail): void;
  /** The graphics context was lost. */
  lost(): void;
}

/** Canvas, camera and interaction. It only draws when something changes. */
export class BoardView {
  private readonly board = new Board(true);
  private readonly stage: Stage;
  private readonly labels = new Map<ComponentId, Label>();
  private readonly dieLabels: Label[] = [];
  /** One for each row of registers. */
  private readonly rows: Label[] = [];
  private readonly cpuCentre = new Vector3(LAYOUT.cpu.x, 0, LAYOUT.cpu.z);
  private latch!: Label;
  private lastSequence: number | null = null;
  private detail: Detail = 'system';
  /** The view that is on its way, or the present one. */
  private heading: Detail = 'system';
  private labelsVisible = true;
  /** Name and value of each register that has a label. */
  private registers: [name: string, value: string][] = [];
  private values: Partial<Record<ComponentId, string>> = {};
  private disposed = false;
  /** On the way to another view: the distance does not decide. */
  private changing = true;
  /** The first part of that way: the camera is flying to the processor. */
  private approaching = false;
  private isolated: ComponentId | null = null;
  /** What is being made ready now. */
  private building: 'system' | 'die' = 'system';

  /** Throws if WebGL2 is not available. */
  constructor(
    host: HTMLElement,
    private events: ViewEvents,
    detail: Detail = 'system',
    key: HTMLElement | null = null,
    last: Place | null = null,
  ) {
    this.stage = new Stage(host, this.board.scene, {
      label: 'Placa en 3D. Usa la lista de componentes para seleccionar con el teclado.',
      minDistance: 2.4,
      maxDistance: 90,
      mood: STUDIO,
      key,
      shadow: { centre: new Vector3(0, 0, 0), radius: 21 },
      pickable: () => this.board.pickable(),
      pick: ({ userData }) => {
        const id: unknown = userData.component;
        if (typeof id === 'string' && isComponentId(id)) this.events.select(id);
      },
      camera: () => this.onCamera(),
      animate: (now) => this.board.animate(now),
      lost: () => this.events.lost(),
    });
    this.addLabels();
    this.stage.fit();
    if (detail !== 'system') this.change(detail);
    this.stage.moveTo(last?.detail === detail ? last.pose : this.pose(detail), false);
    // Until here the camera was nowhere: its distance meant nothing.
    this.changing = false;
    this.construct(host).catch(() => {
      if (!this.disposed) this.events.lost();
    });
  }

  /** Shows a state. `speed` is null when advancing step by step. */
  update(snapshot: Snapshot | null, speed: number | 'max' | null): void {
    if (!snapshot) {
      this.stage.setRunning(false);
      this.board.clear();
      this.showValues(null);
      this.lastSequence = null;
      this.invalidate();
      return;
    }
    this.stage.setRunning(speed !== null);
    this.board.update(snapshot);
    this.showValues(snapshot);
    const latest = snapshot.events.at(-1)?.sequence ?? -1;
    // The history before the view was opened is not animated.
    const previous = this.lastSequence === null ? latest : this.lastSequence;
    if (latest < previous || snapshot.aggregated) this.board.clearPulses();
    if (!this.stage.reducedMotion.matches) {
      const now = performance.now();
      const interval = typeof speed === 'number' ? 1000 / (speed * 3) : PULSE_MS;
      const duration = Math.min(PULSE_MS, interval * 0.9);
      for (const pulse of pulses(snapshot, previous)) this.board.startPulse(pulse, now, duration);
    }
    this.lastSequence = latest;
    this.invalidate();
  }

  select(id: ComponentId): void {
    this.board.select(id);
    this.invalidate();
  }

  isolate(id: ComponentId | null): void {
    if (id === this.isolated) return;
    this.isolated = id;
    this.board.setIsolated(id);
    this.updateLabels();
    this.stage.restart();
    // Each part is isolated in the view where it exists.
    if (id && isInsideCpu(id) && this.heading !== 'cpu') this.go('cpu', () => this.framing(id));
    else if (id && !isInsideCpu(id) && id !== 'cpu' && this.heading === 'die') this.go('system', () => this.framing(id));
  }

  setLabels(visible: boolean): void {
    this.labelsVisible = visible;
    this.updateLabels();
    this.stage.restart();
  }

  show(detail: Detail): void {
    this.go(detail, () => this.pose(detail));
  }

  focus(id: ComponentId): void {
    if (isInsideCpu(id)) this.go('cpu', () => this.framing(id));
    else if (this.heading !== 'die') this.go(this.heading, () => this.framing(id));
    else if (id === 'cpu') this.show('die');
    else this.go('system', () => this.framing(id));
  }

  orbit(angle: number): void {
    if (this.approaching) this.stage.land();
    else this.stage.orbit(angle);
  }

  zoom(factor: number): void {
    if (this.approaching) this.stage.land();
    else this.stage.zoom(factor);
  }

  get place(): Place {
    return { detail: this.heading, pose: this.changing ? this.pose(this.heading) : this.stage.aimed() };
  }

  /** Leaves the page, but can come back at once. */
  hide(lost: () => void): void {
    this.events = { select: () => {}, detail: () => {}, lost };
    this.stage.setHidden(true);
    this.stage.setRunning(false);
    this.board.clearPulses();
    this.lastSequence = null;
  }

  /** Comes back as if it had just been opened. */
  reopen(events: ViewEvents, detail: Detail, last: Place | null): void {
    this.events = events;
    this.changing = true;
    this.approaching = false;
    this.stage.setHidden(false);
    this.change(detail);
    this.stage.moveTo(last?.detail === detail ? last.pose : this.pose(detail), false);
    this.changing = false;
  }

  dispose(): void {
    this.disposed = true;
    this.stage.dispose();
    this.board.dispose();
  }

  /** Goes to a view. The last request wins: what was on the way is dropped.
   * From the board the camera first approaches the processor. */
  private go(detail: Detail, pose: () => Pose): void {
    this.stage.cancel();
    this.heading = detail;
    this.approaching = false;
    this.changing = detail !== this.detail;
    if (!this.changing) {
      // The interface may have announced the view that was dropped.
      this.events.detail(detail);
      this.stage.moveTo(pose());
      return;
    }
    const swap = () => {
      this.approaching = false;
      this.stage.cut(() => {
        this.changing = false;
        this.change(detail);
        this.stage.moveTo(pose(), false);
      });
    };
    if (this.detail === 'system') {
      this.approaching = true;
      this.stage.moveTo(this.framing('cpu', 1.1), true, swap);
    } else swap();
  }

  private change(detail: Detail): void {
    this.heading = detail;
    if (detail !== this.detail) {
      this.detail = detail;
      this.board.setDetail(detail);
      this.updateLabels();
      this.stage.setMood(MOODS[detail]);
    }
    this.events.detail(detail);
  }

  private invalidate(): void {
    this.stage.invalidate();
  }

  /** The board appears with its main parts as soon as it can be recognised,
   * then the details are added, and last the silicon, which is not visible. */
  private async construct(host: HTMLElement): Promise<void> {
    host.dataset.built = 'none';
    await this.carryOut(this.board.base());
    if (this.disposed) return;
    await this.stage.open();
    if (this.disposed) return;
    host.dataset.built = 'base';
    await this.carryOut(this.rest(host), () => this.detail === this.building);
    if (!this.disposed) host.dataset.built = 'all';
  }

  /** The silicon goes first if it is what is being looked at. */
  private *rest(host: HTMLElement): Steps {
    const work = { system: this.board.details(), die: this.board.inside() };
    const pending = new Set<'system' | 'die'>(['system', 'die']);
    while (pending.size > 0) {
      this.building = this.detail === 'die' && pending.has('die') ? 'die' : pending.has('system') ? 'system' : 'die';
      const step = work[this.building].next();
      if (!step.done) {
        yield step.value;
        continue;
      }
      pending.delete(this.building);
      if (this.building === 'system') host.dataset.built = 'board';
      if (this.building === 'system' || this.detail === 'die') this.stage.complete();
    }
  }

  /** Never keeps the page busy for longer than a slice at a time. */
  private async carryOut(steps: Steps, seen: () => boolean = () => true): Promise<void> {
    let since = performance.now();
    let added = false;
    for (const object of steps) {
      // The previous one is now in its place.
      if (added && seen()) this.stage.added();
      added = object !== undefined;
      if (object) await this.stage.prepare(object);
      if (object || performance.now() - since > SLICE_MS) {
        await breathe();
        since = performance.now();
      }
      if (this.disposed) return;
    }
    if (added && seen()) this.stage.added();
  }

  private addLabels(): void {
    for (const id of Object.keys(LAYOUT) as (keyof typeof LAYOUT)[]) {
      const priority = isInsideCpu(id) || id === 'cpu' || id === 'ram' ? 1 : 2;
      this.labels.set(id, this.stage.labels.add(SHORT_NAME[id] ?? COMPONENTS[id].name, new Vector3(), { priority }));
    }
    const { x, z, w, d, h, y = 0 } = PLAN['cpu.regs'];
    for (let i = 0; i < 8; i++) {
      const at = new Vector3(x - w / 2 + 1.05, y + h, z + (i - 3.5) * ((d * 0.86) / 8) + 0.42);
      this.rows.push(this.stage.labels.add('', at, { priority: 1, className: 'row' }));
    }
    const latch = new Vector3(LATCH.x, LATCH.y! + LATCH.h, LATCH.z);
    this.latch = this.stage.labels.add('Resultado', latch, { priority: 2 });
    for (const { text, at, side } of DIE_NAMES) this.dieLabels.push(this.stage.labels.add(text, at, { side, priority: 2 }));
    for (const { text, at } of SAMPLE_NAMES) this.dieLabels.push(this.stage.labels.add(text, at, { side: 'right', priority: 1 }));
    const note = new Vector3(SAMPLE.x, SAMPLE.y + SAMPLE.side * 0.78, SAMPLE.z - SAMPLE.side / 2);
    this.dieLabels.push(this.stage.labels.add('Muestra ampliada de las capas', note, { priority: 0, className: 'title' }));
    this.updateLabels();
  }

  private updateLabels(): void {
    const real = this.detail === 'die';
    for (const [id, label] of this.labels) {
      const { x, z, d, h, y = 0, top = h } = this.board.place(id);
      label.at.set(x, y + top, this.board.isFunctional ? z - d / 2 : id === 'cpu' ? z - d * 0.42 : z);
      // Inside the CPU its own label would only cover the parts.
      label.visible = this.labelsVisible && this.board.isVisible(id) && !real && !(id === 'cpu' && this.board.isFunctional);
    }
    const rows = this.labelsVisible && this.board.isFunctional && this.board.isVisible('cpu.regs');
    this.rows.forEach((label, i) => (label.visible = rows && this.registers[i] !== undefined));
    this.latch.visible = this.labelsVisible && this.board.isFunctional && this.isolated === null;
    for (const label of this.dieLabels) label.visible = this.labelsVisible && real;
    this.writeLabels();
  }

  /** The distance that opens the CPU depends on the proportions. */
  private get reveal(): number {
    return REVEAL_DISTANCE * Math.max(1, 1.2 / this.stage.aspect);
  }

  private pose(detail: Detail): Pose {
    const { stage } = this;
    if (detail === 'system') {
      return stage.framing([new Vector3(-12.4, -0.6, -12.2), new Vector3(12.2, 2.2, 12.2)], new Vector3(-0.42, 0.78, 0.85), 1);
    }
    if (detail === 'die') {
      const from = new Vector3(DIE.x - 1.96, 0.3, DIE.z - 1.6);
      const to = new Vector3(SAMPLE.x + SAMPLE.side / 2 + 0.6, SAMPLE.y + SAMPLE.side * 0.8, DIE.z + 1.5);
      return stage.framing([from, to], new Vector3(0.12, 0.62, 0.9), 1.02);
    }
    return stage.framing([new Vector3(-13.6, 0, -7.6), new Vector3(15.4, 1, 9.9)], new Vector3(0, 1, 0.62), 1.0);
  }

  private framing(id: ComponentId, margin = 1.25): Pose {
    const { x, z, w, d, h, y = 0, top = h } = this.board.place(id);
    const box: [Vector3, Vector3] = [new Vector3(x - w / 2, 0, z - d / 2), new Vector3(x + w / 2, y + top, z + d / 2)];
    if (this.board.isFunctional) return this.stage.framing(box, new Vector3(0, 1, 0.62), 1.6);
    const direction = id === 'ram' ? new Vector3(-0.95, 0.6, 0.45) : new Vector3(-0.3, 0.75, 0.75);
    return this.stage.framing(box, direction, margin);
  }

  private onCamera(): void {
    // The first notice arrives while the stage is being created.
    if (!this.stage || this.detail === 'cpu' || this.changing) return;
    const { camera, target } = this.stage;
    // Looking closely at another part of the board does not open the CPU.
    const near = () =>
      camera.position.distanceTo(this.cpuCentre) < this.reveal && target.distanceTo(this.cpuCentre) < 3 ? 'die' : 'system';
    if (near() === this.detail) return;
    this.changing = true;
    this.stage.cut(() => {
      this.changing = false;
      this.change(near());
    });
  }

  /** In the functional view each block says what it holds. */
  private showValues(snapshot: Snapshot | null): void {
    const texts: Partial<Record<ComponentId, string>> = {};
    this.registers = [];
    if (snapshot) {
      const { machine, instruction, last, events } = snapshot;
      const { bus, flags } = machine;
      texts['cpu.pc'] = hex(machine.pc);
      const result = events.findLast((event) => event.kind === 'result');
      // Only that of the present instruction: comparisons and jumps leave none.
      const since = snapshot.pipeline ? events.findLast(({ cycle }) => cycle < (last?.cycle ?? 0)) : events.findLast(({ kind }) => kind === 'fetched');
      if (result && result.sequence > (since?.sequence ?? -1)) texts['cpu.alu'] = String(result.result | 0);
      // The 32 of RV32I are too close together to be named.
      if (machine.isa === 'v1') machine.registers.forEach((held, i) => this.registers.push([`R${i}`, String(held | 0)]));
      texts['cpu.ir'] = instruction ?? hex(machine.instructionRegister);
      if (last) texts['cpu.control'] = last.stage ?? '';
      if (last) texts.clock = last.phase;
      texts['cpu.flags'] = `Z${+flags.z} N${+flags.n} C${+flags.c} V${+flags.v}`;
      for (const [id, group] of [['bus.address', bus.address], ['bus.data', bus.data]] as const) texts[id] = lines(group);
      texts['bus.control'] = level(bus.control, 0) === '1' ? 'leer' : level(bus.control, 1) === '1' ? 'escribir' : '';
    }
    this.values = texts;
    this.updateLabels();
  }

  private writeLabels(): void {
    const write = (element: HTMLElement, name: string, text: string) => {
      if (element.textContent === name + text) return;
      const strong = document.createElement('b');
      strong.textContent = text;
      element.replaceChildren(name, ...(text ? [strong] : []));
    };
    for (const [id, { element }] of this.labels) {
      write(element, SHORT_NAME[id] ?? COMPONENTS[id].name, this.board.isFunctional ? (this.values[id] ?? '') : '');
    }
    this.registers.forEach(([name, text], i) => write(this.rows[i]!.element, name, text));
  }
}
