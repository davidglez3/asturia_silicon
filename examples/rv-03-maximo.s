# Busca el mayor de una lista, con signo (a0) y sin él (a1).
        la      t0, lista
        la      t1, fin
        lw      a0, 0(t0)
        mv      a1, a0
bucle:  lw      t2, 0(t0)
        ble     t2, a0, 1f
        mv      a0, t2
1:      bleu    t2, a1, 2f
        mv      a1, t2
2:      addi    t0, t0, 4
        bltu    t0, t1, bucle
        ebreak

        .data
lista:  .word   4, -20, 31, 7, -9
fin:
