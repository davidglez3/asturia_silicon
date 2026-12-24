//! Every published example must produce its documented result.

use serde_json::Value;
use silicon_core::{Computer, Config, Machine, Pipeline, Status, StopReason};

#[test]
fn examples_produce_the_documented_result() {
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../examples/");
    let read = |name: &str| std::fs::read_to_string(format!("{dir}{name}")).unwrap();
    let index: Value = serde_json::from_str(&read("index.json")).unwrap();
    let examples = index.as_array().unwrap();
    assert_eq!(examples.len(), 10);

    for example in examples {
        let id = example["id"].as_str().unwrap();
        let program = silicon_asm::assemble(&read(&format!("{id}.asm"))).unwrap();
        let mut m = Machine::new(Config::default(), &program.words).unwrap();

        let lines = example["breakpointLines"].as_array().unwrap();
        for line in lines {
            let line = line.as_u64().unwrap();
            let found = program.lines.iter().find(|l| u64::from(l.line) == line);
            m.set_breakpoint(found.expect("the breakpoint line has code").address);
        }
        let mut stops = 0;
        while m.run(10_000) == StopReason::Breakpoint {
            stops += 1;
        }
        assert_eq!(m.run(0), StopReason::Halted, "{id}");
        assert_eq!(stops, 5 * lines.len(), "{id}");

        let expected = &example["expected"];
        let mut checks = 0;
        for (name, value) in expected["registers"].as_object().into_iter().flatten() {
            let index: usize = name[1..].parse().unwrap();
            assert_eq!(
                u64::from(m.registers()[index]),
                value.as_u64().unwrap(),
                "{id} {name}"
            );
            checks += 1;
        }
        for (address, value) in expected["memory"].as_object().into_iter().flatten() {
            let word = m.ram().read(address.parse().unwrap()).unwrap();
            assert_eq!(u64::from(word), value.as_u64().unwrap(), "{id} [{address}]");
            checks += 1;
        }
        if let Some(flags) = expected["flags"].as_object() {
            let f = m.flags();
            for (name, actual) in [("z", f.z), ("n", f.n), ("c", f.c), ("v", f.v)] {
                assert_eq!(flags[name].as_bool(), Some(actual), "{id} {name}");
            }
        }
        // The WebAssembly tests check the same hash.
        let hash = format!("{:016x}", m.state_hash());
        assert_eq!(expected["stateHash"].as_str(), Some(hash.as_str()), "{id}");
        assert!(checks > 0, "{id} checks nothing");

        // The pipeline ends in the same architectural state, and sooner.
        for forwarding in [true, false] {
            let mut p = Pipeline::new(Config::default(), forwarding, &program.words).unwrap();
            assert_eq!(p.run(10_000), StopReason::Halted, "{id}");
            assert_eq!(p.status(), Status::Halted, "{id}");
            assert_eq!(p.registers(), m.registers(), "{id}");
            assert_eq!(p.flags(), m.flags(), "{id}");
            assert_eq!(p.pc(), m.pc(), "{id}");
            assert_eq!(p.retired(), m.retired(), "{id}");
            assert!(p.ram() == m.ram(), "{id}");
            assert!(p.cycles() < m.cycles(), "{id}");
            println!("{id} {forwarding}: {} -> {}", m.cycles(), p.cycles());
        }
    }
}
