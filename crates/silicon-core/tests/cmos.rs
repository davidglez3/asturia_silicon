//! The transistor cells: logic, analytic RC solution, energy and storage.

use silicon_core::cmos::{CELLS, CellSimulation, Node, RAMP, Sample, THRESHOLD, VDD, cell};

fn start(id: &str) -> CellSimulation {
    CellSimulation::new(cell(id).unwrap())
}

fn node(simulation: &CellSimulation, name: &str) -> usize {
    let nodes = &simulation.cell().nodes;
    nodes.iter().position(|(other, _)| *other == name).unwrap()
}

/// Logic value of a node, which must be close to a supply rail.
fn bit(simulation: &CellSimulation, name: &str) -> bool {
    let voltage = simulation.sample(0).voltages[node(simulation, name)];
    assert!(
        !(VDD / 50..=VDD * 49 / 50).contains(&voltage),
        "{name}: {voltage}"
    );
    voltage > VDD / 2
}

#[test]
fn gates_compute_their_function() {
    let mut inverter = start("inverter");
    assert!(bit(&inverter, "Y"));
    inverter.set_input(0, true);
    assert!(!bit(&inverter, "Y"));
    let (mut nand, mut nor) = (start("nand"), start("nor"));
    // Every transition between two input pairs, one input at a time.
    for step in 0..32u32 {
        let (input, high) = ((step & 1) as usize, step >> 1 & 1 == 1 || step % 7 == 3);
        for gate in [&mut nand, &mut nor] {
            gate.set_input(input, high);
        }
        let (a, b) = (bit(&nand, "A"), bit(&nand, "B"));
        assert_eq!(bit(&nand, "Y"), !(a && b));
        assert_eq!(bit(&nor, "Y"), !(a || b));
    }
}

#[test]
fn discharge_follows_the_rc_exponential() {
    let mut inverter = start("inverter");
    let output = node(&inverter, "Y");
    let samples = inverter.set_input(0, true);
    // N: 10 kΩ and 10 fF, so the time constant is 100 ps. Measured after the
    // input ramp, when only that transistor conducts.
    let at = |time: i64| samples.iter().find(|s| s.time == time).unwrap().voltages[output] as f64;
    let origin = at(RAMP);
    for time in [50, 100, 200, 400] {
        let expected = origin * (-(time as f64) / 100.0).exp();
        assert!(
            (at(RAMP + time) - expected).abs() < 0.01 * VDD as f64,
            "{time}"
        );
    }
}

/// ps until the output crosses half of the supply.
fn delay(samples: &[Sample], output: usize) -> i64 {
    let rising = samples[0].voltages[output] < VDD / 2;
    let crossed = samples
        .iter()
        .find(|s| (s.voltages[output] > VDD / 2) == rising);
    crossed.unwrap().time
}

#[test]
fn delays_depend_on_the_path() {
    let mut inverter = start("inverter");
    let y = node(&inverter, "Y");
    let fall = delay(&inverter.set_input(0, true), y);
    let rise = delay(&inverter.set_input(0, false), y);
    // P transistors resist twice as much.
    assert!(rise > fall * 3 / 2, "{rise} {fall}");

    let mut nor = start("nor");
    let y = node(&nor, "Y");
    nor.set_input(0, true);
    let series = delay(&nor.set_input(0, false), y);
    assert!(series > rise * 3 / 2, "{series} {rise}");
}

#[test]
fn energy_comes_from_the_supply_when_charging() {
    let mut inverter = start("inverter");
    inverter.set_input(0, true);
    let discharging = inverter.charge();
    inverter.set_input(0, false);
    let charging = inverter.charge();
    // Q = C · V, with 10 fF: µV · fF = nA · ps.
    let ideal = 10 * VDD;
    assert!((charging - ideal).abs() < ideal / 10, "{charging} {ideal}");
    // Only the instant in which both transistors conduct.
    assert!(discharging > 0 && discharging < ideal / 5, "{discharging}");
    // At rest there is no path from the supply to ground.
    assert!(
        inverter
            .sample(0)
            .currents
            .iter()
            .all(|current| current.abs() < 100)
    );
}

#[test]
fn sram_stores_a_bit() {
    let mut sram = start("sram");
    let (d, wl) = (0, 1);
    // It starts with a 0, and at rest nothing moves nor takes charge.
    assert_eq!((bit(&sram, "Q"), bit(&sram, "Q'")), (false, true));
    for value in [true, false] {
        let samples = sram.set_input(d, value);
        assert!(samples.iter().all(|s| s.currents.iter().all(|c| *c == 0)));
        assert_eq!(sram.charge(), 0);
    }
    for value in [true, false, true, true, false] {
        sram.set_input(d, value);
        sram.set_input(wl, true);
        sram.set_input(wl, false);
        assert_eq!(bit(&sram, "Q"), value);
        // With the word line low, the bit lines do not matter.
        sram.set_input(d, !value);
        assert_eq!(bit(&sram, "Q"), value);
        assert_eq!(bit(&sram, "Q'"), !value);
    }
}

#[test]
fn voltages_stay_between_the_rails() {
    for id in CELLS {
        let mut simulation = start(id);
        let inputs = simulation.cell().inputs.len();
        for step in 0..12 {
            for sample in simulation.set_input(step % inputs, (step / inputs).is_multiple_of(2)) {
                assert!(
                    sample.voltages.iter().all(|v| (0..=VDD).contains(v)),
                    "{id}"
                );
            }
        }
        assert!(
            simulation
                .cell()
                .nodes
                .iter()
                .any(|(_, node)| matches!(node, Node::Capacitor(_)))
        );
    }
    assert!(cell("none").is_none());
    const { assert!(THRESHOLD < VDD / 2) };
}
