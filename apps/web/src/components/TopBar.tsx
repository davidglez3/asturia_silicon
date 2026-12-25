import { useEffect, useRef, type ReactNode } from 'react';
import { isLab, PANELS, useSpaces, type PanelId, type Scale, type Spaces } from '../spaces/spaces';
import { hasCache } from '../simulator/machine';
import { useSession, type Session } from '../simulator/session';

const SCALES: [Scale, name: string, size: string][] = [
  ['system', 'Placa', '24 cm'],
  ['die', 'Chip', '2 cm'],
  ['cpu', 'Arquitectura', 'función'],
  ['logic', 'Puertas', 'lógica'],
  ['cmos', 'Transistores', '150 nm'],
];

interface Props {
  session: Session;
  spaces: Spaces;
  onMachine(): void;
  onHelp(): void;
}

const PANEL_NAMES: Record<Exclude<PanelId, 'program' | 'hardware'>, string> = {
  scene: 'Vista de la máquina',
  registers: 'Registros',
  memory: 'Memoria',
  events: 'Eventos',
  devices: 'Periféricos',
  cache: 'Caché',
  machines: 'Máquinas',
  comparison: 'Comparación',
};

export function TopBar({ session, spaces, onMachine, onHelp }: Props) {
  const { scale, panels } = useSpaces(spaces, (state) => state.spaces[state.active]);
  const computer = !isLab(scale);
  const toggle = (panel: PanelId) => ({ 'aria-pressed': panels.includes(panel), onClick: () => spaces.show(panel, !panels.includes(panel)) });
  return (
    <header className="topbar">
      <h1>
        AsturIA <span>Silicon</span>
      </h1>
      {import.meta.env.VITE_PREVIEW && <p className="preview-note">Vista previa</p>}
      {(!computer || panels.includes('scene')) && (
        <div className="scales" role="group" aria-label="Escala">
          {SCALES.map(([value, name, size]) => (
            <button key={value} aria-pressed={scale === value} onClick={() => spaces.showScale(value)}>
              {name}
              <small aria-hidden="true">{size}</small>
            </button>
          ))}
        </div>
      )}
      <div className="topbar-actions">
        {computer && (
          <>
            <MachineButton session={session} onOpen={onMachine} />
            <button {...toggle('program')}>Programa</button>
            <button {...toggle('hardware')}>Hardware</button>
            <Panels session={session} spaces={spaces} />
          </>
        )}
        <button onClick={onHelp}>Ayuda</button>
      </div>
    </header>
  );
}

/** A list of settings that closes when the user goes elsewhere. */
function Menu({ className, title, children }: { className: string; title: ReactNode; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // The canvas does not take the focus, so losing it is not enough.
    const close = ({ target }: PointerEvent) => {
      if (menu.current && !menu.current.contains(target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  return (
    <details
      ref={menu}
      className={`menu ${className}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.open = false;
      }}
      onBlur={(event) => {
        // Tab closes it, but not a change inside.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
    >
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}

/** Which parts of the space are in sight. */
function Panels({ session, spaces }: { session: Session; spaces: Spaces }) {
  const panels = useSpaces(spaces, (state) => state.spaces[state.active].panels);
  const cache = useSession(session, (state) => hasCache(state.config));
  return (
    <Menu className="panels" title="Paneles">
      {PANELS.map((panel) =>
        panel === 'program' || panel === 'hardware' ? null : (
          <label key={panel} className="check">
            {PANEL_NAMES[panel]}
            {panel === 'cache' && !cache && ' (la máquina no tiene)'}
            <input
              type="checkbox"
              disabled={panel === 'cache' && !cache}
              checked={panels.includes(panel)}
              onChange={(event) => spaces.show(panel, event.target.checked)}
            />
          </label>
        ),
      )}
      <button onClick={() => spaces.restore()}>Restaurar este espacio</button>
    </Menu>
  );
}

function MachineButton({ session, onOpen }: { session: Session; onOpen(): void }) {
  const name = useSession(session, (state) => state.identity.name);
  return (
    <button className="machine-button" aria-haspopup="dialog" onClick={onOpen}>
      Máquina <span>{name}</span>
    </button>
  );
}
