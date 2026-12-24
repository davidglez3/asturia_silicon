//! JavaScript interface of the simulator. It only translates: all behaviour
//! lives in `silicon-core` and `silicon-asm`.

pub mod encode;

use silicon_core::cpu::isa::Instruction;
use silicon_core::{Config, Machine};
use wasm_bindgen::prelude::*;

/// Version of the numeric formats and of this interface.
#[wasm_bindgen(js_name = protocolVersion)]
pub fn protocol_version() -> u32 {
    1
}

/// Assembly text of a word, if it is a valid instruction.
#[wasm_bindgen]
pub fn disassemble(word: u32) -> Option<String> {
    Instruction::decode(word)
        .ok()
        .map(|instruction| instruction.to_string())
}

/// Error in the source text.
#[wasm_bindgen(getter_with_clone)]
pub struct Diagnostic {
    /// Line, from 1.
    pub line: u32,
    /// Column in UTF-16 units, from 1.
    pub column: u32,
    /// Explanation.
    pub message: String,
}

/// Result of assembling: a program, or its errors.
#[wasm_bindgen]
pub struct Assembly(Result<silicon_asm::Program, Vec<silicon_asm::Diagnostic>>);

#[wasm_bindgen]
impl Assembly {
    /// Program words; empty if there are errors.
    #[wasm_bindgen(getter)]
    pub fn words(&self) -> Vec<u32> {
        self.0
            .as_ref()
            .map(|program| program.words.clone())
            .unwrap_or_default()
    }

    /// Pairs of address and source line.
    #[wasm_bindgen(getter)]
    pub fn lines(&self) -> Vec<u32> {
        let lines = self
            .0
            .as_ref()
            .map(|program| program.lines.as_slice())
            .unwrap_or_default();
        lines
            .iter()
            .flat_map(|line| [line.address, line.line])
            .collect()
    }

    /// Errors, in source order.
    #[wasm_bindgen(getter)]
    pub fn diagnostics(&self) -> Vec<Diagnostic> {
        let errors = self.0.as_ref().err().map(Vec::as_slice).unwrap_or_default();
        errors
            .iter()
            .map(|e| Diagnostic {
                line: e.line,
                column: e.column,
                message: e.message.clone(),
            })
            .collect()
    }
}

/// Assembles source text.
#[wasm_bindgen]
pub fn assemble(source: &str) -> Assembly {
    Assembly(silicon_asm::assemble(source))
}

/// A simulated machine.
#[wasm_bindgen]
pub struct Simulator(Machine);

#[wasm_bindgen]
impl Simulator {
    /// Creates a machine without a program.
    #[wasm_bindgen(constructor)]
    pub fn new(ram_size: u32, wait_states: u8, trace_capacity: usize) -> Result<Self, JsError> {
        let config = Config {
            ram_size,
            wait_states,
            trace_capacity,
        };
        Ok(Self(Machine::new(config, &[])?))
    }

    /// Replaces the program and resets.
    #[wasm_bindgen(js_name = loadProgram)]
    pub fn load_program(&mut self, words: &[u32]) -> Result<(), JsError> {
        Ok(self.0.load_program(words)?)
    }

    /// Returns to the initial state.
    pub fn reset(&mut self) {
        self.0.reset();
    }

    /// Advances one microphase.
    #[wasm_bindgen(js_name = stepPhase)]
    pub fn step_phase(&mut self) {
        self.0.step_phase();
    }

    /// Advances to the end of the cycle.
    #[wasm_bindgen(js_name = stepCycle)]
    pub fn step_cycle(&mut self) {
        self.0.step_cycle();
    }

    /// Advances to the end of the instruction.
    #[wasm_bindgen(js_name = stepInstruction)]
    pub fn step_instruction(&mut self) {
        self.0.step_instruction();
    }

    /// Runs up to `max_cycles` and returns the stop code.
    pub fn run(&mut self, max_cycles: u32) -> u32 {
        encode::stop(self.0.run(max_cycles.into()))
    }

    /// Whether the next instruction has a breakpoint and is about to start.
    #[wasm_bindgen(js_name = atBreakpoint)]
    pub fn at_breakpoint(&self) -> bool {
        self.0.at_instruction_start() && self.0.breakpoints().any(|address| address == self.0.pc())
    }

    /// Encoded state.
    pub fn state(&self) -> Vec<u32> {
        encode::state(&self.0)
    }

    /// The last `limit` events recorded, oldest first.
    pub fn events(&self, limit: usize) -> Vec<u32> {
        let events = self.0.events();
        let skip = events.len().saturating_sub(limit);
        events.skip(skip).flat_map(encode::event).collect()
    }

    /// Copy of a memory range, clipped to the size of the memory.
    #[wasm_bindgen(js_name = readMemory)]
    pub fn read_memory(&self, address: u32, length: u32) -> Vec<u8> {
        let bytes = self.0.ram().bytes();
        let start = (address as usize).min(bytes.len());
        let end = start.saturating_add(length as usize).min(bytes.len());
        bytes[start..end].to_vec()
    }

    /// Replaces every breakpoint.
    #[wasm_bindgen(js_name = setBreakpoints)]
    pub fn set_breakpoints(&mut self, addresses: &[u32]) {
        let current: Vec<u32> = self.0.breakpoints().collect();
        for address in current
            .iter()
            .filter(|address| !addresses.contains(address))
        {
            self.0.remove_breakpoint(*address);
        }
        for address in addresses {
            self.0.set_breakpoint(*address);
        }
    }

    /// Canonical state hash, in hexadecimal.
    #[wasm_bindgen(js_name = stateHash)]
    pub fn state_hash(&self) -> String {
        format!("{:016x}", self.0.state_hash())
    }
}
