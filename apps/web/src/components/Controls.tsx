import { count, describeFault } from '../simulator/format';
import { useSession, type Session, type SessionState } from '../simulator/session';
import type { Speed } from '../workers/protocol';

const SPEEDS: [Speed, string][] = [
  [0.5, '1 ciclo cada 2 s'],
  [1, '1 ciclo/s'],
  [2, '2 ciclos/s'],
  [5, '5 ciclos/s'],
  [10, '10 ciclos/s'],
  [100, '100 ciclos/s'],
  [10_000, '10.000 ciclos/s'],
  [1_000_000, '1.000.000 ciclos/s'],
  ['max', 'Máxima'],
];

function statusText({ phase, running, stop, snapshot, diagnostics }: SessionState): string {
  if (phase === 'loading') return 'Cargando el simulador…';
  if (phase === 'crashed') return 'Simulador detenido por un error';
  const errors =
    diagnostics.length === 0
      ? null
      : `El programa tiene ${diagnostics.length === 1 ? 'un error' : `${diagnostics.length} errores`}`;
  // Errors in the text do not stop the program already loaded.
  if (running) return errors ? `En marcha el programa anterior. ${errors}` : 'En marcha';
  if (errors) return errors;
  if (stop === 'halted') return 'Programa terminado';
  if (stop === 'breakpoint') return 'Detenido en un breakpoint';
  if (stop === 'faulted') {
    const fault = snapshot?.machine.fault;
    return `Fallo: ${fault ? describeFault(fault) : 'la máquina se ha detenido'}`;
  }
  return snapshot && snapshot.machine.cycles > 0 ? 'En pausa' : 'Listo para ejecutar';
}

export function Controls({ session }: { session: Session }) {
  const ready = useSession(session, (state) => state.phase === 'ready');
  const running = useSession(session, (state) => state.running);
  const speed = useSession(session, (state) => state.speed);
  const status = useSession(session, statusText);
  const finished = useSession(
    session,
    ({ dirty, stop }) => !dirty && (stop === 'halted' || stop === 'faulted'),
  );
  const machine = useSession(session, (state) => state.snapshot?.machine);
  const cannotAdvance = !ready || finished;

  return (
    <section className="controls" id="ejecucion" aria-label="Ejecución" tabIndex={-1}>
      <div className="buttons">
        <button
          className="primary"
          disabled={cannotAdvance}
          title="F8"
          onClick={() => void session.toggleRun()}
        >
          {running ? 'Pausar' : 'Ejecutar'}
        </button>
        <button disabled={!ready} onClick={() => void session.reset()}>
          Reiniciar
        </button>
        <div className="group" role="group" aria-label="Avanzar paso a paso">
          <button
            disabled={cannotAdvance}
            title="F9"
            onClick={() => void session.step('phase')}
          >
            Microfase
          </button>
          <button
            disabled={cannotAdvance}
            title="Mayús + F9"
            onClick={() => void session.step('cycle')}
          >
            Ciclo
          </button>
          <button
            disabled={cannotAdvance}
            title="F10"
            onClick={() => void session.step('instruction')}
          >
            Instrucción
          </button>
        </div>
        <label>
          Velocidad
          <select
            value={String(speed)}
            onChange={({ target }) =>
              session.setSpeed(target.value === 'max' ? 'max' : Number(target.value))
            }
          >
            {SPEEDS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="status">
        <p role="status">{status}</p>
        <dl>
          <div>
            <dt>Ciclos</dt>
            <dd data-testid="cycles">{count(machine?.cycles ?? 0)}</dd>
          </div>
          <div>
            <dt>Instrucciones</dt>
            <dd data-testid="retired">{count(machine?.retired ?? 0)}</dd>
          </div>
          <div>
            <dt>A continuación</dt>
            <dd data-testid="next">
              {machine?.status === 'running' ? [machine.stage, machine.phase].filter(Boolean).join(' · ') : '—'}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
