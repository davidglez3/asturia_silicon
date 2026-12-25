//! RV32I base integer instruction set (`docs/architecture/RV32I.md`).
//!
//! `MRET` is not part of RV32I. It is accepted because the interrupts of this
//! computer need a way to return.

use std::fmt;

use super::exec::{Outcome, Width};
use crate::trace::{Component, Input};

/// A register, `x0` to `x31`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Reg(u8);

/// Names of the registers in the standard calling convention.
pub const ABI_NAMES: [&str; 32] = [
    "zero", "ra", "sp", "gp", "tp", "t0", "t1", "t2", "s0", "s1", "a0", "a1", "a2", "a3", "a4",
    "a5", "a6", "a7", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "t3", "t4",
    "t5", "t6",
];

impl Reg {
    /// Always zero.
    pub const ZERO: Self = Self(0);
    /// Return address.
    pub const RA: Self = Self(1);

    /// Returns the register with that number, or `None` above 31.
    pub const fn new(number: u8) -> Option<Self> {
        if number < 32 {
            Some(Self(number))
        } else {
            None
        }
    }

    /// Register number.
    pub const fn index(self) -> u8 {
        self.0
    }

    const fn from_field(word: u32, shift: u32) -> Self {
        Self((word >> shift & 31) as u8)
    }

    const fn at(self, shift: u32) -> u32 {
        (self.0 as u32) << shift
    }
}

impl fmt::Display for Reg {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(ABI_NAMES[usize::from(self.0)])
    }
}

/// Condition of a branch.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)] // Named after the mnemonics.
pub enum Condition {
    Eq,
    Ne,
    Lt,
    Ge,
    Ltu,
    Geu,
}

/// Arithmetic and logic operation.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)] // Named after the mnemonics.
pub enum Op {
    Add,
    Sub,
    Sll,
    Slt,
    Sltu,
    Xor,
    Srl,
    Sra,
    Or,
    And,
}

/// A decoded instruction. Offsets and immediates are already extended.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)] // Field names are those of the specification.
pub enum Instruction {
    /// `imm` is the final value, with its low 12 bits at zero.
    Lui {
        rd: Reg,
        imm: u32,
    },
    Auipc {
        rd: Reg,
        imm: u32,
    },
    Jal {
        rd: Reg,
        offset: i32,
    },
    Jalr {
        rd: Reg,
        rs1: Reg,
        offset: i32,
    },
    Branch {
        condition: Condition,
        rs1: Reg,
        rs2: Reg,
        offset: i32,
    },
    Load {
        width: Width,
        signed: bool,
        rd: Reg,
        rs1: Reg,
        offset: i32,
    },
    Store {
        width: Width,
        rs2: Reg,
        rs1: Reg,
        offset: i32,
    },
    OpImm {
        op: Op,
        rd: Reg,
        rs1: Reg,
        imm: i32,
    },
    Op {
        op: Op,
        rd: Reg,
        rs1: Reg,
        rs2: Reg,
    },
    /// Keeps the bits 7 to 31, which the specification reserves in part.
    Fence {
        fields: u32,
    },
    Ecall,
    Ebreak,
    Mret,
}

const LOAD: u32 = 0x03;
const MISC_MEM: u32 = 0x0F;
const OP_IMM: u32 = 0x13;
const AUIPC: u32 = 0x17;
const STORE: u32 = 0x23;
const OP: u32 = 0x33;
const LUI: u32 = 0x37;
const BRANCH: u32 = 0x63;
const JALR: u32 = 0x67;
const JAL: u32 = 0x6F;

const ECALL: u32 = 0x0000_0073;
const EBREAK: u32 = 0x0010_0073;
const MRET: u32 = 0x3020_0073;
/// `fence iorw, iorw`.
const FULL_FENCE: u32 = 0x0FF0_000F;

/// Bits `high` to `low` of a word.
const fn bits(word: u32, high: u32, low: u32) -> u32 {
    word >> low & ((1 << (high - low + 1)) - 1)
}

/// Whether a signed immediate fits in `width` bits.
const fn fits(value: i32, width: u32) -> bool {
    value >= -(1 << (width - 1)) && value < 1 << (width - 1)
}

impl Condition {
    const ALL: [(u32, Self); 6] = [
        (0, Self::Eq),
        (1, Self::Ne),
        (4, Self::Lt),
        (5, Self::Ge),
        (6, Self::Ltu),
        (7, Self::Geu),
    ];

    const fn funct3(self) -> u32 {
        match self {
            Self::Eq => 0,
            Self::Ne => 1,
            Self::Lt => 4,
            Self::Ge => 5,
            Self::Ltu => 6,
            Self::Geu => 7,
        }
    }

    const fn mnemonic(self) -> &'static str {
        match self {
            Self::Eq => "beq",
            Self::Ne => "bne",
            Self::Lt => "blt",
            Self::Ge => "bge",
            Self::Ltu => "bltu",
            Self::Geu => "bgeu",
        }
    }

    fn holds(self, a: u32, b: u32) -> bool {
        match self {
            Self::Eq => a == b,
            Self::Ne => a != b,
            Self::Lt => (a as i32) < b as i32,
            Self::Ge => a as i32 >= b as i32,
            Self::Ltu => a < b,
            Self::Geu => a >= b,
        }
    }
}

impl Op {
    /// `funct3` and whether bit 30 is set.
    const fn functs(self) -> (u32, bool) {
        match self {
            Self::Add => (0, false),
            Self::Sub => (0, true),
            Self::Sll => (1, false),
            Self::Slt => (2, false),
            Self::Sltu => (3, false),
            Self::Xor => (4, false),
            Self::Srl => (5, false),
            Self::Sra => (5, true),
            Self::Or => (6, false),
            Self::And => (7, false),
        }
    }

    fn from_functs(funct3: u32, alternative: bool) -> Option<Self> {
        Some(match (funct3, alternative) {
            (0, false) => Self::Add,
            (0, true) => Self::Sub,
            (1, false) => Self::Sll,
            (2, false) => Self::Slt,
            (3, false) => Self::Sltu,
            (4, false) => Self::Xor,
            (5, false) => Self::Srl,
            (5, true) => Self::Sra,
            (6, false) => Self::Or,
            (7, false) => Self::And,
            _ => return None,
        })
    }

    /// Shifts use the low 5 bits of their second operand.
    pub const fn is_shift(self) -> bool {
        matches!(self, Self::Sll | Self::Srl | Self::Sra)
    }

    /// Assembly mnemonic with two registers.
    pub const fn mnemonic(self) -> &'static str {
        match self {
            Self::Add => "add",
            Self::Sub => "sub",
            Self::Sll => "sll",
            Self::Slt => "slt",
            Self::Sltu => "sltu",
            Self::Xor => "xor",
            Self::Srl => "srl",
            Self::Sra => "sra",
            Self::Or => "or",
            Self::And => "and",
        }
    }

    fn compute(self, a: u32, b: u32) -> u32 {
        match self {
            Self::Add => a.wrapping_add(b),
            Self::Sub => a.wrapping_sub(b),
            Self::Sll => a << (b & 31),
            Self::Slt => ((a as i32) < b as i32).into(),
            Self::Sltu => (a < b).into(),
            Self::Xor => a ^ b,
            Self::Srl => a >> (b & 31),
            Self::Sra => (a as i32 >> (b & 31)) as u32,
            Self::Or => a | b,
            Self::And => a & b,
        }
    }
}

impl Instruction {
    /// Encodes the instruction, or returns `None` if an immediate does not fit.
    pub fn encode(self) -> Option<u32> {
        let i_type = |imm: i32, rs1: Reg, funct3: u32, rd: Reg, opcode: u32| {
            fits(imm, 12)
                .then_some((imm as u32) << 20 | rs1.at(15) | funct3 << 12 | rd.at(7) | opcode)
        };
        let u_type =
            |imm: u32, rd: Reg, opcode: u32| (imm & 0xFFF == 0).then_some(imm | rd.at(7) | opcode);
        match self {
            Self::Lui { rd, imm } => u_type(imm, rd, LUI),
            Self::Auipc { rd, imm } => u_type(imm, rd, AUIPC),
            Self::Jal { rd, offset } => {
                let imm = offset as u32;
                (fits(offset, 21) && offset & 1 == 0).then_some(
                    bits(imm, 20, 20) << 31
                        | bits(imm, 10, 1) << 21
                        | bits(imm, 11, 11) << 20
                        | bits(imm, 19, 12) << 12
                        | rd.at(7)
                        | JAL,
                )
            }
            Self::Jalr { rd, rs1, offset } => i_type(offset, rs1, 0, rd, JALR),
            Self::Branch {
                condition,
                rs1,
                rs2,
                offset,
            } => {
                let imm = offset as u32;
                (fits(offset, 13) && offset & 1 == 0).then_some(
                    bits(imm, 12, 12) << 31
                        | bits(imm, 10, 5) << 25
                        | rs2.at(20)
                        | rs1.at(15)
                        | condition.funct3() << 12
                        | bits(imm, 4, 1) << 8
                        | bits(imm, 11, 11) << 7
                        | BRANCH,
                )
            }
            Self::Load {
                width,
                signed,
                rd,
                rs1,
                offset,
            } => {
                if width == Width::Word && !signed {
                    return None;
                }
                let funct3 = width as u32 | u32::from(!signed) << 2;
                i_type(offset, rs1, funct3, rd, LOAD)
            }
            Self::Store {
                width,
                rs2,
                rs1,
                offset,
            } => {
                let imm = offset as u32;
                fits(offset, 12).then_some(
                    bits(imm, 11, 5) << 25
                        | rs2.at(20)
                        | rs1.at(15)
                        | (width as u32) << 12
                        | bits(imm, 4, 0) << 7
                        | STORE,
                )
            }
            Self::OpImm { op, rd, rs1, imm } => {
                let (funct3, alternative) = op.functs();
                if op == Op::Sub || op.is_shift() && !(0..32).contains(&imm) {
                    return None;
                }
                i_type(imm | i32::from(alternative) << 10, rs1, funct3, rd, OP_IMM)
            }
            Self::Op { op, rd, rs1, rs2 } => {
                let (funct3, alternative) = op.functs();
                Some(
                    u32::from(alternative) << 30
                        | rs2.at(20)
                        | rs1.at(15)
                        | funct3 << 12
                        | rd.at(7)
                        | OP,
                )
            }
            Self::Fence { fields } => {
                (fields >> 25 == 0 && bits(fields, 7, 5) == 0).then_some(fields << 7 | MISC_MEM)
            }
            Self::Ecall => Some(ECALL),
            Self::Ebreak => Some(EBREAK),
            Self::Mret => Some(MRET),
        }
    }

    /// Decodes a word, or returns `None` if it is not an instruction.
    pub fn decode(word: u32) -> Option<Self> {
        let rd = Reg::from_field(word, 7);
        let rs1 = Reg::from_field(word, 15);
        let rs2 = Reg::from_field(word, 20);
        let funct3 = bits(word, 14, 12);
        let funct7 = word >> 25;
        let signed = word as i32;
        let i_imm = signed >> 20;
        let u_imm = word & 0xFFFF_F000;
        // Bit 31 fills everything above the immediate.
        let sign = (signed >> 31) as u32;
        Some(match word & 0x7F {
            LUI => Self::Lui { rd, imm: u_imm },
            AUIPC => Self::Auipc { rd, imm: u_imm },
            JAL => Self::Jal {
                rd,
                offset: (sign << 20
                    | bits(word, 19, 12) << 12
                    | bits(word, 20, 20) << 11
                    | bits(word, 30, 21) << 1) as i32,
            },
            JALR if funct3 == 0 => Self::Jalr {
                rd,
                rs1,
                offset: i_imm,
            },
            BRANCH => Self::Branch {
                condition: Condition::ALL.iter().find(|(code, _)| *code == funct3)?.1,
                rs1,
                rs2,
                offset: (sign << 12
                    | bits(word, 7, 7) << 11
                    | bits(word, 30, 25) << 5
                    | bits(word, 11, 8) << 1) as i32,
            },
            LOAD => {
                let (width, signed) = match funct3 {
                    0 => (Width::Byte, true),
                    1 => (Width::Half, true),
                    2 => (Width::Word, true),
                    4 => (Width::Byte, false),
                    5 => (Width::Half, false),
                    _ => return None,
                };
                Self::Load {
                    width,
                    signed,
                    rd,
                    rs1,
                    offset: i_imm,
                }
            }
            STORE => Self::Store {
                width: match funct3 {
                    0 => Width::Byte,
                    1 => Width::Half,
                    2 => Width::Word,
                    _ => return None,
                },
                rs2,
                rs1,
                offset: signed >> 25 << 5 | bits(word, 11, 7) as i32,
            },
            OP_IMM => {
                let shift = matches!(funct3, 1 | 5);
                let (alternative, imm) = match (shift, funct7) {
                    (false, _) => (false, i_imm),
                    (true, 0) => (false, i32::from(rs2.0)),
                    (true, 0x20) => (true, i32::from(rs2.0)),
                    _ => return None,
                };
                Self::OpImm {
                    op: Op::from_functs(funct3, alternative)?,
                    rd,
                    rs1,
                    imm,
                }
            }
            OP if funct7 & !0x20 == 0 => Self::Op {
                op: Op::from_functs(funct3, funct7 != 0)?,
                rd,
                rs1,
                rs2,
            },
            MISC_MEM if funct3 == 0 => Self::Fence { fields: word >> 7 },
            _ => match word {
                ECALL => Self::Ecall,
                EBREAK => Self::Ebreak,
                MRET => Self::Mret,
                _ => return None,
            },
        })
    }

    /// Registers read, in the order expected by [`Instruction::execute`].
    pub fn sources(self) -> [Option<Reg>; 2] {
        match self {
            Self::Jalr { rs1, .. } | Self::Load { rs1, .. } | Self::OpImm { rs1, .. } => {
                [Some(rs1), None]
            }
            Self::Branch { rs1, rs2, .. }
            | Self::Store { rs1, rs2, .. }
            | Self::Op { rs1, rs2, .. } => [Some(rs1), Some(rs2)],
            _ => [None, None],
        }
    }

    /// Register written, if any. Writing `x0` has no effect.
    pub fn destination(self) -> Option<Reg> {
        match self {
            Self::Lui { rd, .. }
            | Self::Auipc { rd, .. }
            | Self::Jal { rd, .. }
            | Self::Jalr { rd, .. }
            | Self::Load { rd, .. }
            | Self::OpImm { rd, .. }
            | Self::Op { rd, .. } => Some(rd).filter(|rd| *rd != Reg::ZERO),
            _ => None,
        }
    }

    /// What enters the ALU, given its register operands.
    pub(crate) fn inputs(self, pc: u32, a: Input, b: Input) -> [Input; 2] {
        let immediate = |value| Input::new(value, Component::Ir);
        let pc = Input::new(pc, Component::Pc);
        match self {
            Self::Lui { imm, .. } => [Input::NONE, immediate(imm)],
            Self::Auipc { imm, .. } => [pc, immediate(imm)],
            // The return address.
            Self::Jal { .. } | Self::Jalr { .. } => [pc, Input::new(4, Component::Control)],
            Self::Load { offset, .. } | Self::Store { offset, .. } => [a, immediate(offset as u32)],
            Self::OpImm { imm, .. } => [a, immediate(imm as u32)],
            Self::Op { .. } => [a, b],
            _ => [Input::NONE; 2],
        }
    }

    /// Whether a jump is taken, and what it depends on. None if it is not one.
    pub(crate) fn decision(self, a: Input, b: Input) -> Option<(bool, [Input; 2])> {
        match self {
            Self::Jal { .. } => Some((true, [Input::NONE; 2])),
            Self::Jalr { .. } => Some((true, [a, Input::NONE])),
            Self::Branch { condition, .. } => Some((condition.holds(a.value, b.value), [a, b])),
            _ => None,
        }
    }

    /// Computes the instruction located at `pc`.
    pub fn execute(self, pc: u32, [a, b]: [u32; 2]) -> Outcome {
        let next = pc.wrapping_add(4);
        let mut outcome = Outcome {
            result: 0,
            flags: None,
            next_pc: next,
        };
        match self {
            Self::Lui { imm, .. } => outcome.result = imm,
            Self::Auipc { imm, .. } => outcome.result = pc.wrapping_add(imm),
            Self::Jal { offset, .. } => {
                outcome.result = next;
                outcome.next_pc = pc.wrapping_add_signed(offset);
            }
            Self::Jalr { offset, .. } => {
                outcome.result = next;
                outcome.next_pc = a.wrapping_add_signed(offset) & !1;
            }
            Self::Branch {
                condition, offset, ..
            } => {
                if condition.holds(a, b) {
                    outcome.next_pc = pc.wrapping_add_signed(offset);
                }
            }
            Self::Load { offset, .. } | Self::Store { offset, .. } => {
                outcome.result = a.wrapping_add_signed(offset);
            }
            Self::OpImm { op, imm, .. } => outcome.result = op.compute(a, imm as u32),
            Self::Op { op, .. } => outcome.result = op.compute(a, b),
            Self::Fence { .. } => {}
            Self::Ecall | Self::Ebreak | Self::Mret => outcome.next_pc = pc,
        }
        outcome
    }
}

/// Assembly text that assembles back to the same word.
impl fmt::Display for Instruction {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let suffix = |width: Width| match width {
            Width::Byte => "b",
            Width::Half => "h",
            Width::Word => "w",
        };
        match *self {
            Self::Lui { rd, imm } => write!(f, "lui {rd}, {:#x}", imm >> 12),
            Self::Auipc { rd, imm } => write!(f, "auipc {rd}, {:#x}", imm >> 12),
            Self::Jal { rd, offset } => write!(f, "jal {rd}, {offset}"),
            Self::Jalr { rd, rs1, offset } => write!(f, "jalr {rd}, {offset}({rs1})"),
            Self::Branch {
                condition,
                rs1,
                rs2,
                offset,
            } => write!(f, "{} {rs1}, {rs2}, {offset}", condition.mnemonic()),
            Self::Load {
                width,
                signed,
                rd,
                rs1,
                offset,
            } => {
                let unsigned = if signed { "" } else { "u" };
                write!(f, "l{}{unsigned} {rd}, {offset}({rs1})", suffix(width))
            }
            Self::Store {
                width,
                rs2,
                rs1,
                offset,
            } => write!(f, "s{} {rs2}, {offset}({rs1})", suffix(width)),
            Self::OpImm { op, rd, rs1, imm } => {
                let name = match op {
                    Op::Sltu => "sltiu".to_owned(),
                    _ => format!("{}i", op.mnemonic()),
                };
                write!(f, "{name} {rd}, {rs1}, {imm}")
            }
            Self::Op { op, rd, rs1, rs2 } => {
                write!(f, "{} {rd}, {rs1}, {rs2}", op.mnemonic())
            }
            Self::Fence { fields } => match fields << 7 | MISC_MEM {
                FULL_FENCE => f.write_str("fence"),
                word => write!(f, ".word {word:#010x}"),
            },
            Self::Ecall => f.write_str("ecall"),
            Self::Ebreak => f.write_str("ebreak"),
            Self::Mret => f.write_str("mret"),
        }
    }
}
