//! Compares the machine with a second, deliberately simple interpreter written
//! from ISA_V1.md. It shares no code with the core: it reads raw bit fields.

mod common;

use silicon_core::machine::Stage;
use silicon_core::{Computer, Config, Fault, Machine, Pipeline, Status};

const RAM: usize = 512;

#[derive(Clone, Copy, Debug, PartialEq)]
enum End {
    Running,
    Halted,
    Faulted(Fault),
}

struct Model {
    r: [u32; 8],
    pc: u32,
    /// Z, N, C, V.
    f: [bool; 4],
    mem: Vec<u8>,
    end: End,
    cycles: u64,
    retired: u64,
    wait: u64,
}

impl Model {
    fn load(&self, a: u32) -> u32 {
        (0..4).fold(0, |word, i| {
            word | u32::from(self.mem[a as usize + i]) << (8 * i)
        })
    }

    fn step(&mut self) {
        let pc = self.pc;
        if !pc.is_multiple_of(4) {
            self.cycles += 1;
            self.end = End::Faulted(Fault::FetchMisaligned { address: pc });
            return;
        }
        if pc as usize > RAM - 4 {
            self.cycles += 1;
            self.end = End::Faulted(Fault::FetchOutOfRange { address: pc });
            return;
        }
        let w = self.load(pc);
        let (op, d, a, b) = (
            w >> 26,
            (w >> 23 & 7) as usize,
            (w >> 20 & 7) as usize,
            (w >> 17 & 7) as usize,
        );
        let (m, imm) = (w >> 16 & 1, w & 0xFFFF);
        let sx = if imm >= 0x8000 {
            imm | 0xFFFF_0000
        } else {
            imm
        };

        let legal = (if m == 0 { imm == 0 } else { b == 0 })
            && match op {
                0x01 | 0x02 => m == 0 && d == 0 && a == 0 && b == 0,
                0x03 => a == 0,
                0x04 => m == 1 && a == 0,
                0x08 | 0x09 => m == 1,
                0x10..=0x14 => true,
                0x15 => m == 0 && b == 0,
                0x16..=0x18 => m == 0 || imm < 32,
                0x19 => d == 0,
                0x20 => d == 0 && a == 0,
                0x21..=0x28 => m == 1 && d == 0 && a == 0,
                _ => false,
            };
        if !legal {
            self.cycles += 2 + self.wait;
            self.end = End::Faulted(Fault::IllegalInstruction { word: w });
            return;
        }

        let x = self.r[a];
        let signed = if m == 1 { sx } else { self.r[b] };
        let unsigned = if m == 1 { imm } else { self.r[b] };
        let mut next = pc.wrapping_add(4);
        let mut cycles = 4 + self.wait;
        match op {
            0x01 => cycles -= 1,
            0x02 => {
                cycles -= 1;
                next = pc;
                self.end = End::Halted;
            }
            0x03 => self.r[d] = signed,
            0x04 => self.r[d] = self.r[d] % 0x1_0000 + imm * 0x1_0000,
            0x08 | 0x09 => {
                let address = x.wrapping_add(sx);
                let fault = if !address.is_multiple_of(4) {
                    Some(Fault::DataMisaligned { address })
                } else if address as usize > RAM - 4 {
                    Some(Fault::DataOutOfRange { address })
                } else {
                    None
                };
                if let Some(fault) = fault {
                    self.cycles += 4 + self.wait;
                    self.end = End::Faulted(fault);
                    return;
                }
                cycles += self.wait;
                if op == 0x08 {
                    cycles += 1;
                    self.r[d] = self.load(address);
                } else {
                    for i in 0..4 {
                        self.mem[address as usize + i] = (self.r[d] >> (8 * i)) as u8;
                    }
                }
            }
            0x10 => {
                let wide = u64::from(x) + u64::from(signed);
                let exact = i64::from(x as i32) + i64::from(signed as i32);
                self.r[d] = wide as u32;
                self.set(
                    wide as u32,
                    wide >> 32 == 1,
                    exact != i64::from(wide as i32),
                );
            }
            0x11 | 0x19 => {
                let exact = i64::from(x as i32) - i64::from(signed as i32);
                let result = exact as u32;
                if op == 0x11 {
                    self.r[d] = result;
                } else {
                    cycles -= 1;
                }
                self.set(result, x >= signed, exact != i64::from(result as i32));
            }
            0x12..=0x15 => {
                let result = match op {
                    0x12 => x & unsigned,
                    0x13 => x | unsigned,
                    0x14 => x ^ unsigned,
                    _ => u32::MAX - x,
                };
                self.r[d] = result;
                self.set(result, false, false);
            }
            0x16..=0x18 => {
                // One bit at a time, as the specification describes the carry.
                let (mut value, mut carry) = (x, false);
                for _ in 0..unsigned % 32 {
                    carry = if op == 0x16 {
                        value >= 1 << 31
                    } else {
                        value % 2 == 1
                    };
                    value = match op {
                        0x16 => value.wrapping_mul(2),
                        0x17 => value / 2,
                        _ => value / 2 + (value & 1 << 31),
                    };
                }
                self.r[d] = value;
                self.set(value, carry, false);
            }
            _ => {
                cycles -= 1;
                let [z, n, c, v] = self.f;
                let taken = match op {
                    0x20 => true,
                    0x21 => z,
                    0x22 => !z,
                    0x23 => n != v,
                    0x24 => n == v,
                    0x25 => !c,
                    0x26 => c,
                    0x27 => v,
                    _ => !v,
                };
                if op == 0x20 && m == 0 {
                    next = self.r[b];
                } else if taken {
                    next = next.wrapping_add(sx.wrapping_mul(4));
                }
            }
        }
        self.pc = next;
        self.cycles += cycles;
        self.retired += 1;
    }

    fn set(&mut self, result: u32, c: bool, v: bool) {
        self.f = [result == 0, result >= 1 << 31, c, v];
    }
}

/// SplitMix64 with an explicit seed.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ z >> 30).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ z >> 27).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ z >> 31
    }

    fn below(&mut self, n: u32) -> u32 {
        (self.next() % u64::from(n)) as u32
    }
}

const OPCODES: [u32; 25] = [
    0x01, 0x02, 0x03, 0x04, 0x08, 0x09, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19,
    0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28,
];

/// Mostly legal words, with operands that keep programs alive for a while.
fn random_word(rng: &mut Rng) -> u32 {
    if rng.below(100) == 0 {
        return rng.next() as u32;
    }
    let mut op = OPCODES[rng.below(25) as usize];
    if op == 0x02 && rng.below(4) != 0 {
        op = 0x03;
    }
    let (mut d, mut a, b) = (rng.below(8), rng.below(8), rng.below(8));
    let register_form = match op {
        0x01 | 0x02 | 0x15 => true,
        0x04 | 0x08 | 0x09 | 0x21..=0x28 => false,
        0x20 => rng.below(10) == 0,
        _ => rng.below(2) == 0,
    };
    if matches!(op, 0x01 | 0x02 | 0x19..=0x28) {
        d = 0;
    }
    if matches!(op, 0x01..=0x04 | 0x20..=0x28) {
        a = 0;
    }
    if matches!(op, 0x08 | 0x09) && rng.below(8) != 0 {
        a = 0; // R0 is kept small below, so most accesses are valid.
    }
    if d == 0 && matches!(op, 0x03 | 0x04 | 0x08 | 0x10..=0x18) && rng.below(16) != 0 {
        d = 1 + rng.below(7);
    }
    if register_form {
        let b = if matches!(op, 0x01 | 0x02 | 0x15) {
            0
        } else {
            b
        };
        return op << 26 | d << 23 | a << 20 | b << 17;
    }
    let imm = match op {
        0x08 | 0x09 => 256 + 4 * rng.below(60) + u32::from(rng.below(40) == 0),
        0x16..=0x18 => rng.below(32),
        0x20..=0x28 => (rng.below(12) as i32 - 4) as u32 & 0xFFFF,
        _ => [rng.below(0x1_0000), rng.below(8), 0x7FFF, 0x8000, 0xFFFF][rng.below(5) as usize],
    };
    op << 26 | d << 23 | a << 20 | 1 << 16 | imm
}

#[test]
fn matches_an_independent_interpreter() {
    let mut executed = [0u32; 64];
    let mut ends = [0u32; 7];
    for seed in 0..4000u64 {
        let mut rng = Rng(seed);
        let program: Vec<u32> = (0..64).map(|_| random_word(&mut rng)).collect();
        let wait_states = (seed % 4) as u8;
        let config = Config {
            ram_size: RAM as u32,
            wait_states,
            trace_capacity: 0,
            ..Config::default()
        };
        let mut machine = Machine::new(config, &program).unwrap();
        let mut model = Model {
            r: [0; 8],
            pc: 0,
            f: [false; 4],
            mem: machine.ram().bytes().to_vec(),
            end: End::Running,
            cycles: 0,
            retired: 0,
            wait: wait_states.into(),
        };
        for step in 0..300 {
            if model.end != End::Running {
                break;
            }
            let before = model.retired;
            let word = (model.pc.is_multiple_of(4) && model.pc as usize <= RAM - 4)
                .then(|| model.load(model.pc));
            model.step();
            machine.step_instruction();
            if let (Some(word), true) = (word, model.retired > before) {
                executed[(word >> 26) as usize] += 1;
            }

            let context = format!("seed {seed}, step {step}, word {word:x?}");
            let status = match model.end {
                End::Running => Status::Running,
                End::Halted => Status::Halted,
                End::Faulted(fault) => Status::Faulted(fault),
            };
            let flags = machine.flags();
            assert_eq!(machine.status(), status, "{context}");
            assert_eq!(machine.registers(), &model.r, "{context}");
            assert_eq!(machine.pc(), model.pc, "{context}");
            assert_eq!([flags.z, flags.n, flags.c, flags.v], model.f, "{context}");
            assert_eq!(machine.cycles(), model.cycles, "{context}");
            assert_eq!(machine.retired(), model.retired, "{context}");
            assert!(machine.ram().bytes() == model.mem, "memory: {context}");
        }
        ends[match model.end {
            End::Running => 0,
            End::Halted => 1,
            End::Faulted(Fault::FetchMisaligned { .. }) => 2,
            End::Faulted(Fault::FetchOutOfRange { .. }) => 3,
            End::Faulted(Fault::IllegalInstruction { .. }) => 4,
            End::Faulted(Fault::DataMisaligned { .. }) => 5,
            End::Faulted(Fault::DataOutOfRange { .. }) => 6,
        }] += 1;
    }
    println!("ends: {ends:?}");
    // The comparison is only worth something if it reaches every case.
    for op in OPCODES {
        assert!(
            executed[op as usize] >= 100,
            "opcode {op:#x}: {}",
            executed[op as usize]
        );
    }
    assert!(ends.iter().all(|count| *count > 0), "{ends:?}");
}

/// Both processors must agree after every instruction, whatever the timing.
#[test]
fn pipeline_matches_the_multicycle_machine() {
    let mut ends = [0u32; 7];
    let mut rewritten = 0;
    let mut lost = [0u64; 4];
    for seed in 0..6000u64 {
        let mut rng = Rng(seed ^ 0xA5A5_0000);
        let mut program: Vec<u32> = (0..64).map(|_| random_word(&mut rng)).collect();
        if seed % 3 == 0 {
            // Stores into the code that is about to be executed.
            for index in 0..60 {
                if rng.below(6) == 0 {
                    let target = 4 * (index as u32 + rng.below(6));
                    let source = 1 + rng.below(7);
                    program[index] = 0x09 << 26 | source << 23 | 1 << 16 | target;
                    if index > 0 {
                        // LOAD of a valid word into the register stored.
                        let word = 4 * rng.below(64);
                        program[index - 1] = 0x08 << 26 | source << 23 | 1 << 16 | word;
                    }
                }
            }
        }
        let mut shapes = Rng(seed ^ 0xCAC4_E000);
        let config = Config {
            ram_size: RAM as u32,
            wait_states: (seed % 4) as u8,
            caches: match seed / 8 % 2 {
                1 => common::any_caches(|limit| shapes.below(limit)),
                _ => [None; 2],
            },
            trace_capacity: 0,
            ..Config::default()
        };
        let forwarding = seed / 4 % 2 == 0;
        let mut multicycle = Machine::new(config, &program).unwrap();
        let mut pipeline = Pipeline::new(config, forwarding, &program).unwrap();
        for step in 0..300 {
            if multicycle.status() != Status::Running {
                break;
            }
            let address = multicycle.pc() as usize / 4;
            if let Some(word) = program.get(address)
                && multicycle.ram().read(multicycle.pc()) != Ok(*word)
                && multicycle.pc().is_multiple_of(4)
            {
                rewritten += 1;
            }
            multicycle.step_instruction();
            pipeline.step_instruction();
            let context = format!("seed {seed}, step {step}");
            assert_eq!(pipeline.status(), multicycle.status(), "{context}");
            assert_eq!(pipeline.registers(), multicycle.registers(), "{context}");
            assert_eq!(pipeline.flags(), multicycle.flags(), "{context}");
            assert_eq!(pipeline.instruction_address(), multicycle.pc(), "{context}");
            assert_eq!(pipeline.retired(), multicycle.retired(), "{context}");
        }
        for stage in [Stage::Fetch, Stage::Memory] {
            for machine in [&multicycle as &dyn Computer, &pipeline] {
                let coherent = machine
                    .cache(stage)
                    .is_none_or(|cache| cache.is_coherent(machine.ram()));
                assert!(coherent, "seed {seed}");
            }
        }
        // While running, a younger store may already have written.
        if multicycle.status() != Status::Running {
            assert!(pipeline.ram() == multicycle.ram(), "memory: seed {seed}");
            assert_eq!(pipeline.pc(), multicycle.pc(), "seed {seed}");
        }
        let stats = pipeline.stats();
        for (total, value) in lost.iter_mut().zip([
            stats.data_stalls,
            stats.memory_waits,
            stats.bus_conflicts,
            stats.flushed,
        ]) {
            *total += value;
        }
        ends[match multicycle.status() {
            Status::Running => 0,
            Status::Halted => 1,
            Status::Faulted(Fault::FetchMisaligned { .. }) => 2,
            Status::Faulted(Fault::FetchOutOfRange { .. }) => 3,
            Status::Faulted(Fault::IllegalInstruction { .. }) => 4,
            Status::Faulted(Fault::DataMisaligned { .. }) => 5,
            Status::Faulted(Fault::DataOutOfRange { .. }) => 6,
        }] += 1;
    }
    println!("ends: {ends:?}, rewritten: {rewritten}, lost: {lost:?}");
    assert!(ends.iter().all(|count| *count > 0), "{ends:?}");
    assert!(lost.iter().all(|count| *count > 1000), "{lost:?}");
    assert!(rewritten > 500, "{rewritten}");
}

/// Whether a branch with offset 0 meets its condition.
fn jumps_nowhere(before: &Model, op: u32, word: u32) -> bool {
    let [z, n, c, v] = before.f;
    let holds = [z, !z, n != v, n == v, !c, c, v, !v];
    word & 0xFFFF == 0 && matches!(op, 0x21..=0x28) && holds[op as usize - 0x21]
}

/// Fields read by an instruction, from the table of ISA_V1.md.
fn fact(before: &Model, after: &Model, word: u32) -> common::Fact {
    let op = word >> 26;
    let (d, a, b) = (word >> 23 & 7, word >> 20 & 7, word >> 17 & 7);
    let by_register = word >> 16 & 1 == 0;
    let first = match op {
        0x04 => Some(d),
        0x08 | 0x09 | 0x10..=0x19 => Some(a),
        _ => None,
    };
    let second = match op {
        0x09 => Some(d),
        0x03 | 0x10..=0x14 | 0x16..=0x20 if by_register => Some(b),
        _ => None,
    };
    let value = |reg: u32| (reg as u8, before.r[reg as usize]);
    let sources = [first.map(value), second.map(value)];
    let address = before.r[a as usize].wrapping_add_signed((word as u16 as i16).into());
    let writes = matches!(op, 0x03 | 0x04 | 0x08 | 0x10..=0x18);
    common::Fact {
        pc: before.pc,
        word,
        sources,
        written: writes.then(|| (d as u8, after.r[d as usize])),
        loaded: (op == 0x08).then(|| (address, after.r[d as usize])),
        stored: (op == 0x09).then(|| (address, before.r[d as usize])),
        jump: matches!(op, 0x20..=0x28).then_some(after.pc),
        // A jump to the next instruction is also taken.
        taken: after.pc != before.pc.wrapping_add(4)
            || op == 0x20
            || jumps_nowhere(before, op, word),
        flags: matches!(op, 0x10..=0x19).then_some(after.f),
        reads_flags: matches!(op, 0x21..=0x28).then_some(before.f),
    }
}

#[test]
fn events_tell_what_happened() {
    let mut seen = common::Seen::default();
    for seed in 0..1500u64 {
        let mut rng = Rng(seed ^ 0x5A5A_0000);
        let mut shapes = Rng(seed ^ 0xCAC4_E000);
        let program: Vec<u32> = (0..64).map(|_| random_word(&mut rng)).collect();
        let config = Config {
            ram_size: RAM as u32,
            wait_states: (seed % 3) as u8,
            caches: match seed / 3 % 2 {
                1 => common::any_caches(|limit| shapes.below(limit)),
                _ => [None; 2],
            },
            trace_capacity: 65_536,
            ..Config::default()
        };
        let create = |model: u64| -> Box<dyn Computer> {
            match model {
                0 => Box::new(Machine::new(config, &program).unwrap()),
                model => Box::new(Pipeline::new(config, model == 1, &program).unwrap()),
            }
        };
        let memory = create(0).ram().bytes().to_vec();
        let mut model = Model {
            r: [0; 8],
            pc: 0,
            f: [false; 4],
            mem: memory.clone(),
            end: End::Running,
            cycles: 0,
            retired: 0,
            wait: 0,
        };
        let mut facts = Vec::new();
        while model.end == End::Running && facts.len() < 150 {
            let before = Model {
                mem: model.mem.clone(),
                ..model
            };
            model.step();
            if model.retired > before.retired {
                facts.push(fact(&before, &model, before.load(before.pc)));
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
