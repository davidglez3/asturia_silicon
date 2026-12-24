/* The same layout as the assembler of the simulator. */
ENTRY(_start)
SECTIONS {
  .text 0 : ALIGN(16) { *(.text .text.*) }
  .rodata : ALIGN(16) { *(.rodata .rodata.*) }
  .data : ALIGN(16) { *(.data .data.*) }
  .bss : ALIGN(16) { *(.bss .bss.*) *(COMMON) }
  /DISCARD/ : { *(.comment .eh_frame .riscv.attributes) }
}
