# Mediciones

La línea base vigente, con método reproducible, está en `docs/audit/BASELINE_RENDIMIENTO.md`. Lo que sigue es histórico: cambian el tamaño de ventana, el modo de Chrome y la forma de contar, así que **no es comparable** con ella cifra a cifra.

## Por qué el pipeline fue más lento en la iteración 2

- **Síntoma:** con 3D, el pipeline pasó de 3,5 a 2,9 millones de ciclos por segundo.
- **Descartado:** el motor. El WASM y el worker eran idénticos.
- **Causa:** la escena refinaba la imagen sin descanso mientras el programa corría y ocupaba por completo el hilo principal, que comparte procesador con el worker. Confirmado mediante prueba: con 30 imágenes por segundo la velocidad volvió (medianas de una misma tanda: 2,75 antes, 3,10 después, 3,12 en la versión original).
- **Ahora:** mientras la máquina corre, la escena dibuja como mucho 30 imágenes por segundo, con luz y cámara fijas, y solo refina al parar.

## Fases 1 a 11 completas, 2026-12-24

Mismo equipo, método y programa que en la medición anterior, con los periféricos conectados.

| Medida | Resultado |
|---|---|
| Descarga total comprimida con gzip | 467 KB |
| Recarga hasta «Listo para ejecutar», cinco veces | 135 a 170 ms |
| Memoria de JavaScript, sin contar el worker | 10,1 MB |
| Trabajo del hilo principal en pausa | 1 ms en 3 s, 0 dibujos |

| Procesador, vista y velocidad | Ciclos por segundo | Dibujos por segundo | Fotograma más largo |
|---|---|---|---|
| Multiciclo, 3D, máxima | 7,3 millones | 62 | 13 ms |
| Multiciclo, esquema, máxima | 7,3 millones | — | 13 ms |
| Multiciclo, 3D, 1.000.000 | 999.975 | 55 | 10 ms |
| Multiciclo, 3D, 10 | 10 | 85 | 7 ms |
| Pipeline, 3D, máxima | 3,5 millones | 61 | 10 ms |
| Multiciclo con RV32I, 3D, máxima | 7,7 millones | 62 | 13 ms |

La velocidad máxima es un 43 % menor que en la medición anterior. No se ha analizado la causa; entre ambas se añadieron cachés, periféricos, interrupciones y la segunda arquitectura.

## Primera medición: fases 1 a 5, 2026-12-24, versión 0.1.0

**Equipo:** AMD Ryzen 7 5800H con gráficos integrados Radeon, 16 GB de RAM, Windows 11 Pro. Chrome 158, ventana de 1440 × 900, densidad 1. Compilación de producción servida en local, por lo que los tiempos no incluyen la red.

**Programa:** bucle infinito de `ADD`, `STORE` y `JMP`, con RAM de 64 KiB y sin wait states. Cuatro segundos por medición, una sola pasada.

| Medida | Resultado |
|---|---|
| Descarga total comprimida con gzip | 374 KB |
| De ellos, Three.js y la escena | 147 KB |
| Recarga hasta «Listo para ejecutar», cinco veces | 136 a 204 ms |
| Memoria de JavaScript, sin contar el worker | 9,4 MB |
| Trabajo del hilo principal en pausa | 1 ms en 3 s, 0 dibujos |

| Vista y velocidad | Ciclos por segundo | Dibujos por segundo | Fotograma más largo |
|---|---|---|---|
| 3D, máxima | 12,7 millones | 61 | 13 ms |
| Esquema, máxima | 12,9 millones | — | 13 ms |
| 3D, 1.000.000 | 999.426 | 57 | 10 ms |
| 3D, 10 | 10 | 85 | 10 ms |

Los dibujos por segundo dependen de las actualizaciones del worker, una cada 16 ms, y de las animaciones; no del máximo que admite la tarjeta gráfica.
