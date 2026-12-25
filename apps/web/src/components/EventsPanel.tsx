import { count, describeEvent, describeOrigin, EVENT_TEXT } from '../simulator/format';
import { EVENT_KINDS } from '../simulator/protocol.generated';
import { useSession, type Session } from '../simulator/session';
import type { TraceLevel } from '../workers/protocol';

const VISIBLE = 60;

const LEVELS: Record<TraceLevel, string> = {
  full: 'Completa',
  summary: 'Solo totales',
  off: 'Apagada',
};

export function EventsPanel({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const trace = useSession(session, (state) => state.trace);
  const events = snapshot?.events.slice(-VISIBLE).toReversed() ?? [];
  const totals = snapshot ? EVENT_KINDS.filter((kind) => snapshot.counts[kind] > 0) : [];
  return (
    <section className="panel events" aria-labelledby="eventos">
      <header>
        <h2 id="eventos">Eventos</h2>
        <label className="dim">
          Traza{' '}
          <select value={trace} onChange={(event) => void session.setTrace(event.target.value as TraceLevel)}>
            {Object.entries(LEVELS).map(([level, text]) => (
              <option key={level} value={level}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </header>
      {trace === 'off' ? (
        <p className="empty">No se guarda lo que ocurre, así que las conexiones usadas no se iluminan.</p>
      ) : trace === 'summary' ? (
        totals.length === 0 ? (
          <p className="empty">Aquí aparecerá cuántas veces ocurre cada cosa.</p>
        ) : (
          <div className="scroll" tabIndex={0} role="region" aria-label="Totales de eventos">
            {!snapshot!.countsEverything && <p className="dim">Falta lo que ocurrió con la traza apagada. Reinicia para contarlo todo.</p>}
            <dl className="totals">
              {totals.map((kind) => (
                <div key={kind}>
                  <dt>{EVENT_TEXT[kind]}</dt>
                  <dd>{count(snapshot!.counts[kind])}</dd>
                </div>
              ))}
            </dl>
          </div>
        )
      ) : events.length === 0 ? (
        <p className="empty">Aquí aparecerá cada cambio de la máquina.</p>
      ) : (
        <div className="scroll" tabIndex={0} role="region" aria-label="Lista de eventos">
          <ol>
            {events.map((event) => {
              const origin = describeOrigin(event);
              return (
                <li key={event.sequence} data-kind={event.kind}>
                  <span className="dim">
                    {count(event.cycle)} {event.phase}
                    {event.by && ` · instrucción n.º ${count(event.by.id + 1)}`}
                  </span>
                  {describeEvent(event)}
                  {origin && <span className="dim">{origin}</span>}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
