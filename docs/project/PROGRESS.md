# Progreso

**Fase actual:** 8, hardware avanzado. La fase 6 solo espera al despliegue, que el usuario ha aplazado.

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

### Fase 6: en curso
- Repositorio público: `github.com/davidglez3/asturia_silicon`, con guion bajo. La carpeta local conserva el guion.
- GitHub Actions comprueba Rust y la web en cada push y pull request. No despliega.
- `npm audit` avisa de `tar`, que solo usa el instalador de `wasm-pack` para descargar su versión oficial. No llega a la web. No debe forzarse `tar` 8: rompe esa instalación.
- Licencia MIT y configuración de Vercel preparadas. Aún no hay ningún despliegue.

### Fase 7: pipeline
- `silicon-core` tiene dos procesadores con una interfaz común (`Computer`) y una sola definición de lo que hace cada instrucción.
- El pipeline coincide con la CPU multiciclo en 6.000 programas aleatorios, incluidos los que modifican su propio código, y en los diez ejemplos.
- De nueve errores introducidos a propósito, las pruebas detectaron seis. Se añadieron comprobaciones para otros dos; el noveno es inalcanzable mientras no haya cachés.
- Vista «Etapas» con el diagrama de instrucciones por ciclos.
- Revisión independiente: apta con correcciones, 0 hallazgos críticos. Los 11 defectos (6 medios y 5 bajos) están corregidos con pruebas.
- El riesgo de cada etapa se decide ahora al empezar el ciclo, así que la vista no anticipa estados falsos.

### Fases 9 y 10: puertas y transistores
- Adelantadas a la fase 8 porque son módulos independientes, mientras se revisaba la fase 7.
- Nueve circuitos de puertas y cuatro celdas de transistores, con reproducción en el tiempo.
- Las pruebas comprueban también que ningún cable del dibujo cruce una puerta y que el esquema de transistores coincida con las conexiones simuladas.
- Revisión independiente: aptas con correcciones, 0 hallazgos críticos. Los 12 (4 medios y 8 bajos) están corregidos; los de comportamiento, con pruebas.

### Fase 8: cachés, periféricos e interrupciones
- Los dos procesadores comparten el mismo acceso a memoria, con caché opcional, bus, RAM y periféricos.
- 400 programas aleatorios con interrupciones dan el mismo resultado que sin ellas en los tres modelos, con y sin caché.
- Cuatro ejemplos nuevos: consola, interrupciones, pantalla y caché.
- Aplazado: DMA y otros buses (ADR-010).
- Revisión independiente (junto con la fase 11): apta con correcciones, 0 hallazgos críticos. Los 12 (6 medios y 6 bajos) están corregidos o documentados; los de comportamiento, con pruebas.

### Fase 11: RV32I
- Juego RV32I completo en los dos procesadores, con caché, periféricos e interrupciones.
- Ensamblador con sintaxis de GNU que produce los mismos bytes que LLVM en el programa de prueba, y lectura de ejecutables ELF.
- Coincide con un intérprete independiente en 4.000 programas aleatorios.
- Seis ejemplos nuevos. La web guarda un programa por arquitectura.
- No se ha ejecutado la batería oficial `riscv-tests`, que necesita CSR.
- Revisión independiente (junto con la fase 8): apta con correcciones, 0 hallazgos críticos. Los 12 (6 medios y 6 bajos) están corregidos o documentados; los de comportamiento, con pruebas.

## Pendiente del usuario
1. Importar el repositorio en Vercel (`docs/deployment/VERCEL.md`).
2. Resolver el dominio `asturi.es` y crear `sim.asturi.es`.
