//! Instructions and pseudo-instructions.

use silicon_core::cpu::exec::Width;
use silicon_core::cpu::rv32::{Condition, Instruction as I, Op, Reg};

use super::reader::Reader;
use super::{Assembler, Expression, Item, Operand, Part, high, low};
use crate::cursor::Problem;

/// What a 12-bit immediate may hold of an address.
const LOWER: &[Part] = &[Part::Low, Part::RelativeLowOf];
/// Used by `tail` to hold the destination.
const T1: u8 = 6;

fn arithmetic(name: &str) -> Option<Op> {
    use Op::{Add, And, Or, Sll, Slt, Sltu, Sra, Srl, Sub, Xor};
    [Add, Sub, Sll, Slt, Sltu, Xor, Srl, Sra, Or, And]
        .into_iter()
        .find(|op| op.mnemonic() == name)
}

/// Condition and whether the operands are swapped.
fn branch(name: &str) -> Option<(Condition, bool)> {
    use Condition::{Eq, Ge, Geu, Lt, Ltu, Ne};
    Some(match name {
        "beq" => (Eq, false),
        "bne" => (Ne, false),
        "blt" => (Lt, false),
        "bge" => (Ge, false),
        "bltu" => (Ltu, false),
        "bgeu" => (Geu, false),
        "bgt" => (Lt, true),
        "ble" => (Ge, true),
        "bgtu" => (Ltu, true),
        "bleu" => (Geu, true),
        _ => return None,
    })
}

/// Comparisons with zero: condition and whether zero goes first.
fn branch_zero(name: &str) -> Option<(Condition, bool)> {
    use Condition::{Eq, Ge, Lt, Ne};
    Some(match name {
        "beqz" => (Eq, false),
        "bnez" => (Ne, false),
        "bltz" => (Lt, false),
        "bgez" => (Ge, false),
        "bgtz" => (Lt, true),
        "blez" => (Ge, true),
        _ => return None,
    })
}

fn load(name: &str) -> Option<(Width, bool)> {
    Some(match name {
        "lb" => (Width::Byte, true),
        "lh" => (Width::Half, true),
        "lw" => (Width::Word, true),
        "lbu" => (Width::Byte, false),
        "lhu" => (Width::Half, false),
        _ => return None,
    })
}

fn store(name: &str) -> Option<Width> {
    Some(match name {
        "sb" => Width::Byte,
        "sh" => Width::Half,
        "sw" => Width::Word,
        _ => return None,
    })
}

/// Extension that has an instruction outside RV32I.
fn extension(name: &str) -> Option<&'static str> {
    Some(match name {
        "mul" | "mulh" | "mulhsu" | "mulhu" | "div" | "divu" | "rem" | "remu" => "M",
        "fence.i" => "Zifencei",
        _ if name.starts_with("csr") => "Zicsr",
        _ if name.starts_with("c.") => "C",
        _ if name.starts_with("amo") || name.starts_with("lr.") || name.starts_with("sc.") => "A",
        _ if ["ld", "sd", "lwu", "addiw", "addw", "subw", "slliw"].contains(&name) => "RV64I",
        _ => return None,
    })
}

/// Why a value has no encoding.
pub(super) fn out_of_range(instruction: I, value: i64) -> String {
    let (what, min, max, multiple) = match instruction {
        I::Lui { .. } | I::Auipc { .. } => ("el valor", 0, 0xF_FFFF, 1),
        I::Jal { .. } => ("la distancia del salto", -(1 << 20), (1 << 20) - 2, 2),
        I::Branch { .. } => ("la distancia del salto", -4096, 4094, 2),
        I::OpImm { op, .. } if op.is_shift() => ("el desplazamiento", 0, 31, 1),
        _ => ("el valor", -2048, 2047, 1),
    };
    if (min..=max).contains(&value) {
        format!("{what} debe ser múltiplo de {multiple}")
    } else {
        format!("{what} debe estar entre {min} y {max}, y es {value}")
    }
}

fn fixed(instruction: I) -> Item {
    Item::Word(instruction.encode().expect("its fields are valid"))
}

fn patched(operand: Operand, build: impl Fn(i32) -> I + 'static) -> Item {
    Item::Instruction {
        operand,
        build: Box::new(build),
    }
}

fn upper(rd: Reg, relative: bool) -> impl Fn(i32) -> I {
    move |value| {
        // Anything above 20 bits makes the encoding fail.
        let imm = if (0..1 << 20).contains(&value) {
            (value as u32) << 12
        } else {
            1
        };
        if relative {
            I::Auipc { rd, imm }
        } else {
            I::Lui { rd, imm }
        }
    }
}

fn move_register(rd: Reg, rs1: Reg) -> I {
    immediate(Op::Add, rd, rs1, 0)
}

fn immediate(op: Op, rd: Reg, rs1: Reg, imm: i32) -> I {
    I::OpImm { op, rd, rs1, imm }
}

impl Assembler {
    /// A value, or one of the parts of an address that the instruction admits.
    fn operand(
        &self,
        reader: &mut Reader,
        plain: Part,
        admitted: &[Part],
    ) -> Result<Operand, Problem> {
        let at = reader.position();
        if !reader.take('%') {
            let value = self.expression(reader)?;
            let part = plain;
            return Ok(Operand { part, value, at });
        }
        let word = reader.word().unwrap_or_default();
        let part = match word {
            "hi" => Part::High,
            "lo" => Part::Low,
            "pcrel_hi" => Part::RelativeHigh,
            "pcrel_lo" => Part::RelativeLowOf,
            _ => {
                return Err(Problem::new(
                    at,
                    "se admiten %hi, %lo, %pcrel_hi y %pcrel_lo",
                ));
            }
        };
        if !admitted.contains(&part) {
            return Err(Problem::new(at, format!("aquí no se admite %{word}")));
        }
        reader.expect('(')?;
        let value = self.expression(reader)?;
        reader.expect(')')?;
        Ok(Operand { part, value, at })
    }

    /// `offset(reg)` or `(reg)`.
    fn address(&self, reader: &mut Reader) -> Result<(Operand, Reg), Problem> {
        let at = reader.position();
        let operand = if reader.base_follows() {
            let value = Expression::number(0);
            let part = Part::Whole;
            Operand { part, value, at }
        } else {
            self.operand(reader, Part::Whole, LOWER)?
        };
        Ok((operand, reader.base()?))
    }

    /// An address in two instructions: `auipc` and another one.
    fn far(operand: Operand, hold: Reg, build: impl Fn(i32) -> I + 'static) -> Vec<Item> {
        let Operand { value, at, .. } = operand;
        let part = |part| Operand {
            part,
            value: value.clone(),
            at,
        };
        vec![
            patched(part(Part::RelativeHigh), upper(hold, true)),
            patched(part(Part::RelativeLowAfter), build),
        ]
    }

    pub(super) fn instruction(
        &self,
        reader: &mut Reader,
        at: usize,
        name: &str,
    ) -> Result<Vec<Item>, Problem> {
        if let Some(op) = arithmetic(name) {
            let (rd, rs1) = Self::two_registers(reader)?;
            reader.expect(',')?;
            if let Some(rs2) = reader.optional_register() {
                return Ok(vec![fixed(I::Op { op, rd, rs1, rs2 })]);
            }
            if op == Op::Sub {
                // There is no `subi`.
                reader.register()?;
            }
            // `add a0, a1, 5` is accepted as `addi`.
            return self.with_immediate(reader, op, rd, rs1);
        }
        let with_immediate = match name {
            "sltiu" => Some(Op::Sltu),
            "sltui" | "subi" => None,
            _ => name.strip_suffix('i').and_then(arithmetic),
        };
        if let Some(op) = with_immediate {
            let (rd, rs1) = Self::two_registers(reader)?;
            reader.expect(',')?;
            return self.with_immediate(reader, op, rd, rs1);
        }
        if let Some((condition, swap)) = branch(name) {
            let (a, b) = Self::two_registers(reader)?;
            reader.expect(',')?;
            let (rs1, rs2) = if swap { (b, a) } else { (a, b) };
            return self.branch(reader, condition, rs1, rs2);
        }
        if let Some((condition, zero_first)) = branch_zero(name) {
            let reg = reader.register()?;
            reader.expect(',')?;
            let (rs1, rs2) = if zero_first {
                (Reg::ZERO, reg)
            } else {
                (reg, Reg::ZERO)
            };
            return self.branch(reader, condition, rs1, rs2);
        }
        if let Some((width, signed)) = load(name) {
            let rd = reader.register()?;
            reader.expect(',')?;
            let build = move |rs1| {
                move |offset| I::Load {
                    width,
                    signed,
                    rd,
                    rs1,
                    offset,
                }
            };
            if !reader.base_follows() {
                let operand = self.operand(reader, Part::Whole, LOWER)?;
                let is_symbol = operand.part == Part::Whole && !operand.value.terms.is_empty();
                if is_symbol && !reader.peek('(') {
                    return Ok(Self::far(operand, rd, build(rd)));
                }
                return Ok(vec![patched(operand, build(reader.base()?))]);
            }
            let (operand, rs1) = self.address(reader)?;
            return Ok(vec![patched(operand, build(rs1))]);
        }
        if let Some(width) = store(name) {
            let rs2 = reader.register()?;
            reader.expect(',')?;
            let build = move |rs1| {
                move |offset| I::Store {
                    width,
                    rs2,
                    rs1,
                    offset,
                }
            };
            if !reader.base_follows() {
                let operand = self.operand(reader, Part::Whole, LOWER)?;
                let is_symbol = operand.part == Part::Whole && !operand.value.terms.is_empty();
                if is_symbol && !reader.peek('(') {
                    // `sw a0, symbol, t0` needs another register.
                    reader.expect(',')?;
                    let hold = reader.register()?;
                    return Ok(Self::far(operand, hold, build(hold)));
                }
                return Ok(vec![patched(operand, build(reader.base()?))]);
            }
            let (operand, rs1) = self.address(reader)?;
            return Ok(vec![patched(operand, build(rs1))]);
        }
        self.other(reader, at, name)
    }

    fn two_registers(reader: &mut Reader) -> Result<(Reg, Reg), Problem> {
        let first = reader.register()?;
        reader.expect(',')?;
        Ok((first, reader.register()?))
    }

    fn with_immediate(
        &self,
        reader: &mut Reader,
        op: Op,
        rd: Reg,
        rs1: Reg,
    ) -> Result<Vec<Item>, Problem> {
        let admitted = if op.is_shift() { &[] } else { LOWER };
        let operand = self.operand(reader, Part::Whole, admitted)?;
        Ok(vec![patched(operand, move |imm| {
            immediate(op, rd, rs1, imm)
        })])
    }

    fn branch(
        &self,
        reader: &mut Reader,
        condition: Condition,
        rs1: Reg,
        rs2: Reg,
    ) -> Result<Vec<Item>, Problem> {
        let operand = self.operand(reader, Part::Distance, &[])?;
        Ok(vec![patched(operand, move |offset| I::Branch {
            condition,
            rs1,
            rs2,
            offset,
        })])
    }

    fn jump(&self, reader: &mut Reader, rd: Reg) -> Result<Vec<Item>, Problem> {
        let operand = self.operand(reader, Part::Distance, &[])?;
        Ok(vec![patched(operand, move |offset| I::Jal { rd, offset })])
    }

    /// `rs`, `offset(rs)` or `rs, offset`.
    fn indirect(&self, reader: &mut Reader, rd: Reg) -> Result<Vec<Item>, Problem> {
        let (operand, rs1) = if let Some(rs1) = reader.optional_register() {
            let at = reader.position();
            let operand = if reader.take(',') {
                self.operand(reader, Part::Whole, LOWER)?
            } else {
                let value = Expression::number(0);
                let part = Part::Whole;
                Operand { part, value, at }
            };
            (operand, rs1)
        } else {
            self.address(reader)?
        };
        Ok(vec![patched(operand, move |offset| I::Jalr {
            rd,
            rs1,
            offset,
        })])
    }

    fn other(&self, reader: &mut Reader, at: usize, name: &str) -> Result<Vec<Item>, Problem> {
        let one = |instruction| Ok(vec![fixed(instruction)]);
        let register = |op, rd, rs1, rs2| I::Op { op, rd, rs1, rs2 };
        match name {
            "nop" => one(move_register(Reg::ZERO, Reg::ZERO)),
            "ecall" => one(I::Ecall),
            "ebreak" => one(I::Ebreak),
            "mret" => one(I::Mret),
            // The word that compilers use to mark code that is never reached.
            "unimp" => Ok(vec![Item::Word(0xC000_1073)]),
            "ret" => one(I::Jalr {
                rd: Reg::ZERO,
                rs1: Reg::RA,
                offset: 0,
            }),
            "fence" => Self::fence(reader),
            "lui" | "auipc" => {
                let rd = reader.register()?;
                reader.expect(',')?;
                let relative = name == "auipc";
                let part = if relative {
                    Part::RelativeHigh
                } else {
                    Part::High
                };
                let operand = self.operand(reader, Part::Whole, &[part])?;
                if operand.part == Part::Whole && !operand.value.terms.is_empty() {
                    let message = if relative {
                        "para una dirección se usa %pcrel_hi"
                    } else {
                        "para una dirección se usa %hi"
                    };
                    return Err(Problem::new(operand.at, message));
                }
                Ok(vec![patched(operand, upper(rd, relative))])
            }
            "li" => {
                let rd = reader.register()?;
                reader.expect(',')?;
                let at = reader.position();
                let value = self.known(&self.expression(reader)?, at)?;
                if !(i64::from(i32::MIN)..=u32::MAX.into()).contains(&value) {
                    return Err(Problem::new(at, "el valor no cabe en 32 bits"));
                }
                let value = value as i32;
                if (-2048..2048).contains(&value) {
                    return one(immediate(Op::Add, rd, Reg::ZERO, value));
                }
                let (upper, lower) = (high(value.into()) as u32, low(value.into()) as i32);
                let mut items = vec![fixed(I::Lui {
                    rd,
                    imm: upper << 12,
                })];
                if lower != 0 {
                    items.push(fixed(immediate(Op::Add, rd, rd, lower)));
                }
                Ok(items)
            }
            "la" | "lla" => {
                let rd = reader.register()?;
                reader.expect(',')?;
                let operand = self.operand(reader, Part::Whole, &[])?;
                Ok(Self::far(operand, rd, move |low| {
                    immediate(Op::Add, rd, rd, low)
                }))
            }
            "call" | "tail" => {
                let is_call = name == "call";
                let hold = if is_call {
                    Reg::RA
                } else {
                    Reg::new(T1).expect("it exists")
                };
                let rd = if is_call { Reg::RA } else { Reg::ZERO };
                let operand = self.operand(reader, Part::Whole, &[])?;
                // `call f@plt`.
                if reader.take('@') {
                    reader.word();
                }
                Ok(Self::far(operand, hold, move |offset| I::Jalr {
                    rd,
                    rs1: hold,
                    offset,
                }))
            }
            "j" => self.jump(reader, Reg::ZERO),
            "jal" => {
                let Some(rd) = reader.optional_register() else {
                    return self.jump(reader, Reg::RA);
                };
                reader.expect(',')?;
                self.jump(reader, rd)
            }
            "jr" => self.indirect(reader, Reg::ZERO),
            "jalr" => {
                // `jalr rs`, `jalr rd, rs`, `jalr rd, rs, n` or `jalr rd, n(rs)`.
                let Some(first) = reader.optional_register() else {
                    return self.indirect(reader, Reg::RA);
                };
                if reader.take(',') {
                    self.indirect(reader, first)
                } else {
                    one(I::Jalr {
                        rd: Reg::RA,
                        rs1: first,
                        offset: 0,
                    })
                }
            }
            "mv" | "not" | "neg" | "seqz" | "snez" | "sltz" | "sgtz" | "zext.b" | "sext.b"
            | "sext.h" | "zext.h" => {
                let (rd, rs) = Self::two_registers(reader)?;
                let pair = |op, amount| {
                    Ok(vec![
                        fixed(immediate(Op::Sll, rd, rs, amount)),
                        fixed(immediate(op, rd, rd, amount)),
                    ])
                };
                match name {
                    "mv" => one(move_register(rd, rs)),
                    "not" => one(immediate(Op::Xor, rd, rs, -1)),
                    "neg" => one(register(Op::Sub, rd, Reg::ZERO, rs)),
                    "seqz" => one(immediate(Op::Sltu, rd, rs, 1)),
                    "snez" => one(register(Op::Sltu, rd, Reg::ZERO, rs)),
                    "sltz" => one(register(Op::Slt, rd, rs, Reg::ZERO)),
                    "sgtz" => one(register(Op::Slt, rd, Reg::ZERO, rs)),
                    "zext.b" => one(immediate(Op::And, rd, rs, 255)),
                    "sext.b" => pair(Op::Sra, 24),
                    "sext.h" => pair(Op::Sra, 16),
                    _ => pair(Op::Srl, 16),
                }
            }
            _ => Err(Problem::new(
                at,
                extension(name).map_or_else(
                    || format!("instrucción desconocida: «{name}»"),
                    |extension| {
                        format!("«{name}» no es de RV32I: pertenece a la extensión {extension}")
                    },
                ),
            )),
        }
    }

    /// `fence` or `fence rw, w`.
    fn fence(reader: &mut Reader) -> Result<Vec<Item>, Problem> {
        let mut sets = 0xFF;
        if !reader.at_end() {
            let before = Self::fence_set(reader)?;
            reader.expect(',')?;
            sets = before << 4 | Self::fence_set(reader)?;
        }
        Ok(vec![fixed(I::Fence { fields: sets << 13 })])
    }

    fn fence_set(reader: &mut Reader) -> Result<u32, Problem> {
        let at = reader.position();
        let word = reader.word().unwrap_or_default();
        // In this order, without repetitions.
        let mut rest = word;
        let mut bits = 0;
        for (letter, bit) in [('i', 8), ('o', 4), ('r', 2), ('w', 1)] {
            if let Some(following) = rest.strip_prefix(letter) {
                rest = following;
                bits |= bit;
            }
        }
        if rest.is_empty() && bits != 0 {
            Ok(bits)
        } else {
            Err(Problem::new(
                at,
                "se esperaban letras de «iorw», en ese orden",
            ))
        }
    }
}
