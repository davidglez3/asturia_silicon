//! Syntax, encoding and diagnostics of the assembler.

use silicon_asm::{SourceLine, assemble};
use silicon_core::cpu::isa::Instruction;

fn words(source: &str) -> Vec<u32> {
    assemble(source)
        .unwrap_or_else(|errors| panic!("{source}: {errors:?}"))
        .words
}

/// `(line, column)` of every diagnostic.
fn errors(source: &str) -> Vec<(u32, u32)> {
    let diagnostics = assemble(source).expect_err(source);
    diagnostics.iter().map(|d| (d.line, d.column)).collect()
}

#[test]
fn reference_encodings() {
    let source = "HALT\nMOV R1, #5\nADD R1, R2, R3\nSTORE R1, [R2 + #8]\nyo: JMP yo";
    assert_eq!(
        words(source),
        [
            0x0800_0000,
            0x0C81_0005,
            0x40A6_0000,
            0x24A1_0008,
            0x8001_FFFF
        ]
    );
}

/// Disassembled text assembles back to the same word, for every legal
/// combination of the upper 16 bits and representative immediates.
#[test]
fn disassembly_round_trip() {
    for imm in [0u32, 1, 31, 32, 0x7FFF, 0x8000, 0xFFFF] {
        let legal: Vec<u32> = (0..=0xFFFFu32)
            .map(|upper| upper << 16 | imm)
            .filter(|word| Instruction::decode(*word).is_ok())
            .collect();
        let text: Vec<String> = legal
            .iter()
            .map(|word| Instruction::decode(*word).unwrap().to_string())
            .collect();
        assert!(legal.len() > 400);
        assert_eq!(words(&text.join("\n")), legal);
    }
}

#[test]
fn free_format() {
    let reference = words("LOAD R1, [R2 + #4]\nJEQ #-1");
    assert_eq!(
        words("  load r1,[r2+#0x4];x\r\n\n ; nada\n\tJeq   #-0b1  "),
        reference
    );
    assert_eq!(words("LOAD R1, [R2 - #4]"), words("LOAD R1, [R2 + #-4]"));
    assert_eq!(words("LOAD R1, [ R2 - # 4 ]"), words("LOAD R1, [R2 - #4]"));
    assert_eq!(words("MOV R1, # 5"), words("MOV R1, #5"));
    assert_eq!(words(""), []);
    assert_eq!(words("solo:"), []);
}

#[test]
fn labels_and_directives() {
    let program = assemble(
        "inicio: otra:\n JMP datos\n LI R1, datos\n.org 0x14\ndatos: .word inicio\n.WORD datos\n JNE otra",
    )
    .unwrap();
    assert_eq!(program.words.len(), 8);
    assert_eq!(program.words[0], words("JMP #4")[0]);
    assert_eq!(program.words[1..3], words("MOV R1, #0x14\nMOVHI R1, #0"));
    assert_eq!(program.words[3..7], [0, 0, 0, 0x14]);
    assert_eq!(program.words[7], words("JNE #-8")[0]);
    let lines: Vec<_> = program
        .lines
        .iter()
        .map(|SourceLine { address, line }| (*address, *line))
        .collect();
    assert_eq!(
        lines,
        [(0, 2), (4, 3), (8, 3), (0x14, 5), (0x18, 6), (0x1C, 7)]
    );
    // Labels distinguish case.
    assert_eq!(words("a: A: JMP A").len(), 1);
}

#[test]
fn constants() {
    assert_eq!(
        words(".word -1\n.word 0xFFFFFFFF\n.word -2147483648"),
        [u32::MAX, u32::MAX, 1 << 31]
    );
    assert_eq!(words("LI R1, #-2"), words("MOV R1, #-2\nMOVHI R1, #0xFFFF"));
    assert_eq!(
        words("LI R1, #0xDEADBEEF"),
        words("MOV R1, #-16657\nMOVHI R1, #0xDEAD")
    );
}

#[test]
fn immediate_limits() {
    for valid in [
        "MOV R1, #32767",
        "MOV R1, #-32768",
        "AND R1, R1, #65535",
        "MOVHI R1, #65535",
        "SHL R1, R1, #31",
        "LOAD R1, [R1 - #32768]",
        "JMP #32767",
        ".org 1048572\nNOP",
    ] {
        words(valid);
    }
    for (invalid, column) in [
        ("MOV R1, #32768", 9),
        ("MOV R1, #-32769", 9),
        ("ADD R1, R1, #65535", 13),
        ("AND R1, R1, #-1", 13),
        ("AND R1, R1, #65536", 13),
        ("MOVHI R1, #-1", 11),
        ("SHL R1, R1, #32", 13),
        ("SHR R1, R1, #-1", 13),
        ("LOAD R1, [R1 + #32768]", 14),
        ("LOAD R1, [R1 - #32769]", 14),
        ("LOAD R1, [R1 - #-1]", 17),
        ("JMP #32768", 5),
        (".word 4294967296", 7),
        (".word -2147483649", 7),
        ("LI R1, #99999999999999999999", 9),
        (".org 2", 6),
        (".org -4", 6),
        (".org 1048580", 6),
        (".org 1048576\nNOP", 0),
    ] {
        let found = errors(invalid);
        assert_eq!(found.len(), 1, "{invalid}");
        if column > 0 {
            assert_eq!(found[0], (1, column), "{invalid}");
        }
    }
}

#[test]
fn syntax_errors_point_at_the_problem() {
    for (source, column) in [
        ("FOO R1", 1),
        ("MOV R8, #1", 5),
        ("MOV R1 #1", 8),
        ("MOV R1, 1", 9),
        ("MOV R1, #", 10),
        ("MOV R1, #0x", 10),
        ("MOV R1, #0b2", 10),
        ("MOV R1, #1a", 10),
        ("MOV R1, #- 1", 10),
        ("NOP NOP", 5),
        ("NOT R1, #1", 9),
        ("LOAD R1, R2", 10),
        ("LOAD R1, [R2", 13),
        ("STORE R1, [R2 + R3]", 17),
        ("JEQ R1", 5),
        ("JMP", 4),
        ("JMP nada", 5),
        ("ADD R1, R2", 11),
        ("mov: NOP", 1),
        ("r3: NOP", 1),
        ("1a: NOP", 1),
        (".text", 1),
        ("?", 1),
        (":", 1),
        (".word", 6),
        (".org 4 4", 8),
        ("LI R1, [R2]", 8),
        ("NOP ñ", 5),
        ("ñ: NOP", 1),
        ("a: a: NOP", 4),
    ] {
        assert_eq!(errors(source), [(1, column)], "{source}");
    }
    // Columns count UTF-16 units: the emoji takes two.
    assert_eq!(errors("NOP 😀"), [(1, 5)]);
}

#[test]
fn every_error_is_reported_in_order() {
    let source = "JMP perdida\nMOV R9, #1\nNOP\nfin: NOP\nfin: NOP\nLI R1, otra";
    assert_eq!(errors(source), [(1, 5), (2, 5), (5, 1), (6, 8)]);
    // Labels after the limit are not reported as undefined.
    assert_eq!(errors("JMP fin\n.org 1048576\nNOP\nfin: HALT"), [(3, 1)]);
    let message = &assemble("JMP perdida").unwrap_err()[0];
    assert_eq!(
        message.to_string(),
        "1:5: la etiqueta «perdida» no está definida"
    );
}

#[test]
fn jump_range() {
    // The label is 32768 instructions after the one following the jump.
    let far = |address: u32| format!("JMP lejos\n.org {address}\nlejos: NOP");
    let last = 4 + 32767 * 4;
    assert_eq!(words(&far(last))[0], words("JMP #32767")[0]);
    assert_eq!(errors(&far(last + 4)), [(1, 5)]);
}

/// Random text must never panic, whatever its position in UTF-8.
#[test]
fn arbitrary_text_never_panics() {
    const PIECES: [&str; 28] = [
        "MOV",
        "LOAD",
        "LI",
        "JMP",
        ".org",
        ".word",
        "R1",
        "R9",
        "#",
        "-",
        "+",
        "[",
        "]",
        ",",
        ":",
        ";",
        " ",
        "\n",
        "0x",
        "0b1",
        "4",
        "99999999999999999999",
        "ñ",
        "😀",
        "a",
        "\t",
        ".",
        "\r",
    ];
    let mut state = 1u64;
    for _ in 0..50_000 {
        let mut source = String::new();
        for _ in 0..12 {
            state = state
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            source.push_str(PIECES[(state >> 33) as usize % PIECES.len()]);
        }
        if let Err(errors) = assemble(&source) {
            assert!(errors.iter().all(|e| e.line >= 1 && e.column >= 1));
        }
    }
}
