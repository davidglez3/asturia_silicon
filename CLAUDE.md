# AsturIA Silicon

Simulador educativo de arquitectura de computadores: núcleo determinista en Rust/WASM y web estática con visualización 3D.

## Normas
- `docs/project/ISOLATION.md` prevalece sobre `docs/project/SPEC.md`. Solo se trabaja dentro de `C:\Proyectos\asturia-silicon`.
- El flujo UNED del `CLAUDE.md` global (PDF, `md_limpio`, `resumidor-uned`) no se aplica aquí.
- Usa solo los agentes de `.claude/agents/` que figuran como vigentes en `docs/project/AGENT_REGISTRY.md`.
- `docs/project/SPEC_INTEGRAL.md` define el alcance actual y su orden por bloques; amplía `SPEC.md` y no anula `ISOLATION.md`.
- Sin autorización expresa: ni commits, ni push, ni despliegues, ni DNS, ni cambios en herramientas globales (incluye `rustup target add`).
- No avances de fase sin aprobación. Estado actual: `docs/project/PROGRESS.md`.

## Reglas de arquitectura
- El núcleo no conoce el DOM, React ni Three.js. La interfaz y la escena nunca modifican su estado directamente.
- Nada de reloj real, aleatoriedad implícita ni orden de iteración no determinista en el núcleo.
- `docs/architecture/ISA_V1.md` es normativa: primero se cambia la especificación y después el código.
- Toda animación procede de un evento del motor.

## Contrato común de los agentes
- Lee solo lo necesario; no leas `SPEC.md` entero, busca la sección.
- No amplíes el alcance ni toques archivos no asignados. Si hace falta, detente e informa.
- Ejecuta las pruebas pertinentes. No afirmes que pasan sin haberlas ejecutado.
- Justifica cada dependencia nueva antes de añadirla.
- Entrega, en menos de 30 líneas: resultado, archivos, comandos con su resultado, riesgos y dudas.
- Tras dos intentos fallidos, escala con el diagnóstico.

## Documentos
- Arquitectura: `docs/architecture/ARCHITECTURE.md` · Decisiones: `docs/project/DECISIONS.md` · Roadmap: `docs/project/ROADMAP.md`
