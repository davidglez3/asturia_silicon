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
  const written = new Set(
    snapshot?.recent.flatMap((event) => (event.kind === 'register' ? [event.register] : [])),
  );
  return (
    <section className="panel" aria-labelledby="registros">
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
          {Array.from({ length: 8 }, (_, index) => (
            <tr key={index} data-changed={written.has(index)}>
              <th scope="row">R{index}</th>
              <td data-testid={`r${index}`}>{machine ? word(machine.registers[index]!, base) : '—'}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">PC</th>
            <td data-testid="pc">{machine ? word(machine.pc, base) : '—'}</td>
          </tr>
          <tr>
            <th scope="row">IR</th>
            <td>
              {machine ? word(machine.instructionRegister, base) : '—'}
              {snapshot?.instruction && <span className="dim"> {snapshot.instruction}</span>}
            </td>
          </tr>
        </tbody>
      </table>
      <dl className="flags">
        {(['z', 'n', 'c', 'v'] as const).map((flag) => (
          <div key={flag} data-on={machine?.flags[flag] ?? false}>
            <dt>{flag.toUpperCase()}</dt>
            <dd>{machine ? +machine.flags[flag] : '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
