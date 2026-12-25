//! How a processor stage reaches memory: cache, bus, RAM and devices. Every
//! processor model shares it. An access repeats the same three steps, one per
//! microphase, during as many cycles as it needs.

use crate::bus::{Driver, Lines};
use crate::computer::Common;
use crate::cpu::exec::{Outcome, Width};
use crate::cpu::operation::{Isa, Operation};
use crate::devices::Devices;
use crate::machine::{Fault, Stage};
use crate::memory::AccessError;
use crate::memory::cache::{Cache, Filled};
use crate::trace::{At, Component, EventKind, Operand};

/// A read or write requested by Fetch or Memory.
#[derive(Clone, Copy)]
pub(crate) struct Access {
    pub(crate) at: At,
    pub(crate) address: u32,
    pub(crate) width: Width,
    pub(crate) write: Option<Written>,
}

/// The value of a store.
#[derive(Clone, Copy)]
pub(crate) struct Written {
    pub(crate) value: u32,
    /// Where it was obtained.
    pub(crate) from: Component,
    /// The register, when it is read now.
    pub(crate) reg: Option<u8>,
}

impl Access {
    fn is_aligned(self) -> bool {
        self.address.is_multiple_of(self.width.bytes())
    }

    /// Address on the bus, which always carries whole words. An invalid one is
    /// shown as it is.
    fn word(self) -> u32 {
        if self.is_aligned() {
            self.address & !3
        } else {
            self.address
        }
    }

    /// Bytes of the word that take part.
    fn byte_mask(self) -> u32 {
        ((1 << self.width.bytes()) - 1) << (self.address & 3) & 0xF
    }
}

/// Progress of the accesses of one stage.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Port {
    /// Wait states left of the word on the bus.
    pub(crate) wait: u8,
    /// Apart, so that the rest of the state stays together.
    pub(crate) cache: Option<Box<Cache>>,
}

fn index(stage: Stage) -> usize {
    usize::from(stage != Stage::Fetch)
}

impl Common {
    #[inline]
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
        port.wait == self.config.wait_states
            && port.cache.as_ref().is_none_or(|cache| cache.is_idle())
    }

    pub(crate) fn check(&self, access: Access) -> Result<(), AccessError> {
        // A misaligned access keeps its address, which is not that of a word.
        match self.ram.check(access.word()) {
            Err(AccessError::OutOfRange)
                if access.at.stage != Stage::Fetch
                    && self.devices.is_some()
                    && Devices::answers(access.word()) =>
            {
                Ok(())
            }
            result => result,
        }
    }

    /// The cache that has to serve an access, if any.
    #[inline]
    fn cache_for(&self, access: Access) -> Option<&Cache> {
        let cache = self.port(access.at.stage).cache.as_deref()?;
        let cacheable = access.write.is_none() && self.ram.check(access.word()).is_ok();
        cacheable.then_some(cache)
    }

    /// Word of the cache that answers an access.
    #[inline]
    fn cached(&self, access: Access) -> Option<u32> {
        self.cache_for(access)?.get(access.word())
    }

    #[inline]
    pub(crate) fn needs_bus(&self, access: Access) -> bool {
        self.cached(access).is_none()
    }

    /// Whether the access finishes in this cycle.
    #[inline]
    pub(crate) fn finishes(&self, access: Access) -> bool {
        self.check(access).is_err()
            || match self.cache_for(access) {
                Some(cache) => cache.get(access.word()).is_some(),
                None => self.port(access.at.stage).wait == 0,
            }
    }

    /// Address on the bus: when a line is being brought, that of its next word.
    fn bus_address(&self, access: Access) -> u32 {
        self.cache_for(access)
            .map_or(access.word(), |cache| cache.missing(access.word()))
    }

    /// Drive. The bus must have been released before.
    pub(crate) fn drive_access(&mut self, access: Access) {
        let Access { at, write, .. } = access;
        let stage = at.stage;
        if !self.needs_bus(access) {
            return;
        }
        // Wait states hold the same request, so only the first cycle reports it.
        let first = self.port(stage).wait == self.config.wait_states;
        if self.cache_for(access).is_some()
            && let Some(cache) = &mut self.ports[index(stage)].cache
            && cache.miss()
        {
            let address = access.word();
            let set = cache.set(address);
            self.emit(at, EventKind::CacheMissed { address, set });
        }
        let address = self.bus_address(access);
        // A line is brought by whole words.
        let bytes = if self.cache_for(access).is_some() {
            0xF
        } else {
            access.byte_mask()
        };
        let Some(Written { value, from, reg }) = write else {
            self.bus.request_read(address);
            self.select_bytes(bytes);
            if first {
                self.emit(at, EventKind::ReadRequested { address });
            }
            return;
        };
        self.bus.request_write(address);
        self.select_bytes(bytes);
        if first {
            self.emit(at, EventKind::WriteRequested { address });
        }
        // An invalid access leaves the data lines floating.
        if self.check(access).is_ok() {
            let driver = Driver::Cpu;
            // Only the bytes that take part are driven.
            let lanes = (0..4).filter(|byte| bytes >> byte & 1 == 1);
            let mask = lanes.fold(0, |mask, byte| mask | 0xFF << (8 * byte));
            let data = value << (8 * (access.address & 3)) & mask;
            self.bus.drive_data(driver, Lines::driven_on(data, mask));
            if first {
                if let Some(reg) = reg {
                    let operand = Operand::B;
                    self.emit(
                        at,
                        EventKind::RegisterRead {
                            operand,
                            reg,
                            value,
                        },
                    );
                }
                self.emit(at, EventKind::DataDriven { driver, data, from });
            }
        }
    }

    /// Settle.
    pub(crate) fn settle_access(&mut self, access: Access) {
        // An invalid address selects no component: the data lines stay floating.
        if access.write.is_some()
            || self.check(access).is_err()
            || !self.needs_bus(access)
            || self.port(access.at.stage).wait > 0
        {
            return;
        }
        let address = self.bus_address(access);
        let (driver, data, from) = match (self.ram.read(address), &mut self.devices) {
            (Ok(data), _) => (Driver::Ram, data, Component::Ram),
            (Err(_), Some(devices)) => (Driver::Device, devices.offer(address), Component::Devices),
            (Err(_), None) => unreachable!("address was checked"),
        };
        self.bus.drive_data(driver, Lines::driven(data, 32));
        self.emit(access.at, EventKind::DataDriven { driver, data, from });
    }

    /// Latch. Returns the word when the access finishes.
    pub(crate) fn latch_access(&mut self, access: Access) -> Option<Result<u32, AccessError>> {
        let at = access.at;
        let stage = at.stage;
        let address = access.word();
        if let Err(error) = self.check(access) {
            return Some(Err(error));
        }
        let cacheable = self.cache_for(access).is_some();
        if cacheable
            && let Some(cache) = &mut self.ports[index(stage)].cache
            && let Some((word, hit)) = cache.serve(address)
        {
            if let Some((set, way)) = hit {
                self.emit(at, EventKind::CacheHit { address, set, way });
            }
            return Some(Ok(word));
        }
        if self.port(stage).wait > 0 {
            self.ports[index(stage)].wait -= 1;
            return None;
        }
        self.ports[index(stage)].wait = self.config.wait_states;
        if access.write.is_some() {
            self.commit_write(at, address);
            return Some(Ok(0));
        }
        let data = self.sample_data();
        if cacheable {
            self.receive_word(at, address, data);
            return None;
        }
        // The character is in the first byte.
        if self.ram.check(address).is_err()
            && access.byte_mask() & 1 == 1
            && let Some(devices) = &mut self.devices
        {
            devices.finish_read();
        }
        Some(Ok(data))
    }

    /// A word of a line has arrived.
    #[inline(never)]
    fn receive_word(&mut self, at: At, address: u32, data: u32) {
        let cache = self.ports[index(at.stage)].cache.as_mut();
        if let Some(filled) = cache.and_then(|cache| cache.receive(address, data)) {
            let Filled {
                address,
                set,
                way,
                evicted,
            } = filled;
            let kind = EventKind::LineFilled {
                address,
                set,
                way,
                evicted,
            };
            self.emit(at, kind);
        }
    }

    /// A load has finished with `value`.
    pub(crate) fn report_read(&mut self, access: Access, value: u32) {
        if !self.trace.is_on() {
            return;
        }
        let from = if self.cache_for(access).is_some() {
            Component::Cache
        } else if self.ram.check(access.word()).is_ok() {
            Component::Ram
        } else {
            Component::Devices
        };
        let kind = EventKind::MemoryRead {
            address: access.address,
            value,
            bytes: access.width.bytes() as u8,
            from,
        };
        self.emit(access.at, kind);
    }

    fn select_bytes(&mut self, mask: u32) {
        if self.config.isa != Isa::V1 {
            self.bus.select_bytes(mask);
        }
    }

    /// Stores the bytes that are on the bus.
    fn commit_write(&mut self, at: At, address: u32) {
        let (low, high) = self.bus.data().masks();
        if let Ok(old) = self.ram.read(address) {
            let new = old & !(low | high) | high;
            self.ram.write(address, new).expect("address was checked");
            self.emit(at, EventKind::MemoryWritten { address, old, new });
            for port in &mut self.ports {
                if let Some(cache) = &mut port.cache {
                    cache.update(address, new);
                }
            }
        } else if let Some(devices) = &mut self.devices {
            // They only have whole registers: what is not driven counts as 0.
            let value = high;
            devices.write(address, value, low | high);
            self.emit(at, EventKind::DeviceWritten { address, value });
        }
    }

    /// Decodes a word. `RTI` and `MRET` only exist while an interrupt is being
    /// handled.
    pub(crate) fn decode(&self, word: u32) -> Option<Operation> {
        let operation = self.config.isa.decode(word)?;
        (!operation.returns() || self.interrupted.is_some()).then_some(operation)
    }

    /// What an instruction computes, including the return, which restores the state
    /// saved by the interrupt.
    pub(crate) fn execute(
        &self,
        instruction: Operation,
        pc: u32,
        operands: [u32; 2],
        flags: crate::cpu::alu::Flags,
    ) -> Outcome {
        let mut outcome = instruction.execute(pc, operands, flags);
        if instruction.returns()
            && let Some((pc, flags)) = self.interrupted
        {
            outcome.next_pc = pc;
            outcome.flags = Some(flags);
        }
        outcome
    }

    /// RISC-V reports a misaligned destination in the jump itself. In ISA v1 it
    /// is the next fetch that fails.
    pub(crate) fn jump_fault(&self, outcome: Outcome) -> Option<Fault> {
        let address = outcome.next_pc;
        (self.config.isa == Isa::Rv32i && !address.is_multiple_of(4))
            .then_some(Fault::FetchMisaligned { address })
    }

    /// Between two instructions, when `next` is the address of the second one.
    /// Returns the address of the handler if an interrupt comes in between.
    pub(crate) fn next_instruction(
        &mut self,
        at: At,
        finished: Operation,
        next: u32,
    ) -> Option<u32> {
        if finished.returns() {
            self.interrupted = None;
            self.emit(at, EventKind::InterruptFinished { pc: next });
        }
        if self.interrupted.is_some() {
            return None;
        }
        let vector = self.devices.as_ref()?.interrupt()?;
        self.interrupted = Some((next, self.flags));
        self.emit(at, EventKind::InterruptTaken { pc: next, vector });
        Some(vector)
    }
}
