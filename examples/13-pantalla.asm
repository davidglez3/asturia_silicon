; Rellena la pantalla de 16 x 16 con un degradado.
; Cada píxel es una palabra 0xRRGGBB, a partir de -2048.

        MOV   R1, #-2048
fila:
        MOV   R3, #0
pixel:
        SHL   R4, R3, #20       ; rojo: columna
        SHL   R5, R2, #4        ; azul: fila
        OR    R4, R4, R5
        STORE R4, [R1]
        ADD   R1, R1, #4
        ADD   R3, R3, #1
        CMP   R3, #16
        JNE   pixel
        ADD   R2, R2, #1
        CMP   R2, #16
        JNE   fila
        HALT
