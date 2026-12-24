//! Events produced by the machine and their bounded history.

use std::collections::VecDeque;

use crate::bus::Driver;
use crate::cpu::alu::Flags;
use crate::cpu::operation::Operation;
use crate::devices::Source;
use crate::machine::{Fault, MicroPhase, Stage};

/// What happened.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(missing_docs)] // `old` and `new` are the values around the change.
pub enum EventKind {
    /// The control unit moved to another stage.
    StageEntered { stage: Stage },
    /// The bus became idle. A new request replaces the previous one without
    /// this event.
    BusReleased,
    /// The CPU put a read request on the bus.
    ReadRequested { address: u32 },
    /// The CPU put a write request on the bus.
    WriteRequested { address: u32 },
    /// A component drove the data lines.
    DataDriven { driver: Driver, data: u32 },
    /// The instruction register was loaded.
    InstructionFetched { word: u32 },
    /// The control unit recognised the instruction.
    InstructionDecoded { instruction: Operation },
    /// The ALU produced a value: a result or a memory address.
    ResultComputed { result: u32 },
    /// A register was written, even if its value did not change.
    RegisterWritten { reg: u8, old: u32, new: u32 },
    /// The flags were updated, even if they did not change.
    FlagsWritten { old: Flags, new: Flags },
    /// A memory word was written.
    MemoryWritten { address: u32, old: u32, new: u32 },
    /// A device register or a pixel was written.
    DeviceWritten { address: u32, value: u32 },
    /// A read was served by the cache.
    CacheHit { address: u32 },
    /// A read was not in the cache: its line has to be brought.
    CacheMissed { address: u32 },
    /// A whole line was stored in the cache.
    LineFilled { address: u32 },
    /// A device requested an interrupt.
    InterruptRequested { source: Source },
    /// The processor left the program at `pc` to handle an interrupt.
    InterruptTaken { pc: u32, vector: u32 },
    /// The program goes on at `pc`.
    InterruptFinished { pc: u32 },
    /// The console finished sending a character.
    CharacterSent { byte: u8 },
    /// The program counter was updated.
    PcWritten { old: u32, new: u32 },
    /// The machine executed `HALT` or its equivalent.
    Halted,
    /// The machine stopped on a fault.
    Faulted(Fault),
    /// Pipeline only: the ALU produced flags and no other result. They are
    /// written later.
    FlagsComputed { flags: Flags },
    /// Pipeline only: a stage could not advance this cycle.
    Stalled { cause: StallCause },
    /// Pipeline only: instructions fetched by mistake were discarded.
    Flushed { count: u32 },
    /// Pipeline only: Execute took a value from a later stage instead of the
    /// one read from the registers.
    Forwarded { operand: Operand, from: Stage },
}

/// Why a stage of the pipeline could not advance.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum StallCause {
    /// Decode needs a value that is not available yet.
    Data,
    /// The memory has not answered yet.
    Memory,
    /// Fetch needs the bus, which Memory is using.
    Bus,
}

/// Value consumed by Execute.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Operand {
    /// First register read.
    A,
    /// Second register read.
    B,
    /// Condition flags.
    Flags,
}

/// An event and the exact moment it happened.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Event {
    /// Consecutive number since reset; gaps reveal discarded events.
    pub sequence: u64,
    /// Cycle, starting at 0.
    pub cycle: u64,
    /// Stage of the instruction.
    pub stage: Stage,
    /// Microphase within the cycle.
    pub phase: MicroPhase,
    /// What happened.
    pub kind: EventKind,
}

/// Circular history. With capacity 0 it stores nothing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Trace {
    capacity: usize,
    next_sequence: u64,
    events: VecDeque<Event>,
}

impl Trace {
    pub(crate) fn new(capacity: usize) -> Self {
        Self {
            capacity,
            next_sequence: 0,
            events: VecDeque::new(),
        }
    }

    pub(crate) fn record(&mut self, cycle: u64, stage: Stage, phase: MicroPhase, kind: EventKind) {
        let sequence = self.next_sequence;
        self.next_sequence += 1;
        if self.capacity == 0 {
            return;
        }
        if self.events.len() == self.capacity {
            self.events.pop_front();
        }
        self.events.push_back(Event {
            sequence,
            cycle,
            stage,
            phase,
            kind,
        });
    }

    pub(crate) fn events(&self) -> impl ExactSizeIterator<Item = &Event> {
        self.events.iter()
    }
}
