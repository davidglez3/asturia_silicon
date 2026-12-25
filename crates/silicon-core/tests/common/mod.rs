//! Checks that events tell what an independent interpreter says that happened
//! (`docs/architecture/EVENTS.md`).

#![allow(dead_code)] // Each suite uses a part.

use std::collections::{BTreeMap, BTreeSet};

use silicon_core::Computer;
use silicon_core::cpu::alu::Flags;
use silicon_core::machine::Stage;
use silicon_core::memory::cache::{Geometry, LINE_SIZES, SIZES, WAYS};
use silicon_core::trace::{Component, Event, EventKind, Input, Operand, TraceLevel};

/// What a finished instruction did, obtained without the core.
#[derive(Clone, Debug, Default)]
pub struct Fact {
    pub pc: u32,
    pub word: u32,
    /// Registers read, and their values.
    pub sources: [Option<(u8, u32)>; 2],
    pub written: Option<(u8, u32)>,
    /// Address and value.
    pub loaded: Option<(u32, u32)>,
    /// Address of the word, and its contents afterwards.
    pub stored: Option<(u32, u32)>,
    /// Destination of a jump, taken or not.
    pub jump: Option<u32>,
    pub taken: bool,
    /// Z, N, C, V, if it writes them.
    pub flags: Option<[bool; 4]>,
    /// Those that decide a jump.
    pub reads_flags: Option<[bool; 4]>,
}

/// The usual caches, or none.
pub fn caches(present: bool) -> [Option<Geometry>; 2] {
    [present.then(Geometry::default); 2]
}

/// Any pair of caches: also without one of them.
pub fn any_caches(mut below: impl FnMut(u32) -> u32) -> [Option<Geometry>; 2] {
    [(); 2].map(|()| {
        let shape = Geometry {
            bytes: SIZES[below(SIZES.len() as u32) as usize],
            line_bytes: LINE_SIZES[below(LINE_SIZES.len() as u32) as usize],
            ways: WAYS[below(WAYS.len() as u32) as usize],
        };
        shape.is_valid().then_some(shape)
    })
}

/// How many times each interesting case was checked.
#[derive(Debug, Default)]
pub struct Seen {
    pub instructions: u32,
    pub forwarded: u32,
    pub from_registers: u32,
    pub discarded: u32,
    pub waits: u32,
    pub stores: u32,
    pub loads: u32,
}

fn bits(flags: Flags) -> [bool; 4] {
    [flags.z, flags.n, flags.c, flags.v]
}

/// Repeats the changes and arrives at the same state.
pub fn replay(machine: &dyn Computer, memory: &[u8], entry: u32, context: &str) {
    let mut registers = vec![0; machine.registers().len()];
    let (mut flags, mut pc, mut memory) = (Flags::default(), entry, memory.to_vec());
    for (index, event) in machine.events().enumerate() {
        assert_eq!(event.sequence, index as u64, "lost events: {context}");
        match event.kind {
            EventKind::RegisterWritten { reg, old, new } => {
                let register = &mut registers[usize::from(reg)];
                assert_eq!(std::mem::replace(register, new), old, "{context}");
            }
            EventKind::FlagsWritten { old, new, .. } => {
                assert_eq!(std::mem::replace(&mut flags, new), old, "{context}");
            }
            EventKind::PcWritten { old, new } => {
                assert_eq!(std::mem::replace(&mut pc, new), old, "{context}");
            }
            EventKind::MemoryWritten { address, old, new } => {
                let word = &mut memory[address as usize..][..4];
                assert_eq!(word, old.to_le_bytes(), "{context}");
                word.copy_from_slice(&new.to_le_bytes());
            }
            _ => {}
        }
    }
    assert_eq!(machine.registers(), registers, "{context}");
    assert_eq!(machine.flags(), flags, "{context}");
    assert_eq!(machine.pc(), pc, "{context}");
    assert!(machine.ram().bytes() == memory, "{context}");
}

fn only<T>(mut found: Vec<T>, context: &str) -> Option<T> {
    assert!(found.len() <= 1, "repeated: {context}");
    found.pop()
}

/// Compares the events of each finished instruction with the facts.
pub fn check(machine: &dyn Computer, facts: &[Fact], seen: &mut Seen, context: &str) {
    let mut by_instruction: BTreeMap<u32, Vec<Event>> = BTreeMap::new();
    let mut discarded = BTreeSet::new();
    let mut decoded = Vec::new();
    for event in machine.events() {
        by_instruction
            .entry(event.instruction)
            .or_default()
            .push(event);
        match event.kind {
            EventKind::Flushed { count, oldest } => discarded.extend(oldest..oldest + count),
            EventKind::InstructionDecoded { .. } => decoded.push(event.instruction),
            _ => {}
        }
    }
    for id in &discarded {
        seen.discarded += 1;
        let events = by_instruction.get(id).into_iter().flatten();
        for event in events {
            let changes = matches!(
                event.kind,
                EventKind::RegisterWritten { .. }
                    | EventKind::FlagsWritten { .. }
                    | EventKind::MemoryWritten { .. }
                    | EventKind::Halted
            );
            assert!(!changes, "{context}: discarded instruction {id}: {event:?}");
        }
    }
    decoded.retain(|id| !discarded.contains(id));
    assert!(
        decoded.windows(2).all(|pair| pair[0] < pair[1]),
        "{context}"
    );
    assert!(decoded.len() >= facts.len(), "{context}");

    // Only the pipeline fetches before knowing where the program goes on.
    let multicycle = by_instruction.values().flatten().all(|event| {
        !matches!(event.kind, EventKind::PcWritten { .. }) || event.stage != Stage::Fetch
    });
    // Last instruction that wrote each register, and in which cycle.
    let mut writers: BTreeMap<u8, (u32, u64)> = BTreeMap::new();
    let mut flags_written = None;
    for (fact, id) in facts.iter().zip(decoded) {
        seen.instructions += 1;
        let context = format!("{context}, instruction {id}, {fact:x?}");
        let events = &by_instruction[&id];
        assert!(events.iter().all(|event| event.pc == fact.pc), "{context}");
        let all = |select: &dyn Fn(&Event) -> Option<EventKind>| {
            events.iter().filter_map(select).collect::<Vec<_>>()
        };
        let decode = events
            .iter()
            .find_map(|event| match event.kind {
                EventKind::InstructionDecoded { instruction } => {
                    assert_eq!(instruction.encode(), Some(fact.word), "{context}");
                    Some(event.cycle)
                }
                _ => None,
            })
            .expect("it was decoded");

        // Where each operand has to come from, given when it was written.
        let origins = [0, 1].map(|i| {
            let (reg, value) = fact.sources[i]?;
            let late = writers.get(&reg).filter(|(_, cycle)| *cycle > decode);
            let operand = [Operand::A, Operand::B][i];
            let forwards = all(&|event| {
                matches!(event.kind, EventKind::Forwarded { operand: o, .. } if o == operand)
                    .then_some(event.kind)
            });
            let read = only(
                all(&|event| {
                    matches!(event.kind, EventKind::RegisterRead { operand: o, .. } if o == operand)
                        .then_some(event.kind)
                }),
                &context,
            );
            let Some(EventKind::RegisterRead {
                reg: r, value: v, ..
            }) = read
            else {
                panic!("operand {i} was not read: {context}");
            };
            assert_eq!(r, reg, "{context}");
            assert_eq!(late.is_some(), !forwards.is_empty(), "{context}");
            let Some((producer, _)) = late else {
                seen.from_registers += 1;
                assert_eq!(v, value, "{context}");
                return Some(Component::Registers);
            };
            for kind in forwards {
                seen.forwarded += 1;
                let EventKind::Forwarded {
                    value: v,
                    producer: p,
                    ..
                } = kind
                else {
                    unreachable!()
                };
                assert_eq!((v, p), (value, *producer), "{context}");
            }
            Some(Component::Latch)
        });
        let check_inputs = |inputs: [Input; 2]| {
            if let Some([z, n, c, v]) = fact.reads_flags {
                let value = [v, c, n, z]
                    .into_iter()
                    .enumerate()
                    .fold(0, |bits, (i, flag)| bits | u32::from(flag) << i);
                let late = flags_written.is_some_and(|cycle| cycle > decode);
                let from = if late {
                    Component::Latch
                } else {
                    Component::Flags
                };
                assert_eq!(inputs, [Input { value, from }, Input::NONE], "{context}");
                return;
            }
            for (i, input) in inputs.into_iter().enumerate() {
                if matches!(input.from, Component::Registers | Component::Latch) {
                    assert_eq!(Some(input.from), origins[i], "{context}");
                    assert_eq!(Some(input.value), fact.sources[i].map(|s| s.1), "{context}");
                }
            }
        };

        let mut written_flags = flags_written;
        let mut moves = 0;
        let (mut written, mut loaded, mut stored, mut jump, mut flags) =
            (vec![], vec![], vec![], vec![], vec![]);
        for event in events {
            let cached = machine.cache(event.stage).is_some();
            let route = event.route(cached);
            match event.kind {
                EventKind::PcWritten { old, new } if multicycle => {
                    assert_eq!(old, fact.pc, "{context}");
                    assert_eq!(new, fact.jump.unwrap_or(old.wrapping_add(4)), "{context}");
                    moves += 1;
                }
                EventKind::RegisterWritten { reg, new, .. } => written.push((reg, new)),
                EventKind::FlagsWritten { new, .. } => {
                    flags.push(bits(new));
                    written_flags = Some(event.cycle);
                }
                EventKind::MemoryWritten { address, new, .. } => stored.push((address, new)),
                EventKind::MemoryRead { address, value, .. } => {
                    let from = if cached {
                        Component::Cache
                    } else {
                        Component::Ram
                    };
                    assert_eq!(route, (from, Component::Latch), "{context}");
                    loaded.push((address, value));
                }
                EventKind::BranchResolved {
                    taken,
                    next,
                    inputs,
                } => {
                    assert!(taken || next == fact.pc.wrapping_add(4), "{context}");
                    assert_eq!(taken, fact.taken, "{context}");
                    check_inputs(inputs);
                    jump.push(next);
                }
                EventKind::ResultComputed { result, inputs } => {
                    check_inputs(inputs);
                    if let Some((address, _)) = fact.loaded {
                        assert_eq!(result, address, "{context}");
                    } else if let Some((address, _)) = fact.stored {
                        assert_eq!(result & !3, address, "{context}");
                    } else {
                        assert_eq!(Some(result), fact.written.map(|w| w.1), "{context}");
                    }
                }
                EventKind::FlagsComputed { inputs, flags } => {
                    check_inputs(inputs);
                    assert_eq!(Some(bits(flags)), fact.flags, "{context}");
                }
                EventKind::DataDriven { from, .. } if fact.stored.is_some() => {
                    if event.stage == Stage::Memory {
                        assert_eq!(Some(from), origins[1], "{context}");
                    }
                }
                EventKind::Stalled { on: Some(on), .. } => {
                    seen.waits += 1;
                    assert!(on.instruction < id, "{context}");
                    if let Some(reg) = on.register {
                        let mut sources = fact.sources.iter().flatten();
                        assert!(sources.any(|source| source.0 == reg), "{context}");
                        assert_eq!(writers[&reg].0, on.instruction, "{context}");
                    }
                }
                _ => {}
            }
            if let EventKind::RegisterWritten { reg, .. } = event.kind {
                writers.insert(reg, (id, event.cycle));
            }
        }
        // HALT leaves the PC where it is.
        let halts = events.iter().any(|event| event.kind == EventKind::Halted);
        assert_eq!(moves, u32::from(multicycle && !halts), "{context}");
        flags_written = written_flags;
        seen.stores += u32::from(fact.stored.is_some());
        seen.loads += u32::from(fact.loaded.is_some());
        assert_eq!(only(written, &context), fact.written, "{context}");
        assert_eq!(only(loaded, &context), fact.loaded, "{context}");
        assert_eq!(only(stored, &context), fact.stored, "{context}");
        assert_eq!(only(jump, &context), fact.jump, "{context}");
        assert_eq!(only(flags, &context), fact.flags, "{context}");
    }
}

/// Recording more or less does not change execution nor the totals.
pub fn levels(create: &dyn Fn() -> Box<dyn Computer>, cycles: u64, context: &str) {
    let mut machines = [TraceLevel::Full, TraceLevel::Summary, TraceLevel::Off].map(|level| {
        let mut machine = create();
        machine.set_trace_level(level);
        machine.run(cycles);
        machine
    });
    let [full, summary, off] = &mut machines;
    assert_eq!(full.state_hash(), summary.state_hash(), "{context}");
    assert_eq!(full.state_hash(), off.state_hash(), "{context}");
    assert_eq!(full.event_counts(), summary.event_counts(), "{context}");
    assert!(off.event_counts().iter().all(|count| *count == 0));
    let mut counted = [0; silicon_core::trace::KINDS];
    for event in full.events() {
        counted[event.kind.code()] += 1;
    }
    assert_eq!(&counted, full.event_counts(), "{context}");
    assert_eq!(summary.events().len() + off.events().len(), 0);

    // From now on they are the same machine, with a visible gap.
    let next = full.events().last().map_or(0, |event| event.sequence + 1);
    for (machine, paused) in [(summary, false), (off, true)] {
        machine.set_trace_level(TraceLevel::Full);
        machine.run(20);
        let first = machine.events().next();
        // After being off, a gap says that there were more events.
        let expected = if paused { 1 } else { next };
        assert!(
            first.is_none_or(|event| event.sequence == expected),
            "{context}"
        );
        machine.reset();
        assert_eq!(machine.trace_level(), TraceLevel::Full);
    }
}
