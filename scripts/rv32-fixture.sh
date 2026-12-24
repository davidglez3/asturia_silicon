#!/bin/sh
# Assembles crates/silicon-asm/tests/fixtures/rv32.s with the LLVM included in
# rustc. Only needed after changing that file; the result is committed.
set -eu
cd "$(dirname "$0")/../crates/silicon-asm/tests/fixtures"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/unit.rs" <<'RS'
#![feature(no_core, lang_items, rustc_attrs)]
#![allow(internal_features)]
#![no_core]
#![no_main]
#[lang = "pointee_sized"]
pub trait PointeeSized {}
#[lang = "meta_sized"]
pub trait MetaSized: PointeeSized {}
#[lang = "sized"]
pub trait Sized: MetaSized {}
#[rustc_builtin_macro]
macro_rules! global_asm {
    () => {};
}
#[rustc_builtin_macro]
macro_rules! include_str {
    ($file:expr) => {{}};
}
global_asm!(include_str!("rv32.s"));
RS
cp rv32.s link.ld "$work"
cd "$work"
# The core library of the target is not installed, and not needed.
RUSTC_BOOTSTRAP=1 rustc --target riscv32i-unknown-none-elf -C panic=abort \
  -C linker=rust-lld -C link-arg=-Tlink.ld -C link-arg=--no-gc-sections -C strip=symbols \
  -o rv32.elf unit.rs
cd - > /dev/null
cp "$work/rv32.elf" rv32.elf
