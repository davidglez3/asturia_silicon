import { Component, lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { describeEvent } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';
import { Diagram } from './Diagram';
import { PipelineView } from './PipelineView';

/** `lazy` remembers a failed download, so each attempt needs a new one. */
const loadBoard = () => lazy(() => import('./Board3D'));

/** Text equivalent of what the views show. */
function Narration({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const running = useSession(session, (state) => state.running);
  // Announced step by step, but not while it changes continuously.
  const live = running ? 'off' : 'polite';
  if (!snapshot || snapshot.machine.cycles + snapshot.recent.length === 0) {
    return <p className="narration" aria-live={live}>Pulsa «Microfase» para ver qué ocurre en cada paso.</p>;
  }
  if (snapshot.aggregated) {
    return (
      <p className="narration" aria-live={live}>
        Actividad agregada: a esta velocidad se resaltan los componentes usados en los últimos
        ciclos, no cada paso.
      </p>
    );
  }
  return (
    <p className="narration" aria-live={live}>
      {snapshot.recent.length > 0
        ? `${snapshot.recent.map(describeEvent).join('. ')}.`
        : 'Sin cambios visibles en esta microfase.'}
    </p>
  );
}

/** Falls back to the diagram if the 3D view fails or cannot be downloaded. */
class Boundary extends Component<{ children: ReactNode; onError(): void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Viewport({ session }: { session: Session }) {
  const pipelined = useSession(session, (state) => state.config.cpu !== 'multicycle');
  const [machineMode, setMode] = useState<'2d' | '3d'>('3d');
  /** Shown by default as soon as that processor is chosen. */
  const [stages, setStages] = useState(true);
  useEffect(() => {
    if (!pipelined) setStages(true);
  }, [pipelined]);
  const mode = pipelined && stages ? 'pipeline' : machineMode;
  const [Board3D, setBoard3D] = useState(loadBoard);
  const [notice, setNotice] = useState<string | null>(null);

  const fallBack = useCallback((reason: string) => {
    setMode('2d');
    setNotice(`${reason} Se muestra el esquema, que contiene la misma información.`);
  }, []);
  const choose = (next: '2d' | '3d') => {
    if (notice) setBoard3D(loadBoard);
    setNotice(null);
    if (pipelined) setStages(false);
    setMode(next);
  };

  return (
    <section className="viewport" aria-label="Vista de la máquina">
      <div className="group" role="group" aria-label="Tipo de vista">
        {pipelined && (
          <button aria-pressed={mode === 'pipeline'} onClick={() => setStages(true)}>
            Etapas
          </button>
        )}
        <button aria-pressed={mode === '2d'} onClick={() => choose('2d')}>
          Esquema
        </button>
        <button aria-pressed={mode === '3d'} onClick={() => choose('3d')}>
          3D
        </button>
      </div>
      {notice && mode === '2d' && (
        <p className="notice" role="alert">
          {notice}
        </p>
      )}
      {mode === 'pipeline' ? (
        <PipelineView session={session} />
      ) : mode === '2d' ? (
        <Diagram session={session} />
      ) : (
        <Boundary onError={() => fallBack('No se ha podido cargar la vista 3D.')}>
          <Suspense fallback={<p className="canvas3d">Cargando la vista 3D…</p>}>
            <Board3D session={session} onUnavailable={fallBack} />
          </Suspense>
        </Boundary>
      )}
      <Narration session={session} />
    </section>
  );
}
