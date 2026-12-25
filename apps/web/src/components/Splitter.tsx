import { useRef } from 'react';
import { LIMITS, useSpaces, type Sizes, type Spaces } from '../spaces/spaces';

const NAMES: Record<keyof Sizes, string> = {
  program: 'Ancho del panel del programa',
  hardware: 'Ancho del panel de hardware',
  scene: 'Alto de la vista',
};
/** Without a chosen height, the scene leaves only the start of the data in sight. */
const FULL = 95;
/** What the centre needs. */
const CENTRE = 340;

/** Keys that make each part larger and smaller. */
const KEYS: Record<keyof Sizes, [larger: string, smaller: string, step: number]> = {
  program: ['ArrowRight', 'ArrowLeft', 20],
  hardware: ['ArrowLeft', 'ArrowRight', 20],
  scene: ['ArrowDown', 'ArrowUp', 5],
};

/** Changes the size of a part of the space, with the pointer or the arrows. */
export function Splitter({ spaces, part }: { spaces: Spaces; part: keyof Sizes }) {
  const bar = useRef<HTMLDivElement>(null);
  const size = useSpaces(spaces, ({ active, spaces: all }) => all[active].sizes[part]) ?? FULL;
  const [larger, smaller, step] = KEYS[part];
  const [min, max] = LIMITS[part];
  const resize = (next: number) => {
    // The others keep their size, and the centre must not disappear.
    const room = part === 'scene' ? max : size + (document.querySelector('.stage')?.clientWidth ?? Infinity) - CENTRE;
    spaces.resize(part, next > size ? Math.max(size, Math.min(next, room)) : next);
  };
  const follow = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const parent = bar.current!.parentElement!.getBoundingClientRect();
    if (part === 'program') resize(clientX - parent.left);
    else if (part === 'hardware') resize(parent.right - clientX);
    else resize((100 * (clientY - bar.current!.previousElementSibling!.getBoundingClientRect().top)) / parent.height);
  };
  return (
    <div
      ref={bar}
      className="splitter"
      data-part={part}
      role="separator"
      tabIndex={0}
      aria-orientation={part === 'scene' ? 'horizontal' : 'vertical'}
      aria-label={NAMES[part]}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={size}
      onKeyDown={(event) => {
        const change = { [larger]: step, [smaller]: -step }[event.key];
        if (change === undefined) return;
        event.preventDefault();
        resize(size + change);
      }}
      onDoubleClick={() => spaces.resize(part, null)}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
      }}
    />
  );
}

/** Sizes of a space, for the styles. */
export function sizesOf({ program, hardware, scene }: Sizes): Record<string, string> {
  return {
    '--program-width': `${program}px`,
    '--hardware-width': `${hardware}px`,
    ...(scene !== null && { '--scene-height': `${scene}%` }),
  };
}
