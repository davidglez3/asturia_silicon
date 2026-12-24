//! Interface of the gate and transistor simulators. Descriptions are JSON
//! text, because they are read once; the traces are numbers.

use silicon_core::bus::Level;
use silicon_core::cmos::{self, CellSimulation, Channel, Node};
use silicon_core::logic::{self, Simulation};
use wasm_bindgen::prelude::*;

/// Names come from the catalogues, and none needs to be escaped.
fn list<T>(items: impl IntoIterator<Item = T>, write: impl Fn(T) -> String) -> String {
    let items: Vec<String> = items.into_iter().map(write).collect();
    format!("[{}]", items.join(","))
}

fn level(level: Level) -> u32 {
    match level {
        Level::Zero => 0,
        Level::One => 1,
        Level::Z => 2,
        Level::X => 3,
    }
}

/// A gate-level circuit.
#[wasm_bindgen]
pub struct LogicLab(Simulation);

#[wasm_bindgen]
impl LogicLab {
    /// Opens a circuit of the catalogue.
    #[wasm_bindgen(constructor)]
    pub fn new(id: &str) -> Result<Self, JsError> {
        let circuit = logic::circuit(id).ok_or_else(|| JsError::new("circuito desconocido"))?;
        Ok(Self(Simulation::new(circuit)))
    }

    /// Nets, inputs, outputs and gates, as JSON.
    pub fn describe(&self) -> String {
        let circuit = self.0.circuit();
        let pin = |(net, row): &(usize, u32)| format!("[{net},{row}]");
        format!(
            r#"{{"nets":{},"inputs":{},"outputs":{},"gates":{}}}"#,
            list(&circuit.nets, |name| format!("\"{name}\"")),
            list(&circuit.inputs, pin),
            list(&circuit.outputs, pin),
            list(&circuit.gates, |gate| format!(
                r#"{{"kind":"{}","inputs":{},"output":{},"column":{},"row":{},"delay":{}}}"#,
                gate.kind.name(),
                list(&gate.inputs, |net| net.to_string()),
                gate.output,
                gate.position.0,
                gate.position.1,
                gate.kind.delay(),
            )),
        )
    }

    /// Value of each net: 0, 1, 2 for `Z` and 3 for `X`.
    pub fn levels(&self) -> Vec<u32> {
        self.0.levels().iter().copied().map(level).collect()
    }

    /// Changes an input. Returns 1 if the circuit became stable, and then the
    /// time since the change, the net and the level of each event.
    #[wasm_bindgen(js_name = setInput)]
    pub fn set_input(&mut self, input: usize, high: bool) -> Result<Vec<u32>, JsError> {
        if input >= self.0.circuit().inputs.len() {
            return Err(JsError::new("entrada desconocida"));
        }
        let start = self.0.time();
        let (changes, stable) = self.0.set_input(input, high);
        let mut out = vec![stable.into()];
        for change in changes {
            out.extend([change.time - start, change.net as u32, level(change.level)]);
        }
        Ok(out)
    }
}

/// A transistor-level cell.
#[wasm_bindgen]
pub struct CmosLab(CellSimulation);

#[wasm_bindgen]
impl CmosLab {
    /// Opens a cell of the catalogue.
    #[wasm_bindgen(constructor)]
    pub fn new(id: &str) -> Result<Self, JsError> {
        let cell = cmos::cell(id).ok_or_else(|| JsError::new("celda desconocida"))?;
        Ok(Self(CellSimulation::new(cell)))
    }

    /// Inputs, nodes and transistors, as JSON.
    pub fn describe(&self) -> String {
        let cell = self.0.cell();
        format!(
            r#"{{"supply":{},"threshold":{},"inputs":{},"nodes":{},"transistors":{}}}"#,
            cmos::VDD,
            cmos::THRESHOLD,
            list(&cell.inputs, |name| format!("\"{name}\"")),
            list(&cell.nodes, |(name, node)| {
                let capacitance = match node {
                    Node::Capacitor(value) => *value,
                    _ => 0,
                };
                format!(r#"{{"name":"{name}","capacitance":{capacitance}}}"#)
            }),
            list(&cell.transistors, |t| format!(
                r#"{{"channel":"{}","gate":{},"ends":[{},{}],"resistance":{}}}"#,
                if t.channel == Channel::N { "N" } else { "P" },
                t.gate,
                t.ends[0],
                t.ends[1],
                t.resistance,
            )),
        )
    }

    /// One sample: time in ps, node voltages in µV, currents in nA and a mask
    /// with the transistors that conduct.
    pub fn sample(&self) -> Vec<i32> {
        encode(&self.0.sample(0))
    }

    /// Changes an input and returns the samples that follow, one after another.
    #[wasm_bindgen(js_name = setInput)]
    pub fn set_input(&mut self, input: usize, high: bool) -> Result<Vec<i32>, JsError> {
        if input >= self.0.cell().inputs.len() {
            return Err(JsError::new("entrada desconocida"));
        }
        let samples = self.0.set_input(input, high);
        Ok(samples.iter().flat_map(encode).collect())
    }

    /// Charge taken from the supply since the last change, in aC.
    pub fn charge(&self) -> f64 {
        self.0.charge() as f64 / 1000.0
    }
}

/// Every value fits: voltages stay below 2 V and currents, below 1 mA.
fn encode(sample: &cmos::Sample) -> Vec<i32> {
    let mut out = vec![sample.time as i32];
    out.extend(sample.voltages.iter().map(|value| *value as i32));
    out.extend(sample.currents.iter().map(|value| *value as i32));
    out.push(
        (0..)
            .zip(&sample.conducting)
            .fold(0, |mask, (bit, on)| mask | i32::from(*on) << bit),
    );
    out
}
