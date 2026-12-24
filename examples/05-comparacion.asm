; R3 = máximo(R1, R2), con signo
        MOV  R1, #-3
        MOV  R2, #4
        MOV  R3, R1
        CMP  R1, R2         ; calcula R1 - R2 y solo guarda los flags
        JGE  fin
        MOV  R3, R2
fin:    HALT
