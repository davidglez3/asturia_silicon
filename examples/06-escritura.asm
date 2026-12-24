; Escribe 0, 1, 4, 9 y 16 a partir de la dirección 0x100
        MOV  R1, #0x100     ; puntero
        MOV  R2, #0         ; cuadrado
        MOV  R3, #1         ; siguiente número impar
        MOV  R4, #5         ; elementos pendientes
bucle:  STORE R2, [R1]
        ADD  R2, R2, R3     ; el siguiente cuadrado suma un impar
        ADD  R3, R3, #2
        ADD  R1, R1, #4     ; cada palabra ocupa 4 bytes
        SUB  R4, R4, #1
        JNE  bucle
        HALT
