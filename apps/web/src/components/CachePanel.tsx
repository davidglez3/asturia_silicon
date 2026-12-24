import type { CacheState } from '../simulator/decode';
import { count, hex } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';

function Lines({ name, cache, touched }: { name: string; cache: CacheState; touched: Set<number> }) {
  const total = cache.hits + cache.misses;
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label={`Caché de ${name}`}>
      <table>
        <caption>
          {name}: {count(cache.hits)} {cache.hits === 1 ? 'acierto' : 'aciertos'}, {count(cache.misses)}{' '}
          {cache.misses === 1 ? 'fallo' : 'fallos'}
          {total > 0 && ` (${Math.round((100 * cache.hits) / total)} %)`}
        </caption>
        <thead>
          <tr>
            <th scope="col">Línea</th>
            <th scope="col">Dirección</th>
            {[0, 4, 8, 12].map((offset) => (
              <th key={offset} scope="col">
                +{offset}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cache.lines.map((line, index) => (
            <tr key={index} data-changed={line !== null && touched.has(line.address)}>
              <th scope="row">{index}</th>
              {line ? (
                <>
                  <td>{hex(line.address, 5)}</td>
                  {line.words.map((word, i) => (
                    <td key={i}>{hex(word).slice(2)}</td>
                  ))}
                </>
              ) : (
                <td colSpan={5} className="dim">
                  vacía
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CachePanel({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  if (!snapshot?.caches) return null;
  const touched = (stage: 'Fetch' | 'Memory') =>
    new Set(
      snapshot.recent.flatMap((event) =>
        (event.kind === 'cacheHit' || event.kind === 'lineFilled') && event.during === stage
          ? [event.address - (event.address % 16)]
          : [],
      ),
    );
  return (
    <section className="panel cache" aria-labelledby="cache">
      <header>
        <h2 id="cache">Caché</h2>
      </header>
      <Lines name="Instrucciones" cache={snapshot.caches.code} touched={touched('Fetch')} />
      <Lines name="Datos" cache={snapshot.caches.data} touched={touched('Memory')} />
    </section>
  );
}
