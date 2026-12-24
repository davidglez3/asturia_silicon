//! Five-stage pipeline (`docs/architecture/PIPELINE.md`).
//!
//! It executes the same ISA with the same memory and bus as [`Machine`]
//! (crate::Machine), and ends in the same architectural state.
//!
//! Instructions finish in order in Writeback, where registers and flags are
//! written and faults take effect. A store writes in Memory, when every older
//! instruction is known to be free of faults.

use crate::bus::{Bus, Driver, Lines};
use crate::computer::{Common, Computer};
use crate::cpu::alu::Flags;
use crate::cpu::exec::Outcome;
use crate::cpu::isa::{Instruction, Reg};
use crate::hash::{Fnv, flag_bits};
use crate::machine::{Config, ConfigError, Fault, MicroPhase, Stage, Status};
use crate::memory::AccessError;
use crate::trace::{EventKind, Operand, StallCause};

/// Cycles kept by [`Pipeline::history`].
pub const HISTORY: usize = 16;

/// An instruction inside the pipeline.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Slot {
    id: u32,
    pc: u32,
    word: u32,
    /// Known when it leaves Decode.
    instruction: Option<Instruction>,
    operands: [u32; 2],
    flags: Flags,
    outcome: Outcome,
    fault: Option<Fault>,
}

impl Slot {
    fn new(id: u32, pc: u32, word: u32, fault: Option<Fault>) -> Self {
        Self {
            id,
            pc,
            word,
            instruction: None,
            operands: [0; 2],
            flags: Flags::default(),
            outcome: Outcome {
                next_pc: pc,
                ..Outcome::default()
            },
            fault,
        }
    }

    /// Nothing may execute after it.
    fn stops(&self) -> bool {
        self.fault.is_some() || self.instruction == Some(Instruction::Halt)
    }

    fn accesses_memory(&self) -> bool {
        self.fault.is_none() && self.instruction.is_some_and(Instruction::accesses_memory)
    }

    fn is_load(&self) -> bool {
        matches!(self.instruction, Some(Instruction::Load { .. }))
    }

    fn writes(&self, reg: Reg) -> bool {
        self.instruction.and_then(Instruction::destination) == Some(reg)
    }

    fn writes_flags(&self) -> bool {
        self.instruction.is_some_and(Instruction::writes_flags)
    }

    /// Whether `consumer` uses something that this instruction produces.
    fn feeds(&self, consumer: Instruction) -> bool {
        let mut sources = consumer.sources().into_iter().flatten();
        sources.any(|reg| self.writes(reg)) || self.writes_flags() && consumer.reads_flags()
    }
}

/// What a stage did in a cycle.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Activity {
    /// It held no instruction (a bubble).
    #[default]
    Empty,
    /// It did its work.
    Active,
    /// It could not advance by itself.
    Stalled(StallCause),
    /// It was held by a later stage.
    Blocked,
    /// Its instruction was discarded.
    Flushed,
}

/// A stage during a cycle.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct StageView {
    /// Number of the instruction, in fetch order.
    pub id: u32,
    /// Its address.
    pub pc: u32,
    /// Its word, or 0 until it is fetched.
    pub word: u32,
    /// What the stage did.
    pub activity: Activity,
}

/// The five stages during a cycle, from Fetch to Writeback.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CycleView {
    /// Cycle, starting at 0.
    pub cycle: u64,
    /// One entry per [`Stage`].
    pub stages: [StageView; 5],
    /// Stage that provided each [`Operand`], if it was forwarded.
    pub forwarded: [Option<Stage>; 3],
}

/// Cycles and instructions lost, by cause.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Stats {
    /// Cycles in which Decode waited for a value.
    pub data_stalls: u64,
    /// Cycles in which the memory had not answered yet.
    pub memory_waits: u64,
    /// Cycles in which Fetch found the bus busy.
    pub bus_conflicts: u64,
    /// Instructions fetched and discarded.
    pub flushed: u64,
}

/// The pipelined computer. Cloning it yields a full snapshot.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Pipeline {
    common: Common,
    forwarding: bool,
    /// Address of the next fetch, which may be on a wrong path.
    fetch_pc: u32,
    /// Address of the oldest instruction that has not finished.
    commit_pc: u32,
    /// The last microphase finished an instruction, or there was none.
    at_start: bool,
    next_id: u32,
    ir: u32,
    fetch_wait: u8,
    memory_wait: u8,
    /// Instruction in Decode, Execute, Memory and Writeback.
    decode: Option<Slot>,
    execute: Option<Slot>,
    memory: Option<Slot>,
    writeback: Option<Slot>,
    stats: Stats,
    history: [CycleView; HISTORY],
}

impl Pipeline {
    /// Creates a machine in its reset state with `program` loaded at address 0.
    /// Without `forwarding`, Decode waits until each value is written.
    pub fn new(config: Config, forwarding: bool, program: &[u32]) -> Result<Self, ConfigError> {
        let mut machine = Self {
            common: Common::new(config)?,
            forwarding,
            fetch_pc: 0,
            commit_pc: 0,
            at_start: true,
            next_id: 0,
            ir: 0,
            fetch_wait: 0,
            memory_wait: 0,
            decode: None,
            execute: None,
            memory: None,
            writeback: None,
            stats: Stats::default(),
            history: [CycleView::default(); HISTORY],
        };
        machine.load_program(program)?;
        Ok(machine)
    }

    /// Last word fetched.
    pub fn instruction_register(&self) -> u32 {
        self.ir
    }

    /// Losses since reset.
    pub fn stats(&self) -> Stats {
        self.stats
    }

    /// The last cycles, oldest first, including the one in progress.
    pub fn history(&self) -> Vec<CycleView> {
        let end = self.common.cycles + u64::from(self.common.phase != MicroPhase::Drive);
        (end.saturating_sub(HISTORY as u64)..end)
            .map(|cycle| self.history[cycle as usize % HISTORY])
            .collect()
    }

    fn view(&mut self) -> &mut CycleView {
        &mut self.history[self.common.cycles as usize % HISTORY]
    }

    fn mark(&mut self, stage: Stage, activity: Activity) {
        self.view().stages[stage as usize].activity = activity;
    }

    fn stall(&mut self, stage: Stage, cause: StallCause) {
        self.mark(stage, Activity::Stalled(cause));
        *match cause {
            StallCause::Data => &mut self.stats.data_stalls,
            StallCause::Memory => &mut self.stats.memory_waits,
            StallCause::Bus => &mut self.stats.bus_conflicts,
        } += 1;
        self.common.emit(stage, EventKind::Stalled { cause });
    }

    /// An instruction that ends the program is on its way to Writeback.
    fn draining(&self) -> bool {
        [self.decode, self.execute, self.memory, self.writeback]
            .iter()
            .flatten()
            .any(Slot::stops)
    }

    fn memory_owns_bus(&self) -> bool {
        self.memory.is_some_and(|slot| slot.accesses_memory())
    }

    fn drive(&mut self) {
        self.at_start = false;
        let draining = self.draining();
        let view = |slot: Option<Slot>| {
            slot.map_or_else(StageView::default, |slot| StageView {
                id: slot.id,
                pc: slot.pc,
                word: slot.word,
                activity: Activity::Active,
            })
        };
        let fetching = (!draining).then(|| Slot::new(self.next_id, self.fetch_pc, 0, None));
        *self.view() = CycleView {
            cycle: self.common.cycles,
            stages: [
                fetching,
                self.decode,
                self.execute,
                self.memory,
                self.writeback,
            ]
            .map(view),
            forwarded: [None; 3],
        };

        let was_idle = self.common.bus == Bus::default();
        self.common.bus.release();
        let wait_states = self.common.config.wait_states;
        if self.memory_owns_bus() {
            // Memory has priority: a fetch in progress starts again.
            self.fetch_wait = wait_states;
            self.drive_memory();
        } else if !draining {
            let address = self.fetch_pc;
            self.common.bus.request_read(address);
            if self.fetch_wait == wait_states {
                self.common
                    .emit(Stage::Fetch, EventKind::ReadRequested { address });
            }
        } else if !was_idle {
            self.common.emit(Stage::Fetch, EventKind::BusReleased);
        }
    }

    fn drive_memory(&mut self) {
        let slot = self.memory.expect("Memory owns the bus");
        let first = self.memory_wait == self.common.config.wait_states;
        let address = slot.outcome.result;
        if slot.is_load() {
            self.common.bus.request_read(address);
            if first {
                self.common
                    .emit(Stage::Memory, EventKind::ReadRequested { address });
            }
            return;
        }
        self.common.bus.request_write(address);
        if first {
            self.common
                .emit(Stage::Memory, EventKind::WriteRequested { address });
        }
        // An invalid access leaves the data lines floating.
        if self.common.ram.check(address).is_ok() {
            let data = slot.operands[1];
            let driver = Driver::Cpu;
            self.common.bus.drive_data(driver, Lines::driven(data, 32));
            if first {
                self.common
                    .emit(Stage::Memory, EventKind::DataDriven { driver, data });
            }
        }
    }

    fn settle(&mut self) {
        let (stage, address, wait) = match self.memory {
            Some(slot) if slot.accesses_memory() => {
                if !slot.is_load() {
                    return;
                }
                (Stage::Memory, slot.outcome.result, self.memory_wait)
            }
            _ if self.draining() => return,
            _ => (Stage::Fetch, self.fetch_pc, self.fetch_wait),
        };
        if wait > 0 {
            return;
        }
        // An invalid address selects no component: the data lines stay floating.
        if let Ok(data) = self.common.ram.read(address) {
            let driver = Driver::Ram;
            self.common.bus.drive_data(driver, Lines::driven(data, 32));
            self.common
                .emit(stage, EventKind::DataDriven { driver, data });
        }
    }

    /// Every stage works with the values held at the start of the cycle. They
    /// are visited from the last to the first, so that each one finds free the
    /// place that the next has just left.
    fn latch(&mut self) {
        let was_draining = self.draining();
        let bus_was_taken = self.memory_owns_bus();
        let in_execute = self.execute;
        let in_memory = self.memory;
        let in_writeback = self.writeback.take();

        if let Some(slot) = in_writeback {
            self.retire(slot);
            if self.common.status != Status::Running {
                return;
            }
        }
        if !self.latch_memory() {
            return;
        }
        if let Some(target) = self.latch_execute(in_memory, in_writeback) {
            let from = Stage::Decode;
            self.flush(from, target);
            return;
        }
        let stops = self.latch_decode(in_execute, in_memory);
        if stops {
            // Whatever was being fetched is not part of the program.
            self.flush(Stage::Fetch, self.fetch_pc);
        } else if bus_was_taken {
            if !was_draining {
                self.stall(Stage::Fetch, StallCause::Bus);
            }
        } else if !was_draining {
            self.latch_fetch();
        }
    }

    /// Writes the results of the oldest instruction and finishes it.
    fn retire(&mut self, slot: Slot) {
        self.at_start = true;
        let stage = Stage::Writeback;
        self.commit_pc = slot.outcome.next_pc;
        if slot.stops() {
            self.commit_pc = slot.pc;
            self.move_pc(stage, slot.pc);
            if let Some(fault) = slot.fault {
                self.common.status = Status::Faulted(fault);
                self.common.emit(stage, EventKind::Faulted(fault));
            } else {
                self.common.retired += 1;
                self.common.status = Status::Halted;
                self.common.emit(stage, EventKind::Halted);
            }
            return;
        }
        if let Some(reg) = slot.instruction.and_then(Instruction::destination) {
            let new = slot.outcome.result;
            let old = std::mem::replace(&mut self.common.regs[reg.index()], new);
            self.common
                .emit(stage, EventKind::RegisterWritten { reg, old, new });
        }
        if let Some(new) = slot.outcome.flags {
            let old = std::mem::replace(&mut self.common.flags, new);
            self.common
                .emit(stage, EventKind::FlagsWritten { old, new });
        }
        self.common.retired += 1;
    }

    /// Returns false if the younger instructions were discarded.
    fn latch_memory(&mut self) -> bool {
        let Some(mut slot) = self.memory.take() else {
            return true;
        };
        if !slot.accesses_memory() {
            self.writeback = Some(slot);
            return true;
        }
        let address = slot.outcome.result;
        let fault = match self.common.ram.check(address) {
            Err(AccessError::Misaligned) => Some(Fault::DataMisaligned { address }),
            Err(AccessError::OutOfRange) => Some(Fault::DataOutOfRange { address }),
            Ok(()) => None,
        };
        if fault.is_none() && self.memory_wait > 0 {
            self.memory_wait -= 1;
            self.memory = Some(slot);
            self.stall(Stage::Memory, StallCause::Memory);
            return true;
        }
        self.memory_wait = self.common.config.wait_states;
        let mut refetch = fault.is_some();
        slot.fault = fault;
        if fault.is_none() {
            let new = self.common.sample_data();
            if slot.is_load() {
                slot.outcome.result = new;
            } else {
                let old = self.common.ram.read(address).expect("address was checked");
                self.common
                    .ram
                    .write(address, new)
                    .expect("address was checked");
                self.common.emit(
                    Stage::Memory,
                    EventKind::MemoryWritten { address, old, new },
                );
                // The program changed an instruction that was already fetched.
                refetch = [self.decode, self.execute]
                    .iter()
                    .flatten()
                    .any(|younger| younger.pc == address);
            }
        }
        self.writeback = Some(slot);
        if refetch {
            self.flush(Stage::Execute, slot.outcome.next_pc);
        }
        !refetch
    }

    /// Returns the destination if fetching has to continue somewhere else.
    fn latch_execute(&mut self, memory: Option<Slot>, writeback: Option<Slot>) -> Option<u32> {
        let mut slot = self.execute.take()?;
        let (Some(instruction), None) = (slot.instruction, slot.fault) else {
            return self.leave_execute(slot, None);
        };
        // An instruction held here also has to capture the values that go by.
        // With a single slow memory, fetches are too far apart for that to happen.
        if self.forwarding {
            for (index, operand) in [Operand::A, Operand::B].into_iter().enumerate() {
                let Some(reg) = instruction.sources()[index] else {
                    continue;
                };
                if let Some((from, producer)) =
                    newest(memory, writeback, |producer| producer.writes(reg))
                {
                    slot.operands[index] = producer.outcome.result;
                    self.forward(operand, from);
                }
            }
            if instruction.reads_flags()
                && let Some((from, producer)) = newest(memory, writeback, Slot::writes_flags)
            {
                slot.flags = producer.outcome.flags.unwrap_or(slot.flags);
                self.forward(Operand::Flags, from);
            }
        }
        if self.memory.is_some() {
            return self.leave_execute(slot, None);
        }
        slot.outcome = instruction.execute(slot.pc, slot.operands, slot.flags);
        if instruction.destination().is_some() || instruction.accesses_memory() {
            let result = slot.outcome.result;
            self.common
                .emit(Stage::Execute, EventKind::ResultComputed { result });
        }
        let target = slot.outcome.next_pc;
        let jumps = target != slot.pc.wrapping_add(4) && !slot.stops();
        self.leave_execute(slot, jumps.then_some(target))
    }

    fn leave_execute(&mut self, slot: Slot, target: Option<u32>) -> Option<u32> {
        if self.memory.is_some() {
            self.execute = Some(slot);
            self.mark(Stage::Execute, Activity::Blocked);
        } else {
            self.memory = Some(slot);
        }
        target
    }

    fn forward(&mut self, operand: Operand, from: Stage) {
        self.view().forwarded[operand as usize] = Some(from);
        self.common
            .emit(Stage::Execute, EventKind::Forwarded { operand, from });
    }

    /// Returns whether the instruction that leaves ends the program.
    fn latch_decode(&mut self, execute: Option<Slot>, memory: Option<Slot>) -> bool {
        let Some(mut slot) = self.decode.take() else {
            return false;
        };
        if self.execute.is_some() {
            self.decode = Some(slot);
            self.mark(Stage::Decode, Activity::Blocked);
            return false;
        }
        if slot.fault.is_none() {
            match Instruction::decode(slot.word) {
                Ok(instruction) => {
                    // The value is ready in Memory, except the one of a LOAD.
                    // Without forwarding it has to reach Writeback, which
                    // writes before Decode reads.
                    let feeds = |producer: Slot| producer.feeds(instruction);
                    let waits = if self.forwarding {
                        // It may still be in Memory, waiting for the data.
                        execute
                            .into_iter()
                            .chain(self.memory)
                            .any(|producer| producer.is_load() && feeds(producer))
                    } else {
                        execute.is_some_and(feeds) || memory.is_some_and(feeds)
                    };
                    if waits {
                        self.decode = Some(slot);
                        self.stall(Stage::Decode, StallCause::Data);
                        return false;
                    }
                    slot.instruction = Some(instruction);
                    slot.operands = instruction
                        .sources()
                        .map(|source| source.map_or(0, |reg| self.common.regs[reg.index()]));
                    slot.flags = self.common.flags;
                    self.common
                        .emit(Stage::Decode, EventKind::InstructionDecoded { instruction });
                }
                Err(_) => slot.fault = Some(Fault::IllegalInstruction { word: slot.word }),
            }
        }
        self.execute = Some(slot);
        slot.stops()
    }

    fn latch_fetch(&mut self) {
        let address = self.fetch_pc;
        let fault = match self.common.ram.check(address) {
            Err(AccessError::Misaligned) => Some(Fault::FetchMisaligned { address }),
            Err(AccessError::OutOfRange) => Some(Fault::FetchOutOfRange { address }),
            Ok(()) => None,
        };
        if fault.is_none() && self.fetch_wait > 0 {
            self.fetch_wait -= 1;
            self.stall(Stage::Fetch, StallCause::Memory);
            return;
        }
        if self.decode.is_some() {
            // The word is not stored, so it will be read again.
            self.mark(Stage::Fetch, Activity::Blocked);
            return;
        }
        self.fetch_wait = self.common.config.wait_states;
        let mut word = 0;
        if fault.is_none() {
            word = self.common.sample_data();
            self.ir = word;
            self.view().stages[Stage::Fetch as usize].word = word;
            self.common
                .emit(Stage::Fetch, EventKind::InstructionFetched { word });
            self.move_pc(Stage::Fetch, address.wrapping_add(4));
        }
        self.decode = Some(Slot::new(self.next_id, address, word, fault));
        self.next_id = self.next_id.wrapping_add(1);
    }

    fn move_pc(&mut self, stage: Stage, new: u32) {
        let old = std::mem::replace(&mut self.fetch_pc, new);
        if old != new {
            self.common.emit(stage, EventKind::PcWritten { old, new });
        }
    }

    /// Discards the instructions from Fetch to `last` and continues at `target`.
    fn flush(&mut self, last: Stage, target: u32) {
        let mut count = 0;
        if self.view().stages[Stage::Fetch as usize].activity != Activity::Empty {
            self.mark(Stage::Fetch, Activity::Flushed);
            self.next_id = self.next_id.wrapping_add(1);
            count += 1;
        }
        if last as usize >= Stage::Decode as usize && self.decode.take().is_some() {
            self.mark(Stage::Decode, Activity::Flushed);
            count += 1;
        }
        if last == Stage::Execute && self.execute.take().is_some() {
            self.mark(Stage::Execute, Activity::Flushed);
            count += 1;
        }
        self.fetch_wait = self.common.config.wait_states;
        if count > 0 {
            self.stats.flushed += u64::from(count);
            self.common.emit(last, EventKind::Flushed { count });
        }
        self.move_pc(last, target);
    }
}

/// The youngest of the older instructions that produces a value.
fn newest(
    memory: Option<Slot>,
    writeback: Option<Slot>,
    produces: impl Fn(&Slot) -> bool,
) -> Option<(Stage, Slot)> {
    [(Stage::Memory, memory), (Stage::Writeback, writeback)]
        .into_iter()
        .find_map(|(stage, slot)| slot.filter(&produces).map(|slot| (stage, slot)))
}

impl Computer for Pipeline {
    fn common(&self) -> &Common {
        &self.common
    }

    fn common_mut(&mut self) -> &mut Common {
        &mut self.common
    }

    fn restart(&mut self) {
        self.fetch_pc = 0;
        self.commit_pc = 0;
        self.at_start = true;
        self.next_id = 0;
        self.ir = 0;
        self.fetch_wait = self.common.config.wait_states;
        self.memory_wait = self.common.config.wait_states;
        self.decode = None;
        self.execute = None;
        self.memory = None;
        self.writeback = None;
        self.stats = Stats::default();
        self.history = [CycleView::default(); HISTORY];
    }

    fn advance(&mut self, phase: MicroPhase) {
        match phase {
            MicroPhase::Drive => self.drive(),
            MicroPhase::Settle => self.settle(),
            MicroPhase::Latch => self.latch(),
        }
    }

    fn pc(&self) -> u32 {
        self.fetch_pc
    }

    fn instruction_address(&self) -> u32 {
        self.commit_pc
    }

    fn at_instruction_start(&self) -> bool {
        self.common.status == Status::Running && self.at_start
    }

    fn state_hash(&self) -> u64 {
        let mut hash = Fnv::new();
        self.common.hash_head(&mut hash);
        hash.word(self.forwarding.into());
        hash.word(self.fetch_pc);
        hash.word(self.commit_pc);
        self.common.hash_status(&mut hash);
        hash.word(self.common.phase as u32);
        hash.word(self.ir);
        hash.word(self.fetch_wait.into());
        hash.word(self.memory_wait.into());
        for slot in [self.decode, self.execute, self.memory, self.writeback] {
            hash.word(slot.is_some().into());
            let Some(slot) = slot else { continue };
            hash.word(slot.pc);
            hash.word(slot.word);
            hash.word(slot.instruction.is_some().into());
            slot.operands.iter().for_each(|value| hash.word(*value));
            hash.word(flag_bits(slot.flags));
            hash.outcome(slot.outcome);
            hash.status(slot.fault.map_or(Status::Running, Status::Faulted));
        }
        self.common.hash_tail(&mut hash);
        hash.finish()
    }
}
