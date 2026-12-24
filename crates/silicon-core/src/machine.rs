//! The machine: configuration, clock, control unit and execution.

use std::collections::BTreeSet;
use std::fmt;

use crate::bus::{Bus, Driver, Lines};
use crate::cpu::alu::{self, AluOp, Flags, sign_extend};
use crate::cpu::isa::{Instruction, JumpTarget, REGISTER_COUNT, Reg, Src};
use crate::memory::{AccessError, Ram};
use crate::trace::{Event, EventKind, Trace};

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

/// Values computed in Execute and held until the instruction finishes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Pending {
    /// ALU result, or address of a memory access.
    result: u32,
    flags: Option<Flags>,
    next_pc: u32,
}

/// A complete simulated computer. Cloning it yields a full snapshot.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Machine {
    config: Config,
    program: Vec<u32>,
    regs: [u32; REGISTER_COUNT],
    pc: u32,
    flags: Flags,
    ram: Ram,
    bus: Bus,
    status: Status,
    stage: Stage,
    phase: MicroPhase,
    wait_left: u8,
    ir: u32,
    instruction: Option<Instruction>,
    pending: Pending,
    cycles: u64,
    retired: u64,
    breakpoints: BTreeSet<u32>,
    /// `run` already stopped at the instruction about to start.
    breakpoint_reported: bool,
    trace: Trace,
}

impl Machine {
    /// Creates a machine in its reset state with `program` loaded at address 0.
    pub fn new(config: Config, program: &[u32]) -> Result<Self, ConfigError> {
        if config.ram_size == 0
            || !config.ram_size.is_multiple_of(4)
            || config.ram_size > MAX_RAM_SIZE
        {
            return Err(ConfigError::InvalidRamSize);
        }
        if config.trace_capacity > MAX_TRACE_CAPACITY {
            return Err(ConfigError::TraceTooLarge);
        }
        let mut machine = Self {
            config,
            program: Vec::new(),
            regs: [0; REGISTER_COUNT],
            pc: 0,
            flags: Flags::default(),
            ram: Ram::new(config.ram_size),
            bus: Bus::default(),
            status: Status::Running,
            stage: Stage::Fetch,
            phase: MicroPhase::Drive,
            wait_left: config.wait_states,
            ir: 0,
            instruction: None,
            pending: Pending::default(),
            cycles: 0,
            retired: 0,
            breakpoints: BTreeSet::new(),
            breakpoint_reported: false,
            trace: Trace::new(config.trace_capacity),
        };
        machine.load_program(program)?;
        Ok(machine)
    }

    /// Replaces the program and resets. On error nothing changes.
    pub fn load_program(&mut self, program: &[u32]) -> Result<(), ConfigError> {
        if program.len() > (self.config.ram_size / 4) as usize {
            return Err(ConfigError::ProgramTooLarge);
        }
        self.program = program.to_vec();
        self.reset();
        Ok(())
    }

    /// Returns to the initial state. Breakpoints are kept.
    pub fn reset(&mut self) {
        self.regs = [0; REGISTER_COUNT];
        self.pc = 0;
        self.flags = Flags::default();
        self.ram.clear();
        for (address, word) in (0u32..).step_by(4).zip(&self.program) {
            self.ram
                .write(address, *word)
                .expect("program size was validated");
        }
        self.bus.release();
        self.status = Status::Running;
        self.enter(Stage::Fetch);
        self.phase = MicroPhase::Drive;
        self.ir = 0;
        self.instruction = None;
        self.pending = Pending::default();
        self.cycles = 0;
        self.retired = 0;
        self.breakpoint_reported = false;
        self.trace = Trace::new(self.config.trace_capacity);
    }

    /// Advances one microphase. Does nothing unless the machine is running.
    pub fn step_phase(&mut self) {
        if self.status != Status::Running {
            return;
        }
        self.breakpoint_reported = false;
        match self.phase {
            MicroPhase::Drive => {
                self.drive();
                self.phase = MicroPhase::Settle;
            }
            MicroPhase::Settle => {
                self.settle();
                self.phase = MicroPhase::Latch;
            }
            MicroPhase::Latch => {
                self.latch();
                self.cycles += 1;
                self.phase = MicroPhase::Drive;
            }
        }
    }

    /// Finishes the current cycle, or executes a whole one at a boundary.
    pub fn step_cycle(&mut self) {
        let start = self.cycles;
        while self.status == Status::Running && self.cycles == start {
            self.step_phase();
        }
    }

    /// Finishes the current instruction, or executes a whole one at a boundary.
    pub fn step_instruction(&mut self) {
        let start = self.retired;
        while self.status == Status::Running && self.retired == start {
            self.step_cycle();
        }
    }

    /// Executes up to `max_cycles`, stopping before any instruction that has a
    /// breakpoint. Each arrival is reported once: calling `run` again resumes.
    pub fn run(&mut self, max_cycles: u64) -> StopReason {
        let mut remaining = max_cycles;
        loop {
            match self.status {
                Status::Halted => return StopReason::Halted,
                Status::Faulted(fault) => return StopReason::Faulted(fault),
                Status::Running => {}
            }
            // Checked before the limit, so a burst ending here still reports it.
            if self.at_instruction_start()
                && !self.breakpoint_reported
                && self.breakpoints.contains(&self.pc)
            {
                self.breakpoint_reported = true;
                return StopReason::Breakpoint;
            }
            if remaining == 0 {
                return StopReason::CycleLimit;
            }
            self.step_cycle();
            remaining -= 1;
        }
    }

    /// Whether the next microphase is the first one of an instruction.
    pub fn at_instruction_start(&self) -> bool {
        self.status == Status::Running
            && self.stage == Stage::Fetch
            && self.phase == MicroPhase::Drive
            && self.wait_left == self.config.wait_states
    }

    /// Adds a breakpoint; returns whether it is new.
    pub fn set_breakpoint(&mut self, address: u32) -> bool {
        let is_new = self.breakpoints.insert(address);
        if is_new && address == self.pc {
            self.breakpoint_reported = false;
        }
        is_new
    }

    /// Breakpoint addresses, in ascending order.
    pub fn breakpoints(&self) -> impl ExactSizeIterator<Item = u32> {
        self.breakpoints.iter().copied()
    }

    /// Removes a breakpoint; returns whether it existed.
    pub fn remove_breakpoint(&mut self, address: u32) -> bool {
        self.breakpoints.remove(&address)
    }

    fn enter(&mut self, stage: Stage) {
        self.emit(EventKind::StageEntered { stage });
        self.stage = stage;
        self.wait_left = self.config.wait_states;
    }

    fn emit(&mut self, kind: EventKind) {
        self.trace.record(self.cycles, self.stage, self.phase, kind);
    }

    fn reg(&self, reg: Reg) -> u32 {
        self.regs[reg.index()]
    }

    fn drive(&mut self) {
        let was_idle = self.bus == Bus::default();
        self.bus.release();
        // Wait states hold the same request, so only the first cycle reports it.
        let first = self.wait_left == self.config.wait_states;
        match (self.stage, self.instruction) {
            (Stage::Memory, Some(Instruction::Store { rs, .. })) => {
                let address = self.pending.result;
                self.bus.request_write(address);
                if first {
                    self.emit(EventKind::WriteRequested { address });
                }
                // An invalid access leaves the data lines floating.
                if self.ram.check(address).is_ok() {
                    let data = self.reg(rs);
                    self.bus.drive_data(Driver::Cpu, Lines::driven(data, 32));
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
                self.bus.request_read(address);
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
        if let Ok(data) = self.ram.read(address) {
            self.bus.drive_data(Driver::Ram, Lines::driven(data, 32));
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
        match self.ram.check(address) {
            Err(AccessError::Misaligned) => self.fault(Fault::FetchMisaligned { address }),
            Err(AccessError::OutOfRange) => self.fault(Fault::FetchOutOfRange { address }),
            Ok(()) if self.wait_left > 0 => self.wait_left -= 1,
            Ok(()) => {
                self.ir = self.sample_data();
                self.emit(EventKind::InstructionFetched { word: self.ir });
                self.enter(Stage::Decode);
            }
        }
    }

    fn latch_execute(&mut self) {
        let instruction = self.decoded();
        let next = self.pc.wrapping_add(4);
        let relative = |offset: i16| next.wrapping_add((i32::from(offset) * 4) as u32);
        let operand = |src: Src, extend: fn(u16) -> u32| match src {
            Src::Reg(reg) => self.reg(reg),
            Src::Imm(imm) => extend(imm),
        };
        let address = |base: Reg, offset: i16| self.reg(base).wrapping_add_signed(offset.into());

        let mut pending = Pending {
            result: 0,
            flags: None,
            next_pc: next,
        };
        let following = match instruction {
            Instruction::Nop => None,
            Instruction::Halt => {
                pending.next_pc = self.pc;
                None
            }
            Instruction::Mov { src, .. } => {
                pending.result = operand(src, sign_extend);
                Some(Stage::Writeback)
            }
            Instruction::MovHi { rd, imm } => {
                pending.result = u32::from(imm) << 16 | self.reg(rd) & 0xFFFF;
                Some(Stage::Writeback)
            }
            Instruction::Load { base, offset, .. } | Instruction::Store { base, offset, .. } => {
                pending.result = address(base, offset);
                Some(Stage::Memory)
            }
            Instruction::Alu { op, ra, src, .. } => {
                let b = match src {
                    Src::Reg(reg) => self.reg(reg),
                    Src::Imm(imm) => op.extend(imm),
                };
                let (result, flags) = op.compute(self.reg(ra), b);
                pending.result = result;
                pending.flags = Some(flags);
                Some(Stage::Writeback)
            }
            Instruction::Not { ra, .. } => {
                let (result, flags) = alu::not(self.reg(ra));
                pending.result = result;
                pending.flags = Some(flags);
                Some(Stage::Writeback)
            }
            Instruction::Cmp { ra, src } => {
                let (_, flags) = AluOp::Sub.compute(self.reg(ra), operand(src, sign_extend));
                pending.flags = Some(flags);
                None
            }
            Instruction::Jmp(JumpTarget::Relative(offset)) => {
                pending.next_pc = relative(offset);
                None
            }
            Instruction::Jmp(JumpTarget::Register(reg)) => {
                pending.next_pc = self.reg(reg);
                None
            }
            Instruction::Branch { condition, offset } => {
                if self.flags.satisfies(condition) {
                    pending.next_pc = relative(offset);
                }
                None
            }
        };
        self.pending = pending;
        match following {
            Some(stage) => {
                self.emit(EventKind::ResultComputed {
                    result: pending.result,
                });
                self.enter(stage);
            }
            None => self.retire(),
        }
    }

    fn latch_memory(&mut self) {
        let address = self.pending.result;
        match self.ram.check(address) {
            Err(AccessError::Misaligned) => self.fault(Fault::DataMisaligned { address }),
            Err(AccessError::OutOfRange) => self.fault(Fault::DataOutOfRange { address }),
            Ok(()) if self.wait_left > 0 => self.wait_left -= 1,
            Ok(()) => {
                let new = self.sample_data();
                if let Instruction::Store { .. } = self.decoded() {
                    let old = self.ram.read(address).expect("address was checked");
                    self.ram.write(address, new).expect("address was checked");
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
        let rd = match self.decoded() {
            Instruction::Mov { rd, .. }
            | Instruction::MovHi { rd, .. }
            | Instruction::Load { rd, .. }
            | Instruction::Alu { rd, .. }
            | Instruction::Not { rd, .. } => rd,
            other => unreachable!("{other:?} has no writeback stage"),
        };
        let old = self.reg(rd);
        let new = self.pending.result;
        self.regs[rd.index()] = new;
        self.emit(EventKind::RegisterWritten { reg: rd, old, new });
        self.retire();
    }

    /// Commits flags and PC, and completes the instruction.
    fn retire(&mut self) {
        if let Some(new) = self.pending.flags {
            let old = std::mem::replace(&mut self.flags, new);
            self.emit(EventKind::FlagsWritten { old, new });
        }
        self.retired += 1;
        if self.instruction == Some(Instruction::Halt) {
            self.status = Status::Halted;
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
        self.status = Status::Faulted(fault);
        self.emit(EventKind::Faulted(fault));
    }

    fn decoded(&self) -> Instruction {
        self.instruction
            .expect("stages after Decode have an instruction")
    }

    fn sample_data(&self) -> u32 {
        self.bus
            .data()
            .value()
            .expect("exactly one component drives a valid access")
    }

    /// General purpose registers.
    pub fn registers(&self) -> &[u32; REGISTER_COUNT] {
        &self.regs
    }

    /// Program counter.
    pub fn pc(&self) -> u32 {
        self.pc
    }

    /// Condition flags.
    pub fn flags(&self) -> Flags {
        self.flags
    }

    /// Memory.
    pub fn ram(&self) -> &Ram {
        &self.ram
    }

    /// Bus, with the signals of the last microphase executed.
    pub fn bus(&self) -> &Bus {
        &self.bus
    }

    /// Execution status.
    pub fn status(&self) -> Status {
        self.status
    }

    /// Stage of the next microphase.
    pub fn stage(&self) -> Stage {
        self.stage
    }

    /// Next microphase to execute.
    pub fn phase(&self) -> MicroPhase {
        self.phase
    }

    /// Last word fetched.
    pub fn instruction_register(&self) -> u32 {
        self.ir
    }

    /// Current instruction, once decoded.
    pub fn instruction(&self) -> Option<Instruction> {
        self.instruction
    }

    /// Completed cycles.
    pub fn cycles(&self) -> u64 {
        self.cycles
    }

    /// Completed instructions.
    pub fn retired(&self) -> u64 {
        self.retired
    }

    /// Configuration in use.
    pub fn config(&self) -> &Config {
        &self.config
    }

    /// Event history, oldest first.
    pub fn events(&self) -> impl ExactSizeIterator<Item = &Event> {
        self.trace.events()
    }

    /// Canonical hash (64-bit FNV-1a) of the configuration that affects
    /// execution and of all the simulated state. It excludes history,
    /// breakpoints and the program kept for `reset`, and is the same on every platform.
    pub fn state_hash(&self) -> u64 {
        let mut hash = Fnv::new();
        hash.word(self.config.ram_size);
        hash.word(self.config.wait_states.into());
        self.regs.iter().for_each(|reg| hash.word(*reg));
        hash.word(self.pc);
        hash.word(flag_bits(self.flags));
        let (status, detail) = match self.status {
            Status::Running => (0, 0),
            Status::Halted => (1, 0),
            Status::Faulted(Fault::FetchMisaligned { address }) => (2, address),
            Status::Faulted(Fault::FetchOutOfRange { address }) => (3, address),
            Status::Faulted(Fault::IllegalInstruction { word }) => (4, word),
            Status::Faulted(Fault::DataMisaligned { address }) => (5, address),
            Status::Faulted(Fault::DataOutOfRange { address }) => (6, address),
        };
        hash.word(status);
        hash.word(detail);
        hash.word(self.stage as u32);
        hash.word(self.phase as u32);
        hash.word(self.wait_left.into());
        hash.word(self.ir);
        hash.word(self.instruction.is_some().into());
        hash.word(self.pending.result);
        hash.word(self.pending.flags.map_or(u32::MAX, flag_bits));
        hash.word(self.pending.next_pc);
        for lines in [
            self.bus.address(),
            self.bus.control(),
            self.bus.data_from(Driver::Cpu),
            self.bus.data_from(Driver::Ram),
        ] {
            let (low, high) = lines.masks();
            hash.word(low);
            hash.word(high);
        }
        hash.bytes(&self.cycles.to_le_bytes());
        hash.bytes(&self.retired.to_le_bytes());
        hash.bytes(self.ram.bytes());
        hash.0
    }
}

fn flag_bits(flags: Flags) -> u32 {
    u32::from(flags.z) << 3 | u32::from(flags.n) << 2 | u32::from(flags.c) << 1 | u32::from(flags.v)
}

struct Fnv(u64);

impl Fnv {
    fn new() -> Self {
        Self(0xcbf2_9ce4_8422_2325)
    }

    fn bytes(&mut self, bytes: &[u8]) {
        for byte in bytes {
            self.0 = (self.0 ^ u64::from(*byte)).wrapping_mul(0x0000_0100_0000_01b3);
        }
    }

    fn word(&mut self, word: u32) {
        self.bytes(&word.to_le_bytes());
    }
}
