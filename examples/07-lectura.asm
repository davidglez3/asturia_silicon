; Suma los cuatro elementos de una tabla
        LI   R1, tabla
        MOV  R2, #4         ; elementos pendientes
        MOV  R3, #0         ; suma
bucle:  LOAD R4, [R1]
        ADD  R3, R3, R4
        ADD  R1, R1, #4
        SUB  R2, R2, #1
        JNE  bucle
        HALT

        .org 0x80
tabla:  .word 10
        .word 20
        .word 30
        .word -18
