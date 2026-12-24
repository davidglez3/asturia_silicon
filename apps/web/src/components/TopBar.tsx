import { RAM_SIZES, useSession, type Session } from '../simulator/session';

interface Props {
  session: Session;
  program: boolean;
  inspector: boolean;
  onProgram(): void;
  onInspector(): void;
  onHelp(): void;
}

const WAIT_STATES = [0, 1, 2, 4, 8];

export function TopBar({ session, program, inspector, onProgram, onInspector, onHelp }: Props) {
  const config = useSession(session, (state) => state.config);
  return (
    <header className="topbar">
      <h1>
        AsturIA <span>Silicon</span>
      </h1>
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
      <label title="Ciclos de espera añadidos a cada acceso a la RAM">
        Espera de la RAM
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
      <div className="topbar-actions">
        <button aria-pressed={program} onClick={onProgram}>
          Programa
        </button>
        <button aria-pressed={inspector} onClick={onInspector}>
          Hardware
        </button>
        <button onClick={onHelp}>Ayuda</button>
      </div>
    </header>
  );
}
