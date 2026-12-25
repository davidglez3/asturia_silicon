//! Review of the event contract (`docs/audit/REVISION_EVENTOS_V2.md`). It shares
//! nothing with the checks of `common`: events are compared with the signals of
//! the bus, the stages, the counters of the hardware and the states themselves,
//! microphase by microphase.

use std::collections::{BTreeMap, BTreeSet};

mod common;

use silicon_core::bus::{Bus, Driver};
use silicon_core::cpu::alu::AluOp;
use silicon_core::cpu::alu::Flags;
use silicon_core::cpu::isa::{Condition, Instruction as I, JumpTarget, Reg, Src};
use silicon_core::cpu::operation::Isa;
use silicon_core::machine::{MicroPhase, Stage};
use silicon_core::pipeline::{Activity, CycleView};
use silicon_core::trace::{Event, EventKind, NO_INSTRUCTION, TraceLevel};
use silicon_core::{Computer, Config, Machine, Pipeline, Status};

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 16) as u32
    }

    fn below(&mut self, limit: u32) -> u32 {
        self.next() % limit
    }

    fn pick<T: Copy>(&mut self, from: &[T]) -> T {
        from[self.below(from.len() as u32) as usize]
    }
}

const RAM: u32 = 1024;
const HANDLER: u32 = 8 * 4;

/// Data, code, devices, the screen, and sometimes nothing valid.
fn address(rng: &mut Rng) -> i16 {
    match rng.below(20) {
        0..12 => 0x200 + 4 * rng.below(24) as i16,
        12 | 13 => 0x40 + 4 * rng.below(24) as i16,
        14..17 => -256 + rng.pick(&[0, 4, 0x14, 0x20, 0x24]),
        17 | 18 => -2048 + 4 * rng.below(256) as i16,
        _ => rng.below(0x600) as i16,
    }
}

/// Setup that asks for interrupts, their handler, and random instructions.
fn program_v1(rng: &mut Rng) -> Vec<u32> {
    let r = |n: u32| Reg::new(n as u8).unwrap();
    let mov = |rd, value: u32| I::Mov {
        rd: r(rd),
        src: Src::Imm(value as u16),
    };
    let store = |rs, base, offset| I::Store {
        rs: r(rs),
        base: r(base),
        offset,
    };
    let mut program = vec![
        mov(6, HANDLER),
        store(6, 0, -256 + 0x28),
        mov(6, rng.below(4)),
        store(6, 0, -256 + 0x20),
        mov(6, 11 + rng.below(60)),
        store(6, 0, -256 + 0x10),
        mov(6, 0),
        I::Jmp(JumpTarget::Relative(5)),
        mov(6, 3),
        store(6, 0, -256 + 0x24),
        I::Load {
            rd: r(6),
            base: r(0),
            offset: -256,
        },
        store(6, 0, -256),
        I::Rti,
    ];
    for _ in 0..20 + rng.below(40) {
        let (rd, ra) = (1 + rng.below(5), rng.below(6));
        let src = if rng.below(2) == 0 {
            Src::Reg(r(rng.below(6)))
        } else {
            Src::Imm(rng.below(32) as u16)
        };
        let near = rng.below(8) as i16 - 2;
        program.push(match rng.below(24) {
            0..7 => I::Alu {
                op: rng.pick(&[AluOp::Add, AluOp::Sub, AluOp::Xor, AluOp::Shl, AluOp::Sar]),
                rd: r(rd),
                ra: r(ra),
                src,
            },
            7..12 => I::Load {
                rd: r(rd),
                base: r(0),
                offset: address(rng),
            },
            12..16 => store(ra, 0, address(rng)),
            16 | 17 => I::Cmp { ra: r(ra), src },
            18..21 => I::Branch {
                condition: rng.pick(&[Condition::Eq, Condition::Ne, Condition::Lt, Condition::Geu]),
                offset: near,
            },
            21 => I::Jmp(JumpTarget::Relative(near)),
            22 => mov(rd, rng.below(65536)),
            _ => I::Nop,
        });
    }
    program.push(I::Halt);
    program.iter().map(|i| i.encode().unwrap()).collect()
}

fn program_rv32(rng: &mut Rng) -> Vec<u32> {
    let addi = |rd: u32, rs: u32, imm: i16| (imm as u32) << 20 | rs << 15 | rd << 7 | 0x13;
    let load = |f3: u32, rd: u32, imm: i16| (imm as u32) << 20 | f3 << 12 | rd << 7 | 0x03;
    let store = |f3: u32, rs: u32, imm: i16| {
        let imm = imm as u32;
        (imm >> 5 & 0x7F) << 25 | rs << 20 | f3 << 12 | (imm & 0x1F) << 7 | 0x23
    };
    let jal = |rd: u32, offset: i32| {
        let o = offset as u32;
        (o >> 20 & 1) << 31
            | (o >> 1 & 0x3FF) << 21
            | (o >> 11 & 1) << 20
            | (o >> 12 & 0xFF) << 12
            | rd << 7
            | 0x6F
    };
    let branch = |f3: u32, a: u32, b: u32, offset: i32| {
        let o = offset as u32;
        (o >> 12 & 1) << 31
            | (o >> 5 & 0x3F) << 25
            | b << 20
            | a << 15
            | f3 << 12
            | (o >> 1 & 0xF) << 8
            | (o >> 11 & 1) << 7
            | 0x63
    };
    let mut program = vec![
        addi(6, 0, HANDLER as i16),
        store(2, 6, -256 + 0x28),
        addi(6, 0, rng.below(4) as i16),
        store(2, 6, -256 + 0x20),
        addi(6, 0, 11 + rng.below(60) as i16),
        store(2, 6, -256 + 0x10),
        addi(6, 0, 0),
        jal(0, 24),
        addi(6, 0, 3),
        store(2, 6, -256 + 0x24),
        load(2, 6, -256),
        store(0, 6, -256),
        0x3020_0073, // MRET
    ];
    for _ in 0..20 + rng.below(40) {
        let (rd, a, b) = (rng.below(6), rng.below(6), rng.below(6));
        let near = 4 * (rng.below(8) as i32 - 2);
        let byte = rng.below(4) as i16;
        program.push(match rng.below(20) {
            0..4 => addi(rd, a, rng.below(4096) as i16 - 2048),
            4..7 => rng.pick(&[0, 0x4000_0000]) | b << 20 | a << 15 | rd << 7 | 0x33,
            7..10 => load(2, rd, address(rng)),
            10 | 11 => load(rng.pick(&[0, 4]), rd, address(rng) + byte),
            12 | 13 => store(2, a, address(rng)),
            14 | 15 => store(0, a, address(rng) + byte),
            16 | 17 => branch(rng.pick(&[0, 1, 4, 7]), a, b, near),
            18 => jal(rd, near),
            _ => (rng.next() & 0xFFFF_F000) | rd << 7 | 0x37,
        });
    }
    program.push(0x0010_0073); // EBREAK
    program
}

/// What can be rebuilt from the events.
#[derive(Clone, PartialEq, Debug)]
struct Known {
    registers: Vec<u32>,
    flags: Flags,
    pc: u32,
    memory: Vec<u8>,
}

fn known(machine: &dyn Computer) -> Known {
    Known {
        registers: machine.registers().to_vec(),
        flags: machine.flags(),
        pc: machine.pc(),
        memory: machine.ram().bytes().to_vec(),
    }
}

/// Undoes one event. The state must be the one that it left.
fn undo(state: &mut Known, kind: EventKind) -> bool {
    match kind {
        EventKind::RegisterWritten { reg, old, new } => {
            std::mem::replace(&mut state.registers[usize::from(reg)], old) == new
        }
        EventKind::FlagsWritten { old, new, .. } => std::mem::replace(&mut state.flags, old) == new,
        EventKind::PcWritten { old, new } => std::mem::replace(&mut state.pc, old) == new,
        EventKind::MemoryWritten { address, old, new } => {
            let word = &mut state.memory[address as usize..][..4];
            let same = word == new.to_le_bytes();
            word.copy_from_slice(&old.to_le_bytes());
            same
        }
        _ => true,
    }
}

/// Differences found, by name: how many, and the first one.
#[derive(Default)]
struct Report(BTreeMap<&'static str, (u32, String)>);

impl Report {
    fn check(&mut self, name: &'static str, right: bool, detail: impl Fn() -> String) {
        let entry = self.0.entry(name).or_insert_with(|| (0, String::new()));
        if !right {
            entry.0 += 1;
            if entry.0 == 1 {
                entry.1 = detail();
            }
        }
    }
}

#[derive(Default, Debug)]
struct Covered {
    events: usize,
    interrupts: u64,
    discards: usize,
    split: u32,
    halted: u32,
    faulted: u32,
    abandoned: usize,
    lines: u64,
    typed: u32,
    missed: u32,
}

/// The value of the lines driven, and which ones.
fn lines(bus: &Bus, driver: Driver) -> (u32, u32) {
    let (low, high) = bus.data_from(driver).masks();
    (high, low | high)
}

fn signals(
    report: &mut Report,
    phase: MicroPhase,
    before: &Bus,
    bus: &Bus,
    new: &[Event],
    context: &dyn Fn() -> String,
) {
    let idle = Bus::default();
    let mut requests = 0;
    let mut data = [false; 3];
    for event in new {
        match event.kind {
            EventKind::ReadRequested { address } | EventKind::WriteRequested { address } => {
                requests += 1;
                let write = matches!(event.kind, EventKind::WriteRequested { .. });
                let (_, control) = bus.control().masks();
                let line = u32::from(write);
                report.check(
                    "bus: la petición está en las líneas",
                    bus.address().value() == Some(address) && control == 1 << line,
                    || format!("{event:?} {}", context()),
                );
            }
            EventKind::DataDriven {
                driver,
                data: value,
                ..
            } => {
                data[driver as usize] = true;
                report.check(
                    "bus: el dato está en las líneas",
                    lines(bus, driver).0 == value && lines(bus, driver).1 != 0,
                    || format!("{event:?} {}", context()),
                );
            }
            EventKind::BusReleased => report.check(
                "bus: libre cuando se dice",
                *before != idle && *bus == idle,
                || format!("{event:?} {}", context()),
            ),
            _ => {}
        }
    }
    report.check("bus: una petición por ciclo", requests <= 1, context);
    if phase == MicroPhase::Drive {
        // Without an event, it is the same request as before.
        let same = bus.address() == before.address() && bus.control() == before.control();
        report.check(
            "bus: ninguna petición sin evento",
            requests == 1 || *bus == idle || same,
            context,
        );
        let released = new.iter().any(|event| event.kind == EventKind::BusReleased);
        report.check(
            "bus: ninguna liberación sin evento",
            released == (*before != idle && *bus == idle),
            context,
        );
    }
    for driver in [Driver::Cpu, Driver::Ram, Driver::Device] {
        let silent = lines(bus, driver).1 != 0 && !data[driver as usize];
        let kept = lines(bus, driver) == lines(before, driver);
        report.check("bus: ningún dato sin evento", !silent || kept, context);
    }
}

fn stages(report: &mut Report, view: &CycleView, new: &[Event], context: &dyn Fn() -> String) {
    for event in new {
        if event.instruction == NO_INSTRUCTION {
            continue;
        }
        let held = view.stages[event.stage as usize];
        let right =
            held.activity != Activity::Empty && (held.id, held.pc) == (event.instruction, event.pc);
        report.check("etapa: la instrucción estaba en ella", right, || {
            format!("{event:?} {}", context())
        });
    }
}

fn review<C: Computer + Clone>(
    create: &dyn Fn(usize) -> C,
    view: &dyn Fn(&C) -> Option<CycleView>,
    rng: &mut Rng,
    report: &mut Report,
    covered: &mut Covered,
    context: &str,
) {
    let mut machine = create(65_536);
    let pipelined = view(&machine).is_some();
    // The same, recording different things all the time.
    let mut other = create(rng.pick(&[1, 7, 300]));
    let mut quiet = create(0);
    let mut total = 0;
    let mut states = vec![(0, known(&machine))];
    let mut flushed = BTreeSet::new();
    let mut expected_sequence = Some(0);
    let mut unseen = 0;
    let mut complete_from = 0;
    let mut last = (0, 0);
    let mut typed = 0;
    while machine.status() == Status::Running && machine.cycles() < 700 {
        if rng.below(60) == 0 {
            let byte = rng.next() as u8;
            covered.typed += 1;
            typed += 1;
            for machine in [&mut machine as &mut dyn Computer, &mut other, &mut quiet] {
                machine.type_character(byte);
            }
        }
        if rng.below(12) == 0 {
            let level = rng.pick(&[TraceLevel::Off, TraceLevel::Summary, TraceLevel::Full]);
            let seen = machine.event_counts().iter().sum::<u64>() as usize;
            if other.trace_level() == TraceLevel::Off && level != TraceLevel::Off {
                expected_sequence = (seen == unseen).then_some(()).and(expected_sequence);
                covered.missed += u32::from(seen != unseen);
            } else if other.trace_level() != TraceLevel::Off && level == TraceLevel::Off {
                unseen = seen;
            }
            if other.trace_level() != TraceLevel::Full && level == TraceLevel::Full {
                complete_from = seen;
            }
            other.set_trace_level(level);
        }
        let (phase, cycle, before) = (machine.phase(), machine.cycles(), *machine.bus());
        machine.step_phase();
        other.step_phase();
        quiet.step_phase();
        // Counted apart, so that a lost one would be noticed.
        let recorded = machine.event_counts().iter().sum::<u64>() as usize;
        let all = machine.last_events(recorded - total);
        report.check(
            "orden: números consecutivos",
            all.iter()
                .map(|event| event.sequence)
                .eq(total as u64..recorded as u64),
            || format!("{context}, ciclo {cycle}"),
        );
        let here = || format!("{context}, ciclo {cycle} {phase:?}");
        for event in &all {
            report.check(
                "orden: ciclo y microfase",
                (event.cycle, event.phase) == (cycle, phase)
                    || matches!(event.kind, EventKind::InterruptRequested { .. }),
                || format!("{event:?} {}", here()),
            );
            let moment = (event.cycle, event.phase as u8);
            report.check("orden: el tiempo no retrocede", moment >= last, || {
                format!("{event:?} {}", here())
            });
            last = moment;
        }
        signals(report, phase, &before, machine.bus(), &all, &here);
        if let Some(view) = view(&machine) {
            stages(report, &view, &all, &here);
            flushed.extend(
                view.stages
                    .iter()
                    .filter(|stage| stage.activity == Activity::Flushed)
                    .map(|stage| stage.id),
            );
        }
        total += all.len();
        states.push((total, known(&machine)));
        report.check(
            "estado: igual con cualquier traza",
            machine.state_hash() == other.state_hash()
                && machine.state_hash() == quiet.state_hash(),
            here,
        );
    }
    let events: Vec<Event> = machine.events().collect();
    covered.events += events.len();
    let here = || context.to_string();

    // Changing the level neither alters nor invents what is recorded.
    if other.trace_level() == TraceLevel::Full {
        let recorded: Vec<Event> = other.events().collect();
        let real = &events[complete_from.max(events.len() - recorded.len().min(events.len()))..];
        let same = recorded
            .iter()
            .map(|event| (event.cycle, event.kind))
            .eq(real.iter().map(|event| (event.cycle, event.kind)));
        report.check("niveles: los mismos eventos", same, here);
        if let (Some(event), Some(first)) = (recorded.first(), real.first()) {
            // Losing exactly one leaves the real number: the gap is one too.
            let gap = event.sequence != first.sequence;
            report.check(
                "niveles: hueco solo si faltan eventos",
                !gap || expected_sequence.is_none(),
                || format!("{} y {} {context}", event.sequence, first.sequence),
            );
        }
    }

    // Backwards, from the last state to each of the previous ones.
    let mut state = known(&machine);
    let mut left = events.len();
    for (count, wanted) in states.iter().rev() {
        while left > *count {
            left -= 1;
            let right = undo(&mut state, events[left].kind);
            report.check("atrás: cada cambio encaja", right, || {
                format!("{:?} {context}", events[left])
            });
        }
        report.check("atrás: cada estado anterior", state == *wanted, || {
            format!("{count} {context}")
        });
    }

    // What the hardware counted by itself.
    let counts = machine.event_counts();
    let caches = [Stage::Fetch, Stage::Memory]
        .into_iter()
        .filter_map(|stage| machine.cache(stage));
    let (hits, misses) = caches.fold((0, 0), |(hits, misses), cache| {
        (hits + cache.stats().hits, misses + cache.stats().misses)
    });
    report.check("contadores: aciertos de caché", counts[19] == hits, here);
    // The event tells when a miss begins and the cache counts those that end:
    // the program may go somewhere else in the meantime.
    report.check(
        "contadores: fallos de caché",
        if pipelined {
            counts[20] >= misses
        } else {
            counts[20] - misses <= 1
        },
        here,
    );
    report.check(
        "contadores: caracteres recibidos",
        counts[29] == typed,
        here,
    );
    report.check(
        "niveles: se sabe si falta algo",
        machine.counts_everything()
            && other.counts_everything() == (other.event_counts() == counts),
        here,
    );
    let sent = machine.devices().map_or(0, |devices| devices.sent());
    report.check("contadores: caracteres enviados", counts[25] == sent, here);
    covered.interrupts += counts[23];
    covered.lines += counts[21];

    // The life of each instruction.
    let mut discarded = BTreeSet::new();
    let mut addresses = BTreeMap::new();
    let mut decoded = BTreeSet::new();
    let mut previous: Option<Event> = None;
    for event in &events {
        if event.instruction != NO_INSTRUCTION {
            let pc = *addresses.entry(event.instruction).or_insert(event.pc);
            report.check("instrucción: una sola dirección", pc == event.pc, || {
                format!("{event:?} {context}")
            });
        }
        match event.kind {
            EventKind::Flushed { count, oldest } => {
                covered.split += u32::from(previous.is_some_and(|before| {
                    matches!(before.kind, EventKind::Flushed { .. }) && before.cycle == event.cycle
                }));
                for id in oldest..oldest + count {
                    report.check("descarte: una sola vez", discarded.insert(id), || {
                        format!("{id} {event:?} {context}")
                    });
                }
            }
            EventKind::InstructionDecoded { .. } => {
                decoded.insert(event.instruction);
            }
            _ => {}
        }
        let changes = matches!(
            event.kind,
            EventKind::RegisterWritten { .. }
                | EventKind::FlagsWritten { .. }
                | EventKind::MemoryWritten { .. }
                | EventKind::DeviceWritten { .. }
                | EventKind::Halted
        );
        report.check(
            "descarte: sin efectos después",
            !changes || !discarded.contains(&event.instruction),
            || format!("{event:?} {context}"),
        );
        previous = Some(*event);
    }
    if pipelined {
        covered.discards += discarded.len();
        report.check(
            "descarte: las mismas que las etapas",
            discarded == flushed,
            || {
                let missing: Vec<_> = flushed.difference(&discarded).collect();
                let extra: Vec<_> = discarded.difference(&flushed).collect();
                format!("faltan {missing:?}, sobran {extra:?} {context}")
            },
        );
    }
    covered.halted += u32::from(machine.status() == Status::Halted);
    covered.faulted += u32::from(matches!(machine.status(), Status::Faulted(_)));
    if machine.status() == Status::Halted {
        let finished = decoded.difference(&discarded).count() as u64;
        report.check(
            "instrucción: terminan las que se cuentan",
            finished == machine.retired(),
            || format!("{finished} {} {context}", machine.retired()),
        );
        covered.abandoned += addresses
            .keys()
            .filter(|id| !decoded.contains(id) && !discarded.contains(id))
            .count();
    }
}

fn events_agree_with_the_hardware(part: u64) {
    let mut rng = Rng(0x5EED_2026_1225 + part);
    let mut report = Report::default();
    let mut covered = Covered::default();
    for round in 0..50 {
        let mut shapes = Rng(round as u64 ^ 0xCAC4);
        let isa = if round % 2 == 0 { Isa::V1 } else { Isa::Rv32i };
        let program = if isa == Isa::V1 {
            program_v1(&mut rng)
        } else {
            program_rv32(&mut rng)
        };
        let config = Config {
            isa,
            ram_size: RAM,
            wait_states: rng.pick(&[0, 0, 1, 3]),
            caches: common::any_caches(|limit| shapes.below(limit)),
            devices: true,
            trace_capacity: 0,
        };
        let context = format!(
            "{round} {isa:?} esperas {} caché {:?}",
            config.wait_states, config.caches
        );
        let with = |trace_capacity| Config {
            trace_capacity,
            ..config
        };
        review(
            &|size| Machine::new(with(size), &program).unwrap(),
            &|_| None,
            &mut rng,
            &mut report,
            &mut covered,
            &format!("{context} multiciclo"),
        );
        for forwarding in [true, false] {
            review(
                &|size| Pipeline::new(with(size), forwarding, &program).unwrap(),
                // Before the first cycle there is nothing to see.
                &|machine| Some(machine.history().last().copied().unwrap_or_default()),
                &mut rng,
                &mut report,
                &mut covered,
                &format!("{context} pipeline {forwarding}"),
            );
        }
    }
    println!("{covered:?}");
    let mut wrong = 0;
    for (name, (count, first)) in &report.0 {
        println!(
            "{:5} {name}{}",
            count,
            if *count > 0 {
                format!("\n      {first}")
            } else {
                String::new()
            }
        );
        wrong += count;
    }
    assert_eq!(wrong, 0, "the events do not agree");
}

/// Two numbers with a hole between them: what had been discarded before.
#[test]
fn an_interrupt_after_a_jump_tells_exactly_what_it_discards() {
    let mut rng = Rng(7);
    let mut split = 0;
    for _ in 0..40 {
        let program = program_v1(&mut rng);
        let config = Config {
            ram_size: RAM,
            caches: common::caches(true),
            devices: true,
            trace_capacity: 65_536,
            ..Config::default()
        };
        let mut machine = Pipeline::new(config, true, &program).unwrap();
        machine.run(700);
        let events: Vec<Event> = machine.events().collect();
        for pair in events.windows(2) {
            if let [
                EventKind::Flushed { count, oldest },
                EventKind::Flushed { oldest: next, .. },
            ] = [pair[0].kind, pair[1].kind]
                && pair[0].cycle == pair[1].cycle
            {
                split += 1;
                assert!(next > oldest + count);
                assert_eq!(
                    (pair[0].instruction, pair[0].stage),
                    (pair[1].instruction, Stage::Writeback)
                );
            }
        }
        let discarded = events.iter().map(|event| match event.kind {
            EventKind::Flushed { count, .. } => u64::from(count),
            _ => 0,
        });
        assert_eq!(discarded.sum::<u64>(), machine.stats().flushed);
    }
    assert!(split > 0);
}

#[test]
fn a_gap_means_that_something_is_missing() {
    let program = [I::Nop.encode().unwrap(), I::Halt.encode().unwrap()];
    let config = Config {
        devices: true,
        trace_capacity: 100,
        ..Config::default()
    };
    let mut machine = Machine::new(config, &program).unwrap();
    machine.set_trace_level(TraceLevel::Off);
    machine.set_trace_level(TraceLevel::Full);
    machine.step_phase();
    assert_eq!(machine.events().next().unwrap().sequence, 0);
    assert!(machine.counts_everything());
    machine.set_trace_level(TraceLevel::Off);
    machine.type_character(b'a');
    machine.set_trace_level(TraceLevel::Summary);
    assert!(!machine.counts_everything());
    machine.reset();
    assert!(machine.counts_everything());
}

#[test]
fn every_typed_character_is_told_even_if_it_is_lost() {
    let config = Config {
        devices: true,
        trace_capacity: 2000,
        ..Config::default()
    };
    let mut machine = Machine::new(config, &[I::Nop.encode().unwrap()]).unwrap();
    for i in 0..1100 {
        machine.type_character(i as u8);
    }
    let told: Vec<_> = machine
        .events()
        .filter_map(|event| match event.kind {
            EventKind::CharacterReceived { byte, accepted } => Some((byte, accepted)),
            _ => None,
        })
        .collect();
    let waiting = machine.devices().unwrap().waiting();
    let expected: Vec<_> = (0..1100).map(|i| (i as u8, i < waiting)).collect();
    assert_eq!(told, expected);
    assert!(waiting < 1100);
}

#[test]
fn events_agree_with_the_hardware_1() {
    events_agree_with_the_hardware(1);
}

#[test]
fn events_agree_with_the_hardware_2() {
    events_agree_with_the_hardware(2);
}

#[test]
fn events_agree_with_the_hardware_3() {
    events_agree_with_the_hardware(3);
}

#[test]
fn events_agree_with_the_hardware_4() {
    events_agree_with_the_hardware(4);
}

#[test]
fn events_agree_with_the_hardware_5() {
    events_agree_with_the_hardware(5);
}

#[test]
fn events_agree_with_the_hardware_6() {
    events_agree_with_the_hardware(6);
}

#[test]
fn events_agree_with_the_hardware_7() {
    events_agree_with_the_hardware(7);
}

#[test]
fn events_agree_with_the_hardware_8() {
    events_agree_with_the_hardware(8);
}
