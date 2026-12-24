//! Checks of the numeric formats that do not need a browser.

use silicon_wasm::encode::EVENT_WORDS;
use silicon_wasm::{Simulator, assemble, disassemble};

fn simulator(source: &str) -> Simulator {
    let mut s = Simulator::new(1024, 0, 100).ok().unwrap();
    s.load_program(&assemble(source).words()).ok().unwrap();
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
    assert_eq!(state.len(), 28);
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
    assert_eq!(events[..8], [7 + 2, 0, 3, 0, 8 | 4 << 8 | 2 << 16, 1, 0, 5]);
    assert_eq!(s.events(1000).len(), 12 * EVENT_WORDS);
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
    assert_eq!(s.read_memory(1020, 100).len(), 4);
    assert_eq!(s.read_memory(u32::MAX, u32::MAX).len(), 0);
}

#[test]
fn assembly_reports_errors() {
    let bad = assemble("NOP\nMOV R9, #1");
    assert!(bad.words().is_empty() && bad.lines().is_empty());
    let errors = bad.diagnostics();
    assert_eq!((errors.len(), errors[0].line, errors[0].column), (1, 2, 5));
    assert_eq!(assemble("NOP").lines(), [0, 1]);
    assert_eq!(disassemble(0x0C81_0005).as_deref(), Some("MOV R1, #5"));
    assert_eq!(disassemble(0), None);
}
