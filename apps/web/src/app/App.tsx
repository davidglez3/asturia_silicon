import { useEffect, useState } from 'react';
import { Controls } from '../components/Controls';
import { EventsPanel } from '../components/EventsPanel';
import { HelpDialog } from '../components/HelpDialog';
import { Hierarchy } from '../components/Hierarchy';
import { Inspector } from '../components/Inspector';
import { MemoryPanel } from '../components/MemoryPanel';
import { ProgramPanel } from '../components/ProgramPanel';
import { RegistersPanel } from '../components/RegistersPanel';
import { TopBar } from '../components/TopBar';
import { Viewport } from '../components/Viewport';
import { useSession, type Session } from '../simulator/session';

function useShortcuts(session: Session) {
  useEffect(() => {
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
  }, [session]);
}

export function App({ session }: { session: Session }) {
  useShortcuts(session);
  const [help, setHelp] = useState(false);
  const [program, setProgram] = useState(true);
  const [inspector, setInspector] = useState(true);
  const phase = useSession(session, (state) => state.phase);
  const error = useSession(session, (state) => state.error);

  return (
    <div className="app">
      <a className="skip" href="#ejecucion">
        Saltar a los controles
      </a>
      <TopBar
        session={session}
        program={program}
        inspector={inspector}
        onProgram={() => setProgram(!program)}
        onInspector={() => setInspector(!inspector)}
        onHelp={() => setHelp(true)}
      />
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
      <main
        className="layout"
        data-program={program}
        data-inspector={inspector}
        aria-busy={phase === 'loading'}
      >
        {program && <ProgramPanel session={session} />}
        <div className="stage">
          <Controls session={session} />
          <Viewport session={session} />
          <div className="data">
            <RegistersPanel session={session} />
            <MemoryPanel session={session} />
            <EventsPanel session={session} />
          </div>
        </div>
        {inspector && (
          <aside className="side" aria-label="Hardware">
            <Hierarchy session={session} />
            <Inspector session={session} />
          </aside>
        )}
      </main>
      <HelpDialog open={help} onClose={() => setHelp(false)} />
    </div>
  );
}
