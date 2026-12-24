import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Detail } from '../rendering/model';
import type { Kept } from './Board3D';
import { describeEvent } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';
import { Boundary } from './Boundary';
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

interface Props {
  session: Session;
  /** Scale that the user has asked for. */
  jump: { detail: Detail };
  detail: Detail;
  onDetail(detail: Detail): void;
  /** Something has been selected in the scene. */
  onInspect(): void;
}

export function Viewport({ session, jump, detail, onDetail, onInspect }: Props) {
  const pipelined = useSession(session, (state) => state.config.cpu !== 'multicycle');
  const [machineMode, setMode] = useState<'2d' | '3d'>('3d');
  /** Shown by default as soon as that processor is chosen. */
  const [stages, setStages] = useState(true);
  useEffect(() => {
    if (!pipelined) setStages(true);
  }, [pipelined]);
  const mode = pipelined && stages ? 'pipeline' : machineMode;
  const [Board3D, setBoard3D] = useState(loadBoard);
  const kept = useRef<Kept>({ labels: true, isolated: false, place: null, jump: null });
  const [notice, setNotice] = useState<string | null>(null);

  // Asking for a scale of the computer shows it, whatever was on screen.
  const [seen, setSeen] = useState(jump);
  if (seen !== jump) {
    setSeen(jump);
    if (notice) setBoard3D(loadBoard);
    setNotice(null);
    if (pipelined) setStages(false);
    setMode('3d');
  }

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
    <section className="viewport" data-mode={mode} aria-label="Vista de la máquina">
      <div className="group views" role="group" aria-label="Tipo de vista">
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
        <Diagram session={session} onInspect={onInspect} />
      ) : (
        <Boundary onError={() => fallBack('No se ha podido cargar la vista 3D.')}>
          <Suspense fallback={<p className="canvas3d">Cargando la vista 3D…</p>}>
            <Board3D session={session} jump={jump} detail={detail} onDetail={onDetail} onInspect={onInspect} onUnavailable={fallBack} kept={kept} />
          </Suspense>
        </Boundary>
      )}
      <Narration session={session} />
    </section>
  );
}
