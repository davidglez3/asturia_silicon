//! What each instruction reads, computes and writes, independently of the
//! microarchitecture that executes it.

use super::alu::{self, AluOp, Flags, sign_extend};
use super::isa::{Instruction, JumpTarget, Reg, Src};
use crate::trace::{Component, Input};

/// Size of a memory access.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)]
pub enum Width {
    Byte,
    Half,
    Word,
}

impl Width {
    /// Number of bytes.
    pub const fn bytes(self) -> u32 {
        1 << self as u32
    }
}

/// Result of the Execute stage.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Outcome {
    /// ALU result, or address of a memory access.
    pub result: u32,
    /// New flags, if the instruction changes them.
    pub flags: Option<Flags>,
    /// Address of the instruction to execute next.
    pub next_pc: u32,
}

impl Instruction {
    /// Registers read, in the order expected by [`Instruction::execute`].
    pub fn sources(self) -> [Option<Reg>; 2] {
        let register = |src| match src {
            Src::Reg(reg) => Some(reg),
            Src::Imm(_) => None,
        };
        match self {
            Self::Nop
            | Self::Halt
            | Self::Rti
            | Self::Jmp(JumpTarget::Relative(_))
            | Self::Branch { .. } => [None, None],
            Self::Mov { src, .. } => [None, register(src)],
            Self::MovHi { rd, .. } => [Some(rd), None],
            Self::Load { base, .. } => [Some(base), None],
            Self::Store { rs, base, .. } => [Some(base), Some(rs)],
            Self::Alu { ra, src, .. } | Self::Cmp { ra, src } => [Some(ra), register(src)],
            Self::Not { ra, .. } => [Some(ra), None],
            Self::Jmp(JumpTarget::Register(reg)) => [None, Some(reg)],
        }
    }

    /// Register written, if any.
    pub fn destination(self) -> Option<Reg> {
        match self {
            Self::Mov { rd, .. }
            | Self::MovHi { rd, .. }
            | Self::Load { rd, .. }
            | Self::Alu { rd, .. }
            | Self::Not { rd, .. } => Some(rd),
            _ => None,
        }
    }

    /// Whether it depends on the flags.
    pub fn reads_flags(self) -> bool {
        matches!(self, Self::Branch { .. })
    }

    /// Whether it changes the flags.
    pub fn writes_flags(self) -> bool {
        matches!(
            self,
            Self::Alu { .. } | Self::Not { .. } | Self::Cmp { .. } | Self::Rti
        )
    }

    /// Whether it accesses data memory.
    pub fn accesses_memory(self) -> bool {
        matches!(self, Self::Load { .. } | Self::Store { .. })
    }

    /// What enters the ALU, given its register operands.
    pub(crate) fn inputs(self, a: Input, b: Input) -> [Input; 2] {
        let immediate = |value| Input::new(value, Component::Ir);
        let second = |src: Src, extend: fn(u16) -> u32| match src {
            Src::Reg(_) => b,
            Src::Imm(imm) => immediate(extend(imm)),
        };
        match self {
            Self::Mov { src, .. } => [Input::NONE, second(src, sign_extend)],
            Self::MovHi { imm, .. } => [a, immediate(u32::from(imm) << 16)],
            Self::Load { offset, .. } | Self::Store { offset, .. } => {
                [a, immediate(i32::from(offset) as u32)]
            }
            Self::Alu { op, src, .. } => {
                let b = match src {
                    Src::Reg(_) => b,
                    Src::Imm(imm) => immediate(op.extend(imm)),
                };
                [a, b]
            }
            Self::Cmp { src, .. } => [a, second(src, sign_extend)],
            Self::Not { .. } => [a, Input::NONE],
            _ => [Input::NONE; 2],
        }
    }

    /// Whether a jump is taken, and what it depends on. None if it is not one.
    pub(crate) fn decision(
        self,
        target: Input,
        flags: Flags,
        flags_input: Input,
    ) -> Option<(bool, [Input; 2])> {
        match self {
            Self::Jmp(JumpTarget::Relative(_)) => Some((true, [Input::NONE; 2])),
            Self::Jmp(JumpTarget::Register(_)) => Some((true, [Input::NONE, target])),
            Self::Branch { condition, .. } => {
                Some((flags.satisfies(condition), [flags_input, Input::NONE]))
            }
            _ => None,
        }
    }

    /// Computes the instruction located at `pc` with the values of its
    /// [`sources`](Instruction::sources).
    pub fn execute(self, pc: u32, [a, b]: [u32; 2], flags: Flags) -> Outcome {
        let next = pc.wrapping_add(4);
        let relative = |offset: i16| next.wrapping_add((i32::from(offset) * 4) as u32);
        let operand = |src: Src, extend: fn(u16) -> u32| match src {
            Src::Reg(_) => b,
            Src::Imm(imm) => extend(imm),
        };
        let mut outcome = Outcome {
            result: 0,
            flags: None,
            next_pc: next,
        };
        match self {
            Self::Nop => {}
            // What `RTI` restores is not an operand: the machine adds it.
            Self::Halt | Self::Rti => outcome.next_pc = pc,
            Self::Mov { src, .. } => outcome.result = operand(src, sign_extend),
            Self::MovHi { imm, .. } => outcome.result = u32::from(imm) << 16 | a & 0xFFFF,
            Self::Load { offset, .. } | Self::Store { offset, .. } => {
                outcome.result = a.wrapping_add_signed(offset.into());
            }
            Self::Alu { op, src, .. } => {
                let b = match src {
                    Src::Reg(_) => b,
                    Src::Imm(imm) => op.extend(imm),
                };
                let (result, flags) = op.compute(a, b);
                outcome.result = result;
                outcome.flags = Some(flags);
            }
            Self::Not { .. } => {
                let (result, flags) = alu::not(a);
                outcome.result = result;
                outcome.flags = Some(flags);
            }
            Self::Cmp { src, .. } => {
                let (_, flags) = AluOp::Sub.compute(a, operand(src, sign_extend));
                outcome.flags = Some(flags);
            }
            Self::Jmp(JumpTarget::Relative(offset)) => outcome.next_pc = relative(offset),
            Self::Jmp(JumpTarget::Register(_)) => outcome.next_pc = b,
            Self::Branch { condition, offset } => {
                if flags.satisfies(condition) {
                    outcome.next_pc = relative(offset);
                }
            }
        }
        outcome
    }
}
