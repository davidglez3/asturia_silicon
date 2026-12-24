; R2 = |R1|
        MOV  R1, #-25
        MOV  R2, R1
        CMP  R1, #0
        JGE  fin            ; si ya es positivo, termina
        MOV  R3, #0
        SUB  R2, R3, R1     ; R2 = 0 - R1
fin:    HALT
