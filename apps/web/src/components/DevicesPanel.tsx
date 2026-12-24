import { useEffect, useRef, useState } from 'react';
import type { DevicesState } from '../simulator/decode';
import { count, hex, SOURCE_TEXT } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';

const SIDE = 16;

function Screen({ pixels }: { pixels: Uint32Array | undefined }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const image = context.createImageData(SIDE, SIDE);
    for (let i = 0; i < SIDE * SIDE; i++) {
      const colour = pixels?.[i] ?? 0;
      image.data.set([colour >>> 16, colour >>> 8, colour, 255].map((part) => part & 255), i * 4);
    }
    context.putImageData(image, 0, 0);
  }, [pixels]);
  const lit = pixels?.reduce((total, pixel) => total + (pixel ? 1 : 0), 0) ?? 0;
  return (
    <canvas
      ref={canvas}
      width={SIDE}
      height={SIDE}
      role="img"
      aria-label={`Pantalla de 16 por 16: ${lit} píxeles encendidos`}
    />
  );
}

function sources(list: DevicesState['interrupts']['pending']): string {
  return list.length === 0 ? 'ninguna' : list.map((source) => SOURCE_TEXT[source]).join(', ');
}

export function DevicesPanel({ session }: { session: Session }) {
  const devices = useSession(session, (state) => state.snapshot?.devices);
  const finished = useSession(session, (state) => state.stop === 'halted' || state.stop === 'faulted');
  const [text, setText] = useState('');
  return (
    <section className="panel devices" aria-labelledby="perifericos">
      <header>
        <h2 id="perifericos">Periféricos</h2>
      </header>
      <div className="devices-body">
        <Screen pixels={devices?.screen} />
        <div className="console">
          <pre role="region" aria-label="Consola" tabIndex={0} data-testid="console">
            {devices?.console.text}
          </pre>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void session.type(text);
              setText('');
            }}
          >
            <input
              aria-label="Texto para la consola"
              placeholder="Texto de entrada"
              maxLength={256}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button disabled={finished || text === ''}>Enviar</button>
          </form>
        </div>
      </div>
      {devices && (
        <dl className="facts">
          <dt>Consola</dt>
          <dd>
            {devices.console.free ? 'libre' : 'enviando'}, {count(devices.console.waiting)} por leer
          </dd>
          <dt>Temporizador</dt>
          <dd>
            {devices.timer.period === 0
              ? 'parado'
              : `${count(devices.timer.count)} de ${count(devices.timer.period)} ciclos`}
          </dd>
          <dt>Interrupciones</dt>
          <dd>
            permitidas: {sources(devices.interrupts.enabled)}; pendientes:{' '}
            {sources(devices.interrupts.pending)}
          </dd>
          {devices.interrupts.returnTo !== null && (
            <>
              <dt>Al terminar vuelve a</dt>
              <dd>
                <code>{hex(devices.interrupts.returnTo)}</code>
              </dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
