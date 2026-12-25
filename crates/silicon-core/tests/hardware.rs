//! Caches, devices and interrupts (`docs/architecture/HARDWARE.md`).

mod common;

use silicon_core::cpu::alu::AluOp;
use silicon_core::cpu::isa::{Condition, Instruction as I, JumpTarget, Reg, Src};
use silicon_core::cpu::operation::Isa;
use silicon_core::machine::MAX_TRACE_CAPACITY;
use silicon_core::machine::Stage;
use silicon_core::memory::cache::Geometry;
use silicon_core::trace::EventKind;
use silicon_core::{Computer, Config, ConfigError, Fault, Machine, Pipeline, Status};

const REGISTERS: i16 = -256;
const SCREEN: i16 = -2048;
/// Line, ways and misses in each processor.
const LOOP_MISSES: [(u32, u32, [u64; 3]); 3] = [
    (4, 1, [33, 52, 71]),
    (4, 4, [33, 109, 128]),
    (8, 4, [17, 17, 112]),
];

fn r(number: u8) -> Reg {
    Reg::new(number).unwrap()
}

fn mov(rd: u8, value: u16) -> I {
    I::Mov {
        rd: r(rd),
        src: Src::Imm(value),
    }
}

fn add(rd: u8, ra: u8, value: u16) -> I {
    I::Alu {
        op: AluOp::Add,
        rd: r(rd),
        ra: r(ra),
        src: Src::Imm(value),
    }
}

fn load(rd: u8, offset: i16) -> I {
    I::Load {
        rd: r(rd),
        base: r(0),
        offset,
    }
}

fn store(rs: u8, offset: i16) -> I {
    I::Store {
        rs: r(rs),
        base: r(0),
        offset,
    }
}

const fn jump(offset: i16) -> I {
    I::Jmp(JumpTarget::Relative(offset))
}

fn words(program: &[I]) -> Vec<u32> {
    program.iter().map(|i| i.encode().unwrap()).collect()
}

fn config(wait_states: u8, cache: bool, devices: bool) -> Config {
    Config {
        isa: Isa::V1,
        ram_size: 1024,
        wait_states,
        caches: common::caches(cache),
        devices,
        trace_capacity: 10_000,
    }
}

/// Every processor, with the same configuration.
fn computers(config: Config, program: &[u32]) -> Vec<Box<dyn Computer>> {
    vec![
        Box::new(Machine::new(config, program).unwrap()),
        Box::new(Pipeline::new(config, true, program).unwrap()),
        Box::new(Pipeline::new(config, false, program).unwrap()),
    ]
}

fn kinds(machine: &dyn Computer) -> Vec<EventKind> {
    machine.events().map(|event| event.kind).collect()
}

#[test]
fn a_miss_brings_the_whole_line_and_then_hits() {
    let program = words(&[load(1, 0x104), load(2, 0x108), load(3, 0x204), I::Halt]);
    let mut machine = Machine::new(config(2, true, false), &program).unwrap();
    machine.run(1000);
    let data = machine.cache(Stage::Memory).unwrap();
    // 0x104 and 0x204 share the line 0, so the second one takes its place.
    assert_eq!((data.stats().hits, data.stats().misses), (1, 2));
    let mut lines = data.lines();
    assert_eq!(lines.next().unwrap().unwrap().address, 0x200);
    assert!(lines.all(|line| line.is_none()));
    let code = machine.cache(Stage::Fetch).unwrap();
    assert_eq!((code.stats().hits, code.stats().misses), (3, 1));
    // A line costs 4 words of 3 cycles, and then every read takes one:
    // LOAD is 5 cycles and HALT, 3. Three lines are brought.
    assert_eq!(machine.cycles(), 3 * 5 + 3 + 3 * 12);
    let reads: Vec<u32> = kinds(&machine)
        .iter()
        .filter_map(|kind| match kind {
            EventKind::ReadRequested { address } => Some(*address),
            _ => None,
        })
        .collect();
    assert_eq!(
        reads,
        [
            0, 4, 8, 12, 0x100, 0x104, 0x108, 0x10C, 0x200, 0x204, 0x208, 0x20C
        ]
    );
}

#[test]
fn a_hit_leaves_the_bus_free() {
    // The loop runs from the cache, so its loads do not disturb Fetch.
    let program = words(&[
        mov(1, 20),
        load(2, 0x100),
        add(1, 1, 0xFFFF),
        I::Branch {
            condition: Condition::Ne,
            offset: -3,
        },
        I::Halt,
    ]);
    let run = |cache| {
        let mut machine = Pipeline::new(config(3, cache, false), true, &program).unwrap();
        machine.run(10_000);
        assert_eq!(machine.status(), Status::Halted);
        (machine.cycles(), machine.stats().bus_conflicts)
    };
    let (slow, conflicts) = run(false);
    assert!(conflicts > 20);
    let (fast, conflicts) = run(true);
    // Only while the first line of data arrives.
    assert_eq!(conflicts, 16);
    assert!(fast * 2 < slow, "{fast} {slow}");
}

#[test]
fn stores_reach_memory_and_both_caches() {
    let nop = I::Nop.encode().unwrap();
    // The instruction at 0x14 is in the cache when it is overwritten.
    let program = [
        words(&[load(1, 0x20), load(2, 0x14), store(1, 0x14), load(3, 0x14)]),
        words(&[I::Nop, I::Halt]),
        vec![0, 0, nop],
    ]
    .concat();
    let program = [&program[..4], &[nop, program[5], program[5], 0, nop]].concat();
    for mut machine in computers(config(1, true, false), &program) {
        machine.run(1000);
        assert_eq!(machine.status(), Status::Halted);
        assert_eq!(machine.registers()[3], nop);
        assert_eq!(machine.ram().read(0x14), Ok(nop));
        // NOP replaced the first HALT.
        assert_eq!(machine.pc(), 0x18);
        for stage in [Stage::Fetch, Stage::Memory] {
            assert!(machine.cache(stage).unwrap().is_coherent(machine.ram()));
        }
    }
}

/// Only the cache of data, with this shape.
fn data_cache(wait_states: u8, bytes: u32, line_bytes: u32, ways: u32) -> Config {
    let shape = Geometry {
        bytes,
        line_bytes,
        ways,
    };
    Config {
        caches: [None, Some(shape)],
        ..config(wait_states, false, false)
    }
}

#[test]
fn a_miss_costs_the_words_of_its_line() {
    // 0x100 and 0x180 are 128 bytes apart: with one way they are in the same
    // place, and with two they fit together.
    let loads = [0x100, 0x180, 0x100, 0x180, 0x104];
    let mut program: Vec<I> = loads.map(|address| load(1, address)).to_vec();
    program.push(I::Halt);
    let program = words(&program);
    for wait in [0, 1, 3, 7] {
        for line_bytes in [8, 16, 32, 64] {
            for (ways, misses) in [(1, 5), (2, 2)] {
                let config = data_cache(wait, 128, line_bytes, ways);
                let mut machine = Machine::new(config, &program).unwrap();
                machine.run(10_000);
                let context = format!("{wait} {line_bytes} {ways}");
                assert_eq!(machine.status(), Status::Halted, "{context}");
                let stats = machine.cache(Stage::Memory).unwrap().stats();
                assert_eq!(
                    (stats.hits, stats.misses),
                    (5 - misses, misses),
                    "{context}"
                );
                assert!(machine.cache(Stage::Fetch).is_none());
                // Every word costs `1 + wait`. LOAD: Fetch, three stages and
                // one cycle to read the cache. HALT: Fetch and two stages.
                let word = 1 + u64::from(wait);
                let filled = misses * u64::from(line_bytes / 4) * word;
                assert_eq!(
                    machine.cycles(),
                    5 * (word + 4) + (word + 2) + filled,
                    "{context}"
                );
            }
        }
    }
}

#[test]
fn the_line_unused_for_longest_goes_away() {
    // Four addresses of the only set; 0x100 is used again before the last one.
    let program = words(&[
        load(1, 0x100),
        load(1, 0x200),
        load(1, 0x100),
        load(1, 0x300),
        load(1, 0x100),
        I::Halt,
    ]);
    for mut machine in computers(data_cache(1, 32, 16, 2), &program) {
        machine.run(1000);
        let told: Vec<_> = kinds(machine.as_ref())
            .into_iter()
            .filter_map(|kind| match kind {
                EventKind::LineFilled {
                    address,
                    set,
                    way,
                    evicted,
                } => Some((address, set, way, evicted)),
                _ => None,
            })
            .collect();
        assert_eq!(
            told,
            [
                (0x100, 0, 0, None),
                (0x200, 0, 1, None),
                (0x300, 0, 1, Some(0x200)),
            ]
        );
        let cache = machine.cache(Stage::Memory).unwrap();
        let lines: Vec<_> = cache.lines().map(|line| line.unwrap()).collect();
        assert_eq!([lines[0].address, lines[0].age.into()], [0x100, 0]);
        assert_eq!([lines[1].address, lines[1].age.into()], [0x300, 1]);
        assert_eq!((cache.stats().hits, cache.stats().misses), (2, 3));
    }
}

/// A line is brought while older stores write somewhere else.
#[test]
fn a_store_does_not_start_the_line_again() {
    // The store ends the first line of 64 bytes, so two words of the second one
    // have arrived when it writes.
    let mut program = vec![mov(1, 7)];
    program.resize(15, I::Nop);
    program.push(store(1, 0x200));
    program.resize(24, I::Nop);
    program.push(I::Halt);
    let shape = Geometry {
        bytes: 128,
        line_bytes: 64,
        ways: 1,
    };
    let config = Config {
        caches: [Some(shape), None],
        ..config(0, false, false)
    };
    let mut machine = Pipeline::new(config, true, &words(&program)).unwrap();
    machine.run(5000);
    assert_eq!(machine.status(), Status::Halted);
    let received = machine.events().filter(|event| {
        event.stage == Stage::Fetch && matches!(event.kind, EventKind::DataDriven { .. })
    });
    assert_eq!(received.count(), 2 * 16);
    let cache = machine.cache(Stage::Fetch).unwrap();
    assert!(cache.is_coherent(machine.ram()));
}

/// A loop of 64 bytes, 20 times, in a cache of instructions of 64 bytes. The
/// figures come from a model written apart by who reviewed this one. In the
/// pipeline, what is read after the jump expels lines of the loop.
#[test]
fn reading_after_a_jump_can_expel_the_loop() {
    const NOP: u32 = 0x13;
    let mut program = vec![0x0140_0493]; // addi x9, x0, 20
    program.resize(16, NOP);
    program.resize(16 + 14, NOP);
    program.push(0xfff4_8493); // addi x9, x9, -1
    program.push(0xfc04_92e3); // bne x9, x0, -60
    program.push(0x73); // ecall
    for (line_bytes, ways, misses) in LOOP_MISSES {
        let shape = Geometry {
            bytes: 64,
            line_bytes,
            ways,
        };
        let config = Config {
            isa: Isa::Rv32i,
            caches: [Some(shape), None],
            ..config(0, false, false)
        };
        for (mut machine, expected) in computers(config, &program).into_iter().zip(misses) {
            machine.run(100_000);
            assert_eq!(machine.status(), Status::Halted);
            let stats = machine.cache(Stage::Fetch).unwrap().stats();
            assert_eq!(stats.misses, expected, "{line_bytes} {ways}");
        }
    }
}

#[test]
fn a_miss_says_its_set() {
    let program = words(&[load(1, 0x100), load(1, 0x134), I::Halt]);
    for machine in computers(data_cache(0, 128, 16, 1), &program) {
        let mut machine = machine;
        machine.run(1_000);
        let sets: Vec<_> = kinds(machine.as_ref())
            .into_iter()
            .filter_map(|kind| match kind {
                EventKind::CacheMissed { address, set } => Some((address, set)),
                _ => None,
            })
            .collect();
        assert_eq!(sets, [(0x100, 0), (0x134, 3)]);
    }
}

#[test]
fn each_geometry_has_its_own_hash() {
    let mut seen = std::collections::HashSet::new();
    let mut expected = 0;
    for bytes in [64, 128] {
        for line_bytes in [8, 16] {
            for ways in [1, 2, 4] {
                let data = data_cache(0, bytes, line_bytes, ways);
                let code = Config {
                    caches: [data.caches[1], None],
                    ..data
                };
                for config in [data, code] {
                    let program = words(&[I::Nop, I::Halt]);
                    seen.insert(computers(config, &program)[0].state_hash());
                    expected += 1;
                }
            }
        }
    }
    assert_eq!(seen.len(), expected);
}

#[test]
fn impossible_caches_are_rejected() {
    for (bytes, line_bytes, ways) in [
        (0, 16, 1),
        (8, 4, 1),
        (2048, 16, 1),
        (96, 16, 1),
        (128, 2, 1),
        (1024, 128, 1),
        (128, 16, 0),
        (128, 16, 3),
        (1024, 16, 16),
        (32, 64, 1),
        (64, 16, 8),
    ] {
        let config = data_cache(0, bytes, line_bytes, ways);
        assert_eq!(
            Machine::new(config, &[]).unwrap_err(),
            ConfigError::InvalidCache,
            "{bytes} {line_bytes} {ways}"
        );
    }
}

#[test]
fn the_cache_needs_whole_lines() {
    let config = Config {
        ram_size: 1032,
        caches: common::caches(true),
        ..Config::default()
    };
    assert_eq!(
        Machine::new(config, &[]).unwrap_err(),
        ConfigError::IncompleteLine
    );
}

#[test]
fn devices_only_answer_when_connected() {
    let address = REGISTERS as i32 as u32;
    for (devices, offset, fault) in [
        (false, REGISTERS, Some(address)),
        (true, REGISTERS, None),
        (true, SCREEN + 1020, None),
        (true, SCREEN + 1024, Some(address - 0x300)),
        (true, REGISTERS + 8, Some(address + 8)),
    ] {
        for access in [load(1, offset), store(1, offset)] {
            for mut machine in computers(config(0, true, devices), &words(&[access, I::Halt])) {
                machine.run(100);
                let status = fault.map_or(Status::Halted, |address| {
                    Status::Faulted(Fault::DataOutOfRange { address })
                });
                assert_eq!(machine.status(), status, "{offset}");
            }
        }
    }
    // There are no instructions there.
    let program = words(&[mov(1, REGISTERS as u16), I::Jmp(JumpTarget::Register(r(1)))]);
    for mut machine in computers(config(0, false, true), &program) {
        machine.run(100);
        assert_eq!(
            machine.status(),
            Status::Faulted(Fault::FetchOutOfRange { address })
        );
    }
}

#[test]
fn the_console_sends_one_character_at_a_time() {
    let wait = [
        load(2, REGISTERS + 4),
        I::Alu {
            op: AluOp::And,
            rd: r(2),
            ra: r(2),
            src: Src::Imm(2),
        },
        I::Branch {
            condition: Condition::Eq,
            offset: -3,
        },
    ];
    let send = |byte: u8| [mov(1, byte.into()), store(1, REGISTERS)];
    let program = [
        &send(b'O')[..],
        &wait,
        &send(b'K'),
        // Lost: the previous one has not finished.
        &send(b'?'),
        &wait,
        &[I::Halt],
    ]
    .concat();
    for mut machine in computers(config(0, false, true), &words(&program)) {
        machine.run(1000);
        assert_eq!(machine.status(), Status::Halted);
        let devices = machine.devices().unwrap();
        assert_eq!(devices.output().collect::<Vec<_>>(), b"OK");
        assert_eq!(devices.sent(), 2);
        // From the write until it is sent, 10 cycles.
        let moment = |kind: fn(&EventKind) -> bool| {
            machine
                .events()
                .find(|event| kind(&event.kind))
                .unwrap()
                .cycle
        };
        let written = moment(|kind| matches!(kind, EventKind::DeviceWritten { .. }));
        let sent = moment(|kind| matches!(kind, EventKind::CharacterSent { byte: b'O' }));
        assert_eq!(sent - written, 9);
    }
}

#[test]
fn a_character_is_received_once() {
    let program = words(&[
        load(1, REGISTERS + 4),
        load(2, REGISTERS),
        load(3, REGISTERS + 4),
        load(4, REGISTERS),
        I::Halt,
    ]);
    // Slow accesses repeat the read, but only its end has consequences.
    for mut machine in computers(config(3, true, true), &program) {
        machine.type_character(b'x');
        machine.run(1000);
        assert_eq!(machine.registers()[1..5], [3, b'x'.into(), 2, 0]);
    }
}

#[test]
fn a_character_is_not_lost_whenever_it_arrives() {
    // It reads without looking at the state before.
    let program = words(&[
        load(2, REGISTERS),
        I::Alu {
            op: AluOp::Add,
            rd: r(3),
            ra: r(3),
            src: Src::Reg(r(2)),
        },
        jump(-3),
    ]);
    for cache in [false, true] {
        for phases in 0..150 {
            for mut machine in computers(config(1, cache, true), &program) {
                for _ in 0..phases {
                    machine.step_phase();
                }
                machine.type_character(b'x');
                machine.run(200);
                assert_eq!(machine.registers()[3], b'x'.into(), "after {phases}");
            }
        }
    }
}

#[test]
fn the_screen_keeps_what_is_written() {
    let program = words(&[
        mov(1, 0x7FFF),
        store(1, SCREEN + 4 * 17),
        load(2, SCREEN + 4 * 17),
        I::Halt,
    ]);
    for mut machine in computers(config(1, true, true), &program) {
        machine.run(1000);
        assert_eq!(machine.registers()[2], 0x7FFF);
        let screen = machine.devices().unwrap().screen();
        assert_eq!(screen[17], 0x7FFF);
        assert_eq!(screen.iter().filter(|pixel| **pixel != 0).count(), 1);
        machine.reset();
        assert_eq!(machine.devices().unwrap().screen()[17], 0);
    }
}

/// Prepares the timer and jumps over the handler, which counts in R7.
fn with_timer(period: u16, body: &[I]) -> Vec<I> {
    const HANDLER: u16 = 8 * 4;
    let setup = [
        mov(6, HANDLER),
        store(6, REGISTERS + 0x28),
        mov(6, 1),
        store(6, REGISTERS + 0x20),
        mov(6, period),
        mov(5, 1),
        store(6, REGISTERS + 0x10),
        jump(5),
    ];
    // Interrupts may arrive when R0 is not 0, so the handler sets its base.
    let handler = [
        mov(6, REGISTERS as u16),
        add(7, 7, 1),
        I::Store {
            rs: r(5),
            base: r(6),
            offset: 0x24,
        },
        // A read of RAM, which may interrupt another one half way.
        I::Load {
            rd: r(6),
            base: r(6),
            offset: 0x400,
        },
        I::Rti,
    ];
    [&setup[..], &handler, body].concat()
}

#[test]
fn an_interrupt_saves_and_restores() {
    // R5 = 1 clears the request of the timer.
    let body = [
        mov(5, 1),
        I::Cmp {
            ra: r(5),
            src: Src::Imm(1),
        },
        I::Nop,
        jump(-2),
    ];
    for mut machine in computers(config(0, false, true), &words(&with_timer(40, &body))) {
        while machine.interrupted().is_none() {
            assert!(machine.cycles() < 200);
            machine.step_instruction();
        }
        let (pc, flags) = machine.interrupted().unwrap();
        assert!(pc >= 13 * 4, "{pc}");
        assert!(flags.z);
        assert_eq!(machine.instruction_address(), 8 * 4);
        // The handler changes the flags, but the program does not notice.
        machine.step_instruction();
        machine.step_instruction();
        assert!(!machine.flags().z);
        for _ in 0..3 {
            machine.step_instruction();
        }
        assert_eq!(machine.interrupted(), None);
        assert_eq!(machine.instruction_address(), pc);
        assert!(machine.flags().z);
        assert_eq!(machine.registers()[7], 1);
    }
}

#[test]
fn a_disabled_interrupt_stays_pending() {
    let program = words(&[mov(1, 3), store(1, REGISTERS + 0x10), jump(-1)]);
    for mut machine in computers(config(0, false, true), &program) {
        machine.run(100);
        assert_eq!(machine.interrupted(), None);
        assert_eq!(
            machine
                .devices()
                .unwrap()
                .peek(REGISTERS as i32 as u32 + 0x24),
            1
        );
        let requests = kinds(machine.as_ref())
            .iter()
            .filter(|kind| matches!(kind, EventKind::InterruptRequested { .. }))
            .count();
        assert_eq!(requests, 1);
    }
}

#[test]
fn rti_is_illegal_outside_a_handler() {
    let word = I::Rti.encode().unwrap();
    assert_eq!(word, 0xA400_0000);
    for devices in [false, true] {
        for mut machine in computers(config(0, false, devices), &[word]) {
            machine.run(100);
            assert_eq!(
                machine.status(),
                Status::Faulted(Fault::IllegalInstruction { word })
            );
        }
    }
    // Also right after returning from an interrupt, whenever it arrives.
    // The first program returns to the instruction that follows the handler.
    let mut taken = 0;
    for (nops, period) in (0..4).flat_map(|nops| (4..60).map(move |period| (nops, period))) {
        for cache in [false, true] {
            let body = [vec![I::Nop; nops], vec![I::Rti]].concat();
            let program = words(&with_timer(period, &body));
            for mut machine in computers(config(0, cache, true), &program) {
                machine.run(10_000);
                if machine.status() == Status::Running {
                    continue; // The period is too short to leave the handler.
                }
                assert_eq!(
                    machine.status(),
                    Status::Faulted(Fault::IllegalInstruction { word })
                );
                assert_eq!(machine.pc(), 4 * (13 + nops as u32));
                let handled = machine.registers()[7];
                assert_eq!(machine.retired(), 8 + nops as u64 + 5 * u64::from(handled));
                taken += handled;
            }
        }
    }
    assert!(taken > 20, "{taken}");
}

#[test]
fn what_follows_an_rti_is_decoded_again() {
    // The handler stops the timer and returns to the instruction placed right
    // after it: another RTI, which the pipeline had already read as valid.
    let word = I::Rti.encode().unwrap();
    let mut returned_there = 0;
    for period in 1..12 {
        let program = words(&[
            mov(6, 7 * 4),
            store(6, REGISTERS + 0x28),
            mov(5, 1),
            store(5, REGISTERS + 0x20),
            mov(6, period),
            store(6, REGISTERS + 0x10),
            jump(5),
            store(0, REGISTERS + 0x10),
            store(5, REGISTERS + 0x24),
            // Without them, the stores delay reading the last one.
            I::Nop,
            I::Nop,
            I::Rti,
            I::Rti,
        ]);
        for mut machine in computers(config(0, false, true), &program) {
            machine.run(1000);
            assert_eq!(
                machine.status(),
                Status::Faulted(Fault::IllegalInstruction { word })
            );
            assert_eq!(machine.pc(), 12 * 4);
            let taken = kinds(machine.as_ref())
                .into_iter()
                .find_map(|kind| match kind {
                    EventKind::InterruptTaken { pc, .. } => Some(pc),
                    _ => None,
                });
            returned_there += u32::from(taken == Some(12 * 4));
            assert_eq!(machine.retired(), if taken.is_some() { 12 } else { 7 });
        }
    }
    assert!(returned_there >= 3, "{returned_there}");
}

/// Only the instruction that finishes an interrupt restores the flags.
fn check_restored(machine: &dyn Computer, context: &str) {
    let returns: Vec<_> = machine
        .events()
        .filter(|event| matches!(event.kind, EventKind::InterruptFinished { .. }))
        .map(|event| event.instruction)
        .collect();
    for event in machine.events() {
        if let EventKind::FlagsWritten { restored, .. } = event.kind {
            let expected = returns.binary_search(&event.instruction).is_ok();
            assert_eq!(restored, expected, "{context}");
        }
    }
}

struct Rng(u64);

impl Rng {
    fn below(&mut self, n: u32) -> u32 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ z >> 30).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ z >> 27).wrapping_mul(0x94D0_49BB_1331_11EB);
        ((z ^ z >> 31) % u64::from(n)) as u32
    }
}

/// A program that uses R0 to R4 and always ends: jumps only go forward,
/// except that of a loop with a counter in R4.
fn random_body(rng: &mut Rng) -> Vec<I> {
    const CONDITIONS: [Condition; 8] = [
        Condition::Eq,
        Condition::Ne,
        Condition::Lt,
        Condition::Ge,
        Condition::Ltu,
        Condition::Geu,
        Condition::Vs,
        Condition::Vc,
    ];
    const LENGTH: u32 = 40;
    let mut body = vec![mov(5, 1), mov(4, 6)];
    for index in 0..LENGTH {
        let (rd, ra, rb) = (
            1 + rng.below(3) as u8,
            rng.below(5) as u8,
            rng.below(5) as u8,
        );
        let address = 0x200 + 4 * rng.below(80) as i16;
        let ahead = rng.below(4.min(LENGTH - index)) as i16;
        body.push(match rng.below(8) {
            0 | 1 => load(rd, address),
            2 => store(rb, address),
            3 => I::Cmp {
                ra: r(ra),
                src: Src::Reg(r(rb)),
            },
            4 => I::Branch {
                condition: CONDITIONS[rng.below(8) as usize],
                offset: ahead,
            },
            5 => mov(rd, rng.below(0x1_0000) as u16),
            _ => I::Alu {
                op: [AluOp::Add, AluOp::Sub, AluOp::Xor, AluOp::Sar][rng.below(4) as usize],
                rd: r(rd),
                ra: r(ra),
                src: Src::Reg(r(rb)),
            },
        });
    }
    body.extend([
        add(4, 4, 0xFFFF),
        I::Branch {
            condition: Condition::Ne,
            offset: -(LENGTH as i16) - 2,
        },
        I::Halt,
    ]);
    body
}

/// Whenever an interrupt arrives, the program must not notice, in any
/// processor, with or without caches. This also proves that interrupts are
/// precise: every instruction is executed exactly once.
#[test]
fn interrupts_do_not_disturb_the_program() {
    let mut taken = 0;
    let mut replayed = 0;
    for seed in 0..400u64 {
        let mut rng = Rng(seed);
        let body = random_body(&mut rng);
        let quiet = words(&with_timer(0, &body));
        let wait = (seed % 4) as u8;
        let mut reference = Machine::new(config(0, false, true), &quiet).unwrap();
        reference.run(100_000);
        assert_eq!(reference.status(), Status::Halted, "seed {seed}");
        let period = 60 + 20 * u16::from(wait) + rng.below(200) as u16;
        let program = words(&with_timer(period, &body));
        for cache in [false, true] {
            let config = Config {
                trace_capacity: MAX_TRACE_CAPACITY,
                ..config(wait, cache, true)
            };
            for (model, mut machine) in computers(config, &program).into_iter().enumerate() {
                let memory = machine.ram().bytes().to_vec();
                machine.run(1_000_000);
                let context = format!("seed {seed}, cache {cache}, model {model}");
                assert_eq!(machine.status(), Status::Halted, "{context}");
                assert_eq!(
                    machine.registers()[..6],
                    reference.registers()[..6],
                    "{context}"
                );
                assert_eq!(machine.flags(), reference.flags(), "{context}");
                assert_eq!(machine.pc(), reference.pc(), "{context}");
                assert!(
                    machine.ram().bytes()[64..] == reference.ram().bytes()[64..],
                    "{context}"
                );
                let handled = u64::from(machine.registers()[7]);
                assert_eq!(
                    machine.retired(),
                    reference.retired() + 5 * handled,
                    "{context}"
                );
                for stage in [Stage::Fetch, Stage::Memory] {
                    let cache = machine.cache(stage);
                    assert!(
                        cache.is_none_or(|cache| cache.is_coherent(machine.ram())),
                        "{context}"
                    );
                }
                taken += handled;
                // Longer programs do not fit in the history.
                if machine
                    .events()
                    .next()
                    .is_some_and(|event| event.sequence == 0)
                {
                    common::replay(machine.as_ref(), &memory, 0, &context);
                    check_restored(machine.as_ref(), &context);
                    replayed += handled;
                }
            }
        }
    }
    assert!(replayed > 1000, "{replayed}");
    assert!(taken > 5000, "{taken}");
}

#[test]
fn hardware_is_part_of_the_state() {
    let program = words(&with_timer(9, &[mov(5, 1), load(1, 0x100), jump(-2)]));
    for (cache, devices) in [(true, true), (false, true), (true, false)] {
        let program = if devices {
            program.clone()
        } else {
            words(&[load(1, 0x100), jump(-2)])
        };
        for mut machine in computers(config(2, cache, devices), &program) {
            let initial = machine.state_hash();
            machine.run(150);
            let hash = machine.state_hash();
            machine.run(37);
            assert_ne!(machine.state_hash(), hash);
            machine.reset();
            assert_eq!(machine.state_hash(), initial);
            // By microphases, the same state.
            for _ in 0..150 * 3 {
                machine.step_phase();
            }
            assert_eq!(machine.state_hash(), hash);
        }
    }
    let mut machine = Machine::new(config(0, false, true), &words(&[jump(-1)])).unwrap();
    let before = machine.state_hash();
    machine.type_character(b'a');
    assert_ne!(machine.state_hash(), before);
}
