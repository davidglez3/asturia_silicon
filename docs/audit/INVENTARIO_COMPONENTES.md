---
title: Inventario de componentes
fecha: 2026-12-24
tags: [auditoria, inventario]
---

# Inventario de componentes

Ver [[AUDITORIA_INTEGRAL]] y [[DEUDA_TECNICA]]. Líneas según `wc -l` a las ~15:40; `rendering/` estaba cambiando. **Pruebas**: archivo que lo importa o ejercita; «e2e» = solo navegador (no ejecutado aquí); Rust prueba por la API pública.

## Rust

| Archivo (`crates/…/src`) | Responsabilidad | Líneas | Depende de | Pruebas | Decisión y motivo |
|---|---|---|---|---|---|
| core `machine.rs` | configuración y CPU multiciclo | 417 | computer, access | `machine.rs` | **Conservar**: base didáctica |
| core `pipeline.rs` | 5 etapas, riesgos | 795 | computer, access | `pipeline.rs`, `differential.rs` | **Conservar**; adaptar eventos (identificar instrucción) |
| core `computer.rs` | estado común y trait | 401 | todo el núcleo | indirectas | **Adaptar**: separar traza y depuración |
| core `access.rs` | acceso a memoria, caché, MMIO, interrupción | 316 | bus, devices, cache | `hardware.rs` | **Adaptar**: mezcla 4 responsabilidades |
| core `trace.rs` | eventos y anillo | 147 | | indirectas | **Adaptar** a SPEC §9 |
| core `devices.rs` | periféricos MMIO | 255 | | `hardware.rs` | **Adaptar**: interfaz por dispositivo |
| core `memory/{mod,cache}.rs` | RAM y caché | 64 + 152 | | `hardware.rs` | **Adaptar**: parámetros configurables |
| core `bus/mod.rs` | señales de 4 valores | 190 | | unitarias y `machine.rs` | **Conservar** |
| core `cpu/isa.rs`, `alu.rs`, `exec.rs` | ISA V1, ALU, resultado | 327 + 129 + 138 | | `isa.rs` | **Conservar** |
| core `cpu/rv32.rs` | RV32I | 599 | exec | `rv32.rs` | **Conservar**; no ampliar a sistema sin decidir arquitectura |
| core `cpu/operation.rs` | unión de ISAs | 162 | isa, rv32 | indirectas | **Adaptar** si entra otra extensión |
| core `logic/{mod,circuits}.rs` | puertas | 269 + 184 | bus | `logic.rs` | **Conservar** |
| core `cmos.rs` | transistores RC | 296 | | `cmos.rs` | **Conservar** |
| core `hash.rs` | FNV-1a | 68 | | indirectas | **Conservar** |
| asm `lib.rs`, `cursor.rs` | ensamblador V1 | 437 + 239 | core | `assembler.rs`, `examples.rs` | **Conservar** |
| asm `rv32/{mod,instructions,directives,reader}.rs` | ensamblador GNU | 533 + 536 + 270 + 389 | core, cursor | `rv32.rs` | **Conservar** |
| asm `elf.rs` | ELF32 | 159 | rv32 | `rv32.rs` | **Adaptar**: bases distintas de 0, carga binaria directa |
| wasm `lib.rs`, `encode.rs` | frontera y formato | 292 + 251 | core, asm | `native.rs`, `wasm.test.ts` | **Adaptar**: esquema único de protocolo |
| wasm `lab.rs` | frontera de laboratorios | 152 | core | `native.rs` | **Conservar** |

## Web (`apps/web/src`)

| Archivo | Responsabilidad | Líneas | Depende de | Pruebas | Decisión y motivo |
|---|---|---|---|---|---|
| `workers/engine.ts` | ritmo y publicación | 278 | WASM, protocol | `engine.test.ts` | **Adaptar**: offsets y errores (D-01, D-03) |
| `workers/protocol.ts` | mensajes | 112 | | varias | **Conservar** |
| `workers/simulator.worker.ts` | arranque del worker | 66 | engine | **ninguna unitaria** | **Adaptar** (D-01) |
| `simulator/client.ts` | petición/respuesta | 108 | protocol | `client.test.ts` | **Conservar** |
| `simulator/session.ts` | estado de la aplicación | 481 | client, decode | `session.test.ts` | **Adaptar**: dividir antes de proyectos/VFS |
| `simulator/decode.ts` | decodificación binaria | 409 | protocol | `engine`, `wasm` | **Adaptar**: generar desde esquema |
| `simulator/activity.ts` | eventos → componentes y cables | 154 | decode | `rendering`, `session` | **Sustituir** la inferencia por origen/destino en el evento |
| `simulator/components.ts` | catálogo | 239 | protocol | `rendering.test.ts` | **Adaptar** |
| `simulator/format.ts`, `examples.ts` | textos y ejemplos | 137 + 38 | `examples/` | `session.test.ts` | **Conservar** |
| `app/App.tsx`, `main.tsx` | composición | 144 + 25 | | e2e | **Conservar** |
| `components/Board3D.tsx` | ciclo de vida de la vista | 158 | view, session | e2e | **Conservar** |
| `components/Viewport.tsx` | selector 2D/3D/etapas | 128 | | e2e | **Conservar** |
| `components/Diagram.tsx` | esquema 2D | 211 | activity | e2e | **Conservar**: alternativa accesible |
| `components/TopBar.tsx` | escalas y configuración | 158 | | e2e | **Conservar** (prototipo) |
| `components/{Controls,RegistersPanel,MemoryPanel,EventsPanel,CachePanel,DevicesPanel,PipelineView,Inspector,Hierarchy,ProgramPanel,HelpDialog}.tsx` | paneles | 122, 82, 119, 33, 70, 98, 163, 175, 44, 125, 147 | session | e2e | **Conservar** |
| `editor/{Editor.tsx,breakpoints,language}.ts` | CodeMirror | 117 + 88 + 82 | CodeMirror | e2e | **Adaptar** a varios archivos |
| `lab/{LogicLab,CmosLab}.tsx` | laboratorios | 227 + 272 | session | e2e | **Conservar** |
| `lab/{model,texts}.ts`, `player.tsx`, `Waves.tsx` | datos y ondas | 230, 224, 59, 50 | | `lab.test.ts` (model, texts) | **Conservar** |
| `lab/Cell3D.tsx` | 3D de celda | 76 | structures | e2e | **Conservar** (prototipo) |
| `rendering/stage.ts` | cámara, luz, refinado | 684 | three, labels | e2e | **Conservar**; dividir render y cámara |
| `rendering/view.ts` | interacción y vistas | 359 | stage, board | e2e | **Conservar** (prototipo) |
| `rendering/board.ts` | grafo de escena | 526 | casi todo `rendering` | `rendering.test.ts` | **Adaptar**: separar disposición y celdas |
| `rendering/model.ts` | estado → celdas | 107 | decode | `rendering`, `lab`, `transistor` | **Conservar** |
| `rendering/hardware.ts`, `pcb.ts`, `prints.ts` | placa procedimental | 747, 304, 105 | three | indirecta por `board` | **Conservar**; pasar a datos al haber configuración de hardware |
| `rendering/die.ts`, `architecture.ts` | chip y esquema funcional | 326 + 145 | three | indirecta | **Conservar** |
| `rendering/{assembly,materials,labels,section}.ts` | utilidades | 170, 120, 169, 81 | three | indirecta | **Conservar** |
| `rendering/{transistor,finfet,structures}.ts` | MOSFET y FinFET | 356, 156, 96 | section, stage | `transistor.test.ts` (las dos primeras) | **Conservar** (prototipo) |
| `styles/app.css` | estilos | 1849 | | e2e | **Adaptar**: trocear |

Sin pruebas unitarias: casi todos los `.tsx`, el editor, `stage.ts`, `view.ts` y el worker.

## Dependencias de Cargo

Versiones y licencias de `cargo metadata --locked`.

| Crate | Versión | Licencia | Uso | ¿Justificada? |
|---|---|---|---|---|
| `wasm-bindgen` (+ `-macro`, `-macro-support`, `-shared`) | 0.2.130 | MIT OR Apache-2.0 | frontera JS | sí |
| `serde_json` (solo pruebas) | 1.0.157 | MIT OR Apache-2.0 | `asm/tests/examples.rs`, `wasm/tests/native.rs` | sí |

Transitivas: `bumpalo` 3.20.4, `cfg-if` 1.0.5, `itoa` 1.0.19, `proc-macro2` 1.0.107, `quote` 1.0.47, `rustversion` 1.0.23, `serde`/`serde_core`/`serde_derive` 1.0.230, `syn` 3.0.10 (MIT OR Apache-2.0); `memchr` 2.8.4 (Unlicense OR MIT); `zmij` 1.0.23 (MIT); `unicode-ident` 1.0.27 ((MIT OR Apache-2.0) AND Unicode-3.0).

## Dependencias de npm (directas)

Versión y licencia leídas de `node_modules/<paquete>/package.json`. Las transitivas **no** se han revisado.

| Paquete | Versión | Licencia | Uso | ¿Justificada? |
|---|---|---|---|---|
| `react`, `react-dom` | 19.3.1 | MIT | interfaz | sí |
| `three` | 0.188.0 | MIT | 3D | sí |
| `@codemirror/{commands,language,lint,state,view}` | 6.11.2, 6.13.1, 6.9.8, 6.7.6, 6.44.4 | MIT | editor | sí |
| `@lezer/highlight` | 1.2.5 | MIT | resaltado (`editor/language.ts:2`) | sí |
| `vite` | 8.4.6 | MIT | compilación | sí |
| `@vitejs/plugin-react` | 6.4.0 | MIT | JSX | sí |
| `typescript` | 7.1.2 | Apache-2.0 | tipos | sí |
| `vitest` | 5.1.2 | MIT | pruebas | sí |
| `@playwright/test` | 1.66.1 | Apache-2.0 | e2e | sí |
| `@axe-core/playwright` | 4.14.1 | **MPL-2.0** | accesibilidad e2e | sí; solo desarrollo, no se distribuye |
| `oxlint` | 1.99.0 | MIT | lint | sí |
| `wasm-pack` | 0.15.2 | MIT OR Apache-2.0 | compila el WASM | sí; su instalador arrastra un `tar` avisado (`PROGRESS.md`) |
| `@types/{node,react,react-dom,three}` | 24.19.5, 19.3.4, 19.3.0, 0.188.0 | MIT | tipos | sí |
| `@testing-library/react` | 16.3.3 | MIT | **ningún import en `src` ni `tests`** | **no**: retirar |
| `jsdom` | 31.3.0 | MIT | **ningún entorno `jsdom` configurado ni usado** | **no**: retirar |

`poc/v86` añade `v86` 0.5.494 y binarios SeaBIOS/VGABIOS (`images/`, ignorados por su `.gitignore`); sus licencias no se han auditado aquí.
