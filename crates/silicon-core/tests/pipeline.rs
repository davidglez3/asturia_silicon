//! Timing, hazards and events of the pipeline (`docs/architecture/PIPELINE.md`).
//! The expected cycles are worked out by hand.

use silicon_core::cpu::alu::AluOp;
use silicon_core::cpu::isa::{Condition, Instruction as I, JumpTarget, Reg, Src};
use silicon_core::machine::Stage;
use silicon_core::pipeline::{Activity, HISTORY, Stats};
use silicon_core::trace::{EventKind, Operand, StallCause};
use silicon_core::{Computer, Config, Fault, Pipeline, Status, StopReason};

fn r(number: u8) -> Reg {
    Reg::new(number).unwrap()
}

fn mov(rd: u8, imm: u16) -> I {
    I::Mov {
        rd: r(rd),
        src: Src::Imm(imm),
    }
}

fn add(rd: u8, ra: u8, rb: u8) -> I {
    I::Alu {
        op: AluOp::Add,
        rd: r(rd),
        ra: r(ra),
        src: Src::Reg(r(rb)),
    }
}

fn load(rd: u8, address: i16) -> I {
    I::Load {
        rd: r(rd),
        base: r(0),
        offset: address,
    }
}

fn store(rs: u8, address: i16) -> I {
    I::Store {
        rs: r(rs),
        base: r(0),
        offset: address,
    }
}

fn build(program: &[I], forwarding: bool, wait_states: u8) -> Pipeline {
    let words: Vec<u32> = program.iter().map(|i| i.encode().unwrap()).collect();
    let config = Config {
        wait_states,
        trace_capacity: 1000,
        ..Config::default()
    };
    Pipeline::new(config, forwarding, &words).unwrap()
}

fn finish(program: &[I], forwarding: bool, wait_states: u8) -> Pipeline {
    let mut machine = build(program, forwarding, wait_states);
    assert_eq!(machine.run(1000), StopReason::Halted);
    machine
}

fn lost(data_stalls: u64, memory_waits: u64, bus_conflicts: u64, flushed: u64) -> Stats {
    Stats {
        data_stalls,
        memory_waits,
        bus_conflicts,
        flushed,
    }
}

#[test]
fn ideal_flow_finishes_one_instruction_per_cycle() {
    let machine = finish(&[I::Nop, I::Nop, I::Nop, I::Nop, I::Halt], true, 0);
    assert_eq!(machine.cycles(), 5 + 4);
    assert_eq!(machine.retired(), 5);
    // The instruction being fetched while HALT is decoded.
    assert_eq!(machine.stats(), lost(0, 0, 0, 1));
}

#[test]
fn data_dependencies() {
    let program = [mov(1, 5), add(2, 1, 1), add(3, 2, 1), I::Halt];
    let machine = finish(&program, true, 0);
    assert_eq!(machine.registers()[..4], [0, 5, 10, 15]);
    assert_eq!(machine.cycles(), 4 + 4);
    let forwards: Vec<_> = machine
        .events()
        .filter_map(|event| match event.kind {
            EventKind::Forwarded { operand, from } => Some((event.cycle, operand, from)),
            _ => None,
        })
        .collect();
    assert_eq!(
        forwards,
        [
            (3, Operand::A, Stage::Memory),
            (3, Operand::B, Stage::Memory),
            (4, Operand::A, Stage::Memory),
            (4, Operand::B, Stage::Writeback),
        ]
    );

    // Without forwarding each ADD waits two cycles for the previous result.
    let machine = finish(&program, false, 0);
    assert_eq!(machine.registers()[..4], [0, 5, 10, 15]);
    assert_eq!(machine.cycles(), 4 + 4 + 2 + 2);
    assert_eq!(machine.stats(), lost(4, 0, 0, 1));
    assert!(
        !machine
            .events()
            .any(|event| matches!(event.kind, EventKind::Forwarded { .. }))
    );
}

#[test]
fn load_use_costs_a_stall_and_the_bus_another_cycle() {
    let program = [load(1, 0x100), add(2, 1, 1), I::Nop, I::Halt];
    let machine = finish(&program, true, 0);
    // Cycle 2: ADD waits in Decode. Cycle 3: LOAD uses the bus, so nothing is fetched.
    assert_eq!(machine.stats(), lost(1, 0, 1, 1));
    assert_eq!(machine.cycles(), 4 + 4 + 1 + 1);

    // An unrelated instruction only suffers the bus conflict.
    let program = [load(1, 0x100), I::Nop, I::Nop, I::Nop, I::Halt];
    let machine = finish(&program, true, 0);
    assert_eq!(machine.stats(), lost(0, 0, 1, 1));
    assert_eq!(machine.cycles(), 5 + 4 + 1);
}

#[test]
fn a_dependent_instruction_waits_for_slow_memory() {
    let program = [
        mov(1, 7),
        store(1, 0x100),
        load(2, 0x100),
        add(3, 2, 2),
        I::Halt,
    ];
    for forwarding in [true, false] {
        for wait_states in 0..4 {
            let machine = finish(&program, forwarding, wait_states);
            assert_eq!(machine.registers()[..4], [0, 7, 7, 14]);
        }
    }
}

#[test]
fn memory_interrupts_a_fetch_in_progress() {
    // STORE: fetched in 0-2, Memory in 5-7. NOP: two of its three cycles are
    // spent in 3-4 and it starts again in 8-10. HALT: 11-13, Writeback in 17.
    let machine = finish(&[store(0, 0x100), I::Nop, I::Halt], true, 2);
    assert_eq!(machine.cycles(), 18);
    assert_eq!(machine.stats(), lost(0, 10, 3, 1));
}

#[test]
fn taken_jumps_discard_two_instructions() {
    let jump = |offset| I::Jmp(JumpTarget::Relative(offset));
    let machine = finish(&[jump(2), mov(1, 1), mov(2, 2), I::Halt], true, 0);
    assert_eq!(machine.registers(), &[0; 8]);
    assert_eq!(machine.cycles(), 2 + 4 + 2);
    assert_eq!(machine.stats(), lost(0, 0, 0, 3));

    // Not taken: no cost. The flags of CMP are forwarded.
    let compare = I::Cmp {
        ra: r(0),
        src: Src::Imm(1),
    };
    let branch = I::Branch {
        condition: Condition::Eq,
        offset: 1,
    };
    let program = [compare, branch, mov(1, 1), I::Halt];
    let machine = finish(&program, true, 0);
    assert_eq!(machine.registers()[1], 1);
    assert_eq!(machine.cycles(), 4 + 4);
    // Without forwarding the branch waits for the flags.
    let machine = finish(&program, false, 0);
    assert_eq!(machine.cycles(), 4 + 4 + 2);
}

#[test]
fn wrong_path_has_no_effects() {
    let program = [
        I::Jmp(JumpTarget::Relative(2)),
        store(0, 0x101),
        I::Halt,
        mov(1, 9),
        I::Halt,
    ];
    let machine = finish(&program, true, 0);
    assert_eq!(machine.registers()[1], 9);
    assert_eq!(machine.retired(), 3);
}

#[test]
fn faults_are_precise() {
    // The STORE and the MOV are already in the pipeline when the LOAD fails.
    let program = [mov(1, 1), load(2, 2), store(1, 0x100), mov(1, 2), I::Halt];
    let mut machine = build(&program, true, 0);
    let fault = Fault::DataMisaligned { address: 2 };
    assert_eq!(machine.run(100), StopReason::Faulted(fault));
    assert_eq!(machine.registers()[1], 1);
    assert_eq!(machine.ram().read(0x100), Ok(0));
    assert_eq!((machine.pc(), machine.retired()), (4, 1));
    // STORE, MOV and the fetch that was waiting for the bus.
    assert_eq!(machine.stats(), lost(0, 0, 0, 3));
    let before = machine.clone();
    machine.step_instruction();
    assert_eq!(machine, before);
}

#[test]
fn a_store_can_change_the_following_instruction() {
    let new = mov(3, 7).encode().unwrap();
    let program = [
        I::MovHi {
            rd: r(1),
            imm: (new >> 16) as u16,
        },
        I::Alu {
            op: AluOp::Or,
            rd: r(1),
            ra: r(1),
            src: Src::Imm(new as u16),
        },
        store(1, 12),
        mov(3, 1),
        I::Halt,
    ];
    let machine = finish(&program, true, 0);
    assert_eq!(machine.registers()[3], 7);
}

#[test]
fn breakpoints_stop_when_everything_before_has_finished() {
    let mut machine = build(&[mov(1, 1), mov(2, 2), mov(3, 3), I::Halt], true, 0);
    machine.set_breakpoint(8);
    assert_eq!(machine.run(100), StopReason::Breakpoint);
    assert_eq!(machine.registers()[..4], [0, 1, 2, 0]);
    assert_eq!(machine.instruction_address(), 8);
    assert_eq!(machine.run(100), StopReason::Halted);

    // Every turn of a loop of one instruction.
    let mut machine = build(&[I::Jmp(JumpTarget::Relative(-1))], true, 0);
    machine.set_breakpoint(0);
    for turn in 0..3 {
        assert_eq!(machine.run(100), StopReason::Breakpoint);
        assert_eq!(machine.retired(), turn);
    }
}

#[test]
fn history_shows_what_each_stage_did() {
    let mut machine = build(&[load(1, 0x100), add(2, 1, 1), I::Halt], true, 0);
    assert!(machine.history().is_empty());
    machine.step_phase();
    assert_eq!(machine.history().len(), 1);
    machine.run(100);
    let history = machine.history();
    assert_eq!(history.len() as u64, machine.cycles());

    use Activity::*;
    let row = |id: u32| -> Vec<(u64, usize, Activity)> {
        let mut row = Vec::new();
        for view in &history {
            for (stage, seen) in view.stages.iter().enumerate() {
                if seen.activity != Empty && seen.id == id {
                    row.push((view.cycle, stage, seen.activity));
                }
            }
        }
        row
    };
    let data = Stalled(StallCause::Data);
    let bus = Stalled(StallCause::Bus);
    assert_eq!(
        row(0),
        (0..5).map(|n| (n, n as usize, Active)).collect::<Vec<_>>()
    );
    assert_eq!(
        row(1),
        [
            (1, 0, Active),
            (2, 1, data),
            (3, 1, Active),
            (4, 2, Active),
            (5, 3, Active),
            (6, 4, Active)
        ]
    );
    assert_eq!(row(2)[..3], [(2, 0, Blocked), (3, 0, bus), (4, 0, Active)]);
    assert_eq!(
        history[4].forwarded,
        [Some(Stage::Writeback), Some(Stage::Writeback), None]
    );

    machine.load_program(&[0x8001_FFFF]).unwrap();
    machine.run(100);
    let history = machine.history();
    assert_eq!(history.len(), HISTORY);
    assert_eq!((history[0].cycle, history[15].cycle), (84, 99));
}

#[test]
fn is_deterministic_at_any_step_size() {
    let program = [
        mov(1, 3),
        store(1, 0x80),
        load(2, 0x80),
        add(3, 2, 1),
        I::Halt,
    ];
    let mut by_run = build(&program, true, 2);
    let mut by_phase = by_run.clone();
    by_run.run(1000);
    while by_phase.status() == Status::Running {
        by_phase.step_phase();
    }
    assert_eq!(by_run, by_phase);
    assert_eq!(by_run.state_hash(), by_phase.state_hash());
    by_run.reset();
    assert_ne!(by_run.state_hash(), by_phase.state_hash());
    assert_eq!(by_run, build(&program, true, 2));
}
