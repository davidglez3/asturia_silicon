# Fibonacci recursivo: fib(n) = fib(n - 1) + fib(n - 2)
_start: la      sp, pila        # la pila crece hacia abajo
        li      a0, 10
        call    fib
        ebreak

fib:    li      t0, 2
        blt     a0, t0, 1f      # fib(0) = 0 y fib(1) = 1
        addi    sp, sp, -16
        sw      ra, 12(sp)
        sw      s0, 8(sp)
        sw      s1, 4(sp)
        mv      s0, a0
        addi    a0, s0, -1
        call    fib
        mv      s1, a0
        addi    a0, s0, -2
        call    fib
        add     a0, a0, s1
        lw      ra, 12(sp)
        lw      s0, 8(sp)
        lw      s1, 4(sp)
        addi    sp, sp, 16
1:      ret

        .bss
        .align  4
        .zero   256
pila:
