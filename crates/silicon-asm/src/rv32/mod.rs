//! RV32I assembler with the GNU syntax (`docs/architecture/RV32I.md`).
//!
//! The first pass places everything in its section; the second one, once the
//! address of every label is known, encodes it.

mod directives;
mod instructions;
mod reader;

use std::collections::HashMap;

use silicon_core::cpu::rv32::Instruction;
use silicon_core::machine::MAX_RAM_SIZE;

use crate::cursor::Problem;
use crate::{Diagnostic, Program, SourceLine};
use reader::{Reader, Statement};

/// Where things are placed, in this order.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Section {
    Text,
    ReadOnly,
    Data,
    Zero,
    /// Notes for other tools.
    Discarded,
}

/// Largest number in an expression, far from overflowing.
const MAX_VALUE: i64 = 1 << 40;
/// Different symbols in an expression.
const MAX_TERMS: usize = 16;

const SECTIONS: usize = 5;
/// Alignment of the start of each section.
const SECTION_ALIGNMENT: u32 = 16;

#[derive(Clone)]
struct SymbolRef {
    name: String,
    at: usize,
    /// Where `.` was used, which is its value.
    here: Option<(Section, u32)>,
}

/// A sum of numbers and symbols.
#[derive(Clone, Default)]
struct Expression {
    constant: i64,
    terms: Vec<(i64, SymbolRef)>,
}

impl Expression {
    fn number(constant: i64) -> Self {
        Self {
            constant,
            terms: Vec::new(),
        }
    }

    /// Adds another one, or subtracts it if `sign` is -1. Equal symbols are
    /// joined. `None` if it becomes too large.
    fn add(&mut self, sign: i64, other: Self) -> Option<()> {
        let fits = |value: i64| (value.abs() <= MAX_VALUE).then_some(value);
        self.constant = fits(self.constant + sign * other.constant)?;
        for (count, symbol) in other.terms {
            let same =
                |(_, own): &(i64, SymbolRef)| own.name == symbol.name && own.here == symbol.here;
            if let Some(index) = self.terms.iter().position(same) {
                let total = fits(self.terms[index].0 + sign * count)?;
                if total == 0 {
                    self.terms.remove(index);
                } else {
                    self.terms[index].0 = total;
                }
            } else {
                self.terms.push((sign * count, symbol));
            }
        }
        (self.terms.len() <= MAX_TERMS).then_some(())
    }

    /// Its value, if it does not depend on any symbol.
    fn literal(&self) -> Option<i64> {
        self.terms.is_empty().then_some(self.constant)
    }
}

/// Value of an expression once everything is placed.
#[derive(Clone, Copy, Default)]
struct Value {
    number: i64,
    /// How many addresses it adds, less those it subtracts: 1 in an address and
    /// 0 in a number or a distance.
    addresses: i64,
}

/// Part of a value that an instruction holds.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Part {
    Whole,
    /// `%hi`: upper 20 bits, corrected for the sign of the lower ones.
    High,
    /// `%lo`: lower 12 bits, with sign.
    Low,
    /// Like `High`, relative to the instruction.
    RelativeHigh,
    /// Lower bits relative to the previous instruction.
    RelativeLowAfter,
    /// `%pcrel_lo`: the symbol is the label of an instruction that holds the
    /// upper part.
    RelativeLowOf,
    /// Distance from the instruction, unless it already is a number.
    Distance,
}

/// An operand that may depend on symbols.
struct Operand {
    part: Part,
    value: Expression,
    at: usize,
}

type Build = Box<dyn Fn(i32) -> Instruction>;

enum Item {
    Word(u32),
    Instruction {
        operand: Operand,
        build: Build,
    },
    /// Data of 1, 2 or 4 bytes.
    Data {
        bytes: u32,
        value: Expression,
        at: usize,
    },
    Text(Vec<u8>),
}

struct Placed {
    section: Section,
    offset: u32,
    /// Index of the statement it comes from.
    statement: usize,
    item: Item,
}

enum Symbol {
    Label(Section, u32),
    Value(Expression),
}

struct Assembler {
    section: Section,
    previous: Section,
    /// Section and previous one saved by each `.pushsection`.
    stack: Vec<(Section, Section)>,
    /// Where the sections described by their attributes are placed.
    sections: HashMap<String, Section>,
    sizes: [u32; SECTIONS],
    alignments: [u32; SECTIONS],
    symbols: HashMap<String, Symbol>,
    /// Definitions so far of each numeric label.
    numeric: HashMap<String, u32>,
    items: Vec<Placed>,
}

/// Final addresses.
struct Layout<'a> {
    bases: [u32; SECTIONS],
    symbols: &'a HashMap<String, Symbol>,
    /// Displacements held by the instructions with an upper part.
    displacements: HashMap<u32, i64>,
}

pub(crate) fn assemble(source: &str) -> Result<Program, Vec<Diagnostic>> {
    let lines: Vec<&str> = source.lines().collect();
    let statements = reader::statements(&lines);
    let mut assembler = Assembler {
        section: Section::Text,
        previous: Section::Text,
        stack: Vec::new(),
        sections: HashMap::new(),
        sizes: [0; SECTIONS],
        alignments: [SECTION_ALIGNMENT; SECTIONS],
        symbols: HashMap::new(),
        numeric: HashMap::new(),
        items: Vec::new(),
    };
    let mut diagnostics = Vec::new();
    let locate = |statement: &Statement, problem: Problem| {
        problem.locate(statement.line as u32 + 1, lines[statement.line])
    };
    for (index, statement) in statements.iter().enumerate() {
        if let Err(problem) = assembler.read(index, statement) {
            diagnostics.push(locate(statement, problem));
        }
        if assembler
            .sizes
            .iter()
            .map(|size| u64::from(*size))
            .sum::<u64>()
            > MAX_RAM_SIZE.into()
        {
            let problem = Problem::new(statement.start, "el programa supera 1 MiB");
            diagnostics.push(locate(statement, problem));
            return Err(diagnostics);
        }
    }

    let mut layout = Layout {
        bases: assembler.bases(),
        symbols: &assembler.symbols,
        displacements: HashMap::new(),
    };
    let end = layout.bases[Section::Zero as usize] + assembler.sizes[Section::Zero as usize];
    if end > MAX_RAM_SIZE {
        let last = statements.last().expect("something was placed");
        let problem = Problem::new(last.start, "el programa supera 1 MiB");
        diagnostics.push(locate(last, problem));
        return Err(diagnostics);
    }
    let mut image = Image {
        bytes: vec![0; end as usize],
        lines: Vec::new(),
    };
    // The lower parts need the displacement of their upper ones.
    for placed in &assembler.items {
        if let Item::Instruction { operand, .. } = &placed.item
            && operand.part == Part::RelativeHigh
        {
            let address = layout.address(placed);
            if let Ok(Value { number: target, .. }) = layout.value(&operand.value, operand.at) {
                layout
                    .displacements
                    .insert(address, target - i64::from(address));
            }
        }
    }
    for placed in &assembler.items {
        let statement = &statements[placed.statement];
        if let Err(problem) = image.write(&layout, placed, statement.line as u32 + 1) {
            diagnostics.push(locate(statement, problem));
        }
    }
    if !diagnostics.is_empty() {
        diagnostics.sort_by_key(|diagnostic| (diagnostic.line, diagnostic.column));
        diagnostics.dedup();
        return Err(diagnostics);
    }
    let start = SymbolRef {
        name: "_start".to_owned(),
        at: 0,
        here: None,
    };
    let entry = layout
        .symbol(&start, 0)
        .map_or(0, |value| value.number as u32);
    image.lines.sort_by_key(|line| line.address);
    Ok(Program {
        entry,
        words: image
            .bytes
            .chunks(4)
            .map(|chunk| {
                let mut word = [0; 4];
                word[..chunk.len()].copy_from_slice(chunk);
                u32::from_le_bytes(word)
            })
            .collect(),
        lines: image.lines,
    })
}

impl Assembler {
    /// One statement: labels and then an instruction or a directive.
    fn read(&mut self, index: usize, statement: &Statement) -> Result<(), Problem> {
        let mut reader = Reader::new(statement);
        loop {
            if reader.at_end() {
                return Ok(());
            }
            let at = reader.position();
            let Some(word) = reader.word() else {
                return Err(Problem::new(
                    at,
                    "se esperaba una instrucción, una directiva o una etiqueta",
                ));
            };
            if reader.take(':') {
                self.define_label(word, at)?;
            } else if reader.take('=') {
                let value = self.expression(&mut reader)?;
                reader.finish()?;
                return self.define(word, at, Symbol::Value(value));
            } else if let Some(name) = word.strip_prefix('.') {
                return self.directive(index, &mut reader, at, name);
            } else {
                if !self.sizes[self.section as usize].is_multiple_of(4) {
                    return Err(Problem::new(
                        at,
                        "las instrucciones deben estar en múltiplos de 4; falta .align 2",
                    ));
                }
                for item in self.instruction(&mut reader, at, &word.to_ascii_lowercase())? {
                    self.place(index, item);
                }
                return reader.finish();
            }
        }
    }

    fn define_label(&mut self, name: &str, at: usize) -> Result<(), Problem> {
        let offset = self.sizes[self.section as usize];
        if name.bytes().all(|byte| byte.is_ascii_digit()) {
            let count = self.numeric.entry(name.to_owned()).or_default();
            *count += 1;
            let unique = format!("{name}:{count}");
            self.symbols
                .insert(unique, Symbol::Label(self.section, offset));
            return Ok(());
        }
        self.define(name, at, Symbol::Label(self.section, offset))
    }

    fn define(&mut self, name: &str, at: usize, symbol: Symbol) -> Result<(), Problem> {
        if name.starts_with(|c: char| c.is_ascii_digit()) {
            return Err(Problem::new(at, "un nombre no puede empezar por un número"));
        }
        // `.set` may give another value to a name; a label is unique.
        let is_label = matches!(symbol, Symbol::Label(..));
        match self.symbols.insert(name.to_owned(), symbol) {
            Some(Symbol::Label(..)) => {}
            Some(Symbol::Value(_)) if is_label => {}
            _ => return Ok(()),
        }
        Err(Problem::new(
            at,
            format!("la etiqueta «{name}» ya está definida"),
        ))
    }

    fn place(&mut self, statement: usize, item: Item) {
        let size = match &item {
            Item::Word(_) | Item::Instruction { .. } => 4,
            Item::Data { bytes, .. } => *bytes,
            Item::Text(bytes) => bytes.len() as u32,
        };
        let offset = self.skip(size);
        if self.section != Section::Discarded {
            self.items.push(Placed {
                section: self.section,
                offset,
                statement,
                item,
            });
        }
    }

    /// Reserves space and returns where it starts.
    fn skip(&mut self, bytes: u32) -> u32 {
        if self.section == Section::Discarded {
            return 0;
        }
        let size = &mut self.sizes[self.section as usize];
        let offset = *size;
        *size = size.saturating_add(bytes);
        offset
    }

    /// Sections follow each other.
    fn bases(&self) -> [u32; SECTIONS] {
        let mut bases = [0; SECTIONS];
        let mut next = 0u32;
        for (index, base) in bases.iter_mut().enumerate() {
            if self.sizes[index] > 0 {
                next = next.next_multiple_of(self.alignments[index]);
            }
            *base = next;
            next += self.sizes[index];
        }
        bases
    }
}

impl Layout<'_> {
    fn address(&self, placed: &Placed) -> u32 {
        self.bases[placed.section as usize] + placed.offset
    }

    fn symbol(&self, symbol: &SymbolRef, depth: u32) -> Result<Value, Problem> {
        let address = |section: Section, offset: u32| Value {
            number: i64::from(self.bases[section as usize] + offset),
            addresses: 1,
        };
        if let Some((section, offset)) = symbol.here {
            return Ok(address(section, offset));
        }
        match self.symbols.get(&symbol.name) {
            Some(Symbol::Label(section, offset)) if *section != Section::Discarded => {
                Ok(address(*section, *offset))
            }
            Some(Symbol::Value(value)) if depth < 16 => self
                .evaluate(value, symbol.at, depth + 1)
                .map_err(|problem| problem.moved(symbol.at)),
            Some(Symbol::Value(_)) => Err(Problem::new(
                symbol.at,
                format!("«{}» se define a partir de sí mismo", symbol.name),
            )),
            _ => {
                let name = symbol.name.split(':').next().unwrap_or_default();
                Err(Problem::new(
                    symbol.at,
                    format!("la etiqueta «{name}» no está definida"),
                ))
            }
        }
    }

    fn evaluate(&self, value: &Expression, at: usize, depth: u32) -> Result<Value, Problem> {
        let mut total = Value {
            number: value.constant,
            addresses: 0,
        };
        for (count, symbol) in &value.terms {
            let part = self.symbol(symbol, depth)?;
            let add = |total: i64, part: i64| {
                let sum = part.checked_mul(*count)?.checked_add(total)?;
                (sum.abs() <= MAX_VALUE).then_some(sum)
            };
            total = add(total.number, part.number)
                .zip(add(total.addresses, part.addresses))
                .map(|(number, addresses)| Value { number, addresses })
                .ok_or_else(|| Problem::new(at, "el valor es demasiado grande"))?;
        }
        Ok(total)
    }

    /// An address or a number.
    fn value(&self, value: &Expression, at: usize) -> Result<Value, Problem> {
        let value = self.evaluate(value, at, 0)?;
        if matches!(value.addresses, 0 | 1) {
            Ok(value)
        } else {
            Err(Problem::new(
                at,
                "el resultado no es una dirección ni un número",
            ))
        }
    }

    fn operand(&self, operand: &Operand, address: u32) -> Result<i64, Problem> {
        let address = i64::from(address);
        let Value {
            number: value,
            addresses,
        } = self.value(&operand.value, operand.at)?;
        Ok(match operand.part {
            // `0xfffffff0` is another way to write -16.
            Part::Whole if (0xFFFF_F800..1 << 32).contains(&value) => value - (1 << 32),
            Part::Whole => value,
            Part::High => high(value),
            Part::Low => low(value),
            Part::RelativeHigh => high(value - address),
            Part::RelativeLowAfter => low(value - (address - 4)),
            Part::RelativeLowOf => {
                let displacement = self.displacements.get(&(value as u32));
                low(*displacement.ok_or_else(|| {
                    Problem::new(
                        operand.at,
                        "%pcrel_lo necesita la etiqueta de una instrucción con %pcrel_hi",
                    )
                })?)
            }
            Part::Distance if addresses == 0 => value,
            Part::Distance => value - address,
        })
    }
}

/// Upper 20 bits, so that adding the signed lower 12 gives the value.
fn high(value: i64) -> i64 {
    (value + 0x800) >> 12 & 0xF_FFFF
}

fn low(value: i64) -> i64 {
    (value & 0xFFF ^ 0x800) - 0x800
}

struct Image {
    bytes: Vec<u8>,
    lines: Vec<SourceLine>,
}

impl Image {
    fn write(&mut self, layout: &Layout, placed: &Placed, line: u32) -> Result<(), Problem> {
        let address = layout.address(placed);
        let mut put = |bytes: &[u8]| {
            let at = address as usize;
            self.bytes[at..at + bytes.len()].copy_from_slice(bytes);
        };
        match &placed.item {
            Item::Word(word) => put(&word.to_le_bytes()),
            Item::Text(text) => put(text),
            Item::Data { bytes, value, at } => {
                let value = layout.value(value, *at)?.number;
                let limit = 1i64 << (8 * bytes);
                if !(-limit / 2..limit).contains(&value) {
                    let message = format!("el valor no cabe en {} bits", 8 * bytes);
                    return Err(Problem::new(*at, message));
                }
                put(&value.to_le_bytes()[..*bytes as usize]);
            }
            Item::Instruction { operand, build } => {
                let value = layout.operand(operand, address)?;
                let word = i32::try_from(value)
                    .ok()
                    .and_then(|value| build(value).encode());
                let word = word.ok_or_else(|| {
                    Problem::new(operand.at, instructions::out_of_range(build(0), value))
                })?;
                put(&word.to_le_bytes());
            }
        }
        let is_first = self.lines.last().is_none_or(|last| last.address != address);
        if address.is_multiple_of(4) && is_first {
            self.lines.push(SourceLine { address, line });
        }
        Ok(())
    }
}
