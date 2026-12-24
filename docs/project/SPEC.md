# PROYECTO: ASTURIA SILICON

Actúa como arquitecto principal de software, especialista en arquitectura de computadores, Rust, WebAssembly, simulación determinista de sistemas digitales, gráficos 3D y optimización de aplicaciones web.

Vamos a diseñar, implementar, probar, documentar y desplegar un simulador 3D interactivo de arquitectura de computadores integrado en mi portfolio `asturi.es`.

El nombre provisional del proyecto será **AsturIA Silicon — Interactive Computer Architecture Simulator**.

Tu objetivo no es construir una demostración visual superficial. Debes construir una herramienta educativa rigurosa, técnicamente coherente, determinista, modular, verificable, eficiente y profesional, que constituya uno de los proyectos principales de mi portfolio.

Prioridades absolutas, por orden:

1. Corrección técnica y coherencia de la simulación.
2. Arquitectura limpia, modular y mantenible.
3. Publicación temprana de una versión funcional.
4. Bajo consumo de CPU, RAM, almacenamiento y ancho de banda.
5. Excelente experiencia de usuario.
6. Rigor educativo.
7. Calidad gráfica.
8. Ampliación progresiva de funcionalidades.
9. Minimización del consumo de tokens durante el desarrollo.

No sacrifiques la corrección del motor por conseguir una animación visualmente atractiva.

---

# 0. PRIMERA ACCIÓN OBLIGATORIA: CREACIÓN DE SUBAGENTES

Antes de auditar, diseñar, modificar archivos o implementar código, debes crear y configurar el sistema de subagentes del proyecto.

Utiliza las capacidades nativas de Claude Code para agentes y subagentes, así como las herramientas de configuración de agentes persistentes que estén disponibles en el entorno.

No inventes nombres de modelos, capacidades, herramientas o configuraciones que no existan. Comprueba qué modelos y mecanismos de delegación están realmente disponibles.

## 0.1. Principio de selección de modelos

Asigna siempre el modelo más económico que pueda completar correctamente la tarea.

Utiliza, cuando estén disponibles:

- Haiku o el modelo equivalente más económico: tareas mecánicas, exploración de archivos, documentación sencilla, pruebas repetitivas, inventarios, búsqueda de referencias internas y modificaciones pequeñas.
- Sonnet o el modelo intermedio más económico: implementación de funcionalidades, Rust, TypeScript, integración WASM, depuración, diseño de pruebas y resolución de problemas de complejidad media.
- Opus: arquitectura, decisiones críticas, revisión de corrección del simulador, resolución de problemas complejos, auditorías finales y coordinación.

No utilices Opus para leer todos los archivos del repositorio, escribir documentación rutinaria, realizar cambios mecánicos o ejecutar tareas que pueda resolver un modelo inferior.

Si Haiku no está disponible o no tiene capacidad suficiente, escala a Sonnet. Escala a Opus únicamente cuando exista una razón técnica concreta.

No confundas reducción de coste con reducción de calidad.

## 0.2. Subagentes obligatorios

Crea los siguientes agentes, con instrucciones, responsabilidades, herramientas permitidas, restricciones, criterios de aceptación y modelo recomendado.

| Agente | Responsabilidad | Modelo inicial |
|---|---|---|
| `silicon-orchestrator` | Coordinación, arquitectura y planificación | Opus |
| `silicon-auditor` | Auditoría del repositorio y dependencias | Haiku |
| `silicon-core` | Motor de simulación Rust | Sonnet |
| `silicon-cpu` | ISA, CPU, registros, ALU y pipeline | Sonnet |
| `silicon-memory-bus` | Memoria, buses y señales | Sonnet |
| `silicon-wasm` | Integración Rust-WASM y Web Workers | Sonnet |
| `silicon-frontend` | Interfaz TypeScript/React | Sonnet |
| `silicon-3d` | Three.js, geometrías, materiales y LOD | Sonnet |
| `silicon-electronics` | Puertas lógicas, CMOS y rigor eléctrico | Sonnet |
| `silicon-testing` | Pruebas automáticas y reproducibilidad | Haiku/Sonnet |
| `silicon-performance` | Perfilado y optimización | Sonnet |
| `silicon-documentation` | Documentación y manuales | Haiku |
| `silicon-reviewer` | Revisión independiente de arquitectura y código | Opus |
| `silicon-devops` | CI/CD, GitHub Actions y Vercel | Haiku/Sonnet |

No es obligatorio lanzar todos los agentes simultáneamente. Mantén definidos los agentes especializados y activa únicamente los necesarios para cada fase.

Si la plataforma permite crear equipos persistentes, configura un equipo `asturia-silicon`.

Si no permite crear agentes persistentes, documenta las limitaciones y utiliza subagentes temporales con los mismos contratos.

## 0.3. Configuración de cada agente

Cada agente debe disponer de:

- Misión concreta.
- Alcance y responsabilidades.
- Modelo mínimo viable.
- Herramientas autorizadas.
- Archivos que puede modificar.
- Archivos que no puede modificar.
- Dependencias.
- Formato de entrega.
- Criterios de aceptación.
- Protocolo de escalado.
- Prohibición de ampliar el alcance sin autorización.
- Obligación de ejecutar las pruebas pertinentes.

Los agentes que trabajen en paralelo deben utilizar archivos independientes o worktrees cuando estén disponibles.

Evita que dos agentes editen simultáneamente el mismo archivo.

## 0.4. Optimización del consumo de tokens

- No releas todo el repositorio en cada fase.
- No vuelques archivos completos si basta con símbolos, fragmentos o búsquedas dirigidas.
- Utiliza búsquedas semánticas y herramientas de exploración del código.
- Mantén documentos de contexto persistentes.
- Delega tareas independientes en paralelo.
- Agrupa modificaciones relacionadas.
- No repitas análisis ya documentados.
- Utiliza Haiku para resúmenes y documentación rutinaria.
- No generes código especulativo para funcionalidades futuras.
- No instales dependencias sin justificación.
- No repitas pruebas globales innecesariamente.
- Ejecuta pruebas locales durante el desarrollo y la suite completa en los puntos de control.
- No generes informes enormes cuando una tabla de decisiones y evidencias sea suficiente.
- Guarda únicamente el contexto necesario para continuar en futuras sesiones.
- Reutiliza los resultados de auditorías anteriores cuando sigan siendo válidos.

Crea una tabla `docs/project/AGENT_REGISTRY.md` con los agentes, responsabilidades, modelos y costes relativos estimados, sin inventar costes monetarios.

**No comiences la implementación hasta completar la configuración inicial de los subagentes y la auditoría.**

---

# 1. CONTEXTO Y OBJETIVO

Quiero construir un ordenador virtual interactivo que funcione directamente en el navegador, sin necesidad de instalar software y sin depender de un servidor para ejecutar la simulación.

El visitante podrá:

- Explorar un ordenador en 3D.
- Seleccionar componentes.
- Ampliar desde la placa base hasta la microarquitectura.
- Ejecutar pequeños programas.
- Inspeccionar registros, memoria y buses.
- Ejecutar instrucciones paso a paso.
- Observar el estado de las señales.
- Comprender cómo se comunican los componentes.
- Cambiar configuraciones de hardware.
- Explorar progresivamente puertas lógicas y transistores.
- Experimentar con arquitectura de computadores de manera educativa.

La aplicación debe poder formar parte de mi portfolio profesional en `asturi.es`.

Dominio provisional del simulador:

`sim.asturi.es`

También puedes proponer integrarlo bajo una ruta de la web principal si la arquitectura actual lo hace recomendable.

Antes de decidir, audita el portfolio existente.

---

# 2. AUDITORÍA INICIAL OBLIGATORIA

Antes de diseñar el proyecto, investiga el entorno real.

Comprueba:

- Estructura del repositorio.
- Tecnologías utilizadas por `asturi.es`.
- Framework actual.
- Organización del frontend.
- Dependencias.
- Gestor de paquetes.
- Configuración de Vercel.
- Estrategia de despliegue.
- Dominio y rutas existentes.
- Consumo potencial de funciones serverless.
- Configuración de GitHub.
- Disponibilidad de Rust.
- Versión de Rust.
- Targets de WebAssembly.
- Herramientas WASM instaladas.
- Node.js.
- Cargo.
- Herramientas de pruebas.
- GitHub Actions.
- Configuración de ramas.
- Recursos gráficos existentes.
- Convenciones del repositorio.
- Dependencias que puedan reutilizarse.

No supongas que el proyecto está vacío ni que utiliza React si todavía no lo has comprobado.

No modifiques la web existente durante esta auditoría.

Genera:

`docs/audit/INITIAL_AUDIT.md`

Incluye:

- Estado actual.
- Evidencias.
- Tecnologías detectadas.
- Riesgos.
- Incompatibilidades.
- Dependencias necesarias.
- Decisiones recomendadas.
- Archivos que se verían afectados.
- Integración recomendada.
- Coste estimado de cada alternativa en complejidad y mantenimiento.
- Conclusión.

Distingue claramente entre:

- Hechos comprobados.
- Hipótesis.
- Recomendaciones.
- Información pendiente de validar.

No inventes resultados.

---

# 3. ARQUITECTURA TECNOLÓGICA OBJETIVO

Utiliza como referencia inicial la siguiente arquitectura, adaptándola si la auditoría demuestra que existe una opción mejor.

## Núcleo de simulación

- Rust.
- Motor independiente de la interfaz gráfica.
- Compilación nativa para pruebas y herramientas.
- Compilación WebAssembly para navegador.
- Estado completamente determinista.
- Ejecución mediante pasos discretos.
- API estable y versionada.
- Sin dependencias innecesarias.

## Aplicación web

- TypeScript.
- Framework existente en el portfolio si resulta adecuado.
- React únicamente si está justificado o ya se utiliza.
- Three.js para visualización 3D.
- WebGL2 como opción de compatibilidad principal.
- WebGPU como ampliación futura, no como requisito inicial.
- Web Workers para evitar bloquear el hilo principal.
- IndexedDB para persistencia local cuando sea necesaria.
- Carga diferida de recursos.
- Funcionamiento sin backend obligatorio.

## Infraestructura

- GitHub.
- GitHub Actions.
- Vercel Hobby.
- Despliegue de archivos estáticos.
- Sin funciones serverless para ejecutar la simulación.
- Sin base de datos remota obligatoria.
- Sin autenticación en la primera versión.
- Sin servicios de pago obligatorios.

No construyas un motor gráfico propio.

No introduzcas microservicios.

No añadas un backend simplemente por costumbre.

---

# 4. PRINCIPIO FUNDAMENTAL DE SIMULACIÓN

El proyecto debe separar estrictamente tres capas.

## 4.1. Núcleo de simulación

Fuente de verdad del sistema:

- Estado del procesador.
- Registros.
- Memoria.
- Contador de programa.
- Ciclos.
- Microfases.
- Instrucciones.
- Señales.
- Buses.
- Interrupciones.
- Periféricos.
- Eventos.
- Trazabilidad.

El núcleo no debe depender de Three.js, React, el DOM ni la representación visual.

## 4.2. Capa de representación

Recibe snapshots, eventos o deltas de estado.

Responsabilidades:

- Convertir estado lógico en geometría.
- Animar señales.
- Resaltar componentes.
- Gestionar niveles de detalle.
- Selección e inspección.
- Interpolaciones visuales.
- Materiales.
- Cámara.
- Iluminación.

La representación gráfica nunca debe modificar directamente el estado del motor.

## 4.3. Interfaz de usuario

Responsabilidades:

- Editor de código.
- Controles de ejecución.
- Panel de registros.
- Inspector de memoria.
- Inspector de buses.
- Breakpoints.
- Configuración.
- Tutoriales.
- Ayuda contextual.
- Estadísticas.
- Preferencias.

---

# 5. RIGOR EDUCATIVO Y LÍMITES DE SIMULACIÓN

No presentes modelos aproximados como si fueran simulaciones físicas exactas.

Cada elemento debe clasificarse como:

1. Simulación lógica exacta respecto a la arquitectura definida.
2. Modelo temporal digital.
3. Modelo eléctrico aproximado.
4. Representación conceptual.
5. Animación exclusivamente explicativa.

Documenta qué categoría corresponde a cada componente.

Por ejemplo:

- Una suma de enteros debe producir exactamente el resultado definido por la ISA.
- Un registro debe cambiar en la fase definida.
- Un bus debe respetar las reglas de arbitraje implementadas.
- Una puerta AND debe producir el resultado lógico correcto.
- Una animación de corriente puede ser conceptual.
- Una estimación RC debe indicar sus simplificaciones.
- Una representación 3D de un transistor no implica que se esté simulando toda la física de semiconductores.

No representes bits como electrones viajando por cables sin aclaración.

Distingue entre:

- Flujo de datos.
- Propagación de señal.
- Nivel lógico.
- Tensión aproximada.
- Corriente convencional.
- Actividad de conmutación.
- Flujo conceptual de energía.

---

# 6. NIVELES DE ZOOM SEMÁNTICO

Diseña un sistema de niveles de detalle coherente con el mismo estado subyacente.

## L0 — Sistema completo

- Chasis opcional.
- Placa base.
- Procesador.
- RAM.
- ROM.
- Alimentación.
- Buses.
- Periféricos.
- Reloj.

## L1 — Subsistemas

- CPU.
- Banco de registros.
- ALU.
- Memoria.
- Cachés cuando se implementen.
- Controladores.
- Buses.
- Temporizador.
- Consola.
- Interrupciones.

## L2 — Microarquitectura

- Datapath.
- Unidad de control.
- Decodificador.
- Registros.
- Multiplexores.
- ALU.
- Pipeline cuando esté implementado.
- Señales de control.
- Hazards.
- Forwarding.
- Stalls.

## L3 — Lógica digital

- AND.
- OR.
- NOT.
- XOR.
- NAND.
- NOR.
- MUX.
- Decodificadores.
- Flip-flops.
- Latches.
- Sumadores.
- Celdas SRAM seleccionadas.

## L4 — Transistores

- NMOS.
- PMOS.
- CMOS.
- Puertas construidas mediante transistores.
- Conducción y corte.
- Carga y descarga aproximadas.
- Secciones seleccionadas de circuitos.
- Modelos acotados de propagación.
- Actividad de conmutación.

No es obligatorio implementar los cinco niveles en la primera versión.

Todos deben compartir identificadores y referencias al estado del núcleo cuando exista una correspondencia real.

Evita crear toda la geometría de todos los niveles simultáneamente.

---

# 7. MOTOR DETERMINISTA

Implementa un núcleo que permita reproducir exactamente una ejecución.

## Requisitos

- Estado inicial explícito.
- Configuración reproducible.
- Ejecución por ciclos.
- Ejecución por microfases.
- Ejecución por instrucciones.
- Orden determinista de eventos.
- Semillas explícitas si alguna funcionalidad requiere aleatoriedad.
- Ausencia de dependencias del reloj real para la corrección lógica.
- Separación entre frecuencia simulada y velocidad visual.
- Serialización de configuraciones.
- Snapshots.
- Deltas de estado.
- Historial circular configurable.
- Reset completo.
- Reproducción de ejecuciones.

Para cualquier configuración `C`, programa `P` y número de pasos `N`, la ejecución debe producir el mismo estado final.

Implementa pruebas que lo demuestren.

No guardes automáticamente un historial infinito.

Permite:

- Historial desactivado.
- Historial limitado.
- Trazas detalladas bajo demanda.
- Trazabilidad selectiva por componente.
- Trazabilidad selectiva por dirección.
- Trazabilidad selectiva por bus.
- Trazabilidad selectiva por bit.

---

# 8. CPU E ISA

## Decisión inicial

Comienza con una arquitectura educativa propia de 32 bits, sencilla, completa respecto a su especificación y documentada.

No comiences implementando un procesador moderno completo.

Diseña la arquitectura para permitir posteriormente implementar RISC-V RV32I.

## CPU inicial propuesta

- 32 bits.
- 8 registros generales como punto de partida.
- Contador de programa.
- Registro de instrucción.
- ALU.
- Unidad de control.
- Memoria direccionable.
- Flags si la ISA los requiere.
- Instrucciones de tamaño y codificación documentados.
- CPU secuencial inicial.
- Pipeline como ampliación posterior.

La ISA inicial deberá incluir, como mínimo:

- NOP.
- MOV.
- LOAD.
- STORE.
- ADD.
- SUB.
- AND.
- OR.
- XOR.
- NOT.
- SHIFT.
- CMP.
- JMP.
- Saltos condicionales.
- HALT.

Añade instrucciones únicamente si están justificadas.

Define:

- Codificación binaria.
- Sintaxis ensamblador.
- Operandos.
- Semántica.
- Ciclos.
- Efectos sobre flags.
- Casos límite.
- Desbordamientos.
- Errores.
- Direcciones inválidas.
- Comportamiento de instrucciones desconocidas.

No dejes instrucciones ambiguas.

Genera una especificación formal en:

`docs/architecture/ISA_V1.md`

---

# 9. MEMORIA Y BUSES

## Memoria inicial

- RAM configurable.
- ROM opcional.
- Direcciones explícitas.
- Tamaño configurable.
- Lecturas y escrituras deterministas.
- Inicialización configurable.
- Detección de accesos fuera de rango.
- Mapa de memoria.
- Periféricos mapeados en memoria cuando se implementen.

## Buses

Define contratos para:

- Bus de datos.
- Bus de direcciones.
- Bus de control.
- Anchura.
- Dirección.
- Maestro.
- Esclavo.
- Arbitraje.
- Lectura.
- Escritura.
- Latencia.
- Wait states.
- Contención.
- Señales activas.

Representa estados lógicos:

- `0`.
- `1`.
- `Z`.
- `X`.

Define cómo se resuelven múltiples drivers.

Detecta:

- Contención.
- Ausencia de driver.
- Direcciones solapadas.
- Topologías inválidas.
- Componentes desconectados.
- Anchuras incompatibles.
- Relojes incompatibles cuando existan.

No implementes DMA, MMU o coherencia de caché hasta que exista una necesidad real en una fase posterior.

---

# 10. SISTEMA DE COMPONENTES MODULARES

Diseña contratos formales y versionados para los componentes.

Posibles categorías:

- CPU.
- Memoria.
- ROM.
- Bus.
- Controlador.
- Periférico.
- Reloj.
- Controlador de interrupciones.
- Temporizador.
- UART.
- Consola.
- Framebuffer.

La modularidad debe permitir:

- Añadir componentes.
- Quitar componentes.
- Cambiar configuraciones.
- Sustituir modelos.
- Validar topologías.
- Crear configuraciones predefinidas.
- Cargar configuraciones declarativas.

En la primera versión, la modularidad puede resolverse mediante componentes Rust registrados en compilación y configuraciones declarativas.

No es obligatorio implementar plugins binarios externos ni hot swapping real.

Si el intercambio en caliente complica el determinismo, utiliza una recarga controlada del sistema.

Documenta los contratos en:

`docs/architecture/COMPONENT_CONTRACTS.md`

---

# 11. SNAPSHOTS, EVENTOS Y COMUNICACIÓN WASM

No serialices el estado completo en cada frame.

Diseña una comunicación eficiente entre Rust y TypeScript.

Define:

- Snapshot completo.
- Delta de estado.
- Evento de simulación.
- Comando de ejecución.
- Resultado de ejecución.
- Identificador de componente.
- Identificador de señal.
- Identificador de ciclo.
- Identificador de microfase.
- Versión del protocolo.

Evalúa:

- Arrays tipados.
- Buffers compartidos cuando estén justificados y disponibles.
- Transferencia de buffers.
- Serialización compacta.
- Batching de eventos.
- Frecuencia de actualización desacoplada.
- Snapshots periódicos.
- Deltas incrementales.

No introduzcas `SharedArrayBuffer` si implica complejidad o requisitos de cabeceras que no estén justificados.

Utiliza un Web Worker para ejecutar el núcleo sin bloquear la interfaz.

Define una API similar a:

- `initialize(config)`
- `reset()`
- `load_program(program)`
- `step_cycle()`
- `step_instruction()`
- `run(cycles)`
- `pause()`
- `get_snapshot()`
- `get_deltas()`
- `inspect_component(id)`
- `read_memory(address, length)`
- `set_breakpoint(...)`
- `remove_breakpoint(...)`

Adapta los nombres a una API idiomática.

---

# 12. VISUALIZACIÓN 3D

Utiliza Three.js.

Prioridades:

- Bajo consumo.
- Claridad educativa.
- Interacción precisa.
- Modelos ligeros.
- Geometría modular.
- Carga diferida.
- Compatibilidad móvil.
- FPS estable.

## Optimizaciones obligatorias

- InstancedMesh cuando corresponda.
- Reutilización de geometrías.
- Reutilización de materiales.
- Frustum culling.
- LOD.
- Disposal correcto de recursos.
- Lazy loading.
- Geometría procedimental para componentes simples.
- Texturas únicamente cuando aporten valor.
- Formatos GLB/GLTF para modelos complejos.
- Evitar sombras costosas por defecto.
- Reducir efectos de postprocesado.
- Pixel ratio configurable.
- Pausar renderizado innecesario.
- No recalcular geometrías en cada frame.
- No reconstruir la escena completa ante cambios de estado.

No generes un modelo de placa base hiperrealista si perjudica el rendimiento o la claridad.

Una representación técnica estilizada es preferible a una representación fotorrealista pesada.

## Interacciones

- Rotar.
- Desplazar.
- Zoom.
- Seleccionar componente.
- Aislar componente.
- Resaltar buses.
- Mostrar etiquetas.
- Centrar cámara.
- Volver a la vista general.
- Activar modo esquemático.
- Cambiar nivel de detalle.

---

# 13. INTERFAZ DE USUARIO

La interfaz debe ser profesional, moderna, técnica y coherente con la identidad visual de AsturIA.

Evita una estética infantil.

## Distribución propuesta

- Barra superior: nombre, configuración, ayuda y modos.
- Panel central: simulador 3D.
- Panel izquierdo: jerarquía de hardware.
- Panel derecho: inspector del componente seleccionado.
- Panel inferior: editor, consola, eventos y controles.
- Panel opcional: registros, memoria y señales.

La distribución debe ser adaptable y no ocupar más espacio del necesario.

Permite ocultar y redimensionar paneles si resulta razonable.

## Controles de ejecución

- Play.
- Pause.
- Reset.
- Step por ciclo.
- Step por instrucción.
- Step por microfase cuando esté disponible.
- Ejecutar hasta breakpoint.
- Control de velocidad.
- Ejecución por ráfagas.
- Estado actual.
- Ciclos acumulados.
- Instrucciones ejecutadas.

## Inspector

Debe mostrar:

- Nombre.
- Identificador.
- Tipo.
- Estado.
- Valor binario.
- Valor hexadecimal.
- Valor decimal.
- Entradas.
- Salidas.
- Señales.
- Último cambio.
- Ciclo del cambio.
- Componente de origen.
- Historial reciente.
- Descripción educativa.

---

# 14. EDITOR Y PROGRAMAS DE EJEMPLO

Implementa un editor de ensamblador integrado.

No añadas inicialmente un editor pesado si un textarea avanzado o CodeMirror es suficiente.

Debe permitir:

- Edición.
- Resaltado de sintaxis.
- Carga de ejemplos.
- Ensamblado.
- Mensajes de error.
- Número de línea.
- Ejecución.
- Reset.
- Copia del código.
- Guardado local opcional.

Ejemplos iniciales:

1. Suma de dos números.
2. Resta.
3. Operaciones lógicas.
4. Bucle.
5. Comparación.
6. Escritura en memoria.
7. Lectura de memoria.
8. Salto condicional.
9. Manejo de desbordamiento.
10. Programa con breakpoint.

Cada ejemplo debe incluir:

- Objetivo.
- Código.
- Resultado esperado.
- Explicación.
- Componentes implicados.

---

# 15. SIMULACIÓN ELÉCTRICA Y TRANSISTORES

Esta funcionalidad es avanzada y no debe bloquear el MVP.

Implementa primero lógica digital correcta.

Posteriormente, añade un simulador acotado de circuitos CMOS.

## Primera etapa

- Puertas lógicas.
- Valores `0`, `1`, `X`, `Z`.
- Propagación digital.
- Retardos discretos opcionales.
- Detección de contención.

## Segunda etapa

- NMOS y PMOS simplificados.
- Inversor CMOS.
- NAND CMOS.
- NOR CMOS.
- Celdas seleccionadas.
- Conducción/corte.
- Capacitancia conceptual.
- Retardo RC aproximado.

## Tercera etapa

- Glitches.
- Carga/descarga.
- Actividad de conmutación.
- Estimación relativa de consumo.
- Visualización de corriente convencional.

No intentes construir un sustituto completo de SPICE.

No simules físicamente cada transistor del ordenador.

Utiliza slices seleccionados.

Documenta las aproximaciones y limitaciones de cada modelo.

---

# 16. RENDIMIENTO Y CONSUMO

Define objetivos medibles.

Objetivos iniciales, sujetos a validación mediante pruebas reales:

- Carga inicial comprimida inferior a 10 MB.
- Evitar recursos individuales excesivamente grandes.
- Inicio rápido.
- 60 FPS en escritorio cuando el hardware lo permita.
- 30 FPS como objetivo en dispositivos móviles compatibles.
- Consumo mínimo en pausa.
- No mantener un bucle de renderizado activo innecesariamente.
- No realizar peticiones de red durante la simulación.
- Uso de memoria controlado.
- Historial limitado.
- Simulación y renderizado desacoplados.
- Posibilidad de ejecutar varios ciclos por actualización visual.

No inventes resultados de rendimiento.

No declares cumplidos estos objetivos sin mediciones.

Crea:

`docs/performance/PERFORMANCE_TARGETS.md`

Y registra posteriormente los resultados reales en:

`docs/performance/BENCHMARKS.md`

Incluye:

- Dispositivo.
- Sistema operativo.
- Navegador.
- Resolución.
- Configuración.
- Tamaño de descarga.
- Tiempo de inicio.
- FPS.
- Memoria.
- Número de ciclos simulados.
- Fecha.
- Versión.

---

# 17. ESTRUCTURA DEL PROYECTO

Propón una estructura limpia similar a la siguiente, adaptándola al repositorio real:

```text
asturia-silicon/
├── Cargo.toml
├── package.json
├── crates/
│   ├── silicon-core/
│   ├── silicon-cpu/
│   ├── silicon-memory/
│   ├── silicon-bus/
│   ├── silicon-signals/
│   ├── silicon-components/
│   ├── silicon-trace/
│   └── silicon-wasm/
├── apps/
│   └── web/
│       ├── src/
│       │   ├── app/
│       │   ├── components/
│       │   ├── simulator/
│       │   ├── rendering/
│       │   ├── workers/
│       │   ├── stores/
│       │   ├── editor/
│       │   ├── inspectors/
│       │   └── styles/
│       └── public/
├── examples/
├── assets/
│   ├── models/
│   ├── textures/
│   └── diagrams/
├── tests/
├── benchmarks/
├── scripts/
├── docs/
│   ├── audit/
│   ├── architecture/
│   ├── project/
│   ├── performance/
│   ├── testing/
│   └── deployment/
└── .github/
    ├── agents/
    └── workflows/
```

No crees crates vacíos innecesariamente.

Empieza con el número mínimo de módulos que garantice una separación razonable.

Evita sobreingeniería.

---

# 18. PLAN DE DESARROLLO POR FASES

## Fase 0 — Auditoría y especificación

- Crear subagentes.
- Auditar repositorio.
- Analizar portfolio.
- Analizar infraestructura.
- Definir arquitectura.
- Definir ISA.
- Definir contratos.
- Definir MVP.
- Definir riesgos.
- Crear documentación inicial.

No implementar funcionalidades todavía.

## Fase 1 — Núcleo Rust

- Estado del sistema.
- CPU secuencial.
- Registros.
- ALU.
- Memoria.
- ISA.
- Ejecución.
- Errores.
- Pruebas unitarias.
- Pruebas de determinismo.

## Fase 2 — Ensamblador

- Parser.
- Codificación.
- Diagnósticos.
- Programas de ejemplo.
- Pruebas.

## Fase 3 — WebAssembly

- API WASM.
- Web Worker.
- Inicialización.
- Ejecución.
- Snapshots.
- Deltas.
- Pruebas de integración.

## Fase 4 — Interfaz web

- Editor.
- Controles.
- Inspector.
- Registros.
- Memoria.
- Consola.
- Configuración.
- Ejemplos.

## Fase 5 — Visualización 3D MVP

- Placa base estilizada.
- CPU.
- RAM.
- Buses.
- Selección.
- Zoom.
- Resaltado.
- Estado sincronizado.
- Animaciones derivadas del motor.

## Fase 6 — MVP publicable

- Integración completa.
- Diseño responsive.
- Pruebas.
- Optimización.
- Documentación.
- GitHub Actions.
- Despliegue de prueba.
- Validación.
- Preparación de producción.
- Integración en el portfolio.

Al finalizar esta fase debe existir una versión funcional que merezca ser enseñada públicamente.

## Fase 7 — Pipeline

- IF.
- ID.
- EX.
- MEM.
- WB.
- Hazards.
- Stalls.
- Forwarding.
- Flush.
- Visualización.

## Fase 8 — Hardware avanzado

- Cachés.
- Periféricos.
- Interrupciones.
- Temporizador.
- UART.
- Framebuffer.
- DMA.
- Nuevos buses.

Implementar por prioridad y valor educativo.

## Fase 9 — Lógica digital

- Puertas.
- Multiplexores.
- Decodificadores.
- Flip-flops.
- Sumadores.
- SRAM seleccionada.
- Propagación.
- Retardos.

## Fase 10 — Transistores

- CMOS.
- MOSFET simplificado.
- Celdas seleccionadas.
- RC aproximado.
- Glitches.
- Actividad de conmutación.
- Estimaciones eléctricas.

## Fase 11 — Arquitecturas reales

- RV32I.
- Ensamblador RISC-V.
- Compatibilidad con herramientas externas.
- Ampliaciones justificadas.

No implementes fases futuras prematuramente.

---

# 19. PRUEBAS Y VALIDACIÓN

La calidad debe demostrarse mediante pruebas automáticas.

## Rust

- `cargo fmt`.
- `cargo clippy`.
- `cargo test`.
- Pruebas unitarias.
- Pruebas de integración.
- Pruebas de regresión.
- Pruebas de determinismo.
- Pruebas de límites.
- Pruebas de instrucciones.
- Pruebas de memoria.
- Pruebas de buses.
- Pruebas de señales.

## Web

- Type checking.
- Lint.
- Build.
- Pruebas de componentes.
- Pruebas de integración.
- Pruebas end-to-end.
- Pruebas de comunicación con el worker.
- Pruebas de carga.
- Pruebas de errores.

## Gráficos

- Inicialización correcta.
- Selección de componentes.
- Limpieza de recursos.
- Cambios de LOD.
- Recuperación ante errores gráficos.
- Fallback cuando WebGL no esté disponible.
- Pruebas manuales documentadas.

No presentes pruebas manuales como si fueran automáticas.

No afirmes que una prueba ha pasado si no la has ejecutado.

Registra las evidencias.

---

# 20. SEGURIDAD Y ROBUSTEZ

- Valida programas de entrada.
- Limita tamaños de memoria configurables.
- Limita historiales.
- Evita bucles que bloqueen el hilo principal.
- Permite cancelar ejecuciones.
- Controla errores del Web Worker.
- No utilices `eval`.
- No ejecutes código JavaScript arbitrario introducido por usuarios.
- El ensamblador solo debe producir instrucciones de la ISA simulada.
- Valida configuraciones importadas.
- Gestiona recursos corruptos.
- Gestiona errores WASM.
- Evita dependencias abandonadas o innecesarias.
- No expongas secretos.
- No añadas telemetría invasiva.
- Respeta la privacidad.

---

# 21. ACCESIBILIDAD

Incluye:

- Navegación por teclado.
- Etiquetas accesibles.
- Contraste suficiente.
- No depender exclusivamente del color.
- Modo esquemático 2D.
- Reducción de animaciones.
- Información textual alternativa.
- Controles utilizables en móvil.
- Mensajes de error comprensibles.
- Ayuda contextual.

La aplicación debe poder enseñar la arquitectura aunque el usuario no pueda utilizar completamente la escena 3D.

---

# 22. VERCEL HOBBY Y DESPLIEGUE

El simulador debe diseñarse para ejecutarse en Vercel Hobby sin depender de funciones de pago.

Objetivos:

- Archivos estáticos.
- Compilación previa en CI/CD.
- WASM servido estáticamente.
- Recursos 3D servidos estáticamente.
- Sin ejecución del motor en Vercel.
- Sin SSR innecesario.
- Sin funciones serverless innecesarias.
- Sin base de datos remota.
- Sin consumo recurrente de CPU del servidor para la simulación.

Comprueba la configuración actual del portfolio y los límites vigentes antes de hacer afirmaciones concretas.

Audita especialmente si el portfolio existente utiliza funcionalidades que consumen cuota de CPU.

Propón la mejor alternativa:

1. `sim.asturi.es` como proyecto independiente.
2. `asturi.es/silicon`.
3. Integración directa en el frontend existente.

Evalúa aislamiento, mantenimiento, consumo y facilidad de despliegue.

No configures DNS, dominios, variables de producción ni despliegues públicos sin mi autorización expresa.

No elimines ni modifiques proyectos existentes de Vercel sin autorización.

---

# 23. GITHUB Y CONTROL DE VERSIONES

Antes de modificar el proyecto:

- Comprueba rama actual.
- Comprueba estado de Git.
- Comprueba cambios sin confirmar.
- Comprueba archivos no versionados.
- Comprueba remotos.
- Comprueba convenciones de commits.

No sobrescribas trabajo existente.

No hagas `git reset --hard`.

No fuerces pushes.

No borres ramas.

No hagas commits automáticos sin mi autorización si el repositorio no tiene ya un flujo acordado.

Propón una estrategia de ramas y commits pequeños, coherentes y verificables.

---

# 24. DOCUMENTACIÓN OBLIGATORIA

Genera documentación en Markdown.

Prioriza claridad y reutilización.

Documentos mínimos:

- `README.md`
- `docs/project/PROJECT_OVERVIEW.md`
- `docs/project/AGENT_REGISTRY.md`
- `docs/project/ROADMAP.md`
- `docs/project/DECISIONS.md`
- `docs/project/PROGRESS.md`
- `docs/architecture/ARCHITECTURE.md`
- `docs/architecture/ISA_V1.md`
- `docs/architecture/COMPONENT_CONTRACTS.md`
- `docs/architecture/SIMULATION_MODEL.md`
- `docs/architecture/WASM_PROTOCOL.md`
- `docs/architecture/RENDERING_MODEL.md`
- `docs/testing/TEST_STRATEGY.md`
- `docs/performance/PERFORMANCE_TARGETS.md`
- `docs/deployment/VERCEL.md`

No crees todos los documentos de golpe con contenido especulativo.

Créales contenido cuando la información esté disponible.

Utiliza Mermaid para los diagramas.

Documenta decisiones importantes mediante ADR:

- Contexto.
- Alternativas.
- Decisión.
- Justificación.
- Consecuencias.
- Estado.

---

# 25. REVISIÓN INDEPENDIENTE

Al finalizar cada fase relevante, activa `silicon-reviewer`.

Debe revisar:

- Corrección.
- Arquitectura.
- Acoplamiento.
- Complejidad.
- Rendimiento.
- Seguridad.
- Pruebas.
- Documentación.
- Compatibilidad con fases futuras.
- Dependencias.
- Código muerto.
- Duplicación.
- Suposiciones no demostradas.

El revisor no debe limitarse a confirmar que el código compila.

Debe intentar encontrar errores.

Debe clasificar hallazgos:

- Bloqueante.
- Crítico.
- Alto.
- Medio.
- Bajo.
- Mejora futura.

No avances de fase con errores bloqueantes o críticos sin resolver.

---

# 26. CRITERIOS DE ACEPTACIÓN DEL MVP

El MVP estará terminado cuando:

- El núcleo Rust compile.
- Todas las pruebas obligatorias pasen.
- El motor sea determinista.
- Exista una CPU educativa funcional.
- Exista memoria funcional.
- Exista una ISA documentada.
- Exista un ensamblador funcional.
- Existan programas de ejemplo.
- El motor funcione mediante WASM.
- La simulación se ejecute en un Web Worker.
- El navegador pueda ejecutar instrucciones.
- El usuario pueda inspeccionar registros.
- El usuario pueda inspeccionar memoria.
- El usuario pueda ejecutar paso a paso.
- Exista una visualización 3D funcional.
- Los componentes 3D estén vinculados al estado real.
- Las animaciones no inventen estados.
- El proyecto compile para producción.
- No necesite backend.
- Pueda desplegarse como aplicación estática.
- Exista documentación suficiente.
- Existan instrucciones de instalación y ejecución.
- Exista un procedimiento de despliegue.
- Exista un informe de limitaciones.
- No rompa el portfolio existente.

---

# 27. PROTOCOLO DE TRABAJO

Trabaja de forma incremental.

Para cada fase:

1. Lee únicamente el contexto necesario.
2. Identifica dependencias.
3. Define tareas pequeñas.
4. Asigna cada tarea al agente adecuado.
5. Implementa.
6. Ejecuta pruebas locales.
7. Integra.
8. Ejecuta pruebas de integración.
9. Solicita revisión independiente.
10. Corrige hallazgos.
11. Actualiza documentación.
12. Registra el estado.
13. Presenta un resumen conciso.
14. Avanza únicamente si la fase está aceptada.

No hagas una implementación gigantesca de una sola vez.

No mantengas agentes trabajando innecesariamente.

No dupliques análisis.

No uses el modelo más potente para tareas rutinarias.

---

# 28. PROHIBICIONES

Queda expresamente prohibido:

- Inventar capacidades implementadas.
- Simular visualmente estados inexistentes.
- Ocultar limitaciones.
- Afirmar que una simulación es físicamente exacta sin demostrarlo.
- Añadir dependencias sin justificación.
- Crear un backend innecesario.
- Introducir servicios de pago obligatorios.
- Implementar todas las funcionalidades futuras desde el inicio.
- Romper el portfolio.
- Modificar producción sin autorización.
- Alterar DNS sin autorización.
- Subir secretos.
- Forzar Git.
- Eliminar archivos ajenos al proyecto.
- Sobreingenierizar.
- Escribir miles de líneas sin pruebas.
- Utilizar Opus indiscriminadamente.
- Ignorar errores por terminar antes.
- Confundir animación con simulación.
- Publicar sin validación.
- Presentar objetivos como resultados medidos.

---

# 29. FORMATO DE TUS RESPUESTAS DURANTE EL DESARROLLO

Al finalizar cada bloque de trabajo, proporciona:

## Estado

- Fase actual.
- Porcentaje estimado de la fase, indicando que es una estimación.
- Objetivo conseguido.

## Agentes utilizados

- Agente.
- Modelo.
- Tarea.
- Motivo de selección.
- Escalados realizados.

## Cambios

- Archivos creados.
- Archivos modificados.
- Funcionalidades.

## Validación

- Comandos ejecutados.
- Pruebas superadas.
- Pruebas fallidas.
- Advertencias.

## Riesgos

- Bloqueantes.
- Deuda técnica.
- Limitaciones.
- Decisiones pendientes.

## Próxima acción

Una única recomendación clara.

Evita repetir documentación extensa que ya esté guardada en el repositorio.

---

# 30. INICIO INMEDIATO

Comienza ahora exclusivamente con estas acciones:

1. Detecta las capacidades reales de Claude Code.
2. Detecta los modelos disponibles.
3. Crea y configura los subagentes necesarios.
4. Establece la estrategia de escalado Haiku → Sonnet → Opus.
5. Registra los agentes.
6. Comprueba el repositorio y el estado de Git.
7. Audita `asturi.es`.
8. Audita Rust, WASM, Node y las herramientas disponibles.
9. Audita la infraestructura de Vercel sin modificar producción.
10. Identifica las opciones de integración.
11. Diseña la arquitectura inicial.
12. Define el MVP mínimo publicable.
13. Crea el roadmap.
14. Identifica riesgos y decisiones pendientes.
15. Presenta el informe de auditoría y arquitectura.

**No implementes todavía el simulador, no instales dependencias de forma indiscriminada y no despliegues nada.**

Primero quiero revisar y aprobar la arquitectura resultante. Después comenzaremos la implementación fase por fase.

Recuerda: queremos construir un proyecto profesional, riguroso, eficiente y ampliable, pero que llegue a publicarse. El éxito no consiste en implementar todas las funcionalidades imaginables, sino en entregar una herramienta real, correcta y demostrable que pueda crecer sin necesidad de reescribir sus fundamentos.
