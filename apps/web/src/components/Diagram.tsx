import type { ReactNode } from 'react';
import { forwardedIn, wiresOf, type Wire } from '../simulator/activity';
import type { ComponentId } from '../simulator/components';
import { level, registerName } from '../simulator/decode';
import { count, hex, lines, word } from '../simulator/format';
import { useSession, type Session } from '../simulator/session';

interface Props {
  session: Session;
  /** A component has been selected. */
  onInspect(): void;
}

interface PartProps extends Props {
  id: ComponentId;
  children: ReactNode;
}

function Part({ session, onInspect, id, children }: PartProps) {
  const selected = useSession(session, (state) => state.selected === id);
  const active = useSession(session, (state) => state.snapshot?.active.has(id) ?? false);
  const select = () => {
    session.select(id);
    onInspect();
  };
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
  'data-cache': 'M470 206 H465 V300 H460',
  'cache-ir': 'M410 336 V350 H195 V160 H180',
  'ir-control': 'M105 200 V236',
  'registers-alu': 'M340 130 H360',
  'alu-flags': 'M415 155 V206',
};

/** 2D diagram: an accessible alternative to the 3D scene, with the same data. */
export function Diagram({ session, onInspect }: Props) {
  const snapshot = useSession(session, (state) => state.snapshot);
  const base = useSession(session, (state) => state.base);
  const machine = snapshot?.machine;
  const last = snapshot?.last;
  const caches = snapshot?.caches ?? null;
  const devices = snapshot?.devices;
  // With a cache, what is read goes through it.
  const wires = (Object.keys(WIRES) as Wire[]).filter(
    (wire) =>
      (caches ? wire !== 'data-ir' : !wire.includes('cache')) &&
      (wire !== 'alu-flags' || machine?.isa !== 'rv32i'),
  );
  const used = new Set(
    snapshot && !snapshot.aggregated
      ? snapshot.recent.flatMap((event) => wiresOf(event, snapshot.executing, caches !== null, forwardedIn(snapshot)))
      : [],
  );
  const bus = machine?.bus;
  const show = (value: number | undefined) => (value === undefined ? '—' : hex(value));
  const control = bus && [level(bus.control, 0), level(bus.control, 1)];
  const flags = machine?.flags;
  const isRiscV = machine?.isa === 'rv32i';
  // Eight at a time: in RV32I, the group of the last one written.
  const written = isRiscV ? (snapshot?.events.findLast((event) => event.kind === 'register')?.register ?? 10) : 0;
  const firstRegister = written - (written % 8);
  const small = base === 'bin' ? 'dec' : base;

  return (
    <div className="diagram">
      <svg viewBox="0 0 900 450" role="group" aria-label="Esquema de la máquina">
        <Part {...{ session, onInspect }} id="cpu">
          <Box x={15} y={15} w={455} h={350} title="CPU" />
        </Part>
        <g className="wires" aria-hidden="true">
          {wires.map((wire) => (
            <path key={wire} d={WIRES[wire]} data-wire={wire} data-active={used.has(wire)} />
          ))}
        </g>
        <Part {...{ session, onInspect }} id="cpu.pc">
          <Box x={30} y={48} w={150} h={64} title="PC" />
          <text x={40} y={96}>{show(machine?.pc)}</text>
        </Part>
        <Part {...{ session, onInspect }} id="cpu.ir">
          <Box x={30} y={136} w={150} h={64} title="IR" />
          <text x={40} y={184}>{show(machine?.instructionRegister)}</text>
        </Part>
        <Part {...{ session, onInspect }} id="cpu.control">
          <Box x={30} y={236} w={150} h={100} title="Control" />
          <text x={40} y={282}>{snapshot?.pipeline ? '5 etapas a la vez' : (last?.stage ?? '—')}</text>
          <text className="dim" x={40} y={306}>{last?.phase ?? ''}</text>
        </Part>
        <Part {...{ session, onInspect }} id="cpu.regs">
          <Box x={205} y={48} w={135} h={288} title={isRiscV ? `x${firstRegister} a x${firstRegister + 7}` : 'Registros'} />
          {machine?.registers.slice(firstRegister, firstRegister + 8).map((value, index) => (
            <text key={index} x={215} y={96 + index * 30}>
              <tspan className="dim">{registerName(machine.isa, firstRegister + index)} </tspan>
              {/* Longer names leave no room for the prefix. */}
              {isRiscV && small === 'hex' ? hex(value).slice(2) : word(value, small)}
            </text>
          ))}
        </Part>
        <Part {...{ session, onInspect }} id="cpu.alu">
          <path d="M360 48 L460 78 V140 L360 170 V122 L374 109 L360 96 Z" />
          <text className="part-title" x={392} y={114}>ALU</text>
        </Part>
        {!isRiscV && (
        <Part {...{ session, onInspect }} id="cpu.flags">
          <Box x={360} y={206} w={100} h={64} title="Flags" />
          <text x={370} y={254}>
            {flags ? `${+flags.z}${+flags.n}${+flags.c}${+flags.v}` : '—'}
            <tspan className="dim"> ZNCV</tspan>
          </text>
        </Part>
        )}
        {caches && (
          <Part {...{ session, onInspect }} id="cpu.cache">
            <Box x={350} y={280} w={110} h={56} title="Caché" />
            <text x={360} y={326}>
              <tspan className="dim">✓ </tspan>
              {count(caches.code.hits + caches.data.hits)}
            </text>
          </Part>
        )}
        <Part {...{ session, onInspect }} id="bus.address">
          <rect className="bus address" x={470} y={62} width={230} height={40} />
          <text x={482} y={54}>Direcciones</text>
          <text className="on-bus" x={482} y={88}>{bus ? lines(bus.address) : '—'}</text>
        </Part>
        <Part {...{ session, onInspect }} id="bus.data">
          <rect className="bus data" x={470} y={176} width={230} height={40} />
          <text x={482} y={168}>Datos</text>
          <text className="on-bus" x={482} y={202}>{bus ? lines(bus.data) : '—'}</text>
        </Part>
        <Part {...{ session, onInspect }} id="bus.control">
          <rect className="bus control" x={470} y={290} width={230} height={40} />
          <text x={482} y={282}>Control</text>
          <text className="on-bus" x={482} y={316}>
            {control ? `RD=${control[0]}  WR=${control[1]}` : '—'}
            {isRiscV && bus && `  BE=${lines(bus.byteEnables, 4).slice(0, 4).trim()}`}
          </text>
        </Part>
        <Part {...{ session, onInspect }} id="ram">
          <Box x={700} y={15} w={185} h={350} title="RAM" />
          <RamPreview session={session} />
        </Part>
        <g className="wires" aria-hidden="true">
          <path d="M585 330 V380" />
        </g>
        <Part {...{ session, onInspect }} id="devices">
          <Box x={485} y={380} w={400} h={60} title="Periféricos" />
          <text x={495} y={428}>
            <tspan className="dim">consola </tspan>
            {devices?.console.text.replace(/\s+/g, ' ').slice(-12) || '—'}
            <tspan className="dim"> interrupción </tspan>
            {!devices ? '—' : devices.interrupts.returnTo !== null ? 'atendiendo' : devices.interrupts.pending.length > 0 ? 'pendiente' : 'no'}
          </text>
        </Part>
        <Part {...{ session, onInspect }} id="clock">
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
