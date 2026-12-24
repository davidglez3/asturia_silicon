# Roadmap

Cada fase termina con pruebas superadas, revisión de `silicon-reviewer` sin hallazgos bloqueantes ni críticos y aprobación del usuario.

| Fase | Entrega | Se acepta cuando |
|---|---|---|
| 0. Especificación | Auditoría, agentes, arquitectura e ISA | El usuario aprueba |
| 1. Núcleo | CPU multiciclo, memoria, bus, fallos y traza | Toda la ISA probada y determinismo demostrado |
| 2. Ensamblador | Parser, diagnósticos y 10 ejemplos | Cada ejemplo produce el resultado documentado |
| 3. WASM | API, worker y protocolo | Mismo hash en nativo y WASM; cancelación probada |
| 4. Interfaz | Editor, controles, inspectores y esquema 2D | Uso completo sin 3D y con teclado |
| 5. 3D | Placa, CPU, RAM y buses vinculados al estado | Ningún estado visual sin evento; sin fugas |
| 6. MVP | CI, optimización, responsive y despliegue autorizado | Criterios de `SPEC.md`, sección 26 |
| 7. Pipeline (hecha) | IF/ID/EX/MEM/WB, hazards y forwarding | Mismo resultado arquitectónico que la CPU multiciclo |
| 8. Hardware (hecha) | Cachés, consola, temporizador, interrupciones y pantalla | Las interrupciones no alteran el programa en ningún procesador, con o sin caché |
| 9. Lógica digital (hecha) | Puertas, biestables y sumadores | Tablas de verdad completas; retardos comprobados |
| 10. Transistores (hecha) | CMOS y RC aproximados | Coincide con la solución RC teórica |
| 11. RV32I (hecha) | Segunda arquitectura, ensamblador GNU y lectura de ELF | Coincide con un intérprete independiente y con los bytes de LLVM |

## MVP mínimo publicable

**Incluye:** ISA v1, RAM, ensamblador, 10 ejemplos, ejecución por microfase, ciclo e instrucción, breakpoints, inspectores de registros, memoria y buses, esquema 2D, escena 3D con niveles L0 y L1, y ayuda contextual.

**No incluye:** pipeline, cachés, periféricos, interrupciones, niveles L2 a L4, configuración libre de topologías, cuentas ni backend.

**Publicación temprana:** al cerrar la fase 4 ya habrá una versión utilizable sin 3D, que podría publicarse como vista previa si lo autorizas.

## Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Alcance excesivo | Alto | Fases cerradas y lista explícita de exclusiones |
| La escena 3D muestra estados inventados | Alto | Vinculación por identificador y pruebas de eventos |
| Diferencias entre nativo y WASM | Alto | Núcleo sin coma flotante y comparación de hash |
| Rendimiento en móviles | Medio | Renderizado bajo demanda y esquema 2D |
| Versiones muy recientes (TypeScript 7, Vite 8, React 19.3) | Medio | Fijar versiones y comprobar compatibilidad en la fase 4 |
| Dominio `asturi.es` no operativo | Medio | Publicar primero en la URL de Vercel |
