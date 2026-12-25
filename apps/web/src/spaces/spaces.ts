import { useSyncExternalStore } from 'react';
import type { Detail } from '../rendering/model';
import type { Base } from '../simulator/format';
import type { Session, Storage } from '../simulator/session';

/** What is being looked at, from the largest to the smallest. */
export type Scale = Detail | 'logic' | 'cmos';
export const isLab = (scale: Scale): scale is 'logic' | 'cmos' => scale === 'logic' || scale === 'cmos';

export const PANELS = ['program', 'scene', 'registers', 'memory', 'events', 'devices', 'cache', 'machines', 'comparison', 'hardware'] as const;
export type PanelId = (typeof PANELS)[number];

export interface Sizes {
  /** Pixels. */
  program: number;
  hardware: number;
  /** Percentage of the height, or null to leave only the start of the data in sight. */
  scene: number | null;
}

/** What each space remembers on its own. */
export interface SpaceState {
  scale: Scale;
  view: '2d' | '3d';
  /** With a pipeline, its stages go before the view. */
  stages: boolean;
  panels: PanelId[];
  sizes: Sizes;
  base: Base;
  memoryAddress: number;
}

/** The camera is kept as plain numbers: this module does not load the 3D library. */
interface Point {
  x: number;
  y: number;
  z: number;
}
export interface Kept {
  labels: boolean;
  isolated: boolean;
  place: { detail: Detail; pose: { position: Point; target: Point } } | null;
  /** The request that was being shown. A later one starts afresh. */
  jump: object | null;
}

const define = (scale: Scale, view: '2d' | '3d', panels: PanelId[], sizes: Partial<Sizes> = {}): SpaceState => ({
  scale,
  view,
  stages: true,
  panels,
  sizes: { program: 310, hardware: 280, scene: null, ...sizes },
  base: 'hex',
  memoryAddress: 0,
});

/** Only those that have something to show. */
export const SPACES = {
  computer: { name: 'Ordenador', initial: define('system', '3d', ['program', 'scene', 'registers', 'memory', 'events', 'devices', 'cache']) },
  electronics: { name: 'Electrónica', initial: define('logic', '3d', []) },
  processor: { name: 'Procesador', initial: define('cpu', '3d', ['scene', 'registers', 'events', 'hardware'], { scene: 62 }) },
  memory: { name: 'Memoria', initial: define('system', '2d', ['scene', 'registers', 'memory', 'cache', 'machines', 'comparison'], { scene: 60 }) },
  programming: { name: 'Programación', initial: define('system', '2d', ['program', 'registers', 'devices'], { program: 760 }) },
  debugging: { name: 'Depuración', initial: define('system', '2d', ['program', 'scene', 'registers', 'memory', 'events'], { program: 420, scene: 60 }) },
} satisfies Record<string, { name: string; initial: SpaceState }>;

export type SpaceId = keyof typeof SPACES;
export const SPACE_IDS = Object.keys(SPACES) as SpaceId[];

/** Chosen circuits. Their names are checked by who shows them. */
export interface Labs {
  logic: string;
  cmos: string;
  view: string;
}

export interface SpacesState {
  active: SpaceId;
  spaces: Record<SpaceId, SpaceState>;
  /** Last scale of the computer asked for in each space: a new object each time. */
  jumps: Record<SpaceId, { detail: Detail }>;
  /** The scale has been changed on purpose since the space was opened. */
  moved: boolean;
  labs: Labs;
}

const KEY = 'asturia-silicon:spaces';
const VERSION = 1;
const SAVE_MS = 250;
export const LIMITS: Record<keyof Sizes, [min: number, max: number]> = { program: [260, 1400], hardware: [220, 560], scene: [25, 95] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T,>(value: unknown, options: readonly T[], otherwise: T): T => (options.includes(value as T) ? (value as T) : otherwise);
const limit = (value: unknown, [min, max]: [number, number], otherwise: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value))) : otherwise;
const each = <T,>(make: (id: SpaceId) => T) => Object.fromEntries(SPACE_IDS.map((id) => [id, make(id)])) as Record<SpaceId, T>;

/** What was stored may be from another version, or damaged: each part that is
 * not valid is as at the start. */
function readSpace(id: SpaceId, value: unknown): SpaceState {
  const { initial } = SPACES[id];
  if (!isRecord(value)) return initial;
  const sizes = isRecord(value.sizes) ? value.sizes : {};
  return {
    scale: oneOf<Scale>(value.scale, id === 'electronics' ? ['logic', 'cmos'] : ['system', 'die', 'cpu'], initial.scale),
    view: oneOf(value.view, ['2d', '3d'], initial.view),
    stages: typeof value.stages === 'boolean' ? value.stages : initial.stages,
    panels: Array.isArray(value.panels) ? PANELS.filter((panel) => (value.panels as unknown[]).includes(panel)) : initial.panels,
    sizes: {
      program: limit(sizes.program, LIMITS.program, initial.sizes.program),
      hardware: limit(sizes.hardware, LIMITS.hardware, initial.sizes.hardware),
      scene: typeof sizes.scene === 'number' ? limit(sizes.scene, LIMITS.scene, 60) : sizes.scene === null ? null : initial.sizes.scene,
    },
    base: oneOf(value.base, ['hex', 'dec', 'bin'], initial.base),
    memoryAddress: limit(value.memoryAddress, [0, 2 ** 32], 0),
  };
}

const isPoint = (value: unknown): value is Point => isRecord(value) && [value.x, value.y, value.z].every(Number.isFinite);

function readCamera(value: unknown, { scale }: SpaceState, jump: object): Kept {
  const { labels, isolated, place } = isRecord(value) ? value : {};
  const pose = isRecord(place) && place.detail === scale && isRecord(place.pose) ? place.pose : {};
  return {
    labels: labels !== false,
    isolated: isolated === true,
    place: isPoint(pose.position) && isPoint(pose.target) ? { detail: scale as Detail, pose: { position: pose.position, target: pose.target } } : null,
    jump,
  };
}

const plain = ({ x, y, z }: Point): Point => ({ x, y, z });
const detailOf = (scale: Scale): Detail => (isLab(scale) ? 'system' : scale);

/** The workspaces: ways of arranging the same computer for each task. The
 * program, the machine and the selection are shared; the arrangement is not. */
export class Spaces {
  private state: SpacesState;
  private readonly cameras: Record<SpaceId, Kept>;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Where to go back to when leaving the laboratories by choosing a scale. */
  private previous: SpaceId = 'computer';

  constructor(
    private readonly session: Session,
    private readonly storage: Storage | null = null,
  ) {
    const saved = this.read();
    const known = isRecord(saved.spaces) ? saved.spaces : {};
    const cameras = isRecord(saved.cameras) ? saved.cameras : {};
    const labs = isRecord(saved.labs) ? saved.labs : {};
    const spaces = each((id) => readSpace(id, known[id]));
    const jumps = each((id) => ({ detail: detailOf(spaces[id].scale) }));
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    this.state = {
      active: oneOf(saved.active, SPACE_IDS, 'computer'),
      spaces,
      jumps,
      moved: false,
      labs: { logic: text(labs.logic), cmos: text(labs.cmos), view: text(labs.view) },
    };
    this.cameras = each((id) => readCamera(cameras[id], spaces[id], jumps[id]));
    this.apply();
    session.subscribe(() => this.follow());
  }

  readonly getState = (): SpacesState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  open(active: SpaceId): void {
    if (active === this.state.active) return;
    if (this.state.active !== 'electronics') this.previous = this.state.active;
    // Nobody would see the computer advance.
    if (active === 'electronics') void this.session.pause();
    this.set({ active, moved: false });
    this.apply();
  }

  /** Shows a scale, whatever was on screen. Gates and transistors have their own space. */
  showScale(scale: Scale): void {
    if (isLab(scale)) this.open('electronics');
    else if (this.state.active === 'electronics') {
      this.open(this.state.spaces[this.previous].panels.includes('scene') ? this.previous : 'computer');
    }
    const { active, jumps } = this.state;
    if (isLab(scale)) this.change({ scale });
    else {
      this.set({ jumps: { ...jumps, [active]: { detail: scale } } });
      this.change({ scale, view: '3d', ...(this.session.getState().config.cpu !== 'multicycle' && { stages: false }) });
    }
    this.set({ moved: true });
  }

  /** The 3D view has gone to another scale by itself. */
  followScale(scale: Detail): void {
    if (scale === this.current().scale) return;
    this.change({ scale });
    this.set({ moved: true });
  }

  /** Changes the arrangement of the space in use. */
  change(change: Partial<SpaceState>): void {
    const { active, spaces } = this.state;
    this.set({ spaces: { ...spaces, [active]: { ...spaces[active], ...change } } });
  }

  show(panel: PanelId, visible: boolean): void {
    const { panels } = this.current();
    if (panels.includes(panel) !== visible) this.change({ panels: PANELS.filter((id) => (id === panel ? visible : panels.includes(id))) });
  }

  resize(part: keyof Sizes, size: number | null): void {
    const { sizes } = this.current();
    const { initial } = SPACES[this.state.active];
    this.change({ sizes: { ...sizes, [part]: size === null ? initial.sizes[part] : limit(size, LIMITS[part], sizes[part] ?? 60) } });
  }

  /** The space in use, as at the start. */
  restore(): void {
    const { active, jumps } = this.state;
    const { initial } = SPACES[active];
    const jump = { detail: detailOf(initial.scale) };
    this.cameras[active] = { labels: true, isolated: false, place: null, jump };
    this.set({ jumps: { ...jumps, [active]: jump }, moved: false });
    this.change(initial);
    this.apply();
  }

  chooseLab(change: Partial<Labs>): void {
    this.set({ labs: { ...this.state.labs, ...change } });
  }

  /** What the 3D view of a space remembers while it is closed. */
  camera(id: SpaceId): { current: Kept } {
    const { cameras } = this;
    const saved = () => this.schedule();
    return {
      get current() {
        return cameras[id];
      },
      set current({ labels, isolated, place, jump }) {
        const pose = place && { position: plain(place.pose.position), target: plain(place.pose.target) };
        cameras[id] = { labels, isolated, place: place && { detail: place.detail, pose: pose! }, jump };
        saved();
      },
    };
  }

  /** Stores it now: the page may be closing. */
  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const { active, spaces, labs } = this.state;
    const cameras = each((id) => ({ ...this.cameras[id], jump: undefined }));
    try {
      this.storage?.setItem(KEY, JSON.stringify({ version: VERSION, active, spaces, cameras, labs }));
    } catch {
      // The arrangement is not essential.
    }
  }

  private current(): SpaceState {
    return this.state.spaces[this.state.active];
  }

  /** The base and the address are shown by the session. */
  private apply(): void {
    const { base, memoryAddress } = this.current();
    const { base: shown, memoryAddress: address } = this.session.getState();
    if (base !== shown) this.session.setBase(base);
    if (memoryAddress !== address) this.session.showMemory(memoryAddress);
    // The RAM may be smaller now.
    this.follow();
  }

  private follow(): void {
    const { base, memoryAddress } = this.session.getState();
    const current = this.current();
    if (base === current.base && memoryAddress === current.memoryAddress) return;
    this.change({ base, memoryAddress });
  }

  private read(): Record<string, unknown> {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(KEY) ?? '');
      return isRecord(value) && value.version === VERSION ? value : {};
    } catch {
      return {};
    }
  }

  private schedule(): void {
    this.timer ??= setTimeout(() => this.flush(), SAVE_MS);
  }

  private set(change: Partial<SpacesState>): void {
    this.state = { ...this.state, ...change };
    this.schedule();
    for (const listener of this.listeners) listener();
  }
}

/** Subscribes to one part, which must be a stable value. */
export function useSpaces<T>(spaces: Spaces, select: (state: SpacesState) => T): T {
  return useSyncExternalStore(spaces.subscribe, () => select(spaces.getState()));
}
