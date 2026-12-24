//! Encoding, ALU and signal tables checked against ISA_V1.md.

use silicon_core::bus::{Bus, Driver, Level, Lines};
use silicon_core::cpu::alu::{AluOp, Flags};
use silicon_core::cpu::isa::{Instruction, JumpTarget, Reg, ShiftOutOfRange, Src};

fn r(n: u8) -> Reg {
    Reg::new(n).unwrap()
}

#[test]
fn reference_encodings() {
    let cases = [
        (Instruction::Halt, 0x0800_0000),
        (
            Instruction::Mov {
                rd: r(1),
                src: Src::Imm(5),
            },
            0x0C81_0005,
        ),
        (
            Instruction::Alu {
                op: AluOp::Add,
                rd: r(1),
                ra: r(2),
                src: Src::Reg(r(3)),
            },
            0x40A6_0000,
        ),
        (
            Instruction::Store {
                rs: r(1),
                base: r(2),
                offset: 8,
            },
            0x24A1_0008,
        ),
        (Instruction::Jmp(JumpTarget::Relative(-1)), 0x8001_FFFF),
    ];
    for (instruction, word) in cases {
        assert_eq!(instruction.encode(), Ok(word));
        assert_eq!(Instruction::decode(word), Ok(instruction));
    }
}

/// Counts legal words over every combination of the upper 16 bits. The totals
/// were derived by hand from the instruction table, not from the code.
#[test]
fn every_opcode_and_register_field() {
    for (imm, expected) in [(0u32, 4972), (31, 673), (32, 481), (0xFFFF, 481)] {
        let mut legal = 0;
        for upper in 0..=0xFFFFu32 {
            let word = upper << 16 | imm;
            if let Ok(instruction) = Instruction::decode(word) {
                assert_eq!(instruction.encode(), Ok(word));
                legal += 1;
            }
        }
        assert_eq!(legal, expected, "imm={imm:#x}");
    }
}

#[test]
fn invalid_forms() {
    assert!(Instruction::decode(0).is_err());
    assert!(Reg::new(8).is_none());
    let shift = Instruction::Alu {
        op: AluOp::Shl,
        rd: r(0),
        ra: r(0),
        src: Src::Imm(32),
    };
    assert_eq!(shift.encode(), Err(ShiftOutOfRange));
}

/// Wide-integer model of the arithmetic, independent of the implementation.
#[test]
fn alu_matches_wide_arithmetic() {
    const VALUES: [u32; 14] = [
        0,
        1,
        2,
        4,
        31,
        32,
        33,
        0x7FFF,
        0xFFFF_8000,
        0x7FFF_FFFE,
        0x7FFF_FFFF,
        0x8000_0000,
        0x8000_0001,
        0xFFFF_FFFF,
    ];
    for a in VALUES {
        for b in VALUES {
            let (ua, ub) = (u64::from(a), u64::from(b));
            let (sa, sb) = (i64::from(a as i32), i64::from(b as i32));
            let fits = |x: i64| i64::from(x as i32) == x;
            let n = b % 32;
            let shr_carry = n > 0 && ((ua * 2) >> n) & 1 == 1;
            let expected = [
                (
                    AluOp::Add,
                    (ua + ub) as u32,
                    ua + ub > 0xFFFF_FFFF,
                    !fits(sa + sb),
                ),
                (AluOp::Sub, (sa - sb) as u32, ua >= ub, !fits(sa - sb)),
                (AluOp::And, a & b, false, false),
                (AluOp::Or, a | b, false, false),
                (AluOp::Xor, a ^ b, false, false),
                (
                    AluOp::Shl,
                    (ua << n) as u32,
                    (ua << n) >> 32 & 1 == 1,
                    false,
                ),
                (AluOp::Shr, (ua >> n) as u32, shr_carry, false),
                (AluOp::Sar, (sa >> n) as u32, shr_carry, false),
            ];
            for (op, result, c, v) in expected {
                let flags = Flags {
                    z: result == 0,
                    n: (result as i32) < 0,
                    c,
                    v,
                };
                assert_eq!(op.compute(a, b), (result, flags), "{op:?} {a:#x} {b:#x}");
            }
        }
    }
}

#[test]
fn signal_resolution_table() {
    use Level::{One, X, Z, Zero};
    let table = [
        (Z, Z, Z),
        (Z, Zero, Zero),
        (Z, One, One),
        (Z, X, X),
        (Zero, Zero, Zero),
        (Zero, One, X),
        (Zero, X, X),
        (One, One, One),
        (One, X, X),
        (X, X, X),
    ];
    for (a, b, expected) in table {
        assert_eq!(
            Lines::single(a).resolve(Lines::single(b)).level(0),
            expected
        );
        assert_eq!(
            Lines::single(b).resolve(Lines::single(a)).level(0),
            expected
        );
    }
}

#[test]
fn bus_reports_contention_and_floating_lines() {
    let mut bus = Bus::default();
    assert_eq!(bus.data().value(), None);
    assert_eq!(bus.data().level(0), Level::Z);

    bus.drive_data(Driver::Cpu, Lines::driven(0b0011, 32));
    bus.drive_data(Driver::Ram, Lines::driven(0b0101, 32));
    assert_eq!(bus.data().contention(), 0b0110);
    assert_eq!(bus.data().value(), None);

    bus.drive_data(Driver::Ram, Lines::FLOATING);
    assert_eq!(bus.data().value(), Some(0b0011));
    // A narrower driver leaves the upper lines floating.
    assert_eq!(Lines::driven(0xFF, 4).level(4), Level::Z);
}
