//! Truth tables, storage, delays and conflicts of the gate-level circuits.

use silicon_core::bus::Level::{self, One, X, Z, Zero};
use silicon_core::logic::{CIRCUITS, Circuit, Gate, GateKind, Simulation, circuit};

fn start(id: &str) -> Simulation {
    Simulation::new(circuit(id).unwrap())
}

/// Sets every input, the first one in the lowest bit, and reads the outputs.
fn apply(simulation: &mut Simulation, inputs: u32) -> Vec<Level> {
    for index in 0..simulation.circuit().inputs.len() {
        let (_, stable) = simulation.set_input(index, inputs >> index & 1 == 1);
        assert!(stable);
    }
    read(simulation)
}

fn read(simulation: &Simulation) -> Vec<Level> {
    let outputs = simulation.circuit().outputs.iter();
    outputs.map(|(net, _)| simulation.levels()[*net]).collect()
}

fn bits(levels: &[Level]) -> u32 {
    levels.iter().rev().fold(0, |word, level| match level {
        Zero => word << 1,
        One => word << 1 | 1,
        other => panic!("{other:?} is not a bit"),
    })
}

#[test]
fn gates_with_unknown_inputs() {
    let check = |kind: GateKind, expected: [Level; 6]| {
        let pairs = [
            (Zero, Zero),
            (Zero, One),
            (One, One),
            (Zero, X),
            (One, Z),
            (X, X),
        ];
        for ((a, b), expected) in pairs.into_iter().zip(expected) {
            assert_eq!(kind.evaluate(&[a, b]), expected, "{kind:?} {a:?} {b:?}");
            if kind != GateKind::Tristate {
                assert_eq!(kind.evaluate(&[b, a]), expected, "{kind:?} {b:?} {a:?}");
            }
        }
    };
    check(GateKind::And, [Zero, Zero, One, Zero, X, X]);
    check(GateKind::Nand, [One, One, Zero, One, X, X]);
    check(GateKind::Or, [Zero, One, One, X, One, X]);
    check(GateKind::Nor, [One, Zero, Zero, X, Zero, X]);
    check(GateKind::Xor, [Zero, One, Zero, X, X, X]);
    check(GateKind::Tristate, [Z, Zero, One, X, X, X]);
    assert_eq!(
        [Zero, One, Z, X].map(|a| GateKind::Not.evaluate(&[a])),
        [One, Zero, X, X]
    );
}

#[test]
fn combinational_circuits_match_their_function() {
    let mut gates = start("gates");
    let mut mux = start("mux");
    let mut decoder = start("decoder");
    let mut full = start("full-adder");
    let mut adder = start("adder4");
    for n in 0..512u32 {
        let bit = |index: u32| n >> index & 1;
        let (a, b, c) = (bit(0), bit(1), bit(2));
        let not = |value: u32| value ^ 1;
        let expected = [a & b, a | b, a ^ b, not(a & b), not(a | b), not(a)];
        let word = expected.iter().rev().fold(0, |word, bit| word << 1 | bit);
        assert_eq!(bits(&apply(&mut gates, n)), word);
        assert_eq!(bits(&apply(&mut mux, n)), if c == 1 { b } else { a });
        assert_eq!(bits(&apply(&mut decoder, n)), 1 << (n & 3));
        assert_eq!(bits(&apply(&mut full, n)), a + b + c);
        // Inputs are A0, B0, A1, B1... and the carry.
        let word = |first: u32| (0..4).fold(0, |word, i| word | bit(first + 2 * i) << i);
        assert_eq!(bits(&apply(&mut adder, n)), word(0) + word(1) + bit(8));
    }
}

#[test]
fn the_carry_ripples() {
    let mut adder = start("adder4");
    // 1111 + 0000: the carry in has to cross the four adders.
    for bit in 0..4 {
        adder.set_input(2 * bit, true);
    }
    let start = adder.time();
    let (changes, stable) = adder.set_input(8, true);
    assert!(stable);
    assert_eq!(bits(&read(&adder)), 0b1_0000);
    // AND and OR in each stage: 4 units per bit.
    assert_eq!(changes.last().unwrap().time - start, 4 * 4);
}

#[test]
fn storage() {
    let mut latch = start("sr-latch");
    // R=S=0 from the beginning: nothing determines the stored bit.
    assert_eq!(read(&latch), [X, X]);
    for (inputs, q) in [(0b10, One), (0b00, One), (0b01, Zero), (0b00, Zero)] {
        assert_eq!(apply(&mut latch, inputs)[0], q);
    }
    assert_eq!(apply(&mut latch, 0b11), [Zero, Zero]);

    let mut latch = start("d-latch");
    let (d, enable) = (0, 1);
    latch.set_input(enable, true);
    assert_eq!(read(&latch), [Zero, One]);
    latch.set_input(d, true);
    assert_eq!(read(&latch), [One, Zero]);
    latch.set_input(enable, false);
    latch.set_input(d, false);
    assert_eq!(read(&latch), [One, Zero]);

    // The flip-flop only looks at D when the clock rises.
    let mut flip_flop = start("d-flip-flop");
    let (d, clock) = (0, 1);
    let mut stored = X;
    for (input, high) in [
        (clock, true),
        (clock, false),
        (d, true),
        (clock, true),
        (d, false),
        (d, true),
        (d, false),
        (clock, false),
        (d, true),
        (d, false),
        (clock, true),
    ] {
        flip_flop.set_input(input, high);
        if input == clock && high {
            stored = flip_flop.levels()[0];
        }
        assert_eq!(read(&flip_flop)[0], stored);
    }
    assert_eq!(stored, Zero);
}

#[test]
fn shared_line() {
    let mut bus = start("bus");
    // Inputs: A, EA, B, EB.
    for (inputs, line) in [
        (0b0000, Z),
        (0b0011, One),
        (0b0010, Zero),
        (0b1100, One),
        (0b1111, One),
        (0b1011, X),
        (0b0101, Z),
    ] {
        assert_eq!(apply(&mut bus, inputs), [line], "{inputs:04b}");
    }
}

#[test]
fn glitches_and_oscillation() {
    // Y = A and not A: always 0 once stable, but 1 for an instant.
    let gate = |kind, inputs: &[usize], output| Gate {
        kind,
        inputs: inputs.to_vec(),
        output,
        position: (0, 0),
    };
    let hazard = Circuit {
        nets: ["A", "N", "Y"].map(String::from).to_vec(),
        inputs: vec![(0, 0)],
        outputs: vec![(2, 0)],
        gates: vec![
            gate(GateKind::Not, &[0], 1),
            gate(GateKind::And, &[0, 1], 2),
        ],
    };
    let mut simulation = Simulation::new(hazard);
    let start = simulation.time();
    let (changes, _) = simulation.set_input(0, true);
    let output: Vec<_> = changes
        .iter()
        .filter(|c| c.net == 2)
        .map(|c| (c.time - start, c.level))
        .collect();
    assert_eq!(output, [(2, One), (3, Zero)]);

    let ring = Circuit {
        nets: ["E", "Y"].map(String::from).to_vec(),
        inputs: vec![(0, 0)],
        outputs: vec![(1, 0)],
        gates: vec![gate(GateKind::Nand, &[0, 1], 1)],
    };
    let mut simulation = Simulation::new(ring);
    assert!(!simulation.set_input(0, true).1);
    // It recovers when the loop is broken.
    assert!(simulation.set_input(0, false).1);
    assert_eq!(read(&simulation), [One]);

    // An unrelated input does not make it look stable.
    let ring = Circuit {
        nets: ["E", "Y", "B", "N"].map(String::from).to_vec(),
        inputs: vec![(0, 0), (2, 1)],
        outputs: vec![(1, 0)],
        gates: vec![
            gate(GateKind::Nand, &[0, 1], 1),
            gate(GateKind::Not, &[2], 3),
        ],
    };
    let mut simulation = Simulation::new(ring);
    assert!(!simulation.set_input(0, true).1);
    assert!(!simulation.set_input(1, true).1);
    assert!(simulation.set_input(0, false).1);
}

#[test]
fn catalogue_is_well_formed() {
    assert!(circuit("none").is_none());
    for id in CIRCUITS {
        let circuit = circuit(id).unwrap();
        let mut places: Vec<_> = circuit.gates.iter().map(|gate| gate.position).collect();
        places.sort_unstable();
        places.dedup();
        assert_eq!(places.len(), circuit.gates.len(), "{id}: overlapping gates");
        for net in 0..circuit.nets.len() {
            let used = circuit.inputs.iter().any(|(input, _)| *input == net)
                || circuit.gates.iter().any(|gate| gate.output == net);
            assert!(used, "{id}: {} has no origin", circuit.nets[net]);
        }
    }
}
