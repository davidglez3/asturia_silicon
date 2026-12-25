//! What the processors need to know of an instruction, whatever its set.

use std::fmt;

use super::alu::Flags;
use super::exec::{Outcome, Width};
use super::{isa, rv32};
use crate::hash::flag_bits;
use crate::trace::{Component, EventKind, Input};

/// Instruction set of a processor.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum Isa {
    /// The educational one, `ISA_V1.md`.
    #[default]
    V1,
    /// RISC-V, `RV32I.md`.
    Rv32i,
}

impl Isa {
    /// Number of registers.
    pub const fn register_count(self) -> usize {
        match self {
            Self::V1 => isa::REGISTER_COUNT,
            Self::Rv32i => 32,
        }
    }

    /// Decodes a word.
    pub fn decode(self, word: u32) -> Option<Operation> {
        match self {
            Self::V1 => isa::Instruction::decode(word).ok().map(Operation::V1),
            Self::Rv32i => rv32::Instruction::decode(word).map(Operation::Rv32i),
        }
    }
}

/// Access to data memory.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DataAccess {
    /// Bytes involved.
    pub width: Width,
    /// Whether it is a store.
    pub write: bool,
}

/// An instruction of any set.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)]
pub enum Operation {
    V1(isa::Instruction),
    Rv32i(rv32::Instruction),
}

impl From<isa::Instruction> for Operation {
    fn from(instruction: isa::Instruction) -> Self {
        Self::V1(instruction)
    }
}

impl From<rv32::Instruction> for Operation {
    fn from(instruction: rv32::Instruction) -> Self {
        Self::Rv32i(instruction)
    }
}

impl Operation {
    /// Its word, if it has one.
    pub fn encode(self) -> Option<u32> {
        match self {
            Self::V1(instruction) => instruction.encode().ok(),
            Self::Rv32i(instruction) => instruction.encode(),
        }
    }

    /// Numbers of the registers read, in the order expected by
    /// [`Operation::execute`].
    pub fn sources(self) -> [Option<u8>; 2] {
        match self {
            Self::V1(i) => i.sources().map(|reg| reg.map(|reg| reg.index() as u8)),
            Self::Rv32i(i) => i.sources().map(|reg| reg.map(rv32::Reg::index)),
        }
    }

    /// Number of the register written, if any.
    pub fn destination(self) -> Option<u8> {
        match self {
            Self::V1(i) => i.destination().map(|reg| reg.index() as u8),
            Self::Rv32i(i) => i.destination().map(rv32::Reg::index),
        }
    }

    /// Whether it depends on the flags.
    pub fn reads_flags(self) -> bool {
        matches!(self, Self::V1(i) if i.reads_flags())
    }

    /// Whether it changes the flags.
    pub fn writes_flags(self) -> bool {
        matches!(self, Self::V1(i) if i.writes_flags())
    }

    /// Its access to data memory, if any.
    pub fn data_access(self) -> Option<DataAccess> {
        let (width, write) = match self {
            Self::V1(isa::Instruction::Load { .. }) => (Width::Word, false),
            Self::V1(isa::Instruction::Store { .. }) => (Width::Word, true),
            Self::Rv32i(rv32::Instruction::Load { width, .. }) => (width, false),
            Self::Rv32i(rv32::Instruction::Store { width, .. }) => (width, true),
            _ => return None,
        };
        Some(DataAccess { width, write })
    }

    /// Whether it stops the machine.
    pub fn halts(self) -> bool {
        matches!(
            self,
            Self::V1(isa::Instruction::Halt)
                | Self::Rv32i(rv32::Instruction::Ecall | rv32::Instruction::Ebreak)
        )
    }

    /// Whether it returns from an interrupt.
    pub fn returns(self) -> bool {
        matches!(
            self,
            Self::V1(isa::Instruction::Rti) | Self::Rv32i(rv32::Instruction::Mret)
        )
    }

    /// Computes the instruction located at `pc`.
    pub fn execute(self, pc: u32, operands: [u32; 2], flags: Flags) -> Outcome {
        match self {
            Self::V1(instruction) => instruction.execute(pc, operands, flags),
            Self::Rv32i(instruction) => instruction.execute(pc, operands),
        }
    }

    /// What the ALU did, to report it. `from` says where each operand
    /// was obtained.
    pub(crate) fn work(
        self,
        pc: u32,
        operands: [u32; 2],
        from: [Component; 2],
        outcome: Outcome,
    ) -> Option<EventKind> {
        let [a, b] = [0, 1].map(|i| Input::new(operands[i], from[i]));
        let inputs = match self {
            Self::V1(instruction) => instruction.inputs(a, b),
            Self::Rv32i(instruction) => instruction.inputs(pc, a, b),
        };
        if self.destination().is_some() || self.data_access().is_some() {
            let result = outcome.result;
            return Some(EventKind::ResultComputed { result, inputs });
        }
        let flags = outcome.flags.filter(|_| !self.returns())?;
        Some(EventKind::FlagsComputed { flags, inputs })
    }

    /// How a jump was decided, to report it.
    pub(crate) fn branch(
        self,
        operands: [u32; 2],
        from: [Component; 2],
        (flags, flags_from): (Flags, Component),
        outcome: Outcome,
    ) -> Option<EventKind> {
        let [a, b] = [0, 1].map(|i| Input::new(operands[i], from[i]));
        let flags_input = Input::new(flag_bits(flags), flags_from);
        let (taken, inputs) = match self {
            Self::V1(instruction) => instruction.decision(b, flags, flags_input)?,
            Self::Rv32i(instruction) => instruction.decision(a, b)?,
        };
        let next = outcome.next_pc;
        Some(EventKind::BranchResolved {
            taken,
            next,
            inputs,
        })
    }

    /// What a load at `address` obtains from the word that contains it.
    pub fn loaded(self, address: u32, word: u32) -> u32 {
        let Self::Rv32i(rv32::Instruction::Load { width, signed, .. }) = self else {
            return word;
        };
        let value = word >> (8 * (address & 3));
        match (width, signed) {
            (Width::Byte, true) => value as i8 as u32,
            (Width::Byte, false) => value & 0xFF,
            (Width::Half, true) => value as i16 as u32,
            (Width::Half, false) => value & 0xFFFF,
            (Width::Word, _) => value,
        }
    }
}

impl fmt::Display for Operation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::V1(instruction) => instruction.fmt(f),
            Self::Rv32i(instruction) => instruction.fmt(f),
        }
    }
}
