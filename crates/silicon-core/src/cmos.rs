//! Small CMOS circuits (`docs/architecture/CMOS.md`).
//!
//! Approximate electrical model: a transistor is a switch with a fixed
//! resistance that conducts when its gate voltage exceeds a threshold, and
//! each node is a capacitor. It is not SPICE. Everything is computed with
//! integers, so it is also deterministic.
//!
//! Units: µV, kΩ, fF and ps, chosen so that kΩ · fF = ps.

/// Supply voltage, in µV.
pub const VDD: i64 = 1_800_000;
/// Gate voltage needed to conduct, in µV.
pub const THRESHOLD: i64 = 450_000;
/// Duration of an input change, in ps.
pub const RAMP: i64 = 20;
/// Time simulated after each input change, in ps.
pub const WINDOW: i64 = 2500;
/// Time between samples, in ps.
pub const SAMPLE: i64 = 10;

/// Transistor type.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Channel {
    /// Conducts with a high gate.
    N,
    /// Conducts with a low gate.
    P,
}

/// A transistor between two nodes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Transistor {
    /// Type.
    pub channel: Channel,
    /// Node connected to the gate.
    pub gate: usize,
    /// Ends of the channel: the upper one in the drawing and the lower one.
    pub ends: [usize; 2],
    /// Resistance while it conducts, in kΩ.
    pub resistance: i64,
}

/// What determines the voltage of a node.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Node {
    /// Ground.
    Ground,
    /// Supply.
    Supply,
    /// Input number `n`, or its complement.
    Input(usize, bool),
    /// Capacitance in fF.
    Capacitor(i64),
}

/// Transistors connected by nodes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Cell {
    /// Name of each input.
    pub inputs: Vec<&'static str>,
    /// Name and kind of each node.
    pub nodes: Vec<(&'static str, Node)>,
    /// Transistors.
    pub transistors: Vec<Transistor>,
    /// Nodes charged at the start; the others are at 0 V.
    pub charged: Vec<usize>,
}

/// Identifiers accepted by [`cell`].
pub const CELLS: [&str; 4] = ["inverter", "nand", "nor", "sram"];

/// Builds a cell of the catalogue.
pub fn cell(id: &str) -> Option<Cell> {
    let t = |channel, gate, upper, lower, resistance| Transistor {
        channel,
        gate,
        ends: [upper, lower],
        resistance,
    };
    // Electrons are more mobile than holes: a P transistor of the same size
    // has about twice the resistance.
    let n = |gate, upper, lower| t(Channel::N, gate, upper, lower, 10);
    let p = |gate, upper, lower| t(Channel::P, gate, upper, lower, 20);
    let (ground, supply) = (("GND", Node::Ground), ("VDD", Node::Supply));
    let input = |name, index| (name, Node::Input(index, false));
    let load = Node::Capacitor(10);
    let internal = Node::Capacitor(2);
    Some(match id {
        "inverter" => Cell {
            inputs: vec!["A"],
            nodes: vec![ground, supply, input("A", 0), ("Y", load)],
            transistors: vec![p(2, 1, 3), n(2, 3, 0)],
            charged: vec![],
        },
        "nand" => Cell {
            inputs: vec!["A", "B"],
            nodes: vec![
                ground,
                supply,
                input("A", 0),
                input("B", 1),
                ("Y", load),
                ("M", internal),
            ],
            transistors: vec![p(2, 1, 4), p(3, 1, 4), n(2, 4, 5), n(3, 5, 0)],
            charged: vec![],
        },
        "nor" => Cell {
            inputs: vec!["A", "B"],
            nodes: vec![
                ground,
                supply,
                input("A", 0),
                input("B", 1),
                ("Y", load),
                ("M", internal),
            ],
            transistors: vec![p(2, 1, 5), p(3, 5, 4), n(2, 4, 0), n(3, 4, 0)],
            charged: vec![],
        },
        // The access transistors must win over the P ones to write, and lose
        // against the N ones so that reading does not erase the bit.
        "sram" => Cell {
            inputs: vec!["D", "WL"],
            nodes: vec![
                ground,
                supply,
                input("BL", 0),
                ("BL'", Node::Input(0, true)),
                input("WL", 1),
                ("Q", internal),
                ("Q'", internal),
            ],
            transistors: vec![
                t(Channel::P, 6, 1, 5, 40),
                t(Channel::N, 6, 5, 0, 5),
                t(Channel::P, 5, 1, 6, 40),
                t(Channel::N, 5, 6, 0, 5),
                t(Channel::N, 4, 2, 5, 10),
                t(Channel::N, 4, 3, 6, 10),
            ],
            // It starts holding a 0. With both nodes equal, nothing would
            // decide its value.
            charged: vec![6],
        },
        _ => return None,
    })
}

/// State at an instant.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Sample {
    /// ps since the input change.
    pub time: i64,
    /// Voltage of each node, in µV.
    pub voltages: Vec<i64>,
    /// Conventional current of each transistor, in nA, positive from its
    /// upper end to the lower one.
    pub currents: Vec<i64>,
    /// Whether each transistor conducts, even if no current flows.
    pub conducting: Vec<bool>,
}

/// A cell and its voltages.
#[derive(Clone, Debug)]
pub struct CellSimulation {
    cell: Cell,
    inputs: Vec<bool>,
    voltages: Vec<i64>,
    /// Charge taken from the supply since the last input change, in nA · ps.
    charge: i64,
}

impl CellSimulation {
    /// Starts with every input low and waits.
    pub fn new(cell: Cell) -> Self {
        let mut simulation = Self {
            inputs: vec![false; cell.inputs.len()],
            voltages: vec![0; cell.nodes.len()],
            charge: 0,
            cell,
        };
        for index in simulation.cell.charged.clone() {
            simulation.voltages[index] = VDD;
        }
        for index in 0..simulation.voltages.len() {
            if let Some(voltage) = simulation.source(index, &simulation.inputs, None) {
                simulation.voltages[index] = voltage;
            }
        }
        for _ in 0..4 * WINDOW {
            simulation.advance(&simulation.inputs.clone(), 0);
        }
        simulation.charge = 0;
        simulation
    }

    /// Changes an input and returns samples of the following [`WINDOW`] ps.
    pub fn set_input(&mut self, input: usize, high: bool) -> Vec<Sample> {
        let before = self.inputs.clone();
        self.inputs[input] = high;
        self.charge = 0;
        let mut samples = Vec::new();
        for time in 0..=WINDOW {
            if time % SAMPLE == 0 {
                samples.push(self.sample(time));
            }
            self.advance(&before, time + 1);
        }
        samples
    }

    /// Situation now.
    pub fn sample(&self, time: i64) -> Sample {
        let transistors = self.cell.transistors.iter();
        Sample {
            time,
            voltages: self.voltages.clone(),
            currents: transistors.clone().map(|t| self.current(t)).collect(),
            conducting: transistors.map(|t| self.conducts(t)).collect(),
        }
    }

    /// Cell being simulated.
    pub fn cell(&self) -> &Cell {
        &self.cell
    }

    /// Charge taken from the supply since the last input change, in nA · ps
    /// (10⁻²¹ C).
    pub fn charge(&self) -> i64 {
        self.charge
    }

    /// Voltage of a node that does not depend on the circuit. `ramp` is the
    /// previous inputs and the time since the change.
    fn source(&self, index: usize, now: &[bool], ramp: Option<(&[bool], i64)>) -> Option<i64> {
        let level = |high: bool| if high { VDD } else { 0 };
        match self.cell.nodes[index].1 {
            Node::Ground => Some(0),
            Node::Supply => Some(VDD),
            Node::Input(input, inverted) => {
                let end = level(now[input] != inverted);
                Some(match ramp {
                    Some((before, time)) if time < RAMP => {
                        let start = level(before[input] != inverted);
                        start + (end - start) * time / RAMP
                    }
                    _ => end,
                })
            }
            Node::Capacitor(_) => None,
        }
    }

    fn conducts(&self, transistor: &Transistor) -> bool {
        let [upper, lower] = transistor.ends.map(|node| self.voltages[node]);
        let gate = self.voltages[transistor.gate];
        match transistor.channel {
            Channel::N => gate - upper.min(lower) > THRESHOLD,
            Channel::P => upper.max(lower) - gate > THRESHOLD,
        }
    }

    fn current(&self, transistor: &Transistor) -> i64 {
        let [upper, lower] = transistor.ends.map(|node| self.voltages[node]);
        if self.conducts(transistor) {
            (upper - lower) / transistor.resistance
        } else {
            0
        }
    }

    /// One picosecond.
    fn advance(&mut self, before: &[bool], time: i64) {
        let mut flow = vec![0; self.voltages.len()];
        for transistor in &self.cell.transistors {
            let current = self.current(transistor);
            let [upper, lower] = transistor.ends;
            flow[upper] -= current;
            flow[lower] += current;
        }
        for index in 0..self.voltages.len() {
            match self.cell.nodes[index].1 {
                Node::Capacitor(capacitance) => self.voltages[index] += flow[index] / capacitance,
                Node::Supply => self.charge -= flow[index],
                _ => {}
            }
        }
        for index in 0..self.voltages.len() {
            if let Some(voltage) = self.source(index, &self.inputs, Some((before, time))) {
                self.voltages[index] = voltage;
            }
        }
    }
}
