---
title: Auditoría y plan de integración
fecha: 2026-12-25
tags: [plan, arquitectura, auditoria]
---

# Auditoría y plan de integración

Respuesta a [[PROMPT_MAESTRO]]. **Desde el 2026-12-25 el orden lo fija [[ROADMAP_MAESTRO]].** Arquitectura completa: [[ARQUITECTURA_INTEGRAL]]. Deuda: [[DEUDA_TECNICA]].

## 1. Estado real

- Rama `checkpoint/entregable-01-integral`, sobre `2ae0f34`. Este documento se guarda en el commit siguiente, solo local. En GitHub, `main` sigue en `b9975f0`.
- Los dos checkpoints se conservan.
- La aplicación es un simulador educativo completo (ISA V1 y RV32I, multiciclo y pipeline, cachés, periféricos, puertas y transistores) y, desde hoy, un editor de proyectos.
- Linux y el ordenador completo en 3D siguen siendo pruebas de concepto, fuera de la aplicación.
- **La placa sigue sin aprobación visual del usuario.**

## 2. Matriz: pedido y existente

**I** implementado e integrado · **PoC** en prueba de concepto · **P** parcial · **N** no implementado · **X** no viable con la arquitectura actual · **?** pendiente de investigación.

| Subsistema | Estado | Qué hay y qué falta |
|---|---|---|
| Ordenador 3D | P | Placa y chip integrados. Caja, fuente, disco y monitor: `poc/graphics`. Falta la aprobación visual |
| Electrónica digital | P | Nueve circuitos y cuatro celdas CMOS, fijos. Falta dibujar circuitos propios |
| CPU RISC-V | P | RV32I completo. Faltan M, A, CSR y privilegios |
| Jerarquía de memoria | P | L1 de instrucciones y de datos, fija. Faltan L2, asociatividad, TLB y memoria virtual |
| Buses y periféricos | P | Bus, consola, temporizador, pantalla e interrupciones. Falta DMA |
| Arranque BIOS/UEFI | N | Con el motor propio solo cabe una representación rotulada. v86 arranca con SeaBIOS |
| Contrato de eventos | **I** | Versión 2, con tres niveles: [[EVENTS]] |
| Editor | **I** | Varios archivos, pestañas, búsqueda, sugerencias, errores al escribir, ir a etiqueta. Falta comparar archivos |
| Proyectos y archivos | **I** | Carpetas, autoguardado, recuperación, importar y exportar. Un solo proyecto por navegador; faltan versiones |
| Ensamblador | **I** | V1 y RV32I con sintaxis GNU, y lectura de ELF |
| Compilar C y Rust | N | Se editan, no se compilan. Compilador dentro del navegador: **?** |
| Terminal | N | Contrato en `poc/editor/src/toolchain.ts` |
| Linux | PoC | Alpine de 32 bits en `poc/v86` |
| Linux de 64 bits, Windows 10 y 11 | X | v86 no emula x86-64 |
| Linux sobre el motor educativo | X | Sin privilegios ni MMU, y unos 2 MIPS estimados |
| Laboratorio de SO | N | Lo que Linux cuenta de sí mismo se midió en `linux-observabilidad.txt` |
| Depurador | P | Breakpoints, pasos, registros, memoria y etapas. Faltan variables, puntos de observación y Linux |
| Espacios de trabajo | P | Seis de diez ([[ESPACIOS]]): Ordenador, Electrónica, Procesador, Memoria, Programación y Depuración. Linux, Sistemas Operativos, Laboratorios y Evaluación no se muestran porque aún no tienen contenido |
| Paneles | P | Se eligen y cambian de tamaño en cada espacio. No se pueden arrastrar a otro sitio |
| Prácticas | N | Hay 21 ejemplos con objetivo y resultado, sin comprobación automática |
| Explicaciones | N | Aplazadas (ADR-017) hasta que se apruebe la demostración del contrato |
| Evaluación y progreso | N | |
| Comparadores | N | La misma máquina se puede ejecutar con otra configuración, a mano |
| Experimentos reproducibles | P | El motor es determinista y tiene huella. El proyecto guarda la configuración. Falta el formato del experimento |
| Temas claro y oscuro | P | Solo oscuro |
| Uso sin conexión | P | Nada depende de servicios externos, pero no hay *service worker* |
| Navegadores | P | Chrome probado. Edge y Firefox, solo en las PoC o sin probar. Safari y móviles reales: sin probar |

## 3. PoC integrables directamente
- **Editor:** archivos, almacenamiento, rutas y formato de proyecto. **Hecho en este entregable.** La PoC se conserva.

## 4. PoC que requieren adaptación
- **`poc/v86`:** falta la obligación de publicar fuentes de la imagen, límites de memoria y CPU, apagado seguro y una vista que no la confunda con el motor.
- **`poc/graphics`:** es otra escena. Integrarla exige una sola escena por capas y tu aprobación visual (ADR-015).

## 5. Desde cero
Terminal, laboratorio de SO, prácticas, evaluación, explicaciones, comparadores, tema claro, uso sin conexión y arranque.

## 6. Problemas arquitectónicos
1. ~~Los eventos no decían quién, de dónde ni hacia dónde.~~ Resuelto.
2. ~~El protocolo se escribía a mano en dos lados.~~ Resuelto para los eventos.
3. El motor no admite un sistema operativo (D-05). No se intenta: Linux va aparte.
4. ~~`App.tsx` mezclaba escala visual y disposición.~~ Resuelto en `spaces/spaces.ts`.
5. `app.css` tiene unas 1.900 líneas sin dividir, y un solo tema.
6. La configuración se publica antes de que el motor la acepte (D-07).

## 7. Riesgos técnicos

| Riesgo | Respuesta |
|---|---|
| Traza completa más lenta de lo previsto | Niveles seleccionables; medido en [[EVENTS]] |
| El navegador borra IndexedDB | Exportar. Pedir almacenamiento persistente está pendiente |
| Proyecto importado hostil | Validación cerrada, worker de 10 s y pruebas. Revisión de seguridad independiente hecha el 2026-12-25 |
| Confundir v86 con el motor | Vistas y rótulos separados, sin estado común |
| Licencias de la imagen de Linux | No se distribuye hasta resolverlas |
| Peso de la aplicación | C y Rust se descargan al usarlos; el 3D, aparte |

## 8. Arquitectura final propuesta

```mermaid
flowchart TB
  UI[Espacios de trabajo] --> SES[Sesión del simulador]
  UI --> PRO[Proyecto]
  UI --> VMS[Sesión de Linux]
  PRO -- texto --> SES
  SES --> W1[Worker: motor Rust]
  W1 -- estado y eventos v2 --> SES
  SES --> VIEW[3D, esquemas, depurador]
  SES -. eventos .-> EXP[Explicaciones y evaluación]
  VMS --> W2[Worker: v86]
```

- El proyecto entrega texto. Nunca ejecuta ni conoce el motor por dentro.
- El motor y v86 no comparten estado ni eventos.
- Explicaciones y evaluación solo leen: eventos, estado y huella.

## 9. Roadmap por dependencias

| # | Entregable | Depende de | Estado |
|---|---|---|---|
| 1 | Auditoría y plan | — | Hecho |
| 2 | Contrato de eventos | — | Implementado y revisado ([[REVISION_EVENTOS_V2]]), **sin aceptar**: el coste supera el presupuesto y falta tu visto bueno |
| 3 | Editor y proyectos | — | Implementado, **sin aceptar**: falta tu visto bueno |
| 3b | Editor: historial de versiones, papelera, recuperar borrados tras recargar y comparar archivos | 3 | Hecho y apto en auditoría; sin aceptar por el usuario (ADR-025) |
| 3c | Auditoría de seguridad de importaciones, por alguien que no escribió el código | 3 | Hecha el 2026-12-25; hallazgos en [[CONFIGURADOR_HARDWARE]], sección 15 |
| 4 | Espacios de trabajo y paneles | 3 | Implementado, **sin aceptar**: falta tu visto bueno |
| 5 | Terminal | 4 | Órdenes propias del proyecto y del motor; nunca fingirá ser Linux |
| 6 | Depurador sobre RISC-V | 2, 4 | |
| 7 | Linux | 4, 5 y licencias | |
| 8 | Observabilidad de SO | 7 | |
| 9 | 3D profesional | **Tu aprobación visual** | Bloqueado |
| 10 | Explicaciones | 2 aprobado | Bloqueado |
| 11 | Prácticas | 3, 6 | |
| 12 | Evaluación | 11 | |
| 13 | Comparadores y experimentos | 2, 3 | |

Es tu orden, con un cambio: los espacios de trabajo van antes de la terminal, porque hoy no hay dónde colocarla.

## 10. Complejidad, sin horas

| Entregable | Complejidad | Por qué |
|---|---|---|
| Espacios de trabajo | Media | Reordena la interfaz sin tocar el motor |
| Terminal | Media | Accesibilidad y análisis de órdenes |
| Depurador | Media | Los datos ya existen; faltan vistas y puntos de observación |
| Linux | Alta | Recursos, licencias, persistencia y seguridad |
| Observabilidad de SO | Muy alta | Hay que instrumentar el invitado sin inventar datos |
| 3D profesional | Muy alta | Modelos, licencias, rendimiento y criterio visual |
| Explicaciones | Alta | Cada texto se valida contra eventos |
| Prácticas y evaluación | Alta | Comprobación sin revelar la solución |
| Comparadores | Media | El determinismo ya está garantizado |

## 11. Mejoras adicionales importantes
1. Guardar en IndexedDB la copia para deshacer, con varias versiones del proyecto.
2. Pedir almacenamiento persistente y avisar si el navegador lo niega.
3. Uso sin conexión con *service worker*: requisito para un aula sin red.
4. Tema claro.
5. Probar en Firefox y Edge en cada entregable.

## 12. Criterios de aceptación verificables

| Entregable | Se acepta cuando |
|---|---|
| Eventos | Repetirlos reconstruye el estado; coinciden con un intérprete independiente; ningún nivel cambia la huella; la interfaz no deduce conexiones |
| Historial, papelera y comparación | Un archivo borrado se recupera después de recargar; cada versión dice cuándo se guardó y se puede comparar; el espacio que ocupan tiene límite |
| Auditoría de importaciones | Informe con cada hallazgo resuelto o aceptado por ti, y un archivo hostil de prueba por cada uno |
| Editor y proyectos | Recargar no pierde lo guardado; importar no ejecuta nada; cada límite tiene un archivo hostil; un proyecto exportado vuelve idéntico |
| Espacios de trabajo | Todo lo actual sigue accesible con teclado; la disposición se recupera; axe sin fallos |
| Terminal | Cada orden hace algo real; una orden desconocida da error; no bloquea la página |
| Linux | Arranca y se apaga desde la página, con memoria limitada, y sus licencias están resueltas |
| 3D | Aprobación visual expresa; cada animación procede de un evento |
| Explicaciones | Toda frase con datos cita un evento; una prueba falla si no existe |
| Prácticas | La solución no aparece sin pedirla; dos ejecuciones dan la misma nota |
| Comparadores | Mismo programa y entradas; las cifras salen de contadores del motor |
