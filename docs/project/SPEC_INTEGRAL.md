# Especificación del simulador integral

Texto del usuario, 2026-12-24, sin cambios.

0. Misión

Actúa como arquitecto principal, ingeniero de sistemas, desarrollador Rust/WASM, ingeniero gráfico 3D, especialista en arquitectura de computadores, electrónica, sistemas operativos y software educativo.

Vamos a evolucionar AsturIA Silicon hasta convertirlo en un simulador integral de computadores ejecutable principalmente en el navegador.

El objetivo final es que cualquier usuario pueda:

- Explorar un ordenador tridimensional de aspecto realista.
- Desmontar sus componentes y observar su estructura.
- Seleccionar CPU, RAM, placa base, almacenamiento y periféricos.
- Modificar su configuración.
- Observar el funcionamiento interno del computador en directo.
- Comprender transistores, puertas lógicas, circuitos y procesadores.
- Ejecutar instrucciones paso a paso.
- Observar registros, memoria, cachés, buses y pipeline.
- Comprender el arranque del firmware.
- Ejecutar sistemas operativos reales compatibles.
- Trabajar con terminales y sistemas de archivos virtuales.
- Crear, modificar, guardar, importar y exportar archivos.
- Escribir programas y ejecutarlos.
- Recibir explicaciones didácticas contextualizadas.
- Pausar, inspeccionar y repetir experimentos.
- Crear sus propias configuraciones y proyectos.
- Aprender desde el nivel electrónico hasta el software de aplicación.

No quiero una maqueta animada que aparente simular un computador.

Quiero una plataforma que combine simulación real, visualización tridimensional, emulación, edición y aprendizaje, dejando siempre claro qué elementos están realmente simulados y cuáles son representaciones ilustrativas.

---

1. RESTRICCIONES OBLIGATORIAS

1.1. Aislamiento del proyecto

Trabaja exclusivamente en:

"C:\Proyectos\asturia-silicon"

Repositorio remoto:

"https://github.com/davidglez3/asturia_silicon.git"

Antes de empezar:

1. Verifica el directorio.
2. Verifica el remote de Git.
3. Comprueba el estado del repositorio.
4. Identifica los cambios locales pendientes.
5. Conserva los prototipos visuales existentes.
6. Comprueba el estado de GitHub Actions.
7. No descartes cambios existentes sin autorización.

No debes modificar:

- "asturi.es".
- El portfolio de AsturIA.
- Otros repositorios.
- Otros proyectos locales.
- Configuraciones globales innecesarias.

No hagas commits, push, despliegues ni releases sin autorización expresa.

No publiques en Vercel todavía.

1.2. Principios de desarrollo

- Rust para el núcleo de simulación siempre que sea adecuado.
- WebAssembly para ejecución en navegador.
- TypeScript para la interfaz y coordinación.
- Three.js para la visualización 3D, salvo que una alternativa demuestre ventajas suficientes.
- React para la interfaz existente.
- Web Workers para operaciones intensivas.
- Recursos gráficos cargados bajo demanda.
- Sin backend obligatorio.
- Sin bases de datos externas obligatorias.
- Persistencia local.
- Arquitectura modular.
- Compatibilidad con el simulador actual.
- No reescribir todo el proyecto si puede evolucionarse.

No sacrifiques el rigor técnico por el realismo visual.

No sacrifiques la calidad visual por mantener artificialmente un tamaño mínimo de descarga.

No implementes una dependencia pesada sin medir y justificar su utilidad.

1.3. Reutilización antes que reinvención

Antes de construir cualquier subsistema nuevo:

1. Busca proyectos existentes.
2. Comprueba su madurez.
3. Revisa documentación.
4. Revisa actividad y mantenimiento.
5. Revisa dependencias.
6. Revisa seguridad.
7. Revisa licencias.
8. Construye una prueba de concepto aislada.
9. Mide su rendimiento.
10. Decide si conviene integrarlo, adaptarlo, usarlo como referencia o descartarlo.

No copies código sin comprobar su licencia.

No descargues modelos 3D, imágenes ISO, firmware, texturas o recursos externos sin comprobar su licencia y permisos de distribución.

No incorpores código abandonado únicamente porque parezca resolver un problema.

---

2. ORGANIZACIÓN DE SUBAGENTES Y MODELOS

La primera acción, después de comprobar el repositorio, será crear y configurar los subagentes necesarios.

Utiliza el modelo más económico que permita completar cada tarea con calidad.

2.1. Subagentes obligatorios

Crea, como mínimo:

1. "orchestrator"

   - Coordinación.
   - Planificación.
   - Resolución de conflictos.
   - Validación de arquitectura.

2. "repo-auditor"

   - Auditoría del repositorio.
   - Dependencias.
   - Estado de Git.
   - Arquitectura existente.

3. "github-researcher"

   - Investigación de proyectos existentes.
   - Comparativas.
   - Pruebas de concepto.

4. "graphics-architect"

   - Three.js.
   - WebGL/WebGPU.
   - Modelos 3D.
   - Materiales.
   - Iluminación.
   - LOD.
   - Rendimiento gráfico.

5. "hardware-engineer"

   - PCBs.
   - Componentes electrónicos.
   - CPU.
   - RAM.
   - Almacenamiento.
   - Periféricos.

6. "electronics-reviewer"

   - Electrónica.
   - Semiconductores.
   - Rigor físico.
   - Escalas.
   - Materiales.

7. "rust-wasm-engineer"

   - Núcleo Rust.
   - WASM.
   - API.
   - Workers.
   - Rendimiento.

8. "cpu-architect"

   - RISC-V.
   - ISA.
   - Registros.
   - Pipeline.
   - Cachés.
   - Interrupciones.
   - Excepciones.

9. "emulation-engineer"

   - v86.
   - QEMU.
   - Sistemas operativos.
   - Firmware.
   - Discos virtuales.

10. "filesystem-engineer"

    - Sistema de archivos virtual.
    - Persistencia.
    - Importación y exportación.

11. "editor-engineer"

    - Monaco.
    - CodeMirror.
    - Proyectos editables.
    - Compilación.

12. "education-designer"

    - Explicaciones.
    - Lecciones.
    - Experimentos.
    - Visualización de eventos.

13. "frontend-engineer"

    - React.
    - TypeScript.
    - UX.
    - Accesibilidad.
    - Responsive.

14. "performance-engineer"

    - Profiling.
    - Benchmarks.
    - CPU.
    - GPU.
    - Memoria.
    - Descargas.

15. "security-engineer"

    - Aislamiento.
    - Archivos.
    - WASM.
    - Dependencias.
    - Licencias.
    - Superficie de ataque.

16. "qa-engineer"

    - Pruebas unitarias.
    - Integración.
    - Navegador.
    - Regresiones.

17. "reviewer-independent"

    - Revisión independiente de cada fase.
    - Hallazgos críticos, altos, medios y bajos.
    - Veredicto.

18. "documentation-engineer"

    - Documentación técnica.
    - Decisiones arquitectónicas.
    - Guías.
    - Manuales.

2.2. Selección de modelos

- Modelo económico para inventario, documentación, tareas repetitivas y análisis mecánicos.
- Modelo intermedio para implementación, pruebas y revisión ordinaria.
- Modelo de máxima capacidad para arquitectura compleja, integración de subsistemas y problemas que no puedan resolver los demás.

No utilices el modelo más caro para tareas que puedan realizarse con uno más económico.

No dupliques análisis innecesariamente.

No lances agentes en paralelo si van a modificar los mismos archivos.

Define claramente qué archivos y responsabilidades pertenecen a cada agente.

El orquestador debe mantener un registro del consumo, decisiones y tareas pendientes.

---

3. FASE 0 — AUDITORÍA INTEGRAL DEL PROYECTO ACTUAL

Antes de modificar nada, realiza una auditoría completa.

Analiza:

- Estructura de directorios.
- Cargo workspace.
- Crates Rust.
- WASM.
- Frontend.
- Three.js.
- Web Workers.
- Estado de las 11 fases.
- Motor RISC-V.
- Puertas lógicas.
- Transistores.
- Cachés.
- Periféricos.
- Consola.
- Ensamblador.
- Cargador de ejecutables.
- Renderizadores.
- Recursos gráficos.
- Estado de los prototipos.
- Dependencias.
- Licencias.
- Pruebas.
- GitHub Actions.
- Compilación de producción.
- Documentación.
- Rendimiento.
- Deuda técnica.

Identifica especialmente:

- Código reutilizable.
- Código duplicado.
- Acoplamientos peligrosos.
- Regresiones.
- Componentes que deban sustituirse.
- Componentes que deban conservarse.
- Dependencias que no estén justificadas.
- Limitaciones del motor actual.
- Limitaciones de la ISA actual.
- Capacidad de representar sistemas completos.

Genera:

"docs/audit/AUDITORIA_INTEGRAL.md"

"docs/audit/INVENTARIO_COMPONENTES.md"

"docs/audit/DEUDA_TECNICA.md"

"docs/audit/BASELINE_RENDIMIENTO.md"

No implementes funcionalidades nuevas hasta conocer la situación real.

---

4. FASE 1 — INVESTIGACIÓN DE PROYECTOS EXISTENTES

Investiga obligatoriamente los siguientes proyectos y sus alternativas actuales.

4.1. Gráficos y hardware 3D

- Prism Forge / Three.js PC Building Simulator.
- tscircuit.
- tscircuit 3D Viewer.
- PC Digital Twin.
- BoardUI.
- Three.js Editor.
- Three.js examples.
- glTF.
- glTF Transform.
- Meshoptimizer.
- Draco.
- KTX2 / Basis Universal.
- Modelos 3D de hardware con licencias compatibles.

No des por válidas automáticamente las referencias proporcionadas. Comprueba que existen, funcionan y sirven para nuestro objetivo.

4.2. Simulación de computadores

- v86.
- Forks x86-64 de v86.
- QEMU.
- Renode.
- gem5.
- Ripes.
- Digital.
- Logisim Evolution.
- NAND2Tetris Web IDE.
- Wokwi.
- Tiny Tapeout.
- Proyectos de simulación de circuitos HDL.

4.3. Editores y archivos

- Monaco Editor.
- CodeMirror 6.
- LightningFS.
- BrowserFS.
- isomorphic-git.
- IndexedDB.
- OPFS.
- File System Access API.
- xterm.js.

4.4. Sistemas operativos

Investiga imágenes compatibles y redistribuibles de:

- Alpine Linux.
- Buildroot.
- Debian.
- Tiny Core Linux.
- FreeDOS.
- ReactOS.
- Otros sistemas ligeros.

No distribuyas imágenes propietarias de Windows ni firmware propietario sin comprobar los derechos correspondientes.

4.5. Matriz comparativa

Crea:

"docs/research/COMPARATIVA_PROYECTOS.md"

Para cada proyecto indica:

- Nombre.
- URL oficial.
- Licencia.
- Estado de mantenimiento.
- Lenguaje.
- Tecnologías.
- Tamaño.
- Compatibilidad.
- Rendimiento esperado.
- Seguridad.
- Dependencias.
- Ventajas.
- Inconvenientes.
- Integración posible.
- Coste de adaptación.
- Alternativas.
- Decisión propuesta.

Clasifica cada uno como:

- Integrar.
- Adaptar.
- Utilizar como referencia.
- Investigar posteriormente.
- Descartar.

Construye pruebas de concepto aisladas antes de modificar el núcleo.

---

5. FASE 2 — ARQUITECTURA DEFINITIVA DE ASTURIA SILICON

Diseña una arquitectura modular con los siguientes subsistemas:

AsturIA Silicon
├── simulation-core/
│   ├── cpu/
│   ├── isa/
│   ├── memory/
│   ├── cache/
│   ├── bus/
│   ├── peripherals/
│   ├── circuits/
│   ├── electronics/
│   └── events/
├── emulation/
│   ├── v86-adapter/
│   ├── qemu-research/
│   ├── virtual-machine/
│   └── disk-images/
├── graphics/
│   ├── hardware/
│   ├── motherboard/
│   ├── components/
│   ├── cpu/
│   ├── circuits/
│   ├── transistors/
│   ├── materials/
│   ├── lighting/
│   ├── animations/
│   └── lod/
├── editor/
│   ├── files/
│   ├── code/
│   ├── projects/
│   ├── compilation/
│   └── terminal/
├── education/
│   ├── lessons/
│   ├── explanations/
│   ├── experiments/
│   ├── events/
│   └── assessments/
├── persistence/
│   ├── projects/
│   ├── filesystem/
│   ├── snapshots/
│   └── imports-exports/
├── workers/
├── frontend/
└── tests/

Adapta esta estructura a la organización real del repositorio. No muevas archivos innecesariamente.

Define contratos claros entre módulos.

El motor no debe depender del renderizador.

El renderizador no debe alterar los resultados del motor.

El sistema educativo debe consumir eventos estructurados.

La máquina virtual real debe estar aislada del motor educativo cuando utilicen arquitecturas diferentes.

Documenta las decisiones mediante ADR.

---

6. FASE 3 — RENOVACIÓN GRÁFICA PROFESIONAL

Esta fase es prioritaria.

Quiero que la calidad gráfica se aproxime a un simulador moderno de hardware, no a una colección de primitivas tridimensionales.

6.1. Ordenador completo

Construye una escena de ordenador con:

- Chasis.
- Placa base.
- Procesador.
- Memoria RAM.
- GPU.
- Almacenamiento.
- Refrigeración.
- Fuente de alimentación.
- Conectores.
- Cables.
- Periféricos.

Permite:

- Rotar.
- Acercar.
- Alejar.
- Seleccionar.
- Ocultar.
- Aislar.
- Separar componentes.
- Vista explosionada.
- Vista transparente.
- Vista superior.
- Vista lateral.
- Vista técnica.
- Vista libre.

6.2. Placa base realista

Utiliza como referencia placas ATX y Mini-ITX modernas.

Implementa o reutiliza componentes de calidad:

- PCB multicapa.
- Pistas.
- Vías.
- Pads.
- Planos de cobre.
- Máscara de soldadura.
- Serigrafía.
- Resistencias SMD.
- Condensadores.
- Bobinas.
- MOSFET.
- VRM.
- Chips.
- Zócalo de CPU.
- DIMM.
- PCIe.
- M.2.
- SATA.
- USB.
- Ethernet.
- Audio.
- Alimentación.
- Disipadores.
- Tornillos.
- Soldaduras.
- Contactos metálicos.

No distribuyas componentes arbitrariamente.

La representación debe ser visualmente plausible y coherente con la placa simulada.

6.3. Biblioteca de modelos

Crea un catálogo reutilizable de componentes.

Cada componente debe disponer de:

- Identificador.
- Nombre.
- Categoría.
- Modelo 3D.
- Materiales.
- Dimensiones.
- Anclajes.
- Conexiones.
- Nivel de detalle.
- Información educativa.
- Estado de simulación.
- Licencia y procedencia.

Utiliza Blender como herramienta de apoyo si está disponible y resulta útil.

Si no está instalado, evalúa su instalación local y solicita autorización cuando sea necesaria.

Prioriza:

- glTF/GLB.
- Geometría compartida.
- Instancing.
- Texturas comprimidas.
- PBR.
- Normal maps.
- Roughness maps.
- Metalness maps.
- Baking.
- LOD.
- Culling.

6.4. Iluminación y materiales

Diferencia físicamente:

- Cobre.
- Aluminio.
- Soldadura.
- Oro.
- Plástico.
- Cerámica.
- Fibra de vidrio.
- Silicio.
- Vidrio.
- Metal pintado.

Utiliza iluminación de estudio y materiales PBR.

Evita:

- Negros aplastados.
- Reflejos exagerados.
- Materiales idénticos.
- Exceso de neones.
- Texturas repetitivas.
- Superficies artificialmente perfectas.

Reserva el color informativo para estados simulados.

6.5. Niveles de detalle

Implementa calidad adaptable:

- Baja.
- Media.
- Alta.
- Macro.

La calidad debe poder cambiarse manualmente y, si resulta fiable, automáticamente.

No cargues todos los recursos al iniciar.

Implementa:

- Carga progresiva.
- Carga diferida.
- Precarga de recursos.
- Cancelación.
- Cachés.
- Liberación de memoria.
- Recursos compartidos.
- Detección de capacidades gráficas.

6.6. Visualización del interior del chip

Separa:

- Representación física.
- Arquitectura funcional.
- Matriz de silicio.
- Interconexiones.
- Regiones.
- Cachés.
- ALU.
- Registros.
- Unidades de control.
- Pipeline.

No afirmes reproducir la distribución física de una CPU comercial si se trata de una ilustración.

6.7. Transistores y semiconductores

Mejora:

- MOSFET planar.
- CMOS.
- NAND.
- NOR.
- SRAM.
- FinFET ilustrativo.
- Cortes transversales.
- Transparencias.
- Capas.
- Materiales.
- Etiquetas.
- Tensiones.
- Corrientes.
- Estados.

El FinFET no debe presentarse como simulación física real si el motor no lo soporta.

Distingue visualmente:

- Simulación real.
- Aproximación.
- Ilustración.
- Animación conceptual.

---

7. FASE 4 — NAVEGACIÓN MULTIESCALA

Implementa una navegación coherente entre:

1. Ordenador completo.
2. Placa base.
3. Componente.
4. Procesador.
5. Arquitectura interna.
6. Unidad funcional.
7. Circuito.
8. Puerta lógica.
9. Transistor.
10. Estructura semiconductora.

La transición debe:

- Mantener el contexto.
- Explicar el cambio de escala.
- Enfocar el componente seleccionado.
- Permitir volver atrás.
- Conservar la configuración.
- Evitar pérdidas de estado.
- No fingir un zoom físicamente continuo cuando se trate de modelos diferentes.

Cada nivel debe tener cámara, iluminación, controles y representación adecuados.

---

8. FASE 5 — MEJORA DEL MOTOR DE SIMULACIÓN RUST

Audita y amplía el motor existente.

Debe contemplar:

- Registros.
- PC.
- SP.
- Memoria.
- RAM.
- ROM.
- MMIO.
- Buses.
- Interrupciones.
- Excepciones.
- Cachés.
- Jerarquía de memoria.
- Periféricos.
- Temporizadores.
- Entrada y salida.
- Pipeline.
- Hazards.
- Forwarding.
- Stalls.
- Branches.
- ALU.
- Unidad de control.

No implementes todo indiscriminadamente.

Prioriza las capacidades necesarias para ejecutar programas completos en la arquitectura educativa.

Define una API estable entre Rust/WASM y TypeScript.

Separa:

- Simulación.
- Depuración.
- Trazas.
- Eventos educativos.
- Renderizado.
- Persistencia.

8.1. Rendimiento

El motor debe poder funcionar sin interfaz gráfica.

La ejecución máxima debe poder desactivar o reducir:

- Actualización gráfica.
- Eventos no necesarios.
- Animaciones.
- Capturas de estado.
- Frecuencia de comunicación.

Mantén determinismo.

Añade benchmarks reproducibles.

---

9. FASE 6 — EVENTOS DE SIMULACIÓN Y TRAZABILIDAD

Esta es una de las fases más importantes.

Crea un sistema de eventos estructurados que permita saber qué ocurre en el motor.

Ejemplos:

- InstructionFetched.
- InstructionDecoded.
- RegisterRead.
- RegisterWritten.
- AluOperation.
- MemoryRead.
- MemoryWrite.
- CacheHit.
- CacheMiss.
- BranchTaken.
- PipelineStall.
- InterruptRaised.
- ExceptionRaised.
- PeripheralRead.
- PeripheralWrite.

Cada evento debe poder incluir:

- Identificador.
- Ciclo.
- Timestamp lógico.
- Componente origen.
- Componente destino.
- Valores anteriores.
- Valores nuevos.
- Dirección.
- Instrucción.
- Estado.
- Metadatos educativos.

No emitas todos los eventos indiscriminadamente a máxima velocidad.

Permite:

- Filtrar.
- Agrupar.
- Resumir.
- Pausar.
- Inspeccionar.
- Reproducir.
- Exportar.
- Limitar memoria.

Estos eventos alimentarán la interfaz, las explicaciones y las animaciones.

---

10. FASE 7 — EDITOR INTEGRAL DE PROYECTOS

Investiga Monaco Editor y CodeMirror.

Elige según:

- Tamaño.
- Funcionalidad.
- Accesibilidad.
- Rendimiento.
- Integración.
- Mantenimiento.

Implementa:

- Explorador de archivos.
- Crear archivos.
- Crear carpetas.
- Renombrar.
- Eliminar.
- Editar.
- Guardar.
- Autoguardado configurable.
- Deshacer.
- Rehacer.
- Búsqueda.
- Sustitución.
- Pestañas.
- Resaltado de sintaxis.
- Números de línea.
- Diagnósticos.
- Errores.
- Importación.
- Exportación.

Formatos iniciales:

- ASM.
- C.
- JSON.
- TOML.
- Markdown.
- TXT.
- HDL, si se incorpora.

Estructura de proyecto de ejemplo:

mi-computador/
├── hardware/
├── firmware/
├── circuits/
├── programs/
├── operating-system/
├── experiments/
└── README.md

No ejecutes código arbitrario en el hilo principal de la interfaz.

---

11. FASE 8 — SISTEMA DE ARCHIVOS VIRTUAL

Diseña una abstracción independiente del almacenamiento.

Evalúa:

- IndexedDB.
- OPFS.
- LightningFS.
- BrowserFS.
- Implementación propia.

Implementa:

- Archivos.
- Directorios.
- Metadatos.
- Lectura.
- Escritura.
- Eliminación.
- Renombrado.
- Importación.
- Exportación.
- Snapshots.
- Recuperación.

Distingue:

1. Sistema de archivos del proyecto AsturIA Silicon.
2. Sistema de archivos del sistema operativo invitado.
3. Almacenamiento persistente del navegador.
4. Disco virtual de la máquina emulada.

No confundas estos sistemas.

Permite exportar proyectos y discos virtuales cuando sea técnicamente viable.

No accedas automáticamente al sistema de archivos real del usuario.

---

12. FASE 9 — ENSAMBLADOR, COMPILACIÓN Y EJECUCIÓN DE PROGRAMAS

Amplía el entorno actual.

Permite:

- Editar ensamblador.
- Ensamblar.
- Ejecutar.
- Depurar.
- Breakpoints.
- Step.
- Step into.
- Step over cuando proceda.
- Reset.
- Inspección de registros.
- Inspección de memoria.
- Desensamblado.
- Trazas.

Evalúa la compilación de C a RISC-V.

Investiga toolchains WASM y alternativas que puedan funcionar en navegador.

No incorpores un compilador pesado sin medirlo.

Si una compilación completa en navegador no resulta viable inicialmente, documenta las alternativas sin inventar una solución.

El objetivo final es:

Código fuente
     ↓
Compilación
     ↓
Ensamblador
     ↓
Código máquina
     ↓
Ejecución
     ↓
Visualización de CPU y memoria

---

13. FASE 10 — SISTEMA DE EXPLICACIONES DIDÁCTICAS

No quiero simples textos estáticos debajo del simulador.

Quiero un sistema de explicaciones vinculado a lo que realmente está ocurriendo.

Cada componente debe disponer de:

- Qué es.
- Para qué sirve.
- Cómo funciona.
- Con qué se conecta.
- Qué ocurre en el estado actual.
- Valores relevantes.
- Nivel de dificultad.
- Ejemplos.
- Errores frecuentes.
- Experimentos propuestos.

13.1. Niveles de explicación

- Principiante.
- Intermedio.
- Avanzado.
- Técnico.

13.2. Explicaciones dinámicas

Ejemplo:

El usuario ejecuta una suma.

El sistema explica:

- Qué instrucción se ha buscado.
- Cómo se ha decodificado.
- Qué registros se leen.
- Qué operación realiza la ALU.
- Dónde se almacena el resultado.

Las explicaciones deben obtener los valores del motor, no inventarlos.

13.3. Modos de aprendizaje

- Exploración libre.
- Tutorial guiado.
- Experimento.
- Lección.
- Depuración.
- Examen.
- Reto.

13.4. Formato de contenidos

Utiliza Markdown y un formato estructurado para asociar explicaciones a eventos.

Ejemplo:

{
  "id": "cpu.add.execute",
  "event": "AluOperation",
  "level": "beginner",
  "title": "La CPU realiza una suma",
  "template": "La ALU suma {left} y {right}.",
  "variables": ["left", "right", "result"]
}

Añade validación para evitar explicaciones incompatibles con los eventos reales.

---

14. FASE 11 — SISTEMA DE ARRANQUE DEL COMPUTADOR

Crea una experiencia educativa del proceso de arranque.

Distingue claramente entre:

- Secuencia didáctica del motor propio.
- Firmware realmente ejecutado en una máquina virtual.
- Animaciones conceptuales.

Representa:

1. Encendido.
2. Reset.
3. Inicialización de CPU.
4. Firmware.
5. Inicialización de memoria.
6. Enumeración de dispositivos.
7. Selección del dispositivo de arranque.
8. Cargador.
9. Kernel.
10. Inicialización del sistema.
11. Terminal o escritorio.

No afirmes que una secuencia simplificada reproduce todos los detalles de UEFI o BIOS reales.

Implementa primero la secuencia educativa.

Después conecta las explicaciones a eventos reales de la máquina virtual cuando estén disponibles.

---

15. FASE 12 — INTEGRACIÓN DE v86 Y SISTEMAS OPERATIVOS REALES

Esta fase debe realizarse mediante una prueba de concepto aislada antes de la integración.

15.1. Prueba de concepto

Investiga v86:

- Licencia.
- API.
- WASM.
- Compatibilidad.
- Tamaño.
- Memoria.
- Persistencia.
- Snapshots.
- Disco.
- Pantalla.
- Teclado.
- Ratón.
- Red.
- Arranque.
- Seguridad.

Crea una máquina virtual de prueba con un Linux ligero y redistribuible.

No descargues imágenes sin comprobar su licencia.

15.2. Integración

Si la prueba resulta satisfactoria, crea un adaptador independiente.

Permite:

- Arrancar.
- Pausar.
- Reiniciar.
- Apagar.
- Guardar estado.
- Restaurar.
- Configurar RAM.
- Configurar disco.
- Montar imágenes autorizadas.
- Pantalla virtual.
- Teclado.
- Ratón.
- Terminal.

La máquina virtual debe cargarse únicamente cuando el usuario la abra.

15.3. Sistemas iniciales

Prioridad:

1. Linux mínimo.
2. Alpine Linux.
3. Buildroot personalizado.
4. FreeDOS.
5. ReactOS.
6. Otros sistemas compatibles.

Windows propietario queda como fase de investigación, no como dependencia inicial.

No prometas compatibilidad con Windows moderno si el emulador no puede ofrecerla.

15.4. Seguridad

- Máquina aislada.
- Sin acceso automático a archivos reales.
- Red desactivada por defecto o explícitamente controlada.
- Límites de memoria.
- Límites de almacenamiento.
- Cancelación.
- Reinicio seguro.
- Importaciones controladas.

---

16. FASE 13 — EXPLICACIONES DEL SISTEMA OPERATIVO

Añade lecciones interactivas sobre:

- BIOS.
- UEFI.
- Bootloader.
- Kernel.
- Memoria virtual.
- Procesos.
- Hilos.
- Planificación.
- Interrupciones.
- Syscalls.
- Sistema de archivos.
- Drivers.
- Shell.
- Permisos.
- Entrada y salida.

Ejemplos:

- Arrancar Linux.
- Crear un archivo.
- Leer un archivo.
- Crear un directorio.
- Ejecutar un programa.
- Inspeccionar procesos.
- Cambiar permisos.
- Compilar un programa.
- Observar una llamada al sistema.

No atribuyas al motor educativo eventos internos de Linux que no hayan sido capturados.

Cuando no exista instrumentación real, indica que se trata de una explicación conceptual.

---

17. FASE 14 — CONEXIÓN ENTRE SOFTWARE Y HARDWARE

Construye experimentos completos que relacionen:

- Código fuente.
- Ensamblador.
- Instrucciones.
- Registros.
- ALU.
- Cachés.
- RAM.
- Entrada/salida.
- Sistema operativo.

Ejercicios iniciales:

1. Sumar dos números.
2. Copiar un bloque de memoria.
3. Recorrer un array.
4. Comparar caché activa y desactivada.
5. Ejecutar un salto condicional.
6. Provocar un hazard.
7. Gestionar una interrupción.
8. Leer un dispositivo.
9. Crear un archivo en Linux.
10. Ejecutar un programa dentro de Linux.

No todos los ejercicios deben ejecutarse en el mismo motor.

Identifica si se ejecutan en:

- Simulador educativo RISC-V.
- Máquina virtual x86.
- Máquina virtual RISC-V futura.
- Representación conceptual.

---

18. FASE 15 — INTERFAZ PROFESIONAL

Diseña una interfaz moderna con:

- Barra superior compacta.
- Navegación jerárquica.
- Explorador de archivos.
- Editor.
- Escena 3D.
- Panel contextual.
- Terminal.
- Consola.
- Registros.
- Memoria.
- Explicaciones.
- Controles de ejecución.
- Línea temporal.
- Configuración.

Permite:

- Redimensionar paneles.
- Ocultar paneles.
- Restaurar distribución.
- Pantalla completa.
- Modo aprendizaje.
- Modo desarrollador.
- Modo hardware.
- Modo sistema operativo.

No intentes mostrar toda la información simultáneamente.

Adapta la interfaz a escritorio, tablet y móvil.

---

19. FASE 16 — PERSISTENCIA Y PROYECTOS EDITABLES

Permite guardar:

- Configuración hardware.
- Estado de simulación.
- Código fuente.
- Archivos.
- Lecciones.
- Preferencias.
- Posición de cámara.
- Distribución de paneles.
- Breakpoints.
- Snapshots.
- Estado de máquina virtual.

Permite exportar e importar proyectos.

Define un formato versionado:

.astur-silicon

Puede ser un ZIP con manifiesto y archivos estructurados.

Incluye:

- Versión.
- Arquitectura.
- Dependencias.
- Archivos.
- Configuración.
- Recursos.
- Metadatos.

Valida siempre los proyectos importados.

---

20. FASE 17 — RENDIMIENTO Y OPTIMIZACIÓN

Establece presupuestos de rendimiento.

Mide:

- Tiempo de arranque.
- Primera escena visible.
- Escena completa.
- Compilación WASM.
- Inicialización de workers.
- Carga de modelos.
- Carga de texturas.
- Draw calls.
- Triángulos.
- FPS.
- Frame time.
- CPU.
- GPU.
- Memoria.
- Descarga.
- Caché.
- Ciclos por segundo.
- Comunicación WASM/JS.
- Máquina virtual.

Realiza mediciones repetidas.

Separa:

- Aplicación base.
- Simulador.
- Recursos 3D.
- Editor.
- Compilador.
- Máquina virtual.
- Imágenes de sistema operativo.

Utiliza:

- Lazy loading.
- Code splitting.
- Workers.
- Transferables.
- SharedArrayBuffer solo si está justificado.
- Instancing.
- LOD.
- Culling.
- Texturas comprimidas.
- Cachés.
- Renderizado bajo demanda.
- Frecuencia de actualización configurable.

No renderices cada ciclo de CPU.

---

21. FASE 18 — PRUEBAS Y VALIDACIÓN

Crea pruebas para:

- Motor Rust.
- ISA.
- Registros.
- Memoria.
- Cachés.
- Pipeline.
- Periféricos.
- Eventos.
- Editor.
- Sistema de archivos.
- Persistencia.
- Importación/exportación.
- Máquina virtual.
- Arranque.
- Explicaciones.
- Renderizador.
- Selección de componentes.
- Navegación.
- Responsive.
- Accesibilidad.

Utiliza pruebas unitarias, integración y navegador.

Añade regresiones para cada error descubierto.

Prueba Chrome y Edge.

Documenta Firefox, Safari y dispositivos reales cuando no estén disponibles.

No presentes una funcionalidad como terminada si no se ha probado.

---

22. FASE 19 — REVISIÓN INDEPENDIENTE

Después de cada fase importante, ejecuta revisiones independientes.

Revisión técnica

- Arquitectura.
- Correctitud.
- Seguridad.
- Rendimiento.
- Dependencias.
- Licencias.
- Mantenibilidad.

Revisión electrónica

- Escalas.
- Materiales.
- Componentes.
- Circuitos.
- Coherencia física.

Revisión gráfica

- Calidad visual.
- Proporciones.
- Iluminación.
- Materiales.
- Composición.
- Etiquetas.
- Fluidez.

Revisión didáctica

- Exactitud.
- Claridad.
- Nivel.
- Correspondencia con eventos.
- Diferencia entre simulación e ilustración.

Clasifica los hallazgos.

No cierres una fase con errores críticos o altos pendientes sin justificación y autorización.

---

23. FASE 20 — DOCUMENTACIÓN

Genera documentación en Markdown compatible con Obsidian.

Crea:

- README.
- Arquitectura.
- ADR.
- Manual de desarrollo.
- Manual de usuario.
- Guía de componentes.
- Guía de simulación.
- Guía de máquinas virtuales.
- Guía de lecciones.
- Guía de proyectos.
- Guía de rendimiento.
- Guía de seguridad.
- Inventario de licencias.
- Roadmap.
- Limitaciones conocidas.

Documenta lo que realmente existe.

No escribas documentación de funcionalidades hipotéticas como si estuvieran implementadas.

---

24. FASE 21 — PREPARACIÓN PARA VERCEL

Todavía no despliegues.

Prepara una compilación compatible con Vercel Hobby.

Evalúa:

- Build estático.
- Base path.
- WASM.
- Headers.
- COOP/COEP si son necesarios.
- Recursos.
- Límites de tamaño.
- Cachés.
- Rutas.
- Service Worker.
- Imágenes de disco.
- Licencias.
- Seguridad.

No incluyas imágenes de sistemas operativos enormes dentro del bundle principal.

No añadas backend, funciones serverless ni consumo de CPU en Vercel sin necesidad.

Documenta la futura publicación en:

"sim.asturi.es"

---

25. ORDEN DE EJECUCIÓN OBLIGATORIO

No intentes implementar las 21 fases simultáneamente.

Sigue este orden:

Bloque A — Fundamentos

- Fase 0.
- Fase 1.
- Fase 2.

Bloque B — Calidad visual

- Fase 3.
- Fase 4.

Bloque C — Núcleo observable

- Fase 5.
- Fase 6.

Bloque D — Entorno editable

- Fase 7.
- Fase 8.
- Fase 9.

Bloque E — Educación

- Fase 10.
- Fase 11.

Bloque F — Sistema operativo real

- Fase 12.
- Fase 13.

Bloque G — Integración completa

- Fase 14.
- Fase 15.
- Fase 16.

Bloque H — Consolidación

- Fase 17.
- Fase 18.
- Fase 19.
- Fase 20.
- Fase 21.

Cada bloque debe tener:

- Plan.
- Implementación.
- Pruebas.
- Revisión.
- Correcciones.
- Mediciones.
- Documentación.
- Informe.

No avances arrastrando problemas importantes sin registrarlos.

---

26. PRIMER ENTREGABLE OBLIGATORIO

En esta sesión comienza por:

1. Verificar repositorio.
2. Configurar subagentes.
3. Auditar proyecto.
4. Investigar proyectos GitHub.
5. Crear matriz comparativa.
6. Identificar qué podemos reutilizar.
7. Diseñar arquitectura.
8. Crear roadmap detallado.
9. Construir pruebas de concepto aisladas para:
   - Gráficos 3D de hardware.
   - Placa base.
   - v86 con Linux ligero.
   - Editor de archivos.

No integres todavía estas pruebas en producción sin demostrar que funcionan.

Genera:

- "docs/ROADMAP_INTEGRAL.md"
- "docs/ARQUITECTURA_INTEGRAL.md"
- "docs/research/COMPARATIVA_PROYECTOS.md"
- "docs/research/LICENCIAS.md"
- "docs/POC_RESULTADOS.md"

El roadmap debe reflejar dependencias reales, estimaciones, riesgos, criterios de aceptación y funcionalidades aplazadas.

---

27. DEFINICIÓN DE TERMINADO

Una fase solo está terminada cuando:

- Está implementada.
- Está integrada cuando corresponda.
- Está probada.
- No rompe funcionalidades anteriores.
- Está documentada.
- Está medida.
- Ha sido revisada.
- Sus limitaciones son explícitas.
- No contiene afirmaciones falsas.
- Puede utilizarse desde la aplicación.
- Su estado queda registrado.

No llames completo a un proyecto que únicamente contiene prototipos.

---

28. COMUNICACIÓN Y AUTONOMÍA

Puedes trabajar de manera autónoma dentro del repositorio autorizado.

No necesitas pedirme permiso para cada lectura, búsqueda, análisis o prueba local segura.

Sí necesitas autorización expresa para:

- Commits.
- Push.
- Despliegues.
- Releases.
- Modificaciones de otros proyectos.
- Instalaciones globales innecesarias.
- Distribución de recursos cuya licencia no esté clara.
- Acciones externas irreversibles.

Cuando encuentres un bloqueo:

1. Investiga.
2. Intenta alternativas razonables.
3. Documenta el problema.
4. Propón una solución.
5. Continúa con tareas independientes cuando sea posible.

No me preguntes decisiones técnicas menores que puedas resolver con pruebas y mediciones.

No simules resultados.

No inventes compatibilidades.

No afirmes haber ejecutado pruebas que no hayas ejecutado.

---

29. OBJETIVO FINAL

AsturIA Silicon debe convertirse en una plataforma que permita comprender un computador desde sus componentes físicos y electrónicos hasta el sistema operativo y los programas.

Debe ser:

- Realista visualmente.
- Técnicamente rigurosa.
- Interactiva.
- Editable.
- Didáctica.
- Modular.
- Determinista cuando corresponda.
- Eficiente.
- Extensible.
- Accesible.
- Transparente respecto a sus limitaciones.

Quiero poder abrir un ordenador, seleccionar una pieza, comprender su función, observar su funcionamiento, ejecutar código, inspeccionar instrucciones, arrancar Linux, editar archivos y aprender qué está ocurriendo en cada momento.

No construyas un videojuego que aparente ser un simulador.

Construye un simulador educativo integral con gráficos profesionales y subsistemas reales siempre que sea técnicamente viable.

Empieza ahora por la auditoría, la investigación de GitHub y las pruebas de concepto.
