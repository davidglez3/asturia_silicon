# Registro de agentes

Los contratos completos están en `.claude/agents/`; las normas comunes, en `CLAUDE.md`. El coste es relativo, no monetario.

## Agentes del simulador integral

Son los que se usan desde el 2026-12-24. La última columna indica a qué agentes anteriores sustituyen; estos se conservan más abajo como histórico y no se lanzan.

| Agente | Responsabilidad | Modelo | Coste | Sustituye a |
|---|---|---|---|---|
| `orchestrator` | Convertir cada bloque del roadmap en tareas con agente, archivos, dependencias y criterio de aceptación; resolver conflictos | opus | Alto | silicon-orchestrator |
| `repo-auditor` | Describir el estado real del repositorio con hechos comprobables y separarlos de las hipótesis | sonnet | Medio | silicon-auditor |
| `github-researcher` | Comprobar en su fuente oficial qué proyectos existen, su licencia, actividad y tamaño | sonnet | Medio | — |
| `graphics-architect` | Mantener la arquitectura gráfica: escena, materiales, luz, niveles de detalle y carga | opus | Alto | visual-architect, threejs-specialist, silicon-3d |
| `hardware-engineer` | Modelar placas y componentes con medidas y conexiones plausibles | sonnet | Medio | hardware-modeler |
| `electronics-reviewer` | Refutar escalas, materiales, circuitos y semiconductores | opus | Alto | silicon-electronics |
| `rust-wasm-engineer` | Mantener el núcleo Rust, la frontera WASM y el worker, deterministas y sin interfaz | sonnet | Medio | silicon-core, silicon-wasm, silicon-memory-bus |
| `cpu-architect` | Definir ISA, pipeline, cachés, interrupciones y eventos, con su especificación | opus | Alto | silicon-cpu |
| `emulation-engineer` | Probar y adaptar máquinas virtuales reales, aisladas del motor educativo | sonnet | Medio | — |
| `filesystem-engineer` | Diseñar el sistema de archivos del proyecto, su persistencia y su importación | sonnet | Medio | — |
| `editor-engineer` | Integrar el editor, los proyectos y los diagnósticos | sonnet | Medio | — |
| `education-designer` | Escribir explicaciones y experimentos ligados a eventos reales | sonnet | Medio | — |
| `frontend-engineer` | Construir la interfaz accesible y adaptable sin recalcular semántica | sonnet | Medio | silicon-frontend, ux-designer |
| `performance-engineer` | Medir antes y después con el mismo equipo y método, con repeticiones y dispersión | sonnet | Medio | silicon-performance |
| `security-engineer` | Revisar aislamiento, archivos importados, dependencias y licencias | opus | Alto | — |
| `qa-engineer` | Ejecutar las pruebas y comunicar su salida exacta; añadir regresiones | haiku | Bajo | silicon-testing, visual-test-engineer |
| `reviewer-independent` | Refutar que una fase esté terminada | opus | Alto | silicon-reviewer, technical-reviewer |
| `documentation-engineer` | Documentar solo lo que existe, en Markdown compatible con Obsidian | haiku | Bajo | silicon-documentation |

### Registro de ejecuciones

| Fecha | Agente | Modelo | Tarea | Resultado |
|---|---|---|---|---|

## Agentes anteriores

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

### Rediseño visual

| Agente | Responsabilidad | Modelo | Coste | Escalado |
|---|---|---|---|---|
| `visual-auditor` | Describir con capturas qué se ve y qué falla, sin suponer | haiku | Bajo | Sonnet si hay que comparar alternativas de diseño. |
| `visual-architect` | Mantener una sola dirección visual en los cinco niveles, basada en hardware real | opus | Alto | Ya usa el modelo superior: plantea la duda al usuario. |
| `threejs-specialist` | Dar a todas las vistas 3D la misma base, que solo dibuja cuando algo cambia | sonnet | Medio | Opus si hay que cambiar la arquitectura de render. |
| `hardware-modeler` | Representar piezas reales con sus proporciones y distinguir lo ilustrativo de lo simulado | sonnet | Medio | Opus si se discute la validez física de una estructura. |
| `ux-designer` | Dar el protagonismo a la escena sin perder ningún control ni dato | sonnet | Medio | Opus si cambia la navegación entre niveles. |
| `performance-engineer` | Cuantificar el coste de cada mejora visual con el mismo equipo y método | sonnet | Medio | Opus si exige cambiar la arquitectura. |
| `visual-test-engineer` | Comprobar que lo que se ve coincide con el estado del motor | sonnet | Medio | Opus si un fallo no se explica tras dos intentos. |
| `technical-reviewer` | Refutar que el grupo esté terminado: fidelidad, fugas, regresiones y licencias | opus | Alto | Ya usa el modelo superior: plantea la duda al usuario. |

## Ejecuciones del 2026-12-24

Agentes generales con el contrato correspondiente. Los tokens los informa Claude Code. Las afirmaciones de cada informe se comprobaron aparte; se anota qué cambió.

| Encargo | Modelo | Tokens | Herramientas | Tiempo | Comprobación |
|---|---|---|---|---|---|
| Investigación de gráficos | sonnet | 120.069 | 28 | 198 s | Faltaban versiones y alternativas a Three.js: añadidas |
| Investigación de simulación y sistemas | sonnet | 105.141 | 17 | 299 s | Faltaban trazas y WebVM: añadidas |
| Auditoría del repositorio | sonnet | 222.369 | 39 | 295 s | Usada como base de la arquitectura |
| Prueba del editor | sonnet | 124.851 | 17 | 515 s | Repetida; faltaban RISC-V, C, Rust y Firefox: añadidos |
| Prueba de v86 | sonnet | 138.206 | 57 | 1.816 s | Repetida; faltaban Firefox y el uso sin conexión: añadidos |
| Revisión electrónica | opus | 319.628 | 60 | 566 s | No apto; hallazgos corregidos |
| Revisión gráfica | opus | 210.396 | 54 | 969 s | No apto; hallazgos corregidos |
| Auditoría gráfica final, 1.ª pasada | opus | 205.880 | 54 | 441 s | Apta con reservas; medios corregidos |
| Auditoría gráfica final, 2.ª pasada | opus | 275.335 | 30 | 371 s | Apta; medios corregidos después |
| Auditoría técnica final, 1.ª pasada | opus | 275.021 | 45 | 706 s | No apta: 4 altos, corregidos |
| Auditoría técnica final, 2.ª pasada | opus | 339.648 | 16 | 553 s | Apta; medios corregidos después |

Los tokens de una segunda pasada son los que informa Claude Code al retomar al mismo agente; pueden incluir los de la primera.

## Funcionamiento

- **Coordinación:** la sesión principal lanza los agentes. `silicon-orchestrator` solo planifica.
- **Modelos:** se usan los alias `haiku`, `sonnet` y `opus` de Claude Code, no versiones fijas.
- **Escalado Haiku → Sonnet → Opus:** tras dos intentos fallidos con diagnóstico, o si la tarea exige una decisión fuera del contrato. Se registra el motivo en `PROGRESS.md`.
- **Paralelismo:** solo con archivos disjuntos. Los worktrees requieren que exista al menos un commit.
- **Agentes globales:** `motor-backend`, `qa-pruebas` y los demás agentes globales pertenecen a otros proyectos y no se usan aquí.
- **Carga:** estos agentes estarán disponibles al abrir Claude Code en `C:\Proyectos\asturia-silicon`.
