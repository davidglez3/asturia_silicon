; Operaciones bit a bit
        MOV  R1, #0b1100
        MOV  R2, #0b1010
        AND  R3, R1, R2     ; 0b1000
        OR   R4, R1, R2     ; 0b1110
        XOR  R5, R1, R2     ; 0b0110
        NOT  R6, R1         ; todos los bits invertidos
        HALT
