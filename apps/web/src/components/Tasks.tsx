import type { FormEvent } from 'react';

/** Asks for a name in place. Null if the user changes their mind. */
export function NameForm({ label, initial, maxLength, onDone }: { label: string; initial: string; maxLength?: number; onDone(name: string | null): void }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onDone(String(new FormData(event.currentTarget).get('name')).trim());
  };
  return (
    <form className="task" onSubmit={submit} onKeyDown={(event) => event.key === 'Escape' && onDone(null)}>
      <label>
        {label}
        <input name="name" defaultValue={initial} maxLength={maxLength} autoFocus required autoComplete="off" spellCheck={false} />
      </label>
      <button type="submit">Aceptar</button>
      <button type="button" onClick={() => onDone(null)}>
        Cancelar
      </button>
    </form>
  );
}

/** What cannot be undone is not one key away: holding Enter would do it. */
export function Confirm({ text, action, isFinal = false, onDone }: { text: string; action: string; isFinal?: boolean; onDone(accepted: boolean): void }) {
  return (
    <div className="task" role="group" aria-label={action}>
      <p>{text}</p>
      <button autoFocus={!isFinal} onClick={() => onDone(true)}>
        {action}
      </button>
      <button autoFocus={isFinal} onClick={() => onDone(false)}>
        Cancelar
      </button>
    </div>
  );
}
