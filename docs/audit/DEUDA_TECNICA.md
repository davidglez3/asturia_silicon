---
title: Deuda técnica
fecha: 2026-12-24
tags: [auditoria, deuda]
---

# Deuda técnica

Ver [[AUDITORIA_INTEGRAL]] e [[INVENTARIO_COMPONENTES]]. Gravedad respecto al alcance de `SPEC_INTEGRAL.md`. Rutas: `core` = `crates/silicon-core/src`, `web` = `apps/web/src`.

## Alta

| Id | Problema | Dónde | Propuesta |
|---|---|---|---|
| D-05 | El modelo de ejecución no admite un SO: fallos terminales, `ECALL` detiene, sin privilegios ni CSR, RAM ≤ 1 MiB, mapa fijo | `core/machine.rs:16,90`; `core/cpu/operation.rs:115`; `core/access.rs:82,264` | ADR antes de la fase 5: motor didáctico separado del motor de sistema |
| D-06 | Eventos sin instrucción, origen/destino, `RegisterRead`, `BranchTaken` ni `PeripheralRead`; 3 valores por evento | `core/trace.rs:14,96`; `crates/silicon-wasm/src/encode.rs:182-240` | Diseñar evento v2 (id de instrucción, componentes) y protocolo v5 antes de explicaciones y animaciones |
| D-02 | El rediseño (≈1.700 líneas modificadas y ~3.000 nuevas) sigue sin commit, mientras varias sesiones escriben en el mismo árbol | `git status` | Pedir autorización para un commit en rama; hasta entonces, repartir archivos |
| D-03 | Protocolo binario definido a mano en dos lados: offsets y códigos mágicos | `encode.rs:35,108`; `web/workers/engine.ts:26-33`; `web/simulator/decode.ts:85,111,210` | Fuente única (tabla en Rust que genere las constantes TS) y prueba de ida y vuelta por tipo de evento |
| D-04 | La interfaz deduce semántica que el motor no emite: cables a partir del **texto desensamblado** con regex y opcodes duplicados en TS | `web/simulator/activity.ts:103-120,130,133` | Que el evento lleve operandos, origen y destino; eliminar regex e `isLoad`. El caso que daba conexiones falsas en un `STORE` con forwarding está corregido y probado (2026-12-24) |

## Media

| Id | Problema | Dónde | Propuesta |
|---|---|---|---|
| D-01 | El worker trata todo `RangeError` como fatal, pero `Engine` los usa para validar; una orden inválida dejaría el simulador «caído». **Deducido leyendo el código, no reproducido**; la UI actual solo envía valores válidos | `web/workers/simulator.worker.ts:32,54`; `web/workers/engine.ts:68-76,133` | Usar `Error` propio para validación; prueba del worker. Latente: subir a alta si se importan configuraciones |
| D-07 | `setConfig` guarda la configuración antes de que el motor la acepte y `command` absorbe el error; UI y máquina pueden divergir (*hipótesis*) | `web/simulator/session.ts:266-275,404` | Confirmar antes de publicar el estado |
| D-08 | Añadir una ISA o extensión obliga a tocar enum, despachos `isa != V1` dispersos y dos procesadores | `core/cpu/operation.rs:49`; `core/computer.rs:154`; `core/access.rs:290` | Capacidades por ISA tras un trait |
| D-09 | Periféricos monolíticos, sin registro de dispositivos ni rangos validados; el contrato de `ARCHITECTURE.md` no existe | `core/devices.rs:49` | Trait de dispositivo y mapa de memoria antes de nuevos periféricos |
| D-10 | Ciclo de instrucción implementado dos veces (multiciclo y pipeline); mitigado por pruebas diferenciales | `core/machine.rs:220-330`; `core/pipeline.rs:405-600` | Mantener; no crear un tercero sin extraer semántica común |
| D-11 | Geometría acoplada a tamaños del motor: 8 rótulos de registro, 8 líneas de caché, 64 palabras de RAM | `web/rendering/view.ts:258`; `rendering/model.ts:22,56,63` | Derivar del estado |
| D-12 | Disposición física codificada en constantes repartidas; no soporta «configurar hardware» | `web/rendering/board.ts:91-130`; `rendering/hardware.ts:24-32` | Descripción declarativa de placa |
| D-13 | Rendimiento: velocidad máxima un 43 % menor que en la medición anterior, sin analizar | `docs/performance/BENCHMARKS.md` | Perfilar; permitir desactivar la traza en ejecución |
| D-14 | Regresión de arranque del rediseño: placa visible 142 → 737 ms, tarea más larga 242 ms | `docs/visual/ROADMAP_VISUAL.md`, «Mediciones» | Dividir construcción y compilación de shaders |
| D-15 | Revisión técnica del rediseño «no apta», corregida sin segunda revisión | `docs/visual/ROADMAP_VISUAL.md` | Revisión independiente antes del commit |
| D-16 | Archivos grandes sin pruebas unitarias (`stage.ts` 684, `app.css` 1849, `view.ts`) | `web/rendering/stage.ts`; `web/styles/app.css` | Dividir al tocarlos |

## Baja

| Id | Problema | Dónde | Propuesta |
|---|---|---|---|
| D-17 | `silicon-wasm` no hereda los lints del workspace (`unsafe_code`, coma flotante) | `crates/silicon-wasm/Cargo.toml` | Documentar la excepción o heredar |
| D-18 | Dependencias sin uso: `@testing-library/react`, `jsdom` | `apps/web/package.json` | Retirar con autorización |
| D-19 | Toolchain Rust sin fijar; instalación por `curl \| sh` | `.github/workflows/ci.yml`; `scripts/vercel-install.sh` | `rust-toolchain.toml` |
| D-20 | Consola: caracteres no Latin-1 pasan a `?`, se truncan a 256 y el exceso de 1024 se pierde en silencio | `web/workers/engine.ts:86-89`; `core/devices.rs:16` | Avisar en la UI |
| D-21 | Sin auditoría de vulnerabilidades ni de licencias en CI | `ci.yml` | Añadir `cargo deny`/equivalente (dependencia a justificar) |
| D-22 | Documentación desfasada o contradictoria (fase 6, contrato de componentes, presentación sin sombras) | `docs/project/PROGRESS.md`; `docs/architecture/ARCHITECTURE.md:58,74` | Actualizar (sesión propietaria de `docs/`) |
| D-23 | 25 agentes nuevos más 14 históricos en `.claude/agents/` | `docs/project/AGENT_REGISTRY.md` | Archivar los históricos |

## Búsquedas sin hallazgos
`unsafe` está prohibido en el workspace. Buscar `f32`, `f64`, `HashSet`, `SystemTime` e `Instant` en `crates/*/src` no dio usos (`HashMap` solo en el ensamblador). No hay marcadores `TODO` ni `FIXME` en `crates/*/src` ni en `apps/web/src`.
