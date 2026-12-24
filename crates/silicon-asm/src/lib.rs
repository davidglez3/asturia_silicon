//! Two-pass assemblers for ISA v1 (`ISA_V1.md`, section 6) and RV32I.
//!
//! Diagnostics are written in Spanish because they are shown to the user.

mod cursor;
pub mod elf;
mod rv32;

use std::collections::HashMap;
use std::fmt;

use cursor::{Cursor, Problem};
use silicon_core::cpu::alu::AluOp;
use silicon_core::cpu::isa::{Condition, Instruction, JumpTarget, Reg, Src};
use silicon_core::cpu::operation::Isa;
use silicon_core::machine::MAX_RAM_SIZE;

/// A successfully assembled program, to be loaded at address 0.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Program {
    /// Address of the first instruction.
    pub entry: u32,
    /// Memory contents from address 0.
    pub words: Vec<u32>,
    /// Source line of each emitted instruction or `.word`, by address.
    pub lines: Vec<SourceLine>,
}

/// Relation between an address and the source text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SourceLine {
    /// Address of the word.
    pub address: u32,
    /// Source line, from 1.
    pub line: u32,
}

/// An error in the source text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Diagnostic {
    /// Line, from 1.
    pub line: u32,
    /// Column in UTF-16 units, from 1.
    pub column: u32,
    /// Explanation for the user.
    pub message: String,
}

impl fmt::Display for Diagnostic {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}:{}: {}", self.line, self.column, self.message)
    }
}

/// A reference to a label, resolved in the second pass.
struct LabelRef {
    name: String,
    at: usize,
}

enum Target {
    Offset(i16),
    Label(LabelRef),
}

enum Item {
    /// An instruction without labels, already encoded.
    Word(u32),
    /// A jump to a label.
    Jump(Option<Condition>, LabelRef),
    /// `.word label`.
    LabelWord(LabelRef),
    /// `LI rd, label`.
    LoadLabel(Reg, LabelRef),
}

struct Placed<'a> {
    address: u32,
    line: u32,
    text: &'a str,
    item: Item,
}

/// Assembles a source file for an instruction set, or returns every error
/// found.
pub fn assemble_for(isa: Isa, source: &str) -> Result<Program, Vec<Diagnostic>> {
    match isa {
        Isa::V1 => assemble(source),
        Isa::Rv32i => rv32::assemble(source),
    }
}

/// Assembles a source file for ISA v1.
pub fn assemble(source: &str) -> Result<Program, Vec<Diagnostic>> {
    let mut labels: HashMap<String, u32> = HashMap::new();
    let mut items = Vec::new();
    let mut diagnostics = Vec::new();
    let mut address = 0u32;

    for (line, text) in (1u32..).zip(source.lines()) {
        let mut cursor = Cursor::new(text);
        let result = parse_line(&mut cursor, &mut labels, &mut address);
        match result {
            Ok(parsed) => items.extend(parsed.into_iter().map(|(address, item)| Placed {
                address,
                line,
                text,
                item,
            })),
            Err(problem) => diagnostics.push(problem.locate(line, text)),
        }
        if address > MAX_RAM_SIZE {
            diagnostics.push(Problem::new(0, "el programa supera 1 MiB").locate(line, text));
            // The rest is not read, so its labels would look undefined.
            return Err(diagnostics);
        }
    }

    let mut program = Program {
        entry: 0,
        words: Vec::new(),
        lines: Vec::new(),
    };
    for placed in &items {
        match resolve(placed, &labels) {
            Ok(words) => {
                for (address, word) in (placed.address..).step_by(4).zip(words) {
                    program.words.resize((address / 4) as usize, 0);
                    program.words.push(word);
                    program.lines.push(SourceLine {
                        address,
                        line: placed.line,
                    });
                }
            }
            Err(problem) => diagnostics.push(problem.locate(placed.line, placed.text)),
        }
    }

    if diagnostics.is_empty() {
        Ok(program)
    } else {
        diagnostics.sort_by_key(|diagnostic| (diagnostic.line, diagnostic.column));
        Err(diagnostics)
    }
}

fn resolve(placed: &Placed, labels: &HashMap<String, u32>) -> Result<Vec<u32>, Problem> {
    let find = |label: &LabelRef| {
        labels.get(&label.name).copied().ok_or_else(|| {
            Problem::new(
                label.at,
                format!("la etiqueta «{}» no está definida", label.name),
            )
        })
    };
    Ok(match &placed.item {
        Item::Word(word) => vec![*word],
        Item::LabelWord(label) => vec![find(label)?],
        Item::LoadLabel(rd, label) => load_constant(*rd, find(label)?),
        Item::Jump(condition, label) => {
            let distance = i64::from(find(label)?) - i64::from(placed.address) - 4;
            let offset = i16::try_from(distance / 4)
                .map_err(|_| Problem::new(label.at, "el destino está demasiado lejos"))?;
            vec![encode(jump(*condition, offset))]
        }
    })
}

fn encode(instruction: Instruction) -> u32 {
    instruction
        .encode()
        .expect("shift amounts are validated when parsed")
}

fn jump(condition: Option<Condition>, offset: i16) -> Instruction {
    match condition {
        Some(condition) => Instruction::Branch { condition, offset },
        None => Instruction::Jmp(JumpTarget::Relative(offset)),
    }
}

fn load_constant(rd: Reg, value: u32) -> Vec<u32> {
    vec![
        encode(Instruction::Mov {
            rd,
            src: Src::Imm(value as u16),
        }),
        encode(Instruction::MovHi {
            rd,
            imm: (value >> 16) as u16,
        }),
    ]
}

/// Parses a line, defining its labels and advancing the address. Several items
/// are returned only for pseudo-instructions.
fn parse_line(
    cursor: &mut Cursor,
    labels: &mut HashMap<String, u32>,
    address: &mut u32,
) -> Result<Vec<(u32, Item)>, Problem> {
    loop {
        if cursor.at_end() {
            return Ok(Vec::new());
        }
        if cursor.take('.') {
            return parse_directive(cursor, address);
        }
        let at = cursor.position();
        let word = cursor.word().ok_or_else(|| {
            Problem::new(
                at,
                "se esperaba una instrucción, una directiva o una etiqueta",
            )
        })?;
        if !cursor.take(':') {
            let items = parse_instruction(cursor, at, word)?;
            cursor.finish()?;
            let mut placed = Vec::new();
            for item in items {
                let size = if matches!(item, Item::LoadLabel(..)) {
                    8
                } else {
                    4
                };
                placed.push((*address, item));
                *address += size;
            }
            return Ok(placed);
        }
        check_label(word, at)?;
        if labels.insert(word.to_owned(), *address).is_some() {
            return Err(Problem::new(
                at,
                format!("la etiqueta «{word}» ya está definida"),
            ));
        }
    }
}

fn parse_directive(cursor: &mut Cursor, address: &mut u32) -> Result<Vec<(u32, Item)>, Problem> {
    let at = cursor.position() - 1;
    let name = cursor.word().unwrap_or_default().to_ascii_uppercase();
    match name.as_str() {
        "ORG" => {
            let at = cursor.position();
            let value = cursor.number()?;
            cursor.finish()?;
            let target = u32::try_from(value)
                .ok()
                .filter(|target| *target <= MAX_RAM_SIZE)
                .ok_or_else(|| Problem::new(at, "la dirección debe estar entre 0 y 1 MiB"))?;
            if !target.is_multiple_of(4) {
                return Err(Problem::new(at, "la dirección debe ser múltiplo de 4"));
            }
            if target < *address {
                return Err(Problem::new(at, ".org no puede retroceder"));
            }
            *address = target;
            Ok(Vec::new())
        }
        "WORD" => {
            let item = match cursor.label_ref()? {
                Some(label) => Item::LabelWord(label),
                None => Item::Word(word_value(cursor)?),
            };
            cursor.finish()?;
            let placed = vec![(*address, item)];
            *address += 4;
            Ok(placed)
        }
        _ => Err(Problem::new(
            at,
            "directiva desconocida; se admiten .org y .word",
        )),
    }
}

fn word_value(cursor: &mut Cursor) -> Result<u32, Problem> {
    let at = cursor.position();
    let value = cursor.number()?;
    if (i64::from(i32::MIN)..=i64::from(u32::MAX)).contains(&value) {
        Ok(value as u32)
    } else {
        Err(Problem::new(at, "el valor no cabe en 32 bits"))
    }
}

fn alu_op(name: &str) -> Option<AluOp> {
    use AluOp::{Add, And, Or, Sar, Shl, Shr, Sub, Xor};
    [Add, Sub, And, Or, Xor, Shl, Shr, Sar]
        .into_iter()
        .find(|op| op.mnemonic() == name)
}

fn condition(name: &str) -> Option<Condition> {
    use Condition::{Eq, Ge, Geu, Lt, Ltu, Ne, Vc, Vs};
    [Eq, Ne, Lt, Ge, Ltu, Geu, Vs, Vc]
        .into_iter()
        .find(|c| c.mnemonic() == name)
}

fn is_mnemonic(name: &str) -> bool {
    const OTHERS: [&str; 11] = [
        "NOP", "HALT", "MOV", "MOVHI", "LOAD", "STORE", "NOT", "CMP", "JMP", "LI", "RTI",
    ];
    OTHERS.contains(&name) || alu_op(name).is_some() || condition(name).is_some()
}

fn check_label(name: &str, at: usize) -> Result<(), Problem> {
    if name.starts_with(|c: char| c.is_ascii_digit()) {
        return Err(Problem::new(
            at,
            "una etiqueta no puede empezar por una cifra",
        ));
    }
    if cursor::register(name).is_some() || is_mnemonic(&name.to_ascii_uppercase()) {
        return Err(Problem::new(at, format!("«{name}» es un nombre reservado")));
    }
    Ok(())
}

fn parse_instruction(cursor: &mut Cursor, at: usize, name: &str) -> Result<Vec<Item>, Problem> {
    let upper = name.to_ascii_uppercase();
    if let Some(op) = alu_op(&upper) {
        let rd = cursor.register()?;
        cursor.comma()?;
        let ra = cursor.register()?;
        cursor.comma()?;
        let src = if op.is_shift() {
            cursor.source(0, 31)?
        } else if op.is_signed() {
            cursor.signed_source()?
        } else {
            cursor.source(0, 65535)?
        };
        return Ok(vec![Item::Word(encode(Instruction::Alu {
            op,
            rd,
            ra,
            src,
        }))]);
    }
    let instruction = match upper.as_str() {
        "NOP" => Instruction::Nop,
        "HALT" => Instruction::Halt,
        "RTI" => Instruction::Rti,
        "MOV" => {
            let rd = cursor.register()?;
            cursor.comma()?;
            Instruction::Mov {
                rd,
                src: cursor.signed_source()?,
            }
        }
        "MOVHI" => {
            let rd = cursor.register()?;
            cursor.comma()?;
            Instruction::MovHi {
                rd,
                imm: cursor.immediate(0, 65535)? as u16,
            }
        }
        "LOAD" | "STORE" => {
            let reg = cursor.register()?;
            cursor.comma()?;
            let (base, offset) = cursor.address()?;
            if upper == "LOAD" {
                Instruction::Load {
                    rd: reg,
                    base,
                    offset,
                }
            } else {
                Instruction::Store {
                    rs: reg,
                    base,
                    offset,
                }
            }
        }
        "NOT" => {
            let rd = cursor.register()?;
            cursor.comma()?;
            Instruction::Not {
                rd,
                ra: cursor.register()?,
            }
        }
        "CMP" => {
            let ra = cursor.register()?;
            cursor.comma()?;
            Instruction::Cmp {
                ra,
                src: cursor.signed_source()?,
            }
        }
        "LI" => {
            let rd = cursor.register()?;
            cursor.comma()?;
            if let Some(label) = cursor.label_ref()? {
                return Ok(vec![Item::LoadLabel(rd, label)]);
            }
            cursor.expect('#', "se esperaba # y un valor, o una etiqueta")?;
            let value = word_value(cursor)?;
            return Ok(load_constant(rd, value)
                .into_iter()
                .map(Item::Word)
                .collect());
        }
        "JMP" => {
            if let Some(reg) = cursor.optional_register() {
                Instruction::Jmp(JumpTarget::Register(reg))
            } else {
                return jump_item(cursor, None);
            }
        }
        _ => match condition(&upper) {
            Some(condition) => return jump_item(cursor, Some(condition)),
            None => {
                return Err(Problem::new(
                    at,
                    format!("instrucción desconocida: «{name}»"),
                ));
            }
        },
    };
    Ok(vec![Item::Word(encode(instruction))])
}

fn jump_item(cursor: &mut Cursor, condition: Option<Condition>) -> Result<Vec<Item>, Problem> {
    Ok(vec![match cursor.target()? {
        Target::Offset(offset) => Item::Word(encode(jump(condition, offset))),
        Target::Label(label) => Item::Jump(condition, label),
    }])
}
