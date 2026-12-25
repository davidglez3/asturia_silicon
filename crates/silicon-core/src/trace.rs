//! Events produced by the machine and their bounded history
//! (`docs/architecture/EVENTS.md`).

use crate::bus::Driver;
use crate::cpu::alu::Flags;
use crate::cpu::operation::Operation;
use crate::devices::Source;
use crate::machine::{Fault, MicroPhase, Stage};

/// Part of the computer that sends or receives a value.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
#[allow(missing_docs)]
pub enum Component {
    /// Nothing to tell: it must not be guessed.
    #[default]
    None,
    Pc,
    Ir,
    Control,
    Registers,
    Flags,
    Alu,
    Cache,
    /// Register between two stages, where a value waits.
    Latch,
    Ram,
    Devices,
    Bus,
    /// What an interrupt saved.
    Saved,
}

/// A value used by Execute and where it was taken from. Without origin it is
/// not used.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Input {
    /// The value; for flags, Z=8, N=4, C=2 and V=1.
    pub value: u32,
    /// Its origin.
    pub from: Component,
}

impl Input {
    /// Nothing.
    pub const NONE: Self = Self {
        value: 0,
        from: Component::None,
    };

    pub(crate) const fn new(value: u32, from: Component) -> Self {
        Self { value, from }
    }
}

/// What a stage is waiting for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Dependency {
    /// Number of the instruction that produces the value.
    pub instruction: u32,
    /// The register, or `None` for the flags.
    pub register: Option<u8>,
}

/// What happened. The order is that of the numbers of the protocol.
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
    /// A component drove the data lines, with a value taken from `from`.
    DataDriven {
        driver: Driver,
        data: u32,
        from: Component,
    },
    /// The instruction register was loaded.
    InstructionFetched { word: u32 },
    /// The control unit recognised the instruction.
    InstructionDecoded { instruction: Operation },
    /// The ALU produced a value: a result or a memory address.
    ResultComputed { result: u32, inputs: [Input; 2] },
    /// A register was written, even if its value did not change.
    RegisterWritten { reg: u8, old: u32, new: u32 },
    /// The flags were updated, even if they did not change. `restored`: they
    /// are those that an interrupt saved.
    FlagsWritten {
        old: Flags,
        new: Flags,
        restored: bool,
    },
    /// A memory word was written.
    MemoryWritten { address: u32, old: u32, new: u32 },
    /// The program counter was updated.
    PcWritten { old: u32, new: u32 },
    /// The machine executed `HALT` or its equivalent.
    Halted,
    /// The machine stopped on a fault.
    Faulted(Fault),
    /// Pipeline only: a stage could not advance this cycle.
    Stalled {
        cause: StallCause,
        /// Only when the cause is a value.
        on: Option<Dependency>,
    },
    /// Pipeline only: consecutive instructions fetched by mistake were discarded.
    /// If their numbers are not consecutive there is an event for each group.
    Flushed { count: u32, oldest: u32 },
    /// Pipeline only: Execute took a value from a later stage instead of the
    /// one read from the registers.
    Forwarded {
        operand: Operand,
        from: Stage,
        value: u32,
        producer: u32,
    },
    /// The ALU produced flags and no other result. They are written later.
    FlagsComputed { flags: Flags, inputs: [Input; 2] },
    /// A device register or a pixel was written.
    DeviceWritten { address: u32, value: u32 },
    /// A read was served by the cache.
    CacheHit { address: u32, set: u32, way: u32 },
    /// A read was not in the cache: its line has to be brought.
    CacheMissed { address: u32, set: u32 },
    /// A whole line was stored in the cache, perhaps instead of another one.
    LineFilled {
        address: u32,
        set: u32,
        way: u32,
        evicted: Option<u32>,
    },
    /// A device requested an interrupt.
    InterruptRequested { source: Source },
    /// The processor left the program at `pc` to handle an interrupt.
    InterruptTaken { pc: u32, vector: u32 },
    /// The program goes on at `pc`.
    InterruptFinished { pc: u32 },
    /// The console finished sending a character.
    CharacterSent { byte: u8 },
    /// A register was read.
    RegisterRead {
        operand: Operand,
        reg: u8,
        value: u32,
    },
    /// A jump or branch was decided. `next` is where the program goes on.
    BranchResolved {
        taken: bool,
        next: u32,
        inputs: [Input; 2],
    },
    /// A load obtained its value, already extended.
    MemoryRead {
        address: u32,
        value: u32,
        bytes: u8,
        from: Component,
    },
    /// Somebody typed a character: the only thing that comes from outside.
    /// Without `accepted` it was lost, because too many were waiting.
    CharacterReceived { byte: u8, accepted: bool },
}

/// Number of kinds of event.
pub const KINDS: usize = 30;

impl EventKind {
    /// Number of the kind in the protocol.
    #[inline(always)]
    pub const fn code(&self) -> usize {
        match self {
            Self::StageEntered { .. } => 0,
            Self::BusReleased => 1,
            Self::ReadRequested { .. } => 2,
            Self::WriteRequested { .. } => 3,
            Self::DataDriven { .. } => 4,
            Self::InstructionFetched { .. } => 5,
            Self::InstructionDecoded { .. } => 6,
            Self::ResultComputed { .. } => 7,
            Self::RegisterWritten { .. } => 8,
            Self::FlagsWritten { .. } => 9,
            Self::MemoryWritten { .. } => 10,
            Self::PcWritten { .. } => 11,
            Self::Halted => 12,
            Self::Faulted(_) => 13,
            Self::Stalled { .. } => 14,
            Self::Flushed { .. } => 15,
            Self::Forwarded { .. } => 16,
            Self::FlagsComputed { .. } => 17,
            Self::DeviceWritten { .. } => 18,
            Self::CacheHit { .. } => 19,
            Self::CacheMissed { .. } => 20,
            Self::LineFilled { .. } => 21,
            Self::InterruptRequested { .. } => 22,
            Self::InterruptTaken { .. } => 23,
            Self::InterruptFinished { .. } => 24,
            Self::CharacterSent { .. } => 25,
            Self::RegisterRead { .. } => 26,
            Self::BranchResolved { .. } => 27,
            Self::MemoryRead { .. } => 28,
            Self::CharacterReceived { .. } => 29,
        }
    }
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

/// Instruction number of the events that no instruction causes.
pub const NO_INSTRUCTION: u32 = u32::MAX;

/// Who does something: a stage and the instruction it holds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct At {
    pub(crate) stage: Stage,
    pub(crate) instruction: u32,
    pub(crate) pc: u32,
}

impl At {
    pub(crate) const fn nobody(stage: Stage) -> Self {
        Self {
            stage,
            instruction: NO_INSTRUCTION,
            pc: 0,
        }
    }
}

/// An event and the exact moment it happened.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Event {
    /// Consecutive number since reset; gaps reveal discarded events.
    pub sequence: u64,
    /// Cycle, starting at 0.
    pub cycle: u64,
    /// Number of the instruction in fetch order, or [`NO_INSTRUCTION`].
    pub instruction: u32,
    /// Its address.
    pub pc: u32,
    /// Stage of the instruction.
    pub stage: Stage,
    /// Microphase within the cycle.
    pub phase: MicroPhase,
    /// What happened.
    pub kind: EventKind,
}

impl Event {
    /// Where the value comes from and where it goes. `cached` says whether the
    /// machine has caches.
    pub fn route(&self, cached: bool) -> (Component, Component) {
        use Component as C;
        let fetching = self.stage == Stage::Fetch;
        // Where a word that has been read ends up.
        let reader = if fetching { C::Ir } else { C::Latch };
        match self.kind {
            EventKind::ReadRequested { .. } if fetching => (C::Pc, C::Bus),
            EventKind::ReadRequested { .. } | EventKind::WriteRequested { .. } => {
                (C::Latch, C::Bus)
            }
            EventKind::DataDriven { driver, from, .. } => match driver {
                Driver::Cpu => (from, C::Bus),
                Driver::Ram if cached => (from, C::Cache),
                Driver::Ram | Driver::Device => (from, reader),
            },
            EventKind::InstructionFetched { .. } if cached => (C::Cache, C::Ir),
            EventKind::InstructionFetched { .. } => (C::Ram, C::Ir),
            EventKind::InstructionDecoded { .. } => (C::Ir, C::Control),
            EventKind::ResultComputed { .. } | EventKind::FlagsComputed { .. } => {
                (C::Alu, C::Latch)
            }
            EventKind::RegisterWritten { .. } => (C::Latch, C::Registers),
            EventKind::FlagsWritten { restored: true, .. } => (C::Saved, C::Flags),
            EventKind::FlagsWritten { .. } if self.stage == Stage::Execute => (C::Alu, C::Flags),
            EventKind::FlagsWritten { .. } => (C::Latch, C::Flags),
            EventKind::MemoryWritten { .. } => (C::Bus, C::Ram),
            EventKind::DeviceWritten { .. } => (C::Bus, C::Devices),
            EventKind::Forwarded { .. } => (C::Latch, C::Alu),
            EventKind::LineFilled { .. } => (C::Ram, C::Cache),
            EventKind::RegisterRead { .. } => match self.stage {
                Stage::Execute => (C::Registers, C::Alu),
                Stage::Memory => (C::Registers, C::Bus),
                _ => (C::Registers, C::Latch),
            },
            EventKind::MemoryRead { from, .. } => (from, C::Latch),
            EventKind::CharacterReceived { accepted: true, .. } => (C::None, C::Devices),
            _ => (C::None, C::None),
        }
    }
}

/// How much is kept of what happens. It never affects execution.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum TraceLevel {
    /// Nothing.
    Off,
    /// How many events of each kind.
    Summary,
    /// Also the last events.
    Full,
}

/// Circular history. With capacity 0 it stores nothing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Trace {
    capacity: usize,
    level: TraceLevel,
    next_sequence: u64,
    counts: [u64; KINDS],
    /// Something happened while nothing was recorded: now, and since reset.
    missed: bool,
    incomplete: bool,
    /// Once full, `oldest` is the position of the first one.
    events: Vec<Event>,
    oldest: usize,
}

impl Trace {
    pub(crate) fn new(capacity: usize) -> Self {
        Self {
            capacity,
            level: if capacity == 0 {
                TraceLevel::Off
            } else {
                TraceLevel::Full
            },
            next_sequence: 0,
            counts: [0; KINDS],
            missed: false,
            incomplete: false,
            events: Vec::new(),
            oldest: 0,
        }
    }

    /// Forgets everything, except the level.
    pub(crate) fn clear(&mut self) {
        self.next_sequence = 0;
        self.counts = [0; KINDS];
        self.missed = false;
        self.incomplete = false;
        self.forget();
    }

    fn forget(&mut self) {
        self.events.clear();
        self.oldest = 0;
    }

    pub(crate) fn level(&self) -> TraceLevel {
        self.level
    }

    /// Without it, what is only computed to be recorded is not needed.
    #[inline(always)]
    pub(crate) fn is_on(&self) -> bool {
        self.level != TraceLevel::Off
    }

    /// Old events are dropped: they would no longer match the state.
    pub(crate) fn set_level(&mut self, level: TraceLevel) {
        // Nobody knows how many were missed; the gap only says that some were.
        if level != TraceLevel::Off && self.missed {
            self.next_sequence += 1;
            self.missed = false;
        }
        self.level = level;
        if level != TraceLevel::Full {
            self.forget();
        }
    }

    #[inline(always)]
    pub(crate) fn record(&mut self, cycle: u64, at: At, phase: MicroPhase, kind: EventKind) {
        if !self.is_on() {
            self.missed = true;
            self.incomplete = true;
            return;
        }
        // Here the kind is known when compiling, so counting it is cheap.
        self.counts[kind.code()] += 1;
        let sequence = self.next_sequence;
        self.next_sequence += 1;
        if self.level == TraceLevel::Full && self.capacity > 0 {
            self.keep(sequence, cycle, at, phase, kind);
        }
    }

    fn keep(&mut self, sequence: u64, cycle: u64, at: At, phase: MicroPhase, kind: EventKind) {
        let event = Event {
            sequence,
            cycle,
            instruction: at.instruction,
            pc: at.pc,
            stage: at.stage,
            phase,
            kind,
        };
        if self.events.len() < self.capacity {
            self.events.push(event);
        } else {
            self.events[self.oldest] = event;
            self.oldest += 1;
            if self.oldest == self.capacity {
                self.oldest = 0;
            }
        }
    }

    /// Whether everything since reset was at least counted.
    pub(crate) fn is_complete(&self) -> bool {
        !self.incomplete
    }

    pub(crate) fn counts(&self) -> &[u64; KINDS] {
        &self.counts
    }

    pub(crate) fn len(&self) -> usize {
        self.events.len()
    }

    /// Oldest first.
    pub(crate) fn events(&self) -> impl Iterator<Item = &Event> {
        let (newest, oldest) = self.events.split_at(self.oldest);
        oldest.iter().chain(newest)
    }
}
