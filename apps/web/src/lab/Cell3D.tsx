import { useEffect, useRef } from 'react';
import { StructureView, type Structure } from '../rendering/structures';
import type { Cell, Sample } from './model';

interface Props {
  id: string;
  cell: Cell;
  kind: Structure;
  sample: Sample;
  /** 3D cannot be shown; the reason is for the user. */
  onUnavailable(reason: string): void;
}

export default function Cell3D({ id, cell, kind, sample, onUnavailable }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const key = useRef<HTMLOListElement>(null);
  const view = useRef<StructureView | null>(null);
  const unavailable = useRef(onUnavailable);
  useEffect(() => {
    unavailable.current = onUnavailable;
  }, [onUnavailable]);

  useEffect(() => {
    let created: StructureView;
    try {
      created = new StructureView(host.current!, cell, id, kind, () =>
        unavailable.current('La tarjeta gráfica ha dejado de responder.'),
        key.current,
      );
    } catch {
      unavailable.current('Este navegador no puede mostrar gráficos 3D (WebGL2).');
      return;
    }
    view.current = created;
    return () => {
      view.current = null;
      created.dispose();
    };
  }, [cell, id, kind]);
  useEffect(() => view.current?.update(sample), [sample, cell, id, kind]);

  return (
    <div className="cell3d">
      <div className="canvas3d" ref={host} data-testid="cell3d" />
      <div className="group camera" role="group" aria-label="Mover la cámara">
        <button onClick={() => view.current?.show()}>Encuadrar</button>
        <button aria-label="Girar a la izquierda" onClick={() => view.current?.orbit(-Math.PI / 8)}>↶</button>
        <button aria-label="Girar a la derecha" onClick={() => view.current?.orbit(Math.PI / 8)}>↷</button>
        <button aria-label="Acercar" onClick={() => view.current?.zoom(0.8)}>+</button>
        <button aria-label="Alejar" onClick={() => view.current?.zoom(1.25)}>−</button>
      </div>
      <ol className="callouts" ref={key} aria-label="Partes numeradas" />
      {kind === 'finfet' ? (
        <p className="illustration">
          <strong>Ilustración, sin simulación.</strong> El motor no calcula este transistor: aquí no hay tensiones ni
          corrientes. Las proporciones son las típicas de sus primeras generaciones. No se dibuja el contacto de la fuente.
        </p>
      ) : (
        <details className="about">
          <summary>Qué es calculado y qué es ilustración</summary>
          <p>
            <strong>Calculado</strong> por el modelo aproximado: las tensiones (brillo ámbar del metal), si cada transistor
            conduce (aparece el canal) y la corriente (flechas en sentido convencional, mayores cuanta más hay).
          </p>
          <p>
            <strong>Ilustración</strong>: la forma. Puerta, uniones y aislantes siguen las medidas publicadas del
            proceso SKY130 de 130 nm. Se han cambiado el óxido, unas cuatro veces más grueso para que se vea; los
            contactos y pozos, más cortos; y el metal, más bajo y fino. Se omiten la conexión local que hay entre el
            contacto y el metal, que es de nitruro de titanio, y los contactos de los pozos. El wolframio es lo
            habitual en los contactos, pero no está confirmado para SKY130. El color del silicio indica el tipo y la concentración de impurezas: naranja
            es n y azul es p. El motor no lo calcula.
          </p>
        </details>
      )}
    </div>
  );
}
