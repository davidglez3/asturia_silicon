import { useEffect, useRef } from 'react';
import { STAGES, type Activity, type CycleView, type StageView } from '../simulator/decode';
import { count, hex, OPERAND_TEXT, STALL_TEXT } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';

const SHORT = ['IF', 'ID', 'EX', 'MEM', 'WB'];

const ACTIVITY_TEXT: Record<Activity, string> = {
  empty: 'Vacía',
  active: 'Trabaja',
  ...STALL_TEXT,
  blocked: 'Retenida por la etapa siguiente',
  flushed: 'Descartada',
};

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Instructions in the visible cycles, in fetch order. */
function rows(cycles: CycleView[]) {
  const found = new Map<number, { stage: StageView; cells: Map<number, [number, Activity]> }>();
  for (const { cycle, stages } of cycles) {
    stages.forEach((stage, index) => {
      if (stage.activity === 'empty') return;
      const row = found.get(stage.id) ?? { stage, cells: new Map() };
      // The word is unknown until the fetch ends.
      if (stage.word !== 0) row.stage = stage;
      row.cells.set(cycle, [index, stage.activity]);
      found.set(stage.id, row);
    });
  }
  return [...found.entries()].sort(([a], [b]) => a - b);
}

export function PipelineView({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const chart = useRef<HTMLDivElement>(null);
  const lastCycle = snapshot?.pipeline?.cycles.at(-1)?.cycle;
  useEffect(() => {
    // The latest cycle is always the last column, and its fetch the last row.
    chart.current?.scrollTo(chart.current.scrollWidth, chart.current.scrollHeight);
  }, [lastCycle]);
  if (!snapshot?.pipeline) return <p className="pipeline">Cargando…</p>;
  const { cycles, texts } = snapshot.pipeline;
  const { totals, retired, cycles: elapsed } = snapshot.machine;
  const now = cycles.at(-1);
  const name = ({ word, pc, activity }: StageView) => {
    if (activity === 'empty') return '—';
    // A word of zeros has not been read yet, or is empty memory.
    return texts.get(word) ?? (word === 0 ? `Dirección ${hex(pc, 3)}` : hex(word));
  };

  return (
    <div className="pipeline">
      <ol className="stages" aria-label="Etapas en el último ciclo">
        {STAGES.map((stage, index) => {
          const view = now?.stages[index];
          const activity = view?.activity ?? 'empty';
          return (
            <li key={stage} data-activity={activity}>
              <strong>{stage}</strong>
              <code>{view ? name(view) : '—'}</code>
              <span>{capitalise(ACTIVITY_TEXT[activity])}</span>
            </li>
          );
        })}
      </ol>
      <p className="forwarding">
        {now && now.forwarded.length > 0
          ? `Forwarding: Execute recibe ${now.forwarded
              .map(({ operand, from }) => `${OPERAND_TEXT[operand]} desde ${from}`)
              .join(' y ')}.`
          : 'Sin forwarding en este ciclo.'}
      </p>

      {cycles.length === 0 ? (
        <p className="empty">
          Pulsa «Ciclo» varias veces: cada fila será una instrucción y cada columna, un ciclo.
        </p>
      ) : (
        <div className="scroll" ref={chart} tabIndex={0} role="region" aria-label="Instrucciones por ciclo">
          <table>
            <caption className="sr-only">
              Etapa que ocupa cada instrucción en los últimos {cycles.length} ciclos
            </caption>
            <thead>
              <tr>
                <th scope="col">Instrucción</th>
                {cycles.map(({ cycle }) => (
                  <th key={cycle} scope="col">
                    {cycle}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows(cycles).map(([id, { stage, cells }]) => (
                <tr key={id}>
                  <th scope="row">
                    <span className="dim">{hex(stage.pc, 3)}</span> {name(stage)}
                  </th>
                  {cycles.map(({ cycle }) => {
                    const cell = cells.get(cycle);
                    if (!cell) return <td key={cycle} />;
                    const [index, activity] = cell;
                    return (
                      <td
                        key={cycle}
                        data-activity={activity}
                        title={`${STAGES[index]}: ${ACTIVITY_TEXT[activity]}`}
                      >
                        {activity === 'flushed' ? <s>{SHORT[index]}</s> : SHORT[index]}
                        {activity !== 'active' && (
                          <span className="sr-only"> {ACTIVITY_TEXT[activity]}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="legend">
        <span data-activity="active">Trabaja</span>
        <span data-activity="data">Espera un dato</span>
        <span data-activity="memory">Espera a la RAM</span>
        <span data-activity="bus">Bus ocupado</span>
        <span data-activity="blocked">Retenida</span>
        <span data-activity="flushed">
          <s>Descartada</s>
        </span>
      </p>
      <dl className="totals">
        <div>
          <dt>Ciclos por instrucción</dt>
          <dd data-testid="cpi">
            {retired > 0
              ? (elapsed / retired).toLocaleString('es-ES', { maximumFractionDigits: 2 })
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Ciclos esperando datos</dt>
          <dd data-testid="data-stalls">{count(totals?.dataStalls ?? 0)}</dd>
        </div>
        <div>
          <dt>Ciclos esperando a la RAM</dt>
          <dd>{count(totals?.memoryWaits ?? 0)}</dd>
        </div>
        <div>
          <dt>Ciclos con el bus ocupado</dt>
          <dd>{count(totals?.busConflicts ?? 0)}</dd>
        </div>
        <div>
          <dt>Instrucciones descartadas</dt>
          <dd>{count(totals?.flushed ?? 0)}</dd>
        </div>
      </dl>
    </div>
  );
}
