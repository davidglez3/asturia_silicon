import { useEffect, useRef } from 'react';
import type { Detail } from '../rendering/model';
import type { CpuModel } from '../workers/protocol';
import { RAM_SIZES, useSession, type Session } from '../simulator/session';

/** What is being looked at, from the largest to the smallest. */
export type Scale = Detail | 'logic' | 'cmos';

const SCALES: [Scale, name: string, size: string][] = [
  ['system', 'Placa', '24 cm'],
  ['die', 'Chip', '2 cm'],
  ['cpu', 'Arquitectura', 'función'],
  ['logic', 'Puertas', 'lógica'],
  ['cmos', 'Transistores', '150 nm'],
];

interface Props {
  session: Session;
  scale: Scale;
  onScale(scale: Scale): void;
  program: boolean;
  inspector: boolean;
  onProgram(): void;
  onInspector(): void;
  onHelp(): void;
}

const MODELS: [CpuModel, string][] = [
  ['multicycle', 'Multiciclo'],
  ['pipeline', 'Pipeline'],
  ['pipeline-stalls', 'Pipeline sin forwarding'],
];

const WAIT_STATES = [0, 1, 2, 4, 8];

export function TopBar(props: Props) {
  const { session, scale, program, inspector, onScale, onProgram, onInspector, onHelp } = props;
  const computer = scale !== 'logic' && scale !== 'cmos';
  return (
    <header className="topbar">
      <h1>
        AsturIA <span>Silicon</span>
      </h1>
      <div className="scales" role="group" aria-label="Escala">
        {SCALES.map(([value, name, size]) => (
          <button key={value} aria-pressed={scale === value} onClick={() => onScale(value)}>
            {name}
            <small aria-hidden="true">{size}</small>
          </button>
        ))}
      </div>
      <div className="topbar-actions">
        {computer && (
          <>
            <Configuration session={session} />
            <button aria-pressed={program} onClick={onProgram}>
              Programa
            </button>
            <button aria-pressed={inspector} onClick={onInspector}>
              Hardware
            </button>
          </>
        )}
        <button onClick={onHelp}>Ayuda</button>
      </div>
    </header>
  );
}

function Configuration({ session }: { session: Session }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // The canvas does not take the focus, so losing it is not enough.
    const close = ({ target }: PointerEvent) => {
      if (menu.current && !menu.current.contains(target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const config = useSession(session, (state) => state.config);
  const current = MODELS.find(([value]) => value === config.cpu)![1];
  return (
    <details
      ref={menu}
      className="settings"
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.open = false;
      }}
      onBlur={(event) => {
        // Tab closes it, but not a change inside.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
    >
      <summary>
        Máquina <span>{current}</span>
      </summary>
      <div>
        <label>
          Procesador
          <select
            value={config.cpu}
            onChange={(event) =>
              void session.setConfig({ ...config, cpu: event.target.value as CpuModel })
            }
          >
            {MODELS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          RAM
          <select
            value={config.ramSize}
            onChange={(event) =>
              void session.setConfig({ ...config, ramSize: Number(event.target.value) })
            }
          >
            {RAM_SIZES.map((size) => (
              <option key={size} value={size}>
                {size >= 1048576 ? `${size / 1048576} MiB` : `${size / 1024} KiB`}
              </option>
            ))}
          </select>
        </label>
        <label>
          Caché
          <select
            value={config.cache ? 'si' : 'no'}
            onChange={(event) =>
              void session.setConfig({ ...config, cache: event.target.value === 'si' })
            }
          >
            <option value="no">No</option>
            <option value="si">Sí</option>
          </select>
        </label>
        <label title="Ciclos de espera añadidos a cada acceso a la RAM">
          Espera
          <select
            value={config.waitStates}
            onChange={(event) =>
              void session.setConfig({ ...config, waitStates: Number(event.target.value) })
            }
          >
            {WAIT_STATES.map((count) => (
              <option key={count} value={count}>
                {count} {count === 1 ? 'ciclo' : 'ciclos'}
              </option>
            ))}
          </select>
        </label>
      </div>
    </details>
  );
}
