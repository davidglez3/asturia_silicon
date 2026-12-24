# Progreso

**Fase actual:** 1, núcleo Rust. Fase 0 aprobada el 2026-12-24.

## 2026-12-24
- Hecho: auditoría, 14 agentes, configuración local, propuesta de arquitectura, borrador de ISA, decisiones y roadmap.
- Sin commits, remoto, dependencias instaladas ni despliegues.

### Fase 1: núcleo Rust
- Implementado `silicon-core`, sin dependencias externas.
- La revisión independiente encontró un incumplimiento de la ISA (datos activos en un `STORE` inválido) y breakpoints que `run` podía omitir. Corregidos y cubiertos con pruebas.
- Doce errores introducidos a propósito en copias temporales; la suite los detecta todos.
- El usuario autoriza continuar hasta completar la fase 5.

**Pendiente de fases posteriores**
- `state_hash` no incluye el programa que restaura `reset` (documentado).
- El contrato de componentes con puertos y validación de topologías se aplaza hasta que exista más de una topología (fase 8). En la fase 3 solo se fijan los identificadores.

## Decisiones pendientes del usuario
1. Crear el repositorio en GitHub y decidir su visibilidad y licencia.
2. Resolver el dominio `asturi.es`. Bloquea la publicación en `sim.asturi.es`.
