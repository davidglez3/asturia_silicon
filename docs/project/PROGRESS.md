# Progreso

**Fase actual:** 5 completada, pendiente de la aprobación del usuario. Siguiente: fase 6, MVP publicable.

## 2026-12-24
- Hecho: auditoría, 14 agentes, configuración local, propuesta de arquitectura, borrador de ISA, decisiones y roadmap.

### Fase 1: núcleo Rust
- Implementado `silicon-core`, sin dependencias externas.
- La revisión independiente encontró un incumplimiento de la ISA (datos activos en un `STORE` inválido) y breakpoints que `run` podía omitir. Corregidos y cubiertos con pruebas.
- Doce errores introducidos a propósito en copias temporales; la suite los detecta todos.
- El usuario autoriza continuar hasta completar la fase 5.

**Pendiente de fases posteriores**
- `state_hash` no incluye el programa que restaura `reset` (documentado).
- El contrato de componentes con puertos y validación de topologías se aplaza hasta que exista más de una topología (fase 8). En la fase 3 solo se fijan los identificadores.

### Fases 2 a 5: ensamblador, WASM, interfaz y 3D
- Ensamblador, desensamblador y diez ejemplos comprobados en nativo y en WASM.
- Worker con protocolo versionado, interfaz accesible, esquema 2D y placa 3D.
- La revisión independiente no encontró hallazgos bloqueantes ni críticos, pero declaró no aptas las fases 4 y 5. Se corrigieron sus 17 hallazgos; los más graves tienen prueba propia. No se ha hecho una segunda revisión independiente.
- Las revisiones usaron un agente general Opus con el contrato de `silicon-reviewer`, porque la sesión no se abrió en este directorio. El resto lo hizo la sesión principal, sin delegar.

**Pendiente**
- Probar en móviles reales, Firefox, Safari y con lectores de pantalla.

## Decisiones pendientes del usuario
1. Crear el repositorio en GitHub y decidir su visibilidad y licencia.
2. Resolver el dominio `asturi.es`. Bloquea la publicación en `sim.asturi.es`.
