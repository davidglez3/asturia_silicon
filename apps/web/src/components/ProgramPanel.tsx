import { useRef, useState } from 'react';
import { Editor } from '../editor/Editor';
import { TextEditor } from '../editor/TextEditor';
import { useWorkspace, type Workspace } from '../project/workspace';
import { ProjectPanel } from './ProjectPanel';
import { EXAMPLES } from '../simulator/examples';
import { useSession, type Session } from '../simulator/session';
import { titleOf } from '../simulator/saved';
import type { Isa } from '../workers/protocol';

const ARCHITECTURES: [Isa, string][] = [
  ['v1', 'AsturIA v1'],
  ['rv32i', 'RISC-V (RV32I)'],
];

function Tabs({ workspace }: { workspace: Workspace }) {
  const { tabs, active, unsaved } = useWorkspace(workspace, (state) => state);
  if (tabs.length === 0) return null;
  return (
    <nav className="tabs" aria-label="Archivos abiertos">
      <button aria-current={active === null ? 'page' : undefined} onClick={() => void workspace.activate(null)}>
        Programa suelto
      </button>
      {tabs.map((path) => (
        <span key={path}>
          <button aria-current={active === path ? 'page' : undefined} title={path} onClick={() => void workspace.activate(path)}>
            {path.slice(path.lastIndexOf('/') + 1)}
            {unsaved.includes(path) && <span aria-label="sin guardar"> •</span>}
          </button>
          <button aria-label={`Cerrar ${path}`} onClick={() => void workspace.close(path)}>
            ×
          </button>
        </span>
      ))}
    </nav>
  );
}

/** Programs of the user that an example or a file replaced. */
function Previous({ session }: { session: Session }) {
  const previous = useSession(session, (state) => state.previous);
  if (previous.length === 0) return null;
  return (
    <details className="project-files">
      <summary>Programas anteriores ({previous.length})</summary>
      <ul className="files">
        {previous.map((program) => (
          <li key={`${program.date}:${program.isa}`}>
            <button className="file" title={program.source.slice(0, 400)} onClick={() => void session.recover(program).then(() => document.querySelector<HTMLElement>('.program .cm-content')?.focus())}>
              Recuperar «{titleOf(program)}» ({program.isa === 'v1' ? 'AsturIA v1' : 'RISC-V'},{' '}
              {new Date(program.date).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })})
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ProgramPanel({ session, workspace }: { session: Session; workspace: Workspace }) {
  const file = useSession(session, (state) => state.file);
  const active = useWorkspace(workspace, (state) => state.active);
  const revision = useWorkspace(workspace, (state) => state.revision);
  const writable = useWorkspace(workspace, (state) => state.phase === 'ready');
  /** A file that is only edited: the program is still the previous one. */
  const text = active !== null && active !== file ? active : null;
  const exampleId = useSession(session, (state) => state.exampleId);
  const isa = useSession(session, (state) => state.config.isa);
  const fileInput = useRef<HTMLInputElement>(null);
  const documentId = useSession(session, (state) => state.documentId);
  const diagnostics = useSession(session, (state) => state.diagnostics);
  const dirty = useSession(session, (state) => state.dirty);
  const ready = useSession(session, (state) => state.phase === 'ready');
  const breakpointLines = useSession(session, (state) => state.breakpointLines);
  const modified = useSession(
    session,
    (state) => EXAMPLES.some((item) => item.id === state.exampleId && item.source !== state.source),
  );
  const [copied, setCopied] = useState<string | null>(null);
  const example = EXAMPLES.find((item) => item.id === exampleId);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(session.getState().source);
      setCopied('Copiado');
    } catch {
      setCopied('No se ha podido copiar');
    }
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <section className="panel program" aria-labelledby="programa">
      <header>
        <h2 id="programa">Programa</h2>
        <select
          aria-label="Abrir un ejemplo"
          value={exampleId ?? ''}
          onChange={(event) => void session.openExample(event.target.value)}
        >
          {exampleId === null && <option value="">{file ?? 'Mi programa'}</option>}
          {EXAMPLES.filter((item) => item.isa === isa).map((item, index) => (
            <option key={item.id} value={item.id}>
              {index + 1}. {item.title}
            </option>
          ))}
        </select>
      </header>
      <div className="source">
        <label>
          Arquitectura
          <select value={isa} disabled={file !== null} title={file === null ? undefined : 'La indica la extensión del archivo'} onChange={(event) => void session.setIsa(event.target.value as Isa)}>
            {ARCHITECTURES.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          title="Un programa en ensamblador, o un ejecutable ELF para RV32I"
          onClick={() => fileInput.current?.click()}
        >
          Abrir archivo
        </button>
        <input
          ref={fileInput}
          type="file"
          hidden
          aria-label="Archivo del programa"
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            // The same file can be opened again.
            event.target.value = '';
            void file?.arrayBuffer().then((bytes) => session.openFile(new Uint8Array(bytes)));
          }}
        />
      </div>
      <details className="project-files">
        <summary>Archivos del proyecto</summary>
        <ProjectPanel workspace={workspace} />
      </details>
      <Previous session={session} />
      <Tabs workspace={workspace} />
      {text === null ? (
        <Editor key={documentId} session={session} readOnly={file !== null && !writable} />
      ) : (
        <TextEditor key={`${text}:${revision}`} workspace={workspace} path={text} />
      )}
      {text !== null && (
        <p className="dim">
          Este archivo solo se edita. {/\.(?:c|h|rs)$/i.test(text) ? 'No hay compilador de C ni de Rust en la aplicación. ' : ''}El programa
          cargado es {file ?? 'el suelto'}.
        </p>
      )}
      <div className="buttons">
        <button disabled={!ready || !dirty} title="Ctrl + Intro" onClick={() => void session.load()}>
          Ensamblar
        </button>
        <button onClick={() => void copy()}>{copied ?? 'Copiar'}</button>
        {modified && example && (
          <button onClick={() => void session.openExample(example.id)}>Restaurar ejemplo</button>
        )}
        <span className="dim" role="status">
          {diagnostics.length === 0 && !dirty ? 'Programa cargado' : ''}
        </span>
      </div>
      <p className="dim" aria-live="polite">
        {breakpointLines.length === 0
          ? 'Sin breakpoints. Pulsa el margen de una línea, o F7, para añadir uno.'
          : `${breakpointLines.length === 1 ? 'Breakpoint en la línea' : 'Breakpoints en las líneas'} ${breakpointLines.join(', ')}.`}
      </p>
      {diagnostics.length > 0 && (
        <ul className="diagnostics" role="alert">
          {diagnostics.map((item) => (
            <li key={`${item.line}:${item.column}`}>
              Línea {item.line}, columna {item.column}: {item.message}
            </li>
          ))}
        </ul>
      )}
      {example && (
        <details className="lesson" open>
          <summary>{example.title}</summary>
          <p>{example.objective}</p>
          <p>
            <strong>Resultado esperado:</strong> {example.result}
            {modified && ' Has modificado el ejemplo, así que el tuyo puede ser distinto.'}
          </p>
          <p>{example.explanation}</p>
        </details>
      )}
    </section>
  );
}
