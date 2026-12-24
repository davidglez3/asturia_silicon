# Modelo visual

Las vistas 2D y 3D leen el mismo `Snapshot` de la sesión y nunca modifican la máquina.

## De dónde sale cada elemento

| Elemento | Origen |
|---|---|
| Celdas de registros, PC, IR y flags | Bits del estado |
| Líneas de los buses | Nivel `0`, `1`, `Z` o `X` de cada línea |
| Etapa y microfase | Las últimas ejecutadas. «A continuación», en los controles, indica las siguientes |
| Celdas de la RAM | Si cada palabra de la ventana visible es distinta de 0 |
| Caché | Líneas válidas del estado. Solo aparece si está activada |
| Pantalla | Color de cada píxel del estado |
| Conexiones de la vista de arquitectura | Eventos de la última microfase (`pathsOf`); ninguna si es un resumen |
| Resaltado de componentes | Eventos de la última microfase |
| Pulsos en los buses | Eventos `read`, `write` y `data` nuevos |
| Placa, reguladores, chipset y conectores | Decoración, marcada con `decorative` |
| Transistor en 3D: canal, flecha y brillo del metal | Conducción, corriente y tensión calculadas en ese instante |
| Transistor en 3D: forma de las capas | Ilustración no a escala, marcada con `illustrative` |

Por encima de 10 ciclos por segundo, el resaltado resume los últimos 256 eventos, la interfaz lo indica y no hay pulsos.

Los niveles se distinguen por altura y color. La duración y el recorrido de un pulso son explicativos: no representan tiempo ni electrones.

## Niveles de detalle

- **Placa:** la CPU está cubierta.
- **Chip:** aspecto físico del silicio, ilustrativo y sin datos. Aparece con su botón o al acercar la cámara a la CPU.
- **Arquitectura:** bloques, bits y conexiones del motor, sin escala. Aparece con su botón o al aislar o centrar una pieza interior.

La última petición gana, aunque interrumpa un cambio en curso.

## Coste

- Solo se dibuja si cambia el estado, la cámara, el tamaño o hay una animación en curso.
- Las celdas usan `InstancedMesh` y solo se reescriben si cambian sus valores.
- Con la escena quieta se promedian hasta 72 imágenes y se deja de dibujar. Texturas y entorno se generan una vez, sin descargas. Densidad de píxeles limitada a 2.
- Three.js se descarga aparte. Al cerrar la vista se liberan los recursos y el contexto.

## Si no hay 3D

Sin WebGL2, si se pierde el contexto o si falla la descarga, la interfaz pasa al esquema 2D y explica el motivo, también en los transistores. Si falla la descarga de un laboratorio, un aviso permite reintentar y el resto sigue funcionando. Con movimiento reducido no hay pulsos ni vuelos de cámara.
