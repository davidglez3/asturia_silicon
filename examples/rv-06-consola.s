# Envía un texto a la consola, carácter a carácter.
        .equ    DATO, -256
        .equ    ESTADO, -252
        la      a1, texto
1:      lbu     a0, 0(a1)
        beqz    a0, 3f
2:      lw      t0, ESTADO(zero)
        andi    t0, t0, 2       # bit 1: libre para enviar
        beqz    t0, 2b
        sw      a0, DATO(zero)
        addi    a1, a1, 1
        j       1b
3:      lw      t0, ESTADO(zero)
        andi    t0, t0, 2       # espera al último carácter
        beqz    t0, 3b
        ebreak

        .section .rodata
texto:  .string "Hola, RISC-V"
