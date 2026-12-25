import { useRef, useState } from 'react';
import { diff, type Line } from '../project/diff';
import { useHistory, type FileRef, type History, type HistoryEntry } from '../project/history';
import { useWorkspace, type Workspace } from '../project/workspace';
import { Confirm } from './Tasks';

interface Version extends FileRef {
  entry: HistoryEntry;
}

type Filter = 'selected' | 'deleted' | 'all';

const MAX_SHOWN = 100;
/** Lines around each change. */
const CONTEXT = 2;
const MARKS = { same: ' ', old: '+', new: '−' };
const NAMES = { same: undefined, old: 'Volvería: ', new: 'Se quitaría: ' };

const when = (date: number) => new Date(date).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

const beforeWhat = ({ title }: HistoryEntry) => `antes ${`de ${title}`.replace(/^de el /, 'del ')}`;

/** The parts of a comparison that change, with a little around. */
function parts(lines: Line[]): (Line & { gap: boolean; index: number })[] {
  const near = new Set<number>();
  lines.forEach(({ kind }, index) => {
    if (kind !== 'same') for (let i = index - CONTEXT; i <= index + CONTEXT; i++) near.add(i);
  });
  return lines.map((line, index) => ({ ...line, index, gap: index > 0 && !near.has(index - 1) })).filter(({ index }) => near.has(index));
}

interface Change {
  text: string | null;
  now: string | null;
  shown: ReturnType<typeof parts>;
}

/** From the version to the file: what is old would come back. */
function compare(text: string | null, now: string | null): Change {
  const lines = text === null ? [] : now === null ? text.split('\n').map((line): Line => ({ kind: 'old', text: line })) : diff(text, now);
  return { text, now, shown: parts(lines) };
}

/** What a version would change, before bringing it back. */
function Comparison({ version, change: { text, now, shown }, onRecover, onClose }: { version: Version; change: Change; onRecover(): void; onClose(): void }) {
  return (
    <div className="task comparison" role="group" aria-label={`Versión de ${version.path}`}>
      <p>
        <strong>{version.path}</strong>, {beforeWhat(version.entry)} ({when(version.entry.date)}).{' '}
        {now === null ? 'El archivo ya no existe: volverá a crearse.' : text === now ? 'Es igual que el actual.' : ''}
        {text === null && ' No es texto, así que no se puede comparar.'}
      </p>
      {shown.length > 0 && (
        <pre tabIndex={0} aria-label="Diferencias con el archivo actual">
          {shown.slice(0, 400).map(({ kind, text: line, index, gap }) => (
            <span key={index} data-kind={kind}>
              {gap && '…\n'}
              {NAMES[kind] && <span className="sr-only">{NAMES[kind]}</span>}
              <span aria-hidden="true">{MARKS[kind]} </span>
              {line}
              {'\n'}
            </span>
          ))}
          {shown.length > 400 && '…'}
        </pre>
      )}
      <button autoFocus disabled={text !== null && text === now} onClick={onRecover}>
        Recuperar esta versión
      </button>
      <button onClick={onClose}>Cerrar</button>
    </div>
  );
}

/** Versions, deleted files and copies of the project, also after coming back. */
export function HistoryPanel({ workspace, history, selected }: { workspace: Workspace; history: History; selected: string | null }) {
  const { phase, entries } = useHistory(history, (state) => state);
  const files = useWorkspace(workspace, (state) => state.entries);
  const [chosen, setFilter] = useState<Filter>('deleted');
  const [open, setOpen] = useState<{ version: Version; change: Change } | null>(null);
  const [task, setTask] = useState<HistoryEntry | 'empty' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const title = useRef<HTMLElement>(null);
  if (phase !== 'ready' || entries.length === 0) return null;
  const isFile = files.some(({ path, type }) => path === selected && type === 'file');
  const filter = chosen === 'selected' && !isFile ? 'all' : chosen;
  const existing = new Set(files.map(({ path }) => path));
  const copies = entries.filter(({ kind }) => kind === 'copy');
  const all = entries.filter(({ kind }) => kind !== 'copy').flatMap((entry) => entry.files.map((file): Version => ({ ...file, entry })));
  const seen = new Set<string>();
  const versions = all.filter(({ path }) => {
    if (filter !== 'deleted') return filter === 'all' || path === selected;
    if (existing.has(path) || seen.has(path)) return false;
    seen.add(path);
    return true;
  });
  /** What had the focus disappears. */
  const finish = () => {
    setTask(null);
    setOpen(null);
    title.current?.focus();
  };
  const show = async (version: Version) => {
    setProblem(null);
    try {
      setOpen({ version, change: compare(await workspace.readVersion(version), await workspace.currentText(version.path)) });
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <details className="history">
      <summary ref={title}>Historial y recuperación</summary>
      <p className="dim">
        Se guarda en este navegador: lo que se borra o sustituye, y cada archivo antes de editarlo, como mucho cada 5 minutos. Caben 64 MiB; después se
        quita lo más antiguo.
      </p>
      <label>
        Mostrar
        <select value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
          <option value="deleted">Archivos que ya no están</option>
          <option value="selected" disabled={!isFile}>
            {isFile ? `Versiones de ${selected}` : 'Versiones del archivo elegido'}
          </option>
          <option value="all">Todo</option>
        </select>
      </label>
      {versions.length === 0 ? (
        <p className="dim">Nada todavía.</p>
      ) : (
        <ul className="matches">
          {versions.slice(0, MAX_SHOWN).map((version) => (
            <li key={`${version.entry.id}:${version.path}`}>
              <button onClick={() => void show(version)}>
                {version.path}{' '}
                <span className="dim">
                  {when(version.entry.date)}, {beforeWhat(version.entry)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {versions.length > MAX_SHOWN && <p className="dim">Se muestran las {MAX_SHOWN} últimas de {versions.length}.</p>}
      {open && (
        <Comparison
          key={`${open.version.entry.id}:${open.version.path}`}
          {...open}
          onClose={finish}
          onRecover={() => {
            void workspace.recoverFile(open.version);
            finish();
          }}
        />
      )}
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
      {copies.length > 0 && (
        <>
          <p>Copias automáticas del proyecto, una al día:</p>
          <ul className="matches">
            {copies.map((copy) => (
              <li key={copy.id}>
                <button onClick={() => setTask(copy)}>
                  {when(copy.date)}{' '}
                  <span className="dim">
                    «{copy.title}», {copy.files.length} {copy.files.length === 1 ? 'archivo' : 'archivos'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {task && task !== 'empty' && (
        <Confirm
          key={task.id}
          text={`¿Volver a la copia del ${when(task.date)}? Sustituye todos los archivos. Las máquinas no cambian. Se puede deshacer.`}
          action="Restaurar la copia"
          onDone={(accepted) => {
            finish();
            if (accepted) void workspace.restoreCopy(task);
          }}
        />
      )}
      {task === 'empty' ? (
        <Confirm
          text="¿Borrar para siempre el historial y las copias? Los archivos actuales no cambian."
          action="Borrar el historial"
          isFinal
          onDone={(accepted) => {
            finish();
            if (accepted) history.empty().catch((error: Error) => setProblem(error.message));
          }}
        />
      ) : (
        <div className="buttons">
          <button onClick={() => setTask('empty')}>Vaciar el historial</button>
        </div>
      )}
    </details>
  );
}
