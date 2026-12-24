import { Box3, PerspectiveCamera, Raycaster, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { COMPONENTS, isComponentId, type ComponentId } from '../simulator/components';
import type { Snapshot } from '../simulator/session';
import { Board, LAYOUT } from './board';
import { isInsideCpu, pulses, type Detail } from './model';

/** Distance from the camera to the CPU at which its inside is revealed. */
const REVEAL_DISTANCE = 9.5;
const PULSE_MS = 450;
const FLIGHT_MS = 500;
const MAX_PIXEL_RATIO = 2;

const SHORT_NAME: Partial<Record<ComponentId, string>> = {
  'cpu.pc': 'PC',
  'cpu.ir': 'IR',
  'cpu.control': 'Control',
  'cpu.regs': 'Registros',
  'bus.address': 'Direcciones',
  'bus.data': 'Datos',
  'bus.control': 'Control',
};

interface Pose {
  position: Vector3;
  target: Vector3;
}

export interface ViewEvents {
  select(id: ComponentId): void;
  detail(detail: Detail): void;
  /** The graphics context was lost. */
  lost(): void;
}

/** Canvas, camera and interaction. It only draws when something changes. */
export class BoardView {
  private readonly board = new Board();
  private readonly renderer: WebGLRenderer;
  private readonly labels = new CSS2DRenderer();
  private readonly camera = new PerspectiveCamera(40, 1, 0.1, 100);
  private readonly controls: OrbitControls;
  private readonly resize: ResizeObserver;
  private readonly labelObjects = new Map<ComponentId, CSS2DObject>();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly cpuCentre = new Vector3(LAYOUT.cpu.x, 0, LAYOUT.cpu.z);
  private frame = 0;
  private frames = 0;
  private lastSequence: number | null = null;
  private detail: Detail = 'system';
  private labelsVisible = true;
  private flight: { from: Pose; to: Pose; start: number } | null = null;
  private pointerDown: { x: number; y: number } | null = null;

  /** Throws if WebGL2 is not available. */
  constructor(
    private readonly host: HTMLElement,
    private readonly events: ViewEvents,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = this.renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute(
      'aria-label',
      'Placa en 3D. Usa la lista de componentes para seleccionar con el teclado.',
    );
    this.labels.domElement.className = 'labels3d';
    this.labels.domElement.setAttribute('aria-hidden', 'true');
    host.append(canvas, this.labels.domElement);

    this.addLabels();
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = false;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 48;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.addEventListener('change', this.onCamera);
    this.controls.addEventListener('start', this.stopFlight);

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('webglcontextlost', this.onLost);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.moveTo(this.overview(), false);
  }

  /** Shows a state. `speed` is null when advancing step by step. */
  update(snapshot: Snapshot | null, speed: number | 'max' | null): void {
    if (!snapshot) {
      this.board.clear();
      this.lastSequence = null;
      this.invalidate();
      return;
    }
    this.board.update(snapshot);
    const latest = snapshot.events.at(-1)?.sequence ?? -1;
    // The history before the view was opened is not animated.
    const previous = this.lastSequence === null ? latest : this.lastSequence;
    if (latest < previous || snapshot.aggregated) this.board.clearPulses();
    if (!this.reducedMotion.matches) {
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
    this.board.setIsolated(id);
    this.updateLabels();
    this.invalidate();
  }

  setLabels(visible: boolean): void {
    this.labelsVisible = visible;
    this.updateLabels();
    this.invalidate();
  }

  show(detail: Detail): void {
    this.moveTo(detail === 'cpu' ? this.framing('cpu') : this.overview());
  }

  focus(id: ComponentId): void {
    this.moveTo(this.framing(id));
  }

  /** Camera movements available without a pointer. */
  orbit(angle: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new Vector3(0, 1, 0), angle);
    this.moveTo({ position: this.controls.target.clone().add(offset), target: this.controls.target.clone() });
  }

  zoom(factor: number): void {
    const { target, minDistance, maxDistance } = this.controls;
    const offset = this.camera.position.clone().sub(target);
    offset.setLength(Math.min(maxDistance, Math.max(minDistance, offset.length() * factor)));
    this.moveTo({ position: target.clone().add(offset), target: target.clone() });
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('webglcontextlost', this.onLost);
    this.resize.disconnect();
    this.controls.dispose();
    for (const label of this.labelObjects.values()) label.removeFromParent();
    this.board.dispose();
    this.renderer.dispose();
    // Browsers allow few contexts: do not wait for garbage collection.
    this.renderer.forceContextLoss();
    canvas.remove();
    this.labels.domElement.remove();
  }

  private addLabels(): void {
    for (const id of Object.keys(LAYOUT) as (keyof typeof LAYOUT)[]) {
      const element = document.createElement('span');
      element.textContent = SHORT_NAME[id] ?? COMPONENTS[id].name;
      const label = new CSS2DObject(element);
      const { x, z, d, h, y = 0 } = LAYOUT[id];
      label.position.set(x, y + h + 0.3, z - d / 2 + (isInsideCpu(id) ? 0 : 0.1));
      label.center.set(0.5, 1);
      this.labelObjects.set(id, label);
      this.board.scene.add(label);
    }
    this.updateLabels();
  }

  private updateLabels(): void {
    for (const [id, label] of this.labelObjects) {
      // Inside the CPU its own label would only cover the parts.
      const redundant = id === 'cpu' && this.board.isOpen;
      label.visible = this.labelsVisible && this.board.isVisible(id) && !redundant;
    }
  }

  private fit(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height);
    this.labels.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // The distance that reveals the CPU depends on the proportions.
    this.onCamera();
  }

  /** Extra distance so that the width also fits in narrow windows. */
  private get spread(): number {
    return Math.max(1, 1.75 / this.camera.aspect);
  }

  private get reveal(): number {
    return REVEAL_DISTANCE * this.spread;
  }

  private overview(): Pose {
    const target = new Vector3(0.3, 0, 0.4);
    const distance = Math.min(this.controls.maxDistance, 19 * this.spread);
    return { target, position: new Vector3(-0.12, 0.8, 0.62).setLength(distance).add(target) };
  }

  private framing(id: ComponentId): Pose {
    const box = new Box3().setFromObject(this.board.parts.get(id)!.body);
    const target = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const natural = Math.max(size.x, size.z * 1.3) * 1.45 * this.spread;
    // A part of the CPU must be close enough to be revealed.
    const limit = id === 'cpu' || isInsideCpu(id) ? this.reveal - 1.5 : this.controls.maxDistance;
    const distance = Math.min(limit, Math.max(this.controls.minDistance, natural));
    return { target, position: new Vector3(0, 0.88, 0.48).setLength(distance).add(target) };
  }

  private moveTo(to: Pose, animated = true): void {
    if (!animated || this.reducedMotion.matches) {
      this.flight = null;
      this.place(to);
      return;
    }
    const from = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    this.flight = { from, to, start: performance.now() };
    this.invalidate();
  }

  private place({ position, target }: Pose): void {
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.controls.update();
    this.onCamera();
  }

  private readonly stopFlight = () => {
    this.flight = null;
  };

  private readonly onCamera = () => {
    const near = this.camera.position.distanceTo(this.cpuCentre) < this.reveal;
    const detail: Detail = near ? 'cpu' : 'system';
    if (detail !== this.detail) {
      this.detail = detail;
      this.board.setDetail(detail);
      this.updateLabels();
      this.events.detail(detail);
    }
    this.invalidate();
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    this.pointerDown = { x: event.clientX, y: event.clientY };
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    const start = this.pointerDown;
    this.pointerDown = null;
    // Dragging moves the camera; only a click selects.
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect();
    const pointer = new Vector2(
      ((event.clientX - left) / width) * 2 - 1,
      1 - ((event.clientY - top) / height) * 2,
    );
    const ray = new Raycaster();
    ray.setFromCamera(pointer, this.camera);
    const id: unknown = ray.intersectObjects(this.board.pickable(), false)[0]?.object.userData.component;
    if (typeof id === 'string' && isComponentId(id)) this.events.select(id);
  };

  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.events.lost();
  };

  private invalidate(): void {
    this.frame ||= requestAnimationFrame(this.draw);
  }

  private readonly draw = () => {
    this.frame = 0;
    const now = performance.now();
    if (this.flight) {
      const { from, to, start } = this.flight;
      const linear = Math.min(1, Math.max(0, (now - start) / FLIGHT_MS));
      const eased = linear * linear * (3 - 2 * linear);
      if (linear === 1) this.flight = null;
      this.place({
        position: from.position.clone().lerp(to.position, eased),
        target: from.target.clone().lerp(to.target, eased),
      });
    }
    const moving = this.board.animate(now);
    this.renderer.render(this.board.scene, this.camera);
    this.labels.render(this.board.scene, this.camera);
    this.host.dataset.frames = String(++this.frames);
    if (moving || this.flight) this.invalidate();
  };
}
