# Decisiones

ADR-001 a ADR-011 están **aceptadas** por el usuario (2026-12-24). ADR-012 a ADR-018 están **propuestas**: acompañan a [[ARQUITECTURA_INTEGRAL]]. Se han contrastado con las pruebas de concepto ([[POC_RESULTADOS]]) y esperan la aceptación del usuario.

## ADR-001 — Aislamiento y despliegue independiente
- **Alternativas:** `sim.asturi.es` independiente; `asturi.es/silicon`; integración en el portfolio.
- **Decisión:** repositorio y proyecto Vercel propios; el portfolio solo enlazará al simulador.
- **Consecuencias:** sin código compartido. La identidad visual se replica por diseño, no por dependencia.

## ADR-002 — Tres crates en lugar de ocho
- **Alternativas:** ocho crates de `SPEC.md`; uno solo.
- **Decisión:** `silicon-core`, `silicon-asm` y `silicon-wasm`.
- **Justificación:** separa lo que cambia por motivos distintos sin crear API internas prematuras.
- **Consecuencias:** los límites internos dependen de la visibilidad de módulos y de la revisión.

## ADR-003 — ISA propia de formato único y CPU multiciclo
- **Alternativas:** empezar con RV32I; ISA propia de longitud variable.
- **Decisión:** `ISA_V1.md`.
- **Justificación:** un solo formato se decodifica y se explica con facilidad, y las etapas preparan el pipeline.
- **Consecuencias:** no hay compiladores externos hasta la fase 11. RV32I será otro decodificador, no una ampliación de esta ISA.

## ADR-004 — React, TypeScript y Vite, con Three.js directo
- **Alternativas:** Svelte o Preact; TypeScript sin framework; React Three Fiber.
- **Decisión:** React para los paneles y Three.js imperativo en un módulo aislado.
- **Justificación:** la interfaz tiene muchos paneles con estado, y React facilita el mantenimiento. Un Three.js directo evita que React participe en cada fotograma.
- **Consecuencias:** más descarga que Svelte o Preact. Se medirá frente al objetivo de 10 MB.

## ADR-005 — `wasm-bindgen` con `wasm-pack` como dependencia local
- **Alternativas:** `wasm-bindgen-cli` global; interfaz WASM manual.
- **Decisión:** `wasm-pack` en `devDependencies`, sin instalación global.
- **Consecuencias:** el target `wasm32-unknown-unknown` sí modifica la instalación de `rustup` y necesita autorización en la fase 3.

## ADR-006 — Deltas transferidos, sin `SharedArrayBuffer`
- **Decisión:** mensajes por lotes con buffers transferibles.
- **Justificación:** evita cabeceras COOP/COEP y basta con una actualización por fotograma.
- **Consecuencias:** se revisará solo si las mediciones muestran un cuello de botella.

## ADR-007 — Esquema 2D dentro del MVP
- **Decisión:** vista 2D accesible en la fase 4, antes de la escena 3D.
- **Justificación:** cubre accesibilidad y falta de WebGL, y permite validar los datos antes de invertir en 3D.

## ADR-008 — Estado compacto completo en lugar de deltas
- **Contexto:** `SPEC.md` propone deltas para no serializar todo el estado en cada fotograma.
- **Alternativas:** deltas incrementales; registro de páginas de memoria modificadas.
- **Decisión:** cada actualización lleva el estado sin memoria (152 bytes, y hasta 1.472 más del historial del pipeline), la ventana de memoria visible y los últimos 256 eventos (8 KiB como máximo).
- **Justificación:** el estado es tan pequeño que un delta no ahorra nada, y un mensaje perdido no puede desincronizar la interfaz.
- **Consecuencias:** a alta velocidad se descartan eventos; los saltos en `sequence` lo revelan. Matiza ADR-006, que hablaba de deltas.

## ADR-009 — El pipeline comparte bus y RAM con la CPU multiciclo
- **Alternativas:** memorias separadas de instrucciones y datos (Harvard).
- **Decisión:** un solo bus, con prioridad para Memory.
- **Justificación:** el conflicto estructural es real y visible, y las vistas existentes siguen mostrando la verdad.
- **Consecuencias:** cada `LOAD` o `STORE` cuesta al menos un ciclo de lectura. Las cachés de la fase 8 lo reducirán.

## ADR-010 — Hardware de la fase 8
- **Decisión:** dos cachés pequeñas de correspondencia directa y periféricos en memoria al final del espacio de direcciones. Sin DMA ni otros buses.
- **Alternativas:** caché única; instrucciones propias de entrada y salida; DMA con arbitraje.
- **Justificación:** dos cachés enseñan por qué se separan, ocho líneas caben en pantalla y las direcciones altas se alcanzan con el inmediato de `LOAD` y `STORE`. `SPEC.md` pide aplazar el DMA hasta que haga falta.
- **Consecuencias:** la ISA gana `RTI`, que solo existe durante una interrupción. Los programas de la ISA v1 no cambian.

## ADR-011 — RV32I en los mismos procesadores
- **Decisión:** los dos procesadores trabajan con `Operation`, una descripción común de las instrucciones. RV32I aporta su decodificador, su ejecución y su ensamblador.
- **Alternativas:** otro par de procesadores; traducir RV32I a la ISA v1; un `trait` genérico.
- **Justificación:** una sola implementación de etapas, riesgos, cachés e interrupciones, probada con las dos arquitecturas. Traducir ocultaría lo que se quiere enseñar.
- **Consecuencias:** el bus gana cuatro líneas de habilitación de bytes, que solo se activan en RV32I. Las huellas de estado de la ISA v1 no cambian. `mret` se admite sin CSR para volver de una interrupción (`RV32I.md`).

## ADR-012 — El motor educativo y la máquina virtual son dos motores
- **Alternativas:** ampliar `silicon-core` hasta arrancar Linux; sustituirlo por un emulador.
- **Decisión:** dos motores en workers distintos, sin estado compartido.
- **Justificación:** el motor avanza por microfases y sus fallos son terminales. Linux necesita privilegios, traducción de direcciones, traps recuperables y mucha más velocidad (`AUDITORIA_INTEGRAL.md`, sección 11). Unirlos empeoraría los dos.
- **Consecuencias:** la relación entre un programa de Linux y el hardware dibujado se explica, no se simula, y la interfaz debe decirlo.

## ADR-013 — v86 primero; RISC-V con Linux, después
- **Alternativas:** mini-rv32ima, semu, qemu-wasm, container2wasm.
- **Decisión:** v86 tras una interfaz `VirtualMachine`. Un emulador RISC-V sería otra implementación de la misma interfaz.
- **Justificación:** licencia BSD-2, madurez, pantalla, teclado y disco. RISC-V encaja mejor con lo que se enseña, pero exige más trabajo propio.
- **Comprobado:** `poc/v86` arranca Linux en Chrome y Firefox, también con el servidor apagado.
- **Consecuencias:** x86 de 32 bits; sin Windows moderno. Publicar una imagen obliga a publicar sus fuentes (`LICENCIAS.md`).

## ADR-014 — Evento v2 con instrucción, origen y destino
- **Alternativas:** seguir deduciéndolos en TypeScript; un segundo canal de eventos educativos.
- **Decisión:** ampliar el evento actual y subir el protocolo a la versión 5, con las constantes de TypeScript generadas desde Rust.
- **Justificación:** hoy la página deduce cables a partir del texto desensamblado. Esa deducción ya ha producido un dato falso: conexiones equivocadas en un `STORE` con forwarding, corregidas el 2026-12-24. Explicaciones y animaciones necesitan datos del motor.
- **Consecuencias:** cambia el tamaño del evento y hay que medir su coste. Las huellas de estado no cambian.

## ADR-015 — Geometría por código; GLB solo por excepción
- **Alternativas:** modelos de Blender, bibliotecas CAD, KiCad.
- **Decisión:** mantener la geometría generada. Un GLB entra solo si una pieza no se puede generar con calidad, con Meshopt y licencia registrada.
- **Justificación:** medido con el ordenador completo: 5,4 KB gzip de código frente a 232 KB de GLB comprimido más unos 66 KB de cargadores, y sin ganar tiempo de carga.
- **Consecuencias:** cada pieza cuesta trabajo de modelado en código; a cambio es paramétrica y no arrastra licencias.

## ADR-016 — CodeMirror 6, IndexedDB y proyectos `.astur-silicon`
- **Alternativas:** Monaco; OPFS; ZenFS o LightningFS.
- **Decisión:** conservar CodeMirror, guardar en IndexedDB y exportar un ZIP con manifiesto, leído y escrito con `fflate`.
- **Justificación:** 110 KB frente a 813 KB de descarga y 70 ms frente a 299 ms hasta poder escribir, medidos en `poc/editor`. Monaco no admite móviles y atrapa el tabulador. IndexedDB da transacciones; ZenFS es LGPL.
- **Comprobado:** varios archivos, recarga, exportación y edición de RISC-V, C y Rust, en Chrome y Firefox.
- **Consecuencias:** una dependencia nueva (`fflate`, MIT). OPFS se revisará para discos virtuales.

## ADR-017 — Las explicaciones son datos validados contra los eventos
- **Alternativas:** textos dentro de los componentes; texto generado por un modelo de lenguaje.
- **Decisión:** plantillas en `content/`, comprobadas al compilar.
- **Justificación:** es lo que impide explicar algo que el motor no hizo.
- **Consecuencias:** depende de ADR-014; no se empieza antes.

## ADR-018 — No se reorganiza el repositorio
- **Alternativas:** crear las carpetas de la especificación; un paquete por subsistema.
- **Decisión:** los subsistemas entran en la estructura actual, con reglas de dependencia. `tests/unit/architecture.test.ts` comprueba las que tienen código hoy: escena, motor e interfaz.
- **Justificación:** la especificación pide no mover archivos sin necesidad, y la separación importante ya existe.
- **Consecuencias:** si un subsistema gana un segundo consumidor, se extraerá entonces.
