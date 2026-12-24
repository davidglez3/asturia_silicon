//! Directives. Those that only inform other tools are ignored.

use super::reader::Reader;
use super::{Assembler, Expression, Item, Section, Symbol};
use crate::cursor::Problem;

/// Largest alignment accepted, as a power of 2.
const MAX_ALIGNMENT: i64 = 12;
const NOP: u32 = 0x13;

/// Section that everybody knows by its name.
fn section_named(name: &str) -> Option<Section> {
    let is = |prefixes: &[&str]| {
        prefixes.iter().any(|prefix| {
            name.strip_prefix(prefix)
                .is_some_and(|rest| rest.is_empty() || rest.starts_with('.'))
        })
    };
    Some(if is(&[".text", ".init"]) {
        Section::Text
    } else if is(&[".rodata", ".srodata"]) {
        Section::ReadOnly
    } else if is(&[
        ".data",
        ".sdata",
        ".preinit_array",
        ".init_array",
        ".fini_array",
    ]) {
        Section::Data
    } else if is(&[".bss", ".sbss"]) {
        Section::Zero
    } else if is(&[
        ".note",
        ".comment",
        ".eh_frame",
        ".gcc_except_table",
        ".riscv",
        ".llvm_addrsig",
    ]) || name.starts_with(".debug")
    {
        Section::Discarded
    } else {
        return None;
    })
}

impl Assembler {
    pub(super) fn directive(
        &mut self,
        statement: usize,
        reader: &mut Reader,
        at: usize,
        name: &str,
    ) -> Result<(), Problem> {
        match name {
            "text" | "data" | "bss" | "rodata" => {
                self.enter(section_named(&format!(".{name}")).expect("they are known"));
            }
            "section" | "pushsection" => {
                let section = self.section(reader)?;
                if name == "pushsection" {
                    self.stack.push((self.section, self.previous));
                }
                self.enter(section);
            }
            "previous" => self.enter(self.previous),
            "popsection" => {
                let saved = self.stack.pop();
                (self.section, self.previous) =
                    saved.ok_or_else(|| Problem::new(at, "falta su .pushsection"))?;
            }
            "byte" => return self.data(statement, reader, 1),
            "half" | "short" | "2byte" => return self.data(statement, reader, 2),
            "word" | "long" | "4byte" => return self.data(statement, reader, 4),
            "ascii" | "asciz" | "string" => loop {
                let mut bytes = reader.string()?;
                if name != "ascii" {
                    bytes.push(0);
                }
                self.initialized(at)?;
                self.place(statement, Item::Text(bytes));
                if !reader.take(',') {
                    break;
                }
            },
            "zero" | "space" | "skip" => {
                let size = self.constant(reader, 0, 1 << 20)? as u32;
                if reader.take(',') {
                    let fill = self.constant(reader, -128, 255)? as u8;
                    if fill != 0 {
                        self.initialized(at)?;
                        self.place(statement, Item::Text(vec![fill; size as usize]));
                        return reader.finish();
                    }
                }
                self.skip(size);
            }
            "align" | "p2align" => {
                let power = self.constant(reader, 0, MAX_ALIGNMENT)?;
                self.align(statement, reader, 1 << power)?;
            }
            "balign" => {
                let at = reader.position();
                let bytes = self.constant(reader, 1, 1 << MAX_ALIGNMENT)? as u32;
                if !bytes.is_power_of_two() {
                    return Err(Problem::new(at, "la alineación debe ser una potencia de 2"));
                }
                self.align(statement, reader, bytes)?;
            }
            "equ" | "set" | "equiv" => {
                let at = reader.position();
                let name = reader.name()?;
                reader.expect(',')?;
                let value = self.expression(reader)?;
                self.define(&name, at, Symbol::Value(value))?;
            }
            "comm" | "lcomm" => {
                let at = reader.position();
                let name = reader.name()?;
                reader.expect(',')?;
                let size = self.constant(reader, 0, 1 << 20)? as u32;
                let mut alignment = 4;
                if reader.take(',') {
                    alignment = self.constant(reader, 1, 1 << MAX_ALIGNMENT)? as u32;
                }
                let section = std::mem::replace(&mut self.section, Section::Zero);
                self.pad(alignment.next_power_of_two());
                let offset = self.skip(size);
                self.section = section;
                self.define(&name, at, Symbol::Label(Section::Zero, offset))?;
            }
            "globl" | "global" | "local" | "weak" | "hidden" | "type" | "size" | "file" | "loc"
            | "ident" | "attribute" | "option" | "addrsig" | "addrsig_sym" => {
                reader.ignore_rest();
            }
            _ if name.starts_with("cfi_") => reader.ignore_rest(),
            _ => {
                return Err(Problem::new(
                    at,
                    format!("la directiva «.{name}» no se admite"),
                ));
            }
        }
        reader.finish()
    }

    /// Name, attributes and type of a section. An unknown name is placed
    /// according to its attributes.
    fn section(&mut self, reader: &mut Reader) -> Result<Section, Problem> {
        let at = reader.position();
        let name = reader.name()?;
        let mut flags = None;
        if reader.take(',') && reader.peek('"') {
            flags = Some(reader.string()?);
            reader.take(',');
        }
        let reserves = (reader.take('@') || reader.take('%')) && reader.word() == Some("nobits");
        reader.ignore_rest();
        if let Some(section) = section_named(&name) {
            return Ok(section);
        }
        let section = match flags {
            Some(flags) if !flags.contains(&b'a') => Section::Discarded,
            Some(flags) if flags.contains(&b'x') => Section::Text,
            Some(_) if reserves => Section::Zero,
            Some(flags) if flags.contains(&b'w') => Section::Data,
            Some(_) => Section::ReadOnly,
            None => *self.sections.get(&name).ok_or_else(|| {
                Problem::new(
                    at,
                    format!("faltan los atributos de «{name}», como \"ax\" para código"),
                )
            })?,
        };
        self.sections.insert(name, section);
        Ok(section)
    }

    fn enter(&mut self, section: Section) {
        self.previous = std::mem::replace(&mut self.section, section);
    }

    /// `.bss` only reserves space.
    fn initialized(&self, at: usize) -> Result<(), Problem> {
        if self.section == Section::Zero {
            Err(Problem::new(at, "en .bss solo se puede reservar espacio"))
        } else {
            Ok(())
        }
    }

    fn data(&mut self, statement: usize, reader: &mut Reader, bytes: u32) -> Result<(), Problem> {
        loop {
            let at = reader.position();
            let value = self.expression(reader)?;
            if self.section == Section::Zero && value.literal() == Some(0) {
                self.skip(bytes);
            } else {
                self.initialized(at)?;
                self.place(statement, Item::Data { bytes, value, at });
            }
            if !reader.take(',') {
                return reader.finish();
            }
        }
    }

    /// A number known at this point.
    fn constant(&self, reader: &mut Reader, min: i64, max: i64) -> Result<i64, Problem> {
        let at = reader.position();
        let value = self.expression(reader)?;
        let value = value
            .literal()
            .ok_or_else(|| Problem::new(at, "se esperaba un número"))?;
        if (min..=max).contains(&value) {
            Ok(value)
        } else {
            let message = format!("el valor debe estar entre {min} y {max}");
            Err(Problem::new(at, message))
        }
    }

    fn align(&mut self, statement: usize, reader: &mut Reader, bytes: u32) -> Result<(), Problem> {
        // Fill value and limit: `.p2align 4, 0x0, 8`.
        let mut fill = None;
        let mut limit = u32::MAX;
        if reader.take(',') {
            if !reader.peek(',') {
                fill = Some(self.constant(reader, 0, 255)? as u8);
            }
            if reader.take(',') {
                limit = self.constant(reader, 0, 1 << MAX_ALIGNMENT)? as u32;
            }
        }
        let size = self.sizes[self.section as usize];
        let padding = size.next_multiple_of(bytes) - size;
        if padding > limit {
            return Ok(());
        }
        if self.section == Section::Text && fill.is_none() {
            // Padding between instructions may be executed.
            let zeros = padding % 4;
            self.skip(zeros);
            for _ in 0..padding / 4 {
                self.place(statement, Item::Word(NOP));
            }
        } else if let Some(fill) = fill.filter(|fill| *fill != 0)
            && self.section != Section::Zero
        {
            self.place(statement, Item::Text(vec![fill; padding as usize]));
        }
        self.pad(bytes);
        Ok(())
    }

    fn pad(&mut self, bytes: u32) {
        let index = self.section as usize;
        self.alignments[index] = self.alignments[index].max(bytes);
        let size = self.sizes[index];
        self.skip(size.next_multiple_of(bytes) - size);
    }

    /// `li` needs its value at this point to know its size.
    pub(super) fn known(&self, value: &Expression, at: usize) -> Result<i64, Problem> {
        value
            .literal()
            .ok_or_else(|| Problem::new(at, "li necesita un número; para una dirección se usa la"))
    }
}
