import { memo, useState, useSyncExternalStore } from 'react';
import type { CacheLine, CacheState, SimulatorEvent } from '../simulator/decode';
import { count, hex, size } from '../simulator/format';
import type { Session, Snapshot } from '../simulator/session';

interface RowProps {
  set: number;
  way: number;
  ways: number;
  words: number;
  line: CacheLine | null;
  /** Used in what is being shown. */
  touched: boolean;
  /** Address of the line that has just gone away from here. */
  evicted: number | null;
}

const sameLine = (a: CacheLine | null, b: CacheLine | null) =>
  a === b || (a !== null && b !== null && a.address === b.address && a.age === b.age && a.words.every((word, index) => word === b.words[index]));

/** Most lines do not change from one update to the next. */
const Row = memo(
  function Row({ set, way, ways, words, line, touched, evicted }: RowProps) {
    return (
      <tr data-changed={touched} data-set-start={way === 0 && ways > 1}>
        {way === 0 && (
          <th scope="rowgroup" rowSpan={ways}>
            {set}
          </th>
        )}
        {ways > 1 && <td>{way}</td>}
        {line ? (
          <>
            <td>
              {hex(line.address, 5)}
              {evicted !== null && <span className="evicted"> sale {hex(evicted, 5)}</span>}
            </td>
            {ways > 1 && <td>{line.age + 1}.ª</td>}
            {line.words.map((word, i) => (
              <td key={i}>{hex(word).slice(2)}</td>
            ))}
          </>
        ) : (
          <td colSpan={words + (ways > 1 ? 2 : 1)} className="dim">
            vacía
          </td>
        )}
      </tr>
    );
  },
  (a, b) =>
    a.set === b.set && a.way === b.way && a.ways === b.ways && a.words === b.words && a.touched === b.touched && a.evicted === b.evicted && sameLine(a.line, b.line),
);

function Lines({ name, cache, events }: { name: string; cache: CacheState | null; events: SimulatorEvent[] }) {
  if (!cache) {
    return (
      <p className="dim">
        {name}: esta máquina no tiene. Se leen directamente de la RAM.
      </p>
    );
  }
  const { sets, ways, lineBytes, hits, misses, lines } = cache;
  const total = hits + misses;
  const touched = new Map<number, number | null>();
  for (const event of events) {
    if (event.kind === 'cacheHit') touched.set(event.set * ways + event.way, touched.get(event.set * ways + event.way) ?? null);
    if (event.kind === 'lineFilled') touched.set(event.set * ways + event.way, event.evicted);
  }
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label={`Caché de ${name}`}>
      <table>
        <caption>
          {name}: {count(hits)} {hits === 1 ? 'acierto' : 'aciertos'}, {count(misses)} {misses === 1 ? 'fallo' : 'fallos'}
          {total > 0 && <span title="Derivado: aciertos entre aciertos y fallos">{` (${Math.round((100 * hits) / total)} % de aciertos, derivado)`}</span>}
          <span className="dim">
            {size(lines.length * lineBytes)}, líneas de {size(lineBytes)}, {sets} {sets === 1 ? 'conjunto' : 'conjuntos'} de {ways} {ways === 1 ? 'vía' : 'vías'}
          </span>
        </caption>
        <thead>
          <tr>
            <th scope="col">Conjunto</th>
            {ways > 1 && <th scope="col">Vía</th>}
            <th scope="col">Dirección</th>
            {ways > 1 && (
              <th scope="col" title="Orden de uso dentro del conjunto. Sale la última.">
                Uso
              </th>
            )}
            {Array.from({ length: lineBytes / 4 }, (_, i) => (
              <th key={i} scope="col">
                +{4 * i}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <Row
              key={index}
              {...{ line, ways }}
              set={Math.floor(index / ways)}
              way={index % ways}
              words={lineBytes / 4}
              touched={touched.has(index)}
              evicted={touched.get(index) ?? null}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

const MANY_LINES = 64;
const REST_MS = 500;

/** The state to draw. A big cache at full speed changes whole many times per
 * second: nobody can read it, and drawing it would slow the page down. When
 * the program stops, what is shown is always the present. */
class Shown {
  private snapshot: Snapshot | null;
  private at = 0;

  constructor(private readonly session: Session) {
    this.snapshot = session.getState().snapshot;
  }

  readonly get = (): Snapshot | null => {
    const { snapshot, running } = this.session.getState();
    if (snapshot === this.snapshot) return snapshot;
    const { code, data } = snapshot?.caches ?? {};
    const isBusy = running && (snapshot?.aggregated ?? false) && (code?.lines.length ?? 0) + (data?.lines.length ?? 0) > MANY_LINES;
    const now = performance.now();
    if (isBusy && now - this.at < REST_MS) return this.snapshot;
    this.at = now;
    return (this.snapshot = snapshot);
  };
}

export function CachePanel({ session }: { session: Session }) {
  const [shown] = useState(() => new Shown(session));
  const snapshot = useSyncExternalStore(session.subscribe, shown.get);
  if (!snapshot?.caches) return null;
  const { caches, recent, machine } = snapshot;
  const during = (stage: 'Fetch' | 'Memory') => recent.filter((event) => event.during === stage);
  const perCycle = machine.cycles > 0 ? (machine.retired / machine.cycles).toLocaleString('es-ES', { maximumFractionDigits: 2 }) : null;
  return (
    <section className="panel cache" aria-labelledby="cache">
      <header>
        <h2 id="cache">Caché</h2>
        <p>
          <span className="dim">Medido:</span> {count(machine.cycles)} ciclos y {count(machine.retired)} instrucciones.
          {perCycle && (
            <>
              {' '}
              <span className="dim">Derivado:</span> {perCycle} instrucciones por ciclo.
            </>
          )}
        </p>
      </header>
      <Lines name="Instrucciones" cache={caches.code} events={during('Fetch')} />
      <Lines name="Datos" cache={caches.data} events={during('Memory')} />
    </section>
  );
}
