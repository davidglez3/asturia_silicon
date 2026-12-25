// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CachePanel } from '../../src/components/CachePanel';
import { MachineDialog } from '../../src/components/MachineDialog';
import { INITIAL, newIdentity, type Notice } from '../../src/simulator/machine';
import type { Session, SessionState } from '../../src/simulator/session';

/** What the components use of a session. */
function fake(first: object, methods: object = {}) {
  let state = first as SessionState;
  const listeners = new Set<() => void>();
  const session = {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ...methods,
  } as unknown as Session;
  const set = (change: object) =>
    act(() => {
      state = { ...state, ...change } as SessionState;
      listeners.forEach((listener) => listener());
    });
  return { session, set };
}

afterEach(cleanup);

describe('CachePanel', () => {
  const at = (cycles: number, lines: number, aggregated = true) => ({
    aggregated,
    recent: [],
    machine: { cycles, retired: 1 },
    caches: { code: null, data: { sets: lines, ways: 1, lineBytes: 4, hits: 0, misses: 0, lines: Array.from({ length: lines }, () => null) } },
  });

  it('rests between updates of a big cache, but never stays in the past', () => {
    const { session, set } = fake({ running: true, snapshot: at(1, 256) });
    const { container } = render(<CachePanel session={session} />);
    const says = (cycles: number) => expect(container.textContent).toContain(`${cycles} ciclos`);
    set({ snapshot: at(20, 256) });
    says(20);
    set({ snapshot: at(30, 256) });
    says(20);
    set({ running: false });
    says(30);
    // A slow execution, or a small cache, is always up to date.
    set({ running: true, snapshot: at(40, 256, false) });
    says(40);
    set({ snapshot: at(50, 8) });
    says(50);
    set({ snapshot: at(60, 8) });
    says(60);
  });
});

describe('MachineDialog', () => {
  it('does not keep a notice about a value that is no longer there', async () => {
    const bad: Notice = { parameter: 'memory.waitStates', code: 'x', severity: 'error', message: 'No cabe', proposal: null };
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    const { session } = fake({ config: INITIAL, identity: newIdentity() }, { checkMachine: async () => [bad] });
    render(<MachineDialog session={session} open onLibrary={() => undefined} onClose={() => {}} />);
    const field = screen.getByLabelText('Espera de la RAM');
    await act(async () => fireEvent.change(field, { target: { value: '300' } }));
    expect((await screen.findByRole('alert')).textContent).toContain('No cabe');
    await act(async () => fireEvent.change(field, { target: { value: '' } }));
    expect(screen.queryByText(/No cabe/)).toBeNull();
  });

  it('never writes over another machine that was put in use meanwhile', async () => {
    const [setConfig, setIdentity, onClose] = [vi.fn(async () => true), vi.fn(), vi.fn()];
    const a = { ...newIdentity('A'), description: 'La primera' };
    const { session, set } = fake({ config: INITIAL, identity: a }, { checkMachine: async () => [], setConfig, setIdentity });
    render(<MachineDialog session={session} open onLibrary={() => undefined} onClose={onClose} />);
    await act(async () => fireEvent.change(screen.getByLabelText('Espera de la RAM'), { target: { value: '3' } }));
    const apply = () => act(async () => fireEvent.submit(screen.getByText('Aplicar').closest('form')!));
    set({ identity: newIdentity('B'), config: { ...INITIAL, waitStates: 1 } });
    await apply();
    expect(screen.getByRole('alert').textContent).toContain('La máquina en uso, «B», ya no es la que se abrió aquí');
    expect([setConfig, setIdentity, onClose].map((method) => method.mock.calls.length)).toEqual([0, 0, 0]);
    // The same identifier is not enough: an import may bring another version.
    set({ identity: a });
    await apply();
    expect(setConfig).not.toHaveBeenCalled();
    // With its own in use again, the values go with their name, at once.
    set({ config: { ...INITIAL, isa: 'rv32i' } });
    await apply();
    const { isa: _, ...values } = INITIAL;
    expect(setConfig).toHaveBeenCalledWith({ ...values, waitStates: 3 }, a);
    expect(setIdentity).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('checks the draft again before applying it', async () => {
    const bad: Notice = { parameter: 'memory.waitStates', code: 'x', severity: 'error', message: 'No cabe', proposal: null };
    let answer: Notice[] = [];
    const setConfig = vi.fn(async () => true);
    const checkMachine = vi.fn(async () => answer);
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    const { session } = fake({ config: INITIAL, identity: newIdentity() }, { checkMachine, setConfig, setIdentity: vi.fn() });
    const onClose = vi.fn();
    render(<MachineDialog session={session} open onLibrary={() => undefined} onClose={onClose} />);
    await act(async () => fireEvent.change(screen.getByLabelText('Espera de la RAM'), { target: { value: '4' } }));
    // What is on the screen said that it was possible.
    answer = [bad];
    await act(async () => fireEvent.submit(screen.getByText('Aplicar').closest('form')!));
    expect(setConfig).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('No cabe');
    answer = [];
    await act(async () => fireEvent.submit(screen.getByText('Aplicar').closest('form')!));
    expect(setConfig).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
