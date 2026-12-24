import { useState } from 'react';
import { hex, word } from '../simulator/format';
import { MEMORY_WINDOW, useSession, type Session } from '../simulator/session';

const COLUMNS = [0, 4, 8, 12];

export function MemoryPanel({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const base = useSession(session, (state) => state.base);
  const start = useSession(session, (state) => state.memoryAddress);
  const size = useSession(session, (state) => state.config.ramSize);
  /** Text being typed; otherwise the address shown. */
  const [draft, setText] = useState<string | null>(null);
  const text = draft ?? hex(start, 1);
  const [invalid, setInvalid] = useState(false);

  const move = (address: number) => {
    session.showMemory(address);
    setText(null);
    setInvalid(false);
  };
  const go = () => {
    const address = /^(0x[0-9a-f]+|\d+)$/i.test(text.trim()) ? Number(text.trim()) : NaN;
    if (address < size) move(address);
    else setInvalid(true);
  };

  const memory = snapshot?.memory;
  const view = memory && new DataView(memory.bytes.buffer, memory.bytes.byteOffset, memory.bytes.byteLength);
  const pc = snapshot?.machine.current;
  const written = new Set(
    snapshot?.recent.flatMap((event) => (event.kind === 'memory' ? [event.address] : [])),
  );
  const cellBase = base === 'bin' ? 'hex' : base;

  return (
    <section className="panel memory" aria-labelledby="memoria">
      <header>
        <h2 id="memoria">Memoria</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            go();
          }}
        >
          <label>
            Dirección
            <input
              value={text}
              size={9}
              spellCheck={false}
              aria-invalid={invalid}
              aria-describedby={invalid ? 'memoria-error' : undefined}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <button type="submit">Ir</button>
          <button
            type="button"
            aria-label="Memoria anterior"
            disabled={start === 0}
            onClick={() => move(start - MEMORY_WINDOW)}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Memoria siguiente"
            disabled={start + MEMORY_WINDOW >= size}
            onClick={() => move(start + MEMORY_WINDOW)}
          >
            ›
          </button>
        </form>
      </header>
      {invalid && (
        <p className="field-error" id="memoria-error" role="alert">
          Escribe una dirección entre 0x0 y {hex(size - 1, 1)}.
        </p>
      )}
      <div className="scroll" tabIndex={0} role="region" aria-label="Contenido de la memoria">
        <table>
          <thead>
            <tr>
              <th scope="col">Dirección</th>
              {COLUMNS.map((offset) => (
                <th scope="col" key={offset}>
                  +{offset}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view &&
              Array.from({ length: Math.floor(view.byteLength / 16) }, (_, row) => {
                const address = memory.address + row * 16;
                return (
                  <tr key={address}>
                    <th scope="row">{hex(address, 5)}</th>
                    {COLUMNS.map((offset) => (
                      <td
                        key={offset}
                        data-pc={address + offset === pc}
                        data-changed={written.has(address + offset)}
                        data-testid={`m${address + offset}`}
                      >
                        {address + offset === pc && <span className="sr-only">{snapshot?.pipeline ? 'Instrucción más antigua: ' : 'PC: '}</span>}
                        {word(view.getUint32(row * 16 + offset, true), cellBase)}
                      </td>
                    ))}
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
