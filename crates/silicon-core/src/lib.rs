//! Deterministic simulation core of AsturIA Silicon.
//!
//! The normative behaviour is `docs/architecture/ISA_V1.md`. The core knows
//! nothing about browsers, rendering, wall-clock time or threads: its state
//! depends only on the configuration, the program and the number of steps.

mod access;
pub mod bus;
pub mod catalog;
pub mod cmos;
pub mod computer;
pub mod cpu;
pub mod devices;
mod hash;
pub mod logic;
pub mod machine;
pub mod memory;
pub mod pipeline;
pub mod trace;

pub use computer::Computer;
pub use machine::{Config, ConfigError, Fault, Machine, Status, StopReason};
pub use pipeline::Pipeline;
