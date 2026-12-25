import { useSyncExternalStore } from 'react';
import type { ExecutionPoint, MachineConfig } from '../workers/protocol';
import { TIMING_VERSION, toValues } from './machine';
import type { Session, Storage } from './session';

const KEY = 'asturia-silicon:point';
const PAUSED_MS = 250;
const RUNNING_MS = 2000;

interface Saved {
  point: ExecutionPoint;
  /** Program and machine for which the point means something. */
  program: string;
}

export interface RecoveryState {
  /** Cycle that can be recovered now. */
  offer: number | null;
  phase: 'idle' | 'replaying' | 'failed';
}

/** Tells programs apart. A coincidence would be found out by the hash of the state. */
function identify(source: string, file: string | null, config: MachineConfig): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 0x01000193) >>> 0;
  // In another version, the same cycles would not be the same moment.
  return JSON.stringify([file, source.length, hash, TIMING_VERSION, ...toValues(config)]);
}

function read(text: string | null): Saved | null {
  try {
    const { point, program } = JSON.parse(text ?? '') as Saved;
    const valid = Number.isInteger(point.cycles) && Number.isInteger(point.phase) && typeof point.hash === 'string' && typeof program === 'string';
    return valid ? { point, program } : null;
  } catch {
    return null;
  }
}

/** Remembers how far the program got, to go back there after closing the page.
 * Nothing is executed until the user accepts. */
export class Recovery {
  private state: RecoveryState = { offer: null, phase: 'idle' };
  private readonly listeners = new Set<() => void>();
  /** From the last visit, until something is executed in this one. */
  private previous: Saved | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private seen = '';

  constructor(
    private readonly session: Session,
    private readonly storage: Storage | null = null,
  ) {}

  readonly getState = (): RecoveryState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Once the program of the last time is loaded. */
  start(): void {
    try {
      this.previous = read(this.storage?.getItem(KEY) ?? null);
    } catch {
      return;
    }
    this.follow();
    this.session.subscribe(() => this.follow());
  }

  async accept(): Promise<void> {
    const { previous } = this;
    if (!previous || this.state.phase === 'replaying') return;
    this.set({ ...this.state, phase: 'replaying' });
    const replayed = await this.session.replay(previous.point);
    this.previous = null;
    if (!replayed) this.store(null);
    this.set({ offer: null, phase: replayed ? 'idle' : 'failed' });
  }

  dismiss(): void {
    this.previous = null;
    this.store(null);
    this.set({ offer: null, phase: 'idle' });
  }

  private follow(): void {
    const { snapshot, dirty, running, source, file, config, phase } = this.session.getState();
    if (this.state.phase === 'replaying' || phase !== 'ready' || !snapshot) return;
    const { cycles, phase: step } = snapshot.machine;
    if (cycles === 0 && step === 'Drive') {
      clearTimeout(this.timer);
      this.timer = undefined;
      // It has been started again on purpose.
      if (this.seen !== '') this.store(null);
      this.seen = '';
      const { previous } = this;
      const offer = previous && !dirty && previous.program === identify(source, file, config) ? previous.point.cycles : null;
      if (offer !== this.state.offer) this.set({ ...this.state, offer });
      return;
    }
    if (this.state.offer !== null || this.state.phase === 'failed') this.set({ offer: null, phase: 'idle' });
    this.previous = null;
    const now = `${cycles} ${step} ${running}`;
    if (now === this.seen) return;
    this.seen = now;
    if (!running) clearTimeout(this.timer);
    if (!running || this.timer === undefined) this.timer = setTimeout(() => void this.save(), running ? RUNNING_MS : PAUSED_MS);
  }

  private async save(): Promise<void> {
    this.timer = undefined;
    const { source, file, config } = this.session.getState();
    const program = identify(source, file, config);
    const point = await this.session.point().catch(() => null);
    const { source: after, file: fileAfter, config: configAfter } = this.session.getState();
    if (source !== after || file !== fileAfter || config !== configAfter) return;
    this.store(point && point.cycles + point.phase > 0 ? { point, program } : null);
  }

  private store(saved: Saved | null): void {
    try {
      this.storage?.setItem(KEY, saved ? JSON.stringify(saved) : '');
    } catch {
      // It will start from the beginning.
    }
  }

  private set(state: RecoveryState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

export const useRecovery = (recovery: Recovery): RecoveryState => useSyncExternalStore(recovery.subscribe, recovery.getState);
