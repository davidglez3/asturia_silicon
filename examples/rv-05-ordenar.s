# Ordena de menor a mayor una lista de números de 16 bits.
        la      a0, lista
        li      a1, 6
otra:   addi    a1, a1, -1      # parejas que quedan por comparar
        blez    a1, fin
        mv      t0, a0
        mv      t1, a1
par:    lh      t2, 0(t0)
        lh      t3, 2(t0)
        ble     t2, t3, 1f
        sh      t3, 0(t0)       # se intercambian
        sh      t2, 2(t0)
1:      addi    t0, t0, 2
        addi    t1, t1, -1
        bnez    t1, par
        j       otra
fin:    ebreak

        .data
lista:  .half   150, -1, 1000, 8, -300, 2
