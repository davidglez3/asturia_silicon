import { describeEvent } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';
import { Diagram } from './Diagram';

/** Text equivalent of what the views show. */
function Narration({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  if (!snapshot || snapshot.machine.cycles + snapshot.recent.length === 0) {
    return <p className="narration">Pulsa «Microfase» para ver qué ocurre en cada paso.</p>;
  }
  if (snapshot.aggregated) {
    return (
      <p className="narration">
        Actividad agregada: a esta velocidad se resaltan los componentes usados en los últimos
        ciclos, no cada paso.
      </p>
    );
  }
  return (
    <p className="narration">
      {snapshot.recent.length > 0
        ? `${snapshot.recent.map(describeEvent).join('. ')}.`
        : 'Sin cambios visibles en esta microfase.'}
    </p>
  );
}

export function Viewport({ session }: { session: Session }) {
  return (
    <section className="viewport" aria-label="Vista de la máquina">
      <Diagram session={session} />
      <Narration session={session} />
    </section>
  );
}
