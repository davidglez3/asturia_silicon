import { useState } from 'react';
import { Editor } from '../editor/Editor';
import { EXAMPLES } from '../simulator/examples';
import { useSession, type Session } from '../simulator/session';

export function ProgramPanel({ session }: { session: Session }) {
  const exampleId = useSession(session, (state) => state.exampleId);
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
          {exampleId === null && <option value="">Mi programa</option>}
          {EXAMPLES.map((item, index) => (
            <option key={item.id} value={item.id}>
              {index + 1}. {item.title}
            </option>
          ))}
        </select>
      </header>
      <Editor key={documentId} session={session} />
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
