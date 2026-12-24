# Cuenta los caracteres de una cadena terminada en 0.
        la      a1, texto
        li      a0, 0
1:      lbu     t0, 0(a1)
        beqz    t0, 2f
        addi    a0, a0, 1
        addi    a1, a1, 1
        j       1b
2:      ebreak

        .data
texto:  .asciz  "Asturias"
