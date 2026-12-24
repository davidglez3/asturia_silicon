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

    fn activity(&self, stage: Stage) -> Activity {
        self.history[self.common.cycles as usize % HISTORY].stages[stage as usize].activity
    }

    fn stall(&mut self, stage: Stage, cause: StallCause) {
        self.mark(stage, Activity::Stalled(cause));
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
        self.plan(draining);
    }

    /// Decides which stages cannot advance and which values are forwarded. It
    /// only depends on what each stage holds, so it is known from the start of
    /// the cycle. Discarding instructions is only known at the end.
    fn plan(&mut self, draining: bool) {
        let bus_taken = self.memory_owns_bus();
        let valid = |machine: &Self, address| machine.common.ram.check(address).is_ok();
        let memory_waits = self.memory_wait > 0
            && self
                .memory
                .is_some_and(|slot| bus_taken && valid(self, slot.outcome.result));
        if memory_waits {
            self.stall(Stage::Memory, StallCause::Memory);
        }
        if let Some(slot) = self.execute {
            self.plan_forwarding(slot);
            if memory_waits {
                self.mark(Stage::Execute, Activity::Blocked);
            }
        }
        let mut decode_held = false;
        if let Some(slot) = self.decode {
            if memory_waits && self.execute.is_some() {
                decode_held = true;
                self.mark(Stage::Decode, Activity::Blocked);
            } else if self.lacks_operands(slot, memory_waits) {
                decode_held = true;
                self.stall(Stage::Decode, StallCause::Data);
            }
        }
        if draining {
            return;
        }
        if bus_taken {
            self.stall(Stage::Fetch, StallCause::Bus);
        } else if self.fetch_wait > 0 && valid(self, self.fetch_pc) {
            self.stall(Stage::Fetch, StallCause::Memory);
        } else if decode_held {
            // The word cannot be stored, so it will be read again.
            self.mark(Stage::Fetch, Activity::Blocked);
        }
    }

    fn plan_forwarding(&mut self, slot: Slot) {
        let (Some(instruction), None, true) = (slot.instruction, slot.fault, self.forwarding)
        else {
            return;
        };
        let (memory, writeback) = (self.memory, self.writeback);
        for (operand, source) in [Operand::A, Operand::B]
            .into_iter()
            .zip(instruction.sources())
        {
            if let Some(reg) = source
                && let Some(from) = newest(memory, writeback, |producer| producer.writes(reg))
            {
                self.forward(operand, from);
            }
        }
        if instruction.reads_flags()
            && let Some(from) = newest(memory, writeback, Slot::writes_flags)
        {
            self.forward(Operand::Flags, from);
        }
    }

    /// Whether the instruction in Decode has to wait for a previous one.
    fn lacks_operands(&self, slot: Slot, memory_waits: bool) -> bool {
        let (Ok(instruction), None) = (Instruction::decode(slot.word), slot.fault) else {
            return false;
        };
        let feeds = |producer: Slot| producer.feeds(instruction);
        if self.forwarding {
            // The value is ready in Memory, except the one of a LOAD, which
            // may spend several cycles there.
            let late = |producer: Slot| producer.is_load() && feeds(producer);
            self.execute.is_some_and(late) || memory_waits && self.memory.is_some_and(late)
        } else {
            // It has to reach Writeback, which writes before Decode reads.
            self.execute.is_some_and(feeds) || self.memory.is_some_and(feeds)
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
        self.advance_stages();
        for view in self.view().stages {
            match view.activity {
                Activity::Stalled(StallCause::Data) => self.stats.data_stalls += 1,
                Activity::Stalled(StallCause::Memory) => self.stats.memory_waits += 1,
                Activity::Stalled(StallCause::Bus) => self.stats.bus_conflicts += 1,
                _ => {}
            }
        }
    }

    fn advance_stages(&mut self) {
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
            self.flush(Stage::Decode, target);
        } else if self.latch_decode() {
            // Whatever was being fetched is not part of the program.
            self.flush(Stage::Fetch, self.fetch_pc);
        } else {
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
        if self.activity(Stage::Memory) != Activity::Active {
            self.memory_wait -= 1;
            self.memory = Some(slot);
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
        // An instruction held here also has to capture the values that go by.
        // With a single slow memory, fetches are too far apart for that to happen.
        let [a, b, flags] = self.view().forwarded.map(|from| match from {
            Some(Stage::Memory) => memory,
            Some(_) => writeback,
            None => None,
        });
        for (value, producer) in slot.operands.iter_mut().zip([a, b]) {
            *value = producer.map_or(*value, |producer| producer.outcome.result);
        }
        slot.flags = flags
            .and_then(|producer| producer.outcome.flags)
            .unwrap_or(slot.flags);
        if self.activity(Stage::Execute) != Activity::Active {
            self.execute = Some(slot);
            return None;
        }
        let (Some(instruction), None) = (slot.instruction, slot.fault) else {
            self.memory = Some(slot);
            return None;
        };
        slot.outcome = instruction.execute(slot.pc, slot.operands, slot.flags);
        self.memory = Some(slot);
        let result = slot.outcome.result;
        if instruction.destination().is_some() || instruction.accesses_memory() {
            self.common
                .emit(Stage::Execute, EventKind::ResultComputed { result });
        } else if let Some(flags) = slot.outcome.flags {
            self.common
                .emit(Stage::Execute, EventKind::FlagsComputed { flags });
        }
        let target = slot.outcome.next_pc;
        (target != slot.pc.wrapping_add(4) && !slot.stops()).then_some(target)
    }

    fn forward(&mut self, operand: Operand, from: Stage) {
        self.view().forwarded[operand as usize] = Some(from);
        self.common
            .emit(Stage::Execute, EventKind::Forwarded { operand, from });
    }

    /// Returns whether the instruction that leaves ends the program.
    fn latch_decode(&mut self) -> bool {
        if self.activity(Stage::Decode) != Activity::Active {
            return false;
        }
        let Some(mut slot) = self.decode.take() else {
            return false;
        };
        if slot.fault.is_none() {
            match Instruction::decode(slot.word) {
                Ok(instruction) => {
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
        match self.activity(Stage::Fetch) {
            Activity::Active => {}
            Activity::Stalled(StallCause::Memory) => {
                self.fetch_wait -= 1;
                return;
            }
            _ => return,
        }
        let address = self.fetch_pc;
        let fault = match self.common.ram.check(address) {
            Err(AccessError::Misaligned) => Some(Fault::FetchMisaligned { address }),
            Err(AccessError::OutOfRange) => Some(Fault::FetchOutOfRange { address }),
            Ok(()) => None,
        };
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
        match self.activity(Stage::Fetch) {
            Activity::Empty => {}
            // Nothing was being read, but its address is abandoned.
            Activity::Stalled(StallCause::Bus) => self.next_id = self.next_id.wrapping_add(1),
            _ => {
                self.mark(Stage::Fetch, Activity::Flushed);
                self.next_id = self.next_id.wrapping_add(1);
                count += 1;
            }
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

/// Stage of the youngest of the older instructions that produces a value.
fn newest(
    memory: Option<Slot>,
    writeback: Option<Slot>,
    produces: impl Fn(&Slot) -> bool,
) -> Option<Stage> {
    [(Stage::Memory, memory), (Stage::Writeback, writeback)]
        .into_iter()
        .find_map(|(stage, slot)| slot.filter(&produces).map(|_| stage))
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cpu::alu::AluOp;
    use crate::cpu::isa::Src;

    #[test]
    fn the_hash_covers_every_field_that_affects_execution() {
        let add = Instruction::Alu {
            op: AluOp::Add,
            rd: Reg::new(1).unwrap(),
            ra: Reg::new(2).unwrap(),
            src: Src::Imm(1),
        };
        let program = [add.encode().unwrap(); 8];
        let mut machine = Pipeline::new(Config::default(), true, &program).unwrap();
        for _ in 0..4 {
            machine.step_cycle();
        }
        let hash = machine.state_hash();
        let changes: [fn(&mut Pipeline); 16] = [
            |m| m.forwarding = false,
            |m| m.fetch_pc += 4,
            |m| m.commit_pc += 4,
            |m| m.ir ^= 1,
            |m| m.fetch_wait += 1,
            |m| m.memory_wait += 1,
            |m| m.decode = None,
            |m| m.decode.as_mut().unwrap().word ^= 1,
            |m| m.execute.as_mut().unwrap().pc += 4,
            |m| m.execute.as_mut().unwrap().operands[0] += 1,
            |m| m.execute.as_mut().unwrap().operands[1] += 1,
            |m| m.execute.as_mut().unwrap().flags.z = true,
            |m| m.memory.as_mut().unwrap().outcome.result += 1,
            |m| m.memory.as_mut().unwrap().outcome.flags = None,
            |m| m.writeback.as_mut().unwrap().instruction = None,
            |m| m.writeback.as_mut().unwrap().fault = Some(Fault::DataMisaligned { address: 1 }),
        ];
        for (index, change) in changes.iter().enumerate() {
            let mut other = machine.clone();
            change(&mut other);
            assert_ne!(other.state_hash(), hash, "change {index}");
        }
    }
}
