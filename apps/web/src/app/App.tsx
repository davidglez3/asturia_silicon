import { useEffect, useState } from 'react';
import { OnDemand } from '../components/Boundary';
import { Controls } from '../components/Controls';
import { CachePanel } from '../components/CachePanel';
import { DevicesPanel } from '../components/DevicesPanel';
import { EventsPanel } from '../components/EventsPanel';
import { HelpDialog } from '../components/HelpDialog';
import { Hierarchy } from '../components/Hierarchy';
import { Inspector } from '../components/Inspector';
import { MemoryPanel } from '../components/MemoryPanel';
import { ProgramPanel } from '../components/ProgramPanel';
import { Splitter } from '../components/Splitter';
import { RegistersPanel } from '../components/RegistersPanel';
import { TopBar, type Scale } from '../components/TopBar';
import { Viewport } from '../components/Viewport';
import type { Detail } from '../rendering/model';
import type { Workspace } from '../project/workspace';
import { useSession, type Session } from '../simulator/session';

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

export function App({ session, workspace }: { session: Session; workspace: Workspace }) {
  const [scale, setScale] = useState<Scale>('system');
  /** Last scale of the computer that was asked for: a new object each time. */
  const [jump, setJump] = useState<{ detail: Detail }>({ detail: 'system' });
  const lab = scale === 'logic' || scale === 'cmos';
  useShortcuts(session, !lab);
  const [help, setHelp] = useState(false);
  const [program, setProgram] = useState(true);
  const [inspector, setInspector] = useState(false);
  const phase = useSession(session, (state) => state.phase);
  const error = useSession(session, (state) => state.error);
  const cache = useSession(session, (state) => state.config.cache);

  return (
    <div className="app">
      <a className="skip" href="#ejecucion">
        Saltar a los controles
      </a>
      <TopBar
        session={session}
        scale={scale}
        onScale={(next) => {
          // Nobody would see the computer advance.
          if (next === 'logic' || next === 'cmos') void session.pause();
          else setJump({ detail: next });
          setScale(next);
        }}
        program={program}
        inspector={inspector}
        onProgram={() => setProgram(!program)}
        onInspector={() => setInspector(!inspector)}
        onHelp={() => setHelp(true)}
      />
      <div aria-live="polite">
        {scale !== 'system' && (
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
      {lab ? (
        <main id="ejecucion" tabIndex={-1} className="lab-main">
          <OnDemand key={scale} load={scale === 'logic' ? logicLab : cmosLab} props={{ session }} />
        </main>
      ) : (
      <main
        className="layout"
        data-program={program}
        data-inspector={inspector}
        aria-busy={phase === 'loading'}
      >
        {program && <ProgramPanel session={session} workspace={workspace} />}
        {program && <Splitter />}
        <div className="stage">
          <div className="scene">
            <Controls session={session} />
            <Viewport session={session} jump={jump} detail={scale} onDetail={setScale} onInspect={() => setInspector(true)} />
          </div>
          <div className="data">
            <RegistersPanel session={session} />
            <MemoryPanel session={session} />
            <EventsPanel session={session} />
            <DevicesPanel session={session} />
            {cache && <CachePanel session={session} />}
          </div>
        </div>
        {inspector && (
          <aside className="side" aria-label="Hardware">
            <Hierarchy session={session} />
            <Inspector session={session} />
          </aside>
        )}
      </main>
      )}
      <HelpDialog open={help} onClose={() => setHelp(false)} />
    </div>
  );
}
