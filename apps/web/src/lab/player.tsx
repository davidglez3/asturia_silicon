import { useEffect, useState } from 'react';

const DURATION_MS = 4000;

/** Moves through the time of a trace. A new trace is shown finished. */
export function usePlayer(trace: unknown, end: number, step: number) {
  const [state, setState] = useState({ trace, time: end, playing: false });
  // Derived during rendering: never shows the new trace at the old time.
  const current = state.trace === trace ? state : { trace, time: end, playing: false };

  const { playing } = current;
  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const time = Math.min(end, Math.floor((((now - start) / DURATION_MS) * end) / step) * step);
      setState({ trace, time: Math.max(0, time), playing: time < end });
      if (time < end) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, trace, end, step]);

  return {
    time: current.time,
    playing,
    setTime: (time: number) =>
      setState({ trace, time: Math.round(time / step) * step, playing: false }),
    toggle: () => setState({ trace, time: playing ? current.time : 0, playing: !playing }),
  };
}

export type PlayerState = ReturnType<typeof usePlayer>;

export function Player(props: { player: PlayerState; end: number; step: number; unit: string }) {
  const { player, end, step, unit } = props;
  return (
    <div className="player">
      <button disabled={end === 0} onClick={player.toggle}>
        {player.playing ? 'Detener' : 'Ver a cámara lenta'}
      </button>
      <label>
        Instante
        <input
          type="range"
          min={0}
          max={end}
          step={step}
          value={player.time}
          disabled={end === 0}
          aria-valuetext={`${player.time} ${unit}`}
          onChange={({ target }) => player.setTime(Number(target.value))}
        />
      </label>
      <span className="reading">
        {player.time} {unit}
      </span>
    </div>
  );
}
