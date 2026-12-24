; El temporizador interrumpe al programa cada 100 ciclos.

        LI    R1, rutina
        STORE R1, [R0 - #216]   ; dirección de la rutina
        MOV   R1, #1
        STORE R1, [R0 - #224]   ; permite la interrupción del temporizador
        MOV   R1, #100
        STORE R1, [R0 - #240]   ; periodo, en ciclos
espera:
        CMP   R7, #5            ; la rutina cambia R7
        JLT   espera
        HALT

rutina:                         ; R6 y R7 son solo suyos
        ADD   R7, R7, #1
        MOV   R6, #1
        STORE R6, [R0 - #220]   ; petición atendida
        RTI                     ; vuelve y restaura los flags
