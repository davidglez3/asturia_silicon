import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Boundary } from '../components/Boundary';
import { useSession, type Session } from '../simulator/session';
import { useSpaces, type Spaces } from '../spaces/spaces';
import { CMOS } from './texts';
import { decodeSamples, type Cell, type Sample } from './model';
import { Player, usePlayer } from './player';
import { Waves } from './Waves';

/** `lazy` remembers a failed download, so each attempt needs a new one. */
const loadCell = () => lazy(() => import('./Cell3D'));
/** Cells with a structure in `rendering/transistor.ts`. */
const STRUCTURES = new Set(['inverter']);

type View = 'planar' | 'finfet' | 'diagram';
const VIEWS: [View, string][] = [
  ['planar', 'MOSFET planar'],
  ['finfet', 'FinFET (ilustración)'],
  ['diagram', 'Esquema'],
];

interface State {
  id: string;
  cell: Cell;
  inputs: boolean[];
  samples: Sample[];
  /** aC */
  charge: number;
}

const STEP = 10;
const number = (value: number, digits: number) =>
  value.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** How a voltage reads as a logic value. */
function band(voltage: number, supply: number): 'low' | 'high' | 'middle' {
  const fraction = (voltage * 1e6) / supply;
  return fraction < 0.3 ? 'low' : fraction > 0.7 ? 'high' : 'middle';
}
const BAND_TEXT = { low: '0', high: '1', middle: 'intermedio' };

export default function CmosLab({ session, spaces }: { session: Session; spaces: Spaces }) {
  const ready = useSession(session, (state) => state.phase === 'ready');
  const [Cell3D, setCell3D] = useState(loadCell);
  const labs = useSpaces(spaces, (state) => state.labs);
  const info = CMOS.find((item) => item.id === labs.cmos) ?? CMOS[0]!;
  const id: string = info.id;
  const [loaded, setState] = useState<State | null>(null);
  // After choosing another one, the previous one no longer matches its texts.
  const state = loaded?.id === id ? loaded : null;
  const [error, setError] = useState<string | null>(null);
  const view: View = VIEWS.find(([value]) => value === labs.view)?.[0] ?? 'planar';
  const setView = (next: View) => spaces.chooseLab({ view: next });
  const [notice, setNotice] = useState<string | null>(null);
  /** Inputs as last requested: the reply may still be on its way. */
  const wanted = useRef<boolean[]>([]);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    session.openLab('cmos', id).then(
      ({ description, trace }) => {
        if (!current) return;
        const cell = JSON.parse(description!) as Cell;
        const samples = decodeSamples(trace, cell);
        wanted.current = cell.inputs.map(() => false);
        setState({ id, cell, inputs: cell.inputs.map(() => false), samples, charge: 0 });
        setError(null);
      },
      (reason: Error) => current && setError(reason.message),
    );
    return () => {
      current = false;
      // Coming back to this cell opens it again.
      setState(null);
    };
  }, [session, id, ready]);

  const end = state?.samples.at(-1)?.time ?? 0;
  const player = usePlayer(state, end, STEP);

  if (error) return <p role="alert">{error}</p>;
  const toggle = (input: number) => {
    if (!state) return;
    const { cell } = state;
    const high = !wanted.current[input];
    wanted.current[input] = high;
    session.setLabInput('cmos', input, high).then(
      ({ trace, charge }) =>
        setState((previous) =>
          previous?.cell === cell
            ? {
                ...previous,
                inputs: previous.inputs.map((value, i) => (i === input ? high : value)),
                samples: decodeSamples(trace, cell),
                charge,
              }
            : previous,
        ),
      (reason: Error) => setError(reason.message),
    );
  };
  const sample = state?.samples[Math.min(state.samples.length - 1, player.time / STEP)];
  // Opening the cell already waits until everything is at rest.
  const { wires, transistors, labels, width, height } = info.drawing;

  // A FinFET is not simulated: next to it there are no data.
  const illustrated = STRUCTURES.has(id) && view === 'finfet';

  return (
    <div className="lab">
      <section className="panel lab-text" aria-label="Celda">
        <label>
          Celda
          <select value={id} onChange={({ target }) => spaces.chooseLab({ cmos: target.value })}>
            {CMOS.map(({ id: value, title }) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <p>{info.text}</p>
        <p>
          <strong>Prueba:</strong> {info.task}
        </p>
        {illustrated ? (
          <p className="dim">
            El FinFET es solo una ilustración. Vuelve a «MOSFET planar» o al esquema para cambiar entradas y ver
            resultados.
          </p>
        ) : (
          <>
            <h2>Entradas</h2>
            <div className="lab-inputs">
              {state?.cell.inputs.map((name, index) => (
                <button key={name} aria-pressed={state.inputs[index]} onClick={() => toggle(index)}>
                  {name} = {state.inputs[index] ? '1' : '0'}
                </button>
              ))}
            </div>
            {state && (
              <>
                <h2>Resultado</h2>
                <p role="status" className="lab-outputs">
                  {info.outputs
                    .map((name) => {
                      const node = state.cell.nodes.findIndex((item) => item.name === name);
                      return `${name} = ${BAND_TEXT[band(state.samples.at(-1)!.voltages[node]!, state.cell.supply)]}`;
                    })
                    .join(', ')}
                </p>
                {end > 0 && (
                  <p>
                    Carga tomada de la alimentación en este cambio: {number(state.charge / 1000, 1)} fC, que
                    son {number(((state.charge / 1000) * state.cell.supply) / 1e6, 1)} fJ de energía.
                  </p>
                )}
              </>
            )}
            <p className="dim">
              Modelo eléctrico aproximado, no SPICE: cada transistor es un interruptor con resistencia fija
              y cada nudo, un condensador. Sirve para comparar, no para medir un chip real.
            </p>
          </>
        )}
      </section>
      <section className="lab-view" aria-label="Esquema de transistores">
        {state && sample ? (
          <>
            {STRUCTURES.has(id) && (
              <div className="group" role="group" aria-label="Tipo de vista">
                {VIEWS.map(([value, name]) => (
                  <button
                    key={value}
                    aria-pressed={view === value}
                    onClick={() => {
                      setNotice(null);
                      setView(value);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            {notice && (
              <p className="notice" role="alert">
                {notice} Se muestra el esquema.
              </p>
            )}
            {STRUCTURES.has(id) && view !== 'diagram' ? (
              <Boundary
                onError={() => {
                  setCell3D(loadCell);
                  setNotice('No se ha podido descargar la vista 3D.');
                  setView('diagram');
                }}
              >
                <Suspense fallback={<p className="canvas3d">Cargando la vista 3D…</p>}>
                  <Cell3D
                    id={id}
                    cell={state.cell}
                    kind={view}
                    sample={sample}
                    onUnavailable={(reason) => {
                      setNotice(reason);
                      setView('diagram');
                    }}
                  />
                </Suspense>
              </Boundary>
            ) : (
              <div className="scroll-x" tabIndex={0} role="region" aria-label="Esquema de la celda">
                <svg
                  className="schematic cmos"
                  viewBox={`0 0 ${width} ${height}`}
                  style={{ width: width * 1.25, maxWidth: '100%', minWidth: width }}
                  role="img"
                  aria-label={`${info.title}. ${state.cell.nodes.map(({ name }, i) => `${name}: ${number(sample.voltages[i]!, 2)} V`).join(', ')}`}
                >
                  {wires.map(({ node, d }, index) => (
                    <path key={index} className="wire" data-band={band(sample.voltages[node]!, state.cell.supply)} d={d} />
                  ))}
                  {state.cell.transistors.map((transistor, index) => {
                    const [x, y, turn, side] = transistors[index]!;
                    const current = sample.currents[index]!;
                    const on = sample.conducting[index]!;
                    const strength = Math.min(1, Math.abs(current) / 60);
                    const [tx, ty, anchor] = labels[index]!;
                    return (
                      <g key={index} className="transistor" data-on={on}>
                        <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${side} 1)`}>
                          <path d="M0 -30 V-14 H-8 M-8 14 H0 V30" />
                          <path className="channel" d={on ? 'M-8 -18 V18' : 'M-8 -18 V-10 M-8 -4 V4 M-8 10 V18'} />
                          <path d={transistor.channel === 'P' ? 'M-14 -14 V14 M-22 0 H-30' : 'M-14 -14 V14 M-14 0 H-30'} />
                          {transistor.channel === 'P' && <circle cx={-18} cy={0} r={4} />}
                          {strength > 0.01 && (
                            <path
                              className="current"
                              style={{ strokeWidth: 1.5 + 4 * strength }}
                              d={current > 0 ? 'M8 -14 V14 M3 8 L8 14 L13 8' : 'M8 14 V-14 M3 -8 L8 -14 L13 -8'}
                            />
                          )}
                        </g>
                        <text x={tx} y={ty} style={{ textAnchor: anchor }}>
                          {on ? 'conduce' : 'corte'}
                          {strength > 0.01 && ` ${number(Math.abs(current), 0)} µA`}
                        </text>
                      </g>
                    );
                  })}
                  {info.drawing.names.map(({ node, x, y }, index) => (
                    <text key={index} className="node" x={x} y={y}>
                      {state.cell.nodes[node]!.name} {number(sample.voltages[node]!, 2)} V
                    </text>
                  ))}
                </svg>
              </div>
            )}
            {!illustrated && (
              <>
                <Player player={player} end={end} step={STEP} unit="ps" />
                {end > 0 ? (
                  <Waves
                    end={end}
                    time={player.time}
                    unit="ps"
                    onTime={player.setTime}
                    lanes={state.cell.nodes.flatMap(({ name }, node) =>
                      name === 'VDD' || name === 'GND'
                        ? []
                        : [
                            {
                              name,
                              value: `${number(sample.voltages[node]!, 2)} V`,
                              path: `M${state.samples
                                .map(({ time, voltages }) => `${(time / end) * 1000} ${(30 - (voltages[node]! * 30e6) / state.cell.supply).toFixed(2)}`)
                                .join(' L')}`,
                            },
                          ],
                    )}
                  />
                ) : (
                  <p className="dim">Cambia una entrada para ver cómo se cargan y descargan los nudos.</p>
                )}
                <p className="dim">Las flechas indican la corriente convencional; cuanto más gruesas, mayor es.</p>
              </>
            )}
          </>
        ) : (
          <p>Cargando la celda…</p>
        )}
      </section>
    </div>
  );
}
