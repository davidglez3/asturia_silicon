import { useEffect, useRef, useState } from 'react';
import type { Detail } from '../rendering/model';
import { Vector3 } from 'three';
import { BoardView, type Place, type ViewEvents } from '../rendering/view';
import type { Kept } from '../spaces/spaces';
import { useSession, type Session } from '../simulator/session';

const placeOf = ({ place }: Kept): Place | null => {
  if (!place) return null;
  const { position, target } = place.pose;
  return { detail: place.detail, pose: { position: new Vector3().copy(position), target: new Vector3().copy(target) } };
};

interface Props {
  session: Session;
  /** Scale that the user has asked for. */
  jump: { detail: Detail };
  /** Scale that is on screen, or on its way. */
  detail: Detail;
  onDetail(detail: Detail): void;
  /** Something has been selected in the scene. */
  onInspect(): void;
  /** 3D cannot be shown; the reason is for the user. */
  onUnavailable(reason: string): void;
  /** What the user had chosen, for when the view is opened again. */
  kept: { current: Kept };
}

/** What each view is, so that nobody takes an illustration for data. */
const NOTES: Record<Detail, string> = {
  system: 'Placa micro-ATX de ejemplo, inspirada en modelos comerciales. Las piezas más pequeñas están algo ampliadas. Las luces, los buses y la pantalla muestran datos del motor.',
  die: 'Ilustración basada en chips reales. No es el plano de esta CPU ni muestra datos. El silicio se enseña dado la vuelta: en un encapsulado como este va boca abajo y solo se vería el dorso liso.',
  cpu: 'Esquema funcional. Bits, buses y conexiones salen del motor; el tamaño no significa nada. «Resultado» guarda lo que sale de la ALU o de la memoria hasta que se escribe; en el pipeline representa los registros que separan las etapas. La comparación de un salto y la dirección a la que lleva no se dibujan; tampoco de dónde sale el dato de un STORE cuando llega por forwarding.',
};

/** A view and what it draws on. */
interface Drawing {
  view: BoardView | null;
  host: HTMLElement;
  key: HTMLElement;
}

/** Building the board takes a second: the last one waits to be used again, but
 * does not hold the memory of the graphics card for ever. */
const IDLE_MS = 120_000;
let idle: Drawing | null = null;
let expiry = 0;

function take(): Drawing {
  clearTimeout(expiry);
  const drawing = idle;
  idle = null;
  if (drawing) return drawing;
  const host = document.createElement('div');
  host.className = 'canvas3d';
  host.dataset.testid = 'canvas3d';
  const key = document.createElement('ol');
  key.className = 'callouts';
  key.setAttribute('aria-label', 'Partes y valores');
  return { view: null, host, key };
}

function leave(drawing: Drawing): void {
  drawing.host.remove();
  drawing.key.remove();
  if (!drawing.view) return;
  const drop = () => {
    clearTimeout(expiry);
    idle = null;
    drawing.view?.dispose();
  };
  drawing.view.hide(drop);
  idle = drawing;
  expiry = window.setTimeout(drop, IDLE_MS);
}

export default function Board3D({ session, jump, detail, onDetail, onInspect, onUnavailable, kept }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const view = useRef<BoardView | null>(null);
  const events = useRef({ onDetail, onInspect, onUnavailable });
  const [labels, setLabels] = useState(kept.current.labels);
  const [isolated, setIsolated] = useState(kept.current.jump === jump && kept.current.isolated);
  const selected = useSession(session, (state) => state.selected);
  const asked = useRef(jump);
  const chosen = useRef({ selected, isolated, labels, detail });
  useEffect(() => {
    chosen.current = { selected, isolated, labels, detail };
  }, [selected, isolated, labels, detail]);

  useEffect(() => {
    events.current = { onDetail, onInspect, onUnavailable };
  }, [onDetail, onInspect, onUnavailable]);

  useEffect(() => {
    const drawing = take();
    frame.current!.prepend(drawing.host, drawing.key);
    let created: BoardView | null = null;
    let lost = false;
    let { snapshot: shown, running: moving } = session.getState();
    const show = () => {
      const { snapshot, speed, running } = session.getState();
      shown = snapshot;
      moving = running;
      created?.update(snapshot, running ? speed : null);
    };
    const open = () => {
      try {
        const answers: ViewEvents = {
          select: (id) => {
            session.select(id);
            events.current.onInspect();
          },
          detail: (next) => events.current.onDetail(next),
          lost: () => {
            lost = true;
            events.current.onUnavailable('La tarjeta gráfica ha dejado de responder.');
          },
        };
        const { detail } = chosen.current;
        const place = kept.current.jump === asked.current ? placeOf(kept.current) : null;
        if (drawing.view) drawing.view.reopen(answers, detail, place);
        else drawing.view = new BoardView(drawing.host, answers, detail, drawing.key, place);
        created = drawing.view;
      } catch {
        events.current.onUnavailable('Este navegador no puede mostrar gráficos 3D (WebGL2).');
        return;
      }
      view.current = created;
      const { selected, isolated, labels } = chosen.current;
      created.select(selected);
      created.isolate(isolated ? selected : null);
      created.setLabels(labels);
      show();
    };

    // Building the scene keeps the page busy: the simulator goes first.
    let timer = 0;
    const start = () => {
      if (!created && !timer && session.getState().phase !== 'loading') timer = window.setTimeout(open);
    };
    if (drawing.view) open();
    else start();
    const unsubscribe = session.subscribe(() => {
      start();
      const { snapshot, running } = session.getState();
      if (created && (snapshot !== shown || running !== moving)) show();
    });
    const keep = () => {
      const { labels, isolated } = chosen.current;
      kept.current = { labels, isolated, place: created?.place ?? kept.current.place, jump: asked.current };
    };
    // The page may be closing.
    document.addEventListener('visibilitychange', keep);
    return () => {
      clearTimeout(timer);
      unsubscribe();
      document.removeEventListener('visibilitychange', keep);
      view.current = null;
      keep();
      if (lost) created?.dispose();
      else leave(drawing);
    };
  }, [session, kept]);

  useEffect(() => {
    if (asked.current === jump) return;
    asked.current = jump;
    view.current?.show(jump.detail);
  }, [jump]);
  useEffect(() => view.current?.select(selected), [selected]);
  useEffect(() => view.current?.isolate(isolated ? selected : null), [isolated, selected]);
  useEffect(() => view.current?.setLabels(labels), [labels]);

  return (
    <div className="board3d" ref={frame}>
      <div className="buttons camera" role="group" aria-label="Cámara y visibilidad">
        <button aria-label="Centrar selección" title="Centrar la selección" onClick={() => view.current?.focus(selected)}>
          Centrar
        </button>
        <button
          aria-label="Aislar selección"
          title="Mostrar solo la selección"
          aria-pressed={isolated}
          onClick={() => setIsolated(!isolated)}
        >
          Aislar
        </button>
        <button className="names" aria-pressed={labels} onClick={() => setLabels(!labels)}>
          Etiquetas
        </button>
        <div className="group" role="group" aria-label="Mover la cámara">
          <button aria-label="Encuadrar todo" title="Encuadrar todo" onClick={() => view.current?.show(detail)}>
            ⛶
          </button>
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
      <details className="about">
        <summary>Qué estoy viendo</summary>
        <p>{NOTES[detail]}</p>
        <p>Con el dibujo enfocado, las flechas giran la vista y + o − cambian la distancia.</p>
        {detail !== 'die' && (
          <ul className="legend" aria-label="Leyenda">
            <li data-level="1">1: alto y claro</li>
            <li data-level="0">0: bajo y apagado</li>
            <li data-level="Z">Z: casi plano y gris</li>
            <li data-level="X">X: rojo, conflicto</li>
            <li>En la RAM, una celda clara es una palabra distinta de 0</li>
          </ul>
        )}
      </details>
    </div>
  );
}
