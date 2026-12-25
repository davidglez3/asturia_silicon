//! What every processor model shares: architectural state, memory, bus, clock,
//! breakpoints and history.

use std::collections::BTreeSet;

use crate::access::Port;
use crate::bus::Bus;
use crate::cpu::alu::Flags;
use crate::cpu::operation::Isa;
use crate::devices::{Devices, Tick};
use crate::hash::{Fnv, flag_bits};
use crate::machine::{Config, ConfigError, MAX_RAM_SIZE, MAX_TRACE_CAPACITY};
use crate::machine::{MicroPhase, Stage, Status, StopReason};
use crate::memory::Ram;
use crate::memory::cache::Cache;
use crate::trace::{At, Event, EventKind, KINDS, Trace, TraceLevel};

/// State shared by every model. Read it through [`Computer`].
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Common {
    pub(crate) config: Config,
    program: Vec<u32>,
    /// Address of the first instruction.
    pub(crate) entry: u32,
    pub(crate) regs: [u32; 32],
    pub(crate) flags: Flags,
    pub(crate) ram: Ram,
    pub(crate) bus: Bus,
    /// Accesses of Fetch and of Memory.
    pub(crate) ports: [Port; 2],
    pub(crate) devices: Option<Devices>,
    /// Address and flags to restore after the interrupt being handled.
    pub(crate) interrupted: Option<(u32, Flags)>,
    pub(crate) status: Status,
    pub(crate) phase: MicroPhase,
    pub(crate) cycles: u64,
    pub(crate) retired: u64,
    breakpoints: BTreeSet<u32>,
    /// `run` already stopped at the instruction about to start.
    pub(crate) breakpoint_reported: bool,
    pub(crate) trace: Trace,
}

impl Common {
    pub(crate) fn new(config: Config) -> Result<Self, ConfigError> {
        if config.ram_size == 0
            || !config.ram_size.is_multiple_of(4)
            || config.ram_size > MAX_RAM_SIZE
        {
            return Err(ConfigError::InvalidRamSize);
        }
        for cache in config.caches.iter().flatten() {
            if !cache.is_valid() {
                return Err(ConfigError::InvalidCache);
            }
            if !config.ram_size.is_multiple_of(cache.line_bytes) {
                return Err(ConfigError::IncompleteLine);
            }
        }
        if config.trace_capacity > MAX_TRACE_CAPACITY {
            return Err(ConfigError::TraceTooLarge);
        }
        Ok(Self {
            config,
            program: Vec::new(),
            entry: 0,
            regs: [0; 32],
            flags: Flags::default(),
            ram: Ram::new(config.ram_size),
            bus: Bus::default(),
            ports: config.caches.map(|cache| Port {
                wait: config.wait_states,
                cache: cache.map(|shape| Box::new(Cache::new(shape))),
            }),
            devices: config.devices.then(Devices::default),
            interrupted: None,
            status: Status::Running,
            phase: MicroPhase::Drive,
            cycles: 0,
            retired: 0,
            breakpoints: BTreeSet::new(),
            breakpoint_reported: false,
            trace: Trace::new(config.trace_capacity),
        })
    }

    fn reset(&mut self) {
        self.regs = [0; 32];
        self.flags = Flags::default();
        self.ram.clear();
        for (address, word) in (0u32..).step_by(4).zip(&self.program) {
            self.ram
                .write(address, *word)
                .expect("program size was validated");
        }
        self.bus.release();
        self.ports = self.config.caches.map(|cache| Port {
            wait: self.config.wait_states,
            cache: cache.map(|shape| Box::new(Cache::new(shape))),
        });
        self.devices = self.config.devices.then(Devices::default);
        self.interrupted = None;
        self.status = Status::Running;
        self.phase = MicroPhase::Drive;
        self.cycles = 0;
        self.retired = 0;
        self.breakpoint_reported = false;
        self.trace.clear();
    }

    #[inline(always)]
    pub(crate) fn emit(&mut self, at: At, kind: EventKind) {
        self.trace.record(self.cycles, at, self.phase, kind);
    }

    /// The devices work at the end of every cycle in which the machine runs.
    pub(crate) fn tick(&mut self, stage: Stage) {
        if self.status != Status::Running {
            return;
        }
        let ticks = self.devices.as_mut().map(Devices::tick);
        for tick in ticks.into_iter().flatten().flatten() {
            self.report(stage, tick);
        }
    }

    fn report(&mut self, stage: Stage, tick: Tick) {
        let kind = match tick {
            Tick::Requested(source) => EventKind::InterruptRequested { source },
            Tick::Sent(byte) => EventKind::CharacterSent { byte },
        };
        self.emit(At::nobody(stage), kind);
    }

    pub(crate) fn sample_data(&self) -> u32 {
        self.bus
            .data()
            .value()
            .expect("exactly one component drives a valid access")
    }

    /// Configuration and registers.
    pub(crate) fn hash_head(&self, hash: &mut Fnv) {
        hash.word(self.config.isa as u32);
        hash.word(self.config.ram_size);
        hash.word(self.config.wait_states.into());
        for cache in self.config.caches {
            let shape = cache.map(|cache| [cache.bytes, cache.line_bytes, cache.ways]);
            for value in shape.unwrap_or_default() {
                hash.word(value);
            }
        }
        self.registers().iter().for_each(|reg| hash.word(*reg));
    }

    /// Those of the instruction set in use.
    fn registers(&self) -> &[u32] {
        &self.regs[..self.config.isa.register_count()]
    }

    pub(crate) fn hash_status(&self, hash: &mut Fnv) {
        hash.word(flag_bits(self.flags));
        hash.status(self.status);
    }

    /// Bus, counters and memory.
    pub(crate) fn hash_tail(&self, hash: &mut Fnv) {
        hash.bus(&self.bus);
        if self.config.isa != Isa::V1 {
            let (low, high) = self.bus.byte_enables().masks();
            hash.word(low);
            hash.word(high);
        }
        hash.bytes(&self.cycles.to_le_bytes());
        hash.bytes(&self.retired.to_le_bytes());
        hash.bytes(self.ram.bytes());
        for cache in self.ports.iter().filter_map(|port| port.cache.as_ref()) {
            cache.hash(|word| hash.word(word));
        }
        if let Some(devices) = &self.devices {
            devices.hash(|word| hash.word(word));
            hash.word(self.interrupted.is_some().into());
            let (pc, flags) = self.interrupted.unwrap_or_default();
            hash.word(pc);
            hash.word(flag_bits(flags));
        }
    }
}

/// A complete simulated computer, whatever its processor.
pub trait Computer {
    /// Shared state.
    fn common(&self) -> &Common;
    /// Shared state, for the provided methods.
    fn common_mut(&mut self) -> &mut Common;
    /// Stage to which the events of the devices are attributed.
    fn current_stage(&self) -> Stage;
    /// Returns the processor to its initial state.
    fn restart(&mut self);
    /// Executes the signals of one microphase.
    fn advance(&mut self, phase: MicroPhase);
    /// Program counter: the address used by the next fetch.
    fn pc(&self) -> u32;
    /// Address of the oldest instruction that has not finished.
    fn instruction_address(&self) -> u32;
    /// Whether the previous instruction finished in the last microphase.
    fn at_instruction_start(&self) -> bool;
    /// Canonical hash (64-bit FNV-1a) of the configuration that affects
    /// execution and of all the simulated state. It excludes history,
    /// breakpoints and the program kept for `reset`, and is the same on every platform.
    fn state_hash(&self) -> u64;

    /// Replaces the program, which starts at address 0, and resets. On error
    /// nothing changes.
    fn load_program(&mut self, program: &[u32]) -> Result<(), ConfigError> {
        self.load_image(program, 0)
    }

    /// Like [`Computer::load_program`], starting at another address.
    fn load_image(&mut self, program: &[u32], entry: u32) -> Result<(), ConfigError> {
        let common = self.common_mut();
        if program.len() > (common.config.ram_size / 4) as usize {
            return Err(ConfigError::ProgramTooLarge);
        }
        common.program = program.to_vec();
        common.entry = entry;
        self.reset();
        Ok(())
    }

    /// Returns to the initial state. Breakpoints are kept.
    fn reset(&mut self) {
        self.common_mut().reset();
        self.restart();
    }

    /// Advances one microphase. Does nothing unless the machine is running.
    fn step_phase(&mut self) {
        let common = self.common_mut();
        if common.status != Status::Running {
            return;
        }
        common.breakpoint_reported = false;
        let phase = common.phase;
        self.advance(phase);
        let common = self.common_mut();
        common.phase = match phase {
            MicroPhase::Drive => MicroPhase::Settle,
            MicroPhase::Settle => MicroPhase::Latch,
            MicroPhase::Latch => {
                common.cycles += 1;
                MicroPhase::Drive
            }
        };
    }

    /// Finishes the current cycle, or executes a whole one at a boundary.
    fn step_cycle(&mut self) {
        let start = self.cycles();
        while self.status() == Status::Running && self.cycles() == start {
            self.step_phase();
        }
    }

    /// Finishes the oldest instruction in progress.
    fn step_instruction(&mut self) {
        let start = self.retired();
        while self.status() == Status::Running && self.retired() == start {
            self.step_cycle();
        }
    }

    /// Executes up to `max_cycles`, stopping before any instruction that has a
    /// breakpoint. Each arrival is reported once: calling `run` again resumes.
    fn run(&mut self, max_cycles: u64) -> StopReason {
        let mut remaining = max_cycles;
        loop {
            match self.status() {
                Status::Halted => return StopReason::Halted,
                Status::Faulted(fault) => return StopReason::Faulted(fault),
                Status::Running => {}
            }
            // Checked before the limit, so a burst ending here still reports it.
            if !self.common().breakpoint_reported && self.at_breakpoint() {
                self.common_mut().breakpoint_reported = true;
                return StopReason::Breakpoint;
            }
            if remaining == 0 {
                return StopReason::CycleLimit;
            }
            self.step_cycle();
            remaining -= 1;
        }
    }

    /// Whether the next instruction has a breakpoint and is about to start.
    fn at_breakpoint(&self) -> bool {
        self.at_instruction_start()
            && self
                .common()
                .breakpoints
                .contains(&self.instruction_address())
    }

    /// Adds a breakpoint; returns whether it is new.
    fn set_breakpoint(&mut self, address: u32) -> bool {
        let is_next = address == self.instruction_address();
        let common = self.common_mut();
        let is_new = common.breakpoints.insert(address);
        if is_new && is_next {
            common.breakpoint_reported = false;
        }
        is_new
    }

    /// Removes a breakpoint; returns whether it existed.
    fn remove_breakpoint(&mut self, address: u32) -> bool {
        self.common_mut().breakpoints.remove(&address)
    }

    /// Breakpoint addresses, in ascending order.
    fn breakpoints(&self) -> Vec<u32> {
        self.common().breakpoints.iter().copied().collect()
    }

    /// General purpose registers.
    fn registers(&self) -> &[u32] {
        self.common().registers()
    }

    /// Condition flags.
    fn flags(&self) -> Flags {
        self.common().flags
    }

    /// Memory.
    fn ram(&self) -> &Ram {
        &self.common().ram
    }

    /// Bus, with the signals of the last microphase executed.
    fn bus(&self) -> &Bus {
        &self.common().bus
    }

    /// Cache of a stage, Fetch or Memory, if there is one.
    fn cache(&self, stage: Stage) -> Option<&Cache> {
        self.common().port(stage).cache.as_deref()
    }

    /// Devices, if they are connected.
    fn devices(&self) -> Option<&Devices> {
        self.common().devices.as_ref()
    }

    /// Address and flags to restore after the interrupt being handled.
    fn interrupted(&self) -> Option<(u32, Flags)> {
        self.common().interrupted
    }

    /// The console receives a character. The result only depends on the
    /// microphase in which it arrives.
    fn type_character(&mut self, byte: u8) {
        let stage = self.current_stage();
        let common = self.common_mut();
        if common.status != Status::Running {
            return;
        }
        let Some(devices) = &mut common.devices else {
            return;
        };
        let accepted = devices.can_receive();
        let tick = devices.receive(byte);
        let kind = EventKind::CharacterReceived { byte, accepted };
        common.emit(At::nobody(stage), kind);
        if let Some(tick) = tick {
            common.report(stage, tick);
        }
    }

    /// Execution status.
    fn status(&self) -> Status {
        self.common().status
    }

    /// Next microphase to execute.
    fn phase(&self) -> MicroPhase {
        self.common().phase
    }

    /// Completed cycles.
    fn cycles(&self) -> u64 {
        self.common().cycles
    }

    /// Completed instructions.
    fn retired(&self) -> u64 {
        self.common().retired
    }

    /// Configuration in use.
    fn config(&self) -> &Config {
        &self.common().config
    }

    /// How much is recorded.
    fn trace_level(&self) -> TraceLevel {
        self.common().trace.level()
    }

    /// Changes how much is recorded, at any moment. Execution is not affected.
    fn set_trace_level(&mut self, level: TraceLevel) {
        self.common_mut().trace.set_level(level);
    }

    /// Events of each kind since reset, by [`EventKind::code`], except those that
    /// happened with the level [`TraceLevel::Off`].
    fn event_counts(&self) -> &[u64; KINDS] {
        self.common().trace.counts()
    }

    /// Whether [`Computer::event_counts`] includes everything since reset.
    fn counts_everything(&self) -> bool {
        self.common().trace.is_complete()
    }

    /// The last `limit` events, oldest first.
    fn last_events(&self, limit: usize) -> Vec<Event> {
        let trace = &self.common().trace;
        let skip = trace.len().saturating_sub(limit);
        trace.events().skip(skip).copied().collect()
    }

    /// The whole event history, oldest first.
    fn events(&self) -> std::vec::IntoIter<Event> {
        self.last_events(usize::MAX).into_iter()
    }
}
