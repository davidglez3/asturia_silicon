# Arquitectura gráfica

El motor es la única fuente de verdad. La vista recibe instantáneas y nunca las modifica.

```
motor (Rust, worker) → instantánea → model.ts (qué se ve) → escena → Stage (cómo se ve)
```

| Archivo de `apps/web/src/rendering/` | Responsabilidad |
|---|---|
| `stage.ts` | Lienzo, luz, sombras, cámara y refinado de la imagen. Lo usan todas las vistas 3D |
| `labels.ts` | Etiquetas que no se solapan; en pantallas estrechas, números con su lista |
| `materials.ts` | Materiales y colores de señal |
| `assembly.ts` | Une las piezas del mismo material en un solo dibujo |
| `pcb.ts` | Texturas de la placa, generadas con código |
| `hardware.ts` | Forma de los componentes, en centímetros |
| `board.ts`, `view.ts` | Escena de la placa y su cámara |
| `die.ts` | Aspecto físico del silicio y muestra de sus capas |
| `architecture.ts` | Vista de arquitectura: bloques y conexiones |
| `prints.ts` | Textos impresos en los componentes |
| `transistor.ts`, `finfet.ts`, `section.ts` | Cortes del MOSFET planar y del FinFET |
| `structures.ts` | Vista de esos cortes |

## Decisiones

| Decisión | Motivo | Coste o alternativa descartada |
|---|---|---|
| Seguir con Three.js y WebGL2 | Basta para la calidad buscada | WebGPU y Babylon.js no aportan nada necesario |
| Entorno generado en vez de una imagen HDR | Sin descarga ni licencia | Una HDR suele pesar más que toda la escena |
| Promediar hasta 72 imágenes con la luz y la lente algo desplazadas | Sombras suaves, bordes limpios y desenfoque sin trazado de rayos | La GPU trabaja alrededor de un segundo tras cada cambio; en equipos lentos son 12 imágenes |
| Construir la escena después de que el simulador esté listo | No retrasa el uso | La placa aparece más tarde |
| Fundido entre escalas en vez de zoom continuo | El dibujo intermedio sería inventado | — |
| Posproceso limitado a tono, contraste y viñeta | Evita el aspecto de neón | — |
| Placa micro-ATX de 24,4 cm, 1 unidad = 1 cm | Proporciones comprobables | — |
| Resaltar el contorno de la pieza | Teñirla ocultaba el material | — |

## Qué es cada cosa que se ve

| Clase | Ejemplos | Cómo se reconoce |
|---|---|---|
| Estado lógico | Celdas de registros, buses y RAM | Color de señal; altura distinta para 0, 1, Z y X |
| Estado eléctrico calculado | Tensiones, conducción, corriente | Cifra con unidad en la etiqueta |
| Ilustración | Forma de las capas, chipset, conectores | Marcada como `decorative` o `illustrative`; el texto de la vista lo dice |
| Animación de interfaz | Movimiento de cámara | No cambia ningún dato |

El modelo eléctrico es aproximado (`docs/architecture/CMOS.md`). No se dibujan electrones, porque el motor no los simula.
