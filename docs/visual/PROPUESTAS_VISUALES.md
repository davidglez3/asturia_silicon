# Propuestas visuales, iteración 2

La primera iteración se rechazó por parecer una maqueta. Esta plantea dos estilos, los aplica a los prototipos y propone cuál usar en cada nivel. Las imágenes citadas están en `capturas/iteracion-2/`.

## A. Realismo técnico
Fotografía de producto: objetos en su tamaño real, materiales físicos, luz de estudio, sombras suaves y desenfoque leve.

- **Sirve para** cosas que se pueden ver y tocar: `01`, `02`, `03`, `10`, `04`.
- **Límite:** no explica cómo funciona nada.

## B. Visualización científica
Ilustración de publicación técnica: corte limpio, color con significado, contornos finos, aislante transparente y nombres con línea guía.

- **Sirve para** lo que nadie puede ver a simple vista: `06`, `07` y la muestra de capas de `04`.
- **Límite:** sus colores son un código, no el aspecto real. La vista lo dice.

## Qué estilo en cada nivel

| Nivel | Estilo | Datos del motor |
|---|---|---|
| Placa base | A | Buses, RAM, pantalla, reloj y actividad |
| Procesador, con tapa | A | Actividad de la CPU |
| Chip, vista física | A, con una muestra B de las capas | Ninguno. Es una ilustración y lo indica |
| Chip, vista de arquitectura | Esquema 3D propio, sin escala | Todos los bits, valores, buses y conexiones |
| Puertas lógicas | Pendiente: símbolos normalizados con el lenguaje de B | Los de la simulación actual |
| MOSFET planar | B | Tensiones, conducción y corriente |
| FinFET | B | Ninguno. Es una ilustración y lo indica |

Las dos vistas del chip nunca se mezclan: al pasar de una a otra se retira toda la escena anterior.

## Cambio de escala

Ruta: Placa → Procesador → Chip → Puertas → Transistores → Estructura.

| Salto | Transición | Qué se dice |
|---|---|---|
| Placa → chip | La cámara se acerca y la imagen funde al chip aislado | «Unos 2 cm» |
| Placa → arquitectura | La cámara va al procesador y funde | «Otra representación, sin escala» |
| A puertas o transistores | Fundido | Tamaño, o que no hay escala |

Se descarta el zoom continuo: entre la placa y un transistor hay un factor de un millón, y el dibujo intermedio sería inventado. Con movimiento reducido el cambio es inmediato.

## Interfaz propuesta
- La escena ocupa casi todo el centro; los controles van sobre sus bordes.
- Barra superior con los niveles y su tamaño. La configuración pasa a un desplegable, «Máquina».
- La ejecución queda en una sola barra bajo la escena. Registros y memoria, debajo.
- La ficha del componente se abre al seleccionarlo, no antes.
- «Qué estoy viendo» explica qué es dato y qué es ilustración.
- Móvil: la escena va primero y los nombres se sustituyen por números con su lista.

Solo se aplica a las pantallas de los prototipos. Puertas, pipeline, esquema 2D y paneles conservan su diseño.
