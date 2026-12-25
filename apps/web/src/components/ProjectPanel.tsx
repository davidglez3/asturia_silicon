import { useRef, useState, type FormEvent } from 'react';
import { reveal } from '../editor/reveal';
import { readProjectFile, type ImportedProject } from '../project/import';
import { isaOf, useWorkspace, type Match, type Problem, type Workspace } from '../project/workspace';

type Task =
  | { kind: 'file' | 'folder' }
  | { kind: 'rename' | 'remove'; path: string }
  | { kind: 'import'; project: ImportedProject }
  | { kind: 'reading'; cancel: AbortController }
  | { kind: 'name' };

const depth = (path: string) => path.split('/').length - 1;

function NameForm({ label, initial, onDone }: { label: string; initial: string; onDone(name: string | null): void }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onDone(String(new FormData(event.currentTarget).get('name')).trim());
  };
  return (
    <form className="task" onSubmit={submit} onKeyDown={(event) => event.key === 'Escape' && onDone(null)}>
      <label>
        {label}
        <input name="name" defaultValue={initial} autoFocus required autoComplete="off" spellCheck={false} />
      </label>
      <button type="submit">Aceptar</button>
      <button type="button" onClick={() => onDone(null)}>
        Cancelar
      </button>
    </form>
  );
}

function Confirm({ text, action, onDone }: { text: string; action: string; onDone(accepted: boolean): void }) {
  return (
    <div className="task" role="group" aria-label={action}>
      <p>{text}</p>
      <button autoFocus onClick={() => onDone(true)}>
        {action}
      </button>
      <button onClick={() => onDone(false)}>Cancelar</button>
    </div>
  );
}

/** Files of the project, and what is done with all of them. */
export function ProjectPanel({ workspace }: { workspace: Workspace }) {
  const state = useWorkspace(workspace, (value) => value);
  const { phase, entries, active, name, imported, undoable, redoable, error } = state;
  const [task, setTask] = useState<Task | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const writable = phase === 'ready';
  const current = entries.find(({ path }) => path === selected);
  const folder = current?.type === 'dir' ? `${current.path}/` : (current?.path.replace(/[^/]*$/, '') ?? '');

  const choose = async (file: File) => {
    const cancel = new AbortController();
    setProblem(null);
    setTask({ kind: 'reading', cancel });
    try {
      const project = await readProjectFile(file, cancel.signal);
      setTask({ kind: 'import', project });
    } catch (failure) {
      setProblem((failure as Error).message);
      setTask(null);
    }
  };

  const download = async () => {
    const archive = await workspace.exportArchive();
    if (!archive) return;
    const url = URL.createObjectURL(new Blob([archive.slice()], { type: 'application/zip' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, '_')}.astur-silicon`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (phase === 'loading') return <p className="dim">Abriendo el proyecto…</p>;
  if (phase === 'unavailable') return <p className="field-error">{error}</p>;
  return (
    <div className="project">
      <div className="buttons">
        <button disabled={!writable} onClick={() => setTask({ kind: 'file' })}>
          Archivo nuevo
        </button>
        <button disabled={!writable} onClick={() => setTask({ kind: 'folder' })}>
          Carpeta nueva
        </button>
      </div>
      {phase === 'readonly' && (
        <p className="dim">Otra ventana está usando el proyecto. Aquí solo se puede leer; ciérrala y recarga para editar.</p>
      )}
      {imported && <p className="dim">Proyecto importado. No se ha ejecutado nada; revísalo antes de pulsar «Ejecutar».</p>}
      {entries.length === 0 ? (
        <p className="dim">Sin archivos. Crea uno acabado en .asm (AsturIA v1) o en .s (RISC-V).</p>
      ) : (
        <ul className="files" aria-label={`Archivos de ${name}`}>
          {entries.map(({ path, type }) => (
            <li key={path} style={{ paddingLeft: depth(path) * 14 }}>
              <button
                className="file"
                aria-current={path === active ? 'true' : undefined}
                aria-pressed={path === selected}
                title={path}
                onClick={() => {
                  setSelected(path);
                  if (type === 'file') void workspace.activate(path);
                }}
              >
                {path.slice(path.lastIndexOf('/') + 1)}
                {type === 'dir' && '/'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {current && writable && !task && (
        <div className="buttons">
          <button onClick={() => setTask({ kind: 'rename', path: current.path })}>Renombrar</button>
          <button onClick={() => setTask({ kind: 'remove', path: current.path })}>Borrar</button>
        </div>
      )}
      {(task?.kind === 'file' || task?.kind === 'folder') && (
        <NameForm
          label={task.kind === 'file' ? 'Nombre del archivo' : 'Nombre de la carpeta'}
          initial={folder}
          onDone={(path) => {
            setTask(null);
            if (path === null) return;
            void (task.kind === 'file' ? workspace.create(path) : workspace.createFolder(path)).then((done) => done && setSelected(path));
          }}
        />
      )}
      {task?.kind === 'rename' && (
        <NameForm
          label="Nombre nuevo"
          initial={task.path}
          onDone={(path) => {
            setTask(null);
            if (path !== null) void workspace.rename(task.path, path).then((done) => done && setSelected(path));
          }}
        />
      )}
      {task?.kind === 'name' && (
        <NameForm
          label="Nombre del proyecto"
          initial={name}
          onDone={(value) => {
            setTask(null);
            if (value !== null) workspace.setName(value);
          }}
        />
      )}
      {task?.kind === 'remove' && (
        <Confirm
          text={`¿Borrar ${task.path}? Podrás deshacerlo hasta que cierres o recargues la página.`}
          action="Borrar"
          onDone={(accepted) => {
            setTask(null);
            if (accepted) void workspace.remove(task.path).then((done) => done && setSelected(null));
          }}
        />
      )}
      {task?.kind === 'reading' && (
        <div className="task" role="status">
          <p>Comprobando el proyecto…</p>
          <button onClick={() => task.cancel.abort()}>Cancelar</button>
        </div>
      )}
      {task?.kind === 'import' && (
        <Confirm
          text={`«${task.project.name}» tiene ${task.project.files.length} archivos y sustituirá al proyecto actual. No se ejecutará nada. Podrás deshacerlo hasta que cierres o recargues la página; para conservar el actual, expórtalo antes.`}
          action="Importar"
          onDone={(accepted) => {
            setTask(null);
            if (accepted) void workspace.adopt(task.project).then(() => setSelected(null));
          }}
        />
      )}
      {(problem ?? error) && (
        <p className="field-error" role="alert">
          {problem ?? error}{' '}
          <button
            onClick={() => {
              setProblem(null);
              workspace.dismissError();
            }}
          >
            Entendido
          </button>
        </p>
      )}
      {(undoable || redoable) && writable && (
        <div className="buttons">
          {undoable && <button onClick={() => void workspace.undo()}>Deshacer {undoable}</button>}
          {redoable && <button onClick={() => void workspace.redo()}>Rehacer {redoable}</button>}
        </div>
      )}
      <Search workspace={workspace} />
      <Problems workspace={workspace} />
      <div className="buttons">
        <button disabled={entries.length === 0} onClick={() => void download()}>
          Exportar
        </button>
        <button disabled={!writable} onClick={() => fileInput.current?.click()}>
          Importar
        </button>
        <button disabled={!writable} onClick={() => setTask({ kind: 'name' })}>
          Cambiar nombre
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".astur-silicon"
        aria-label="Proyecto que se importa"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          event.target.value = '';
          if (file) void choose(file);
        }}
      />
    </div>
  );
}

async function show(workspace: Workspace, { path, line, column }: Pick<Match, 'path' | 'line' | 'column'>) {
  await workspace.activate(path);
  reveal.at(path, line, column);
}

function Search({ workspace }: { workspace: Workspace }) {
  const writable = useWorkspace(workspace, (state) => state.phase === 'ready');
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [changed, setChanged] = useState<number | null>(null);
  const find = async () => {
    setChanged(null);
    setMatches(await workspace.search(query, matchCase));
  };
  const change = (action: () => void) => {
    action();
    setMatches(null);
    setChanged(null);
  };
  return (
    <details>
      <summary>Buscar en el proyecto</summary>
      <form
        className="task"
        onSubmit={(event) => {
          event.preventDefault();
          void find();
        }}
      >
        <label>
          Texto
          <input value={query} required spellCheck={false} onChange={(event) => change(() => setQuery(event.target.value))} />
        </label>
        <label className="check">
          <input type="checkbox" checked={matchCase} onChange={(event) => change(() => setMatchCase(event.target.checked))} />
          Distinguir mayúsculas
        </label>
        <button type="submit">Buscar</button>
      </form>
      {matches && (
        <>
          <p className="dim" role="status">
            {matches.length === 0 ? 'Sin resultados' : `${matches.length}${matches.length === 500 ? ' o más' : ''} resultados`}
          </p>
          <ul className="matches">
            {matches.map((match) => (
              <li key={`${match.path}:${match.line}:${match.column}`}>
                <button onClick={() => void show(workspace, match)}>
                  <span className="dim">
                    {match.path}:{match.line}
                  </span>{' '}
                  {match.text}
                </button>
              </li>
            ))}
          </ul>
          {matches.length > 0 && writable && (
            <div className="task">
              <label>
                Sustituir por
                <input value={replacement} spellCheck={false} onChange={(event) => setReplacement(event.target.value)} />
              </label>
              <button
                onClick={() =>
                  void workspace.replaceEverywhere(query, replacement, matchCase).then((files) => {
                    setMatches(null);
                    setChanged(files);
                  })
                }
              >
                Sustituir en todos
              </button>
            </div>
          )}
        </>
      )}
      {changed !== null && <p role="status">Archivos cambiados: {changed}</p>}
    </details>
  );
}

function Problems({ workspace }: { workspace: Workspace }) {
  const programs = useWorkspace(workspace, (state) => state.entries.filter(({ path }) => isaOf(path) !== null).length);
  const [problems, setProblems] = useState<Problem[] | null>(null);
  return (
    <details>
      <summary>Problemas del proyecto</summary>
      <div className="buttons">
        <button disabled={programs === 0} onClick={() => void workspace.problems().then(setProblems)}>
          Comprobar todos los programas
        </button>
      </div>
      {problems && (
        <>
          <p className="dim" role="status">
            {problems.length === 0 ? 'Todos se pueden ensamblar' : `${problems.length} problemas`}
          </p>
          <ul className="matches">
            {problems.map((item) => (
              <li key={`${item.path}:${item.line}:${item.column}:${item.message}`}>
                <button onClick={() => void show(workspace, item)}>
                  <span className="dim">
                    {item.path}:{item.line}
                  </span>{' '}
                  {item.message}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
