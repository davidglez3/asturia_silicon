//! Binary encoding of ISA v1 (`ISA_V1.md`, sections 2 and 3).

use std::fmt;

use super::alu::AluOp;

/// Number of general purpose registers.
pub const REGISTER_COUNT: usize = 8;

/// A general purpose register, always in `R0..=R7`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Reg(u8);

impl Reg {
    /// Returns the register with that number, or `None` above 7.
    pub const fn new(number: u8) -> Option<Self> {
        if number < REGISTER_COUNT as u8 {
            Some(Self(number))
        } else {
            None
        }
    }

    /// Register number.
    pub const fn index(self) -> usize {
        self.0 as usize
    }

    const fn from_field(word: u32, shift: u32) -> Self {
        Self(((word >> shift) & 7) as u8)
    }
}

/// The `src` operand: a register or the raw 16-bit immediate.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Src {
    /// Register operand (`M=0`).
    Reg(Reg),
    /// Immediate operand (`M=1`); each instruction defines its extension.
    Imm(u16),
}

/// Destination of `JMP`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum JumpTarget {
    /// Offset in instructions from the following instruction.
    Relative(i16),
    /// Absolute address held in a register.
    Register(Reg),
}

/// Condition of a conditional jump.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Condition {
    /// `JEQ`: `Z=1`.
    Eq,
    /// `JNE`: `Z=0`.
    Ne,
    /// `JLT`: `N!=V`.
    Lt,
    /// `JGE`: `N=V`.
    Ge,
    /// `JLTU`: `C=0`.
    Ltu,
    /// `JGEU`: `C=1`.
    Geu,
    /// `JVS`: `V=1`.
    Vs,
    /// `JVC`: `V=0`.
    Vc,
}

/// A decoded instruction.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)] // Field names are those of the specification.
pub enum Instruction {
    Nop,
    Halt,
    Mov {
        rd: Reg,
        src: Src,
    },
    MovHi {
        rd: Reg,
        imm: u16,
    },
    Load {
        rd: Reg,
        base: Reg,
        offset: i16,
    },
    Store {
        rs: Reg,
        base: Reg,
        offset: i16,
    },
    Alu {
        op: AluOp,
        rd: Reg,
        ra: Reg,
        src: Src,
    },
    Not {
        rd: Reg,
        ra: Reg,
    },
    Cmp {
        ra: Reg,
        src: Src,
    },
    Jmp(JumpTarget),
    Branch {
        condition: Condition,
        offset: i16,
    },
    /// Return from an interrupt.
    Rti,
}

/// The word is not a valid ISA v1 instruction.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct IllegalInstruction;

/// An immediate shift amount above 31 has no encoding.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ShiftOutOfRange;

const NOP: u32 = 0x01;
const HALT: u32 = 0x02;
const MOV: u32 = 0x03;
const MOVHI: u32 = 0x04;
const LOAD: u32 = 0x08;
const STORE: u32 = 0x09;
const NOT: u32 = 0x15;
const CMP: u32 = 0x19;
const JMP: u32 = 0x20;
const RTI: u32 = 0x29;

const ALU_OPS: [(u32, AluOp); 8] = [
    (0x10, AluOp::Add),
    (0x11, AluOp::Sub),
    (0x12, AluOp::And),
    (0x13, AluOp::Or),
    (0x14, AluOp::Xor),
    (0x16, AluOp::Shl),
    (0x17, AluOp::Shr),
    (0x18, AluOp::Sar),
];

const CONDITIONS: [(u32, Condition); 8] = [
    (0x21, Condition::Eq),
    (0x22, Condition::Ne),
    (0x23, Condition::Lt),
    (0x24, Condition::Ge),
    (0x25, Condition::Ltu),
    (0x26, Condition::Geu),
    (0x27, Condition::Vs),
    (0x28, Condition::Vc),
];

fn opcode_of<T: PartialEq>(table: &[(u32, T)], item: &T) -> u32 {
    table
        .iter()
        .find(|(_, candidate)| candidate == item)
        .map(|(opcode, _)| *opcode)
        .expect("opcode tables cover every variant")
}

fn lookup<T: Copy>(table: &[(u32, T)], opcode: u32) -> Option<T> {
    table
        .iter()
        .find(|(candidate, _)| *candidate == opcode)
        .map(|(_, item)| *item)
}

fn pack(opcode: u32, rd: u32, ra: u32, src: Src) -> u32 {
    let operand = match src {
        Src::Reg(rb) => u32::from(rb.0) << 17,
        Src::Imm(imm) => 1 << 16 | u32::from(imm),
    };
    opcode << 26 | rd << 23 | ra << 20 | operand
}

impl Instruction {
    /// Encodes the instruction as a 32-bit word.
    pub fn encode(self) -> Result<u32, ShiftOutOfRange> {
        let signed = |offset: i16| Src::Imm(offset as u16);
        let none = Src::Reg(Reg(0));
        let field = |reg: Reg| u32::from(reg.0);
        Ok(match self {
            Self::Nop => pack(NOP, 0, 0, none),
            Self::Halt => pack(HALT, 0, 0, none),
            Self::Rti => pack(RTI, 0, 0, none),
            Self::Mov { rd, src } => pack(MOV, field(rd), 0, src),
            Self::MovHi { rd, imm } => pack(MOVHI, field(rd), 0, Src::Imm(imm)),
            Self::Load { rd, base, offset } => pack(LOAD, field(rd), field(base), signed(offset)),
            Self::Store { rs, base, offset } => pack(STORE, field(rs), field(base), signed(offset)),
            Self::Alu { op, rd, ra, src } => {
                if op.is_shift() && matches!(src, Src::Imm(32..)) {
                    return Err(ShiftOutOfRange);
                }
                pack(opcode_of(&ALU_OPS, &op), field(rd), field(ra), src)
            }
            Self::Not { rd, ra } => pack(NOT, field(rd), field(ra), none),
            Self::Cmp { ra, src } => pack(CMP, 0, field(ra), src),
            Self::Jmp(JumpTarget::Relative(offset)) => pack(JMP, 0, 0, signed(offset)),
            Self::Jmp(JumpTarget::Register(reg)) => pack(JMP, 0, 0, Src::Reg(reg)),
            Self::Branch { condition, offset } => {
                pack(opcode_of(&CONDITIONS, &condition), 0, 0, signed(offset))
            }
        })
    }

    /// Decodes a word, rejecting any non-zero unused field.
    pub fn decode(word: u32) -> Result<Self, IllegalInstruction> {
        let opcode = word >> 26;
        let rd = Reg::from_field(word, 23);
        let ra = Reg::from_field(word, 20);
        let rb = Reg::from_field(word, 17);
        let imm = word as u16;
        let src = match (word >> 16 & 1, rb.0, imm) {
            (0, _, 0) => Src::Reg(rb),
            (1, 0, _) => Src::Imm(imm),
            _ => return Err(IllegalInstruction),
        };

        let decoded = match (opcode, src) {
            (NOP, _) => Self::Nop,
            (HALT, _) => Self::Halt,
            (RTI, _) => Self::Rti,
            (MOV, _) => Self::Mov { rd, src },
            (MOVHI, Src::Imm(imm)) => Self::MovHi { rd, imm },
            (LOAD, Src::Imm(imm)) => Self::Load {
                rd,
                base: ra,
                offset: imm as i16,
            },
            (STORE, Src::Imm(imm)) => Self::Store {
                rs: rd,
                base: ra,
                offset: imm as i16,
            },
            (NOT, _) => Self::Not { rd, ra },
            (CMP, _) => Self::Cmp { ra, src },
            (JMP, Src::Imm(imm)) => Self::Jmp(JumpTarget::Relative(imm as i16)),
            (JMP, Src::Reg(reg)) => Self::Jmp(JumpTarget::Register(reg)),
            _ => {
                if let Some(op) = lookup(&ALU_OPS, opcode) {
                    Self::Alu { op, rd, ra, src }
                } else if let (Some(condition), Src::Imm(imm)) = (lookup(&CONDITIONS, opcode), src)
                {
                    Self::Branch {
                        condition,
                        offset: imm as i16,
                    }
                } else {
                    return Err(IllegalInstruction);
                }
            }
        };

        // `encode` writes zero in every unused field, so a word is canonical
        // exactly when it survives the round trip.
        match decoded.encode() {
            Ok(canonical) if canonical == word => Ok(decoded),
            _ => Err(IllegalInstruction),
        }
    }
}

impl fmt::Display for Reg {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "R{}", self.0)
    }
}

impl Condition {
    /// Mnemonic of the jump with this condition.
    pub const fn mnemonic(self) -> &'static str {
        match self {
            Self::Eq => "JEQ",
            Self::Ne => "JNE",
            Self::Lt => "JLT",
            Self::Ge => "JGE",
            Self::Ltu => "JLTU",
            Self::Geu => "JGEU",
            Self::Vs => "JVS",
            Self::Vc => "JVC",
        }
    }
}

/// Assembly text that assembles back to the same word.
impl fmt::Display for Instruction {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let signed = |src: Src| match src {
            Src::Reg(reg) => reg.to_string(),
            Src::Imm(imm) => format!("#{}", imm as i16),
        };
        let address = |base: Reg, offset: i16| match offset {
            0 => format!("[{base}]"),
            1.. => format!("[{base} + #{offset}]"),
            _ => format!("[{base} - #{}]", offset.unsigned_abs()),
        };
        match *self {
            Self::Nop => f.write_str("NOP"),
            Self::Halt => f.write_str("HALT"),
            Self::Rti => f.write_str("RTI"),
            Self::Mov { rd, src } => write!(f, "MOV {rd}, {}", signed(src)),
            Self::MovHi { rd, imm } => write!(f, "MOVHI {rd}, #{imm}"),
            Self::Load { rd, base, offset } => write!(f, "LOAD {rd}, {}", address(base, offset)),
            Self::Store { rs, base, offset } => write!(f, "STORE {rs}, {}", address(base, offset)),
            Self::Alu { op, rd, ra, src } => {
                let name = op.mnemonic();
                match src {
                    Src::Imm(imm) if !op.is_signed() => write!(f, "{name} {rd}, {ra}, #{imm}"),
                    _ => write!(f, "{name} {rd}, {ra}, {}", signed(src)),
                }
            }
            Self::Not { rd, ra } => write!(f, "NOT {rd}, {ra}"),
            Self::Cmp { ra, src } => write!(f, "CMP {ra}, {}", signed(src)),
            Self::Jmp(JumpTarget::Relative(offset)) => write!(f, "JMP #{offset}"),
            Self::Jmp(JumpTarget::Register(reg)) => write!(f, "JMP {reg}"),
            Self::Branch { condition, offset } => write!(f, "{} #{offset}", condition.mnemonic()),
        }
    }
}
