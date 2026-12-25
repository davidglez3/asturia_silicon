import { useSyncExternalStore } from 'react';
import { contentOf, INITIAL, MAX_NAME, newIdentity, readDocument, sameMachine, toDocument, type Machine, type MachineDocument } from '../simulator/machine';
import type { Session } from '../simulator/session';
import type { LibraryStore } from './library-db';
import { cleanName } from './paths';
import { LIMITS } from './project-zip';

export interface Entry extends Machine {
  /** When it was deleted. It can be recovered until the user empties the list. */
  deleted: string | null;
}

export interface LibraryState {
  /** `readonly`: another window is using the project. */
  phase: 'loading' | 'ready' | 'readonly' | 'unavailable';
  machines: Entry[];
  /** The one of the session, or null if that one is only provisional. */
  active: string | null;
  /** Why the last action failed. */
  error: string | null;
  /** Why the last change is not stored, although it is here. */
  unsaved: string | null;
  /** The last one deleted, to take it back. */
  last: { id: string; name: string; wasActive: boolean } | null;
}

interface Saved {
  version: 1;
  active: string | null;
  machines: { document: MachineDocument; deleted: string | null }[];
}

export const MAX_MACHINES = 32;
const MAX_DELETED = 100;

const isLive = ({ deleted }: Entry) => deleted === null;
const now = () => new Date().toISOString();
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function readSaved(value: unknown): Entry[] {
  const { version, machines } = value as Partial<Saved>;
  if (version !== 1) throw new Error('la biblioteca es de una versión más nueva de la aplicación');
  if (!Array.isArray(machines)) throw new Error('la biblioteca está dañada');
  const entries = machines.map(({ document, deleted }) => ({ ...readDocument(document), deleted: typeof deleted === 'string' ? deleted : null }));
  if (new Set(entries.map(({ identity }) => identity.id)).size < entries.length) throw new Error('la biblioteca está dañada');
  return entries;
}

/** The machines of the project. The session has the one in use: the library
 * follows it, and only asks it to change to another. */
export class Library {
  private state: LibraryState = { phase: 'loading', machines: [], active: null, error: null, unsaved: null, last: null };
  private readonly listeners = new Set<() => void>();
  private store: LibraryStore | null = null;
  /** Actions go one after another. */
  private turn: Promise<unknown> = Promise.resolve();
  /** The machines are being replaced, so the session is ahead of the list. */
  private replacing = false;
  /** There are changes that are not stored. */
  private pending = false;

  constructor(
    private readonly session: Session,
    private readonly open: () => Promise<LibraryStore>,
  ) {}

  readonly getState = (): LibraryState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Never fails: without a library, the session still has its machine. */
  async start(writable: boolean): Promise<void> {
    try {
      this.store = await this.open();
      const saved = await this.store.read();
      const machines = saved === undefined ? [] : readSaved(saved);
      this.set({ machines, phase: writable ? 'ready' : 'readonly' });
      const last = machines.find((entry) => isLive(entry) && entry.identity.id === (saved as Saved).active);
      // The browser has forgotten which one was in use, but the library has not.
      if (last && !this.session.remembersMachine) await this.use(last.identity.id);
      this.follow(true);
      this.session.subscribe(() => this.follow());
    } catch (error) {
      // What could not be read is left as it is.
      const text = `No se puede usar la biblioteca de máquinas: ${message(error)}. La máquina en uso sí funciona.`;
      this.fail(text);
      this.session.addNotice(text);
    }
  }

  /** There is no library in this page. */
  fail(error: string): void {
    this.set({ phase: 'unavailable', error });
  }

  /** Something would be lost by closing the page. */
  get isPending(): boolean {
    return this.pending;
  }

  live(): Entry[] {
    return this.state.machines.filter(isLive);
  }

  /** What an exported project has, with the one in use. */
  exported(): Machine[] {
    const machines = this.live().map(({ config, identity }) => ({ config, identity }));
    const { config, identity } = this.session.getState();
    // Unless it is only provisional and there is no room.
    if (machines.length < LIMITS.machines && !machines.some((machine) => machine.identity.id === identity.id)) machines.unshift({ config, identity });
    return machines;
  }

  /** A new one, with the initial values. It is not put in use. */
  create(name: string): Promise<boolean> {
    return this.action(() => {
      const { isa } = this.session.getState().config;
      this.add({ config: { ...INITIAL, isa }, identity: newIdentity(this.validName(name)) });
    });
  }

  duplicate(id: string): Promise<boolean> {
    return this.action(() => {
      const { config, identity } = this.find(id);
      const names = this.live().map((entry) => entry.identity.name);
      let name = '';
      for (let n = 1; name === '' || names.includes(name); n++) {
        const mark = ` (copia${n > 1 ? ` ${n}` : ''})`;
        // By characters: half an emoji is not a name.
        const letters = Array.from(identity.name);
        while (letters.join('').length + mark.length > MAX_NAME) letters.pop();
        name = letters.join('') + mark;
      }
      this.add({ config, identity: { ...identity, ...newIdentity(name), description: identity.description } }, id);
    });
  }

  rename(id: string, name: string): Promise<boolean> {
    return this.action(() => {
      const valid = this.validName(name);
      this.find(id);
      if (id === this.state.active) this.session.setIdentity({ name: valid });
      else this.update(id, (entry) => ({ ...entry, identity: { ...entry.identity, name: valid } }));
    });
  }

  /** Puts a machine in use. The program decides its architecture, and starts again. */
  use(id: string): Promise<boolean> {
    return this.action(() => this.putInUse(id));
  }

  remove(id: string): Promise<boolean> {
    return this.action(async () => {
      const { identity } = this.find(id);
      const live = this.live();
      const index = live.findIndex((entry) => entry.identity.id === id);
      const next = live[index + 1] ?? live[index - 1];
      if (!next) throw new Error('Tiene que haber al menos una máquina');
      const wasActive = id === this.state.active;
      if (wasActive) await this.putInUse(next.identity.id);
      this.update(id, (entry) => ({ ...entry, deleted: now() }));
      this.set({ last: { id, name: identity.name, wasActive } });
    });
  }

  restore(id: string): Promise<boolean> {
    return this.action(async () => {
      const entry = this.state.machines.find(({ identity }) => identity.id === id);
      if (!entry) throw new Error('La máquina ya no está');
      if (!isLive(entry)) {
        this.checkRoom();
        this.update(id, (found) => ({ ...found, deleted: null }));
      }
      const { last } = this.state;
      if (last?.id !== id) return;
      this.set({ last: null });
      if (last.wasActive) await this.putInUse(id);
    });
  }

  /** Deletes for good those that were deleted. */
  empty(): Promise<boolean> {
    return this.action(() => {
      this.set({ last: null });
      this.change(this.live());
    });
  }

  /** Changes all the machines for others, with `apply` for the session. Those
   * there were are not lost: they can be recovered. */
  replace(machines: Machine[], apply: () => Promise<unknown>): Promise<void> {
    return this.exclusive(async () => {
      this.replacing = true;
      try {
        await apply();
      } finally {
        this.replacing = false;
        const live = machines.map(({ config, identity }): Entry => ({ config, identity, deleted: null }));
        const contents = new Set(live.map(contentOf));
        const ids = new Set(live.map(({ identity }) => identity.id));
        const kept: Entry[] = [];
        const old = this.state.machines;
        for (const entry of [...old.filter((item) => !isLive(item)), ...old.filter(isLive)]) {
          const content = contentOf(entry);
          if (contents.has(content)) continue;
          contents.add(content);
          const identity = ids.has(entry.identity.id) ? { ...entry.identity, id: crypto.randomUUID() } : entry.identity;
          ids.add(identity.id);
          kept.push({ config: entry.config, identity, deleted: entry.deleted ?? now() });
        }
        this.set({ last: null });
        if (this.state.phase !== 'unavailable') this.change([...live, ...kept]);
        this.follow();
      }
    });
  }

  /** Stores what is pending. */
  async save(): Promise<void> {
    if (!this.pending) return;
    const { machines, active } = this.state;
    const saved: Saved = { version: 1, active, machines: machines.map((entry) => ({ document: toDocument(entry), deleted: entry.deleted })) };
    try {
      await this.store!.write(saved);
      // It may have changed while it was being stored.
      if (this.state.machines !== machines || this.state.active !== active) return;
      this.pending = false;
      if (this.state.unsaved !== null) this.set({ unsaved: null });
    } catch (error) {
      this.set({ unsaved: `No se ha podido guardar la biblioteca de máquinas: ${message(error)}` });
    }
  }

  dismissError(): void {
    this.set({ error: null });
  }

  dismissLast(): void {
    this.set({ last: null });
  }

  private async putInUse(id: string): Promise<void> {
    const { config, identity } = this.find(id);
    if (id === this.state.active) return;
    const { isa: _, ...chosen } = config;
    if (this.session.getState().phase !== 'crashed') {
      const problem = (await this.session.checkMachine({ ...chosen, isa: this.session.getState().config.isa })).find(({ severity }) => severity === 'error');
      if (problem) throw new Error(`«${identity.name}» no se puede usar con este programa. ${problem.message}`);
    }
    if (!(await this.session.setConfig(chosen, identity))) throw new Error(`«${identity.name}» no se puede usar. ${this.session.getState().error ?? ''}`.trim());
  }

  /** The machine of the session goes to the list, with what was changed in it. */
  private follow(isStart = false): void {
    if (this.replacing || this.state.phase === 'unavailable' || this.state.phase === 'loading') return;
    if (this.session.isMachineProvisional) {
      if (this.state.active !== null) this.set({ active: null });
      return;
    }
    const { config, identity } = this.session.getState();
    const { id } = identity;
    const { machines, active } = this.state;
    const known = machines.find((entry) => entry.identity.id === id);
    if (known && isLive(known) && known.identity === identity && known.config === config && active === id) return;
    const isSame = known && isLive(known) && contentOf(known) === contentOf({ config, identity }) && sameMachine(known.config, config);
    const entry: Entry = { config, identity, deleted: null };
    let next = known ? machines.map((item) => (item === known ? entry : item)) : [...machines, entry];
    // More could not be exported.
    const said: string[] = [];
    if (next.filter(isLive).length > LIMITS.machines) {
      const extra = machines.findLast((item) => isLive(item) && item !== known)!;
      next = next.map((item) => (item === extra ? { ...item, deleted: now() } : item));
      said.push(`No caben más máquinas: «${extra.identity.name}» está en «Recuperar».`);
    }
    // Another window, or an earlier version, changed it without the library:
    // what the library had can be recovered.
    if (isStart && known && contentOf(known) !== contentOf(entry)) {
      next.push({ ...known, identity: { ...known.identity, id: crypto.randomUUID() }, deleted: now() });
      said.push(`«${identity.name}» no estaba igual en la biblioteca de máquinas. Se usa la última que guardó el navegador; la otra está en «Recuperar».`);
    }
    if (isSame && active === id && !this.pending) this.set({ machines: next });
    else this.change(next, id);
    // It comes back here, so the list has to be ready.
    for (const text of said) this.session.addNotice(text);
  }

  private find(id: string): Entry {
    const entry = this.live().find(({ identity }) => identity.id === id);
    if (!entry) throw new Error('La máquina ya no está');
    return entry;
  }

  private validName(name: string): string {
    const valid = cleanName(name);
    if (valid === '' || valid.length > MAX_NAME) throw new Error(`El nombre debe tener entre 1 y ${MAX_NAME} caracteres`);
    return valid;
  }

  private checkRoom(): void {
    if (this.live().length >= MAX_MACHINES) throw new Error(`No caben más de ${MAX_MACHINES} máquinas`);
  }

  private add(machine: Machine, after?: string): void {
    this.checkRoom();
    const machines = [...this.state.machines];
    const index = machines.findIndex(({ identity }) => identity.id === after);
    machines.splice(index < 0 ? machines.length : index + 1, 0, { ...machine, deleted: null });
    this.change(machines);
  }

  private update(id: string, change: (entry: Entry) => Entry): void {
    this.change(this.state.machines.map((entry) => (entry.identity.id === id ? change(entry) : entry)));
  }

  private change(machines: Entry[], active = this.state.active): void {
    const deleted = machines.filter((entry) => !isLive(entry)).sort((a, b) => (a.deleted! < b.deleted! ? -1 : 1));
    const lost = deleted.slice(0, Math.max(0, deleted.length - MAX_DELETED));
    this.pending = this.state.phase === 'ready';
    this.set({ machines: machines.filter((entry) => !lost.includes(entry)), active });
    void this.save();
    if (lost.length === 0) return;
    const text = `Solo se conservan ${MAX_DELETED} máquinas borradas: se han quitado las más antiguas`;
    // Which ones, only the first time: the notice would grow without end.
    if (this.session.getState().notice?.includes(text)) return;
    const some = lost.slice(0, 3).map(({ identity }) => `«${identity.name}»`).join(', ');
    this.session.addNotice(`${text}, ${some}${lost.length > 3 ? ` y ${lost.length - 3} más` : ''}.`);
  }

  private exclusive<T>(action: () => Promise<T>): Promise<T> {
    const next = this.turn.then(action);
    this.turn = next.catch(() => undefined);
    return next;
  }

  private action(action: () => Promise<void> | void): Promise<boolean> {
    return this.exclusive(async () => {
      try {
        this.set({ error: null });
        await action();
        return true;
      } catch (error) {
        this.set({ error: message(error) });
        return false;
      }
    });
  }

  private set(change: Partial<LibraryState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

/** Subscribes to one part of the library, which must be a stable value. */
export function useLibrary<T>(library: Library, select: (state: LibraryState) => T): T {
  return useSyncExternalStore(library.subscribe, () => select(library.getState()));
}
