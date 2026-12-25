//! RV32I: encodings, an independent interpreter and every processor.

mod common;

use silicon_core::cpu::operation::Isa;
use silicon_core::cpu::rv32::Instruction;
use silicon_core::machine::Stage;
use silicon_core::memory::cache::{Cache, Geometry};
use silicon_core::trace::EventKind;
use silicon_core::{Computer, Config, Fault, Machine, Pipeline, Status};

const RAM: usize = 1024;

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u32 {
        // SplitMix64.
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        (z ^ (z >> 31)) as u32
    }

    fn below(&mut self, limit: u32) -> u32 {
        self.next() % limit
    }
}

fn config(wait_states: u8, cache: bool) -> Config {
    Config {
        isa: Isa::Rv32i,
        ram_size: RAM as u32,
        wait_states,
        caches: common::caches(cache),
        ..Config::default()
    }
}

/// Legal words, written directly from the opcode table of the specification.
fn is_legal(word: u32) -> bool {
    let funct3 = word >> 12 & 7;
    let funct7 = word >> 25;
    match word & 0x7F {
        0b011_0111 | 0b001_0111 | 0b110_1111 => true,
        0b110_0111 | 0b000_1111 => funct3 == 0,
        0b110_0011 => funct3 != 2 && funct3 != 3,
        0b000_0011 => !matches!(funct3, 3 | 6 | 7),
        0b010_0011 => funct3 < 3,
        0b001_0011 => match funct3 {
            1 => funct7 == 0,
            5 => funct7 == 0 || funct7 == 0b010_0000,
            _ => true,
        },
        0b011_0011 => funct7 == 0 || funct7 == 0b010_0000 && matches!(funct3, 0 | 5),
        _ => matches!(word, 0x0000_0073 | 0x0010_0073 | 0x3020_0073),
    }
}

#[test]
fn every_legal_word_and_no_other_is_decoded() {
    let mut rng = Rng(1);
    let check = |word: u32| {
        let decoded = Instruction::decode(word);
        assert_eq!(decoded.is_some(), is_legal(word), "{word:#010x}");
        if let Some(instruction) = decoded {
            assert_eq!(instruction.encode(), Some(word), "{instruction}");
        }
    };
    // Every opcode, funct3 and funct7, with random registers.
    for fixed in 0..1u32 << 17 {
        let word = fixed & 0x7F | (fixed >> 7 & 7) << 12 | (fixed >> 10) << 25;
        for _ in 0..4 {
            let registers = rng.next() & 0x01FF_8F80;
            check(word | registers);
        }
    }
    for word in [0, u32::MAX, 0x73, 0x10_0073, 0x3020_0073, 0x20_0073] {
        check(word);
    }
}

/// An interpreter that shares nothing with the simulator.
struct Model {
    x: [u32; 32],
    pc: u32,
    mem: Vec<u8>,
    status: Status,
    retired: u64,
}

impl Model {
    fn bytes(&self, address: u32, count: u32) -> u32 {
        (0..count).fold(0, |value, i| {
            value | u32::from(self.mem[(address + i) as usize]) << (8 * i)
        })
    }

    fn data_fault(address: u32, size: u32) -> Option<Fault> {
        if !address.is_multiple_of(size) {
            Some(Fault::DataMisaligned { address })
        } else if address as usize >= RAM {
            Some(Fault::DataOutOfRange { address })
        } else {
            None
        }
    }

    fn step(&mut self) -> Result<(), Status> {
        let fault = |fault| Err(Status::Faulted(fault));
        let pc = self.pc;
        if pc as usize >= RAM {
            return fault(Fault::FetchOutOfRange { address: pc });
        }
        let word = self.bytes(pc, 4);
        if !is_legal(word) || word == 0x3020_0073 {
            return fault(Fault::IllegalInstruction { word });
        }
        let rd = (word >> 7 & 31) as usize;
        let a = self.x[(word >> 15 & 31) as usize];
        let b = self.x[(word >> 20 & 31) as usize];
        let funct3 = word >> 12 & 7;
        let negative = word >> 31 == 1;
        let i_imm = (word >> 20) | if negative { 0xFFFF_F000 } else { 0 };
        let s_imm = (i_imm & !31) | (word >> 7 & 31);
        let mut next = pc.wrapping_add(4);
        let mut result = None;
        match word & 0x7F {
            0x37 => result = Some(word & !0xFFF),
            0x17 => result = Some(pc.wrapping_add(word & !0xFFF)),
            0x6F => {
                result = Some(next);
                let imm = (word >> 21 & 0x3FF) * 2
                    + (word >> 20 & 1) * 2048
                    + (word & 0x000F_F000)
                    + if negative { 0xFFF0_0000 } else { 0 };
                next = pc.wrapping_add(imm);
            }
            0x67 => {
                result = Some(next);
                next = a.wrapping_add(i_imm) / 2 * 2;
            }
            0x63 => {
                let less = if funct3 & 2 == 0 {
                    i64::from(a as i32) < i64::from(b as i32)
                } else {
                    a < b
                };
                let holds = if funct3 < 4 { a == b } else { less };
                if holds != (funct3 & 1 == 1) {
                    let imm = (word >> 8 & 15) * 2
                        + (word >> 25 & 63) * 32
                        + (word >> 7 & 1) * 2048
                        + if negative { 0xFFFF_F000 } else { 0 };
                    next = pc.wrapping_add(imm);
                }
            }
            0x03 => {
                let address = a.wrapping_add(i_imm);
                let size = 1 << (funct3 & 3);
                if let Some(cause) = Self::data_fault(address, size) {
                    return fault(cause);
                }
                let mut value = self.bytes(address, size);
                let bits = 8 * size;
                if funct3 < 2 && value >> (bits - 1) == 1 {
                    value |= u32::MAX << bits;
                }
                result = Some(value);
            }
            0x23 => {
                let address = a.wrapping_add(s_imm);
                let size = 1 << funct3;
                if let Some(cause) = Self::data_fault(address, size) {
                    return fault(cause);
                }
                for i in 0..size {
                    self.mem[(address + i) as usize] = (b >> (8 * i)) as u8;
                }
            }
            0x13 | 0x33 => {
                let immediate = word & 0x20 == 0;
                let b = if immediate { i_imm } else { b };
                let alternative = word >> 30 & 1 == 1;
                let amount = b % 32;
                result = Some(match funct3 {
                    0 if alternative && !immediate => a.wrapping_add(!b).wrapping_add(1),
                    0 => a.wrapping_add(b),
                    1 => (u64::from(a) << amount) as u32,
                    2 => u32::from(i64::from(a as i32) < i64::from(b as i32)),
                    3 => u32::from(a < b),
                    4 => (a | b) & !(a & b),
                    5 if alternative => (i64::from(a as i32) >> amount) as u32,
                    5 => (u64::from(a) >> amount) as u32,
                    6 => !(!a & !b),
                    _ => !(!a | !b),
                });
            }
            0x0F => {}
            _ => {
                self.retired += 1;
                return Err(Status::Halted);
            }
        }
        if !next.is_multiple_of(4) {
            return fault(Fault::FetchMisaligned { address: next });
        }
        if let (Some(value), 1..) = (result, rd) {
            self.x[rd] = value;
        }
        self.pc = next;
        self.retired += 1;
        Ok(())
    }
}

/// Mostly valid instructions with short jumps and addresses in the data area.
fn random_word(rng: &mut Rng) -> u32 {
    let register = |rng: &mut Rng| match rng.below(8) {
        0 => 0,
        1 => rng.below(32),
        _ => 8 + rng.below(6),
    };
    let (rd, rs1, rs2) = (register(rng), register(rng), register(rng));
    let registers = rs2 << 20 | rs1 << 15 | rd << 7;
    let funct3 = rng.below(8) << 12;
    let no_base = registers & !(31 << 15);
    match rng.below(32) {
        0 => rng.next(),
        1 => [0x73, 0x10_0073, 0x3020_0073, 0x0FF0_000F][rng.below(4) as usize],
        2..=3 => rng.next() & !0xFFF | rd << 7 | 0x37,
        4 => rng.below(2) << 12 | rd << 7 | 0x17,
        5..=6 => (1 + rng.below(6)) << 22 | (rng.below(40) / 39) << 21 | rd << 7 | 0x6F,
        // JALR to somewhere in the program.
        7 => rng.below(200) << 20 | no_base & 0xFFFFF | 0x67,
        8..=11 => {
            let backwards = u32::from(rng.below(6) == 0) * 0xFE00_0080;
            let offset = rng.below(4) << 10 | (rng.below(40) / 39) << 8;
            registers & !0xF80
                | [0, 1, 4, 5, 6, 7][rng.below(6) as usize] << 12
                | offset
                | backwards
                | 0x63
        }
        12..=16 => {
            let base = if rng.below(8) == 0 { rs1 << 15 } else { 0 };
            (512 + rng.below(520)) << 20
                | base
                | [0, 1, 2, 4, 5][rng.below(5) as usize] << 12
                | rd << 7
                | 0x03
        }
        17..=20 => {
            let base = if rng.below(8) == 0 { rs1 << 15 } else { 0 };
            let offset = if rng.below(8) == 0 {
                rng.below(256)
            } else {
                512 + rng.below(520)
            };
            offset >> 5 << 25 | rs2 << 20 | base | rng.below(3) << 12 | (offset & 31) << 7 | 0x23
        }
        21..=26 => {
            let alternative = u32::from(rng.below(2) == 0 && matches!(funct3 >> 12, 0 | 5)) << 30;
            alternative | registers | funct3 | 0x33
        }
        _ => {
            let imm = match funct3 >> 12 {
                1 => rng.below(32),
                5 => rng.below(32) | rng.below(2) << 10,
                _ => rng.below(4096),
            };
            imm << 20 | rs1 << 15 | funct3 | rd << 7 | 0x13
        }
    }
}

/// A cache written apart: each set is a list, with the last used at the front.
struct Lru {
    shape: Geometry,
    sets: Vec<Vec<u32>>,
    hits: u64,
    misses: u64,
    evicted: u32,
}

impl Lru {
    fn new(shape: Geometry) -> Self {
        let sets = shape.bytes / shape.line_bytes / shape.ways;
        Self {
            shape,
            sets: vec![Vec::new(); sets as usize],
            hits: 0,
            misses: 0,
            evicted: 0,
        }
    }

    fn read(&mut self, address: u32) {
        let number = address / self.shape.line_bytes;
        let count = self.sets.len();
        let set = &mut self.sets[number as usize % count];
        if let Some(position) = set.iter().position(|line| *line == number) {
            self.hits += 1;
            set.remove(position);
        } else {
            self.misses += 1;
            if set.len() == self.shape.ways as usize {
                set.pop();
                self.evicted += 1;
            }
        }
        set.insert(0, number);
    }

    fn check(&self, cache: &Cache, context: &str) {
        let stats = cache.stats();
        assert_eq!(
            (stats.hits, stats.misses),
            (self.hits, self.misses),
            "{context}"
        );
        let lines: Vec<_> = cache.lines().collect();
        for (expected, set) in self.sets.iter().zip(lines.chunks(self.shape.ways as usize)) {
            let mut present: Vec<_> = set.iter().flatten().collect();
            present.sort_by_key(|line| line.age);
            let numbers: Vec<_> = present
                .iter()
                .map(|line| line.address / self.shape.line_bytes)
                .collect();
            assert_eq!(&numbers, expected, "{context}");
        }
    }
}

#[test]
fn long_sequences_of_loads_match_an_independent_cache() {
    let mut evicted = 0;
    for seed in 0..600u64 {
        let mut rng = Rng(seed);
        // `lw x1, address(x0)`, mostly around a few places.
        let places: Vec<u32> = (0..6).map(|_| 512 + 4 * rng.below(128)).collect();
        let mut addresses = Vec::new();
        for _ in 0..100 {
            let place = places[rng.below(6) as usize];
            addresses.push(512 + (place + 4 * rng.below(4)) % 512);
        }
        let mut program: Vec<u32> = addresses.iter().map(|a| a << 20 | 0x2083).collect();
        program.push(0x0010_0073);
        let mut config = config((seed % 3) as u8, false);
        config.caches = common::any_caches(|limit| rng.below(limit));
        let Some(shape) = config.caches[1] else {
            continue;
        };
        let mut reference = Lru::new(shape);
        addresses
            .iter()
            .for_each(|address| reference.read(*address));
        evicted += reference.evicted;
        let machines: [Box<dyn Computer>; 3] = [
            Box::new(Machine::new(config, &program).unwrap()),
            Box::new(Pipeline::new(config, true, &program).unwrap()),
            Box::new(Pipeline::new(config, false, &program).unwrap()),
        ];
        for mut machine in machines {
            machine.run(1_000_000);
            assert_eq!(machine.status(), Status::Halted);
            reference.check(
                machine.cache(Stage::Memory).unwrap(),
                &format!("seed {seed} {shape:?}"),
            );
        }
    }
    assert!(evicted > 5000, "{evicted}");
}

#[test]
fn every_processor_matches_an_independent_interpreter() {
    let mut ends = [0u32; 7];
    let (mut compared, mut evicted) = (0, 0);
    let mut executed = std::collections::BTreeMap::new();
    for seed in 0..4000u64 {
        let mut rng = Rng(seed);
        let program: Vec<u32> = (0..64).map(|_| random_word(&mut rng)).collect();
        let mut config = config((seed % 3) as u8, false);
        if seed / 3 % 2 == 1 {
            let mut shapes = Rng(seed ^ 0xCAC4_E000);
            config.caches = common::any_caches(|limit| shapes.below(limit));
        }
        let mut reference = config.caches.map(|shape| shape.map(Lru::new));
        let mut multicycle = Machine::new(config, &program).unwrap();
        let mut pipeline = Pipeline::new(config, seed / 6 % 2 == 0, &program).unwrap();
        let mut model = Model {
            x: [0; 32],
            pc: 0,
            mem: multicycle.ram().bytes().to_vec(),
            status: Status::Running,
            retired: 0,
        };
        for step in 0..200 {
            if model.status != Status::Running {
                break;
            }
            if (model.pc as usize) < RAM {
                let word = model.bytes(model.pc, 4);
                let funct3 = if matches!(word & 0x7F, 0x37 | 0x17 | 0x6F) {
                    0
                } else {
                    word >> 12 & 7
                };
                let alternative = matches!(word & 0x7F, 0x13 | 0x33)
                    && matches!(funct3, 0 | 5)
                    && (word & 0x20 != 0 || funct3 == 5)
                    && word >> 30 & 1 == 1;
                *executed
                    .entry((word & 0x7F, funct3, alternative))
                    .or_insert(0) += 1;
            }
            let (pc, ram) = (model.pc, 0..RAM as u32);
            if ram.contains(&pc) {
                if let Some(code) = &mut reference[0] {
                    code.read(pc);
                }
                let word = model.bytes(pc, 4);
                let offset = (word as i32 >> 20) as u32;
                let address = model.x[(word >> 15 & 31) as usize].wrapping_add(offset);
                let size = 1 << (word >> 12 & 3);
                if let Some(data) = &mut reference[1]
                    && word & 0x7F == 3
                    && is_legal(word)
                    && address.is_multiple_of(size)
                    && ram.contains(&address)
                {
                    data.read(address);
                }
            }
            if let Err(status) = model.step() {
                model.status = status;
            }
            for machine in [&mut multicycle as &mut dyn Computer, &mut pipeline] {
                machine.step_instruction();
                let context = format!("seed {seed}, step {step}, pc {:#x}", model.pc);
                assert_eq!(machine.status(), model.status, "{context}");
                assert_eq!(machine.registers(), model.x, "{context}");
                assert_eq!(machine.instruction_address(), model.pc, "{context}");
                assert_eq!(machine.retired(), model.retired, "{context}");
            }
        }
        for machine in [&multicycle as &dyn Computer, &pipeline] {
            // A younger store never reaches the memory after a fault.
            assert!(model.status == Status::Running || machine.ram().bytes() == model.mem);
            for stage in [Stage::Fetch, Stage::Memory] {
                let cache = machine.cache(stage);
                assert!(cache.is_none_or(|cache| cache.is_coherent(machine.ram())));
            }
        }
        // The pipeline also fetches what a jump discards, so only its data can
        // be compared, and not while a younger instruction is reading.
        let [code, data] = &reference;
        let context = format!("seed {seed}, {:?}", config.caches);
        for (cache, stage) in [(code, Stage::Fetch), (data, Stage::Memory)] {
            if let Some(cache) = cache {
                cache.check(multicycle.cache(stage).unwrap(), &context);
                compared += 1;
                evicted += cache.evicted;
            }
        }
        if let (Some(data), Status::Halted) = (data, model.status) {
            data.check(pipeline.cache(Stage::Memory).unwrap(), &context);
        }
        ends[match model.status {
            Status::Running => 0,
            Status::Halted => 1,
            Status::Faulted(Fault::FetchMisaligned { .. }) => 2,
            Status::Faulted(Fault::FetchOutOfRange { .. }) => 3,
            Status::Faulted(Fault::IllegalInstruction { .. }) => 4,
            Status::Faulted(Fault::DataMisaligned { .. }) => 5,
            Status::Faulted(Fault::DataOutOfRange { .. }) => 6,
        }] += 1;
    }
    println!("{ends:?} {executed:?}");
    println!("{compared} caches, {evicted} lines evicted");
    assert!(compared > 2000 && evicted > 400, "{compared} {evicted}");
    assert!(ends.iter().all(|count| *count > 5), "{ends:?}");
    // LUI, AUIPC, JAL, JALR, 6 branches, 5 loads, 3 stores, 9 with immediate,
    // 10 with registers, FENCE and SYSTEM.
    let common = executed
        .iter()
        .filter(|((opcode, funct3, _), count)| **count >= 50 && (*opcode != 0x0F || *funct3 == 0))
        .count();
    assert_eq!(common, 39, "{executed:?}");
}

#[test]
fn bytes_travel_in_their_lanes() {
    // lui x1, 0x12345; addi x1, x1, 0x678; sb x1, 0x101(x0); sh x1, 0x102(x0);
    // lbu x2, 0x101(x0); ebreak
    let program = [
        0x1234_50B7,
        0x6780_8093,
        0x1010_00A3 & !0x01F0_0000 | 1 << 20,
        0x1010_1123 & !0x01F0_0000 | 1 << 20,
        0x1010_4103,
        0x0010_0073,
    ];
    let mut machine = Machine::new(
        Config {
            trace_capacity: 1000,
            ..config(0, false)
        },
        &program,
    )
    .unwrap();
    let mut writes = Vec::new();
    while machine.status() == Status::Running {
        machine.step_phase();
        let bus = machine.bus();
        if bus.control().masks().1 == 2 {
            writes.push((bus.byte_enables().masks().1, bus.data().masks()));
        }
    }
    writes.dedup();
    // The other lines are floating.
    assert_eq!(
        writes,
        [
            (0b0010, (0x0000_8700, 0x0000_7800)),
            (0b1100, (0xA987_0000, 0x5678_0000)),
        ]
    );
    assert_eq!(machine.ram().read(0x100), Ok(0x5678_7800));
    assert_eq!(machine.registers()[2], 0x78);
    let written: Vec<_> = machine
        .events()
        .filter_map(|event| match event.kind {
            EventKind::MemoryWritten { address, old, new } => Some((address, old, new)),
            _ => None,
        })
        .collect();
    assert_eq!(written, [(0x100, 0, 0x7800), (0x100, 0x7800, 0x5678_7800)]);
}

#[test]
fn starts_at_the_entry_point() {
    // The first word is illegal; the program is `ebreak` at 8.
    let program = [0, 0, 0x0010_0073];
    let config = config(0, true);
    let mut machines: [Box<dyn Computer>; 2] = [
        Box::new(Machine::new(config, &[]).unwrap()),
        Box::new(Pipeline::new(config, true, &[]).unwrap()),
    ];
    for machine in &mut machines {
        machine.load_image(&program, 8).unwrap();
        for _ in 0..2 {
            assert_eq!(machine.pc(), 8);
            machine.run(100);
            assert_eq!(machine.status(), Status::Halted);
            assert_eq!(machine.instruction_address(), 8);
            machine.reset();
        }
    }
}

#[test]
fn interrupts_return_with_mret() {
    // A handler at 0x40 counts in x31 and stops the timer.
    let mut program = vec![0x0000_0013; 32];
    let main = [
        0x0400_0293, // addi x5, x0, 0x40
        0xF250_2423, // sw x5, -216(x0): handler
        0x0010_0293, // addi x5, x0, 1
        0xF250_2023, // sw x5, -224(x0): enable the timer
        0x00B0_0313, // addi x6, x0, 11
        0xF060_2823, // sw x6, -240(x0): period
        0x0000_0013,
        0x0000_0013,
        0x0000_0013,
        0xFE0F_8EE3, // beq x31, x0, -4
        0x0010_0073,
    ];
    program[..main.len()].copy_from_slice(&main);
    program[16..20].copy_from_slice(&[
        0xF000_2823, // sw x0, -240(x0)
        0xF250_2223, // sw x5, -220(x0)
        0x001F_8F93, // addi x31, x31, 1
        0x3020_0073,
    ]);
    let config = Config {
        devices: true,
        ..config(1, true)
    };
    let mut machines: [Box<dyn Computer>; 3] = [
        Box::new(Machine::new(config, &program).unwrap()),
        Box::new(Pipeline::new(config, true, &program).unwrap()),
        Box::new(Pipeline::new(config, false, &program).unwrap()),
    ];
    for machine in &mut machines {
        machine.run(5000);
        assert_eq!(machine.status(), Status::Halted);
        assert_eq!(machine.registers()[31], 1);
        assert_eq!(machine.interrupted(), None);
    }
}

#[test]
fn a_byte_store_changes_an_instruction_already_fetched() {
    // The store turns `addi x2, x0, 1` into `addi x2, x0, 17`.
    let program = [0x0010_0093, 0x0010_05A3, 0x0010_0113, 0x0010_0073];
    for cache in [false, true] {
        for forwarding in [false, true] {
            let mut machine = Pipeline::new(config(0, cache), forwarding, &program).unwrap();
            machine.run(100);
            assert_eq!(machine.status(), Status::Halted);
            assert_eq!(machine.registers()[2], 17);
        }
    }
}

#[test]
fn a_cache_line_is_brought_by_whole_words() {
    // lb x2, 1(x0); ebreak
    let mut machine = Machine::new(config(0, true), &[0x0010_0103, 0x0010_0073]).unwrap();
    let mut reads = 0;
    while machine.status() == Status::Running {
        machine.step_phase();
        if machine.bus().control().masks().1 == 1 {
            reads += 1;
            assert_eq!(machine.bus().byte_enables().masks(), (0, 0xF));
        }
    }
    // Two lines, one of each cache, and three microphases per word.
    assert_eq!(reads, 2 * 4 * 3);
    assert_eq!(machine.registers()[2], 1);
}

#[test]
fn the_console_only_reacts_to_its_first_byte() {
    // lbu x1, -255(x0); lbu x2, -256(x0); sb x2, -255(x0); lw x3, -252(x0); ebreak
    let program = [
        0xF010_4083,
        0xF000_4103,
        0xF020_00A3,
        0xF040_2183,
        0x0010_0073,
    ];
    let config = Config {
        devices: true,
        ..config(0, false)
    };
    let mut multicycle = Machine::new(config, &program).unwrap();
    let mut pipeline = Pipeline::new(config, true, &program).unwrap();
    for machine in [&mut multicycle as &mut dyn Computer, &mut pipeline] {
        machine.type_character(b'x');
        machine.run(100);
        // Nothing left to read, and nothing is being sent.
        assert_eq!(machine.registers()[1..4], [0, b'x'.into(), 2]);
    }
}

/// Fields read by an instruction, from the formats of the specification.
fn fact(before: &Model, after: &Model, word: u32) -> common::Fact {
    let opcode = word & 0x7F;
    let (rd, rs1, rs2) = (word >> 7 & 31, word >> 15 & 31, word >> 20 & 31);
    let value = |reg: u32| (reg as u8, before.x[reg as usize]);
    let first = matches!(opcode, 0x67 | 0x03 | 0x13 | 0x63 | 0x23 | 0x33);
    let second = matches!(opcode, 0x63 | 0x23 | 0x33);
    let writes = rd != 0 && matches!(opcode, 0x37 | 0x17 | 0x6F | 0x67 | 0x03 | 0x13 | 0x33);
    let base = before.x[rs1 as usize];
    let load = base.wrapping_add_signed(word as i32 >> 20);
    let store = base.wrapping_add_signed(word as i32 >> 25 << 5 | rd as i32) & !3;
    let loaded = (opcode == 0x03).then(|| {
        let size = 1 << (word >> 12 & 3);
        let raw = before.bytes(load, size);
        let shift = 32 - 8 * size;
        let signed = word >> 14 & 1 == 0;
        let value = if signed {
            ((raw << shift) as i32 >> shift) as u32
        } else {
            raw
        };
        (load, value)
    });
    common::Fact {
        pc: before.pc,
        word,
        sources: [first.then(|| value(rs1)), second.then(|| value(rs2))],
        written: writes.then(|| (rd as u8, after.x[rd as usize])),
        loaded,
        stored: (opcode == 0x23).then(|| (store, after.bytes(store, 4))),
        jump: matches!(opcode, 0x63 | 0x67 | 0x6F).then_some(after.pc),
        // The random programs have no branch to the next instruction.
        taken: after.pc != before.pc.wrapping_add(4) || opcode != 0x63,
        flags: None,
        reads_flags: None,
    }
}

#[test]
fn events_tell_what_happened() {
    let mut seen = common::Seen::default();
    for seed in 0..5000u64 {
        let mut rng = Rng(seed ^ 0x5A5A_0000);
        // The words after the program are data, so that loads have something to extend.
        let mut program: Vec<u32> = (0..64).map(|_| random_word(&mut rng)).collect();
        program.extend((64..RAM / 4).map(|_| rng.next()));
        let config = Config {
            trace_capacity: 65_536,
            ..config((seed % 3) as u8, seed / 3 % 2 == 1)
        };
        let create = |model: u64| -> Box<dyn Computer> {
            match model {
                0 => Box::new(Machine::new(config, &program).unwrap()),
                model => Box::new(Pipeline::new(config, model == 1, &program).unwrap()),
            }
        };
        let memory = create(0).ram().bytes().to_vec();
        let mut model = Model {
            x: [0; 32],
            pc: 0,
            mem: memory.clone(),
            status: Status::Running,
            retired: 0,
        };
        let mut facts = Vec::new();
        while model.status == Status::Running && facts.len() < 150 {
            let before = Model {
                mem: model.mem.clone(),
                ..model
            };
            if let Err(status) = model.step() {
                model.status = status;
            }
            if model.retired > before.retired {
                facts.push(fact(&before, &model, before.bytes(before.pc, 4)));
            }
        }
        for kind in 0..3 {
            let mut machine = create(kind);
            for _ in 0..facts.len() {
                machine.step_instruction();
            }
            let context = format!("seed {seed}, model {kind}");
            common::replay(machine.as_ref(), &memory, 0, &context);
            common::check(machine.as_ref(), &facts, &mut seen, &context);
            common::levels(&|| create(kind), 200, &context);
        }
    }
    println!("{seen:?}");
    assert!(
        seen.forwarded > 1000 && seen.from_registers > 1000,
        "{seen:?}"
    );
    assert!(seen.discarded > 1000 && seen.waits > 1000, "{seen:?}");
    assert!(seen.loads > 1000 && seen.stores > 1000, "{seen:?}");
}
