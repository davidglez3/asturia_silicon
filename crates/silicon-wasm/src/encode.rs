//! Compact numeric representation of states and events
//! (`docs/architecture/WASM_PROTOCOL.md`).

use silicon_core::bus::Driver;
use silicon_core::cpu::alu::Flags;
use silicon_core::devices::{REGISTERS, offset};
use silicon_core::machine::Stage;
use silicon_core::memory::cache::{Cache, LINE_WORDS};
use silicon_core::pipeline::{Activity, CycleView};
use silicon_core::trace::{Event, EventKind, StallCause};
use silicon_core::{Computer, Fault, Machine, Pipeline, Status, StopReason};

/// Words of an encoded event.
pub const EVENT_WORDS: usize = 8;

fn split(value: u64) -> [u32; 2] {
    [value as u32, (value >> 32) as u32]
}

fn flags(flags: Flags) -> u32 {
    u32::from(flags.z) << 3 | u32::from(flags.n) << 2 | u32::from(flags.c) << 1 | u32::from(flags.v)
}

fn fault(fault: Fault) -> [u32; 2] {
    match fault {
        Fault::FetchMisaligned { address } => [2, address],
        Fault::FetchOutOfRange { address } => [3, address],
        Fault::IllegalInstruction { word } => [4, word],
        Fault::DataMisaligned { address } => [5, address],
        Fault::DataOutOfRange { address } => [6, address],
    }
}

/// Words of an encoded state.
pub const STATE_WORDS: usize = 65;

/// Multicycle machine, without memory.
pub fn state(m: &Machine) -> Vec<u32> {
    let mut out = common(
        m,
        m.stage(),
        m.instruction_register(),
        m.instruction().is_some(),
    );
    out.extend([0, m.pc()]);
    out.extend([0; 8]);
    extended(m, &mut out);
    out
}

/// Pipeline, without memory.
pub fn pipeline_state(m: &Pipeline) -> Vec<u32> {
    let mut out = common(m, Stage::Fetch, m.instruction_register(), false);
    out.extend([1, m.instruction_address()]);
    let stats = m.stats();
    for total in [
        stats.data_stalls,
        stats.memory_waits,
        stats.bus_conflicts,
        stats.flushed,
    ] {
        out.extend(split(total));
    }
    extended(m, &mut out);
    out
}

/// What RV32I adds: byte enable lines, number of registers and those after the
/// eighth.
fn extended(m: &dyn Computer, out: &mut Vec<u32>) {
    let (low, high) = m.bus().byte_enables().masks();
    let registers = m.registers();
    out.extend([low, high, registers.len() as u32]);
    out.extend((8..32).map(|index| registers.get(index).copied().unwrap_or(0)));
}

/// A cycle of the pipeline: number (2 words), stage that forwarded each
/// operand in 4 bits (0 if none), and 4 words per stage.
pub fn cycle(view: &CycleView) -> Vec<u32> {
    let mut out = split(view.cycle).to_vec();
    out.push(
        view.forwarded
            .iter()
            .rev()
            .fold(0, |word, from| word << 4 | from.map_or(0, |s| s as u32)),
    );
    for stage in view.stages {
        let activity = match stage.activity {
            Activity::Empty => 0,
            Activity::Active => 1,
            Activity::Stalled(cause) => 2 + stall(cause),
            Activity::Blocked => 5,
            Activity::Flushed => 6,
        };
        out.extend([stage.id, stage.pc, stage.word, activity]);
    }
    out
}

fn stall(cause: StallCause) -> u32 {
    match cause {
        StallCause::Data => 0,
        StallCause::Memory => 1,
        StallCause::Bus => 2,
    }
}

fn common(m: &dyn Computer, stage: Stage, ir: u32, decoded: bool) -> Vec<u32> {
    let mut out = m.registers()[..8].to_vec();
    out.push(m.pc());
    out.push(flags(m.flags()));
    out.extend(match m.status() {
        Status::Running => [0, 0],
        Status::Halted => [1, 0],
        Status::Faulted(cause) => fault(cause),
    });
    out.push(stage as u32);
    out.push(m.phase() as u32);
    out.push(ir);
    out.push(decoded.into());
    out.extend(split(m.cycles()));
    out.extend(split(m.retired()));
    let bus = m.bus();
    for lines in [
        bus.address(),
        bus.control(),
        bus.data_from(Driver::Cpu),
        // Only one of them answers.
        bus.data_from(Driver::Ram)
            .resolve(bus.data_from(Driver::Device)),
    ] {
        let (low, high) = lines.masks();
        out.extend([low, high]);
    }
    out
}

/// A cache: hits (2 words), misses (2), and per line whether it is valid, its
/// address and its words.
pub fn cache(cache: &Cache) -> Vec<u32> {
    let stats = cache.stats();
    let mut out = [split(stats.hits), split(stats.misses)].concat();
    for line in cache.lines() {
        let words = line.map_or([0; LINE_WORDS], |line| line.words);
        out.extend([line.is_some().into(), line.map_or(0, |line| line.address)]);
        out.extend(words);
    }
    out
}

/// Registers of the devices, from the console to the interrupts, and the
/// interrupt being handled.
pub fn devices(m: &dyn Computer) -> Vec<u32> {
    let Some(devices) = m.devices() else {
        return Vec::new();
    };
    let read = |offset| devices.peek(REGISTERS + offset);
    let (pc, flags_saved) = m.interrupted().unwrap_or_default();
    let mut out = vec![
        read(offset::CONSOLE_STATUS),
        devices.waiting() as u32,
        read(offset::TIMER_PERIOD),
        read(offset::TIMER_COUNT),
        read(offset::IRQ_ENABLE),
        read(offset::IRQ_PENDING),
        read(offset::IRQ_VECTOR),
        m.interrupted().is_some().into(),
        pc,
        flags(flags_saved),
    ];
    out.extend(split(devices.sent()));
    out
}

/// One event: sequence (2 words), cycle (2), kind with moment, and 3 values.
pub fn event(event: &Event) -> [u32; EVENT_WORDS] {
    let (kind, values) = match event.kind {
        EventKind::StageEntered { stage } => (0, [stage as u32, 0, 0]),
        EventKind::BusReleased => (1, [0; 3]),
        EventKind::ReadRequested { address } => (2, [address, 0, 0]),
        EventKind::WriteRequested { address } => (3, [address, 0, 0]),
        EventKind::DataDriven { driver, data } => {
            let driver = match driver {
                Driver::Cpu => 0,
                Driver::Ram => 1,
                Driver::Device => 2,
            };
            (4, [driver, data, 0])
        }
        EventKind::InstructionFetched { word } => (5, [word, 0, 0]),
        EventKind::InstructionDecoded { instruction } => {
            // Only canonical words decode, so encoding cannot fail.
            (6, [instruction.encode().unwrap_or(0), 0, 0])
        }
        EventKind::ResultComputed { result } => (7, [result, 0, 0]),
        EventKind::RegisterWritten { reg, old, new } => (8, [reg.into(), old, new]),
        EventKind::FlagsWritten { old, new } => (9, [0, flags(old), flags(new)]),
        EventKind::MemoryWritten { address, old, new } => (10, [address, old, new]),
        EventKind::PcWritten { old, new } => (11, [0, old, new]),
        EventKind::Halted => (12, [0; 3]),
        EventKind::Faulted(cause) => {
            let [code, detail] = fault(cause);
            (13, [code, detail, 0])
        }
        EventKind::FlagsComputed { flags: new } => (17, [0, 0, flags(new)]),
        EventKind::DeviceWritten { address, value } => (18, [address, value, 0]),
        EventKind::CacheHit { address } => (19, [address, 0, 0]),
        EventKind::CacheMissed { address } => (20, [address, 0, 0]),
        EventKind::LineFilled { address } => (21, [address, 0, 0]),
        EventKind::InterruptRequested { source } => (22, [source as u32, 0, 0]),
        EventKind::InterruptTaken { pc, vector } => (23, [pc, vector, 0]),
        EventKind::InterruptFinished { pc } => (24, [pc, 0, 0]),
        EventKind::CharacterSent { byte } => (25, [byte.into(), 0, 0]),
        EventKind::Stalled { cause } => (14, [stall(cause), 0, 0]),
        EventKind::Flushed { count } => (15, [count, 0, 0]),
        EventKind::Forwarded { operand, from } => (16, [operand as u32, from as u32, 0]),
    };
    let [sequence_low, sequence_high] = split(event.sequence);
    let [cycle_low, cycle_high] = split(event.cycle);
    let moment = kind | (event.stage as u32) << 8 | (event.phase as u32) << 16;
    let [a, b, c] = values;
    [
        sequence_low,
        sequence_high,
        cycle_low,
        cycle_high,
        moment,
        a,
        b,
        c,
    ]
}

/// Code of a stop reason.
pub fn stop(reason: StopReason) -> u32 {
    match reason {
        StopReason::CycleLimit => 0,
        StopReason::Breakpoint => 1,
        StopReason::Halted => 2,
        StopReason::Faulted(_) => 3,
    }
}

// The protocol fixes these numbers; reordering the enums must not compile.
const _: () = assert!(
    Stage::Fetch as u32 == 0
        && Stage::Decode as u32 == 1
        && Stage::Execute as u32 == 2
        && Stage::Memory as u32 == 3
        && Stage::Writeback as u32 == 4
);
