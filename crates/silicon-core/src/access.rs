//! How a processor stage reaches memory: cache, bus, RAM and devices. Every
//! processor model shares it. An access repeats the same three steps, one per
//! microphase, during as many cycles as it needs.

use crate::bus::{Driver, Lines};
use crate::computer::Common;
use crate::cpu::exec::Outcome;
use crate::cpu::isa::Instruction;
use crate::devices::Devices;
use crate::machine::Stage;
use crate::memory::AccessError;
use crate::memory::cache::Cache;
use crate::trace::EventKind;

/// A read or write requested by Fetch or Memory.
#[derive(Clone, Copy)]
pub(crate) struct Access {
    pub(crate) stage: Stage,
    pub(crate) address: u32,
    pub(crate) write: Option<u32>,
}

/// Progress of the accesses of one stage.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Port {
    /// Wait states left of the word on the bus.
    pub(crate) wait: u8,
    pub(crate) cache: Option<Cache>,
}

fn index(stage: Stage) -> usize {
    usize::from(stage != Stage::Fetch)
}

impl Common {
    pub(crate) fn port(&self, stage: Stage) -> &Port {
        &self.ports[index(stage)]
    }

    /// Forgets the access in progress of a stage.
    pub(crate) fn abandon(&mut self, stage: Stage) {
        let port = &mut self.ports[index(stage)];
        port.wait = self.config.wait_states;
        if let Some(cache) = &mut port.cache {
            cache.abandon();
        }
    }

    /// Another stage took the bus: the current word starts again.
    pub(crate) fn interrupt_word(&mut self, stage: Stage) {
        self.ports[index(stage)].wait = self.config.wait_states;
    }

    /// Whether a stage has not started any access.
    pub(crate) fn is_idle(&self, stage: Stage) -> bool {
        let port = self.port(stage);
        port.wait == self.config.wait_states && port.cache.as_ref().is_none_or(Cache::is_idle)
    }

    pub(crate) fn check(&self, access: Access) -> Result<(), AccessError> {
        match self.ram.check(access.address) {
            Err(AccessError::OutOfRange)
                if access.stage != Stage::Fetch
                    && self.devices.is_some()
                    && Devices::answers(access.address) =>
            {
                Ok(())
            }
            result => result,
        }
    }

    /// The cache that has to serve an access, if any.
    fn cache_for(&self, access: Access) -> Option<&Cache> {
        let cacheable = access.write.is_none() && self.ram.check(access.address).is_ok();
        self.port(access.stage).cache.as_ref().filter(|_| cacheable)
    }

    /// Word of the cache that answers an access.
    fn cached(&self, access: Access) -> Option<u32> {
        self.cache_for(access)?.get(access.address)
    }

    pub(crate) fn needs_bus(&self, access: Access) -> bool {
        self.cached(access).is_none()
    }

    /// Whether the access finishes in this cycle.
    pub(crate) fn finishes(&self, access: Access) -> bool {
        self.check(access).is_err()
            || match self.cache_for(access) {
                Some(cache) => cache.get(access.address).is_some(),
                None => self.port(access.stage).wait == 0,
            }
    }

    /// Address on the bus: when a line is being brought, that of its next word.
    fn bus_address(&self, access: Access) -> u32 {
        self.cache_for(access)
            .map_or(access.address, |cache| cache.missing(access.address))
    }

    /// Drive. The bus must have been released before.
    pub(crate) fn drive_access(&mut self, access: Access) {
        let Access { stage, write, .. } = access;
        if !self.needs_bus(access) {
            return;
        }
        // Wait states hold the same request, so only the first cycle reports it.
        let first = self.port(stage).wait == self.config.wait_states;
        if self.cache_for(access).is_some()
            && let Some(cache) = &mut self.ports[index(stage)].cache
            && cache.miss()
        {
            let address = access.address;
            self.emit(stage, EventKind::CacheMissed { address });
        }
        let address = self.bus_address(access);
        let Some(data) = write else {
            self.bus.request_read(address);
            if first {
                self.emit(stage, EventKind::ReadRequested { address });
            }
            return;
        };
        self.bus.request_write(address);
        if first {
            self.emit(stage, EventKind::WriteRequested { address });
        }
        // An invalid access leaves the data lines floating.
        if self.check(access).is_ok() {
            let driver = Driver::Cpu;
            self.bus.drive_data(driver, Lines::driven(data, 32));
            if first {
                self.emit(stage, EventKind::DataDriven { driver, data });
            }
        }
    }

    /// Settle.
    pub(crate) fn settle_access(&mut self, access: Access) {
        // An invalid address selects no component: the data lines stay floating.
        if access.write.is_some()
            || self.check(access).is_err()
            || !self.needs_bus(access)
            || self.port(access.stage).wait > 0
        {
            return;
        }
        let address = self.bus_address(access);
        let (driver, data) = match (self.ram.read(address), &self.devices) {
            (Ok(data), _) => (Driver::Ram, data),
            (Err(_), Some(devices)) => (Driver::Device, devices.peek(address)),
            (Err(_), None) => unreachable!("address was checked"),
        };
        self.bus.drive_data(driver, Lines::driven(data, 32));
        self.emit(access.stage, EventKind::DataDriven { driver, data });
    }

    /// Latch. Returns the word when the access finishes.
    pub(crate) fn latch_access(&mut self, access: Access) -> Option<Result<u32, AccessError>> {
        let Access { stage, address, .. } = access;
        if let Err(error) = self.check(access) {
            return Some(Err(error));
        }
        if let Some(word) = self.cached(access) {
            let cache = self.ports[index(stage)].cache.as_mut();
            if cache.is_some_and(Cache::finish) {
                self.emit(stage, EventKind::CacheHit { address });
            }
            return Some(Ok(word));
        }
        if self.port(stage).wait > 0 {
            self.ports[index(stage)].wait -= 1;
            return None;
        }
        self.ports[index(stage)].wait = self.config.wait_states;
        let data = self.sample_data();
        if self.cache_for(access).is_some() {
            let cache = self.ports[index(stage)].cache.as_mut();
            if let Some(address) = cache.and_then(|cache| cache.receive(address, data)) {
                self.emit(stage, EventKind::LineFilled { address });
            }
            return None;
        }
        if access.write.is_some() {
            self.commit_write(stage, address, data);
        } else if self.ram.check(address).is_err()
            && let Some(devices) = &mut self.devices
        {
            devices.finish_read(address);
        }
        Some(Ok(data))
    }

    fn commit_write(&mut self, stage: Stage, address: u32, new: u32) {
        if let Ok(old) = self.ram.read(address) {
            self.ram.write(address, new).expect("address was checked");
            self.emit(stage, EventKind::MemoryWritten { address, old, new });
            for port in &mut self.ports {
                if let Some(cache) = &mut port.cache {
                    cache.update(address, new);
                }
            }
        } else if let Some(devices) = &mut self.devices {
            devices.write(address, new);
            let value = new;
            self.emit(stage, EventKind::DeviceWritten { address, value });
        }
    }

    /// Decodes a word. `RTI` only exists while an interrupt is being handled.
    pub(crate) fn decode(&self, word: u32) -> Option<Instruction> {
        Instruction::decode(word)
            .ok()
            .filter(|instruction| *instruction != Instruction::Rti || self.interrupted.is_some())
    }

    /// What an instruction computes, including `RTI`, which restores the state
    /// saved by the interrupt.
    pub(crate) fn execute(
        &self,
        instruction: Instruction,
        pc: u32,
        operands: [u32; 2],
        flags: crate::cpu::alu::Flags,
    ) -> Outcome {
        let mut outcome = instruction.execute(pc, operands, flags);
        if instruction == Instruction::Rti
            && let Some((pc, flags)) = self.interrupted
        {
            outcome.next_pc = pc;
            outcome.flags = Some(flags);
        }
        outcome
    }

    /// Between two instructions, when `next` is the address of the second one.
    /// Returns the address of the handler if an interrupt comes in between.
    pub(crate) fn next_instruction(
        &mut self,
        stage: Stage,
        finished: Instruction,
        next: u32,
    ) -> Option<u32> {
        if finished == Instruction::Rti {
            self.interrupted = None;
            self.emit(stage, EventKind::InterruptFinished { pc: next });
        }
        if self.interrupted.is_some() {
            return None;
        }
        let vector = self.devices.as_ref()?.interrupt()?;
        self.interrupted = Some((next, self.flags));
        self.emit(stage, EventKind::InterruptTaken { pc: next, vector });
        Some(vector)
    }
}
