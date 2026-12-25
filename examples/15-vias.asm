; Lee diez veces dos datos que están a 128 bytes uno de otro.
; Con una caché de datos de 128 bytes, compara 1 vía con 2.

        MOV   R5, #10
        LI    R1, izquierda
        LI    R2, derecha
vuelta:
        LOAD  R4, [R1]
        ADD   R3, R3, R4
        LOAD  R4, [R2]
        ADD   R3, R3, R4
        SUB   R5, R5, #1
        JNE   vuelta
        HALT

        .org 0x100
izquierda:
        .word 3

        .org 0x180
derecha:
        .word 5
