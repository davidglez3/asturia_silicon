import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { History } from './project/history';
import { openHistory } from './project/history-db';
import { Library } from './project/library';
import { openLibrary } from './project/library-db';
import { Experiments } from './experiments/experiments';
import { runInWorker } from './experiments/run';
import { openProject } from './project/open';
import { Workspace } from './project/workspace';
import { positions } from './editor/positions';
import { Recovery } from './simulator/recovery';
import { Session } from './simulator/session';
import { Spaces } from './spaces/spaces';
import './styles/app.css';

function localStorageOrNull() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const session = new Session(
  () => new Worker(new URL('./workers/simulator.worker.ts', import.meta.url), { type: 'module' }),
  localStorageOrNull(),
);
const library = new Library(session, () => openLibrary());
const experiments = new Experiments(session, () => openLibrary('experiments'), runInWorker);
const workspace = new Workspace(session, openProject, localStorageOrNull(), library, new History(openHistory), experiments);
const spaces = new Spaces(session, localStorageOrNull());
const recovery = new Recovery(session, localStorageOrNull());
void session
  .start()
  .then(() => workspace.start())
  .then(() => recovery.start());

// The page can disappear without another notice.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  void workspace.save();
  void library.save();
  void experiments.save();
});
window.addEventListener('pagehide', () => {
  positions.flush();
  spaces.flush();
});
window.addEventListener('beforeunload', (event) => {
  if (workspace.getState().unsaved.length === 0 && !library.isPending && !experiments.isPending) return;
  void workspace.save();
  void library.save();
  void experiments.save();
  event.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App session={session} workspace={workspace} library={library} experiments={experiments} spaces={spaces} recovery={recovery} />
  </StrictMode>,
);
