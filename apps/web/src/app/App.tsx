import { useEffect, useState, type CSSProperties } from 'react';
import { OnDemand } from '../components/Boundary';
import { Controls } from '../components/Controls';
import { CachePanel } from '../components/CachePanel';
import { DevicesPanel } from '../components/DevicesPanel';
import { EventsPanel } from '../components/EventsPanel';
import { HelpDialog } from '../components/HelpDialog';
import { Hierarchy } from '../components/Hierarchy';
import { Inspector } from '../components/Inspector';
import { MachineDialog } from '../components/MachineDialog';
import { ComparisonPanel } from '../components/ComparisonPanel';
import { MachinesPanel } from '../components/MachinesPanel';
import { MemoryPanel } from '../components/MemoryPanel';
import { ProgramPanel } from '../components/ProgramPanel';
import { sizesOf, Splitter } from '../components/Splitter';
import { RegistersPanel } from '../components/RegistersPanel';
import { TopBar } from '../components/TopBar';
import { Viewport } from '../components/Viewport';
import type { Experiments } from '../experiments/experiments';
import type { Library } from '../project/library';
import type { Workspace } from '../project/workspace';
import { useRecovery, type Recovery } from '../simulator/recovery';
import { hasCache } from '../simulator/machine';
import { useSession, type Session } from '../simulator/session';
import { SpaceNav } from '../spaces/SpaceNav';
import { isLab, SPACES, useSpaces, type PanelId, type Scale, type Spaces } from '../spaces/spaces';
import { count } from '../simulator/format';

const logicLab = () => import('../lab/LogicLab');
const cmosLab = () => import('../lab/CmosLab');

function useShortcuts(session: Session, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const { key, shiftKey, ctrlKey, metaKey, altKey } = event;
      if (altKey) return;
      let action: (() => Promise<void>) | null = null;
      if ((ctrlKey || metaKey) && key === 'Enter') action = async () => void (await session.load());
      else if (ctrlKey || metaKey) return;
      else if (key === 'F8') action = () => session.toggleRun();
      else if (key === 'F9') action = () => session.step(shiftKey ? 'cycle' : 'phase');
      // Shift+F10 is the keyboard's context menu.
      else if (key === 'F10' && !shiftKey) action = () => session.step('instruction');
      if (!action) return;
      event.preventDefault();
      void action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session, enabled]);
}

/** The scales are not joined by a real zoom, so each jump says what changes. */
const JUMPS: Record<Scale, string> = {
  system: 'Placa base: 24,4 cm de lado.',
  die: 'Chip: unos 2 cm, doce veces más pequeño que la placa.',
  cpu: 'Otra representación: esquema funcional, sin escala.',
  logic: 'Otra representación: símbolos lógicos, sin escala.',
  cmos: 'Transistores: más de cien mil veces menores que el chip.',
};

/** Columns of the data for the panels in sight: registers, memory and events. */
function columns(panels: PanelId[]): CSSProperties {
  const has = (panel: PanelId) => panels.includes(panel);
  const wide = [has('registers') && 'var(--registers)', has('memory') && 'minmax(480px, 1.4fr)', has('events') && 'minmax(240px, 1fr)'].filter(Boolean);
  const alone = wide.length < 2;
  return {
    '--columns': alone ? 'minmax(0, 1fr)' : wide.join(' '),
    '--columns-narrow': has('registers') && !alone ? 'var(--registers) minmax(0, 1fr)' : 'minmax(0, 1fr)',
  } as CSSProperties;
}

/** Offers to go back to where the program was the last time. */
function LastTime({ recovery }: { recovery: Recovery }) {
  const { offer, phase } = useRecovery(recovery);
  if (phase === 'failed') {
    return <p className="last-time" role="alert">No se ha podido volver a aquel punto: el resultado no coincide. El programa está al principio.</p>;
  }
  if (offer === null) return null;
  return (
    <div className="last-time" role="status">
      <p>{phase === 'replaying' ? 'Repitiendo la ejecución…' : `La última vez, este programa quedó en el ciclo ${count(offer)}.`}</p>
      <button disabled={phase === 'replaying'} onClick={() => void recovery.accept()}>
        Repetir hasta ahí
      </button>
      <button disabled={phase === 'replaying'} onClick={() => recovery.dismiss()}>
        Descartar
      </button>
    </div>
  );
}

interface Props {
  session: Session;
  workspace: Workspace;
  library: Library;
  experiments: Experiments;
  spaces: Spaces;
  recovery: Recovery;
}

export function App({ session, workspace, library, experiments, spaces, recovery }: Props) {
  const active = useSpaces(spaces, (state) => state.active);
  const { scale, panels, sizes } = useSpaces(spaces, (state) => state.spaces[state.active]);
  const moved = useSpaces(spaces, (state) => state.moved);
  const lab = isLab(scale) ? scale : null;
  /** The laboratories already opened go on where they were. */
  const [labs, setLabs] = useState({ logic: false, cmos: false });
  if (lab && !labs[lab]) setLabs({ ...labs, [lab]: true });
  useShortcuts(session, !lab);
  const [help, setHelp] = useState(false);
  const [machine, setMachine] = useState(false);
  const phase = useSession(session, (state) => state.phase);
  const error = useSession(session, (state) => state.error);
  const notice = useSession(session, (state) => state.notice);
  const cache = useSession(session, (state) => hasCache(state.config));
  const has = (panel: PanelId) => panels.includes(panel);
  const showLibrary = () => {
    setMachine(false);
    spaces.show('machines', true);
    // Once the dialog is closed, which gives the focus back to its button.
    setTimeout(() => {
      const title = document.getElementById('maquinas');
      title?.scrollIntoView({ block: 'nearest' });
      title?.focus();
    });
  };
  const data = has('registers') || has('memory') || has('events') || has('devices') || has('machines') || has('comparison') || (has('cache') && cache);

  return (
    <div className="app">
      <a className="skip" href="#ejecucion">
        Saltar a los controles
      </a>
      <TopBar session={session} spaces={spaces} onMachine={() => setMachine(true)} onHelp={() => setHelp(true)} />
      <div aria-live="polite">
        <p className="sr-only">Espacio: {SPACES[active].name}</p>
        {moved && scale !== 'system' && (
          <p key={scale} className="jump">
            {JUMPS[scale]}
          </p>
        )}
      </div>
      {phase === 'crashed' ? (
        <div className="banner" role="alert">
          <p>
            <strong>El simulador ha dejado de funcionar.</strong> Tu programa se conserva. Detalle: {error}
          </p>
          <button onClick={() => void session.start()}>Reiniciar el simulador</button>
        </div>
      ) : (
        error && (
          <div className="banner" role="alert">
            <p>{error}</p>
          </div>
        )
      )}
      {notice && phase !== 'crashed' && (
        <div className="banner notice" role="status">
          <p>{notice}</p>
          <button onClick={() => session.dismissNotice()}>Entendido</button>
        </div>
      )}
      <div className="body">
        <SpaceNav spaces={spaces} />
        {(['logic', 'cmos'] as const).map(
          (kind) =>
            (labs[kind] || lab === kind) && (
              <main key={kind} id={lab === kind ? 'ejecucion' : undefined} hidden={lab !== kind} tabIndex={-1} className="lab-main">
                <OnDemand load={kind === 'logic' ? logicLab : cmosLab} props={{ session, spaces }} />
              </main>
            ),
        )}
        {!lab && (
          <main
            className="layout"
            data-space={active}
            data-program={has('program')}
            data-inspector={has('hardware')}
            style={sizesOf(sizes) as CSSProperties}
            aria-busy={phase === 'loading'}
          >
            {has('program') && <ProgramPanel session={session} workspace={workspace} />}
            {has('program') && <Splitter spaces={spaces} part="program" />}
            <div className="stage">
              <LastTime recovery={recovery} />
              {has('scene') ? (
                <div className="scene" data-sized={sizes.scene !== null}>
                  <Controls session={session} />
                  <Viewport key={active} session={session} spaces={spaces} space={active} />
                </div>
              ) : (
                <Controls session={session} />
              )}
              {has('scene') && data && <Splitter spaces={spaces} part="scene" />}
              {data ? (
                <div className="data" style={columns(panels)}>
                  {has('registers') && <RegistersPanel session={session} />}
                  {has('memory') && <MemoryPanel session={session} />}
                  {has('events') && <EventsPanel session={session} />}
                  {has('devices') && <DevicesPanel session={session} />}
                  {has('cache') && cache && <CachePanel session={session} />}
                  {has('machines') && <MachinesPanel library={library} onEdit={() => setMachine(true)} />}
                  {has('comparison') && <ComparisonPanel session={session} experiments={experiments} library={library} workspace={workspace} />}
                </div>
              ) : (
                !has('scene') && <p className="panel dim">No hay paneles a la vista. Elige alguno en «Paneles».</p>
              )}
            </div>
            {has('hardware') && <Splitter spaces={spaces} part="hardware" />}
            {has('hardware') && (
              <aside className="side" aria-label="Hardware">
                <Hierarchy session={session} />
                <Inspector session={session} />
              </aside>
            )}
          </main>
        )}
      </div>
      <MachineDialog session={session} open={machine} onClose={() => setMachine(false)} onLibrary={showLibrary} />
      <HelpDialog open={help} onClose={() => setHelp(false)} />
    </div>
  );
}
