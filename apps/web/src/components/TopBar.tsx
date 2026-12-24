import type { CpuModel } from '../workers/protocol';
import { RAM_SIZES, useSession, type Session } from '../simulator/session';

/** What is being looked at: the whole computer, or what it is made of. */
export type Scale = 'computer' | 'logic' | 'cmos';

const SCALES: [Scale, string][] = [
  ['computer', 'Ordenador'],
  ['logic', 'Puertas'],
  ['cmos', 'Transistores'],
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
  return (
    <header className="topbar">
      <h1>
        AsturIA <span>Silicon</span>
      </h1>
      <div className="group" role="group" aria-label="Escala">
        {SCALES.map(([value, name]) => (
          <button key={value} aria-pressed={scale === value} onClick={() => onScale(value)}>
            {name}
          </button>
        ))}
      </div>
      {scale === 'computer' && <Configuration session={session} />}
      <div className="topbar-actions">
        {scale === 'computer' && (
          <>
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
  const config = useSession(session, (state) => state.config);
  return (
    <>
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
    </>
  );
}
