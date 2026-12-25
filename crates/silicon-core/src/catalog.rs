//! What can be chosen in a machine, and what each choice does
//! (`docs/project/CONFIGURADOR_HARDWARE.md`). Something that the simulator
//! cannot do is not here, so it cannot be chosen.

use crate::cpu::operation::Isa;
use crate::machine::Config;
use crate::memory::cache::{Geometry, LINE_SIZES, SIZES, WAYS};

/// Changes when the same machine takes another number of cycles to execute the
/// same program. 2: a store no longer starts again the line being brought.
pub const TIMING_VERSION: u32 = 2;

/// Processor of a machine.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Model {
    /// One instruction after another.
    Multicycle,
    /// Five overlapped stages.
    Pipeline,
    /// The same, but each value waits until it is written.
    PipelineStalls,
}

const MODELS: [Model; 3] = [Model::Multicycle, Model::Pipeline, Model::PipelineStalls];

/// How close to the real thing the effect of a parameter is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fidelity {
    /// Results and cycles are those of the specification of the simulator.
    Exact,
    /// Results are exact; cycles follow a simplified model.
    Timing,
}

/// Values accepted.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Accepted {
    /// Identifier and name of each one; the value is the position.
    Names(&'static [(&'static str, &'static str)]),
    /// Only these.
    Numbers(&'static [u32]),
    /// From the first to the second, both included.
    Range(u32, u32),
}

/// Something that can be chosen. Texts are in Spanish, for the user.
#[derive(Clone, Copy, Debug)]
pub struct Parameter {
    /// Never changes.
    pub id: &'static str,
    /// Short name.
    pub name: &'static str,
    /// Unit, or empty.
    pub unit: &'static str,
    /// Values accepted.
    pub accepted: Accepted,
    /// Value of a new machine or, in a cache, of a cache that is added.
    pub initial: u32,
    /// The part may be absent, and then the value is 0.
    pub optional: bool,
    /// See [`Fidelity`].
    pub fidelity: Fidelity,
    /// What it changes.
    pub effect: &'static str,
}

/// How many parameters there are.
pub const COUNT: usize = 10;
const RAM: usize = 2;
const WAIT: usize = 3;
/// Size, line and ways of each cache.
const CACHES: [usize; 2] = [4, 7];

const RAM_SIZES: [u32; 3] = [4096, 65_536, 1_048_576];

const fn number(
    id: &'static str,
    name: &'static str,
    unit: &'static str,
    accepted: Accepted,
    initial: u32,
    effect: &'static str,
) -> Parameter {
    Parameter {
        id,
        name,
        unit,
        accepted,
        initial,
        optional: false,
        fidelity: Fidelity::Timing,
        effect,
    }
}

const fn of_cache(parameter: Parameter) -> Parameter {
    Parameter {
        optional: true,
        ..parameter
    }
}

const LINE_EFFECT: &str = "Bytes que se traen en cada fallo. Una línea larga aprovecha los datos vecinos, pero cada fallo tarda más y caben menos líneas.";
const WAYS_EFFECT: &str = "Líneas distintas en las que puede estar una dirección. Con más vías, caben a la vez más direcciones del mismo conjunto.";

/// Every parameter, in the order in which values travel.
pub const PARAMETERS: [Parameter; COUNT] = [
    Parameter {
        fidelity: Fidelity::Exact,
        ..number(
            "processor.isa",
            "Arquitectura",
            "",
            Accepted::Names(&[("v1", "AsturIA v1"), ("rv32i", "RISC-V")]),
            0,
            "Instrucciones, registros y flags. Cada arquitectura tiene sus propios programas.",
        )
    },
    number(
        "processor.model",
        "Procesador",
        "",
        Accepted::Names(&[
            ("multicycle", "Multiciclo"),
            ("pipeline", "Pipeline"),
            ("pipeline-stalls", "Pipeline sin forwarding"),
        ]),
        0,
        "Ciclos por instrucción: una detrás de otra, o cinco a la vez. Sin forwarding, cada valor espera a estar escrito.",
    ),
    Parameter {
        fidelity: Fidelity::Exact,
        ..number(
            "memory.ramBytes",
            "RAM",
            "bytes",
            Accepted::Numbers(&RAM_SIZES),
            65_536,
            "Direcciones válidas. Usar una mayor detiene el programa con un fallo.",
        )
    },
    number(
        "memory.waitStates",
        "Espera de la RAM",
        "ciclos",
        Accepted::Range(0, 255),
        0,
        "Ciclos añadidos a cada acceso a la RAM y a los periféricos. Es lo que hace útil una caché.",
    ),
    of_cache(number(
        "caches.instruction.bytes",
        "Tamaño",
        "bytes",
        Accepted::Numbers(&SIZES),
        128,
        "Instrucciones que caben sin volver a la RAM. Si un bucle cabe entero, casi siempre falla solo la primera vuelta; en el pipeline, lo que se lee tras un salto puede expulsar una línea.",
    )),
    of_cache(number(
        "caches.instruction.lineBytes",
        "Línea",
        "bytes",
        Accepted::Numbers(&LINE_SIZES),
        16,
        LINE_EFFECT,
    )),
    of_cache(number(
        "caches.instruction.ways",
        "Vías",
        "",
        Accepted::Numbers(&WAYS),
        1,
        WAYS_EFFECT,
    )),
    of_cache(number(
        "caches.data.bytes",
        "Tamaño",
        "bytes",
        Accepted::Numbers(&SIZES),
        128,
        "Datos leídos que caben sin volver a la RAM. Las escrituras siempre van a la RAM.",
    )),
    of_cache(number(
        "caches.data.lineBytes",
        "Línea",
        "bytes",
        Accepted::Numbers(&LINE_SIZES),
        16,
        LINE_EFFECT,
    )),
    of_cache(number(
        "caches.data.ways",
        "Vías",
        "",
        Accepted::Numbers(&WAYS),
        1,
        WAYS_EFFECT,
    )),
];

/// Whether a notice prevents the machine from being used, and what it is about.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Severity {
    /// The machine cannot be created.
    Error,
    /// It works, but it is probably not what is wanted.
    Warning,
    /// Something that the simulator does not do.
    Functional,
    /// It may be slower.
    Performance,
    /// Simpler than a real one.
    Educational,
}

/// Something to know about a machine.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Notice {
    /// Position of the parameter.
    pub parameter: usize,
    /// Never changes.
    pub code: &'static str,
    /// See [`Severity`].
    pub severity: Severity,
    /// Explanation in Spanish.
    pub message: String,
    /// Value of the parameter that solves it, if there is one.
    pub proposal: Option<u32>,
}

impl Accepted {
    fn has(self, value: u32) -> bool {
        match self {
            Self::Names(names) => (value as usize) < names.len(),
            Self::Numbers(numbers) => numbers.contains(&value),
            Self::Range(first, last) => (first..=last).contains(&value),
        }
    }
}

fn shape(values: &[u32], first: usize) -> Option<Geometry> {
    let [bytes, line_bytes, ways] = [0, 1, 2].map(|i| values[first + i]);
    (bytes | line_bytes | ways != 0).then_some(Geometry {
        bytes,
        line_bytes,
        ways,
    })
}

/// What has to be known about a machine and a program of some bytes, with the
/// errors first.
pub fn check(values: &[u32], program_bytes: u32) -> Vec<Notice> {
    let mut found = Vec::new();
    let mut tell = |parameter, code, severity, message: &str, proposal| {
        found.push(Notice {
            parameter,
            code,
            severity,
            message: message.into(),
            proposal,
        });
    };
    if values.len() != COUNT {
        let message = "La configuración no tiene todos sus valores.";
        tell(0, "incomplete", Severity::Error, message, None);
        return found;
    }
    for (index, parameter) in PARAMETERS.iter().enumerate() {
        let absent = CACHES
            .iter()
            .any(|first| (*first..first + 3).contains(&index) && shape(values, *first).is_none());
        if !absent && !parameter.accepted.has(values[index]) {
            let initial = Some(parameter.initial);
            let message = format!(
                "{}: el valor {} no se admite.",
                parameter.name, values[index]
            );
            tell(index, "not-accepted", Severity::Error, &message, initial);
        }
    }
    for first in CACHES {
        let Some(cache) = shape(values, first) else {
            continue;
        };
        let needed = cache.line_bytes.saturating_mul(cache.ways);
        if !(0..3).all(|i| PARAMETERS[first + i].accepted.has(values[first + i])) {
            continue;
        }
        if needed > cache.bytes {
            let message = format!(
                "No cabe ni un conjunto: {} vías de {} bytes ocupan {needed} bytes.",
                cache.ways, cache.line_bytes
            );
            tell(first, "too-small", Severity::Error, &message, Some(needed));
        } else if cache.line_bytes == cache.bytes {
            let message = "Solo guarda una línea: en cuanto el programa usa otra zona de la memoria, vuelve a fallar.";
            tell(first, "single-line", Severity::Warning, message, None);
        }
    }
    let ram = values[RAM];
    if PARAMETERS[RAM].accepted.has(ram) && program_bytes > ram {
        let enough = RAM_SIZES.into_iter().find(|size| *size >= program_bytes);
        let message = format!("El programa ocupa {program_bytes} bytes y no cabe en la RAM.");
        tell(RAM, "program-too-large", Severity::Error, &message, enough);
    }
    if found
        .iter()
        .any(|notice| notice.severity == Severity::Error)
    {
        found.sort_by_key(|notice| notice.severity != Severity::Error);
        return found;
    }
    let mut tell = |parameter, code, severity, message: &str| {
        found.push(Notice {
            parameter,
            code,
            severity,
            message: message.into(),
            proposal: None,
        });
    };
    let caches = CACHES.map(|first| shape(values, first).is_some());
    if caches[1] {
        let message = "Las escrituras van siempre a la RAM: solo las lecturas usan la caché.";
        tell(CACHES[1], "write-through", Severity::Functional, message);
    }
    if caches != [false; 2] {
        if values[WAIT] == 0 {
            let message =
                "Sin espera de la RAM, una caché puede costar ciclos en vez de ahorrarlos.";
            tell(WAIT, "no-wait", Severity::Performance, message);
        }
        let first = CACHES[usize::from(!caches[0])];
        let message = "Un acierto tarda 1 ciclo sea cual sea el tamaño. En un procesador real, una caché mayor o con más vías es más lenta.";
        tell(first, "hit-time", Severity::Educational, message);
    }
    found
}

/// The machine described by some values.
pub fn read(values: &[u32]) -> Result<(Config, Model), Notice> {
    let first = check(values, 0).into_iter().next();
    if let Some(error) = first.filter(|notice| notice.severity == Severity::Error) {
        return Err(error);
    }
    let config = Config {
        isa: [Isa::V1, Isa::Rv32i][values[0] as usize],
        ram_size: values[RAM],
        wait_states: values[WAIT] as u8,
        caches: CACHES.map(|first| shape(values, first)),
        ..Config::default()
    };
    Ok((config, MODELS[values[1] as usize]))
}

/// The values that describe a machine.
pub fn values(config: &Config, model: Model) -> [u32; COUNT] {
    let [code, data] = config
        .caches
        .map(|cache| cache.map_or([0; 3], |cache| [cache.bytes, cache.line_bytes, cache.ways]));
    [
        config.isa as u32,
        model as u32,
        config.ram_size,
        config.wait_states.into(),
        code[0],
        code[1],
        code[2],
        data[0],
        data[1],
        data[2],
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Machine;

    const INITIAL: [u32; COUNT] = [0, 0, 65_536, 0, 0, 0, 0, 0, 0, 0];
    const CACHED: [u32; COUNT] = [1, 2, 4096, 7, 256, 32, 2, 64, 8, 4];

    fn codes(values: &[u32], program: u32) -> Vec<&'static str> {
        let found = check(values, program);
        found.iter().map(|notice| notice.code).collect()
    }

    #[test]
    fn every_parameter_is_explained_and_its_initial_value_accepted() {
        let mut ids: Vec<_> = PARAMETERS.iter().map(|p| p.id).collect();
        for parameter in PARAMETERS {
            assert!(!parameter.name.is_empty() && parameter.effect.ends_with('.'));
            assert!(
                parameter.accepted.has(parameter.initial),
                "{}",
                parameter.id
            );
        }
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), COUNT);
    }

    #[test]
    fn values_and_machines_are_equivalent() {
        for wanted in [INITIAL, CACHED] {
            let (config, model) = read(&wanted).unwrap();
            assert_eq!(values(&config, model), wanted);
        }
    }

    /// The catalogue and the machine have to agree on what is possible.
    #[test]
    fn a_machine_is_accepted_exactly_when_it_can_be_created() {
        let mut accepted = 0;
        for bytes in [0, 4, 8, 16, 24, 32, 64, 128, 256, 512, 1024, 2048] {
            for line in [0, 2, 4, 8, 12, 16, 32, 64, 128] {
                for ways in [0, 1, 2, 3, 4, 8, 16] {
                    let mut wanted = INITIAL;
                    wanted[4..7].copy_from_slice(&[bytes, line, ways]);
                    let config = Config {
                        caches: [shape(&wanted, 4), None],
                        ..Config::default()
                    };
                    let possible = Machine::new(config, &[]).is_ok();
                    assert_eq!(read(&wanted).is_ok(), possible, "{bytes} {line} {ways}");
                    accepted += u32::from(possible);
                }
            }
        }
        assert_eq!(accepted, 107);
    }

    #[test]
    fn errors_say_what_is_wrong_and_the_proposal_solves_them() {
        for (index, value, program, code) in [
            (0, 2, 0, "not-accepted"),
            (1, 3, 0, "not-accepted"),
            (RAM, 5000, 0, "not-accepted"),
            (WAIT, 256, 0, "not-accepted"),
            (4, 48, 0, "not-accepted"),
            (6, 0, 0, "not-accepted"),
            (7, 16, 0, "too-small"),
            (RAM, 4096, 5000, "program-too-large"),
        ] {
            let mut wanted = CACHED;
            wanted[index] = value;
            let found = check(&wanted, program);
            assert_eq!(found[0].code, code);
            assert_eq!(
                (found[0].parameter, found[0].severity),
                (index, Severity::Error)
            );
            wanted[index] = found[0].proposal.unwrap();
            assert!(!codes(&wanted, program).contains(&code), "{code}");
        }
        assert_eq!(check(&CACHED, 2_000_000)[0].proposal, None);
        assert_eq!(codes(&CACHED[1..], 0), ["incomplete"]);
        assert_eq!(codes(&[], 0), ["incomplete"]);
        assert!(!codes(&[u32::MAX; COUNT], u32::MAX).is_empty());
    }

    #[test]
    fn a_possible_machine_only_has_remarks() {
        assert!(codes(&INITIAL, 100).is_empty());
        assert_eq!(codes(&CACHED, 100), ["write-through", "hit-time"]);
        let single = [0, 0, 4096, 0, 16, 16, 1, 0, 0, 0];
        assert_eq!(codes(&single, 0), ["single-line", "no-wait", "hit-time"]);
        assert!(read(&single).is_ok());
    }
}
