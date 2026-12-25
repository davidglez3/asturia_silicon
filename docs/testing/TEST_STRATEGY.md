# Estrategia de pruebas

| Nivel | Qué demuestra | Dónde |
|---|---|---|
| Tablas de la ISA | Codificación de todos los campos, ALU frente a aritmética ancha y resolución de señales | `silicon-core/tests/isa.rs` |
| Máquina | Ciclos, fallos precisos, bus, eventos, breakpoints y equivalencia entre formas de avanzar | `silicon-core/tests/machine.rs` |
| Diferencial | 4.000 programas con semilla fija coinciden, instrucción a instrucción, con un segundo intérprete que no comparte código | `silicon-core/tests/differential.rs` |
| Cachés, periféricos e interrupciones | 400 programas dan lo mismo con interrupciones y sin ellas, y ningún carácter se pierde llegue cuando llegue | `silicon-core/tests/hardware.rs` |
| RV32I | 4.000 programas coinciden con un intérprete independiente en los dos procesadores | `silicon-core/tests/rv32.rs` |
| Eventos | Repetirlos reconstruye el estado y cada instrucción coincide con los intérpretes independientes; los niveles no cambian la ejecución | `silicon-core/tests/common/mod.rs` |
| Eventos frente al hardware | Unos 2 millones de eventos comparados, en cada microfase, con el bus, las etapas y los contadores; marcha atrás hasta cada estado; cambios de nivel al azar | `silicon-core/tests/events_review.rs` |
| Caché configurable | Un modelo LRU independiente coincide con miles de cachés de geometría aleatoria; ciclos calculados a mano; línea expulsada | `silicon-core/tests/{rv32,hardware}.rs`, `memory/cache.rs` |
| Máquina | Documento cerrado, rechazos que no cambian nada, preferencias y proyectos antiguos, teclado, axe y móvil | `machine.test.ts`, `machine.spec.ts` |
| Proyecto | Un mismo contrato para memoria e IndexedDB, archivos hostiles, 1.500 archivos dañados, recuperación y dos ventanas | `tests/unit/project/`, `project.spec.ts` |
| Espacios de trabajo | Estado propio de cada uno, 600 cambios seguidos sin alterar la máquina, datos guardados dañados, repetición hasta el mismo estado en los tres procesadores, teclado, axe y tres tamaños | `tests/unit/spaces/`, `spaces.spec.ts` |
| Puertas y transistores | Tablas de verdad, tiempos, carga eléctrica y dibujo igual a lo simulado | `silicon-core/tests/{logic,cmos}.rs`, `lab.test.ts` |
| Ensamblador RV32I y ELF | Mismos bytes que LLVM, archivos dañados y texto arbitrario | `silicon-asm/tests/rv32.rs` |
| Ensamblador | Límites, posición de los errores, ida y vuelta con el desensamblador y texto arbitrario | `silicon-asm/tests/` |
| Ejemplos | Resultado documentado y mismo hash de estado en nativo y WASM | `silicon-asm/tests/examples.rs`, `wasm.test.ts` |
| Worker y sesión | Velocidad, pausa, carreras, errores y reinicio, con el WASM real | `apps/web/tests/unit/` |
| Escena | Cada objeto está vinculado o es decorativo, los bits coinciden y se liberan los recursos | `rendering.test.ts` |
| Navegador | Uso completo sobre la compilación de producción, teclado, accesibilidad con axe, cuatro tamaños y falta de WebGL | `apps/web/tests/e2e/` |

## Sin automatizar

- Aspecto visual: revisado con capturas en escritorio, tableta y móvil emulado.
- Lectores de pantalla, Firefox, Safari y dispositivos móviles reales: **sin probar**.
