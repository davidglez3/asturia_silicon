# Suma dos números. En RISC-V el destino también va primero.
        li      a0, 5
        li      a1, 7
        add     a2, a0, a1
        ebreak                  # detiene la máquina
