import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { size } from '../simulator/format';
import { cleanName } from '../project/paths';
import { contentOf, INITIAL, INITIAL_CACHE, parameter, sameMachine, type Identity, type Notice, type ParameterId } from '../simulator/machine';
import { useSession, type Session } from '../simulator/session';
import type { CacheShape, CpuModel, MachineConfig } from '../workers/protocol';

type CacheId = keyof MachineConfig['caches'];

const CACHES: [CacheId, title: string][] = [
  ['instruction', 'Caché de instrucciones'],
  ['data', 'Caché de datos'],
];

const FIDELITY = {
  exact: 'Exacta: sigue la especificación del simulador',
  timing: 'Temporal: resultado exacto, ciclos según un modelo simplificado',
};

/** What is the same in every machine. It is said, because it cannot be chosen. */
const FIXED: [string, string][] = [
  ['Escrituras', 'Van directas a la RAM y no traen la línea a la caché. Si ya estaba, se actualiza.'],
  ['Reemplazo', 'Sale la línea que lleva más tiempo sin usarse (LRU).'],
  ['Bus', 'Uno, de 32 bits, para instrucciones y datos.'],
  ['Saltos', 'El pipeline supone que ninguno se toma.'],
  ['ALU', 'Tarda siempre 1 ciclo.'],
  ['Periféricos', 'Consola, temporizador, interrupciones y pantalla, siempre conectados.'],
];

const TITLES: Record<Notice['severity'], string> = {
  error: 'No es posible',
  warning: 'Atención',
  functional: 'Límite del simulador',
  performance: 'Rendimiento',
  educational: 'Simplificación',
};

const sets = ({ bytes, lineBytes, ways }: CacheShape) => bytes / (lineBytes * ways);

/** One setting, with what it does beside it. */
function Field({ id, value, notices, onChange }: { id: ParameterId; value: number; notices: Notice[]; onChange(value: number): void }) {
  const { names, numbers, range, effect, fidelity, unit, ...rest } = parameter(id);
  const errors = notices.filter((notice) => notice.parameter === id && notice.severity === 'error');
  const about = `sobre-${id}`;
  const common = { id, 'aria-describedby': about, 'aria-invalid': errors.length > 0 };
  const write = (number: number) => (unit === 'bytes' ? size(number) : String(number));
  return (
    <div className="setting">
      <div>
        <label htmlFor={id}>{rest.name}</label>
        {range ? (
          <span>
            <input
              {...common}
              type="number"
              min={range[0]}
              max={range[1]}
              required
              value={Number.isNaN(value) ? '' : value}
              onChange={(event) => onChange(event.target.valueAsNumber)}
            />
            {` ${unit}`}
          </span>
        ) : (
          <select {...common} value={value} onChange={(event) => onChange(Number(event.target.value))}>
            {names?.map(([, text], index) => (
              <option key={text} value={index}>
                {text}
              </option>
            ))}
            {numbers?.map((number) => (
              <option key={number} value={number}>
                {write(number)}
              </option>
            ))}
          </select>
        )}
      </div>
      <p id={about} className="dim">
        {effect} <span title={FIDELITY[fidelity]}>{fidelity === 'exact' ? 'Fidelidad exacta.' : 'Fidelidad temporal.'}</span>
      </p>
      {errors.map(({ code, message, proposal }) => (
        <p key={code} className="field-error" role="alert">
          {message}{' '}
          {proposal !== null && (
            <button
              type="button"
              onClick={() => {
                onChange(proposal);
                // This button disappears: the focus must not get lost.
                document.getElementById(id)?.focus();
              }}
            >
              Poner {names ? names[proposal]![1] : write(proposal)}
            </button>
          )}
        </p>
      ))}
    </div>
  );
}

function CacheFields({ id, title, cache, notices, onChange }: { id: CacheId; title: string; cache: CacheShape | null; notices: Notice[]; onChange(cache: CacheShape | null): void }) {
  const [open, setOpen] = useState(cache !== null && (cache.lineBytes !== INITIAL_CACHE.lineBytes || cache.ways !== INITIAL_CACHE.ways));
  const field = (key: keyof CacheShape) => (
    <Field id={`caches.${id}.${key}`} value={cache![key]} notices={notices} onChange={(value) => onChange({ ...cache!, [key]: value })} />
  );
  return (
    <fieldset>
      <legend>{title}</legend>
      <label className="check">
        <input type="checkbox" checked={cache !== null} onChange={(event) => onChange(event.target.checked ? INITIAL_CACHE : null)} />
        Instalada
      </label>
      {cache && (
        <>
          {field('bytes')}
          <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
            <summary>Avanzado: línea y vías</summary>
            {field('lineBytes')}
            {field('ways')}
          </details>
          {Number.isInteger(sets(cache)) && (
            <p>
              Resultado: {sets(cache)} {sets(cache) === 1 ? 'conjunto' : 'conjuntos'} de {cache.ways} {cache.ways === 1 ? 'vía' : 'vías'}.
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

function MachineForm({ session, onClose, children }: { session: Session; onClose(): void; children: ReactNode }) {
  const config = useSession(session, (state) => state.config);
  const identity = useSession(session, (state) => state.identity);
  /** The one that was opened. Another could be put in use in the meantime. */
  const [opened] = useState({ config, identity });
  const [draft, setDraft] = useState(config);
  const [names, setNames] = useState<Pick<Identity, 'name' | 'description'>>(identity);
  const [found, setNotices] = useState<Notice[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const change = (part: Partial<MachineConfig>) => setDraft({ ...draft, ...part });
  const incomplete = Number.isNaN(draft.waitStates);
  // What was found is about the previous value.
  const notices = incomplete ? [] : found;

  useEffect(() => {
    if (incomplete) return;
    let current = true;
    session.checkMachine(draft).then(
      (found) => {
        if (!current) return;
        setNotices(found);
        setFailure(null);
      },
      (error: unknown) => {
        if (!current) return;
        // The notices were about another draft.
        setNotices([]);
        setFailure(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      current = false;
    };
  }, [session, draft, incomplete]);

  const impossible = notices.some(({ severity }) => severity === 'error');
  const changed = !sameMachine(draft, config);
  const remarks = notices.filter(({ severity }) => severity !== 'error');
  const models = parameter('processor.model').names!;

  const apply = async (event: FormEvent) => {
    event.preventDefault();
    const { name, description } = names;
    // Only what was edited here: the rest may have changed in the meantime.
    const { isa: _, ...rest } = draft;
    try {
      // What is on the screen may be about the previous draft.
      const found = await session.checkMachine(draft);
      setNotices(found);
      if (found.some(({ severity }) => severity === 'error')) return;
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
      return;
    }
    const current = session.getState();
    if (current.identity.id !== opened.identity.id || contentOf(current) !== contentOf(opened)) {
      setFailure(`La máquina en uso, «${current.identity.name}», ya no es la que se abrió aquí. No se ha cambiado nada: cierra y vuelve a abrir la que quieras.`);
      return;
    }
    const named = { id: opened.identity.id, name: cleanName(name) || opened.identity.name, description: cleanName(description) };
    // Together: if another is being put in use, its values must not get this name.
    if (sameMachine(draft, current.config)) session.setIdentity(named);
    else if (!(await session.setConfig(rest, named))) {
      setFailure(session.getState().error ?? 'El simulador no ha aceptado la máquina');
      return;
    }
    onClose();
  };

  return (
    <form className="machine-form" onSubmit={(event) => void apply(event)}>
      {children}
      <div className="machine-names">
        <label>
          Nombre
          <input value={names.name} maxLength={80} required onChange={(event) => setNames({ ...names, name: event.target.value })} />
        </label>
        <label>
          Descripción
          <input value={names.description} maxLength={500} onChange={(event) => setNames({ ...names, description: event.target.value })} />
        </label>
      </div>
      <fieldset>
        <legend>Procesador y memoria</legend>
        <p className="dim">
          Arquitectura: {parameter('processor.isa').names!.find(([id]) => id === config.isa)![1]}. La determina el programa.
        </p>
        <Field
          id="processor.model"
          value={models.findIndex(([id]) => id === draft.cpu)}
          notices={notices}
          onChange={(value) => change({ cpu: models[value]![0] as CpuModel })}
        />
        <Field id="memory.ramBytes" value={draft.ramSize} notices={notices} onChange={(ramSize) => change({ ramSize })} />
        <Field id="memory.waitStates" value={draft.waitStates} notices={notices} onChange={(waitStates) => change({ waitStates })} />
      </fieldset>
      {CACHES.map(([id, title]) => (
        <CacheFields key={id} {...{ id, title, notices }} cache={draft.caches[id]} onChange={(cache) => change({ caches: { ...draft.caches, [id]: cache } })} />
      ))}
      <section className="remarks" aria-live="polite">
        {remarks.length > 0 && <h3>Qué conviene saber</h3>}
        {remarks.map(({ code, severity, message }) => (
          <p key={code}>
            <strong>{TITLES[severity]}.</strong> {message}
          </p>
        ))}
      </section>
      <details>
        <summary>Lo que no se puede cambiar</summary>
        <dl className="pairs">
          {FIXED.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </details>
      {failure && (
        <p className="field-error" role="alert">
          {failure}
        </p>
      )}
      <footer>
        <p className="dim">{changed ? 'Al aplicar, el programa vuelve al principio.' : 'Sin cambios en la máquina.'}
          {session.isGuest && ' Otra ventana está usando el proyecto: aquí los cambios se pierden al cerrar.'}</p>
        <button type="button" onClick={() => setDraft({ ...INITIAL, isa: draft.isa })}>
          Valores iniciales
        </button>
        <button type="submit" className="primary" disabled={impossible || incomplete}>
          Aplicar
        </button>
      </footer>
    </form>
  );
}

/** Where the machine is chosen. Nothing changes until it is applied. */
export function MachineDialog({ session, open, onClose, onLibrary }: { session: Session; open: boolean; onClose(): void; onLibrary(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog ref={dialog} className="machine" onCancel={onClose} onClose={() => !dialog.current?.open && onClose()} aria-labelledby="maquina">
      {open && (
        <MachineForm session={session} onClose={onClose}>
          <header>
            <h2 id="maquina">Máquina</h2>
            <button type="button" onClick={onLibrary}>
              Mis máquinas
            </button>
            <button type="button" onClick={onClose}>
              Cancelar
            </button>
          </header>
        </MachineForm>
      )}
    </dialog>
  );
}

