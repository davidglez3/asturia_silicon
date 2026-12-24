import { count, describeEvent } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';

const VISIBLE = 60;

export function EventsPanel({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const events = snapshot?.events.slice(-VISIBLE).toReversed() ?? [];
  return (
    <section className="panel events" aria-labelledby="eventos">
      <header>
        <h2 id="eventos">Eventos</h2>
        <span className="dim">los más recientes primero</span>
      </header>
      {events.length === 0 ? (
        <p className="empty">Aquí aparecerá cada cambio de la máquina.</p>
      ) : (
        <div className="scroll" tabIndex={0} role="region" aria-label="Lista de eventos">
          <ol>
            {events.map((event) => (
              <li key={event.sequence} data-kind={event.kind}>
                <span className="dim">
                  {count(event.cycle)} {event.phase}
                </span>
                {describeEvent(event)}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
