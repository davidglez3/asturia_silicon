# Registro de agentes

Los contratos completos están en `.claude/agents/`; las normas comunes, en `CLAUDE.md`. El coste es relativo, no monetario.

| Agente | Responsabilidad | Modelo | Coste | Escalado |
|---|---|---|---|---|
| `silicon-orchestrator` | Convertir una fase del roadmap en tareas pequeñas con agente, archivos, dependencias y criterio de aceptación | opus | Alto | Ya usa el modelo superior: plantea la duda al usuario. |
| `silicon-auditor` | Obtener hechos verificables y distinguirlos de las hipótesis | haiku | Bajo | Sonnet si hay que interpretar resultados contradictorios. |
| `silicon-core` | Mantener el núcleo como única fuente de verdad, sin DOM, reloj real ni aleatoriedad implícita | sonnet | Medio | Opus si cambia el modelo temporal o un contrato público. |
| `silicon-cpu` | Implementar ISA_V1 | sonnet | Medio | Opus si la especificación es contradictoria. |
| `silicon-memory-bus` | Garantizar accesos deterministas y detectar contención, falta de driver y accesos inválidos | sonnet | Medio | Opus si cambia el protocolo del bus. |
| `silicon-wasm` | Exponer el núcleo con pocos cruces de frontera, por lotes y sin bloquear la interfaz | sonnet | Medio | Opus si hay que rediseñar el protocolo. |
| `silicon-frontend` | Mostrar el estado recibido del worker sin recalcular ni inventar semántica | sonnet | Medio | Opus solo ante un problema de estado global no resuelto. |
| `silicon-3d` | Representar el estado del motor; toda animación procede de un evento real | sonnet | Medio | Opus si el rendimiento exige rediseñar la escena. |
| `silicon-electronics` | Clasificar cada modelo según las cinco categorías de SPEC | sonnet | Medio | Opus si se discute la validez física de un modelo. |
| `silicon-testing` | Ejecutar las pruebas y comunicar resultados exactos, sin modificar código de producto | haiku | Bajo | Sonnet para diseñar pruebas de propiedades, E2E o diagnosticar fallos. |
| `silicon-performance` | Optimizar solo con mediciones antes y después en condiciones comparables | sonnet | Medio | Opus si exige cambiar la arquitectura. |
| `silicon-documentation` | Documentar lo existente de forma breve, sin duplicar ni especular | haiku | Bajo | Sonnet para textos técnicos complejos. |
| `silicon-reviewer` | Refutar que la fase esté terminada | opus | Alto | Ya usa el modelo superior: plantea la duda al usuario. |
| `silicon-devops` | Automatizar comprobaciones y build | haiku | Bajo | Sonnet para depurar compilaciones Rust/WASM. |

## Funcionamiento

- **Coordinación:** la sesión principal lanza los agentes. `silicon-orchestrator` solo planifica.
- **Modelos:** se usan los alias `haiku`, `sonnet` y `opus` de Claude Code, no versiones fijas.
- **Escalado Haiku → Sonnet → Opus:** tras dos intentos fallidos con diagnóstico, o si la tarea exige una decisión fuera del contrato. Se registra el motivo en `PROGRESS.md`.
- **Paralelismo:** solo con archivos disjuntos. Los worktrees requieren que exista al menos un commit.
- **Agentes globales:** `motor-backend`, `qa-pruebas` y los demás agentes sin prefijo `silicon-` pertenecen a otros proyectos y no se usan aquí.
- **Carga:** estos agentes estarán disponibles al abrir Claude Code en `C:\Proyectos\asturia-silicon`.
