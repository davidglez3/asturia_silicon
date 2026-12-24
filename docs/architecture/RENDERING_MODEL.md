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
| Resaltado de componentes | Eventos de la última microfase |
| Pulsos en los buses | Eventos `read`, `write` y `data` nuevos |
| Placa, condensadores y conector | Decoración, marcada con `decorative` |

Por encima de 10 ciclos por segundo, el resaltado resume los últimos 256 eventos, la interfaz lo indica y no hay pulsos.

Los niveles se distinguen por altura y color. La duración y el recorrido de un pulso son explicativos: no representan tiempo ni electrones.

## Niveles de detalle

- **L0, sistema:** la CPU está cubierta.
- **L1, interior de la CPU:** aparece al acercar la cámara, al pulsar el botón o al aislar una pieza interior.

## Coste

- Solo se dibuja si cambia el estado, la cámara, el tamaño o hay una animación en curso.
- Las celdas usan `InstancedMesh` y solo se reescriben si cambian sus valores.
- Sin sombras, texturas ni postprocesado. Densidad de píxeles limitada a 2.
- Three.js se descarga aparte. Al cerrar la vista se liberan los recursos y el contexto.

## Si no hay 3D

Sin WebGL2, si se pierde el contexto o si falla la descarga, la interfaz pasa al esquema 2D y explica el motivo. Con movimiento reducido no hay pulsos ni vuelos de cámara.
