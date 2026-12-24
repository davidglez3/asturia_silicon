import { useEffect, useRef, useState } from 'react';
import type { Detail } from '../rendering/model';
import { BoardView } from '../rendering/view';
import { useSession, type Session } from '../simulator/session';

interface Props {
  session: Session;
  /** 3D cannot be shown; the reason is for the user. */
  onUnavailable(reason: string): void;
}

export default function Board3D({ session, onUnavailable }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<BoardView | null>(null);
  const unavailable = useRef(onUnavailable);
  const [detail, setDetail] = useState<Detail>('system');
  const [labels, setLabels] = useState(true);
  const [isolated, setIsolated] = useState(false);
  const selected = useSession(session, (state) => state.selected);

  useEffect(() => {
    unavailable.current = onUnavailable;
  }, [onUnavailable]);

  useEffect(() => {
    let created: BoardView;
    try {
      created = new BoardView(host.current!, {
        select: (id) => session.select(id),
        detail: setDetail,
        lost: () => unavailable.current('La tarjeta gráfica ha dejado de responder.'),
      });
    } catch {
      unavailable.current('Este navegador no puede mostrar gráficos 3D (WebGL2).');
      return;
    }
    view.current = created;
    let shown = session.getState().snapshot;
    const show = () => {
      const { snapshot, speed, running } = session.getState();
      created.update(snapshot, running ? speed : null);
    };
    show();
    const unsubscribe = session.subscribe(() => {
      const { snapshot } = session.getState();
      if (snapshot === shown) return;
      shown = snapshot;
      show();
    });
    return () => {
      unsubscribe();
      view.current = null;
      created.dispose();
    };
  }, [session]);

  useEffect(() => view.current?.select(selected), [selected]);
  useEffect(() => view.current?.isolate(isolated ? selected : null), [isolated, selected]);
  useEffect(() => view.current?.setLabels(labels), [labels]);

  return (
    <div className="board3d">
      <div className="buttons" role="group" aria-label="Cámara y visibilidad">
        <div className="group" role="group" aria-label="Nivel de detalle">
          <button aria-pressed={detail === 'system'} onClick={() => view.current?.show('system')}>
            Sistema
          </button>
          <button aria-pressed={detail === 'cpu'} onClick={() => view.current?.show('cpu')}>
            Interior de la CPU
          </button>
        </div>
        <button onClick={() => view.current?.focus(selected)}>Centrar selección</button>
        <button aria-pressed={isolated} onClick={() => setIsolated(!isolated)}>
          Aislar selección
        </button>
        <button aria-pressed={labels} onClick={() => setLabels(!labels)}>
          Etiquetas
        </button>
        <div className="group" role="group" aria-label="Mover la cámara">
          <button aria-label="Girar a la izquierda" onClick={() => view.current?.orbit(-Math.PI / 8)}>
            ↶
          </button>
          <button aria-label="Girar a la derecha" onClick={() => view.current?.orbit(Math.PI / 8)}>
            ↷
          </button>
          <button aria-label="Acercar" onClick={() => view.current?.zoom(0.8)}>
            +
          </button>
          <button aria-label="Alejar" onClick={() => view.current?.zoom(1.25)}>
            −
          </button>
        </div>
      </div>
      <div className="canvas3d" ref={host} data-testid="canvas3d" />
      <ul className="legend" aria-label="Leyenda">
        <li data-level="1">1: alto y claro</li>
        <li data-level="0">0: bajo y verde</li>
        <li data-level="Z">Z: casi plano y gris</li>
        <li data-level="X">X: rojo, conflicto</li>
        <li>En la RAM, una celda clara es una palabra distinta de 0</li>
      </ul>
    </div>
  );
}
