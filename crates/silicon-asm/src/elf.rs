//! Reading of ELF32 executables for RISC-V, as produced by GCC, Clang or rustc.

use std::collections::BTreeSet;
use std::fmt::Write;

use silicon_core::cpu::rv32::Instruction;
use silicon_core::machine::MAX_RAM_SIZE;

use crate::Program;

const HEADER: usize = 52;
const SEGMENT: usize = 32;
const LOADABLE: u32 = 1;
const RISC_V: u32 = 243;

/// Whether a file is an ELF, of any kind.
pub fn is_elf(file: &[u8]) -> bool {
    file.starts_with(b"\x7FELF")
}

/// Little-endian number of `size` bytes, if it is inside the file.
fn read(file: &[u8], at: usize, size: usize) -> Option<u32> {
    let bytes = file.get(at..at.checked_add(size)?)?;
    Some(
        bytes
            .iter()
            .rev()
            .fold(0, |value, byte| value << 8 | u32::from(*byte)),
    )
}

/// Memory contents and entry point of an executable. The error is an
/// explanation for the user.
pub fn load(file: &[u8]) -> Result<Program, &'static str> {
    const TRUNCATED: &str = "el archivo ELF está incompleto";
    if !is_elf(file) {
        return Err("el archivo no es un ELF");
    }
    if file.len() < HEADER {
        return Err(TRUNCATED);
    }
    let field = |at, size| read(file, at, size).ok_or(TRUNCATED);
    // 32 bits and little-endian.
    if file[4] != 1 || file[5] != 1 || field(18, 2)? != RISC_V {
        return Err("el ELF no es de RISC-V de 32 bits");
    }
    if field(16, 2)? != 2 {
        return Err("el ELF no es un ejecutable: falta enlazarlo sin PIE");
    }
    let flags = field(36, 4)?;
    if flags & 1 != 0 {
        return Err("el ELF usa instrucciones comprimidas; compila con -march=rv32i");
    }
    if flags & 6 != 0 {
        return Err("el ELF usa coma flotante; compila con -mabi=ilp32");
    }
    let entry = field(24, 4)?;
    let table = field(28, 4)? as usize;
    let size = field(42, 2)? as usize;
    let count = field(44, 2)? as usize;
    if count > 0 && size < SEGMENT {
        return Err("el ELF no es válido");
    }
    let mut bytes = Vec::new();
    for index in 0..count {
        let segment = table.checked_add(index * size).ok_or(TRUNCATED)?;
        let field = |offset: usize| read(file, segment.saturating_add(offset), 4).ok_or(TRUNCATED);
        if field(0)? != LOADABLE {
            continue;
        }
        let (offset, address) = (field(4)? as usize, field(8)?);
        let (in_file, in_memory) = (field(16)?, field(20)?);
        if in_file > in_memory {
            return Err("el ELF no es válido");
        }
        let end = u64::from(address) + u64::from(in_memory);
        if end > MAX_RAM_SIZE.into() {
            return Err("el programa ocupa direcciones por encima de 1 MiB");
        }
        let end = offset.checked_add(in_file as usize).ok_or(TRUNCATED)?;
        let contents = file.get(offset..end).ok_or(TRUNCATED)?;
        let start = address as usize;
        let needed = start + in_memory as usize;
        if bytes.len() < needed {
            bytes.resize(needed.next_multiple_of(4), 0);
        }
        bytes[start..start + contents.len()].copy_from_slice(contents);
    }
    if bytes.is_empty() {
        return Err("el ELF no tiene nada que cargar");
    }
    let words = bytes
        .as_chunks()
        .0
        .iter()
        .map(|word| u32::from_le_bytes(*word))
        .collect();
    Ok(Program {
        entry,
        words,
        lines: Vec::new(),
    })
}

/// Assembly text that assembles back to the same program. The error is an
/// explanation for the user.
pub fn listing(program: &Program) -> Result<String, &'static str> {
    let Program { entry, words, .. } = program;
    let end = 4 * words.len() as u32;
    if !entry.is_multiple_of(4) || *entry >= end {
        return Err("el punto de entrada del ELF está fuera del programa");
    }
    let target = |address: u32, word: u32| {
        let offset = match Instruction::decode(word)? {
            Instruction::Jal { offset, .. } | Instruction::Branch { offset, .. } => offset,
            _ => return None,
        };
        let target = address.wrapping_add_signed(offset);
        (target.is_multiple_of(4) && target < end).then_some(target)
    };
    let mut lines = (0u32..).step_by(4).zip(words.iter().copied()).peekable();
    let labels: BTreeSet<u32> = lines
        .clone()
        .filter_map(|(address, word)| target(address, word))
        .collect();
    let is_labelled = |address: u32| address == *entry || labels.contains(&address);
    let mut text = String::new();
    while let Some((address, word)) = lines.next() {
        if labels.contains(&address) {
            let _ = writeln!(text, "L_{address:05x}:");
        }
        if address == *entry {
            text.push_str("_start:\n");
        }
        text.push_str("        ");
        if word == 0 {
            let mut bytes = 4;
            while lines
                .next_if(|(address, word)| *word == 0 && !is_labelled(*address))
                .is_some()
            {
                bytes += 4;
            }
            let _ = writeln!(text, ".zero {bytes}");
            continue;
        }
        let _ = match (Instruction::decode(word), target(address, word)) {
            (Some(instruction), Some(target)) => {
                let shown = instruction.to_string();
                // The offset is always the last operand.
                let operands = shown.rsplit_once(' ').map_or("", |(before, _)| before);
                writeln!(text, "{operands} L_{target:05x}")
            }
            (Some(instruction), None) => writeln!(text, "{instruction}"),
            (None, _) => writeln!(text, ".word {word:#010x}"),
        };
    }
    Ok(text)
}
