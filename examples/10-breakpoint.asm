; Potencias de 2. Hay un breakpoint en la línea del bucle
        MOV  R1, #1
        MOV  R2, #5         ; vueltas
bucle:  SHL  R1, R1, #1     ; duplica R1
        SUB  R2, R2, #1
        JNE  bucle
        HALT
