//! Canonical state hash, identical on every platform.

use crate::bus::{Bus, Driver};
use crate::cpu::alu::Flags;
use crate::cpu::exec::Outcome;
use crate::machine::{Fault, Status};

pub(crate) fn flag_bits(flags: Flags) -> u32 {
    u32::from(flags.z) << 3 | u32::from(flags.n) << 2 | u32::from(flags.c) << 1 | u32::from(flags.v)
}

/// 64-bit FNV-1a.
pub(crate) struct Fnv(u64);

impl Fnv {
    pub(crate) fn new() -> Self {
        Self(0xcbf2_9ce4_8422_2325)
    }

    pub(crate) fn bytes(&mut self, bytes: &[u8]) {
        for byte in bytes {
            self.0 = (self.0 ^ u64::from(*byte)).wrapping_mul(0x0000_0100_0000_01b3);
        }
    }

    pub(crate) fn word(&mut self, word: u32) {
        self.bytes(&word.to_le_bytes());
    }

    pub(crate) fn status(&mut self, status: Status) {
        let (code, detail) = match status {
            Status::Running => (0, 0),
            Status::Halted => (1, 0),
            Status::Faulted(Fault::FetchMisaligned { address }) => (2, address),
            Status::Faulted(Fault::FetchOutOfRange { address }) => (3, address),
            Status::Faulted(Fault::IllegalInstruction { word }) => (4, word),
            Status::Faulted(Fault::DataMisaligned { address }) => (5, address),
            Status::Faulted(Fault::DataOutOfRange { address }) => (6, address),
        };
        self.word(code);
        self.word(detail);
    }

    pub(crate) fn bus(&mut self, bus: &Bus) {
        let device = bus.data_from(Driver::Device);
        for lines in [
            bus.address(),
            bus.control(),
            bus.data_from(Driver::Cpu),
            // Only one of them answers.
            bus.data_from(Driver::Ram).resolve(device),
        ] {
            let (low, high) = lines.masks();
            self.word(low);
            self.word(high);
        }
    }

    pub(crate) fn outcome(&mut self, outcome: Outcome) {
        self.word(outcome.result);
        self.word(outcome.flags.map_or(u32::MAX, flag_bits));
        self.word(outcome.next_pc);
    }

    pub(crate) fn finish(self) -> u64 {
        self.0
    }
}
