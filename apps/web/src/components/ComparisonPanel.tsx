import { useRef, useState } from 'react';
import { LIMITS, METRICS, remarks, toCsv, type Difference, type Experiment, type Metric, type Run } from '../experiments/experiment';
import { MAX_EXPERIMENTS, useExperiments, type Check, type Entry, type Experiments } from '../experiments/experiments';
import { useLibrary, type Library } from '../project/library';
import { useWorkspace, type Workspace } from '../project/workspace';
import { count, hex } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';
import { download } from './download';

const CHECK_TEXT: Record<Check, string | null> = {
  own: null,
  imported: 'Importado: las cifras vienen de un archivo. Repítelo para comprobarlas.',
  same: 'Repetido: sale exactamente lo mismo.',
  different: 'Repetido: NO sale lo mismo. Las cifras guardadas no son fiables.',
  'other-engine': 'Repetido: no sale lo mismo. Se hizo con otra versión del simulador, así que no se puede saber si las cifras eran ciertas.',
};

/** For the file, where the panel is not there to say it. */
const ORIGIN: Record<Check, string> = { own: 'Simulador', imported: 'Importadas, sin comprobar', same: 'Comprobadas al repetir', different: 'NO coinciden al repetir', 'other-engine': 'Otra versión del simulador, sin comprobar' };

const number = (value: number) => (Number.isInteger(value) ? count(value) : value.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Against the first machine. Percentages of percentages would mislead. */
function change(metric: Metric, value: number, first: number | null): string | null {
  if (first === null || value === first) return null;
  const by = value - first;
  const sign = by > 0 ? '+' : '−';
  if (metric.id.endsWith('Rate')) return `${sign}${number(Math.abs(by))} puntos`;
  return first === 0 ? null : `${sign}${((100 * Math.abs(by)) / first).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
}

const ending = ({ stop, fault }: Run) => (stop === 'halted' ? 'Terminado' : stop === 'limit' ? 'Sin terminar' : `Fallo: ${fault}`);

function differenceText(difference: Difference): string {
  const { registers, flags, pc, console, screen, memory } = difference;
  const parts = [
    registers.length > 0 && `registros ${registers.join(', ')}`,
    flags && 'flags',
    pc && 'PC',
    console && 'consola',
    screen && 'pantalla',
    memory.count > 0 && `${count(memory.count)} ${memory.count === 1 ? 'byte' : 'bytes'} de RAM, desde ${hex(memory.first[0] ?? 0)}`,
  ].filter(Boolean);
  return parts.length === 0 ? 'Igual' : `Distinto: ${parts.join('; ')}`;
}

function Results({ experiment }: { experiment: Experiment }) {
  const { runs } = experiment;
  const [first] = runs;
  // What no machine has would only be noise.
  const metrics = METRICS.filter(({ value }) => runs.some(({ counts }) => value(counts) !== null));
  return (
    <>
      <div className="results" tabIndex={0} role="region" aria-label={`Resultados de ${experiment.name}`}>
        <table>
          <thead>
            <tr>
              <th scope="col">Métrica</th>
              {runs.map(({ machine }, index) => (
                <th scope="col" key={index}>
                  {machine.name} {index === 0 && <small>Referencia</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Final</th>
              {runs.map((run, index) => (
                <td key={index}>{ending(run)}</td>
              ))}
            </tr>
            {metrics.map((metric) => (
              <tr key={metric.id}>
                <th scope="row">
                  {metric.name} <small title={metric.formula}>{metric.kind === 'measured' ? 'Medida' : `Derivada: ${metric.formula}`}</small>
                </th>
                {runs.map(({ counts }, index) => {
                  const value = metric.value(counts);
                  if (value === null) return <td key={index} className="dim">No hay <small>{metric.absent}</small></td>;
                  const by = index === 0 ? null : change(metric, value, metric.value(first!.counts));
                  return (
                    <td key={index}>
                      {number(value)} {by && <small>{by}</small>}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th scope="row">Estado final</th>
              {runs.map(({ difference }, index) => (
                <td key={index}>{index === 0 ? 'Referencia' : difference ? differenceText(difference) : 'No se compara'}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <ul className="remarks">
        {remarks(experiment).map((remark) => (
          <li key={remark}>{remark}</li>
        ))}
      </ul>
    </>
  );
}

/** The same program in several machines. */
export function ComparisonPanel({ session, experiments, library, workspace }: { session: Session; experiments: Experiments; library: Library; workspace: Workspace }) {
  const { phase, entries, running, error, unsaved, removed } = useExperiments(experiments, (state) => state);
  const machines = useLibrary(library, (state) => state.machines);
  const active = useLibrary(library, (state) => state.active);
  const project = useWorkspace(workspace, (state) => state.project);
  const file = useSession(session, (state) => state.file);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** For when what had the focus disappears. */
  const leave = () => title.current?.focus();
  // The one in use goes first: it is the reference.
  const live = machines.filter(({ deleted }) => deleted === null).sort((a, b) => Number(b.identity.id === active) - Number(a.identity.id === active));
  const chosen = live.filter(({ identity }) => !excluded.has(identity.id));
  const writable = phase === 'ready' && !running;
  const own = entries.filter((entry) => entry.project === project);
  const others = entries.filter((entry) => entry.project !== project);

  const run = async () => {
    // The button is going to be disabled.
    leave();
    const id = await experiments.run(project, chosen);
    if (id) setOpened(id);
  };

  const item = ({ document, check }: Entry) => {
    const { id, name, program, runs } = document;
    return (
      <li key={id}>
        <details open={opened === id} onToggle={({ currentTarget }) => (currentTarget.open ? setOpened(id) : opened === id && setOpened(null))}>
          <summary>{name}</summary>
          {opened === id && (
            <>
              <p className="dim">
                {program.path}, en {runs.length} máquinas. Se guarda una copia del programa y de las máquinas.
              </p>
              {CHECK_TEXT[check] && <p className={check === 'different' ? 'field-error' : 'dim'}>{CHECK_TEXT[check]}</p>}
              <Results experiment={document} />
              <div className="buttons">
                <button disabled={!writable} onClick={() => {
                    leave();
                    void experiments.repeat(id);
                  }}
                >
                  Repetir y comprobar
                </button>
                <button onClick={() => download(name, 'csv', toCsv(document, ORIGIN[check]), 'text/csv;charset=utf-8')}>Descargar CSV</button>
                <button onClick={() => download(name, 'json', JSON.stringify(document, null, 2), 'application/json')}>Descargar JSON</button>
                <button
                  disabled={!writable}
                  onClick={() => {
                    experiments.remove(id);
                    leave();
                  }}
                >
                  Borrar
                </button>
              </div>
            </>
          )}
        </details>
      </li>
    );
  };

  return (
    <section className="panel experiments" aria-labelledby="comparacion">
      <header>
        <h2 id="comparacion" ref={title} tabIndex={-1}>
          Comparación
        </h2>
      </header>
      {phase === 'loading' && <p className="dim">Abriendo los experimentos…</p>}
      {phase === 'readonly' && <p className="dim">Otra ventana está usando el proyecto. Aquí solo se pueden ver los experimentos.</p>}
      {(error || unsaved) && (
        <div className="field-error" role="alert">
          {error && (
            <p>
              {error}{' '}
              {phase !== 'unavailable' && (
                <button
                  onClick={() => {
                    experiments.dismissError();
                    leave();
                  }}
                >
                  Entendido
                </button>
              )}
            </p>
          )}
          {unsaved && (
            <p>
              {unsaved}. Se perderán al cerrar la página.{' '}
              <button
                onClick={() => {
                  void experiments.save();
                  leave();
                }}
              >
                Reintentar
              </button>
            </p>
          )}
        </div>
      )}
      {live.length < 2 ? (
        <p className="dim">Hacen falta al menos dos máquinas. Créalas en «Máquinas».</p>
      ) : (
        <fieldset disabled={!writable}>
          <legend>Máquinas que se comparan (de 2 a {LIMITS.machines})</legend>
          {live.map(({ identity: { id, name } }) => (
            <label key={id} className="check">
              <input
                type="checkbox"
                checked={!excluded.has(id)}
                onChange={({ target }) => {
                  const next = new Set(excluded);
                  if (target.checked) next.delete(id);
                  else next.add(id);
                  setExcluded(next);
                }}
              />
              {name} {id === chosen[0]?.identity.id && <small>Referencia</small>}
            </label>
          ))}
        </fieldset>
      )}
      <p className="dim">
        Se ejecuta {file ? `«${file}»` : 'el programa del editor'} desde el principio en cada máquina, sin tocar la que está en uso. Límite: {count(LIMITS.cycles)} ciclos por máquina. No se escribe nada en la consola.
      </p>
      <div className="buttons">
        <button className="primary" disabled={!writable || chosen.length < 2 || chosen.length > LIMITS.machines} onClick={() => void run()}>
          Comparar
        </button>
        {running && (
          <>
            <progress aria-label="Experimento" max={running.of} value={running.machine + running.part} />
            <span>
              Máquina {running.machine + 1} de {running.of}
            </span>
            <button
              onClick={() => {
                experiments.cancel();
                leave();
              }}
            >
              Cancelar
            </button>
          </>
        )}
      </div>
      {removed.length > 0 && (
        <div className="task" role="status">
          <p>Borrados. Se pueden recuperar hasta cerrar la página:</p>
          {removed.map(({ entry: { document } }) => (
            <button
              key={document.id}
              onClick={() => {
                experiments.restore(document.id);
                leave();
              }}
            >
              Recuperar «{document.name}»
            </button>
          ))}
          <button
            onClick={() => {
              experiments.dismissRemoved();
              leave();
            }}
          >
            Cerrar
          </button>
        </div>
      )}
      {own.length > 0 && <ul className="experiment-list">{own.map(item)}</ul>}
      {others.length > 0 && (
        <details>
          <summary>De otros proyectos ({others.length})</summary>
          <p className="dim">También los de una importación que hayas deshecho. Cuentan para el máximo de {MAX_EXPERIMENTS}.</p>
          <ul className="experiment-list">{others.map(item)}</ul>
        </details>
      )}
    </section>
  );
}
