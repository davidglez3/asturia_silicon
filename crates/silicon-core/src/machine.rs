//! Configuration and the multicycle machine.

use std::fmt;

use crate::access::{Access, Written};
use crate::bus::Bus;
use crate::computer::{Common, Computer};
use crate::cpu::exec::Outcome;
use crate::cpu::exec::Width;
use crate::cpu::operation::{Isa, Operation};
use crate::hash::Fnv;
use crate::memory::AccessError;
use crate::memory::cache::Geometry;
use crate::trace::{At, Component, EventKind, Operand};

/// Largest RAM accepted, in bytes.
pub const MAX_RAM_SIZE: u32 = 1024 * 1024;
/// Largest event history accepted.
pub const MAX_TRACE_CAPACITY: usize = 65_536;

/// Machine configuration.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Config {
    /// Instruction set of the processor.
    pub isa: Isa,
    /// RAM size in bytes: a non-zero multiple of 4 up to [`MAX_RAM_SIZE`].
    pub ram_size: u32,
    /// Extra cycles of every valid memory access.
    pub wait_states: u8,
    /// Caches of Fetch and of Memory, if there are.
    pub caches: [Option<Geometry>; 2],
    /// Whether console, timer, interrupts and screen are connected.
    pub devices: bool,
    /// Events kept in the history; 0 disables it.
    pub trace_capacity: usize,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            isa: Isa::V1,
            ram_size: 64 * 1024,
            wait_states: 0,
            caches: [None; 2],
            devices: false,
            trace_capacity: 0,
        }
    }
}

/// Why a machine could not be created.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ConfigError {
    /// RAM size is zero, not a multiple of 4 or too large.
    InvalidRamSize,
    /// A cache has a size, line or number of ways that is not accepted.
    InvalidCache,
    /// With a cache, the RAM must be a multiple of its line.
    IncompleteLine,
    /// The history exceeds [`MAX_TRACE_CAPACITY`].
    TraceTooLarge,
    /// The program does not fit in RAM.
    ProgramTooLarge,
}

/// In Spanish, because it is shown to the user.
impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InvalidRamSize => {
                "el tamaño de la RAM debe ser un múltiplo de 4 entre 4 bytes y 1 MiB"
            }
            Self::InvalidCache => "el tamaño, la línea o las vías de una caché no son válidos",
            Self::IncompleteLine => "el tamaño de la RAM debe ser múltiplo de la línea de caché",
            Self::TraceTooLarge => "el historial es demasiado grande",
            Self::ProgramTooLarge => "el programa no cabe en la RAM",
        })
    }
}

impl std::error::Error for ConfigError {}

/// Error that stops the machine (`ISA_V1.md`, section 5).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)] // The payload is the offending address or word.
pub enum Fault {
    FetchMisaligned { address: u32 },
    FetchOutOfRange { address: u32 },
    IllegalInstruction { word: u32 },
    DataMisaligned { address: u32 },
    DataOutOfRange { address: u32 },
}

/// Execution status.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Status {
    /// Able to advance.
    Running,
    /// Stopped by `HALT`.
    Halted,
    /// Stopped by a fault.
    Faulted(Fault),
}

/// Stage of the current instruction.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)]
pub enum Stage {
    Fetch,
    Decode,
    Execute,
    Memory,
    Writeback,
}

/// Subdivision of a clock cycle.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum MicroPhase {
    /// Signals are driven.
    Drive,
    /// Combinational logic and memory respond.
    Settle,
    /// Registers and memory are updated.
    Latch,
}

/// Why [`Machine::run`] returned.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StopReason {
    /// The requested cycles were executed.
    CycleLimit,
    /// The next instruction has a breakpoint.
    Breakpoint,
    /// The machine is halted.
    Halted,
    /// The machine is faulted.
    Faulted(Fault),
}

/// The multicycle computer: one instruction at a time. Cloning it yields a
/// full snapshot.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Machine {
    common: Common,
    pc: u32,
    stage: Stage,
    ir: u32,
    instruction: Option<Operation>,
    /// Values computed in Execute and held until the instruction finishes.
    pending: Outcome,
}

impl Machine {
    /// Creates a machine in its reset state with `program` loaded at address 0.
    pub fn new(config: Config, program: &[u32]) -> Result<Self, ConfigError> {
        let mut machine = Self {
            common: Common::new(config)?,
            pc: 0,
            stage: Stage::Fetch,
            ir: 0,
            instruction: None,
            pending: Outcome::default(),
        };
        machine.load_program(program)?;
        Ok(machine)
    }

    fn enter(&mut self, stage: Stage) {
        self.emit(EventKind::StageEntered { stage });
        self.stage = stage;
    }

    /// The instruction in progress. They are numbered as they finish.
    fn at(&self) -> At {
        At {
            stage: self.stage,
            instruction: self.common.retired as u32,
            pc: self.pc,
        }
    }

    fn emit(&mut self, kind: EventKind) {
        self.common.emit(self.at(), kind);
    }

    fn reg(&self, reg: u8) -> u32 {
        self.common.regs[usize::from(reg)]
    }

    /// Access of the current stage, if it reaches memory.
    fn access(&self) -> Option<Access> {
        let (address, width, write) = match self.stage {
            Stage::Fetch => (self.pc, Width::Word, None),
            Stage::Memory => {
                let instruction = self.decoded();
                let data = instruction.data_access()?;
                let [_, value] = self.operands(instruction);
                let written = Written {
                    value,
                    from: Component::Registers,
                    reg: instruction.sources()[1],
                };
                (
                    self.pending.result,
                    data.width,
                    data.write.then_some(written),
                )
            }
            _ => return None,
        };
        Some(Access {
            at: self.at(),
            address,
            width,
            write,
        })
    }

    fn operands(&self, instruction: Operation) -> [u32; 2] {
        instruction
            .sources()
            .map(|source| source.map_or(0, |reg| self.reg(reg)))
    }

    fn drive(&mut self) {
        let was_idle = self.common.bus == Bus::default();
        self.common.bus.release();
        if let Some(access) = self.access() {
            self.common.drive_access(access);
        }
        if !was_idle && self.common.bus == Bus::default() {
            self.common
                .emit(At::nobody(self.stage), EventKind::BusReleased);
        }
    }

    fn settle(&mut self) {
        if let Some(access) = self.access() {
            self.common.settle_access(access);
        }
    }

    fn latch(&mut self) {
        match self.stage {
            Stage::Fetch => self.latch_fetch(),
            Stage::Decode => match self.common.decode(self.ir) {
                Some(instruction) => {
                    self.instruction = Some(instruction);
                    self.emit(EventKind::InstructionDecoded { instruction });
                    self.enter(Stage::Execute);
                }
                None => self.fault(Fault::IllegalInstruction { word: self.ir }),
            },
            Stage::Execute => self.latch_execute(),
            Stage::Memory => self.latch_memory(),
            Stage::Writeback => self.latch_writeback(),
        }
    }

    fn latch_fetch(&mut self) {
        let address = self.pc;
        let access = self.access().expect("Fetch reads memory");
        match self.common.latch_access(access) {
            None => {}
            Some(Err(AccessError::Misaligned)) => self.fault(Fault::FetchMisaligned { address }),
            Some(Err(AccessError::OutOfRange)) => self.fault(Fault::FetchOutOfRange { address }),
            Some(Ok(word)) => {
                self.ir = word;
                self.emit(EventKind::InstructionFetched { word });
                self.enter(Stage::Decode);
            }
        }
    }

    fn latch_execute(&mut self) {
        let instruction = self.decoded();
        let operands = self.operands(instruction);
        self.pending = self
            .common
            .execute(instruction, self.pc, operands, self.common.flags);
        if let Some(fault) = self.common.jump_fault(self.pending) {
            return self.fault(fault);
        }
        if self.common.trace.is_on() {
            self.report_execute(instruction, operands);
        }
        let following = if instruction.data_access().is_some() {
            Stage::Memory
        } else if instruction.destination().is_some() {
            Stage::Writeback
        } else {
            return self.retire();
        };
        self.enter(following);
    }

    fn report_execute(&mut self, instruction: Operation, operands: [u32; 2]) {
        let is_store = instruction.data_access().is_some_and(|data| data.write);
        for (index, operand) in [Operand::A, Operand::B].into_iter().enumerate() {
            // The word to store is read in Memory.
            if let Some(reg) = instruction.sources()[index]
                && !(is_store && index == 1)
            {
                self.emit(EventKind::RegisterRead {
                    operand,
                    reg,
                    value: operands[index],
                });
            }
        }
        let from = [Component::Registers; 2];
        let flags = (self.common.flags, Component::Flags);
        if let Some(kind) = instruction.work(self.pc, operands, from, self.pending) {
            self.emit(kind);
        }
        if let Some(kind) = instruction.branch(operands, from, flags, self.pending) {
            self.emit(kind);
        }
    }

    fn latch_memory(&mut self) {
        let access = self.access().expect("Memory accesses memory");
        let address = access.address;
        match self.common.latch_access(access) {
            None => {}
            Some(Err(AccessError::Misaligned)) => self.fault(Fault::DataMisaligned { address }),
            Some(Err(AccessError::OutOfRange)) => self.fault(Fault::DataOutOfRange { address }),
            Some(Ok(_)) if access.write.is_some() => self.retire(),
            Some(Ok(data)) => {
                self.pending.result = self.decoded().loaded(address, data);
                self.common.report_read(access, self.pending.result);
                if self.decoded().destination().is_some() {
                    self.enter(Stage::Writeback);
                } else {
                    self.retire();
                }
            }
        }
    }

    fn latch_writeback(&mut self) {
        let rd = self
            .decoded()
            .destination()
            .expect("only instructions with a destination reach Writeback");
        let old = self.reg(rd);
        let new = self.pending.result;
        self.common.regs[usize::from(rd)] = new;
        self.emit(EventKind::RegisterWritten { reg: rd, old, new });
        self.retire();
    }

    /// Commits flags and PC, and completes the instruction.
    fn retire(&mut self) {
        let at = self.at();
        if let Some(new) = self.pending.flags {
            let old = std::mem::replace(&mut self.common.flags, new);
            let restored = self.instruction.is_some_and(Operation::returns);
            self.emit(EventKind::FlagsWritten { old, new, restored });
        }
        self.common.retired += 1;
        if self.instruction.is_some_and(Operation::halts) {
            self.common.status = Status::Halted;
            self.common.emit(at, EventKind::Halted);
            return;
        }
        let next = self.pending.next_pc;
        let instruction = self.decoded();
        let new = self
            .common
            .next_instruction(at, instruction, next)
            .unwrap_or(next);
        let old = std::mem::replace(&mut self.pc, new);
        self.common.emit(at, EventKind::PcWritten { old, new });
        self.instruction = None;
        self.enter(Stage::Fetch);
    }

    fn fault(&mut self, fault: Fault) {
        self.common.status = Status::Faulted(fault);
        self.emit(EventKind::Faulted(fault));
    }

    fn decoded(&self) -> Operation {
        self.instruction
            .expect("stages after Decode have an instruction")
    }

    /// Stage of the next microphase.
    pub fn stage(&self) -> Stage {
        self.stage
    }

    /// Last word fetched.
    pub fn instruction_register(&self) -> u32 {
        self.ir
    }

    /// Current instruction, once decoded.
    pub fn instruction(&self) -> Option<Operation> {
        self.instruction
    }
}

impl Computer for Machine {
    fn common(&self) -> &Common {
        &self.common
    }

    fn common_mut(&mut self) -> &mut Common {
        &mut self.common
    }

    fn current_stage(&self) -> Stage {
        self.stage
    }

    fn restart(&mut self) {
        self.pc = self.common.entry;
        self.stage = Stage::Fetch;
        self.ir = 0;
        self.instruction = None;
        self.pending = Outcome::default();
    }

    fn advance(&mut self, phase: MicroPhase) {
        match phase {
            MicroPhase::Drive => self.drive(),
            MicroPhase::Settle => self.settle(),
            MicroPhase::Latch => {
                let stage = self.stage;
                self.latch();
                self.common.tick(stage);
            }
        }
    }

    fn pc(&self) -> u32 {
        self.pc
    }

    fn instruction_address(&self) -> u32 {
        self.pc
    }

    fn at_instruction_start(&self) -> bool {
        self.common.status == Status::Running
            && self.stage == Stage::Fetch
            && self.common.phase == MicroPhase::Drive
            && self.common.is_idle(Stage::Fetch)
    }

    fn state_hash(&self) -> u64 {
        let mut hash = Fnv::new();
        self.common.hash_head(&mut hash);
        hash.word(self.pc);
        self.common.hash_status(&mut hash);
        hash.word(self.stage as u32);
        hash.word(self.common.phase as u32);
        hash.word(self.common.port(self.stage).wait.into());
        hash.word(self.ir);
        hash.word(self.instruction.is_some().into());
        hash.outcome(self.pending);
        self.common.hash_tail(&mut hash);
        hash.finish()
    }
}
