import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { isLab, useSpaces, type SpaceId, type Spaces } from '../spaces/spaces';
import { describeEvent } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';
import { Boundary } from './Boundary';
import { Diagram } from './Diagram';
import { PipelineView } from './PipelineView';

/** `lazy` remembers a failed download, so each attempt needs a new one. */
const loadBoard = () => lazy(() => import('./Board3D'));
/** The same one for every space: a new one would make React wait again. */
let board = loadBoard();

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
  spaces: Spaces;
  /** It does not change: each space has its own view. */
  space: SpaceId;
}

export function Viewport({ session, spaces, space }: Props) {
  const { scale, view: machineMode, stages } = useSpaces(spaces, (state) => state.spaces[space]);
  const jump = useSpaces(spaces, (state) => state.jumps[space]);
  const detail = isLab(scale) ? 'system' : scale;
  const onInspect = useCallback(() => spaces.show('hardware', true), [spaces]);
  const onDetail = useCallback((next: typeof detail) => spaces.followScale(next), [spaces]);
  const pipelined = useSession(session, (state) => state.config.cpu !== 'multicycle');
  // Shown by default as soon as that processor is chosen.
  useEffect(() => {
    if (!pipelined && !stages) spaces.change({ stages: true });
  }, [pipelined, stages, spaces]);
  const mode = pipelined && stages ? 'pipeline' : machineMode;
  const [Board3D, setBoard3D] = useState(() => board);
  const [kept] = useState(() => spaces.camera(space));
  const [notice, setNotice] = useState<string | null>(null);

  // Asking for a scale of the computer shows it, whatever was on screen.
  const [seen, setSeen] = useState(jump);
  if (seen !== jump) {
    setSeen(jump);
    if (notice) setBoard3D(() => board);
    setNotice(null);
  }

  const fallBack = useCallback((reason: string) => {
    board = loadBoard();
    spaces.change({ view: '2d' });
    setNotice(`${reason} Se muestra el esquema, que contiene la misma información.`);
  }, [spaces]);
  const choose = (next: '2d' | '3d') => {
    if (notice) setBoard3D(() => board);
    setNotice(null);
    spaces.change({ view: next, ...(pipelined && { stages: false }) });
  };

  return (
    <section className="viewport" data-mode={mode} aria-label="Vista de la máquina">
      <div className="group views" role="group" aria-label="Tipo de vista">
        {pipelined && (
          <button aria-pressed={mode === 'pipeline'} onClick={() => spaces.change({ stages: true })}>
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
