import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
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
void session.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App session={session} />
  </StrictMode>,
);
