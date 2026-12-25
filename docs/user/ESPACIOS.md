---
title: Espacios de trabajo
fecha: 2026-12-25
tags: [usuario, interfaz]
---

# Espacios de trabajo

Cada espacio ordena **la misma máquina** para una tarea.

| Espacio | Atajo | Qué destaca |
|---|---|---|
| Ordenador | `Alt + 1` | La placa en 3D, con el programa y los datos |
| Electrónica | `Alt + 2` | Puertas y transistores |
| Procesador | `Alt + 3` | La arquitectura en 3D, los eventos y los componentes |
| Memoria | `Alt + 4` | Esquema, contenido de la RAM y caché |
| Programación | `Alt + 5` | El editor, los registros y los periféricos |
| Depuración | `Alt + 6` | Programa, esquema, registros, memoria y eventos |

## Qué es propio y qué es común

| Propio de cada espacio | Común a todos |
|---|---|
| Paneles visibles y tamaños | Programa y archivos abiertos |
| Vista, escala y cámara | Ejecución, velocidad y breakpoints |
| Base numérica y dirección de memoria | Procesador, RAM y caché |
| | Componente elegido |

## Cambiar la disposición
- **Paneles** muestra u oculta partes. «Restaurar este espacio» lo deja como al principio.
- **Separadores**: arrástralos, o enfócalos con `Tab` y usa las flechas. Doble clic: tamaño inicial.
- Con menos de 1.240 px de ancho, los paneles van uno debajo de otro y no hay separadores.

## Al volver a abrir la aplicación
- Vuelve el espacio, su disposición, la configuración de la máquina y tu sitio en cada archivo.
- **El programa no se ejecuta solo.** Si se quedó a medias, aparece «Repetir hasta ahí»: se ejecuta de nuevo hasta el mismo ciclo y se comprueba que el estado coincide.
- No se ofrece si escribiste en la consola, si el programa o la máquina han cambiado, ni a partir de 10 millones de ciclos.
- Los circuitos de Electrónica recuerdan cuál estaba abierto, pero sus entradas vuelven a 0.

Entrar en Electrónica pausa el programa. En los demás espacios sigue en marcha.
