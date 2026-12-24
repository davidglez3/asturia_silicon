//! Deterministic simulation core of AsturIA Silicon.
//!
//! The normative behaviour is `docs/architecture/ISA_V1.md`. The core knows
//! nothing about browsers, rendering, wall-clock time or threads: its state
//! depends only on the configuration, the program and the number of steps.

pub mod bus;
pub mod cpu;
pub mod machine;
pub mod memory;
pub mod trace;

pub use machine::{Config, ConfigError, Fault, Machine, Status, StopReason};
