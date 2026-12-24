//! Arithmetic logic unit and flags (`ISA_V1.md`, section 3).

use super::isa::Condition;

/// Condition flags.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Flags {
    /// The result is zero.
    pub z: bool,
    /// Bit 31 of the result.
    pub n: bool,
    /// Carry out; after a subtraction, set when there was no borrow.
    pub c: bool,
    /// Signed overflow.
    pub v: bool,
}

impl Flags {
    fn of(result: u32, c: bool, v: bool) -> Self {
        Self {
            z: result == 0,
            n: result >> 31 == 1,
            c,
            v,
        }
    }

    /// Whether a conditional jump is taken with these flags.
    pub fn satisfies(self, condition: Condition) -> bool {
        match condition {
            Condition::Eq => self.z,
            Condition::Ne => !self.z,
            Condition::Lt => self.n != self.v,
            Condition::Ge => self.n == self.v,
            Condition::Ltu => !self.c,
            Condition::Geu => self.c,
            Condition::Vs => self.v,
            Condition::Vc => !self.v,
        }
    }
}

/// Two-operand ALU operation.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[allow(missing_docs)] // Named after the mnemonics.
pub enum AluOp {
    Add,
    Sub,
    And,
    Or,
    Xor,
    Shl,
    Shr,
    Sar,
}

impl AluOp {
    /// Shifts take their amount from the low 5 bits of `src`.
    pub const fn is_shift(self) -> bool {
        matches!(self, Self::Shl | Self::Shr | Self::Sar)
    }

    /// Whether the immediate is signed.
    pub const fn is_signed(self) -> bool {
        matches!(self, Self::Add | Self::Sub)
    }

    /// Assembly mnemonic.
    pub const fn mnemonic(self) -> &'static str {
        match self {
            Self::Add => "ADD",
            Self::Sub => "SUB",
            Self::And => "AND",
            Self::Or => "OR",
            Self::Xor => "XOR",
            Self::Shl => "SHL",
            Self::Shr => "SHR",
            Self::Sar => "SAR",
        }
    }

    /// Extends an immediate as this operation requires.
    pub const fn extend(self, imm: u16) -> u32 {
        match self {
            Self::Add | Self::Sub => sign_extend(imm),
            _ => imm as u32,
        }
    }

    /// Computes the result and the resulting flags.
    pub fn compute(self, a: u32, b: u32) -> (u32, Flags) {
        let amount = b & 31;
        let (result, c, v) = match self {
            Self::Add => {
                let (result, carry) = a.overflowing_add(b);
                (result, carry, (a ^ result) & (b ^ result) & 1 << 31 != 0)
            }
            Self::Sub => {
                let (result, borrow) = a.overflowing_sub(b);
                (result, !borrow, (a ^ b) & (a ^ result) & 1 << 31 != 0)
            }
            Self::And => (a & b, false, false),
            Self::Or => (a | b, false, false),
            Self::Xor => (a ^ b, false, false),
            Self::Shl => (
                a << amount,
                amount > 0 && a >> (32 - amount) & 1 == 1,
                false,
            ),
            Self::Shr => (a >> amount, amount > 0 && a >> (amount - 1) & 1 == 1, false),
            Self::Sar => (
                (a as i32 >> amount) as u32,
                amount > 0 && a >> (amount - 1) & 1 == 1,
                false,
            ),
        };
        (result, Flags::of(result, c, v))
    }
}

/// `NOT`: complement, with `C=V=0`.
pub fn not(a: u32) -> (u32, Flags) {
    (!a, Flags::of(!a, false, false))
}

/// Extends the sign of a 16-bit immediate.
pub const fn sign_extend(imm: u16) -> u32 {
    imm as i16 as i32 as u32
}
