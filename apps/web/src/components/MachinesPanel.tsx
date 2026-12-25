import { useRef, useState } from 'react';
import { MAX_MACHINES, useLibrary, type Library } from '../project/library';
import { size } from '../simulator/format';
import { MAX_NAME, parameter, type Machine } from '../simulator/machine';
import type { CacheShape } from '../workers/protocol';
import { Confirm, NameForm } from './Tasks';

type Task = { kind: 'create' } | { kind: 'rename' | 'remove'; id: string; name: string } | { kind: 'empty' };

const models = parameter('processor.model').names!;
const cacheText = (cache: CacheShape | null) => (cache ? size(cache.bytes) : 'no');

function summary({ config: { cpu, ramSize, waitStates, caches } }: Machine): string {
  const model = models.find(([id]) => id === cpu)![1];
  const cache = caches.instruction || caches.data ? `caché I ${cacheText(caches.instruction)}, D ${cacheText(caches.data)}` : 'sin caché';
  return `${model} · RAM ${size(ramSize)}, espera ${waitStates} · ${cache}`;
}

/** The machines of the project. The dialog changes the one in use. */
export function MachinesPanel({ library, onEdit }: { library: Library; onEdit(): void }) {
  const { phase, machines, active, error, unsaved, last } = useLibrary(library, (state) => state);
  const [task, setTask] = useState<Task | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const live = machines.filter(({ deleted }) => deleted === null);
  const deleted = machines.filter((entry) => entry.deleted !== null).reverse();
  const writable = phase === 'ready';
  /** For when what had the focus disappears. */
  const leave = () => title.current?.focus();
  const finish = () => {
    setTask(null);
    leave();
  };
  return (
    <section className="panel machines" aria-labelledby="maquinas">
      <header>
        <h2 id="maquinas" ref={title} tabIndex={-1}>
          Máquinas
        </h2>
        <button disabled={!writable || live.length >= MAX_MACHINES} onClick={() => setTask({ kind: 'create' })}>
          Crear máquina
        </button>
      </header>
      {phase === 'loading' && <p className="dim">Abriendo la biblioteca…</p>}
      {phase === 'readonly' && <p className="dim">Otra ventana está usando el proyecto. Aquí solo se puede ver la biblioteca, y los cambios de la máquina no se guardan.</p>}
      {(error || unsaved) && (
        <div className="field-error" role="alert">
          {error && (
            <p>
              {error} {phase !== 'unavailable' && (
                <button
                  onClick={() => {
                    library.dismissError();
                    leave();
                  }}
                >
                  Entendido
                </button>
              )}
            </p>
          )}
          {unsaved && (
            <p>
              {unsaved}. Los cambios se perderán al cerrar la página. {' '}
              <button
                onClick={() => {
                  void library.save();
                  leave();
                }}
              >
                Reintentar
              </button>
            </p>
          )}
        </div>
      )}
      {task?.kind === 'create' && (
        <NameForm
          label="Nombre de la máquina nueva"
          initial=""
          maxLength={MAX_NAME}
          onDone={(name) => {
            finish();
            if (name !== null) void library.create(name);
          }}
        />
      )}
      {last && (
        <div className="task" role="status">
          <p>Has borrado «{last.name}».</p>
          <button
            onClick={() => {
              void library.restore(last.id);
              leave();
            }}
          >
            Deshacer
          </button>
          <button
            onClick={() => {
              library.dismissLast();
              leave();
            }}
          >
            Cerrar
          </button>
        </div>
      )}
      <ul className="machine-list">
        {live.map((entry) => {
          const { id, name, description } = entry.identity;
          const inUse = id === active;
          return (
            <li key={id} aria-current={inUse ? 'true' : undefined}>
              <h3>
                {name} {inUse && <small>En uso</small>}
              </h3>
              {description && <p>{description}</p>}
              <p className="dim">{summary(entry)}</p>
              {task && 'id' in task && task.id === id ? (
                task.kind === 'rename' ? (
                  <NameForm
                    label="Nombre nuevo"
                    initial={name}
                    maxLength={MAX_NAME}
                    onDone={(value) => {
                      finish();
                      if (value !== null) void library.rename(id, value);
                    }}
                  />
                ) : (
                  <Confirm
                    text={`¿Borrar «${name}»? ${inUse ? 'Es la que está en uso: se pondrá otra y el programa volverá al principio. ' : ''}La podrás recuperar.`}
                    action="Borrar"
                    onDone={(accepted) => {
                      finish();
                      if (accepted) void library.remove(id);
                    }}
                  />
                )
              ) : (
                <div className="buttons">
                  {inUse ? (
                    <button aria-label={`Configurar ${name}`} aria-haspopup="dialog" onClick={onEdit}>
                      Configurar
                    </button>
                  ) : (
                    <button aria-label={`Usar ${name}`} title="El programa vuelve al principio" disabled={!writable} onClick={() => void library.use(id)}>
                      Usar
                    </button>
                  )}
                  <button aria-label={`Duplicar ${name}`} disabled={!writable || live.length >= MAX_MACHINES} onClick={() => void library.duplicate(id)}>
                    Duplicar
                  </button>
                  <button aria-label={`Renombrar ${name}`} disabled={!writable} onClick={() => setTask({ kind: 'rename', id, name })}>
                    Renombrar
                  </button>
                  <button aria-label={`Borrar ${name}`} disabled={!writable || live.length < 2} onClick={() => setTask({ kind: 'remove', id, name })}>
                    Borrar
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {live.length > 0 && (
        <p className="dim">Al usar otra máquina, el programa vuelve al principio. La arquitectura la determina el programa.</p>
      )}
      {deleted.length > 0 && (
        <details>
          <summary>Recuperar ({deleted.length})</summary>
          <p className="dim">Borradas, o sustituidas al importar un proyecto. No se exportan.</p>
          <ul className="machine-list">
            {deleted.map((entry) => (
              <li key={entry.identity.id}>
                <h3>{entry.identity.name}</h3>
                <p className="dim">
                  {summary(entry)}. {new Date(entry.deleted!).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}
                </p>
                <div className="buttons">
                  <button
                    aria-label={`Recuperar ${entry.identity.name}`}
                    disabled={!writable}
                    onClick={() => {
                      void library.restore(entry.identity.id);
                      leave();
                    }}
                  >
                    Recuperar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {task?.kind === 'empty' ? (
            <Confirm
              text={`¿Borrar para siempre ${deleted.length === 1 ? 'esta máquina' : `estas ${deleted.length} máquinas`}? No se podrá deshacer.`}
              action="Borrar para siempre"
              isFinal
              onDone={(accepted) => {
                finish();
                if (accepted) void library.empty();
              }}
            />
          ) : (
            <div className="buttons">
              <button disabled={!writable} onClick={() => setTask({ kind: 'empty' })}>
                Vaciar
              </button>
            </div>
          )}
        </details>
      )}
    </section>
  );
}
