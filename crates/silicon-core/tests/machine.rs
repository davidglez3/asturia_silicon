//! Behaviour of the machine: timing, faults, stepping, trace and determinism.

use silicon_core::bus::{Driver, Lines, control};
use silicon_core::cpu::alu::{AluOp, Flags};
use silicon_core::cpu::isa::{Condition, Instruction as I, JumpTarget, Reg, Src};
use silicon_core::machine::{MAX_RAM_SIZE, MAX_TRACE_CAPACITY, MicroPhase, Stage};
use silicon_core::trace::{Component, EventKind, Input, Operand};
use silicon_core::{Computer, Config, ConfigError, Fault, Machine, Status, StopReason};

fn r(n: u8) -> Reg {
    Reg::new(n).unwrap()
}

fn mov(rd: u8, imm: i16) -> I {
    I::Mov {
        rd: r(rd),
        src: Src::Imm(imm as u16),
    }
}

fn alu(op: AluOp, rd: u8, ra: u8, imm: i16) -> I {
    I::Alu {
        op,
        rd: r(rd),
        ra: r(ra),
        src: Src::Imm(imm as u16),
    }
}

fn words(program: &[I]) -> Vec<u32> {
    program.iter().map(|i| i.encode().unwrap()).collect()
}

fn machine(config: Config, program: &[I]) -> Machine {
    Machine::new(config, &words(program)).unwrap()
}

fn traced() -> Config {
    Config {
        trace_capacity: 1000,
        ..Config::default()
    }
}

/// Adds 10 + 9 + ... + 1 and stores the result at address 0x100.
fn sum_loop() -> Vec<I> {
    vec![
        mov(0, 0),
        mov(1, 10),
        I::Alu {
            op: AluOp::Add,
            rd: r(0),
            ra: r(0),
            src: Src::Reg(r(1)),
        },
        alu(AluOp::Sub, 1, 1, 1),
        I::Branch {
            condition: Condition::Ne,
            offset: -3,
        },
        I::Store {
            rs: r(0),
            base: r(1),
            offset: 0x100,
        },
        I::Load {
            rd: r(2),
            base: r(1),
            offset: 0x100,
        },
        I::Halt,
    ]
}

#[test]
fn runs_a_loop() {
    let mut m = machine(Config::default(), &sum_loop());
    assert_eq!(m.run(10_000), StopReason::Halted);
    assert_eq!(m.registers()[..3], [55, 0, 55]);
    assert_eq!(m.ram().read(0x100), Ok(55));
    assert_eq!(m.pc(), 28);
    assert_eq!(m.retired(), 2 + 3 * 10 + 3);
    // 2 MOV, 10 x (ADD + SUB + JNE), STORE, LOAD and HALT.
    assert_eq!(m.cycles(), 2 * 4 + 10 * (4 + 4 + 3) + 4 + 5 + 3);
}

#[test]
fn cycle_table() {
    let load = I::Load {
        rd: r(1),
        base: r(0),
        offset: 0,
    };
    let store = I::Store {
        rs: r(1),
        base: r(0),
        offset: 64,
    };
    let branch = |condition| I::Branch {
        condition,
        offset: 5,
    };
    let cases = [
        (I::Nop, 3, 1),
        (I::Halt, 3, 1),
        (
            I::Cmp {
                ra: r(0),
                src: Src::Imm(0),
            },
            3,
            1,
        ),
        (I::Jmp(JumpTarget::Relative(2)), 3, 1),
        (branch(Condition::Eq), 3, 1), // Not taken after reset.
        (branch(Condition::Ne), 3, 1), // Taken after reset.
        (mov(1, 1), 4, 1),
        (I::MovHi { rd: r(1), imm: 1 }, 4, 1),
        (alu(AluOp::Add, 1, 1, 1), 4, 1),
        (alu(AluOp::Shl, 1, 1, 1), 4, 1),
        (I::Not { rd: r(1), ra: r(1) }, 4, 1),
        (store, 4, 2),
        (load, 5, 2),
    ];
    for (instruction, base, accesses) in cases {
        for wait_states in [0u8, 1, 3, 255] {
            let mut m = machine(
                Config {
                    wait_states,
                    ..Config::default()
                },
                &[instruction],
            );
            m.step_instruction();
            assert_eq!(m.retired(), 1);
            assert_eq!(
                m.cycles(),
                base + accesses * u64::from(wait_states),
                "{instruction:?}"
            );
        }
    }
}

#[test]
fn builds_32_bit_constants() {
    let mut m = machine(
        Config::default(),
        &[
            mov(1, 0xBEEFu16 as i16),
            I::MovHi {
                rd: r(1),
                imm: 0xDEAD,
            },
            I::Halt,
        ],
    );
    m.step_instruction();
    assert_eq!(m.registers()[1], 0xFFFF_BEEF);
    m.run(100);
    assert_eq!(m.registers()[1], 0xDEAD_BEEF);
}

#[test]
fn faults_are_precise() {
    let load = |offset| I::Load {
        rd: r(3),
        base: r(0),
        offset,
    };
    let store = |offset| I::Store {
        rs: r(3),
        base: r(0),
        offset,
    };
    let small = Config {
        ram_size: 32,
        ..Config::default()
    };
    let cases = [
        (load(2), Fault::DataMisaligned { address: 2 }, 4),
        (store(33), Fault::DataMisaligned { address: 33 }, 4), // Alignment goes first.
        (load(32), Fault::DataOutOfRange { address: 32 }, 4),
        (
            store(-4),
            Fault::DataOutOfRange {
                address: 0xFFFF_FFFC,
            },
            4,
        ),
    ];
    for (instruction, fault, cycles) in cases {
        for wait_states in [0, 5] {
            let program = [
                mov(3, 7),
                I::Cmp {
                    ra: r(3),
                    src: Src::Imm(9),
                },
                instruction,
            ];
            let mut m = machine(
                Config {
                    wait_states,
                    ..small
                },
                &program,
            );
            m.step_instruction();
            m.step_instruction();
            let before = m.clone();
            m.step_instruction();
            assert_eq!(m.status(), Status::Faulted(fault));
            assert_eq!(m.pc(), 8);
            assert_eq!(m.registers(), before.registers());
            assert_eq!(m.flags(), before.flags());
            assert_eq!(m.ram(), before.ram());
            assert_eq!(m.retired(), 2);
            // An invalid access is rejected in its first cycle, without waits.
            assert_eq!(
                m.cycles() - before.cycles(),
                cycles + u64::from(wait_states)
            );
        }
    }
}

#[test]
fn fetch_and_decode_faults() {
    let mut illegal = Machine::new(Config::default(), &[]).unwrap();
    assert_eq!(
        illegal.run(100),
        StopReason::Faulted(Fault::IllegalInstruction { word: 0 })
    );
    assert_eq!((illegal.cycles(), illegal.retired()), (2, 0));

    let jump = I::Jmp(JumpTarget::Register(r(1)));
    let config = Config {
        ram_size: 32,
        ..Config::default()
    };
    for (target, fault) in [
        (6, Fault::FetchMisaligned { address: 6 }),
        (32, Fault::FetchOutOfRange { address: 32 }),
        (
            -4,
            Fault::FetchOutOfRange {
                address: 0xFFFF_FFFC,
            },
        ),
    ] {
        let mut m = machine(config, &[mov(1, target), jump]);
        assert_eq!(m.run(100), StopReason::Faulted(fault));
        assert_eq!(m.pc(), i32::from(target) as u32);
        assert_eq!((m.cycles(), m.retired()), (4 + 3 + 1, 2)); // The jump itself completes.
    }

    // Running past the last word of memory.
    let mut end = machine(
        Config {
            ram_size: 4,
            ..Config::default()
        },
        &[I::Nop],
    );
    assert_eq!(
        end.run(100),
        StopReason::Faulted(Fault::FetchOutOfRange { address: 4 })
    );
}

#[test]
fn stopped_machines_do_not_change() {
    for program in [vec![I::Halt], vec![]] {
        let mut m = machine(traced(), &program);
        m.run(100);
        assert_ne!(m.status(), Status::Running);
        let before = m.clone();
        m.step_phase();
        m.step_cycle();
        m.step_instruction();
        m.run(100);
        assert_eq!(m, before);
    }
}

#[test]
fn programs_can_modify_themselves() {
    let halt = I::Halt.encode().unwrap();
    let mut m = machine(
        Config::default(),
        &[
            I::MovHi {
                rd: r(1),
                imm: (halt >> 16) as u16,
            },
            I::Store {
                rs: r(1),
                base: r(0),
                offset: 8,
            },
            I::Jmp(JumpTarget::Relative(-1)),
        ],
    );
    assert_eq!(m.run(100), StopReason::Halted);
    assert_eq!(m.pc(), 8);
}

#[test]
fn every_way_of_stepping_is_equivalent() {
    for wait_states in [0, 2] {
        let config = Config {
            wait_states,
            ..traced()
        };
        let reference = {
            let mut m = machine(config, &sum_loop());
            m.run(u64::MAX);
            m
        };
        let steppers: [fn(&mut Machine); 4] = [
            Machine::step_phase,
            Machine::step_cycle,
            Machine::step_instruction,
            |m| {
                m.run(7);
            },
        ];
        for step in steppers {
            let mut m = machine(config, &sum_loop());
            while m.status() == Status::Running {
                step(&mut m);
            }
            assert_eq!(m, reference);
            assert_eq!(m.state_hash(), reference.state_hash());
        }
    }
}

#[test]
fn partial_steps_finish_the_current_unit() {
    let mut m = machine(Config::default(), &sum_loop());
    m.step_phase();
    assert_eq!((m.phase(), m.cycles()), (MicroPhase::Settle, 0));
    m.step_cycle();
    assert_eq!(
        (m.stage(), m.phase(), m.cycles()),
        (Stage::Decode, MicroPhase::Drive, 1)
    );
    m.step_instruction();
    assert_eq!((m.pc(), m.retired(), m.cycles()), (4, 1, 4));
}

#[test]
fn snapshots_and_reset_restore_execution() {
    let mut m = machine(traced(), &sum_loop());
    let initial = m.clone();
    m.run(41);
    let snapshot = m.clone();
    m.run(u64::MAX);
    let mut resumed = snapshot.clone();
    resumed.run(u64::MAX);
    assert_eq!(resumed, m);
    assert_ne!(snapshot.state_hash(), m.state_hash());

    m.reset();
    assert_eq!(m, initial);
}

/// Fixed value: detects accidental changes in semantics and will be compared
/// with the WebAssembly build in phase 3.
#[test]
fn golden_state_hash() {
    let mut m = machine(Config::default(), &sum_loop());
    m.run(u64::MAX);
    assert_eq!(m.state_hash(), GOLDEN, "actual: {:#018x}", m.state_hash());
}
const GOLDEN: u64 = 0xc841_82fa_206e_0268;

#[test]
fn breakpoints_stop_before_the_instruction_and_resume() {
    let mut m = machine(
        Config {
            wait_states: 1,
            ..Config::default()
        },
        &sum_loop(),
    );
    assert!(m.set_breakpoint(8));
    assert!(!m.set_breakpoint(8));
    for hit in 0..10 {
        assert_eq!(m.run(1000), StopReason::Breakpoint);
        assert_eq!((m.pc(), m.registers()[1]), (8, 10 - hit));
        assert!(m.at_instruction_start());
    }
    assert!(m.remove_breakpoint(8));
    assert!(!m.remove_breakpoint(8));
    assert_eq!(m.run(1000), StopReason::Halted);
}

#[test]
fn run_respects_the_cycle_limit() {
    let mut m = machine(Config::default(), &[I::Jmp(JumpTarget::Relative(-1))]);
    assert_eq!(m.run(0), StopReason::CycleLimit);
    assert_eq!(m.cycles(), 0);
    assert_eq!(m.run(1000), StopReason::CycleLimit);
    assert_eq!(m.cycles(), 1000);
}

#[test]
fn bus_shows_each_transfer() {
    let store = I::Store {
        rs: r(1),
        base: r(0),
        offset: 64,
    };
    let mut m = machine(
        Config {
            wait_states: 1,
            ..Config::default()
        },
        &[mov(1, 9), store],
    );
    let fetch = mov(1, 9).encode().unwrap();

    m.step_phase(); // Drive of the wait cycle.
    assert_eq!(m.bus().address().value(), Some(0));
    assert_eq!(m.bus().control().masks().1, 1 << control::READ);
    m.step_phase();
    assert_eq!(
        m.bus().data().value(),
        None,
        "the memory has not answered yet"
    );
    m.step_cycle();
    m.step_phase();
    m.step_phase();
    assert_eq!(m.bus().data_from(Driver::Ram).value(), Some(fetch));

    m.step_instruction();
    while m.stage() != Stage::Memory {
        assert_eq!(m.bus().data().contention(), 0);
        m.step_phase();
    }
    m.step_phase();
    assert_eq!(m.bus().control().masks().1, 1 << control::WRITE);
    assert_eq!(m.bus().data_from(Driver::Cpu).value(), Some(9));
    assert_eq!(
        m.ram().read(64),
        Ok(0),
        "memory changes only on the last latch"
    );
    m.step_instruction();
    assert_eq!(m.ram().read(64), Ok(9));
}

type Timed = (u64, MicroPhase, EventKind);

fn timed_events(m: &Machine) -> Vec<Timed> {
    assert!(
        m.events()
            .map(|e| e.sequence)
            .eq(0..m.events().len() as u64)
    );
    m.events().map(|e| (e.cycle, e.phase, e.kind)).collect()
}

#[test]
fn events_describe_an_instruction() {
    use EventKind as E;
    use MicroPhase::{Drive, Latch, Settle};
    let instruction = mov(1, 5);
    let mut m = machine(
        Config {
            wait_states: 2,
            ..traced()
        },
        &[instruction],
    );
    m.step_instruction();
    let word = instruction.encode().unwrap();
    assert_eq!(
        timed_events(&m),
        [
            (0, Drive, E::ReadRequested { address: 0 }),
            (
                2,
                Settle,
                E::DataDriven {
                    driver: Driver::Ram,
                    data: word,
                    from: Component::Ram
                }
            ),
            (2, Latch, E::InstructionFetched { word }),
            (
                2,
                Latch,
                E::StageEntered {
                    stage: Stage::Decode
                }
            ),
            (3, Drive, E::BusReleased),
            (
                3,
                Latch,
                E::InstructionDecoded {
                    instruction: instruction.into()
                }
            ),
            (
                3,
                Latch,
                E::StageEntered {
                    stage: Stage::Execute
                }
            ),
            (
                4,
                Latch,
                E::ResultComputed {
                    result: 5,
                    inputs: [
                        Input::NONE,
                        Input {
                            value: 5,
                            from: Component::Ir
                        }
                    ]
                }
            ),
            (
                4,
                Latch,
                E::StageEntered {
                    stage: Stage::Writeback
                }
            ),
            (
                5,
                Latch,
                E::RegisterWritten {
                    reg: 1,
                    old: 0,
                    new: 5
                }
            ),
            (5, Latch, E::PcWritten { old: 0, new: 4 }),
            (
                5,
                Latch,
                E::StageEntered {
                    stage: Stage::Fetch
                }
            ),
        ]
    );
}

#[test]
fn events_cover_flags_memory_and_faults() {
    use EventKind as E;
    use MicroPhase::{Drive, Latch};
    let program = [
        alu(AluOp::Sub, 1, 1, 1),
        I::Store {
            rs: r(1),
            base: r(0),
            offset: 64,
        },
        I::Store {
            rs: r(1),
            base: r(0),
            offset: 66,
        },
    ];
    let mut m = machine(traced(), &program);
    m.run(100);
    let events = timed_events(&m);
    let from = |cycle| {
        events
            .iter()
            .copied()
            .filter(move |e| e.0 == cycle)
            .collect::<Vec<_>>()
    };

    let old = Flags::default();
    let new = Flags { n: true, ..old };
    assert_eq!(
        from(3),
        [
            (
                3,
                Latch,
                E::RegisterWritten {
                    reg: 1,
                    old: 0,
                    new: u32::MAX
                }
            ),
            (
                3,
                Latch,
                E::FlagsWritten {
                    old,
                    new,
                    restored: false
                }
            ),
            (3, Latch, E::PcWritten { old: 0, new: 4 }),
            (
                3,
                Latch,
                E::StageEntered {
                    stage: Stage::Fetch
                }
            ),
        ]
    );
    assert_eq!(
        from(7),
        [
            (7, Drive, E::WriteRequested { address: 64 }),
            (
                7,
                Drive,
                E::RegisterRead {
                    operand: Operand::B,
                    reg: 1,
                    value: u32::MAX
                }
            ),
            (
                7,
                Drive,
                E::DataDriven {
                    driver: Driver::Cpu,
                    data: u32::MAX,
                    from: Component::Registers
                }
            ),
            (
                7,
                Latch,
                E::MemoryWritten {
                    address: 64,
                    old: 0,
                    new: u32::MAX
                }
            ),
            (7, Latch, E::PcWritten { old: 4, new: 8 }),
            (
                7,
                Latch,
                E::StageEntered {
                    stage: Stage::Fetch
                }
            ),
        ]
    );
    // The invalid store never drives data.
    assert_eq!(
        from(11),
        [
            (11, Drive, E::WriteRequested { address: 66 }),
            (11, Latch, E::Faulted(Fault::DataMisaligned { address: 66 })),
        ]
    );
}

#[test]
fn invalid_accesses_leave_data_floating() {
    let small = Config {
        ram_size: 32,
        wait_states: 1,
        trace_capacity: 0,
        ..Config::default()
    };
    let access = |offset| {
        [
            I::Load {
                rd: r(3),
                base: r(0),
                offset,
            },
            I::Store {
                rs: r(3),
                base: r(0),
                offset,
            },
        ]
    };
    let mut programs = vec![(vec![mov(1, 6), I::Jmp(JumpTarget::Register(r(1)))], 6)];
    for (offset, address) in [(2, 2), (32, 32), (-4, 0xFFFF_FFFC)] {
        programs.extend(access(offset).map(|i| (vec![mov(3, 7), i], address)));
    }
    for (program, address) in programs {
        let mut m = machine(small, &program);
        while m.status() == Status::Running {
            m.step_phase();
            if m.bus().address().value() == Some(address) {
                assert_eq!(m.bus().data(), Lines::FLOATING, "{program:?}");
            }
        }
        assert!(matches!(m.status(), Status::Faulted(_)));
        assert_eq!(m.bus().address().value(), Some(address));
    }
}

#[test]
fn breakpoints_are_never_missed() {
    let nops = [I::Nop, I::Nop, I::Nop, I::Nop, I::Nop, I::Halt];
    let stops_once = |m: &mut Machine, pc| {
        assert_eq!((m.run(100), m.pc()), (StopReason::Breakpoint, pc));
        assert_eq!(m.run(100), StopReason::Halted);
    };

    let mut first = machine(Config::default(), &nops);
    first.set_breakpoint(0);
    stops_once(&mut first, 0);
    first.reset();
    assert_eq!(first.breakpoints(), [0]);
    stops_once(&mut first, 0);

    let mut between_bursts = machine(Config::default(), &nops);
    assert_eq!(between_bursts.run(6), StopReason::CycleLimit);
    between_bursts.set_breakpoint(8);
    stops_once(&mut between_bursts, 8);

    let mut stepped = machine(Config::default(), &nops);
    stepped.set_breakpoint(4);
    stepped.step_instruction();
    stops_once(&mut stepped, 4);

    // Whatever the burst length, including those that end on the breakpoint.
    for wait_states in 0..3 {
        for burst in 1..=20 {
            let mut m = machine(
                Config {
                    wait_states,
                    ..Config::default()
                },
                &sum_loop(),
            );
            m.set_breakpoint(8);
            let mut hits = 0;
            loop {
                let limit = m.cycles() + burst;
                match m.run(burst) {
                    StopReason::Breakpoint => hits += 1,
                    StopReason::CycleLimit => {
                        assert_eq!(m.cycles(), limit);
                        assert!(!m.at_instruction_start() || m.pc() != 8);
                    }
                    reason => {
                        assert_eq!(reason, StopReason::Halted);
                        break;
                    }
                }
            }
            assert_eq!(hits, 10, "W={wait_states}, burst={burst}");
        }
    }
}

#[test]
fn reset_and_load_work_at_any_microphase() {
    let config = Config {
        wait_states: 1,
        ..traced()
    };
    let initial = machine(config, &sum_loop());
    for phases in 0..80 {
        let mut m = initial.clone();
        for _ in 0..phases {
            m.step_phase();
        }
        let before = m.clone();
        let too_large = vec![0; 16 * 1024 + 1];
        assert_eq!(
            m.load_program(&too_large),
            Err(ConfigError::ProgramTooLarge)
        );
        assert_eq!(m, before);
        m.load_program(&words(&[I::Halt])).unwrap();
        assert_eq!(m, machine(config, &[I::Halt]));
        m.load_program(&words(&sum_loop())).unwrap();
        assert_eq!(m, initial);
        let mut m = before;
        m.reset();
        assert_eq!(m, initial);
    }
}

#[test]
fn stepping_agrees_at_every_instruction() {
    let config = Config {
        wait_states: 2,
        ..traced()
    };
    let mut whole = machine(config, &sum_loop());
    let mut phases = whole.clone();
    let mut cycles = whole.clone();
    while whole.status() == Status::Running {
        whole.step_instruction();
        while phases.cycles() < whole.cycles() {
            phases.step_phase();
        }
        while cycles.cycles() < whole.cycles() {
            cycles.step_cycle();
        }
        assert_eq!(phases, whole);
        assert_eq!(cycles, whole);
        assert_eq!(
            whole.at_instruction_start(),
            whole.status() == Status::Running
        );
    }
}

#[test]
fn history_is_bounded_and_does_not_affect_execution() {
    let mut hashes = vec![];
    for trace_capacity in [0, 3, 1000] {
        let mut m = machine(
            Config {
                trace_capacity,
                ..Config::default()
            },
            &sum_loop(),
        );
        m.run(u64::MAX);
        assert!(m.events().len() <= trace_capacity);
        if trace_capacity > 0 {
            assert_eq!(m.events().last().unwrap().kind, EventKind::Halted);
        }
        hashes.push(m.state_hash());
    }
    assert!(hashes.iter().all(|hash| *hash == hashes[0]));
}

#[test]
fn configuration_limits() {
    let create = |config, program: &[u32]| Machine::new(config, program).map(|_| ());
    for ram_size in [0, 6, MAX_RAM_SIZE + 4] {
        let config = Config {
            ram_size,
            ..Config::default()
        };
        assert_eq!(create(config, &[]), Err(ConfigError::InvalidRamSize));
    }
    let largest = Config {
        ram_size: MAX_RAM_SIZE,
        trace_capacity: MAX_TRACE_CAPACITY,
        wait_states: 255,
        ..Config::default()
    };
    assert_eq!(create(largest, &[]), Ok(()));
    let trace = Config {
        trace_capacity: MAX_TRACE_CAPACITY + 1,
        ..Config::default()
    };
    assert_eq!(create(trace, &[]), Err(ConfigError::TraceTooLarge));
    let tiny = Config {
        ram_size: 8,
        ..Config::default()
    };
    assert_eq!(create(tiny, &[1, 2]), Ok(()));
    assert_eq!(create(tiny, &[1, 2, 3]), Err(ConfigError::ProgramTooLarge));
}
