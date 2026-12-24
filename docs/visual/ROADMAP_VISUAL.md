# Plan del rediseño

| Fase | Contenido | Estado |
|---|---|---|
| A | Auditoría, referencias, moodboard, arquitectura y agentes | Hecha |
| B, iteración 1 | Placa y corte del transistor | Rechazada por el usuario: parecía una maqueta |
| B, iteración 2 | Placa, chip, arquitectura, MOSFET, FinFET e interfaz (`PROPUESTAS_VISUALES.md`) | Rechazada como definitiva: la placa parecía un prototipo |
| B, iteración 3 | Placa micro-ATX de 24,4 cm rehecha frente a placas reales, etiquetas y móvil | Hecha y auditada; falta la validación del usuario |
| C | Interfaz común en el resto de las pantallas | Pendiente |
| D | Migración: puertas → resto de celdas → pipeline → paneles | Pendiente |
| E | Validación e informe final | Pendiente |

## Capturas
En `capturas/`: `antes/`, `iteracion-1/`, `iteracion-2/`, `iteracion-3/` (las vigentes) y `comparativas/`.

## Mediciones de las iteraciones 1 y 2

Las de la iteración 3 están en [[BASELINE_RENDIMIENTO]]. Usan otro método y **no se comparan** con estas.

Ryzen 7 5800H con gráfica integrada y Chrome 158, en la misma sesión. «Original» es la versión publicada, `b9975f0`.

| Arranque | Original | Iteración 1 | Iteración 2 |
|---|---|---|---|
| Listo para ejecutar | 118 ms | 187 ms | 144 ms |
| Placa visible | 142 ms | 246 ms | 737 ms |
| Tarea más larga | menos de 50 ms | 83 ms | 242 ms |

La placa se construye después de que el simulador esté listo. Unos 250 ms de su espera son compilación de shaders en el primer dibujo, medidos con el perfil del navegador antes de los últimos cambios.

| Escena, con la cámara en movimiento | Llamadas | Triángulos, con sombras | GPU por imagen | FPS | Percentil 95 | Memoria de GPU |
|---|---|---|---|---|---|---|
| Placa | 158 | 617.010 | 7,3 ms | 114 | 10,2 ms | 231 MiB |
| Chip | 55 | 75.226 | 4,0 ms | 167 | 6,8 ms | 327 MiB |
| Arquitectura | 80 | 30.654 | 4,9 ms | 163 | 9,9 ms | 328 MiB |
| MOSFET | 64 | 12.304 | 4,1 ms | 167 | 7,0 ms | 96 MiB |
| FinFET | 52 | 12.546 | 3,9 ms | 184 | 6,8 ms | 96 MiB |

En la iteración 1, con un lienzo menor, la placa usaba 50.556 triángulos, 1,3 ms y 107 MiB. La memoria es la suma de lo que se pide a WebGL, no una lectura de la tarjeta.

| Descarga con gzip | Original | Iteración 1 | Iteración 2 |
|---|---|---|---|
| Total | 467 KB | 488 KB | 509 KB |

De esos 509 KB, 315 son la aplicación y 194 se descargan solo al abrir cada vista.

| Motor, a velocidad máxima con la vista 3D | Iteración 1 | Iteración 2 |
|---|---|---|
| Multiciclo | 7,2 millones de ciclos/s | 6,9 |
| Pipeline | 3,5 | 2,9 |
| RV32I | 8,0 | 7,2 |
| Dibujos en pausa | 0 | 0 |

El motor no ha cambiado. La diferencia puede deberse al trabajo de la vista, que comparte procesador con él; no se ha aislado la causa.

## Revisión independiente
Un agente que no había escrito el código dio la gráfica por apta con correcciones y la técnica por no apta. Esta tabla es la de la iteración 2. La iteración 3 tuvo dos auditorías y una segunda pasada: `docs/audit/INFORME_ENTREGABLE_1.md`.

| Hallazgo | Resultado |
|---|---|
| La escala marcada no era la que se veía al interrumpir un cambio, volver del esquema o aislar (A1 a A4) | Corregido, con pruebas |
| Metal rotulado como cobre; SKY130 usa aluminio | Corregido y declaradas las simplificaciones |
| Silicio boca arriba sin explicarlo | Explicado en la etiqueta y en la nota |
| Arquitectura con bloques de colores y sin camino de vuelta a los registros | Rehecha: tono neutro, valores y cinco conexiones nuevas, con pruebas |
| Clave y valores ausentes en móvil | Corregido, con prueba |
| Aleta del FinFET, flechas bajo el canal, drenador sin nombre y rótulos impresos | Corregidos |
| Composición del chip | Corregida: sin el marco del zócalo |
| Imagen anterior visible demasiado tiempo | Ahora se desvanece según el tiempo |
| Menú «Máquina» y nota en móvil | Corregidos |
| Preparación del chip en un solo bloque | Espera a que el navegador esté libre; no se ha dividido |
| Detalles de la placa (B1 y B2) | Resueltos en la iteración 3 |

## Pendiente conocido
- La placa tarda más en aparecer que en el original.
- Las pistas no forman un circuito real: no se cruzan y salen de las patillas, pero su destino es ilustrativo.
- Las piezas pequeñas están algo ampliadas.
- En móvil, la leyenda de la arquitectura obliga a desplazarse.
- El 3D del transistor solo existe para el inversor.
- En RV32I, los 32 registros de la vista de arquitectura no llevan nombre.
- Los botones de cámara miden 36 × 42 px en móvil.
- Sin probar en teléfonos reales, Safari ni, en la aplicación, Firefox; tampoco en equipos sin gráfica moderna.
