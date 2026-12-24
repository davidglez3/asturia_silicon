---
title: Auditoría integral
fecha: 2026-12-24
commit: b9975f0 (+ rediseño sin commit)
tags: [auditoria, fase-0]
---

# Auditoría integral

Documentos hermanos: [[INVENTARIO_COMPONENTES]] · [[DEUDA_TECNICA]] · [[INITIAL_AUDIT]] (fase 0 original, ya desfasada).

> [!warning] Árbol en movimiento
> Otra sesión modificaba `apps/web/src/rendering/`, pruebas e2e y `docs/` durante la auditoría (`view.ts` cambió a las 15:42; apareció `poc/v86/`). Los números de línea de `rendering/` pueden desplazarse y los resultados web describen el árbol a las ~15:41.

## 1. Comprobaciones ejecutadas

| Comando | Resultado |
|---|---|
| `cargo test --locked --workspace` | 113 superadas, 0 fallidas |
| `cargo clippy --locked --workspace --all-targets -- -D warnings` | termina sin errores |
| `cargo fmt --check` | código 0 |
| `npx tsc --noEmit` | código 0 |
| `npx vitest run` | 7 archivos, 156 pruebas superadas |
| `npx oxlint --deny-warnings src tests` | sin salida |

No ejecutados: `vite build`, Playwright, `npm audit`, estado remoto de GitHub Actions (`gh` no está instalado), benchmarks.

## 2. Estructura y workspace

| Ruta | Contenido |
|---|---|
| `crates/silicon-core` | máquina, bus, memoria, periféricos, puertas, CMOS; **sin dependencias** |
| `crates/silicon-asm` | ensambladores V1 y RV32I, lector ELF; depende de `core` |
| `crates/silicon-wasm` | frontera `wasm-bindgen`; depende de `core` y `asm` |
| `apps/web` | React 19, Vite 8, TypeScript 7, Three.js 0.188, CodeMirror 6 |
| `examples` | 14 programas V1 y 6 RV32I, con `index.json` |
| `poc/v86` | prueba de concepto **nueva, sin seguimiento**, de otra sesión (no auditada) |
| `docs` | arquitectura, proyecto, rendimiento, pruebas, despliegue, visual |

`Cargo.toml`: resolver 3, edición 2024, `unsafe_code = "forbid"`, `float_arithmetic = "deny"`, release con `lto`, `codegen-units = 1`, `panic = "abort"`. `silicon-wasm` no hereda `[lints.workspace]` (`crates/silicon-wasm/Cargo.toml`), así que no prohíbe `unsafe` ni coma flotante.

Git: `origin` = `github.com/davidglez3/asturia_silicon`; 23 archivos modificados (+1758/−627) y módulos nuevos sin seguimiento (rediseño, `Cell3D.tsx`, 25 agentes, `SPEC_INTEGRAL.md`, `docs/visual/`).

## 3. Motor (`silicon-core`)

- Dos modelos tras el trait `Computer` (`computer.rs:178`): `Machine` multiciclo (`machine.rs`) y `Pipeline` de 5 etapas con o sin forwarding (`pipeline.rs`). Comparten estado (`Common`, `computer.rs:20`) y acceso a memoria (`access.rs`).
- Avance por microfase `Drive → Settle → Latch`; no hay ruta rápida (`computer.rs`, `step_phase` y `run`).
- Determinista: sin reloj, aleatoriedad ni hilos; `state_hash` FNV-1a, contrastado nativo↔WASM (`apps/web/tests/unit/wasm.test.ts`).
- RAM plana desde la dirección 0, máximo **1 MiB** (`machine.rs:16`); accesos internos solo de palabra (`memory/mod.rs`), los de byte/media van por las líneas del bus.
- Bus de cuatro valores (`0/1/Z/X`), un maestro, RAM y periféricos (`bus/mod.rs`).

### ISA

| ISA | Estado |
|---|---|
| V1 | 8 registros, flags Z N C V, formato único (`cpu/isa.rs`, norma `ISA_V1.md`) |
| RV32I | base completa + `FENCE`, `ECALL`, `EBREAK`, `MRET` (`cpu/rv32.rs:386-480`); `ECALL`/`EBREAK` detienen la máquina (`cpu/operation.rs:115`) |

Ambas se reducen a `Operation` (`cpu/operation.rs:49`), un enum cerrado: añadir una ISA o extensión toca `operation.rs`, `access.rs` y los dos procesadores.

### Cachés, periféricos e interrupciones

- Una caché de instrucciones y otra de datos opcionales: 8 líneas × 4 palabras, correspondencia directa, escritura directa; tamaño fijo (`memory/cache.rs:6-8`).
- Periféricos (`devices.rs`): consola serie propia (10 ciclos por carácter, colas de 1024), temporizador, controlador con 2 fuentes y un vector, pantalla 16×16. MMIO en `0xFFFFFF00` y `0xFFFFF800`.
- Interrupciones: un nivel, retorno guardado en estado oculto (`access.rs`, `next_instruction`); `RTI`/`MRET` solo es legal dentro de una (`access.rs:264`). Sin DMA (ADR-010).

### Puertas y transistores

Simuladores aparte, **no conectados con la CPU**: 9 circuitos con retardos por puerta y límite de estabilización 200 (`logic/mod.rs:128`, `logic/circuits.rs`); 4 celdas CMOS (inversor, NAND, NOR, SRAM) con modelo RC entero (`cmos.rs:70`). El 3D de transistor solo cubre el inversor (`docs/visual/ROADMAP_VISUAL.md`, «Pendiente conocido»).

## 4. Ensamblador y cargador

- V1 en `silicon-asm/src/lib.rs`; RV32I con sintaxis GNU en `src/rv32/`. Diagnósticos con línea y columna en español. `HashMap` solo para búsquedas; no se observó iteración sobre ellos.
- ELF (`elf.rs`): ELF32 LE RISC-V ejecutable; rechaza comprimidas y coma flotante; carga segmentos `PT_LOAD` por `p_vaddr` en un bloque desde 0 y rechaza direcciones sobre 1 MiB (`elf.rs:44-88`). Un ELF enlazado en `0x80000000` no carga.
- La web no ejecuta el ELF directamente: lo convierte a texto (`listing`, `elf.rs:107`) y lo vuelve a ensamblar (`session.ts`, `openFile`).

## 5. Frontera WASM y worker

- API: `Simulator` (7 argumentos posicionales, `silicon-wasm/src/lib.rs:143`), `assemble`, `disassemble`, `listExecutable`, `LogicLab`, `CmosLab`.
- Formato numérico, protocolo v4: estado 65 palabras, evento 8 palabras, 26 tipos (`encode.rs:14,35,182-227`). Se decodifica a mano en TypeScript (`simulator/decode.ts`).
- `Engine` (`workers/engine.ts`) corre en el worker: ráfagas de ≤8 ms, publicación cada ≥16 ms (salvo pasos), transfiere `state`, `events` y memoria; sin `SharedArrayBuffer`. Envía siempre hasta 256 eventos, cachés, pantalla y consola.
- El historial de eventos está activo también a velocidad máxima (capacidad 256 fijada al crear la máquina, `engine.ts:16`).

## 6. Frontend

- `Session` (`simulator/session.ts`) es el almacén único (`useSyncExternalStore`); persiste en `localStorage` un programa por ISA.
- Vistas: esquema 2D (`Diagram.tsx`), 3D, «Etapas», paneles de registros, memoria, eventos, periféricos y caché; laboratorios cargados bajo demanda.
- Editor CodeMirror: **un solo documento**; no hay proyectos ni sistema de archivos.
- Accesibilidad: narración textual, atajos, reserva 2D sin WebGL; pruebas con axe (no ejecutadas aquí).

## 7. Three.js, renderizadores y recursos

- `rendering/stage.ts`: base común (cámara, luz, refinado acumulativo, pérdida de contexto); `BoardView` (`view.ts`) para placa, chip y arquitectura; `StructureView` (`structures.ts`) para MOSFET y FinFET.
- Todo es geometría y texturas de canvas **generadas por código**: no se cargan modelos ni imágenes externos (único recurso estático: `public/icon.svg`).
- Dibuja bajo demanda; `dispose` explícito en `Stage`, `Board` (`board.ts:340`) y estructuras.
- La escena consume `Snapshot`; no escribe en el motor. Parte de la animación se **infiere** en TypeScript (ver [[DEUDA_TECNICA]] D-04).

### Estado de los prototipos

Sin commit, integrados en la aplicación (no son maquetas sueltas). Según `PROGRESS.md` y `ROADMAP_VISUAL.md`: iteración 2 pendiente de validación del usuario; revisión técnica «no apta» corregida sin segunda revisión; placa visible en 737 ms frente a 142 ms publicados. **Conservar**.

## 8. Las once fases

Según `ROADMAP.md`/`PROGRESS.md` y contrastado con la existencia de código y pruebas:

| Fase | Estado | Reserva |
|---|---|---|
| 0 Especificación | hecha | |
| 1 Núcleo | hecha, probada | |
| 2 Ensamblador | hecha, probada | |
| 3 WASM | hecha, probada | |
| 4 Interfaz | hecha | sin móviles, Firefox, Safari ni lector de pantalla |
| 5 3D | hecha, rediseñándose | rediseño sin validar |
| 6 MVP | **parcial** | `PROGRESS.md` la titula «en curso»: falta el despliegue |
| 7 Pipeline | hecha, probada | |
| 8 Hardware | hecha, probada | sin DMA |
| 9 Lógica | hecha, probada | |
| 10 Transistores | hecha, probada | modelo aproximado |
| 11 RV32I | hecha, probada | sin `riscv-tests` oficiales (necesitan CSR) |

`PROGRESS.md` («las once fases están completas») y la sección «Fase 6: en curso» del mismo archivo se contradicen.

## 9. Pruebas, CI y producción

- Rust: unitarias, diferenciales (intérprete independiente y pipeline↔multiciclo, `tests/differential.rs:266,342`), nativas de la frontera.
- Web: 156 unitarias; 46 declaraciones `test(` en e2e (`PROGRESS.md` indica 65 ejecuciones; no verificado).
- `.github/workflows/ci.yml`: trabajos `rust`, `web` (incluye e2e) y `vercel-build` en Amazon Linux; acciones fijadas por SHA, permisos de solo lectura. Toolchain `stable` sin fijar; sin auditoría de dependencias ni licencias.
- Producción: `vercel.json` (CSP estricta, caché inmutable); las e2e usan esas cabeceras (`vite.config.ts`). `scripts/vercel-install.sh` instala Rust con `curl | sh`. **No desplegado**.
- `dist/` existente (15:38, generado por otra sesión; no por esta auditoría): `index` 631 KB (200 KB gzip), `stage` 637 KB (159 KB), WASM 287 KB (111 KB).

## 10. Documentación

Buena cobertura normativa (`ISA_V1`, `RV32I`, `PIPELINE`, `HARDWARE`, `LOGIC`, `CMOS`, `WASM_PROTOCOL`, ADR 001-011). Desfases: `ARCHITECTURE.md` describe un «Contrato de componentes» con puertos y validación que no existe en el código (`PROGRESS.md` lo aplaza) y una presentación «sin sombras ni postprocesado» que el rediseño ya no cumple; `INITIAL_AUDIT.md` es anterior a todo el código. `docs/research/` está vacío.

## 11. Capacidad para representar sistemas completos

**Hoy no puede ejecutar un sistema operativo.** Puede ejecutar programas *bare-metal* RV32I con sondeo o interrupciones propias.

| Necesidad | Estado en el código |
|---|---|
| Extensión M | ausente: `OP` solo admite `funct7` 0 o 0x20 (`cpu/rv32.rs:464`) |
| Extensión A | ausente: no hay opcode AMO (0x2F) en `decode` |
| Zicsr, `CSR*` | ausente: del opcode SYSTEM solo se aceptan tres palabras exactas (`rv32.rs:471-475`) |
| `Zifencei`, `WFI`, `SRET`, `SFENCE.VMA` | ausentes (`rv32.rs:470-477`) |
| Comprimidas (C) | rechazadas (`elf.rs:51`) |
| Modos M/S/U | no existen |
| Traps precisos y excepciones | cualquier fallo es terminal: `Status::Faulted` (`machine.rs:90-99,329`) |
| `ECALL` como llamada al sistema | detiene la máquina (`operation.rs:115`) |
| MMU Sv32, TLB | no existen: la dirección es física |
| CLINT / PLIC | no existen; controlador propio de 2 fuentes (`devices.rs:33`) |
| Vectorización estándar (`mtvec`, `mcause`, `mepc`) | no: vector en MMIO y retorno oculto |
| UART estándar (16550) | no: consola propia |
| Disco / virtio-blk, red, RTC | no existen |
| RAM suficiente | máximo 1 MiB (`machine.rs:16`) |
| Mapa de memoria configurable, ROM, firmware, device tree | no: RAM en 0, programa en 0, sin protocolo de arranque |

Rendimiento medido (no por esta auditoría, `BENCHMARKS.md`): 7,7 M ciclos/s en RV32I multiciclo. *Estimación*: a 3-5 ciclos por instrucción son ~2 MIPS; arrancar un Linux mínimo (cientos de millones de instrucciones, *hipótesis no medida*) llevaría minutos, antes de añadir el coste de MMU y CSR.

**Consecuencia:** separar dos motores. El didáctico actual (microfases, bus, eventos) se conserva; para un SO real, usar un emulador aparte (p. ej. v86, x86, ya en `poc/`) o un núcleo RISC-V de sistema nuevo orientado a instrucciones. Extender `Machine`/`Pipeline` hasta Linux obligaría a rehacer fallos, memoria, interrupciones y rendimiento. Xv6 o un kernel educativo propio sería el objetivo intermedio razonable (necesita M, A, Zicsr, privilegios, Sv32, CLINT, PLIC, UART y disco).

## 12. Eventos: motor actual frente a SPEC §9 (FASE 6)

Evento actual (`trace.rs:96`): `sequence`, `cycle`, `stage`, `phase`, `kind`. Los 26 tipos están en `trace.rs:14`.

| Pedido | Hoy | Campos hoy | Falta |
|---|---|---|---|
| InstructionFetched | sí | `word` | dirección/PC |
| InstructionDecoded | sí | `instruction` | PC |
| RegisterRead | **no** | | todo |
| RegisterWritten | sí | `reg, old, new` | instrucción |
| AluOperation | parcial: `ResultComputed`, `FlagsComputed` | `result` / `flags` | operación y operandos; en multiciclo los saltos no lo emiten (`machine.rs:261-270`) |
| MemoryRead | parcial: `ReadRequested` + `DataDriven` | `address` / `driver, data` | evento de lectura completada con dirección, dato y anchura |
| MemoryWrite | sí: `WriteRequested`, `MemoryWritten` | `address, old, new` | anchura/máscara |
| CacheHit / CacheMiss | sí (+ `LineFilled`) | `address` | línea, índice, etiqueta, desalojo |
| BranchTaken | **no** (se infiere de `PcWritten`/`Flushed`) | | condición, destino, tomado o no |
| PipelineStall | sí: `Stalled` | `cause` | instrucción afectada |
| InterruptRaised | sí: `InterruptRequested`/`Taken`/`Finished` | `source` / `pc, vector` | |
| ExceptionRaised | parcial: `Faulted` (terminal) | `Fault` | PC, causa recuperable |
| PeripheralRead | **no** (solo `DataDriven{driver: Device}`) | `data` | dirección, dispositivo |
| PeripheralWrite | sí: `DeviceWritten`, `CharacterSent` | `address, value` | valor anterior, dispositivo |

| Campo pedido | Estado |
|---|---|
| Identificador, ciclo, timestamp lógico | sí (`sequence`, `cycle` + `phase`) |
| Componente origen / destino | no (se deduce en `activity.ts`) |
| Valores anteriores y nuevos | parcial (registro, flags, memoria, PC) |
| Dirección | parcial |
| Instrucción | **no**: en el pipeline no se puede correlacionar evento e instrucción |
| Estado, metadatos educativos | no |

| Capacidad pedida | Estado |
|---|---|
| Limitar memoria | sí (anillo, máx. 65.536) |
| Pausar e inspeccionar | sí, sobre los últimos 256 |
| Filtrar, agrupar, resumir en el motor | no (la web solo agrega visualmente) |
| Reducir eventos a máxima velocidad | no en caliente |
| Reproducir, exportar | no |

La codificación deja 3 valores por evento (`encode.rs:228`): añadir campos exige protocolo v5.
