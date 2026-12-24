//! Compact numeric representation of states and events
//! (`docs/architecture/WASM_PROTOCOL.md`).

use silicon_core::bus::Driver;
use silicon_core::cpu::alu::Flags;
use silicon_core::machine::Stage;
use silicon_core::trace::{Event, EventKind};
use silicon_core::{Fault, Machine, Status, StopReason};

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

/// Machine state, without memory.
pub fn state(m: &Machine) -> Vec<u32> {
    let mut out = m.registers().to_vec();
    out.push(m.pc());
    out.push(flags(m.flags()));
    out.extend(match m.status() {
        Status::Running => [0, 0],
        Status::Halted => [1, 0],
        Status::Faulted(cause) => fault(cause),
    });
    out.push(m.stage() as u32);
    out.push(m.phase() as u32);
    out.push(m.instruction_register());
    out.push(m.instruction().is_some().into());
    out.extend(split(m.cycles()));
    out.extend(split(m.retired()));
    let bus = m.bus();
    for lines in [
        bus.address(),
        bus.control(),
        bus.data_from(Driver::Cpu),
        bus.data_from(Driver::Ram),
    ] {
        let (low, high) = lines.masks();
        out.extend([low, high]);
    }
    out
}

/// One event: sequence (2 words), cycle (2), kind with moment, and 3 values.
pub fn event(event: &Event) -> [u32; EVENT_WORDS] {
    let (kind, values) = match event.kind {
        EventKind::StageEntered { stage } => (0, [stage as u32, 0, 0]),
        EventKind::BusReleased => (1, [0; 3]),
        EventKind::ReadRequested { address } => (2, [address, 0, 0]),
        EventKind::WriteRequested { address } => (3, [address, 0, 0]),
        EventKind::DataDriven { driver, data } => (4, [u32::from(driver == Driver::Ram), data, 0]),
        EventKind::InstructionFetched { word } => (5, [word, 0, 0]),
        EventKind::InstructionDecoded { instruction } => {
            // Only canonical words decode, so encoding cannot fail.
            (6, [instruction.encode().unwrap_or(0), 0, 0])
        }
        EventKind::ResultComputed { result } => (7, [result, 0, 0]),
        EventKind::RegisterWritten { reg, old, new } => (8, [reg.index() as u32, old, new]),
        EventKind::FlagsWritten { old, new } => (9, [0, flags(old), flags(new)]),
        EventKind::MemoryWritten { address, old, new } => (10, [address, old, new]),
        EventKind::PcWritten { old, new } => (11, [0, old, new]),
        EventKind::Halted => (12, [0; 3]),
        EventKind::Faulted(cause) => {
            let [code, detail] = fault(cause);
            (13, [code, detail, 0])
        }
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
