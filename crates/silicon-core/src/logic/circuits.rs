//! Catalogue of circuits. The interface explains them by their identifier.

use super::{Circuit, Gate, GateKind};
use GateKind::{And, Nand, Nor, Not, Or, Tristate, Xor};

/// Identifiers accepted by [`circuit`].
pub const CIRCUITS: [&str; 9] = [
    "gates",
    "mux",
    "decoder",
    "full-adder",
    "adder4",
    "sr-latch",
    "d-latch",
    "d-flip-flop",
    "bus",
];

/// Builds a circuit of the catalogue.
pub fn circuit(id: &str) -> Option<Circuit> {
    let mut c = Circuit::default();
    match id {
        "gates" => {
            let (a, b) = (c.input("A", 0), c.input("B", 1));
            for (row, kind) in [And, Or, Xor, Nand, Nor].into_iter().enumerate() {
                let out = c.gate(kind, &[a, b], kind.name(), (1, row as u32));
                c.output(out, row as u32);
            }
            let out = c.gate(Not, &[a], "NOT", (1, 5));
            c.output(out, 5);
        }
        "mux" => {
            let (a, b, s) = (c.input("A", 0), c.input("B", 2), c.input("S", 3));
            let not_s = c.gate(Not, &[s], "S'", (1, 1));
            let first = c.gate(And, &[a, not_s], "A1", (2, 0));
            let second = c.gate(And, &[b, s], "B1", (2, 2));
            let out = c.gate(Or, &[first, second], "Y", (3, 1));
            c.output(out, 1);
        }
        "decoder" => {
            let (a, b) = (c.input("A0", 0), c.input("A1", 2));
            let not_a = c.gate(Not, &[a], "A0'", (1, 0));
            let not_b = c.gate(Not, &[b], "A1'", (1, 2));
            let rows = [[not_a, not_b], [a, not_b], [not_a, b], [a, b]];
            for (row, inputs) in (0..).zip(rows) {
                let out = c.gate(And, &inputs, &format!("Y{row}"), (2, row));
                c.output(out, row);
            }
        }
        "full-adder" => {
            let (a, b, carry) = (c.input("A", 0), c.input("B", 1), c.input("Cin", 2));
            let (sum, carry) = c.full_adder([a, b, carry], 1, 0, "");
            c.output(sum, 0);
            c.output(carry, 1);
        }
        "adder4" => {
            let mut operands = Vec::new();
            for bit in 0..4 {
                let row = 3 * bit;
                let a = c.input(&format!("A{bit}"), row);
                let b = c.input(&format!("B{bit}"), row + 1);
                operands.push((a, b));
            }
            let mut carry = c.input("Cin", 12);
            for (bit, (a, b)) in (0..).zip(operands) {
                // Each adder waits for the carry of the previous one.
                let (sum, next) = c.full_adder([a, b, carry], 1 + bit, 3 * bit, &bit.to_string());
                c.output(sum, 3 * bit);
                carry = next;
            }
            c.output(carry, 12);
        }
        "sr-latch" => {
            let (r, s) = (c.input("R", 0), c.input("S", 1));
            let (q, not_q) = (c.net("Q"), c.net("Q'"));
            c.connect(Nor, &[r, not_q], q, (1, 0));
            c.connect(Nor, &[q, s], not_q, (1, 1));
            c.output(q, 0);
            c.output(not_q, 1);
        }
        "d-latch" => {
            let (d, enable) = (c.input("D", 0), c.input("E", 1));
            let (q, not_q) = c.d_latch(d, enable, 1, "");
            c.output(q, 0);
            c.output(not_q, 1);
        }
        "d-flip-flop" => {
            let (d, clock) = (c.input("D", 0), c.input("CLK", 1));
            // The first latch follows D while the clock is low, and the second
            // one copies it when the clock rises.
            let low = c.gate(Not, &[clock], "CLK'", (1, 2));
            let (master, _) = c.d_latch(d, low, 2, "m");
            let (q, not_q) = c.d_latch(master, clock, 4, "");
            c.output(q, 0);
            c.output(not_q, 1);
        }
        "bus" => {
            let (a, enable_a) = (c.input("A", 0), c.input("EA", 1));
            let (b, enable_b) = (c.input("B", 2), c.input("EB", 3));
            let line = c.net("Línea");
            c.connect(Tristate, &[a, enable_a], line, (1, 0));
            c.connect(Tristate, &[b, enable_b], line, (1, 2));
            c.output(line, 1);
        }
        _ => return None,
    }
    Some(c)
}

impl Circuit {
    fn net(&mut self, name: &str) -> usize {
        self.nets.push(name.to_string());
        self.nets.len() - 1
    }

    fn input(&mut self, name: &str, row: u32) -> usize {
        let net = self.net(name);
        self.inputs.push((net, row));
        net
    }

    fn output(&mut self, net: usize, row: u32) {
        self.outputs.push((net, row));
    }

    fn connect(&mut self, kind: GateKind, inputs: &[usize], output: usize, position: (u32, u32)) {
        self.gates.push(Gate {
            kind,
            inputs: inputs.to_vec(),
            output,
            position,
        });
    }

    fn gate(
        &mut self,
        kind: GateKind,
        inputs: &[usize],
        name: &str,
        position: (u32, u32),
    ) -> usize {
        let output = self.net(name);
        self.connect(kind, inputs, output, position);
        output
    }

    /// Returns the sum and the carry.
    fn full_adder(
        &mut self,
        [a, b, carry]: [usize; 3],
        column: u32,
        row: u32,
        suffix: &str,
    ) -> (usize, usize) {
        let half = self.gate(Xor, &[a, b], &format!("P{suffix}"), (column, row));
        let both = self.gate(And, &[a, b], &format!("G{suffix}"), (column, row + 1));
        let sum = self.gate(
            Xor,
            &[half, carry],
            &format!("S{suffix}"),
            (column + 1, row),
        );
        let passed = self.gate(
            And,
            &[half, carry],
            &format!("T{suffix}"),
            (column + 1, row + 1),
        );
        let name = format!("C{suffix}");
        let out = self.gate(Or, &[both, passed], &name, (column + 2, row + 1));
        (sum, out)
    }

    /// Four NAND gates. Returns the stored bit and its complement.
    fn d_latch(&mut self, d: usize, enable: usize, column: u32, suffix: &str) -> (usize, usize) {
        let set = self.gate(Nand, &[d, enable], &format!("S{suffix}'"), (column, 0));
        let reset = self.gate(Nand, &[set, enable], &format!("R{suffix}'"), (column, 1));
        let q = self.net(&format!("Q{suffix}"));
        let not_q = self.net(&format!("Q{suffix}'"));
        self.connect(Nand, &[set, not_q], q, (column + 1, 0));
        self.connect(Nand, &[q, reset], not_q, (column + 1, 1));
        (q, not_q)
    }
}
