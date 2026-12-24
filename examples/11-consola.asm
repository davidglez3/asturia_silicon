; Escribe HOLA en la consola, carácter a carácter.
; Con R0 = 0, los registros de la consola están en
; R0 - 256 (dato) y R0 - 252 (estado).

        LI    R1, texto
siguiente:
        LOAD  R2, [R1]
        CMP   R2, #0
        JEQ   fin
        STORE R2, [R0 - #256]   ; empieza a enviarlo
espera:
        LOAD  R3, [R0 - #252]
        AND   R3, R3, #2        ; el bit 1 indica que ha terminado
        JEQ   espera
        ADD   R1, R1, #4
        JMP   siguiente
fin:
        HALT

texto:
        .word 72                ; H
        .word 79                ; O
        .word 76                ; L
        .word 65                ; A
        .word 0
