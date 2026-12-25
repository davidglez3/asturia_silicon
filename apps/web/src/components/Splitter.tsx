import { useEffect, useState } from 'react';

const KEY = 'asturia-silicon:program-width';
const [MIN, INITIAL, MAX] = [260, 310, 720];
const limit = (width: number) => Math.round(Math.min(MAX, Math.max(MIN, width)));

function stored(): number {
  try {
    return limit(Number(window.localStorage.getItem(KEY)) || INITIAL);
  } catch {
    return INITIAL;
  }
}

/** Changes the width of the program panel, with the pointer or the arrows. */
export function Splitter() {
  const [width, setWidth] = useState(stored);
  useEffect(() => {
    document.documentElement.style.setProperty('--program-width', `${width}px`);
    try {
      window.localStorage.setItem(KEY, String(width));
    } catch {
      // It will have the initial width next time.
    }
  }, [width]);
  return (
    <div
      className="splitter"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Ancho del panel del programa"
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={width}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -20, ArrowRight: 20 }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        setWidth(limit(width + step));
      }}
      onDoubleClick={() => setWidth(INITIAL)}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) setWidth(limit(event.clientX));
      }}
    />
  );
}
