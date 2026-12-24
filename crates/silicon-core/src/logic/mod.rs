//! Digital logic at gate level (`docs/architecture/LOGIC.md`).
//!
//! Signals take the four values of the bus and every gate has a delay, in
//! arbitrary units. Changes propagate as events, so glitches are visible.

mod circuits;

use std::collections::BTreeMap;

use crate::bus::{Level, Lines};

pub use circuits::{CIRCUITS, circuit};

/// Gate function.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(missing_docs)]
pub enum GateKind {
    Not,
    And,
    Or,
    Nand,
    Nor,
    Xor,
    /// Drives its first input while the second one is 1; otherwise nothing.
    Tristate,
}

impl GateKind {
    /// Name used by the interface.
    pub const fn name(self) -> &'static str {
        match self {
            Self::Not => "NOT",
            Self::And => "AND",
            Self::Or => "OR",
            Self::Nand => "NAND",
            Self::Nor => "NOR",
            Self::Xor => "XOR",
            Self::Tristate => "TRI",
        }
    }

    /// Time from a change in an input to the change in the output. AND and OR
    /// cost more because they are a NAND or NOR followed by an inverter.
    pub const fn delay(self) -> u32 {
        match self {
            Self::Not | Self::Nand | Self::Nor | Self::Tristate => 1,
            Self::And | Self::Or => 2,
            Self::Xor => 3,
        }
    }

    /// Output for the given inputs. A floating input reads as unknown.
    pub fn evaluate(self, inputs: &[Level]) -> Level {
        use Level::{One, X, Z, Zero};
        let known = |level: Level| match level {
            Zero => Some(false),
            One => Some(true),
            Z | X => None,
        };
        let of = |bit: bool| if bit { One } else { Zero };
        // One input may decide the output even if the others are unknown.
        let reduce = |decisive: bool, result: bool| {
            if inputs.iter().any(|level| known(*level) == Some(decisive)) {
                of(result)
            } else if inputs.iter().all(|level| known(*level).is_some()) {
                of(!result)
            } else {
                X
            }
        };
        match self {
            Self::Not => known(inputs[0]).map_or(X, |bit| of(!bit)),
            Self::And => reduce(false, false),
            Self::Nand => reduce(false, true),
            Self::Or => reduce(true, true),
            Self::Nor => reduce(true, false),
            Self::Xor => inputs
                .iter()
                .try_fold(false, |parity, level| Some(parity ^ known(*level)?))
                .map_or(X, of),
            Self::Tristate => match known(inputs[1]) {
                Some(false) => Z,
                Some(true) => known(inputs[0]).map_or(X, of),
                None => X,
            },
        }
    }
}

/// A gate and its place in the drawing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Gate {
    /// Function.
    pub kind: GateKind,
    /// Nets read, in order.
    pub inputs: Vec<usize>,
    /// Net driven.
    pub output: usize,
    /// Column and row, in grid units.
    pub position: (u32, u32),
}

/// Gates connected by nets. Several gates may drive the same net.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Circuit {
    /// Name of each net.
    pub nets: Vec<String>,
    /// Nets controlled from outside, with their row in the drawing.
    pub inputs: Vec<(usize, u32)>,
    /// Nets shown as results, with their row in the drawing.
    pub outputs: Vec<(usize, u32)>,
    /// Gates.
    pub gates: Vec<Gate>,
}

/// A net changed its value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Change {
    /// Units since the simulation started.
    pub time: u32,
    /// Net.
    pub net: usize,
    /// New value.
    pub level: Level,
}

/// Units after which a circuit that keeps changing is considered unstable.
pub const SETTLE_LIMIT: u32 = 200;

/// A circuit and the state of its signals.
#[derive(Clone, Debug)]
pub struct Simulation {
    circuit: Circuit,
    levels: Vec<Level>,
    /// What each gate drives now, and the last value scheduled for it.
    driven: Vec<Level>,
    scheduled: Vec<Level>,
    time: u32,
    /// Pending outputs, by time and gate.
    queue: BTreeMap<(u32, usize), Level>,
}

impl Simulation {
    /// Starts with every input at 0 and waits until the signals are stable.
    /// Whatever the inputs do not determine remains unknown.
    pub fn new(circuit: Circuit) -> Self {
        let mut levels = vec![Level::X; circuit.nets.len()];
        for (net, _) in &circuit.inputs {
            levels[*net] = Level::Zero;
        }
        let unknown = vec![Level::X; circuit.gates.len()];
        let mut simulation = Self {
            levels,
            driven: unknown.clone(),
            scheduled: unknown,
            time: 0,
            queue: BTreeMap::new(),
            circuit,
        };
        for gate in 0..simulation.circuit.gates.len() {
            simulation.schedule(gate);
        }
        simulation.settle();
        simulation
    }

    /// Changes an input and returns every change until the circuit is stable,
    /// starting with the input itself, and whether it became stable.
    pub fn set_input(&mut self, input: usize, high: bool) -> (Vec<Change>, bool) {
        let net = self.circuit.inputs[input].0;
        let level = if high { Level::One } else { Level::Zero };
        let mut changes = Vec::new();
        self.change(net, level, &mut changes);
        // Only matters after an oscillation, which leaves gates half way.
        for gate in 0..self.circuit.gates.len() {
            self.schedule(gate);
        }
        let (mut rest, stable) = self.settle();
        changes.append(&mut rest);
        (changes, stable)
    }

    /// Circuit being simulated.
    pub fn circuit(&self) -> &Circuit {
        &self.circuit
    }

    /// Value of each net.
    pub fn levels(&self) -> &[Level] {
        &self.levels
    }

    /// Current time.
    pub fn time(&self) -> u32 {
        self.time
    }

    fn schedule(&mut self, index: usize) {
        let gate = &self.circuit.gates[index];
        let inputs: Vec<Level> = gate.inputs.iter().map(|net| self.levels[*net]).collect();
        let level = gate.kind.evaluate(&inputs);
        if level != self.scheduled[index] {
            self.scheduled[index] = level;
            self.queue
                .insert((self.time + gate.kind.delay(), index), level);
        }
    }

    fn settle(&mut self) -> (Vec<Change>, bool) {
        let limit = self.time + SETTLE_LIMIT;
        let mut changes = Vec::new();
        while let Some((&(time, _), _)) = self.queue.first_key_value() {
            if time > limit {
                // An unstable circuit has no value that can be trusted.
                self.queue.clear();
                self.scheduled.clone_from(&self.driven);
                return (changes, false);
            }
            self.time = time;
            // Everything that happens at the same time is applied together.
            let mut touched = Vec::new();
            while let Some(entry) = self.queue.first_entry() {
                if entry.key().0 != time {
                    break;
                }
                let ((_, gate), level) = entry.remove_entry();
                self.driven[gate] = level;
                touched.push(self.circuit.gates[gate].output);
            }
            touched.sort_unstable();
            touched.dedup();
            let next: Vec<(usize, Level)> = touched
                .iter()
                .map(|net| (*net, self.resolve(*net)))
                .collect();
            for (net, level) in next {
                self.change(net, level, &mut changes);
            }
        }
        (changes, true)
    }

    fn change(&mut self, net: usize, level: Level, changes: &mut Vec<Change>) {
        if self.levels[net] == level {
            return;
        }
        self.levels[net] = level;
        changes.push(Change {
            time: self.time,
            net,
            level,
        });
        for gate in 0..self.circuit.gates.len() {
            if self.circuit.gates[gate].inputs.contains(&net) {
                self.schedule(gate);
            }
        }
    }

    fn resolve(&self, net: usize) -> Level {
        let drivers = self.circuit.gates.iter().zip(&self.driven);
        drivers
            .filter(|(gate, _)| gate.output == net)
            .fold(Lines::FLOATING, |lines, (_, level)| {
                lines.resolve(Lines::single(*level))
            })
            .level(0)
    }
}
