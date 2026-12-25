---
title: Entorno de desarrollo y sistemas operativos
fecha: 2026-12-25
tags: [diseño, terminal, linux, compiladores, propuesta]
---

# Entorno de desarrollo y sistemas operativos

**Propuesta, sin implementar.** Objetivo prioritario de [[ROADMAP_MAESTRO]]. No empieza mientras haya riesgos de pérdida de datos. Completa [[ARQUITECTURA_INTEGRAL]] y [[COMPARATIVA_PROYECTOS]]; decisiones previas: ADR-012 y ADR-013 en [[DECISIONS]].

**Conclusión:** la terminal con Linux es viable. Linux arranca, responde y **compila C de verdad** en el navegador. Lo que impide publicarla no es técnico: falta una imagen propia con sus fuentes.

## 1. Auditoría de los prototipos

Pruebas de `poc/v86` repetidas el 2026-12-25 en Chrome 159: 2 de 2.

| Pregunta | Resultado | Certeza |
|---|---|---|
| Arquitectura | x86 de 32 bits, un procesador. No emula x86-64 | Probado / fuente |
| Imagen | Núcleo `virt` y minirootfs de Alpine 3.25.1, sin modificar | Probado |
| Arranque | 4,5 s (mediana de 3, 128 MiB); entre 6,2 y 8,9 s hoy con otros trabajos y la imagen ampliada | Medido |
| Memoria del navegador | 413, 542 y 795 MiB con 128, 256 y 512 MiB; 75 antes de encender | Medido |
| Descarga | 12,8 MB comprimidos; 8,6 son el núcleo | Medido |
| Persistencia | Ninguna al apagar. El estado (58 MB) se guarda en 43 ms y se restaura en 74, solo dentro de la pestaña | Medido |
| Terminal | Puerto serie. La actual no sitúa el cursor: `vi` y `top` no sirven. Solo admite Ctrl+C y Ctrl+D | Probado |
| Móvil | **Sin probar.** Más de 400 MiB puede bastar para que el sistema cierre la pestaña | Pendiente |
| GitHub Pages | v86 no necesita cabeceras especiales y el peso cabe. Falta probar la política de seguridad de la página: v86 crea un worker `blob:` que hoy no se permite | Inferencia |
| Ejecutar programas | Sí | Probado |
| Compilar C | **Sí**, con TinyCC: 0,27 s un programa pequeño, que después se ejecuta; los errores salen con su línea. 3,3 MB más de descarga | Probado, `datos/linux-compilar-c.txt` |
| Rust | El compilador ocupa 219 MB instalado, más GCC para enlazar, 163 MB: no cabe en una imagen en memoria | Índice de Alpine |
| Recuperar el estado | Funciona con la misma imagen, memoria y versión | Probado |

**Seguridad.** Linux no tiene red ni ve los archivos del usuario. Riesgos: consumo de memoria y procesador; secuencias de la terminal que abren enlaces o tocan el portapapeles; estados importados, que v86 analiza sin garantías y por eso **no se admitirán**.

## 2. Terminal

| | xterm.js 6.0.0 | hterm | Propia |
|---|---|---|---|
| Licencia | MIT | BSD (sin comprobar aquí) | MIT |
| Peso | 344 KB; 87 comprimido. Con ajuste, Unicode y búsqueda, 105. **Medido** | Sin medir | 1,5 KB |
| Dependencias | 0 | Sin comprobar | 0 |
| Cursor, ANSI, colores | Sí | Sí | No |
| Lector de pantalla | Modo propio | Sin comprobar | — |
| Mantenimiento | Activo | Sin comprobar | Nuestro |

**Recomendación: xterm.js**, descargado al abrir la terminal. No usa `eval` en lo que he empaquetado. El trazado WebGL suma 35 KB y solo se añadirá si el normal no basta. **Sin probar:** teclado de móvil, lector de pantalla y su encaje con la política de estilos.

Lo que pide el objetivo y **no** da la biblioteca: pestañas, paneles acoplables, historial y autocompletado. En Linux, los dos últimos los pone su intérprete; en la consola del simulador, nosotros. «Desacoplar» será primero ocupar toda la página; otra ventana del navegador exige repartir el estado y queda para después.

## 3. Emulación

| Motor | Invitado | En el navegador | Licencia | Decisión |
|---|---|---|---|---|
| v86 | x86 de 32 bits | **Funciona aquí** | BSD-2 | Primero |
| mini-rv32ima, semu | RISC-V de 32 bits | Pequeños; sin ejecutar aquí | MIT | **Primera vía para Linux RISC-V** |
| TinyEMU | RISC-V de 32 y 64 | Sin ejecutar; sin versiones desde 2019 | MIT | Referencia |
| qemu-wasm | x86-64, AArch64, RISC-V de 64 | Experimental; sin ejecutar | GPL-2.0 | Medir aparte |

**QEMU, por ahora no.** Usa hilos, que exigen cabeceras COOP y COEP. GitHub Pages no las envía en nuestro sitio (comprobado hoy) y no permite añadirlas. Su ejemplo reserva 2.300 MB. No he podido confirmar que su generador para WebAssembly esté ya en la versión oficial: solo consta como [serie de parches](https://patchew.org/QEMU/cover.1769407033.git.ktokunaga.mail@gmail.com). Se mide en una prueba aislada antes de decidir.

## 4. Arquitecturas

| Arquitectura | Dónde | Ensamblar | C | Rust |
|---|---|---|---|---|
| AsturIA v1 | Motor educativo | **Sí** | No existe compilador | No |
| RV32I | Motor educativo | **Sí**, y lee ELF | No en la página | No en la página |
| x86 de 32 bits | Linux en v86 | Con TinyCC, sin probar | **Sí** | No |

## 5. Compilación real

- **C para Linux:** TinyCC dentro del invitado. Alpine trae también GCC, 163 MB instalado: demasiado.
- **C para el motor:** no hay pieza lista. TinyCC genera RISC-V de 64 bits, no de 32. GCC para RISC-V ocupa 248 MB. Vías: LLVM con destino RISC-V en WebAssembly (decenas de MB) o añadir RV32 a un compilador pequeño. **Hay que investigarlo antes de prometerlo.**
- **Rust:** ninguna vía viable en la página. El usuario **ya puede** compilar en su ordenador para `riscv32i` y abrir el ELF.
- **Binarios:** se lee la cabecera ELF y se muestra formato, bits y arquitectura. Uno de x86 no entra en el motor, y uno de RISC-V no se ejecuta en v86; se explica por qué.

Hasta entonces, el editor sigue diciendo que C y Rust no se compilan.

## 6. Integración con el editor

```mermaid
flowchart LR
  ED[Editor y archivos] --> TC[Toolchain]
  TC --> ASM[silicon-asm] --> ENG[Motor educativo]
  TC --> GUEST[TinyCC en Linux] --> LIN[Linux]
  T1[Pestaña Simulador] <--> CMD[Órdenes] <--> ENG
  T2[Pestaña Linux] <--> VM[MachineEngine] <--> LIN
```

- **Una terminal, dos orígenes.** Cada pestaña dice cuál es. El motor y Linux no comparten estado, archivos ni eventos.
- **Consola del simulador:** cada orden llama a un método que ya existe en la sesión. Primeras: `ayuda`, `cargar`, `ensamblar`, `ejecutar`, `paso`, `ciclo`, `pausa`, `reiniciar`, `registros`, `memoria`, `cache`, `eventos` y `punto`. **`memoria` solo lee**: el motor no ofrece escritura desde fuera. Modificarla pide un cambio del motor con su propia decisión.
- **Contratos:** `MachineEngine` y `Toolchain`, ya definidos. Solo su adaptador nombra a v86. Un motor falso pasa la misma batería de pruebas.
- **Errores del compilador:** mismo formato que los del ensamblador, así que «ir al error» sirve para los dos.
- **Archivos hacia Linux:** copia explícita, nunca automática. Vía prevista, 9p; sin probar.
- **Panel nuevo** «Terminal» en los espacios actuales. El espacio «Linux» solo aparece cuando haya contenido.

## 7. Puente con el simulador

Código → compilación → binario → instrucciones → ejecución → registros → memoria → caché → hardware.

| Tramo | Ensamblador | C en RV32I | C en Linux x86 |
|---|---|---|---|
| Línea → instrucción | **Hoy** | Con información de depuración, cuando haya compilador | Solo el desensamblado |
| Instrucción → registros y memoria | **Hoy** | Igual que el ensamblador | No: v86 no da paso a paso |
| Memoria → caché → placa | **Hoy** | Igual | **Imposible:** v86 no simula cachés |

La trazabilidad completa solo cabe en el motor educativo. En Linux se observa lo que cuenta el propio sistema (procesos, llamadas, interrupciones), medido en `datos/linux-observabilidad.txt`. **Observación real** y **modelo educativo** irán en vistas distintas y rotuladas.

## 8. Recursos y límites

| Recurso | Límite propuesto |
|---|---|
| Memoria del invitado | 128 MiB por defecto; 256 como máximo; una máquina a la vez |
| Procesador | Un worker; pausa a los 5 minutos sin uso o al ocultar la página |
| Descarga | Unos 13 MB; 16 con el compilador de C, **solo al pulsar «Encender»** y diciendo el tamaño |
| Almacenamiento | Ninguno al principio. Después, un estado de hasta 64 MB, con permiso |
| Texto guardado | 5.000 líneas, configurable |

## 9. Riesgos y licencias

| Riesgo | Respuesta |
|---|---|
| **Distribuir Linux obliga a dar las fuentes exactas** de núcleo, BusyBox y TinyCC (LGPL) | Imagen propia con Buildroot, que genera el inventario legal. Necesita Linux para compilarse: serviría GitHub Actions, con tu autorización |
| BIOS LGPL-3.0 | Archivo sustituible, textos y fuentes |
| Memoria en móviles | Prueba real antes de ofrecerlo; si no cabe, se dice |
| Relajar la política de seguridad de toda la página | Probar primero sin cambiarla; si hace falta, página aparte |
| En Pages, Linux compartiría origen con los proyectos guardados | v86 corre en un worker, sin red ni acceso a ellos |
| Confundir los dos motores | Origen obligatorio en cada dato, por tipo |
| v86 cambia por dentro | Solo API pública y versión fijada |

`asturia.es`: rutas relativas, sin dominio en el código. Si permite cabeceras, allí se podría reconsiderar QEMU.

## 10. Primer incremento recomendado (T1)

**Terminal con Linux real, solo en local** hasta tener la imagen con sus fuentes.

Entra: panel «Terminal» con xterm.js, una pestaña de Linux, encender, pausar, apagar, escribir, copiar, pegar, señales, redimensionar, y los contratos con un motor falso. No entra: persistencia, compilar, compartir archivos ni consola del simulador.

| Se acepta cuando | Prueba |
|---|---|
| Es Linux | `uname`, una suma calculada por el invitado y un archivo creado y leído |
| Es interactiva | `vi` guarda un texto; Ctrl+C corta un bucle; el tamaño llega al invitado |
| Está aislada | La huella y el programa del motor no cambian; ninguna petición a otro origen |
| Tiene límites | Apagar libera el worker; un bucle infinito no bloquea la página |
| Es segura | Secuencias hostiles no abren enlaces ni tocan el portapapeles |
| Es sustituible | v86 y el motor falso pasan la misma batería |
| Es accesible | Teclado con salida del foco, axe y 320 px |
| No pesa | Sin abrirla, la descarga inicial no cambia |

## 11. Fases

| Fase | Contenido | Depende de |
|---|---|---|
| T0 | Pérdida de datos cerrada: historial, papelera y recuperación | — |
| T1 | Terminal con Linux, en local | T0 |
| T2 | Imagen propia, fuentes y publicación | T1, tu autorización |
| T3 | Consola del simulador y pestañas | T1 |
| T4 | C en Linux: compilar, errores en el editor y ejecutar | T2 |
| T5 | Persistencia y copia de archivos | T2 |
| T6 | Laboratorio de SO: procesos, llamadas, planificación, memoria | T5 |
| T7 | Investigación: C para RV32I y Linux en RISC-V, con cifras | T3 |
| T8 | Depuración de C con trazabilidad completa | T7, si resulta viable |

## Fuentes
[Límites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [xterm.js 6.0.0](https://unpkg.com/@xterm/xterm@6.0.0/README.md) · [QEMU para WebAssembly, v4](https://patchew.org/QEMU/cover.1769407033.git.ktokunaga.mail@gmail.com) · [qemu-wasm](https://github.com/ktock/qemu-wasm). Las demás, en [[COMPARATIVA_PROYECTOS]].
