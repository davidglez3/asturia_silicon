//! JavaScript interface of the simulator. It only translates: all behaviour
//! lives in `silicon-core` and `silicon-asm`.

pub mod encode;
pub mod lab;

use silicon_asm::elf;
use silicon_core::catalog;
use silicon_core::cpu::operation::Isa;
use silicon_core::machine::Stage;
use silicon_core::trace::TraceLevel;
use silicon_core::{Computer, Config, Machine, Pipeline};
use wasm_bindgen::prelude::*;

/// Version of the numeric formats and of this interface.
#[wasm_bindgen(js_name = protocolVersion)]
pub fn protocol_version() -> u32 {
    encode::PROTOCOL
}

/// Instruction sets: 0 is ISA v1 and 1 is RV32I.
fn isa(number: u8) -> Result<Isa, JsError> {
    match number {
        0 => Ok(Isa::V1),
        1 => Ok(Isa::Rv32i),
        _ => Err(JsError::new("arquitectura desconocida")),
    }
}

/// Assembly text of a word, if it is a valid instruction.
#[wasm_bindgen]
pub fn disassemble(set: u8, word: u32) -> Result<Option<String>, JsError> {
    Ok(isa(set)?
        .decode(word)
        .map(|operation| operation.to_string()))
}

/// Assembly text of an ELF executable for RV32I.
#[wasm_bindgen(js_name = listExecutable)]
pub fn list_executable(file: &[u8]) -> Result<String, JsError> {
    elf::load(file)
        .and_then(|program| elf::listing(&program))
        .map_err(JsError::new)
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

    /// Address of the first instruction.
    #[wasm_bindgen(getter)]
    pub fn entry(&self) -> u32 {
        self.0.as_ref().map_or(0, |program| program.entry)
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

/// Assembles source text for an instruction set.
#[wasm_bindgen]
pub fn assemble(set: u8, source: &str) -> Result<Assembly, JsError> {
    Ok(Assembly(silicon_asm::assemble_for(isa(set)?, source)))
}

/// Something to know about a machine before creating it.
#[wasm_bindgen(getter_with_clone)]
pub struct Notice {
    /// Position of the parameter.
    pub parameter: usize,
    /// Identifier of the notice.
    pub code: String,
    /// Position in `SEVERITIES`.
    pub severity: u8,
    /// Explanation.
    pub message: String,
    /// Value of the parameter that solves it.
    pub proposal: Option<u32>,
}

/// Checks the values of a machine, in the order of the catalogue, for a
/// program of some bytes.
#[wasm_bindgen(js_name = checkMachine)]
pub fn check_machine(values: &[u32], program_bytes: u32) -> Vec<Notice> {
    catalog::check(values, program_bytes)
        .into_iter()
        .map(|notice| Notice {
            parameter: notice.parameter,
            code: notice.code.into(),
            severity: notice.severity as u8,
            message: notice.message,
            proposal: notice.proposal,
        })
        .collect()
}

/// Processor models.
enum Model {
    Multicycle(Box<Machine>),
    Pipeline(Box<Pipeline>),
}

/// A simulated machine.
#[wasm_bindgen]
pub struct Simulator(Model);

impl Simulator {
    fn get(&self) -> &dyn Computer {
        match &self.0 {
            Model::Multicycle(machine) => machine.as_ref(),
            Model::Pipeline(machine) => machine.as_ref(),
        }
    }

    fn get_mut(&mut self) -> &mut dyn Computer {
        match &mut self.0 {
            Model::Multicycle(machine) => machine.as_mut(),
            Model::Pipeline(machine) => machine.as_mut(),
        }
    }
}

#[wasm_bindgen]
impl Simulator {
    /// Creates a machine without a program, from its values in the order of the
    /// catalogue, with or without memory-mapped devices.
    #[wasm_bindgen(constructor)]
    pub fn new(values: &[u32], trace_capacity: usize, devices: bool) -> Result<Self, JsError> {
        let (config, model) =
            catalog::read(values).map_err(|notice| JsError::new(&notice.message))?;
        let config = Config {
            devices,
            trace_capacity,
            ..config
        };
        let forwarding = model == catalog::Model::Pipeline;
        Ok(Self(match model {
            catalog::Model::Multicycle => Model::Multicycle(Box::new(Machine::new(config, &[])?)),
            _ => Model::Pipeline(Box::new(Pipeline::new(config, forwarding, &[])?)),
        }))
    }

    /// Values of this machine, taken from the machine itself.
    pub fn configuration(&self) -> Vec<u32> {
        let model = match &self.0 {
            Model::Multicycle(_) => catalog::Model::Multicycle,
            Model::Pipeline(machine) if machine.forwarding() => catalog::Model::Pipeline,
            Model::Pipeline(_) => catalog::Model::PipelineStalls,
        };
        catalog::values(self.get().config(), model).to_vec()
    }

    /// Replaces the program and resets. `entry` is the address of its first
    /// instruction.
    #[wasm_bindgen(js_name = loadProgram)]
    pub fn load_program(&mut self, words: &[u32], entry: u32) -> Result<(), JsError> {
        Ok(self.get_mut().load_image(words, entry)?)
    }

    /// Returns to the initial state.
    pub fn reset(&mut self) {
        self.get_mut().reset();
    }

    /// Advances one microphase.
    #[wasm_bindgen(js_name = stepPhase)]
    pub fn step_phase(&mut self) {
        self.get_mut().step_phase();
    }

    /// Advances to the end of the cycle.
    #[wasm_bindgen(js_name = stepCycle)]
    pub fn step_cycle(&mut self) {
        self.get_mut().step_cycle();
    }

    /// Advances to the end of the instruction.
    #[wasm_bindgen(js_name = stepInstruction)]
    pub fn step_instruction(&mut self) {
        self.get_mut().step_instruction();
    }

    /// Runs up to `max_cycles` and returns the stop code.
    pub fn run(&mut self, max_cycles: u32) -> u32 {
        encode::stop(self.get_mut().run(max_cycles.into()))
    }

    /// Whether the next instruction has a breakpoint and is about to start.
    #[wasm_bindgen(js_name = atBreakpoint)]
    pub fn at_breakpoint(&self) -> bool {
        self.get().at_breakpoint()
    }

    /// Encoded state.
    pub fn state(&self) -> Vec<u32> {
        match &self.0 {
            Model::Multicycle(machine) => encode::state(machine),
            Model::Pipeline(machine) => encode::pipeline_state(machine),
        }
    }

    /// Contents and statistics of the caches of Fetch and Memory; empty
    /// without them.
    pub fn caches(&self) -> Vec<u32> {
        let caches = [Stage::Fetch, Stage::Memory].map(|stage| self.get().cache(stage));
        if caches == [None; 2] {
            return Vec::new();
        }
        caches.into_iter().flat_map(encode::cache).collect()
    }

    /// Registers of the devices; empty without them.
    pub fn devices(&self) -> Vec<u32> {
        encode::devices(self.get())
    }

    /// Pixels of the screen, by rows; empty without devices.
    pub fn screen(&self) -> Vec<u32> {
        let devices = self.get().devices();
        devices.map_or_else(Vec::new, |devices| devices.screen().to_vec())
    }

    /// The last characters sent by the console.
    pub fn console(&self) -> Vec<u8> {
        let devices = self.get().devices();
        devices.map_or_else(Vec::new, |devices| devices.output().collect())
    }

    /// The console receives a character.
    #[wasm_bindgen(js_name = typeCharacter)]
    pub fn type_character(&mut self, byte: u8) {
        self.get_mut().type_character(byte);
    }

    /// The last `limit` events recorded, oldest first.
    pub fn events(&self, limit: usize) -> Vec<u32> {
        let events = self.get().last_events(limit);
        let mut words = Vec::with_capacity(events.len() * encode::EVENT_WORDS);
        for event in &events {
            let cached = self.get().cache(event.stage).is_some();
            words.extend(encode::event(event, cached));
        }
        words
    }

    /// How much is recorded: 0 nothing, 1 totals and 2 also the last events.
    #[wasm_bindgen(js_name = setTraceLevel)]
    pub fn set_trace_level(&mut self, level: u8) -> Result<(), JsError> {
        let level = match level {
            0 => TraceLevel::Off,
            1 => TraceLevel::Summary,
            2 => TraceLevel::Full,
            _ => return Err(JsError::new("nivel de traza desconocido")),
        };
        self.get_mut().set_trace_level(level);
        Ok(())
    }

    /// Events of each kind since reset.
    #[wasm_bindgen(js_name = eventCounts)]
    pub fn event_counts(&self) -> Vec<f64> {
        let counts = self.get().event_counts();
        counts.iter().map(|count| *count as f64).collect()
    }

    /// Whether those totals include everything since reset.
    #[wasm_bindgen(js_name = countsEverything)]
    pub fn counts_everything(&self) -> bool {
        self.get().counts_everything()
    }

    /// The last cycles of the pipeline, oldest first; empty in other models.
    pub fn pipeline(&self) -> Vec<u32> {
        match &self.0 {
            Model::Multicycle(_) => Vec::new(),
            Model::Pipeline(machine) => machine.history().iter().flat_map(encode::cycle).collect(),
        }
    }

    /// Copy of a memory range, clipped to the size of the memory.
    #[wasm_bindgen(js_name = readMemory)]
    pub fn read_memory(&self, address: u32, length: u32) -> Vec<u8> {
        let bytes = self.get().ram().bytes();
        let start = (address as usize).min(bytes.len());
        let end = start.saturating_add(length as usize).min(bytes.len());
        bytes[start..end].to_vec()
    }

    /// Replaces every breakpoint.
    #[wasm_bindgen(js_name = setBreakpoints)]
    pub fn set_breakpoints(&mut self, addresses: &[u32]) {
        let current = self.get().breakpoints();
        for address in current
            .iter()
            .filter(|address| !addresses.contains(address))
        {
            self.get_mut().remove_breakpoint(*address);
        }
        for address in addresses {
            self.get_mut().set_breakpoint(*address);
        }
    }

    /// Canonical state hash, in hexadecimal.
    #[wasm_bindgen(js_name = stateHash)]
    pub fn state_hash(&self) -> String {
        format!("{:016x}", self.get().state_hash())
    }
}
