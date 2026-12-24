; Suma 10 + 9 + ... + 1
        MOV  R1, #10        ; contador
        MOV  R2, #0         ; acumulador
bucle:  ADD  R2, R2, R1
        SUB  R1, R1, #1     ; activa Z al llegar a 0
        JNE  bucle
        HALT
