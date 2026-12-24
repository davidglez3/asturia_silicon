; Suma 1 al mayor entero con signo
        LI   R1, #0x7FFFFFFF
        MOV  R3, #0
        ADD  R2, R1, #1     ; el resultado cambia de signo
        JVC  fin            ; sin desbordamiento, termina
        MOV  R3, #1         ; indica que se ha desbordado
fin:    HALT
