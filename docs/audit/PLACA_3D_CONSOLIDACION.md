---
title: Consolidación de la placa 3D
fecha: 2026-12-25
tags: [auditoria, 3d, rendimiento]
---

# Consolidación de la placa 3D

## La prueba de iluminación intermitente

**No era la luz.** Dos defectos encadenados, que la versión publicada `033d6c2` todavía tiene:

1. La frase que narra cada paso ocupa una o dos líneas según el texto. Al pasar de una a otra, la placa cambiaba de 508 a 487 píxeles de alto.
2. Cambiar el tamaño de un lienzo lo borra, y la imagen nueva llegaba después. Con tarjeta, tras 6 a 54 ms. Sin ella, hasta 557 ms en negro.

**Por qué solo en GitHub:** allí las letras son más anchas que en Windows. Con Verdana, de ancho parecido, se reproduce aquí siempre y con la misma diferencia que en GitHub: 167 niveles. Que pasara la última vez fue casualidad: la frase larga no cayó dentro de la medición.

**También con tarjeta gráfica:** le ocurre a quien tenga una letra ancha. No era exclusivo del modo ligero.

**Mis dos explicaciones anteriores eran falsas:** ni el programa terminaba antes de tiempo ni el descanso entre imágenes tenía que ver con esta prueba, aunque el descanso sí tenía un defecto propio.

**Corrección, solo en local:** la frase reserva siempre dos líneas, y el tamaño se cambia en el mismo instante en que se dibuja. Hay dos pruebas nuevas: fallan con el código publicado y pasan con el corregido.

## Condiciones de carrera, acumulación y tareas pendientes

| Sospecha | Resultado |
|---|---|
| Se piden imágenes más deprisa de lo que se dibujan | Era cierto sin tarjeta. Corregido en `fa439e0`: cada una espera a la anterior |
| Descanso calculado sobre tiempo sin trabajo | Era cierto. Corregido en `033d6c2` |
| Inercia que depende del número de imágenes | Era cierto. Corregido en `82b0db9`, solo sin tarjeta |
| Lienzo vacío al cambiar de tamaño | Cierto. Corregido en local |
| Dibujo pendiente al ocultar la vista | No: se cancela, y hay una prueba |

## Mejora sin pérdida de calidad

Las sombras se recalculaban en cada imagen, aunque ni la luz ni las piezas se hubieran movido. Ahora solo cuando cambian. Al refinar la imagen final se siguen variando, como antes.

Comparadas siete vistas con la versión publicada (placa, giro, arquitectura, pieza aislada, chip y vueltas): como mucho cambia de forma visible un 0,47 % de los píxeles, con una diferencia media de 1,1 niveles de 255 o menos. La imagen final promedia muestras al azar, así que nunca es idéntica.

## Mediciones

Medianas de 5 rondas, en este equipo y con servidor local (`datos/placa.mjs`, `datos/placa.txt`). «Móvil» es solo el tamaño de pantalla: **no es un teléfono**.

| | Tarjeta | Móvil emulado | Sin tarjeta |
|---|---|---|---|
| Botones listos | 383 → 371 ms | 670 → 375 ms | 787 → 729 ms |
| Placa reconocible | 1.455 → 1.408 ms | 1.417 → 1.369 ms | 1.920 → 1.989 ms |
| Todo acabado | 3.309 → 3.192 ms | 3.007 → 2.989 ms | 9.482 → 9.646 ms |
| Imágenes por segundo al girar | 111 → 165 | 124 → 189 | 2,5 → 3,3 |
| Órdenes de dibujo por imagen | 264 → 106 | 264 → 106 | 264 → 126 |
| Triángulos por imagen | 1,81 → 0,61 M | 1,81 → 0,61 M | 1,81 → 0,76 M |
| Geometría enviada | 56 MB | 56 MB | 56 MB |
| Memoria de JavaScript | 11,5 MB | 11,5 → 11,4 MB | 11,1 MB |

La mejora está en las tres últimas filas de dibujo. Las diferencias de arranque son variación normal: el cambio no toca la carga.

## Lo que ya se hace y lo que queda

| Técnica | Estado |
|---|---|
| Carga progresiva | Ya: base, detalles y chip |
| Geometrías unidas e instancias | Ya |
| Materiales y texturas compartidos | Ya |
| Chip solo al abrirlo | **Pendiente, recomendado.** Sin tarjeta, prepararlo ocupa unos 4 s y nadie lo mira todavía |
| Niveles de detalle | Pendiente. 0,6 M de triángulos sobran cuando la placa se ve entera |
| Sin tarjeta, imagen final nítida | Pendiente. Hoy se ve pixelada, a la mitad de resolución |

## Limitaciones
- Ningún móvil real, ni memoria de vídeo: el navegador no la da.
- «Sin tarjeta» es el dibujo por software de Chrome en este equipo, más rápido que uno modesto.
- **La placa sigue sin aprobación visual del usuario.**
