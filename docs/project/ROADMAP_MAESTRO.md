---
title: Hoja de ruta maestra
fecha: 2026-12-25
tags: [plan, roadmap]
---

# Hoja de ruta maestra

Respuesta a la tarea obligatoria (§32) de [[PROMPT_MAESTRO_DEFINITIVO]]. Fija el orden de trabajo. El detalle anterior sigue en [[PLAN_INTEGRACION]] y las decisiones en [[DECISIONS]].

## 1. Estado del repositorio

- Rama `checkpoint/entregable-01-integral` en `9e4ca84`, solo local. En GitHub solo está `main`, en `b9975f0`: sin editor, sin eventos v2 y sin espacios de trabajo.
- **Sin commit:** espacios de trabajo, revisión de eventos y este documento.
- Pruebas el 2026-12-25: Rust 128, web 243, Chrome 94. Todas superadas.
- **Nada está aceptado por el usuario.** La placa 3D sigue sin aprobación visual.

## 2. Clasificación de requisitos

**I** implementado · **P** parcial · **Pl** planificado · **N** no implementado · **Inv** requiere investigación · **ADR** requiere una decisión de arquitectura.

### Motor y hardware (§1, §2)

| Requisito | Clase | Qué hay y qué falta |
|---|---|---|
| Electrónica digital | P | Nueve circuitos de puertas y cuatro celdas CMOS, fijos. Faltan circuitos propios y varios de la lista. No están unidos a la CPU |
| Multiciclo, pipeline, forwarding y esperas | I | En V1 y RV32I |
| Monociclo | N | |
| Predicción de saltos | N | Siempre se sigue por la instrucción siguiente |
| Interrupciones | P | Temporizador y consola |
| Excepciones, privilegios y CSR | ADR | Un fallo detiene la máquina |
| Multiplicación y división | N | Extensión M |
| Latencias por operación y número de etapas | N | |
| Varios núcleos o hilos, y coherencia | ADR | Un procesador y un solo maestro de bus |
| Frecuencia que afecte al resultado | ADR | El motor cuenta ciclos, no segundos |
| Tamaño de RAM y esperas | I | Tres tamaños, hasta 1 MiB |
| Módulos, canales, bancos e *interleaving* | N | Los módulos de la placa son dibujo |
| ROM, flash, regiones y permisos | ADR | Mapa de memoria fijo |
| Memoria dispersa | ADR | Innecesaria con 1 MiB; imprescindible si crece |
| Caché configurable | P | L1 de instrucciones y de datos, fija y de correspondencia directa. Solo se activa o no |
| L2, L3, asociatividad, reemplazo y *write-back* | ADR | |
| Buses configurables | N | Uno compartido; Memory tiene prioridad sobre Fetch |
| Consola, temporizador y pantalla | I | Sin poder añadirlos ni quitarlos por separado |
| DMA, GPIO, red, ratón y almacenamiento | N | DMA aplazado en ADR-010 |
| Placa modular | N | Una disposición, fija |
| Modelo declarativo, validador, biblioteca y capacidades | ADR | La configuración son cinco valores (`MachineConfig`) |

### Eventos, depuración y comparación (§3 a §7)

| Requisito | Clase | Qué hay y qué falta |
|---|---|---|
| Contrato de eventos tipado | I | [[EVENTS]]. Sin aceptar |
| Niveles de traza | P | Tres de cinco: apagada, totales y completa |
| Inspector universal | P | Lista de eventos y componente elegido. Falta seleccionar un evento y ver causa y consecuencias |
| De código a hardware | P | La línea en curso se ilumina en el editor y el esquema. Falta el recorrido completo |
| Historial de un registro o una dirección | N | Los datos existen, dentro de los últimos eventos |
| Retroceder | ADR | Los eventos no bastan ([[REVISION_EVENTOS_V2]]). Volver a un punto ya funciona repitiendo desde el principio |
| Puntos de control y búsquedas | N | |
| Comparador y experimentos | N | El determinismo que necesitan está probado |
| Averías | N | Los fallos de memoria e instrucción ya existen |

### Programación y sistemas (§8 a §11)

| Requisito | Clase | Qué hay y qué falta |
|---|---|---|
| Editor de proyectos | P | Faltan historial, papelera, comparar archivos, varios proyectos y una auditoría de seguridad independiente |
| Compilar C y Rust | Inv | Se editan, no se compilan |
| Terminal | Pl | |
| Linux con v86 | P | Arranca en `poc/v86`, fuera de la aplicación. Distribuir la imagen exige resolver licencias |
| Observar el sistema operativo | Inv | |
| Arranque y firmware | N | |

### Enseñanza (§13, §14, §16 a §19)

| Requisito | Clase | Qué hay y qué falta |
|---|---|---|
| Explicaciones | Pl | ADR-017 las aplaza hasta aceptar los eventos |
| Laboratorios, evaluación y modo profesor | N | |
| Biblioteca de contenido | P | 21 ejemplos con resultado esperado, sin evaluación |
| Asistente | N | Solo hay que dejar sitio en la arquitectura |

### Interfaz y calidad (§12, §15, §20 a §23)

| Requisito | Clase | Qué hay y qué falta |
|---|---|---|
| Motor 3D | P | Placa, chip y arquitectura. **Falta la aprobación visual.** Sin vista explotada ni corte |
| Animaciones derivadas de eventos | I | |
| Espacios de trabajo | P | Seis ([[ESPACIOS]]). Faltan Comparación, Presentación, Personalizado y los que aún no tienen contenido. No se desacoplan paneles |
| Tema claro, paleta de órdenes y buscador global | N | |
| Accesibilidad | P | Teclado y axe. Lectores de pantalla, sin probar |
| Móvil y tableta | P | Adaptado y probado con tamaños emulados. **Ningún dispositivo real** |
| Presupuestos de rendimiento | P | Medido en escritorio; nada en móvil |
| Seguridad | P | Importación validada con archivos hostiles. Falta la auditoría independiente |

### Infraestructura (§24 a §27)

| Requisito | Clase | Qué hay y qué falta |
|---|---|---|
| Retirar Vercel | I | ADR-023. Quedan referencias históricas |
| GitHub Pages | I | Publicado el 2026-12-25: [[INFRAESTRUCTURA]]. Falta probarlo en móviles reales |
| `silicon.asturia.es` | Pl | |

## 3. Contradicciones y huecos

| # | Asunto | Propuesta |
|---|---|---|
| 1 | **Qué se publica.** Se autoriza publicar la migración, pero no cambios funcionales. `main` es antiguo; lo nuevo no está aceptado ni, en parte, en un commit | **Decide el usuario** (sección 7) |
| 2 | **Dominio.** Los documentos dicen `asturi.es` y `sim.asturi.es`; el prompt nuevo, `silicon.asturia.es` | Usar el nuevo y no escribirlo en el código |
| 3 | Pages no permite cabeceras propias, y la política de seguridad va en ellas | Ponerla también en el HTML. `frame-ancestors` y `nosniff` no se pueden así: pérdida declarada |
| 4 | Pages comparte origen con cualquier otra página de la misma cuenta, que podría leer los proyectos guardados | Aceptable para probar; no guardar nada importante |
| 5 | Al pasar a otro dominio, los proyectos guardados no viajan | Exportar antes. Avisar en la página |
| 6 | Un repositorio privado necesita un plan de pago para usar Pages | Retirar Pages antes de cambiar la visibilidad |
| 7 | La infraestructura es la fase 11, pero probar en un móvil real hace falta antes | Adelantarla: no depende de otras fases |
| 8 | Terminal, compiladores, arranque, explicaciones, asistente y biblioteca no tienen fase | Terminal, en la 4; compiladores, tras la 3 como investigación; arranque, en la 7; explicaciones, tras la 4; biblioteca, en la 9; asistente, sin fecha |
| 9 | Identificador de máquina, ejecución y fidelidad en cada evento encarecería una traza que ya supera su presupuesto | Una sola vez, en la cabecera de la ejecución |
| 10 | Núcleos y frecuencia no pueden ser etiquetas | No se ofrecen hasta que el motor los modele |
| 11 | `CONTRATO_EVENTOS.md` repetiría [[EVENTS]] | No crearlo. Los demás documentos de §29, cuando empiece su fase |

## Objetivo prioritario: entorno de desarrollo y sistemas operativos

Pedido por el usuario el 2026-12-25. Auditoría, diseño y fases T0 a T8: [[ENTORNO_DESARROLLO]]. **Sin implementar.** No empieza mientras haya riesgos de pérdida de datos; antes van los pendientes prioritarios:

1. Historial persistente de archivos, y deshacer y rehacer tras recargar.
2. Papelera y recuperación.
3. Copias de seguridad automáticas.
4. Importación transaccional y protección contra sobrescrituras.
5. Recuperación ante fallos.
6. Optimización de la traza completa. **Pendiente** (L4).

Del 1 al 5 hay una implementación (T0), apta en la segunda auditoría y sin aceptar: [[DECISIONS]], ADR-025.

## 4. Fases

Complejidad relativa, sin plazos.

| Fase | Depende de | Complejidad | Estado |
|---|---|---|---|
| 0. Auditoría | — | Baja | Hecha en este documento |
| 1. Consolidación | — | Media | Casi completa. Faltan: aceptar eventos, editor y espacios; auditoría de importaciones; historial y papelera; D-07 |
| 11a. Pages y retirada de Vercel | Decisión 1 | Baja | Publicada. Falta la prueba en móviles reales |
| 2. Modelo de máquina | 1 (D-07) | Alta | **Propuesta como siguiente** |
| 3. Configurador | 2 | Muy alta | Una pieza del motor cada vez: caché, mapa de memoria, periféricos y buses |
| 4. Inspector y trazabilidad | Eventos aceptados | Media | |
| 5. Depuración reversible | 4 | Alta | Copias periódicas y repetición |
| 6. Comparador y experimentos | 2 | Media | |
| 7. Linux observable | Terminal y licencias | Muy alta | |
| 8. Averías | 2, 4 | Media | |
| 9. Laboratorios y profesor | 2, 6 | Alta | |
| 10. Calidad | Aprobación visual y 11a | Muy alta | |
| 11b. Producción | 10 | Media | |

```mermaid
flowchart LR
  F1[1 Consolidación] --> F2[2 Modelo de máquina]
  F1 --> F4[4 Inspector]
  F11a[11a Pages] --> F10[10 Calidad y móvil]
  F2 --> F3[3 Configurador]
  F2 --> F6[6 Comparador]
  F4 --> F5[5 Reversible]
  F2 --> F8[8 Averías]
  F4 --> F8
  F6 --> F9[9 Laboratorios]
  F4 --> E[Explicaciones y terminal]
  E --> F7[7 Linux]
  F10 --> F11b[11b Producción]
```

## 5. Decisiones de arquitectura por escribir

| ADR | Antes de |
|---|---|
| 019 Modelo declarativo de máquina | Fase 2 |
| 020 Motor de caché configurable | Fase 3 |
| 021 Mapa de memoria, regiones y memoria dispersa | Fase 3 |
| 022 Reversibilidad: copias y repetición | Fase 5 |
| 023 Alojamiento sin proveedor | Fase 11a |

Comparador, laboratorios y observación de Linux tendrán la suya al llegar a su fase.

## 6. Siguiente entregable propuesto: modelo de máquina, versión 1

**Sustituido el 2026-12-25 por [[CONFIGURADOR_HARDWARE]]**, que añade la caché configurable a petición del usuario. Se conserva la propuesta original.

**Alcance:** describir, validar y guardar las máquinas que el motor **ya** sabe ejecutar. Ninguna capacidad nueva.

1. ADR-019 y formato JSON versionado: identificador, nombre, arquitectura, procesador, memoria, cachés, periféricos y conexiones.
2. El motor declara sus capacidades. El validador compara contra ellas y no contra una lista escrita aparte.
3. Seis resultados de validación, con explicación y corrección.
4. Biblioteca: plantillas que hoy funcionan, y crear, duplicar, renombrar, borrar, importar, exportar y comparar.
5. Cambio de formato de las configuraciones ya guardadas, sin perderlas.
6. Corregir D-07: no mostrar una configuración que el motor no ha aceptado.

**Se acepta cuando:**
- La misma máquina, antes y después del modelo, da la misma huella con todos los ejemplos.
- Pedir algo no implementado se rechaza y dice por qué.
- Un archivo hostil no entra ni ejecuta nada.
- Exportar e importar devuelve una máquina idéntica.
- Los proyectos y preferencias actuales se conservan.

**No incluye:** cachés configurables, regiones de memoria, varios núcleos ni placa modular. Son la fase 3.

## 7. Decisiones del usuario

1. **Qué se publica en Pages.** Recomendación: autorizar un commit con lo pendiente y publicar esa versión, avisando en la página de que es una vista previa. Publicar `main` no permitiría probar en el móvil ni el editor ni los espacios.
2. Aceptar o no eventos, editor y espacios de trabajo.
3. El presupuesto de la traza completa: mantener el 10 % y optimizar, o admitir el coste actual (18 a 26 %).
4. La placa 3D.
