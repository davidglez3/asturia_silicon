import type { ReactNode } from 'react';
import { wiresOf, type Wire } from '../simulator/activity';
import type { ComponentId } from '../simulator/components';
import { level } from '../simulator/decode';
import { hex, lines, word } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';

interface PartProps {
  session: Session;
  id: ComponentId;
  children: ReactNode;
}

function Part({ session, id, children }: PartProps) {
  const selected = useSession(session, (state) => state.selected === id);
  const active = useSession(session, (state) => state.snapshot?.active.has(id) ?? false);
  const select = () => session.select(id);
  return (
    <g
      className="part"
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      data-id={id}
      data-active={active}
      onClick={select}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select();
        }
      }}
    >
      {children}
    </g>
  );
}

function Box(props: { x: number; y: number; w: number; h: number; title: string }) {
  const { x, y, w, h, title } = props;
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={4} />
      <text className="part-title" x={x + 10} y={y + 20}>
        {title}
      </text>
    </>
  );
}

const WIRES: Record<Wire, string> = {
  'pc-address': 'M180 82 H470',
  'data-ir': 'M470 196 H440 V356 H190 V166 H180',
  'ir-control': 'M105 200 V236',
  'registers-alu': 'M340 130 H360',
  'alu-flags': 'M415 155 V206',
};

/** 2D diagram: an accessible alternative to the 3D scene, with the same data. */
export function Diagram({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const base = useSession(session, (state) => state.base);
  const machine = snapshot?.machine;
  const last = snapshot?.last;
  const used = new Set(
    snapshot && !snapshot.aggregated
      ? snapshot.recent.flatMap((event) => wiresOf(event, snapshot.instruction))
      : [],
  );
  const bus = machine?.bus;
  const show = (value: number | undefined) => (value === undefined ? '—' : hex(value));
  const control = bus && [level(bus.control, 0), level(bus.control, 1)];
  const flags = machine?.flags;
  const small = base === 'bin' ? 'dec' : base;

  return (
    <div className="diagram">
      <svg viewBox="0 0 900 430" role="group" aria-label="Esquema de la máquina">
        <Part session={session} id="cpu">
          <Box x={15} y={15} w={455} h={350} title="CPU" />
        </Part>
        <g className="wires" aria-hidden="true">
          {(Object.keys(WIRES) as Wire[]).map((wire) => (
            <path key={wire} d={WIRES[wire]} data-wire={wire} data-active={used.has(wire)} />
          ))}
        </g>
        <Part session={session} id="cpu.pc">
          <Box x={30} y={48} w={150} h={64} title="PC" />
          <text x={40} y={96}>{show(machine?.pc)}</text>
        </Part>
        <Part session={session} id="cpu.ir">
          <Box x={30} y={136} w={150} h={64} title="IR" />
          <text x={40} y={184}>{show(machine?.instructionRegister)}</text>
        </Part>
        <Part session={session} id="cpu.control">
          <Box x={30} y={236} w={150} h={100} title="Control" />
          <text x={40} y={282}>{snapshot?.pipeline ? '5 etapas a la vez' : (last?.stage ?? '—')}</text>
          <text className="dim" x={40} y={306}>{last?.phase ?? ''}</text>
        </Part>
        <Part session={session} id="cpu.regs">
          <Box x={205} y={48} w={135} h={288} title="Registros" />
          {machine?.registers.map((value, index) => (
            <text key={index} x={215} y={96 + index * 30}>
              <tspan className="dim">R{index} </tspan>
              {word(value, small)}
            </text>
          ))}
        </Part>
        <Part session={session} id="cpu.alu">
          <path d="M360 48 L460 78 V140 L360 170 V122 L374 109 L360 96 Z" />
          <text className="part-title" x={392} y={114}>ALU</text>
        </Part>
        <Part session={session} id="cpu.flags">
          <Box x={360} y={206} w={100} h={64} title="Flags" />
          <text x={370} y={254}>
            {flags ? `${+flags.z}${+flags.n}${+flags.c}${+flags.v}` : '—'}
            <tspan className="dim"> ZNCV</tspan>
          </text>
        </Part>
        <Part session={session} id="bus.address">
          <rect className="bus address" x={470} y={62} width={230} height={40} />
          <text x={482} y={54}>Direcciones</text>
          <text className="on-bus" x={482} y={88}>{bus ? lines(bus.address) : '—'}</text>
        </Part>
        <Part session={session} id="bus.data">
          <rect className="bus data" x={470} y={176} width={230} height={40} />
          <text x={482} y={168}>Datos</text>
          <text className="on-bus" x={482} y={202}>{bus ? lines(bus.data) : '—'}</text>
        </Part>
        <Part session={session} id="bus.control">
          <rect className="bus control" x={470} y={290} width={230} height={40} />
          <text x={482} y={282}>Control</text>
          <text className="on-bus" x={482} y={316}>
            {control ? `RD=${control[0]}  WR=${control[1]}` : '—'}
          </text>
        </Part>
        <Part session={session} id="ram">
          <Box x={700} y={15} w={185} h={350} title="RAM" />
          <RamPreview session={session} />
        </Part>
        <Part session={session} id="clock">
          <Box x={15} y={380} w={455} h={40} title="Reloj" />
          <text x={90} y={400}>
            {last ? `ciclo ${last.cycle} · ${last.phase}` : '—'}
          </text>
        </Part>
      </svg>
    </div>
  );
}

function RamPreview({ session }: { session: Session }) {
  const snapshot = useSession(session, (state) => state.snapshot);
  if (!snapshot) return null;
  const { address, bytes } = snapshot.memory;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rows = Math.min(10, Math.floor(bytes.byteLength / 4));
  return Array.from({ length: rows }, (_, row) => (
    <text key={row} x={710} y={66 + row * 28}>
      <tspan className="dim">{hex(address + row * 4, 5).slice(2)} </tspan>
      {hex(view.getUint32(row * 4, true)).slice(2)}
    </text>
  ));
}
