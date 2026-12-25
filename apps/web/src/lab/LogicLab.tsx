import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession, type Session } from '../simulator/session';
import { useSpaces, type Spaces } from '../spaces/spaces';
import { LOGIC } from './texts';
import {
  decodeChanges,
  decodeLevels,
  draw,
  GATE_H,
  GATE_W,
  levelsAt,
  pinY,
  wave,
  type Bit,
  type Change,
  type Circuit,
  type Gate,
} from './model';
import { Player, usePlayer } from './player';
import { Waves } from './Waves';

interface State {
  id: string;
  circuit: Circuit;
  /** Levels before the last input change, and what it caused. */
  before: Bit[];
  changes: Change[];
  stable: boolean;
}

/** Outlines in a box of 64 × 44, from the inputs to the output. */
const SHAPES: Record<Gate['kind'], string> = {
  AND: 'M8 0 H34 A22 22 0 0 1 34 44 H8 Z',
  NAND: 'M8 0 H28 A22 22 0 0 1 28 44 H8 Z',
  OR: 'M4 0 Q38 0 60 22 Q38 44 4 44 Q16 22 4 0 Z',
  NOR: 'M4 0 Q32 0 52 22 Q32 44 4 44 Q16 22 4 0 Z',
  XOR: 'M10 0 Q40 0 60 22 Q40 44 10 44 Q22 22 10 0 Z M3 0 Q15 22 3 44',
  NOT: 'M8 2 L50 22 L8 42 Z',
  TRI: 'M8 2 L56 22 L8 42 Z',
};
const INVERTED = new Set(['NAND', 'NOR', 'NOT']);
const NAMES: Record<Gate['kind'], string> = {
  AND: 'AND', OR: 'OR', NAND: 'NAND', NOR: 'NOR', XOR: 'XOR', NOT: 'NOT', TRI: 'triestado',
};

export default function LogicLab({ session, spaces }: { session: Session; spaces: Spaces }) {
  const ready = useSession(session, (state) => state.phase === 'ready');
  const chosen = useSpaces(spaces, (state) => state.labs.logic);
  const info = LOGIC.find((item) => item.id === chosen) ?? LOGIC[0]!;
  const id: string = info.id;
  const [loaded, setState] = useState<State | null>(null);
  // After choosing another one, the previous one no longer matches its texts.
  const state = loaded?.id === id ? loaded : null;
  const [error, setError] = useState<string | null>(null);
  /** Inputs as last requested: the reply may still be on its way. */
  const wanted = useRef<boolean[]>([]);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    session.openLab('logic', id).then(
      ({ description, trace }) => {
        if (!current) return;
        const circuit = JSON.parse(description!) as Circuit;
        wanted.current = circuit.inputs.map(() => false);
        setState({ id, circuit, before: decodeLevels(trace), changes: [], stable: true });
        setError(null);
      },
      (reason: Error) => current && setError(reason.message),
    );
    return () => {
      current = false;
      // Coming back to this circuit opens it again.
      setState(null);
    };
  }, [session, id, ready]);

  const drawing = useMemo(() => state && draw(state.circuit), [state?.circuit]);
  const changes = state?.changes ?? [];
  const end = changes.at(-1)?.time ?? 0;
  const player = usePlayer(state, end, 1);
  // Leaves room to see the last change.
  const span = end + Math.max(1, Math.round(end / 16));

  if (error) return <p role="alert">{error}</p>;
  const settled = state && levelsAt(state.before, changes, Infinity);
  const levels = state && levelsAt(state.before, changes, player.time);

  const toggle = (input: number) => {
    if (!state) return;
    const { circuit } = state;
    const high = !wanted.current[input];
    wanted.current[input] = high;
    session.setLabInput('logic', input, high).then(
      ({ trace }) => {
        const { stable, changes: next } = decodeChanges(trace);
        setState((previous) =>
          previous?.circuit === circuit
            ? { ...previous, before: levelsAt(previous.before, previous.changes, Infinity), changes: next, stable }
            : previous,
        );
      },
      (reason: Error) => setError(reason.message),
    );
  };

  return (
    <div className="lab">
      <section className="panel lab-text" aria-label="Circuito">
        <label>
          Circuito
          <select value={id} onChange={({ target }) => spaces.chooseLab({ logic: target.value })}>
            {LOGIC.map(({ id: value, title }) => (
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
        <h2>Entradas</h2>
        <div className="lab-inputs">
          {state?.circuit.inputs.map(([net], index) => (
            <button key={net} aria-pressed={settled![net] === '1'} onClick={() => toggle(index)}>
              {state.circuit.nets[net]} = {settled![net]}
            </button>
          ))}
        </div>
        <h2>Salidas</h2>
        <p role="status" className="lab-outputs">
          {state?.circuit.outputs.map(([net]) => `${state.circuit.nets[net]} = ${settled![net]}`).join(', ')}
          {state && !state.stable && '. El circuito no se estabiliza'}
        </p>
        {settled && info.read && <p>{info.read(settled, state.circuit.nets)}</p>}
        <p className="dim">
          Lógica digital exacta con cuatro valores: 0, 1, Z (nadie activa la línea) y X (desconocido o en
          conflicto). En las señales en el tiempo, Z va a media altura y X es un recuadro. Los retardos están en unidades arbitrarias, no en segundos.
        </p>
      </section>
      <section className="lab-view" aria-label="Diagrama">
        {state && drawing && levels ? (
          <>
            <div className="scroll-x" tabIndex={0} role="region" aria-label="Diagrama de puertas">
              <svg
                className="schematic"
                viewBox={`0 0 ${drawing.width} ${drawing.height}`}
                style={{ width: drawing.width, maxWidth: '100%', minWidth: drawing.width * 0.9 }}
                role="img"
                aria-label={`${info.title}. ${state.circuit.nets.map((name, net) => `${name} = ${levels[net]}`).join(', ')}`}
              >
                {drawing.wires.map(({ net, points }, index) => (
                  <polyline key={index} data-level={levels[net]} points={points.join(' ')} />
                ))}
                {drawing.joints.map(({ net, at: [x, y] }, index) => (
                  <circle key={index} className="joint" data-level={levels[net]} cx={x} cy={y} r={3.5} />
                ))}
                {state.circuit.gates.map((gate, index) => {
                  const [x, y] = drawing.gates[index]!;
                  const count = gate.inputs.length;
                  return (
                    <g key={index} transform={`translate(${x} ${y})`}>
                      <title>{`Puerta ${NAMES[gate.kind]}, retardo ${gate.delay}`}</title>
                      {gate.inputs.map((net, pin) => (
                        <path key={pin} className="lead" data-level={levels[net]} d={`M0 ${pinY(pin, count)} H12`} />
                      ))}
                      <path className="lead" data-level={levels[gate.output]} d={`M50 22 H${GATE_W}`} />
                      <path className="gate" d={SHAPES[gate.kind]} />
                      {INVERTED.has(gate.kind) && <circle className="gate" cx={55} cy={22} r={5} />}
                      <text className="net" x={8} y={GATE_H + 14}>
                        {state.circuit.nets[gate.output]}={levels[gate.output]}
                      </text>
                    </g>
                  );
                })}
                {state.circuit.inputs.map(([net], index) => {
                  const [x, y] = drawing.inputs[index]!;
                  return (
                    <g key={net} className="pin" onClick={() => toggle(index)}>
                      <rect x={x + 2} y={y + 6} width={GATE_W - 2} height={GATE_H - 12} rx={4} data-level={levels[net]} />
                      <text x={x + GATE_W / 2 + 1} y={y + GATE_H / 2 + 5}>
                        {state.circuit.nets[net]}={levels[net]}
                      </text>
                    </g>
                  );
                })}
                {state.circuit.outputs.map(([net], index) => {
                  const [x, y] = drawing.outputs[index]!;
                  return (
                    <g key={index}>
                      <rect x={x} y={y + 6} width={GATE_W + 12} height={GATE_H - 12} rx={16} data-level={levels[net]} />
                      <text x={x + GATE_W / 2 + 6} y={y + GATE_H / 2 + 5}>
                        {state.circuit.nets[net]}={levels[net]}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <Player player={player} end={end} step={1} unit="unidades" />
            {end > 0 ? (
              <Waves
                end={span}
                time={player.time}
                unit="unidades"
                onTime={(time) => player.setTime(Math.min(time, end))}
                lanes={state.circuit.nets.flatMap((name, net) =>
                  changes.some((change) => change.net === net)
                    ? [{ name, value: levels[net]!, path: wave(net, state.before[net]!, changes, span) }]
                    : [],
                )}
              />
            ) : (
              <p className="dim">
                {changes.length > 0
                  ? 'El cambio no pasa de la entrada: ninguna puerta modifica su salida.'
                  : 'Cambia una entrada para ver cómo se propaga por las puertas.'}
              </p>
            )}
          </>
        ) : (
          <p>Cargando el circuito…</p>
        )}
      </section>
    </div>
  );
}
