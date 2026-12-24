# Auditoría visual

Estado auditado: commit `b9975f0`, 2026-12-24. Capturas en `capturas/antes/`, a 1440 × 900 y 390 × 844.

## Conclusión
La tecnología es adecuada y no hay que cambiarla. El aspecto era pobre porque la escena no tenía nada de lo que hace creíble un objeto: entorno que reflejar, sombras, texturas, aristas suavizadas ni proporciones reales. Todo eran cubos.

## Tecnología existente

| Pieza | Uso | Decisión |
|---|---|---|
| Three.js 0.188 con WebGL2, en un fragmento aparte | Placa y CPU | Se mantiene |
| Render bajo demanda, 0 dibujos en pausa | Placa | Se mantiene |
| `model.ts`: estado del motor convertido en celdas, sin Three.js | Placa | Se mantiene |
| SVG | Esquema 2D, puertas, transistores, ondas | Se mantiene; cambia el acabado |
| Web Worker con WebAssembly | Motor | No se toca |
| CSS sin biblioteca de componentes | Interfaz | Se mantiene; cambia la composición |

## Evaluación por fase

| Fase | Qué se veía | Problema | Propuesta |
|---|---|---|---|
| 1. Núcleo | Sin pantalla propia | — | Ninguna |
| 2. Ensamblador | Editor a la izquierda | Correcto, pero ocupa mucho | Panel plegable y más compacto |
| 3. WebAssembly | Sin pantalla propia | — | Ninguna |
| 4. Interfaz | Tres columnas y dos filas de controles | La escena ocupa 745 × 449 de 1440 × 900; todo es del mismo verde oscuro | Escena protagonista y paneles alrededor |
| 5. Placa 3D | Cubos lisos | Sin materiales ni luz; la CPU entera se pone naranja | **Prototipo 1** |
| 6. Publicación y móvil | Columna única | La escena queda muy por debajo de los controles | Escena arriba y controles fijos abajo |
| 7. Pipeline | Tabla de etapas | Clara, pero sin relación con la CPU en 3D | Etapas también dentro del chip |
| 8. Caché y periféricos | Celdas en la placa y paneles | La caché no se distingue de otros bloques | Bloques de SRAM reconocibles |
| 9. Puertas | SVG pequeño | Símbolos correctos y mucho espacio vacío | Más tamaño, uniones y estados mejor diferenciados |
| 10. Transistores | SVG pequeño | No enseña qué es un transistor | **Prototipo 2** |
| 11. RV32I | Como la fase 4 | 32 registros muy apretados | Se beneficia de la nueva composición |

## Interior de la CPU
Los bloques muestran bits reales, pero no se ve cómo se conectan. Faltan los caminos de datos entre registros, ALU, IR y memoria. Se añaden en la fase D, iluminados solo cuando el motor los usa.
