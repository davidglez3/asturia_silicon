import type { PointerEvent } from 'react';

export interface Lane {
  name: string;
  /** Value at the cursor, for people. */
  value: string;
  /** SVG path in a box of 1000 × 30, with time to the right. */
  path: string;
}

/** One strip per signal, sharing the time axis and its cursor. */
export function Waves(props: {
  lanes: Lane[];
  end: number;
  time: number;
  unit: string;
  onTime(time: number): void;
}) {
  const { lanes, end, time, unit, onTime } = props;
  const x = (time / end) * 1000;
  const point = (event: PointerEvent<HTMLElement>) => {
    if (event.type === 'pointermove' && event.buttons === 0) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    onTime(Math.round(Math.min(1, Math.max(0, (event.clientX - left) / width)) * end));
  };
  return (
    <div className="waves" role="group" aria-label="Señales en el tiempo">
      {lanes.map(({ name, value, path }) => (
        <div className="wave" key={name}>
          <span className="wave-name">{name}</span>
          <span className="reading">{value}</span>
          {/* The slider of the player does the same with the keyboard. */}
          <div className="wave-plot" onPointerDown={point} onPointerMove={point}>
            <svg viewBox="0 -3 1000 36" preserveAspectRatio="none" aria-hidden="true">
              <path className="rest" d="M0 30 H1000" />
              <path d={path} />
              <path className="cursor" d={`M${x} -3 V33`} />
            </svg>
          </div>
        </div>
      ))}
      <p className="wave-axis" aria-hidden="true">
        <span>0</span>
        <span>
          {end} {unit}
        </span>
      </p>
    </div>
  );
}
