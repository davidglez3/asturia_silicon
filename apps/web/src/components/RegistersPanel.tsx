import { Fragment } from 'react';
import { registerName } from '../simulator/decode';
import { word, type Base } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';

const BASES: [Base, string][] = [
  ['hex', 'Hex'],
  ['dec', 'Dec'],
  ['bin', 'Bin'],
];

export function RegistersPanel({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const base = useSession(session, (state) => state.base);
  const machine = snapshot?.machine;
  const isa = useSession(session, (state) => state.config.isa);
  const isRiscV = isa === 'rv32i';
  // Binary numbers need the whole width.
  const columns = isRiscV && base !== 'bin' ? 2 : 1;
  const rows = (isRiscV ? 32 : 8) / columns;
  const written = new Set(
    snapshot?.recent.flatMap((event) => (event.kind === 'register' ? [event.register] : [])),
  );
  return (
    <section className="panel registers-panel" data-wide={isRiscV} aria-labelledby="registros">
      <header>
        <h2 id="registros">Registros</h2>
        <div className="group" role="group" aria-label="Base numérica">
          {BASES.map(([value, name]) => (
            <button key={value} aria-pressed={base === value} onClick={() => session.setBase(value)}>
              {name}
            </button>
          ))}
        </div>
      </header>
      <table className="registers">
        <tbody>
          {Array.from({ length: rows }, (_, row) => (
            <tr key={row}>
              {Array.from({ length: columns }, (_column, column) => {
                const index = row + column * rows;
                const changed = written.has(index);
                const value = machine?.registers[index];
                return (
                  <Fragment key={index}>
                    <th scope="row" data-changed={changed} title={isRiscV ? `x${index}` : undefined}>
                      {registerName(isa, index)}
                    </th>
                    <td data-changed={changed} data-testid={`r${index}`}>
                      {value === undefined ? '—' : word(value, base)}
                    </td>
                  </Fragment>
                );
              })}
            </tr>
          ))}
          <tr>
            <th scope="row">PC</th>
            <td data-testid="pc" colSpan={2 * columns - 1}>{machine ? word(machine.pc, base) : '—'}</td>
          </tr>
          <tr>
            <th scope="row">IR</th>
            <td colSpan={2 * columns - 1}>
              {machine ? word(machine.instructionRegister, base) : '—'}
              {snapshot?.instruction && <span className="dim"> {snapshot.instruction}</span>}
            </td>
          </tr>
        </tbody>
      </table>
      {!isRiscV && (
      <dl className="flags">
        {(['z', 'n', 'c', 'v'] as const).map((flag) => (
          <div key={flag} data-on={machine?.flags[flag] ?? false}>
            <dt>{flag.toUpperCase()}</dt>
            <dd>{machine ? +machine.flags[flag] : '—'}</dd>
          </div>
        ))}
      </dl>
      )}
    </section>
  );
}
