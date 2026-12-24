//! Configuration and the multicycle machine.

use std::fmt;

use crate::bus::{Bus, Driver, Lines};
use crate::computer::{Common, Computer};
use crate::cpu::exec::Outcome;
use crate::cpu::isa::{Instruction, Reg};
use crate::hash::Fnv;
use crate::memory::AccessError;
use crate::trace::EventKind;

/// Largest RAM accepted, in bytes.
pub const MAX_RAM_SIZE: u32 = 1024 * 1024;
/// Largest event history accepted.
pub const MAX_TRACE_CAPACITY: usize = 65_536;

/// Machine configuration.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Config {
    /// RAM size in bytes: a non-zero multiple of 4 up to [`MAX_RAM_SIZE`].
    pub ram_size: u32,
    /// Extra cycles of every valid memory access.
    pub wait_states: u8,
    /// Events kept in the history; 0 disables it.
    pub trace_capacity: usize,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            ram_size: 64 * 1024,
            wait_states: 0,
            trace_capacity: 0,
        }
    }
}

/// Why a machine could not be created.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ConfigError {
    /// RAM size is zero, not a multiple of 4 or too large.
    InvalidRamSize,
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
    wait_left: u8,
    ir: u32,
    instruction: Option<Instruction>,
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
            wait_left: 0,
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
        self.wait_left = self.common.config.wait_states;
    }

    fn emit(&mut self, kind: EventKind) {
        self.common.emit(self.stage, kind);
    }

    fn reg(&self, reg: Reg) -> u32 {
        self.common.regs[reg.index()]
    }

    fn drive(&mut self) {
        let was_idle = self.common.bus == Bus::default();
        self.common.bus.release();
        // Wait states hold the same request, so only the first cycle reports it.
        let first = self.wait_left == self.common.config.wait_states;
        match (self.stage, self.instruction) {
            (Stage::Memory, Some(Instruction::Store { rs, .. })) => {
                let address = self.pending.result;
                self.common.bus.request_write(address);
                if first {
                    self.emit(EventKind::WriteRequested { address });
                }
                // An invalid access leaves the data lines floating.
                if self.common.ram.check(address).is_ok() {
                    let data = self.reg(rs);
                    self.common
                        .bus
                        .drive_data(Driver::Cpu, Lines::driven(data, 32));
                    if first {
                        let driver = Driver::Cpu;
                        self.emit(EventKind::DataDriven { driver, data });
                    }
                }
            }
            (Stage::Fetch | Stage::Memory, _) => {
                let address = match self.stage {
                    Stage::Fetch => self.pc,
                    _ => self.pending.result,
                };
                self.common.bus.request_read(address);
                if first {
                    self.emit(EventKind::ReadRequested { address });
                }
            }
            _ if !was_idle => self.emit(EventKind::BusReleased),
            _ => {}
        }
    }

    fn settle(&mut self) {
        let address = match (self.stage, self.instruction) {
            (Stage::Fetch, _) => self.pc,
            (Stage::Memory, Some(Instruction::Load { .. })) => self.pending.result,
            _ => return,
        };
        if self.wait_left > 0 {
            return;
        }
        // An invalid address selects no component: the data lines stay floating.
        if let Ok(data) = self.common.ram.read(address) {
            self.common
                .bus
                .drive_data(Driver::Ram, Lines::driven(data, 32));
            self.emit(EventKind::DataDriven {
                driver: Driver::Ram,
                data,
            });
        }
    }

    fn latch(&mut self) {
        match self.stage {
            Stage::Fetch => self.latch_fetch(),
            Stage::Decode => match Instruction::decode(self.ir) {
                Ok(instruction) => {
                    self.instruction = Some(instruction);
                    self.emit(EventKind::InstructionDecoded { instruction });
                    self.enter(Stage::Execute);
                }
                Err(_) => self.fault(Fault::IllegalInstruction { word: self.ir }),
            },
            Stage::Execute => self.latch_execute(),
            Stage::Memory => self.latch_memory(),
            Stage::Writeback => self.latch_writeback(),
        }
    }

    fn latch_fetch(&mut self) {
        let address = self.pc;
        match self.common.ram.check(address) {
            Err(AccessError::Misaligned) => self.fault(Fault::FetchMisaligned { address }),
            Err(AccessError::OutOfRange) => self.fault(Fault::FetchOutOfRange { address }),
            Ok(()) if self.wait_left > 0 => self.wait_left -= 1,
            Ok(()) => {
                self.ir = self.common.sample_data();
                self.emit(EventKind::InstructionFetched { word: self.ir });
                self.enter(Stage::Decode);
            }
        }
    }

    fn latch_execute(&mut self) {
        let instruction = self.decoded();
        let operands = instruction
            .sources()
            .map(|source| source.map_or(0, |reg| self.reg(reg)));
        self.pending = instruction.execute(self.pc, operands, self.common.flags);
        let following = if instruction.accesses_memory() {
            Stage::Memory
        } else if instruction.destination().is_some() {
            Stage::Writeback
        } else {
            return self.retire();
        };
        self.emit(EventKind::ResultComputed {
            result: self.pending.result,
        });
        self.enter(following);
    }

    fn latch_memory(&mut self) {
        let address = self.pending.result;
        match self.common.ram.check(address) {
            Err(AccessError::Misaligned) => self.fault(Fault::DataMisaligned { address }),
            Err(AccessError::OutOfRange) => self.fault(Fault::DataOutOfRange { address }),
            Ok(()) if self.wait_left > 0 => self.wait_left -= 1,
            Ok(()) => {
                let new = self.common.sample_data();
                if let Instruction::Store { .. } = self.decoded() {
                    let old = self.common.ram.read(address).expect("address was checked");
                    self.common
                        .ram
                        .write(address, new)
                        .expect("address was checked");
                    self.emit(EventKind::MemoryWritten { address, old, new });
                    self.retire();
                } else {
                    self.pending.result = new;
                    self.enter(Stage::Writeback);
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
        self.common.regs[rd.index()] = new;
        self.emit(EventKind::RegisterWritten { reg: rd, old, new });
        self.retire();
    }

    /// Commits flags and PC, and completes the instruction.
    fn retire(&mut self) {
        if let Some(new) = self.pending.flags {
            let old = std::mem::replace(&mut self.common.flags, new);
            self.emit(EventKind::FlagsWritten { old, new });
        }
        self.common.retired += 1;
        if self.instruction == Some(Instruction::Halt) {
            self.common.status = Status::Halted;
            self.emit(EventKind::Halted);
            return;
        }
        let new = self.pending.next_pc;
        let old = std::mem::replace(&mut self.pc, new);
        self.emit(EventKind::PcWritten { old, new });
        self.instruction = None;
        self.enter(Stage::Fetch);
    }

    fn fault(&mut self, fault: Fault) {
        self.common.status = Status::Faulted(fault);
        self.emit(EventKind::Faulted(fault));
    }

    fn decoded(&self) -> Instruction {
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
    pub fn instruction(&self) -> Option<Instruction> {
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

    fn restart(&mut self) {
        self.pc = 0;
        self.stage = Stage::Fetch;
        self.wait_left = self.common.config.wait_states;
        self.ir = 0;
        self.instruction = None;
        self.pending = Outcome::default();
    }

    fn advance(&mut self, phase: MicroPhase) {
        match phase {
            MicroPhase::Drive => self.drive(),
            MicroPhase::Settle => self.settle(),
            MicroPhase::Latch => self.latch(),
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
            && self.wait_left == self.common.config.wait_states
    }

    fn state_hash(&self) -> u64 {
        let mut hash = Fnv::new();
        self.common.hash_head(&mut hash);
        hash.word(self.pc);
        self.common.hash_status(&mut hash);
        hash.word(self.stage as u32);
        hash.word(self.common.phase as u32);
        hash.word(self.wait_left.into());
        hash.word(self.ir);
        hash.word(self.instruction.is_some().into());
        hash.outcome(self.pending);
        self.common.hash_tail(&mut hash);
        hash.finish()
    }
}
