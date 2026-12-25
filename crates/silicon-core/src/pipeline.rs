//! Five-stage pipeline (`docs/architecture/PIPELINE.md`).
//!
//! It executes the same ISA with the same memory and bus as [`Machine`]
//! (crate::Machine), and ends in the same architectural state.
//!
//! Instructions finish in order in Writeback, where registers and flags are
//! written and faults take effect. A store writes in Memory, when every older
//! instruction is known to be free of faults.

use crate::access::{Access, Written};
use crate::bus::Bus;
use crate::computer::{Common, Computer};
use crate::cpu::alu::Flags;
use crate::cpu::exec::Outcome;
use crate::cpu::exec::Width;
use crate::cpu::operation::{DataAccess, Operation};
use crate::hash::{Fnv, flag_bits};
use crate::machine::{Config, ConfigError, Fault, MicroPhase, Stage, Status};
use crate::memory::AccessError;
use crate::trace::{At, Component, Dependency, EventKind, Operand, StallCause};

/// Cycles kept by [`Pipeline::history`].
pub const HISTORY: usize = 16;

/// An instruction inside the pipeline.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Slot {
    id: u32,
    pc: u32,
    word: u32,
    /// Known when it leaves Decode.
    instruction: Option<Operation>,
    operands: [u32; 2],
    flags: Flags,
    outcome: Outcome,
    fault: Option<Fault>,
    /// Which operands were forwarded. It only explains, so it is not hashed.
    forwarded: [bool; 3],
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
            forwarded: [false; 3],
        }
    }

    fn at(&self, stage: Stage) -> At {
        At {
            stage,
            instruction: self.id,
            pc: self.pc,
        }
    }

    /// Where each operand was obtained.
    fn origins(&self) -> [Component; 3] {
        let registers = [Component::Registers, Component::Registers, Component::Flags];
        std::array::from_fn(|i| {
            if self.forwarded[i] {
                Component::Latch
            } else {
                registers[i]
            }
        })
    }

    /// Nothing may execute after it.
    fn stops(&self) -> bool {
        self.fault.is_some() || self.instruction.is_some_and(Operation::halts)
    }

    fn data_access(&self) -> Option<DataAccess> {
        self.instruction
            .filter(|_| self.fault.is_none())?
            .data_access()
    }

    fn is_load(&self) -> bool {
        let access = self.instruction.and_then(Operation::data_access);
        access.is_some_and(|access| !access.write)
    }

    fn writes(&self, reg: u8) -> bool {
        self.instruction.and_then(Operation::destination) == Some(reg)
    }

    fn writes_flags(&self) -> bool {
        self.instruction.is_some_and(Operation::writes_flags)
    }

    /// What `consumer` uses of what this instruction produces, if anything.
    fn feeds(&self, consumer: Operation) -> Option<Dependency> {
        let mut sources = consumer.sources().into_iter().flatten();
        let register = sources.find(|reg| self.writes(*reg));
        (register.is_some() || self.writes_flags() && consumer.reads_flags()).then_some(
            Dependency {
                instruction: self.id,
                register,
            },
        )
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

    /// Whether values reach the next instructions before being written.
    pub fn forwarding(&self) -> bool {
        self.forwarding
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

    /// The instruction that a stage held at the start of the cycle.
    fn at(&self, stage: Stage) -> At {
        let view = self.history[self.common.cycles as usize % HISTORY].stages[stage as usize];
        if view.activity == Activity::Empty {
            return At::nobody(stage);
        }
        At {
            stage,
            instruction: view.id,
            pc: view.pc,
        }
    }

    fn stall(&mut self, stage: Stage, cause: StallCause, on: Option<Dependency>) {
        self.mark(stage, Activity::Stalled(cause));
        self.common
            .emit(self.at(stage), EventKind::Stalled { cause, on });
    }

    /// An instruction that ends the program is on its way to Writeback.
    fn draining(&self) -> bool {
        [self.decode, self.execute, self.memory, self.writeback]
            .iter()
            .flatten()
            .any(Slot::stops)
    }

    /// Access of Memory, if its instruction makes one.
    fn data_access(&self) -> Option<Access> {
        let slot = self.memory?;
        let data = slot.data_access()?;
        Some(Access {
            at: slot.at(Stage::Memory),
            address: slot.outcome.result,
            width: data.width,
            write: data.write.then(|| Written {
                value: slot.operands[1],
                from: slot.origins()[1],
                reg: None,
            }),
        })
    }

    /// Access of Fetch, unless there is nothing else to execute.
    fn fetch_access(&self) -> Option<Access> {
        (!self.draining()).then_some(Access {
            at: At {
                stage: Stage::Fetch,
                instruction: self.next_id,
                pc: self.fetch_pc,
            },
            address: self.fetch_pc,
            width: Width::Word,
            write: None,
        })
    }

    /// Memory has priority to use the bus.
    fn conflict(&self, fetch: Access) -> bool {
        let uses_bus = |access: Access| self.common.needs_bus(access);
        self.data_access().is_some_and(uses_bus) && uses_bus(fetch)
    }

    fn drive(&mut self) {
        self.at_start = false;
        let view = |slot: Option<Slot>| {
            slot.map_or_else(StageView::default, |slot| StageView {
                id: slot.id,
                pc: slot.pc,
                word: slot.word,
                activity: Activity::Active,
            })
        };
        let fetch = self.fetch_access();
        let fetching = fetch.map(|access| Slot::new(self.next_id, access.address, 0, None));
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
        let conflict = fetch.is_some_and(|access| self.conflict(access));
        if let Some(access) = self.data_access() {
            self.common.drive_access(access);
        }
        if conflict {
            // A read in progress starts again.
            self.common.interrupt_word(Stage::Fetch);
        } else if let Some(access) = fetch {
            self.common.drive_access(access);
        }
        if !was_idle && self.common.bus == Bus::default() {
            self.common
                .emit(At::nobody(Stage::Fetch), EventKind::BusReleased);
        }
        self.plan(fetch, conflict);
    }

    /// Decides which stages cannot advance and which values are forwarded. It
    /// only depends on what each stage holds, so it is known from the start of
    /// the cycle. Discarding instructions is only known at the end.
    fn plan(&mut self, fetch: Option<Access>, conflict: bool) {
        let memory_waits = self
            .data_access()
            .is_some_and(|access| !self.common.finishes(access));
        if memory_waits {
            self.stall(Stage::Memory, StallCause::Memory, None);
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
            } else if let Some(on) = self.lacks_operands(slot, memory_waits) {
                decode_held = true;
                self.stall(Stage::Decode, StallCause::Data, Some(on));
            }
        }
        let Some(fetch) = fetch else {
            return;
        };
        if conflict {
            self.stall(Stage::Fetch, StallCause::Bus, None);
        } else if !self.common.finishes(fetch) {
            self.stall(Stage::Fetch, StallCause::Memory, None);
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
        let result = |producer: &Slot| producer.outcome.result;
        let flags = |producer: &Slot| flag_bits(producer.outcome.flags.unwrap_or_default());
        let at = slot.at(Stage::Execute);
        for (operand, source) in [Operand::A, Operand::B]
            .into_iter()
            .zip(instruction.sources())
        {
            if let Some(reg) = source
                && let Some(from) =
                    newest(memory, writeback, |producer| producer.writes(reg), result)
            {
                self.forward(at, operand, from);
            }
        }
        if instruction.reads_flags()
            && let Some(from) = newest(memory, writeback, Slot::writes_flags, flags)
        {
            self.forward(at, Operand::Flags, from);
        }
    }

    /// What the instruction in Decode has to wait for, if anything.
    fn lacks_operands(&self, slot: Slot, memory_waits: bool) -> Option<Dependency> {
        let decoded = self.common.config.isa.decode(slot.word);
        let (Some(instruction), None) = (decoded, slot.fault) else {
            return None;
        };
        let feeds = |producer: Slot| producer.feeds(instruction);
        if self.forwarding {
            // The value is ready in Memory, except the one of a LOAD, which
            // may spend several cycles there.
            let late = |producer: Slot| feeds(producer).filter(|_| producer.is_load());
            let in_memory = self.memory.filter(|_| memory_waits);
            self.execute
                .and_then(late)
                .or_else(|| in_memory.and_then(late))
        } else {
            // It has to reach Writeback, which writes before Decode reads.
            self.execute
                .and_then(feeds)
                .or_else(|| self.memory.and_then(feeds))
        }
    }

    fn settle(&mut self) {
        if let Some(access) = self.data_access() {
            self.common.settle_access(access);
        }
        if let Some(access) = self.fetch_access()
            && !self.conflict(access)
        {
            self.common.settle_access(access);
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
            let interrupted = self.retire(slot);
            if interrupted || self.common.status != Status::Running {
                return;
            }
        }
        if !self.latch_memory() {
            return;
        }
        if let Some(target) = self.latch_execute(in_memory, in_writeback) {
            self.flush(Stage::Decode, target, Stage::Execute);
        } else if self.latch_decode() {
            // Whatever was being fetched is not part of the program.
            self.flush(Stage::Fetch, self.fetch_pc, Stage::Decode);
        } else {
            self.latch_fetch();
        }
    }

    /// Writes the results of the oldest instruction and finishes it. Returns
    /// whether an interrupt discards the rest.
    fn retire(&mut self, slot: Slot) -> bool {
        self.at_start = true;
        let at = slot.at(Stage::Writeback);
        self.commit_pc = slot.outcome.next_pc;
        if slot.stops() {
            self.commit_pc = slot.pc;
            self.move_pc(at, slot.pc);
            if let Some(fault) = slot.fault {
                self.common.status = Status::Faulted(fault);
                self.common.emit(at, EventKind::Faulted(fault));
            } else {
                self.common.retired += 1;
                self.common.status = Status::Halted;
                self.common.emit(at, EventKind::Halted);
            }
            return false;
        }
        if let Some(reg) = slot.instruction.and_then(Operation::destination) {
            let new = slot.outcome.result;
            let old = std::mem::replace(&mut self.common.regs[usize::from(reg)], new);
            self.common
                .emit(at, EventKind::RegisterWritten { reg, old, new });
        }
        if let Some(new) = slot.outcome.flags {
            let old = std::mem::replace(&mut self.common.flags, new);
            let restored = slot.instruction.is_some_and(Operation::returns);
            self.common
                .emit(at, EventKind::FlagsWritten { old, new, restored });
        }
        self.common.retired += 1;
        let instruction = slot.instruction.expect("it did not fail");
        let next = slot.outcome.next_pc;
        let following = self.common.next_instruction(at, instruction, next);
        self.commit_pc = following.unwrap_or(next);
        let taken = following.is_some();
        if taken {
            self.flush(Stage::Memory, self.commit_pc, Stage::Writeback);
        }
        taken
    }

    /// Returns false if the younger instructions were discarded.
    fn latch_memory(&mut self) -> bool {
        let access = self.data_access();
        let Some(mut slot) = self.memory.take() else {
            return true;
        };
        let Some(access) = access else {
            self.writeback = Some(slot);
            return true;
        };
        let address = access.address;
        let Some(result) = self.common.latch_access(access) else {
            self.memory = Some(slot);
            return true;
        };
        let refetch = match result {
            Err(error) => {
                slot.fault = Some(match error {
                    AccessError::Misaligned => Fault::DataMisaligned { address },
                    AccessError::OutOfRange => Fault::DataOutOfRange { address },
                });
                true
            }
            Ok(data) if slot.is_load() => {
                let instruction = slot.instruction.expect("it accessed memory");
                slot.outcome.result = instruction.loaded(address, data);
                self.common.report_read(access, slot.outcome.result);
                false
            }
            // The program changed an instruction that was already fetched.
            Ok(_) => [self.decode, self.execute]
                .iter()
                .flatten()
                .any(|younger| younger.pc == address & !3),
        };
        self.writeback = Some(slot);
        if refetch {
            self.flush(Stage::Execute, slot.outcome.next_pc, Stage::Memory);
        }
        !refetch
    }

    /// Returns the destination if fetching has to continue somewhere else.
    fn latch_execute(&mut self, memory: Option<Slot>, writeback: Option<Slot>) -> Option<u32> {
        let mut slot = self.execute.take()?;
        // An instruction held here also has to capture the values that go by.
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
        for (held, producer) in slot.forwarded.iter_mut().zip([a, b, flags]) {
            *held |= producer.is_some();
        }
        if self.activity(Stage::Execute) != Activity::Active {
            self.execute = Some(slot);
            return None;
        }
        let (Some(instruction), None) = (slot.instruction, slot.fault) else {
            self.memory = Some(slot);
            return None;
        };
        slot.outcome = self
            .common
            .execute(instruction, slot.pc, slot.operands, slot.flags);
        slot.fault = self.common.jump_fault(slot.outcome);
        self.memory = Some(slot);
        if slot.stops() {
            // Whatever follows is not part of the program.
            return slot.fault.map(|_| self.fetch_pc);
        }
        if self.common.trace.is_on() {
            self.report_execute(slot, instruction);
        }
        let target = slot.outcome.next_pc;
        // What follows an `RTI` was fetched while handling the interrupt.
        let jumps = target != slot.pc.wrapping_add(4) || instruction.returns();
        jumps.then_some(target)
    }

    fn report_execute(&mut self, slot: Slot, instruction: Operation) {
        let at = slot.at(Stage::Execute);
        let [a, b, flags] = slot.origins();
        let flags = (slot.flags, flags);
        if let Some(kind) = instruction.work(slot.pc, slot.operands, [a, b], slot.outcome) {
            self.common.emit(at, kind);
        }
        if let Some(kind) = instruction.branch(slot.operands, [a, b], flags, slot.outcome) {
            self.common.emit(at, kind);
        }
    }

    fn report_decode(&mut self, slot: Slot, instruction: Operation) {
        let at = slot.at(Stage::Decode);
        self.common
            .emit(at, EventKind::InstructionDecoded { instruction });
        let sources = instruction.sources();
        for (index, operand) in [Operand::A, Operand::B].into_iter().enumerate() {
            if let Some(reg) = sources[index] {
                let value = slot.operands[index];
                let kind = EventKind::RegisterRead {
                    operand,
                    reg,
                    value,
                };
                self.common.emit(at, kind);
            }
        }
    }

    fn forward(&mut self, at: At, operand: Operand, (from, producer, value): Source) {
        self.view().forwarded[operand as usize] = Some(from);
        let kind = EventKind::Forwarded {
            operand,
            from,
            value,
            producer,
        };
        self.common.emit(at, kind);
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
            match self.common.decode(slot.word) {
                Some(instruction) => {
                    slot.instruction = Some(instruction);
                    slot.operands = instruction
                        .sources()
                        .map(|source| source.map_or(0, |reg| self.common.regs[usize::from(reg)]));
                    slot.flags = self.common.flags;
                    if self.common.trace.is_on() {
                        self.report_decode(slot, instruction);
                    }
                }
                None => slot.fault = Some(Fault::IllegalInstruction { word: slot.word }),
            }
        }
        self.execute = Some(slot);
        slot.stops()
    }

    fn latch_fetch(&mut self) {
        if !matches!(
            self.activity(Stage::Fetch),
            Activity::Active | Activity::Stalled(StallCause::Memory)
        ) {
            return;
        }
        let address = self.fetch_pc;
        let access = self.fetch_access().expect("Fetch was working");
        let Some(result) = self.common.latch_access(access) else {
            return;
        };
        let fault = match result {
            Err(AccessError::Misaligned) => Some(Fault::FetchMisaligned { address }),
            Err(AccessError::OutOfRange) => Some(Fault::FetchOutOfRange { address }),
            Ok(_) => None,
        };
        let word = result.unwrap_or(0);
        if fault.is_none() {
            self.ir = word;
            self.view().stages[Stage::Fetch as usize].word = word;
            self.common
                .emit(access.at, EventKind::InstructionFetched { word });
            self.move_pc(access.at, address.wrapping_add(4));
        }
        self.decode = Some(Slot::new(self.next_id, address, word, fault));
        self.next_id = self.next_id.wrapping_add(1);
    }

    fn move_pc(&mut self, at: At, new: u32) {
        let old = std::mem::replace(&mut self.fetch_pc, new);
        if old != new {
            self.common.emit(at, EventKind::PcWritten { old, new });
        }
    }

    /// Discards the instructions from Fetch to `last` and continues at `target`,
    /// because of the instruction in `cause`.
    fn flush(&mut self, last: Stage, target: u32, cause: Stage) {
        let at = self.at(cause);
        // From the oldest to the youngest.
        let mut discarded = [None; 4];
        if last == Stage::Memory {
            self.common.abandon(Stage::Memory);
            discarded[0] = self.memory.take().map(|slot| (Stage::Memory, slot.id));
        }
        if last as usize >= Stage::Execute as usize {
            discarded[1] = self.execute.take().map(|slot| (Stage::Execute, slot.id));
        }
        if last as usize >= Stage::Decode as usize {
            discarded[2] = self.decode.take().map(|slot| (Stage::Decode, slot.id));
        }
        let fetching = self.activity(Stage::Fetch);
        if fetching != Activity::Empty {
            // While waiting for the bus nothing was being read, but its address
            // is abandoned.
            if fetching != Activity::Stalled(StallCause::Bus) {
                discarded[3] = Some((Stage::Fetch, self.next_id));
            }
            self.next_id = self.next_id.wrapping_add(1);
        }
        self.common.abandon(Stage::Fetch);
        // Those discarded before leave holes in the numbers.
        let mut run: Option<(u32, u32)> = None;
        for (stage, id) in discarded.into_iter().flatten() {
            self.mark(stage, Activity::Flushed);
            self.stats.flushed += 1;
            run = match run {
                Some((oldest, count)) if oldest.wrapping_add(count) == id => {
                    Some((oldest, count + 1))
                }
                previous => {
                    self.report_flushed(at, previous);
                    Some((id, 1))
                }
            };
        }
        self.report_flushed(at, run);
        self.move_pc(at, target);
    }

    fn report_flushed(&mut self, at: At, run: Option<(u32, u32)>) {
        if let Some((oldest, count)) = run {
            self.common.emit(at, EventKind::Flushed { count, oldest });
        }
    }
}

/// Stage and number of the instruction that produced a value, and the value.
type Source = (Stage, u32, u32);

/// The youngest of the older instructions that produces a value.
fn newest(
    memory: Option<Slot>,
    writeback: Option<Slot>,
    produces: impl Fn(&Slot) -> bool,
    value: impl Fn(&Slot) -> u32,
) -> Option<Source> {
    [(Stage::Memory, memory), (Stage::Writeback, writeback)]
        .into_iter()
        .find_map(|(stage, slot)| {
            slot.filter(&produces)
                .map(|slot| (stage, slot.id, value(&slot)))
        })
}

impl Computer for Pipeline {
    fn common(&self) -> &Common {
        &self.common
    }

    fn common_mut(&mut self) -> &mut Common {
        &mut self.common
    }

    fn current_stage(&self) -> Stage {
        Stage::Fetch
    }

    fn restart(&mut self) {
        self.fetch_pc = self.common.entry;
        self.commit_pc = self.common.entry;
        self.at_start = true;
        self.next_id = 0;
        self.ir = 0;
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
            MicroPhase::Latch => {
                self.latch();
                self.common.tick(Stage::Fetch);
            }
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
        hash.word(self.common.port(Stage::Fetch).wait.into());
        hash.word(self.common.port(Stage::Memory).wait.into());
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
    use crate::cpu::isa::{Instruction, Reg, Src};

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
            |m| m.common.ports[0].wait += 1,
            |m| m.common.ports[1].wait += 1,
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
