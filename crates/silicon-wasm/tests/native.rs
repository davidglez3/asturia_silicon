//! Checks of the numeric formats that do not need a browser.

use silicon_wasm::encode::{COMPONENTS, EVENT_WORDS, STATE_WORDS, typescript, typescript_catalog};
use silicon_wasm::{Assembly, Simulator, assemble, disassemble};

/// Values in the order of the catalogue.
const SMALL: [u32; 10] = [0, 0, 4096, 0, 0, 0, 0, 0, 0, 0];
const CACHED: [u32; 10] = [0, 0, 4096, 0, 128, 16, 1, 64, 8, 2];

fn asm(source: &str) -> Assembly {
    assemble(0, source).ok().unwrap()
}

fn simulator(source: &str) -> Simulator {
    let mut s = Simulator::new(&SMALL, 100, false).ok().unwrap();
    s.load_program(&asm(source).words(), 0).ok().unwrap();
    s
}

#[test]
fn state_layout() {
    let mut s = simulator("MOV R7, #9\nCMP R7, #9\nSTORE R7, [R0 + #64]\nHALT");
    s.step_instruction();
    s.step_instruction();
    for _ in 0..3 {
        s.step_cycle();
    }
    s.step_phase();
    let state = s.state();
    assert_eq!(state.len(), STATE_WORDS);
    assert_eq!(state[28..38], [0, 8, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert!(s.pipeline().is_empty());
    assert_eq!(state[7..10], [9, 8, 0b1010]); // R7, PC and Z+C.
    assert_eq!(state[10..14], [0, 0, 3, 1]); // Running; Memory, before Settle.
    assert_eq!(state[15..20], [1, 10, 0, 2, 0]);
    assert_eq!(state[20..28], [!64, 64, 0b01, 0b10, !9, 9, 0, 0]);
    s.step_phase();
    s.step_phase();
    assert_eq!(s.read_memory(64, 4), [9, 0, 0, 0]);
    assert_eq!(s.run(100), 2);
    assert_eq!(s.state()[10], 1);
}

#[test]
fn events_are_the_most_recent() {
    let mut s = simulator("MOV R1, #5\nHALT");
    s.step_instruction();
    let events = s.events(3);
    assert_eq!(events.len(), 3 * EVENT_WORDS);
    // RegisterWritten in Writeback and Latch, during cycle 3.
    // Instruction 0, at 0, from the latch (8) to the registers (4).
    assert_eq!(
        events[..EVENT_WORDS],
        [
            9,
            0,
            3,
            0,
            8 | 4 << 8 | 2 << 16,
            0,
            0,
            8 | 4 << 8,
            1,
            0,
            5,
            0,
            0
        ]
    );
    assert_eq!(s.events(1000).len(), 12 * EVENT_WORDS);
}

#[test]
fn components_keep_their_numbers() {
    for (number, (component, _)) in COMPONENTS.into_iter().enumerate() {
        assert_eq!(component as usize, number);
    }
}

#[test]
fn the_page_uses_the_same_constants() {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../../apps/web/src/simulator");
    for (name, expected) in [
        ("protocol", typescript()),
        ("catalog", typescript_catalog()),
    ] {
        let path = format!("{folder}/{name}.generated.ts");
        if std::env::var_os("UPDATE_PROTOCOL").is_some() {
            std::fs::write(&path, &expected).unwrap();
        }
        let present = std::fs::read_to_string(&path).unwrap_or_default();
        let present = present.replace("\r\n", "\n");
        assert!(present == expected, "run with UPDATE_PROTOCOL=1");
    }
}

#[test]
fn pipeline_layout() {
    let mut s = Simulator::new(&[0, 1, 4096, 0, 0, 0, 0, 0, 0, 0], 100, false)
        .ok()
        .unwrap();
    let program = asm("LOAD R1, [R0 + #64]\nADD R2, R1, R1\nHALT");
    s.load_program(&program.words(), 0).ok().unwrap();
    for _ in 0..5 {
        s.step_cycle();
    }
    let state = s.state();
    assert_eq!(state.len(), STATE_WORDS);
    // The PC is ahead of the ADD, the next one to finish. One data stall, one
    // bus conflict and the fetch after HALT, not decoded yet.
    assert_eq!(state[28..38], [1, 4, 1, 0, 0, 0, 1, 0, 0, 0]);
    let cycles = s.pipeline();
    assert_eq!(cycles.len(), 5 * 23);
    let last = &cycles[4 * 23..];
    // Both operands come from Writeback; ADD is in Execute and LOAD, in Writeback.
    assert_eq!(last[..3], [4, 0, 0x044]);
    assert_eq!(last[11..15], [1, 4, program.words()[1], 1]);
    assert_eq!(last[19..23], [0, 0, program.words()[0], 1]);
    assert_eq!(cycles[2 * 23 + 7 + 3], 2); // Decode waited for data in cycle 2.
    assert_eq!(s.run(100), 2);
}

#[test]
fn breakpoints_are_replaced() {
    let mut s = simulator("NOP\nNOP\nNOP\nHALT");
    s.set_breakpoints(&[4, 8]);
    s.set_breakpoints(&[8]);
    assert_eq!(s.run(100), 1);
    assert_eq!(s.state()[8], 8);
    assert!(s.at_breakpoint());
    assert_eq!(s.run(100), 2);
}

#[test]
fn memory_reads_are_clipped() {
    let s = simulator("HALT");
    assert_eq!(s.read_memory(4092, 100).len(), 4);
    assert_eq!(s.read_memory(u32::MAX, u32::MAX).len(), 0);
}

#[test]
fn assembly_reports_errors() {
    let bad = asm("NOP\nMOV R9, #1");
    assert!(bad.words().is_empty() && bad.lines().is_empty());
    let errors = bad.diagnostics();
    assert_eq!((errors.len(), errors[0].line, errors[0].column), (1, 2, 5));
    assert_eq!(asm("NOP").lines(), [0, 1]);
    assert_eq!(
        disassemble(0, 0x0C81_0005).ok().unwrap().as_deref(),
        Some("MOV R1, #5")
    );
    assert_eq!(disassemble(0, 0).ok().unwrap(), None);
}

#[test]
fn lab_layout() {
    let mut lab = silicon_wasm::lab::LogicLab::new("bus").ok().unwrap();
    let text: serde_json::Value = serde_json::from_str(&lab.describe()).unwrap();
    assert_eq!(text["nets"][4], "Línea");
    assert_eq!(text["gates"][1]["inputs"], serde_json::json!([2, 3]));
    assert_eq!(lab.levels(), [0, 0, 0, 0, 2]);
    // EA rises at once and the line follows a unit later.
    assert_eq!(lab.set_input(1, true).ok().unwrap(), [1, 0, 1, 1, 1, 4, 0]);

    let mut lab = silicon_wasm::lab::CmosLab::new("nand").ok().unwrap();
    let text: serde_json::Value = serde_json::from_str(&lab.describe()).unwrap();
    assert_eq!(text["nodes"][4]["capacitance"], 10);
    assert_eq!(text["transistors"][3]["channel"], "N");
    let width = 1 + 6 + 4 + 1;
    // With both inputs low, only the two P transistors conduct.
    assert_eq!(lab.sample()[11], 0b0011);
    assert_eq!(lab.sample().len(), width);
    assert_eq!(lab.set_input(0, true).ok().unwrap().len(), 251 * width);
}

#[test]
fn hardware_layout() {
    let program = asm(
        "MOV R1, #65\nSTORE R1, [R0 - #256]\nSTORE R1, [R0 - #2044]\n\
         LOAD R2, [R0 + #64]\nLOAD R3, [R0 + #68]\nMOV R4, #7\nSTORE R4, [R0 - #240]\nHALT",
    );
    let mut s = Simulator::new(&CACHED, 100, true).ok().unwrap();
    s.load_program(&program.words(), 0).ok().unwrap();
    s.type_character(b'x');
    s.run(1000);
    let caches = s.caches();
    // Code: 8 lines of 4 words. Data: 4 sets of 2 lines of 2 words.
    let data = 7 + 8 * (3 + 4);
    assert_eq!(caches.len(), data + 7 + 8 * (3 + 2));
    // Code: two lines and six hits. Data: one line and one hit.
    assert_eq!(caches[..10], [8, 1, 4, 6, 0, 2, 0, 1, 0, 0]);
    assert_eq!(caches[data..data + 7], [4, 2, 2, 1, 0, 1, 0]);
    // 64 is in the first way of the set 0, and nothing in the second one.
    assert_eq!(caches[data + 7..data + 13], [1, 64, 0, 0, 0, 0]);
    assert_eq!(s.configuration(), CACHED);
    let devices = s.devices();
    assert_eq!(devices.len(), 12);
    // Received and free to send; one waiting; period; and one sent.
    assert_eq!(devices[..3], [3, 1, 7]);
    assert_eq!(devices[4..], [0, 2, 0, 0, 0, 0, 1, 0]);
    assert_eq!(s.console(), b"A");
    assert_eq!(s.screen().len(), 256);
    assert_eq!(s.screen()[1], 65);

    let s = Simulator::new(&SMALL, 100, false).ok().unwrap();
    assert!(s.caches().is_empty() && s.devices().is_empty() && s.screen().is_empty());
}

#[test]
fn rv32_layout() {
    let program = assemble(1, "nop\n_start: li t6, -1\nsb t6, 65(zero)\nebreak")
        .ok()
        .unwrap();
    assert_eq!(program.entry(), 4);
    let mut s = Simulator::new(&[1, 0, 4096, 0, 0, 0, 0, 0, 0, 0], 100, false)
        .ok()
        .unwrap();
    s.load_program(&program.words(), program.entry())
        .ok()
        .unwrap();
    assert_eq!(s.state()[8], 4);
    s.step_instruction();
    for _ in 0..3 {
        s.step_cycle();
    }
    s.step_phase();
    let state = s.state();
    assert_eq!(state.len(), STATE_WORDS);
    // Only the second byte takes part, and only its lines are driven.
    assert_eq!(state[38..41], [0b1101, 0b0010, 32]);
    assert_eq!(state[24..26], [0, 0xFF00]);
    assert_eq!(state[64], u32::MAX);
    let text = disassemble(1, program.words()[1]).ok().unwrap();
    assert_eq!(text.as_deref(), Some("addi t6, zero, -1"));
}
