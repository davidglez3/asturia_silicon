; Suma cuatro veces los mismos ocho datos.
; Compara los ciclos con y sin caché, y con más espera de la RAM.

        MOV   R5, #4
vuelta:
        LI    R1, datos
        MOV   R2, #8
suma:
        LOAD  R4, [R1]
        ADD   R3, R3, R4
        ADD   R1, R1, #4
        SUB   R2, R2, #1
        JNE   suma
        SUB   R5, R5, #1
        JNE   vuelta
        HALT

datos:
        .word 1
        .word 2
        .word 3
        .word 4
        .word 5
        .word 6
        .word 7
        .word 8
