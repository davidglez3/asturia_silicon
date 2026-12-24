# Every instruction and pseudo-instruction. rv32.elf is this file assembled
# by LLVM (see scripts/rv32-fixture.sh); both must hold the same bytes.
        .option norelax
        .text
        .p2align 2
        .globl  _start
        .type   _start, @function
first:  .word   0x12345678, -1, first, later + 4, later - first
_start:
        # Integer registers and immediates
        add     a0, a1, a2
        sub     x31, x1, x16
        sll     t0, t1, t2
        slt     s0, s1, s2
        sltu    s3, s4, s5
        xor     s6, s7, s8
        srl     s9, s10, s11
        sra     t3, t4, t5
        or      t6, gp, tp
        and     fp, sp, ra
        addi    a0, a1, -2048
        slti    a3, a4, 2047
        sltiu   a5, a6, -1
        xori    a7, zero, 0x7f
        ori     a0, a0, 0b101
        andi    a1, a1, 010
        slli    a0, a0, 0
        srli    a0, a0, 31
        srai    a0, a0, 17
        add     a0, a1, 5
        and     a0, a1, -5
        sra     a0, a1, 3
        lui     a0, 0xfffff
        lui     a1, 1
        auipc   a2, 0x80000
        # Memory
        lb      a0, -1(sp)
        lh      a1, 2(sp)
        lw      a2, (sp)
        lbu     a3, 2047(gp)
        lhu     a4, -2048(tp)
        sb      a0, -1(sp)
        sh      a1, 2(sp)
        sw      a2, 0(sp)
        sw      t6, -2048(t6)
        sb      t5, 2047(t5)
        # Jumps
1:      beq     a0, a1, 1b
        bne     a0, a1, 1f
        blt     a0, a1, first
        bge     a0, a1, later
        bltu    a0, a1, .
        bgeu    a0, a1, . + 8
        bgt     a0, a1, 1b
        ble     a0, a1, 1b
        bgtu    a0, a1, 1b
        bleu    a0, a1, 1b
1:      beqz    a0, 1b
        bnez    a1, 1b
        bltz    a2, 1b
        bgez    a3, 1b
        bgtz    a4, 1b
        blez    a5, 1b
        beq     a0, a1, 16
        bne     a0, a1, -4096
        jal     later
        jal     t0, first
        jal     zero, -8
        j       later
        jr      a0
        jr      8(a0)
        jalr    a0
        jalr    a0, a1
        jalr    a0, a1, -4
        jalr    a0, 12(a1)
        ret
        # Constants and addresses
        li      a0, 0
        li      a0, -2048
        li      a0, 2047
        li      a0, -2049
        li      a0, 0x12345678
        li      a0, 0x12345fff
        li      a0, 0xffffffff
        li      a0, 0x80000000
        li      a0, 0x7fffffff
        li      a0, 0xfffff000
        li      a0, 'A'
        li      a0, '\n'
        la      a1, message
        lla     a2, first
        lui     a3, %hi(message)
        addi    a3, a3, %lo(message)
        lw      a4, %lo(table + 4)(a3)
        sw      a4, %lo(table)(a3)
2:      auipc   a5, %pcrel_hi(table)
        lw      a5, %pcrel_lo(2b)(a5)
3:      auipc   a6, %pcrel_hi(counter)
        sw      a5, %pcrel_lo(3b)(a6)
        lw      t0, counter
        lbu     t1, message + 1
        sw      t0, counter, t2
        call    later
        tail    first
        # Aliases
        mv      a0, a1
        not     a0, a1
        neg     a0, a1
        seqz    a0, a1
        snez    a0, a1
        sltz    a0, a1
        sgtz    a0, a1
        zext.b  a0, a1
        sext.b  a0, a1
        sext.h  a0, a1
        zext.h  a0, a1
        nop
        # System
        fence
        fence   rw, w
        fence   iorw, r
        ecall
        ebreak
        mret
        unimp
        .equ    SIZE, 12
        addi    sp, sp, -SIZE
        addi    sp, sp, SIZE + 4 - 2
        nop ; nop          // two in a line
        /* a comment
           of two lines */ nop
        .p2align 4
later:  ebreak

        .section .rodata,"a",@progbits
message:
        .asciz  "hola; \"#\" \t\\ \x41\101\n"
        .string "a", "b"
        .ascii  "sin cero"
        .p2align 3, 0x0
        .half   0x1234, -2
        .byte   1, 2, 'c', -128, 255
        .data
        .balign 8
table:  .word   message, table, _start
        .zero   5
        .space  2, 0xAA
        .short  7
        .balign 4
        .long   later - first
        .set    TWICE, SIZE + SIZE
        .4byte  TWICE
        .bss
counter:
        .zero   4
        .comm   shared, 32, 16
        .section ".note.GNU-stack","",@progbits
        .ident  "hand written"

# Sections inside others, distances, fill values and unsigned immediates.
        .text
        .pushsection .rodata
        .word 1
        .pushsection .data
        .word 2
        .popsection
        .word 3
        .data
        .popsection
        andi    a0, a1, 0xfffffff0
        sltiu   a0, a1, 0xffffffff
        sb      a0, 0xffffff00(zero)
d1:     nop
        nop
d2:     j       d2-d1
        .balign 16, 0xff
        nop
        .p2align 4, 0x0
        nop
        .word   d2-d1
