import { componentsOf, concerns, involved } from '../simulator/activity';
import { COMPONENTS, PIPELINE_DESCRIPTIONS, RIGOR_TEXT, RV32I_INFO, type ComponentId } from '../simulator/components';
import { value, type Lines } from '../simulator/decode';
import { bin, count, dec, describeEvent, hex, lines } from '../simulator/format';
import { useSession, type Session, type Snapshot } from '../simulator/session';

interface Reading {
  /** Situation in words. */
  state: string;
  /** Number shown in several bases, when there is a single one. */
  number?: number | null;
}

function busReading(group: Lines, idle: string): Reading {
  const number = value(group);
  if (number !== null) return { state: 'Activo', number };
  return { state: group.low === 0 && group.high === 0 ? idle : `Líneas: ${lines(group)}` };
}

function read(id: ComponentId, { machine, memory, last, recent, aggregated, pipeline, caches, devices }: Snapshot): Reading {
  const { bus, flags } = machine;
  const status = { running: 'Operativa', halted: 'Detenida: el programa ha terminado', faulted: 'Detenida por un fallo' };
  switch (id) {
    case 'clock':
      return { state: last ? `Ciclo ${count(last.cycle)}, microfase ${last.phase}` : 'Sin empezar' };
    case 'cpu':
      return { state: status[machine.status] };
    case 'cpu.pc':
      return { state: pipeline ? 'Dirección de la próxima lectura' : 'Dirección de la instrucción en curso', number: machine.pc };
    case 'cpu.ir':
      return {
        state: pipeline
          ? 'Última instrucción leída'
          : machine.decoded
            ? 'Instrucción decodificada'
            : 'Sin decodificar',
        number: machine.instructionRegister,
      };
    case 'cpu.control':
      if (machine.status !== 'running') return { state: status[machine.status] };
      if (pipeline) {
        const busy = pipeline.cycles.at(-1)?.stages.filter(({ activity }) => activity !== 'empty');
        return { state: `Etapas ocupadas: ${busy?.length ?? 0} de 5` };
      }
      return { state: last ? last.stage ? `Etapa ${last.stage}` : 'Etapa desconocida: la traza no guarda eventos' : 'Sin empezar' };
    case 'cpu.regs':
      return { state: `${machine.registers.length} registros; consulta el panel Registros` };
    case 'cpu.alu':
      if (aggregated) return { state: 'En uso' };
      return {
        state: recent.some((event) => componentsOf(event).includes('cpu.alu'))
          ? 'Acaba de operar'
          : 'En reposo',
      };
    case 'cpu.flags':
      return { state: `Z=${+flags.z} N=${+flags.n} C=${+flags.c} V=${+flags.v}` };
    case 'bus': {
      const [low, high] = [bus.address.low, bus.address.high];
      return { state: low === 0 && high === 0 ? 'Libre' : 'Ocupado' };
    }
    case 'bus.address':
      return busReading(bus.address, 'Libre: todas las líneas en Z');
    case 'bus.data':
      return busReading(bus.data, 'Libre: todas las líneas en Z');
    case 'bus.control':
      return {
        state:
          `RD, WR: ${lines({ low: reverse(bus.control.low), high: reverse(bus.control.high) }, 2)}` +
          (machine.isa === 'rv32i' ? `; BE: ${lines(bus.byteEnables, 4)}` : ''),
      };
    case 'cpu.cache': {
      if (!caches) return { state: 'No instalada: actívala en «Máquina»' };
      const installed = [caches.code, caches.data].filter((cache) => cache !== null);
      const hits = installed.reduce((sum, cache) => sum + cache.hits, 0);
      const total = installed.reduce((sum, cache) => sum + cache.misses, hits);
      return { state: total === 0 ? 'Vacía' : `${Math.round((100 * hits) / total)} % de aciertos` };
    }
    case 'devices':
      if (!devices) return { state: 'No conectados' };
      return {
        state:
          devices.interrupts.returnTo !== null
            ? 'La CPU atiende una interrupción'
            : devices.interrupts.pending.length > 0
              ? 'Hay una petición de interrupción'
              : 'Sin peticiones',
      };
    case 'ram':
      return { state: `Vista desde ${hex(memory.address, 5)}` };
  }
}

/** Swaps the two control lines so that they read as "RD, WR". */
const reverse = (bits: number) => ((bits & 1) << 1) | ((bits >>> 1) & 1);

export function Inspector({ session }: { session: Session }) {
  const id = useSession(session, (state) => state.selected);
  const snapshot = useSession(session, (state) => state.snapshot);
  const isa = useSession(session, (state) => state.config.isa);
  const info = { ...COMPONENTS[id], ...(isa === 'rv32i' && RV32I_INFO[id]) };
  const reading = snapshot && read(id, snapshot);
  const history = snapshot?.events.filter((event) => concerns(event, id)) ?? [];
  const last = history.at(-1);

  return (
    <section className="panel inspector" aria-labelledby="inspector">
      <header>
        <h2 id="inspector">{info.name}</h2>
      </header>
      <p>{(snapshot?.pipeline && PIPELINE_DESCRIPTIONS[id]) ?? info.description}</p>
      <dl className="facts">
        <dt>Identificador</dt>
        <dd>
          <code>{id}</code>
        </dd>
        <dt>Tipo</dt>
        <dd>{info.type}</dd>
        <dt>Modelo</dt>
        <dd>{RIGOR_TEXT[info.rigor]}</dd>
        <dt>Estado</dt>
        <dd data-testid="inspector-state">{reading?.state ?? '—'}</dd>
        {typeof reading?.number === 'number' && (
          <>
            <dt>Hexadecimal</dt>
            <dd>
              <code>{hex(reading.number)}</code>
            </dd>
            <dt>Decimal</dt>
            <dd>
              <code>{dec(reading.number)}</code>
            </dd>
            <dt>Binario</dt>
            <dd>
              <code>{bin(reading.number)}</code>
            </dd>
          </>
        )}
        <dt>Entradas</dt>
        <dd>{info.inputs}</dd>
        <dt>Salidas</dt>
        <dd>{info.outputs}</dd>
        <dt>Última actividad</dt>
        <dd>
          {last
            ? `Ciclo ${count(last.cycle)}, ${last.during} (${last.phase})`
            : 'Ninguno en el historial reciente'}
        </dd>
        {last && (
          <>
            <dt>Intervienen</dt>
            <dd>
              {involved(last)
                .map((item) => COMPONENTS[item].name)
                .join(', ')}
            </dd>
          </>
        )}
      </dl>
      {history.length > 0 && (
        <>
          <h3>Historial reciente</h3>
          <ol className="history">
            {history
              .slice(-10)
              .toReversed()
              .map((event) => (
                <li key={event.sequence}>
                  <span className="dim">{count(event.cycle)}</span> {describeEvent(event)}
                </li>
              ))}
          </ol>
        </>
      )}
    </section>
  );
}
