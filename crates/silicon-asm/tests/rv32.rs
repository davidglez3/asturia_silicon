//! RV32I assembler, compared with LLVM, and the ELF loader.

use silicon_asm::{Program, assemble_for, elf};
use silicon_core::cpu::operation::Isa;
use silicon_core::cpu::rv32::Instruction;
use silicon_core::{Computer, Config, Machine, StopReason};

const SOURCE: &str = include_str!("fixtures/rv32.s");
const ELF: &[u8] = include_bytes!("fixtures/rv32.elf");

fn assemble(source: &str) -> Program {
    assemble_for(Isa::Rv32i, source).unwrap_or_else(|errors| panic!("{errors:?}"))
}

#[test]
fn produces_the_same_bytes_as_llvm() {
    let ours = assemble(SOURCE);
    let theirs = elf::load(ELF).unwrap();
    for (index, (a, b)) in ours.words.iter().zip(&theirs.words).enumerate() {
        let address = 4 * index as u32;
        let line = ours.lines.iter().rfind(|line| line.address <= address);
        let text = line.map(|line| SOURCE.lines().nth(line.line as usize - 1));
        assert_eq!(a, b, "{address:#x} {a:#010x} {b:#010x}: {text:?}");
    }
    assert_eq!(ours.words.len(), theirs.words.len());
    assert_eq!(ours.entry, theirs.entry);
    assert_eq!(ours.entry, 20);
}

/// `(line, column)` of every diagnostic.
fn errors(source: &str) -> Vec<(u32, u32)> {
    let diagnostics = assemble_for(Isa::Rv32i, source).expect_err(source);
    diagnostics.iter().map(|d| (d.line, d.column)).collect()
}

fn message(source: &str) -> String {
    let diagnostics = assemble_for(Isa::Rv32i, source).expect_err(source);
    diagnostics[0].message.clone()
}

fn run(source: &str) -> Machine {
    let program = assemble(source);
    let config = Config {
        isa: Isa::Rv32i,
        ..Config::default()
    };
    let mut machine = Machine::new(config, &[]).unwrap();
    machine.load_image(&program.words, program.entry).unwrap();
    assert_eq!(machine.run(100_000), StopReason::Halted, "{source}");
    machine
}

/// Disassembled text assembles back to the same word.
#[test]
fn disassembly_round_trip() {
    let mut state = 7u64;
    let mut words = Vec::new();
    while words.len() < 20_000 {
        state = state.wrapping_mul(0x5851_F42D_4C95_7F2D).wrapping_add(1);
        // Low bits 11: the others are never RV32I.
        let word = (state >> 32) as u32 | 3;
        if Instruction::decode(word).is_some() {
            words.push(word);
        }
    }
    words.extend([0x73, 0x10_0073, 0x3020_0073, 0x0FF0_000F]);
    let text: Vec<String> = words
        .iter()
        .map(|word| Instruction::decode(*word).unwrap().to_string())
        .collect();
    assert_eq!(assemble(&text.join("\n")).words, words);
}

#[test]
fn li_loads_any_value() {
    for value in [
        0,
        1,
        2047,
        2048,
        4095,
        4096,
        0x7FFF_F800,
        0x8000_0000,
        0xFFFF_F7FF,
        u32::MAX,
    ] {
        let machine = run(&format!(
            "li a0, {value:#x}\nli a1, {}\nebreak",
            value as i32
        ));
        assert_eq!(machine.registers()[10..12], [value; 2]);
    }
}

#[test]
fn diagnostics_point_at_the_problem() {
    assert_eq!(errors("addi a0, a1, 2048"), [(1, 14)]);
    assert_eq!(errors("addi a0, a1, -2049"), [(1, 14)]);
    assert_eq!(errors("slli a0, a0, 32"), [(1, 14)]);
    assert_eq!(errors("srai a0, a0, -1"), [(1, 14)]);
    assert_eq!(errors("lui a0, 0x100000"), [(1, 9)]);
    assert_eq!(errors("lui a0, -1"), [(1, 9)]);
    assert_eq!(errors("beq a0, a1, 3"), [(1, 13)]);
    assert_eq!(
        errors("nop\nadd a0, a1\nfoo\nj nada"),
        [(2, 11), (3, 1), (4, 3)]
    );
    assert_eq!(errors("a: nop\na: nop"), [(2, 1)]);
    assert_eq!(errors("nop; nop; add a0 a1"), [(1, 18)]);
    assert_eq!(errors("/* ñ */ j x"), [(1, 11)]);
    assert_eq!(errors("j 1b"), [(1, 3)]);
    assert_eq!(errors(".byte 256"), [(1, 7)]);
    assert_eq!(errors(".byte 1\nnop"), [(2, 1)]);
    assert_eq!(errors(".bss\n.word 1"), [(2, 7)]);
    assert_eq!(errors(".ascii \"abc"), [(1, 12)]);
    assert_eq!(errors("li a0, etiqueta"), [(1, 8)]);
    assert_eq!(errors(".set a, b\n.set b, a\n.word a"), [(3, 7)]);
    assert_eq!(errors("lw a0, %pcrel_lo(x)(a0)\nx: nop"), [(1, 8)]);
    assert_eq!(errors("sub a0, a1, 5"), [(1, 13)]);
    assert_eq!(errors("sw a0, x"), [(1, 9)]);
    assert_eq!(errors(".zero 1048577"), [(1, 7)]);
    assert_eq!(errors(".zero 1048576\n.zero 1048576"), [(2, 1)]);
    // Each instruction admits only some parts of an address.
    for source in [
        "x: lui a0, x",
        "x: auipc a0, x",
        "x: auipc a0, %hi(x)",
        "x: lui a0, %pcrel_hi(x)",
        "x: lw a0, %lo(x)",
        "x: la a0, %hi(x)",
        "x: call %lo(x)",
        "x: j %hi(x)",
        "x: beq a0, a1, %lo(x)",
        "x: addi a0, a0, %hi(x)",
        "x: slli a0, a0, %lo(x)",
        "sltui a0, a1, 5",
        "subi a0, a1, 5",
        "x: .word x+x",
        "x: .word -x",
        ".popsection",
        ".section .boot",
    ] {
        assert_eq!(errors(source).len(), 1, "{source}");
    }
    // Neither the stack nor the time grow without limit.
    let nested = format!("li a0, {}1{}", "(".repeat(5000), ")".repeat(5000));
    assert!(message(&nested).contains("paréntesis"));
    let doubled = format!("a: .set b, a+a\n{}.word b", ".set b, b+b\n".repeat(200));
    assert!(message(&doubled).contains("demasiado grande"));
    assert!(message("mul a0, a1, a2").contains("extensión M"));
    assert!(message("csrr a0, mstatus").contains("Zicsr"));
    assert!(message("beq a0, a1, 5000").contains("entre -4096 y 4094"));
    assert!(message("beq a0, a1, 3").contains("múltiplo de 2"));
    // Far destinations.
    assert!(message("beq a0, a1, x\n.zero 5000\n.align 2\nx: nop").contains("distancia"));
}

#[test]
fn strange_input_does_not_panic() {
    let pieces = [
        "\\",
        "\"",
        "'",
        "%",
        "(",
        ")",
        ",",
        ";",
        "/*",
        "*/",
        "#",
        "1",
        "1b",
        "1f",
        ":",
        "=",
        ".",
        ".word",
        ".align",
        ".ascii",
        "a0",
        "x",
        "li",
        "lw",
        "add",
        "beq",
        "la",
        "%hi",
        "0x",
        "ñ",
        "\n",
        " ",
        "-",
        "+",
        ".set",
        ".section",
        "'\\",
        "\\x",
        ".zero",
        "4294967295",
        "@",
    ];
    let mut state = 1u64;
    for _ in 0..20_000 {
        let mut source = String::new();
        for _ in 0..8 {
            state = state.wrapping_mul(0x5851_F42D_4C95_7F2D).wrapping_add(1);
            source.push_str(pieces[(state >> 40) as usize % pieces.len()]);
            if state >> 60 > 7 {
                source.push(' ');
            }
        }
        let _ = assemble_for(Isa::Rv32i, &source);
    }
}

#[test]
fn damaged_executables_are_rejected() {
    assert!(elf::load(ELF).is_ok());
    for length in 0..ELF.len() {
        // Without its end it may still be complete, but it never panics.
        let _ = elf::load(&ELF[..length]);
    }
    assert!(elf::load(&ELF[..60]).is_err());
    for at in 0..200 {
        for value in [0, 1, 0x7F, 0x80, 0xFF] {
            let mut damaged = ELF.to_vec();
            damaged[at] = value;
            let _ = elf::load(&damaged);
        }
    }
    let with = |at: usize, value: u8| {
        let mut other = ELF.to_vec();
        other[at] = value;
        elf::load(&other).unwrap_err()
    };
    assert!(with(4, 2).contains("32 bits"));
    assert!(with(18, 62).contains("RISC-V"));
    assert!(with(16, 3).contains("PIE"));
    assert!(with(36, 1).contains("comprimidas"));
    assert!(with(36, 4).contains("coma flotante"));
}

#[test]
fn unknown_sections_follow_their_attributes() {
    let source = "
        .section .tabla, \"a\"
        .word 5
        .section .boot, \"ax\", @progbits
_start: lw a0, uno
        lw a1, dos
        .section .hueco, \"aw\", @nobits
hueco:  .zero 4
        .section .init_array, \"aw\"
uno:    .word 1
        .section .propia, \"aw\"
dos:    .word 2
        .section .nota, \"\"
        .word 9
        .section .boot
        ebreak";
    assert_eq!(run(source).registers()[10..12], [1, 2]);
    // Code, tables, data and space, each in a multiple of 16.
    let words = assemble(source).words;
    assert_eq!(
        (words[8], &words[12..14], words.len()),
        (5, &[1, 2][..], 17)
    );
    // `beq` to a distance: LLVM uses two instructions here.
    let words = assemble("a: nop\nb: beq a0, a1, b-a").words;
    assert_eq!(words[1], 0x00B5_0263);
}

/// What Clang produces for a C function, with its directives.
#[test]
fn accepts_compiler_output() {
    let source = "
        .attribute	4, 16
        .attribute	5, \"rv32i2p1\"
        .file	\"suma.c\"
        .text
        .globl	suma                            # -- Begin function suma
        .p2align	2
        .type	suma,@function
suma:                                   # @suma
        .cfi_startproc
# %bb.0:
        blez	a1, .LBB0_4
# %bb.1:
        li	a2, 0
.LBB0_2:                                # =>This Inner Loop Header: Depth=1
        lw	a3, 0(a0)
        addi	a1, a1, -1
        add	a2, a3, a2
        addi	a0, a0, 4
        bnez	a1, .LBB0_2
# %bb.3:
        mv	a0, a2
        ret
.LBB0_4:
        li	a0, 0
        ret
.Lfunc_end0:
        .size	suma, .Lfunc_end0-suma
        .cfi_endproc
                                        # -- End function
        .globl _start
_start: la sp, pila
        la a0, datos
        li a1, 4
        call suma
        ebreak
        .section	.rodata,\"a\",@progbits
datos:  .word	1, 2, 3, 4
        .bss
        .zero 64
pila:
        .ident	\"clang\"
        .section	\".note.GNU-stack\",\"\",@progbits
        .addrsig
";
    assert_eq!(run(source).registers()[10], 10);
}

#[test]
fn an_executable_can_be_listed_and_assembled_again() {
    let program = elf::load(ELF).unwrap();
    let text = elf::listing(&program).unwrap();
    assert!(text.contains("_start:") && text.contains(".zero"));
    let again = assemble(&text);
    assert_eq!(again.words, program.words);
    assert_eq!(again.entry, program.entry);

    let outside = Program {
        entry: 1 << 20,
        ..program
    };
    assert!(elf::listing(&outside).is_err());
}
