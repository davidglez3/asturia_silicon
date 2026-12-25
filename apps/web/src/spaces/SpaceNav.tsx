import { useEffect, useRef } from 'react';
import { SPACE_IDS, SPACES, useSpaces, type Spaces } from './spaces';

/** The workspaces, also with Alt and their number. */
export function SpaceNav({ spaces }: { spaces: Spaces }) {
  const active = useSpaces(spaces, (state) => state.active);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { altKey, ctrlKey, metaKey, shiftKey, code } = event;
      // AltGr, which writes characters, is Ctrl and Alt.
      if (!altKey || ctrlKey || metaKey || shiftKey || document.querySelector('dialog[open]')) return;
      const space = SPACE_IDS[Number(/^Digit([1-9])$/.exec(code)?.[1]) - 1];
      if (!space) return;
      event.preventDefault();
      spaces.open(space);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spaces]);
  useEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('[aria-current]');
    current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // What had the focus may have gone with the other space.
    if (document.activeElement === document.body && nav.current?.dataset.moved) current?.focus();
    if (nav.current) nav.current.dataset.moved = 'true';
  }, [active]);
  return (
    <nav className="spaces" aria-label="Espacios de trabajo" ref={nav}>
      {SPACE_IDS.map((id, index) => (
        <button key={id} aria-current={id === active ? 'page' : undefined} title={`Alt + ${index + 1}`} onClick={() => spaces.open(id)}>
          {SPACES[id].name}
        </button>
      ))}
    </nav>
  );
}
