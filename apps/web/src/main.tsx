import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { openProject } from './project/open';
import { Workspace } from './project/workspace';
import { Session } from './simulator/session';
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
const workspace = new Workspace(session, openProject, localStorageOrNull());
void session.start().then(() => workspace.start());

// The page can disappear without another notice.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void workspace.save();
});
window.addEventListener('beforeunload', (event) => {
  if (workspace.getState().unsaved.length === 0) return;
  void workspace.save();
  event.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App session={session} workspace={workspace} />
  </StrictMode>,
);
