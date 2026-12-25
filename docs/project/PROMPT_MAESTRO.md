---
title: Prompt maestro
fecha: 2026-12-25
tags: [alcance]
---

> Encargo vigente del usuario, copiado sin cambios. Plan y estado: [[PLAN_INTEGRACION]].

document:
ASTURIA SILICON — PROMPT MAESTRO

Transformación en un laboratorio universitario integral de Ingeniería de Computadores y Sistemas Operativos

Actúa como arquitecto principal de software, ingeniero de sistemas, especialista en arquitectura de computadores, desarrollador de emuladores, experto en visualización 3D y diseñador de plataformas educativas universitarias.

Tu misión es transformar el proyecto existente AsturIA Silicon en un laboratorio interactivo de nivel universitario, con una experiencia visual y didáctica extraordinariamente completa.

No quiero una simple aplicación que muestre componentes de un ordenador, un editor de código independiente o una máquina virtual incrustada en una web.

Quiero un entorno integrado en el que un estudiante pueda pasar desde un programa hasta los fenómenos físicos y lógicos que permiten ejecutarlo, comprender cómo interviene el sistema operativo y experimentar con los mecanismos internos del ordenador.

El objetivo de calidad es ambicioso: pasar de una PoC funcional a un producto educativo profesional, visualmente sobresaliente, técnicamente riguroso, extensible y útil durante una carrera universitaria.

Concepto del producto:

«Un ordenador virtual completamente explorable, programable, observable y didáctico, desde los transistores y las puertas lógicas hasta los procesos, el kernel, los sistemas de archivos y las aplicaciones.»

---

0. REGLAS INNEGOCIABLES

0.1. Preservación del proyecto

Repositorio independiente:

"https://github.com/davidglez3/asturia_silicon.git"

Directorio de trabajo:

"C:\Proyectos\asturia-silicon"

Este proyecto es independiente de "asturi.es" y no debes modificar ese otro proyecto ni sus despliegues.

La rama de trabajo y los checkpoints actuales son:

- Rama: "checkpoint/entregable-01-integral".
- Primer checkpoint: "0b032428354c187461433d2c58ce36cff878661c".
- Segundo checkpoint: "2ae0f344e277d8cbbcaa05a6af61c098e1efbb79".
- La rama "main" de GitHub sigue en "b9975f0".

Antes de trabajar:

1. Comprueba el repositorio, la rama, el commit y el estado del árbol de trabajo.
2. Lee la documentación arquitectónica y las decisiones existentes.
3. Identifica los componentes reales y las PoC.
4. Comprueba qué está integrado y qué no.
5. Conserva los dos checkpoints.
6. No sobrescribas ni elimines trabajo existente.

Prohibido sin autorización expresa:

- Hacer commits.
- Hacer push.
- Desplegar.
- Publicar versiones.
- Modificar GitHub.
- Modificar "asturi.es".
- Eliminar PoC, datos o funcionalidades existentes.

Puedes implementar cambios locales en el repositorio de trabajo conforme a este prompt. No necesitas pedirme autorización para cada tarea ordinaria de desarrollo, pero debes respetar las puertas de decisión que se especifican más adelante.

0.2. No inventar capacidades

Distingue siempre entre:

- Simulación educativa.
- Emulación de hardware.
- Ejecución real dentro de una máquina emulada.
- Representación visual.
- Información observada directamente.
- Información inferida.
- Información no disponible.

No simules resultados reales con animaciones ficticias.

Si una conexión eléctrica no existe, no la dibujes como existente. Si una instrucción no ha pasado por una etapa del pipeline, no muestres que lo ha hecho.

Si v86 no permite conocer un estado interno de la CPU, no lo inventes.

Cada dato que se muestre debe tener una procedencia conocida.

0.3. Calidad por encima de cantidad

No quiero 50 funciones mediocres.

Prefiero subsistemas profundos, conectados, probados y visualmente excelentes.

No añadas controles decorativos que no hagan nada.

No simules interactividad mediante botones que solo cambian la apariencia.

No presentes una funcionalidad como implementada hasta haberla probado.

---

1. VISIÓN GENERAL DEL PRODUCTO

AsturIA Silicon debe convertirse en un laboratorio con los siguientes grandes subsistemas:

1. Ordenador 3D interactivo.
2. Arquitectura electrónica y digital.
3. Procesador educativo RISC-V.
4. Memoria y jerarquía de almacenamiento.
5. Buses, interconexiones y periféricos.
6. BIOS/UEFI y proceso de arranque, con el nivel de fidelidad que permita cada motor.
7. Editor de código integrado.
8. Explorador de proyectos y archivos.
9. Ensamblador y herramientas de compilación.
10. Terminal interactiva.
11. Máquina virtual Linux.
12. Laboratorio de sistemas operativos.
13. Depurador multinivel.
14. Laboratorios y prácticas universitarias.
15. Explicaciones interactivas y contextualizadas.
16. Evaluaciones, ejercicios y seguimiento del aprendizaje.
17. Comparativas entre arquitecturas y sistemas.
18. Sistema de experimentación reproducible.

Todos estos subsistemas deben formar parte de una misma experiencia, aunque internamente mantengan límites arquitectónicos claros.

---

2. ARQUITECTURA GENERAL

Mantén la separación de responsabilidades que ya se ha decidido.

2.1. Núcleo educativo

El motor educativo debe seguir siendo independiente de la representación gráfica.

Su responsabilidad es simular de forma determinista los componentes educativos:

- Procesador.
- Registros.
- ALU.
- Unidad de control.
- Pipeline.
- Memoria.
- Cachés.
- Buses.
- Periféricos.
- Interrupciones.
- Señales.
- Eventos.

La visualización debe consumir los resultados del motor.

Nunca permitas que una animación modifique artificialmente el estado del procesador.

2.2. Motor de emulación

Mantén v86 como primer motor para ejecutar Linux x86 de 32 bits, según las capacidades reales de la PoC.

No supongas que permite ejecutar cualquier sistema operativo o arquitectura.

Diseña una abstracción de motores sustituibles para permitir estudiar posteriormente:

- x86-64.
- RISC-V con Linux.
- Otros entornos de emulación.
- Otros simuladores de arquitectura.

Investiga las alternativas antes de integrarlas.

No incorpores un motor nuevo únicamente por añadir una opción al menú.

2.3. Capa de eventos

El contrato de eventos es una pieza fundamental.

Define y documenta un sistema común para representar:

- Instrucciones.
- Cambios de registros.
- Lecturas y escrituras de memoria.
- Accesos a caché.
- Cambios de etapa del pipeline.
- Saltos.
- Excepciones.
- Interrupciones.
- Accesos a dispositivos.
- Cambios de contexto.
- Eventos del sistema operativo cuando el motor los exponga.

Cada evento debe tener:

- Identificador.
- Marca temporal o ciclo lógico.
- Subsistema de origen.
- Tipo.
- Datos relevantes.
- Procedencia.
- Nivel de confianza.
- Relaciones con eventos anteriores o posteriores, cuando proceda.

Diseña trazas configurables para controlar el coste de instrumentación.

Los niveles de observación deben permitir equilibrar rendimiento y detalle.

La optimización puede reducir información opcional, pero jamás alterar el significado de un evento.

No empieces a construir explicaciones educativas completas hasta demostrar que este contrato es fiable.

---

3. ORDENADOR 3D: REALISMO PROFESIONAL

Este es uno de los pilares del proyecto.

No quiero una placa que parezca un esquema universitario con cajas de colores.

Quiero un ordenador reconocible, detallado, realista y visualmente atractivo, con materiales, componentes, proporciones y conexiones coherentes.

3.1. Ordenador completo

Construye una representación modular de un ordenador que incluya:

- Placa base micro-ATX.
- Socket del procesador.
- CPU.
- VRM.
- Condensadores.
- MOSFET.
- Bobinas.
- Chipset cuando corresponda a la arquitectura representada.
- Ranuras DIMM.
- Módulos RAM.
- Ranuras PCIe.
- Tarjeta gráfica.
- Conectores SATA.
- Conectores M.2.
- BIOS/UEFI representada según el nivel de simulación.
- Batería CMOS.
- Conectores de alimentación ATX.
- Conectores del panel frontal.
- USB.
- Ethernet.
- Audio.
- Ventiladores.
- Disipadores.
- Sistema de refrigeración.
- Fuente de alimentación.
- Almacenamiento.
- Caja y paneles.

Los componentes deben tener dimensiones y posiciones coherentes.

No coloques conectores o circuitos donde no tengan sentido físico.

3.2. Modelado híbrido

Aplica la decisión del ADR-015:

- Geometría procedural para componentes repetitivos o paramétricos.
- Modelos 3D profesionales para elementos complejos.
- Materiales PBR.
- Texturas apropiadas.
- Normal maps y roughness maps cuando aporten valor.
- Iluminación realista.
- Sombras.
- Reflejos controlados.
- Ambient occlusion cuando sea viable.
- LOD.
- Instancing.
- Carga diferida.
- Optimización de geometría.

Los modelos externos deben tener licencias compatibles y documentadas.

No utilices modelos sin conocer sus condiciones de distribución.

3.3. Interacción 3D

El usuario debe poder:

- Rotar libremente el ordenador.
- Acercar y alejar.
- Seleccionar componentes.
- Ocultar y mostrar elementos.
- Desmontar virtualmente el equipo.
- Explorar la placa por capas.
- Aislar subsistemas.
- Ver conexiones.
- Seleccionar componentes y consultar sus características.
- Comparar piezas.
- Volver a una vista general.

Al seleccionar una CPU, debe poder explorarla.

Al seleccionar RAM, debe poder acceder a sus bancos y organización interna.

Al seleccionar un bus, debe poder observar su recorrido y actividad.

3.4. Niveles de visualización L0-L4

Implementa un sistema coherente de profundidad:

- L0 — Ordenador completo: caja, placa y componentes.
- L1 — Subsistemas: CPU, memoria, alimentación, buses y periféricos.
- L2 — Componentes internos: unidades funcionales y circuitos.
- L3 — Lógica digital: registros, ALU, puertas, señales y control.
- L4 — Nivel electrónico: transistores, celdas, conexiones y comportamiento simplificado.

El cambio de nivel debe ser visualmente fluido.

El estudiante debe comprender dónde se encuentra y cómo se relaciona el nivel actual con el anterior.

No muestres una simulación de transistor si solo estás mostrando una representación conceptual.

---

4. ELECTRÓNICA Y LÓGICA DIGITAL

Quiero un laboratorio que permita aprender electrónica digital desde cero.

Incluye:

- Bits.
- Niveles lógicos.
- Señales 0 y 1.
- Estados Z y X.
- Puertas AND, OR, NOT, XOR, NAND y NOR.
- Tablas de verdad.
- Álgebra de Boole.
- Circuitos combinacionales.
- Multiplexores.
- Decodificadores.
- Codificadores.
- Sumadores.
- Restadores.
- Comparadores.
- Flip-flops.
- Registros.
- Contadores.
- Máquinas de estados.
- Circuitos secuenciales.
- SRAM.
- DRAM.
- Memorias y buses.

Permite construir circuitos sencillos y observar su funcionamiento.

El usuario debe poder modificar entradas y ver cómo cambia la salida.

Debe poder consultar la tabla de verdad y la representación gráfica simultáneamente.

Cuando cambie una señal, resalta el camino de propagación.

Incluye tiempos de propagación y retardos cuando el modelo los contemple.

No confundas una simulación lógica ideal con un circuito electrónico físicamente preciso.

---

5. PROCESADOR EDUCATIVO RISC-V

Conserva y amplía el motor RISC-V existente.

5.1. Arquitectura

Incluye:

- Registros generales.
- PC.
- IR.
- ALU.
- Unidad de control.
- Banco de registros.
- Unidad de carga y almacenamiento.
- Saltos.
- Decodificador.
- Memoria de instrucciones.
- Memoria de datos.
- Interconexiones.

Mantén separados los modelos multiciclo y pipeline.

Implementa o amplía la compatibilidad con RV32I conforme a la especificación correspondiente.

Documenta las instrucciones realmente soportadas.

5.2. Pipeline

Representa visualmente las etapas:

- IF.
- ID.
- EX.
- MEM.
- WB.

Permite estudiar:

- Dependencias de datos.
- Hazards.
- Forwarding.
- Stalls.
- Branches.
- Predicción de saltos, cuando esté implementada.
- Burbujas.
- Riesgos estructurales.
- Cambios de rendimiento.

El estudiante debe poder avanzar ciclo a ciclo y observar qué ocurre con cada instrucción.

No dibujes forwarding si el motor no lo ha producido.

5.3. Depuración

Ofrece tres niveles:

1. Ejecución por instrucción.
2. Ejecución por ciclo.
3. Ejecución por microfase o etapa interna.

Permite:

- Breakpoints.
- Watchpoints.
- Inspeccionar registros.
- Inspeccionar memoria.
- Ver instrucciones.
- Seguir dependencias.
- Consultar el historial.
- Retroceder cuando el motor permita reversibilidad.
- Comparar ejecuciones.

Incluye un modo de ejecución continua y otro paso a paso.

5.4. Rendimiento

Muestra:

- CPI.
- IPC cuando sea aplicable.
- Ciclos.
- Instrucciones ejecutadas.
- Stalls.
- Aciertos y fallos de caché.
- Tiempo de ejecución.
- Coste de instrumentación.

Distingue datos reales del motor de estimaciones.

---

6. MEMORIA Y JERARQUÍA

Construye un laboratorio visual de memoria.

Incluye:

- Registros.
- Caché L1.
- Caché L2.
- Caché L3 cuando el modelo lo contemple.
- RAM.
- Memoria virtual.
- Paginación.
- TLB.
- Tabla de páginas.
- Direcciones virtuales y físicas.
- Fragmentación.
- Localidad espacial y temporal.
- Reemplazo de líneas.
- Escritura inmediata y diferida.
- Coherencia de caché, cuando se implemente un modelo multiprocesador.

Permite modificar parámetros:

- Tamaño de caché.
- Tamaño de línea.
- Asociatividad.
- Política de reemplazo.
- Latencia.
- Tamaño de memoria.

El estudiante debe poder ejecutar el mismo programa con configuraciones diferentes y comparar resultados.

Representa gráficamente las direcciones, traducciones y accesos.

Incluye ejemplos de page faults y TLB misses.

No presentes coherencia de caché multiprocesador como funcionalidad implementada si todavía no existe un modelo que la sustente.

---

7. EDITOR DE CÓDIGO: IDE INTEGRADO

La PoC de CodeMirror 6 debe evolucionar hasta convertirse en el editor principal de AsturIA Silicon.

No quiero mantener un editor separado sin conexión con el resto del entorno.

7.1. Interfaz

Diseña un IDE profesional con:

- Explorador de archivos.
- Árbol de directorios.
- Pestañas de archivos.
- Editor central.
- Consola inferior.
- Terminal.
- Panel de problemas.
- Panel de depuración.
- Panel de variables.
- Panel de registros.
- Panel de memoria.
- Panel de salida.

La interfaz debe ser configurable y redimensionable.

Permite guardar y restaurar distribuciones de paneles.

Incluye tema oscuro y claro.

No recargues la aplicación al cambiar de pestaña o realizar operaciones.

La actualización de la interfaz debe ser reactiva y conservar el estado de cada panel.

7.2. Lenguajes

Mantén:

- Ensamblador RISC-V.
- C.
- Rust.

Añade soporte de edición para otros lenguajes cuando tenga sentido, por ejemplo:

- C++.
- Python.
- Shell.
- Makefiles.
- JSON.
- YAML.

Distingue entre resaltado de sintaxis, análisis estático, autocompletado, compilación y ejecución.

No anuncies soporte de compilación para un lenguaje si no existe un compilador real disponible.

7.3. Funcionalidades del editor

Incluye:

- Autocompletado.
- Resaltado de sintaxis.
- Diagnósticos.
- Navegación entre símbolos.
- Búsqueda global.
- Reemplazo.
- Formateo cuando haya herramientas disponibles.
- Múltiples archivos.
- Gestión de proyectos.
- Historial de cambios.
- Guardado automático configurable.
- Recuperación de sesiones.
- Atajos de teclado.
- Minimap si aporta valor.
- Comparación de archivos.
- Gestión de errores.

La persistencia de IndexedDB de la PoC debe evolucionar de forma segura y versionada.

7.4. Compilación y ejecución

Diseña una cadena real:

Código fuente → compilador → ensamblador → objeto → enlazador → ejecutable → ejecución.

Para RISC-V:

- Ensamblador.
- Ensamblado.
- Desensamblado.
- Compilación C cuando haya toolchain real.
- Enlazado.
- Carga en el simulador.
- Ejecución.
- Depuración.

Para Rust:

- Compilación únicamente cuando exista un toolchain y un target compatibles.
- Errores reales.
- Dependencias controladas.
- Ejecución en el entorno soportado.

No simules una compilación que no se ha producido.

7.5. Proyectos

Crea un formato de proyecto versionado y documentado.

Debe permitir:

- Guardar proyectos.
- Importarlos.
- Exportarlos.
- Gestionar carpetas.
- Mantener metadatos.
- Gestionar archivos.
- Recuperar proyectos.
- Validar rutas.
- Evitar path traversal.
- Limitar tamaños.
- Detectar archivos no permitidos.

Nunca ejecutes automáticamente código importado.

---

8. TERMINAL INTEGRADA

La terminal debe ser una pieza central del entorno.

No quiero una terminal decorativa que imite comandos.

Debe conectarse al entorno de ejecución correspondiente.

8.1. Terminal educativa

Debe permitir trabajar con:

- Archivos.
- Directorios.
- Programas.
- Compilación.
- Ejecución.
- Herramientas de depuración.
- Herramientas de arquitectura.

Cuando un comando pertenezca a una herramienta educativa, debe mostrar resultados coherentes con el motor.

8.2. Terminal Linux

Integra la terminal con la máquina Linux ejecutada mediante v86.

Permite trabajar con:

- Shell.
- Procesos.
- Archivos.
- Directorios.
- Permisos.
- Usuarios.
- Servicios disponibles.
- Herramientas de diagnóstico.
- Compilación si las herramientas están instaladas.

La terminal debe reflejar el estado real de la máquina emulada.

8.3. Archivos compartidos

Diseña una estrategia explícita de intercambio de archivos entre:

- Editor.
- Entorno educativo.
- Máquina Linux.
- Proyectos del usuario.

No asumas que todos comparten el mismo sistema de archivos.

Implementa adaptadores y operaciones de importación/exportación cuando sea necesario.

Evita sincronizaciones silenciosas que puedan sobrescribir archivos.

---

9. LINUX Y SISTEMAS OPERATIVOS

La PoC de v86 debe convertirse en un laboratorio educativo integrado.

Linux debe ser un sistema invitado real ejecutado dentro del emulador, no una animación que representa un sistema operativo.

9.1. Máquina virtual

Integra:

- Arranque.
- Estado de ejecución.
- Reinicio.
- Apagado cuando proceda.
- Consola.
- Terminal.
- Sistema de archivos.
- Imágenes de sistema.
- Persistencia.
- Gestión de memoria disponible.
- Gestión de recursos.
- Estado del emulador.

La descarga de imágenes debe gestionarse con controles de integridad, versión, procedencia y licencia.

El funcionamiento offline debe conservarse cuando los recursos estén disponibles localmente.

9.2. Observabilidad

Construye un panel de observación independiente del simulador RISC-V.

Debe mostrar, cuando el sistema invitado o el emulador lo expongan:

- Procesos.
- PID y PPID.
- Estados.
- Árbol de procesos.
- Uso de memoria.
- Información de memoria virtual.
- Llamadas al sistema.
- Cambios de contexto.
- Interrupciones.
- Actividad de entrada/salida.
- Sistema de archivos.
- Información de planificación disponible.

Diferencia entre:

- Datos observados en Linux.
- Datos proporcionados por v86.
- Datos inferidos.
- Datos que no están disponibles.

No afirmes conocer la ejecución interna de la CPU emulada si v86 no ofrece esa información.

9.3. Laboratorio de Sistemas Operativos

Debe permitir estudiar los conceptos fundamentales y avanzados.

Procesos e hilos

- Creación de procesos.
- Estados.
- PCB.
- Cambio de contexto.
- Hilos.
- Concurrencia.
- Comunicación entre procesos.
- Sincronización.

Planificación

- FCFS.
- SJF.
- SRTF.
- Round Robin.
- Prioridades.
- Multilevel Queue.
- Multilevel Feedback Queue.

Permite modificar parámetros y comparar:

- Tiempo de espera.
- Tiempo de retorno.
- Tiempo de respuesta.
- Throughput.
- Equidad.
- Tiempo de CPU.

Incluye diagramas de Gantt interactivos.

Sincronización

- Mutex.
- Semáforos.
- Monitores.
- Variables de condición.
- Secciones críticas.
- Race conditions.
- Deadlocks.
- Livelocks.
- Starvation.

Permite ejecutar experimentos controlados con ejemplos de concurrencia.

Gestión de memoria

- Asignación.
- Paginación.
- Segmentación.
- Memoria virtual.
- TLB.
- Page faults.
- Reemplazo de páginas.
- Working set.
- Thrashing.
- Copy-on-write.

Sistemas de archivos

- Inodos.
- Directorios.
- Bloques.
- Metadatos.
- Permisos.
- Enlaces.
- Journaling.
- Caché de páginas.
- Operaciones de lectura y escritura.

Entrada/salida

- Controladores.
- Interrupciones.
- Polling.
- DMA.
- Buffers.
- Colas.
- Planificación de E/S.

Kernel

- Modo usuario.
- Modo kernel.
- Llamadas al sistema.
- Excepciones.
- Interrupciones.
- Protección.
- Gestión de recursos.

Cada experimento debe distinguir entre simulación conceptual y observación del Linux real.

---

10. BIOS, UEFI Y PROCESO DE ARRANQUE

Incluye un laboratorio que explique el arranque de un ordenador.

Debe estudiar:

- Encendido.
- Inicialización.
- POST.
- Firmware.
- Selección del dispositivo.
- Bootloader.
- Carga del kernel.
- Inicialización del kernel.
- Inicialización de servicios.
- Inicio de sesión.

Representa el proceso mediante una secuencia visual y una línea temporal.

Permite inspeccionar qué ocurre en cada fase.

Si la máquina emulada no reproduce exactamente el firmware de un PC moderno, indícalo.

No presentes un arranque conceptual como una emulación completa de UEFI.

---

11. INTEGRACIÓN ENTRE CÓDIGO, HARDWARE Y SISTEMA OPERATIVO

Esta es una de las funcionalidades más importantes de todo el producto.

El estudiante debe poder seleccionar una instrucción o una operación del programa y seguir su recorrido.

Ejemplo:

1. El estudiante escribe una función en C.
2. Compila el programa con un toolchain real.
3. Inspecciona el ensamblador resultante.
4. Carga el programa en RISC-V.
5. Ejecuta una instrucción.
6. Ve el cambio del PC.
7. Observa la decodificación.
8. Sigue los operandos.
9. Observa la ALU.
10. Ve el acceso a memoria.
11. Comprueba el resultado en los registros.
12. Consulta el impacto sobre el pipeline y las cachés.

Para el entorno Linux, permite estudiar por separado cómo un proceso utiliza llamadas al sistema, memoria virtual, archivos y planificación.

No conectes artificialmente la ejecución de v86 con el estado del motor educativo RISC-V.

Cuando no exista una relación causal directa, ofrece una comparación conceptual claramente identificada.

La experiencia debe ser unificada visualmente, no falsificada técnicamente.

---

12. EXPLICACIONES EDUCATIVAS INTERACTIVAS

Quiero que AsturIA Silicon sea capaz de enseñar, no solo de mostrar.

Cada elemento debe poder explicarse desde distintos niveles de profundidad.

12.1. Panel contextual

Al seleccionar un componente, concepto o evento, debe aparecer una explicación con:

1. Qué es.
2. Para qué sirve.
3. Cómo funciona.
4. Qué elementos intervienen.
5. Qué ocurre antes.
6. Qué ocurre después.
7. Qué sucede si falla.
8. Ejemplo práctico.
9. Relación con otros conceptos.
10. Ejercicio para comprobar la comprensión.

12.2. Explicación vinculada a eventos

Las explicaciones sobre ejecuciones deben utilizar datos reales del motor.

Ejemplo:

Si una instrucción genera un hazard, explica:

- Qué instrucciones están implicadas.
- Qué dependencia existe.
- Qué etapa está afectada.
- Por qué se produce el problema.
- Qué solución aplica el procesador.
- Qué coste tiene.

La explicación debe corresponder al evento que realmente ha ocurrido.

No generes explicaciones ficticias basadas únicamente en el código fuente.

12.3. Profundidad adaptativa

Ofrece tres niveles:

- Básico: explicación intuitiva.
- Universitario: explicación técnica completa.
- Avanzado: detalles de implementación, estructuras, algoritmos y límites.

El estudiante debe poder profundizar sin perder el contexto.

12.4. Visualizaciones explicativas

Utiliza:

- Animaciones.
- Diagramas.
- Árboles.
- Líneas temporales.
- Grafos.
- Tablas.
- Mapas de memoria.
- Diagramas de Gantt.
- Representaciones de señales.
- Comparativas.
- Circuitos interactivos.

Las animaciones deben representar el funcionamiento real del modelo seleccionado.

---

13. DISEÑO CURRICULAR UNIVERSITARIO

Orienta el contenido a estudiantes del Grado en Ingeniería Informática.

Prioriza dos grandes bloques:

- Ingeniería de Computadores.
- Sistemas Operativos de nivel universitario avanzado.

No afirmes que una práctica corresponde oficialmente a una asignatura concreta de una universidad sin verificar su guía docente.

Diseña contenidos compatibles con los conocimientos habituales de estas materias.

13.1. Itinerario de Ingeniería de Computadores

Incluye módulos:

1. Representación de la información.
2. Sistemas de numeración.
3. Álgebra de Boole.
4. Circuitos combinacionales.
5. Circuitos secuenciales.
6. Arquitectura del procesador.
7. ISA.
8. Ensamblador.
9. Unidad de control.
10. Datapath.
11. Pipeline.
12. Hazards.
13. Memoria caché.
14. Memoria principal.
15. Memoria virtual.
16. Buses.
17. Entrada/salida.
18. Interrupciones.
19. Rendimiento.
20. Paralelismo y multiprocesamiento cuando exista soporte real.

13.2. Itinerario de Sistemas Operativos

Incluye módulos:

1. Estructura de un sistema operativo.
2. Kernel.
3. Procesos.
4. Hilos.
5. Planificación.
6. Concurrencia.
7. Sincronización.
8. Deadlocks.
9. Gestión de memoria.
10. Memoria virtual.
11. Paginación.
12. Sistemas de archivos.
13. Entrada/salida.
14. Llamadas al sistema.
15. Protección y seguridad.
16. Virtualización.
17. Rendimiento.
18. Administración básica de Linux.

13.3. Laboratorios prácticos

Cada módulo debe tener:

- Objetivos.
- Conocimientos previos.
- Explicación teórica.
- Demostración interactiva.
- Práctica guiada.
- Experimento libre.
- Preguntas.
- Ejercicio evaluable.
- Solución razonada.
- Criterios de evaluación.

Incluye prácticas como:

- Diseñar un sumador.
- Construir un banco de registros.
- Seguir una instrucción RISC-V.
- Comparar multiciclo y pipeline.
- Provocar un hazard.
- Comparar políticas de caché.
- Analizar un page fault.
- Comparar algoritmos de planificación.
- Provocar y analizar una race condition.
- Estudiar un deadlock.
- Seguir una llamada al sistema.
- Analizar la jerarquía de archivos de Linux.

No reveles automáticamente la solución de una práctica evaluable.

---

14. SISTEMA DE APRENDIZAJE Y EVALUACIÓN

Implementa un modo estudiante.

Debe incluir:

- Progreso por módulos.
- Prácticas completadas.
- Resultados.
- Historial de experimentos.
- Errores frecuentes.
- Conceptos dominados.
- Conceptos pendientes.
- Objetivos de aprendizaje.

Permite realizar autoevaluaciones:

- Test.
- Preguntas de respuesta corta.
- Interpretación de diagramas.
- Análisis de código.
- Resolución de ejercicios.
- Prácticas interactivas.

El sistema debe explicar por qué una respuesta es correcta o incorrecta.

Permite repetir ejercicios con parámetros distintos.

Incluye un modo examen con tiempo, puntuación y corrección posterior.

La evaluación debe ser reproducible y no depender de resultados aleatorios no controlados.

El contenido educativo debe estar versionado y separado del código de la interfaz.

---

15. MEJORAS ADICIONALES QUE QUIERO QUE ESTUDIES

Además de integrar lo anterior, analiza la viabilidad y el valor educativo de las siguientes mejoras.

No las implementes indiscriminadamente: priorízalas y justifica su coste.

15.1. Comparador de arquitecturas

Permite comparar dos arquitecturas o configuraciones:

- Multiciclo frente a pipeline.
- Caché pequeña frente a grande.
- Diferentes políticas de reemplazo.
- Diferentes algoritmos de planificación.
- Diferentes estrategias de memoria.
- Diferentes configuraciones de procesador.

Muestra los resultados simultáneamente.

15.2. Laboratorio de fallos

Permite introducir fallos controlados:

- Instrucciones inválidas.
- Accesos fuera de rango.
- Fallos de página.
- Deadlocks.
- Race conditions.
- Errores de memoria.
- Fallos de dispositivos.

Explica qué detecta el sistema y cómo se recupera.

No provoques fallos fuera del entorno aislado.

15.3. Modo reconstrucción

Permite cargar una ejecución y reconstruirla paso a paso.

El estudiante debe poder:

- Volver a un evento anterior.
- Comparar estados.
- Consultar el origen de un dato.
- Seguir una señal.
- Buscar cuándo se modificó un registro.
- Encontrar qué instrucción provocó un cambio.

15.4. Experimentos reproducibles

Cada experimento debe guardar:

- Configuración.
- Programa.
- Versión del motor.
- Parámetros.
- Resultados.
- Eventos relevantes.
- Fecha.
- Entorno.

Permite exportar los resultados para informes y trabajos universitarios.

15.5. Modo profesor

Estudia un modo para docentes que permita:

- Crear prácticas.
- Configurar parámetros.
- Preparar ejercicios.
- Compartir proyectos.
- Definir criterios de evaluación.
- Consultar resultados de los estudiantes, únicamente si se implementa una arquitectura de cuentas y privacidad adecuada.

No introduzcas telemetría ni recogida de datos personales innecesaria.

15.6. Laboratorio de rendimiento

Incluye gráficas y análisis de:

- Ciclos.
- Instrucciones.
- CPI.
- IPC.
- Throughput.
- Latencias.
- Caché.
- Memoria.
- Coste de instrumentación.
- Rendimiento de los motores.

Permite comparar experimentos con idénticas condiciones.

15.7. Arquitectura de varios núcleos

Estudia una futura ampliación a:

- Varios núcleos.
- Ejecución concurrente.
- Coherencia de caché.
- Memoria compartida.
- Sincronización.
- Contención.
- Planificación multiprocesador.

No la simules visualmente hasta disponer de un modelo funcional.

15.8. Redes y periféricos

Estudia la ampliación educativa a:

- Ethernet.
- TCP/IP.
- UDP.
- DNS.
- Interfaces de red.
- DMA.
- USB.
- Dispositivos de almacenamiento.
- Controladores.
- Interrupciones.

Debe permitir comprender cómo interactúan hardware, kernel y aplicaciones.

---

16. EXPERIENCIA VISUAL Y UX

El aspecto visual debe estar a la altura de una aplicación profesional actual.

No quiero una estética de los años noventa ni una interfaz universitaria anticuada.

Quiero:

- Diseño moderno.
- Jerarquía visual clara.
- Excelente tipografía.
- Paneles consistentes.
- Iconografía coherente.
- Animaciones fluidas.
- Transiciones discretas.
- Información técnica bien organizada.
- Controles intuitivos.
- Modo oscuro profesional.
- Modo claro.
- Diseño adaptable.

La visualización 3D debe ser protagonista cuando se estudie hardware.

El editor debe tener una distribución profesional cuando se programe.

Los paneles deben adaptarse al contexto.

No conviertas todo en tarjetas y ventanas flotantes.

16.1. Espacios de trabajo

Crea espacios de trabajo configurables:

- Ordenador.
- Electrónica.
- Procesador.
- Memoria.
- Programación.
- Depuración.
- Linux.
- Sistemas Operativos.
- Laboratorios.
- Evaluación.

Todos pertenecen a la misma aplicación y deben compartir contexto cuando exista una relación real.

16.2. Navegación

El estudiante debe poder pasar de un concepto a otro sin perder su posición.

Ejemplo:

CPU → ALU → suma → instrucción ADD → código fuente → registro → memoria.

Cada elemento debe permitir navegar a sus relaciones.

---

17. RENDIMIENTO Y RECURSOS

El proyecto tiene como prioridad la rapidez y el consumo reducido de recursos.

No sacrifiques el rendimiento por una visualización espectacular.

Pero tampoco reduzcas la calidad visual hasta convertir el producto en una maqueta.

Estudia y aplica:

- Carga diferida.
- LOD.
- Instancing.
- Culling.
- Geometrías compartidas.
- Texturas optimizadas.
- Cachés.
- Workers.
- WebAssembly.
- Procesamiento asíncrono.
- Cancelación de tareas.
- Trazas configurables.
- Actualización incremental de paneles.
- Gestión de memoria.
- Liberación de recursos GPU.

Mide:

- Tiempo de carga.
- Tiempo de arranque.
- FPS.
- Memoria RAM.
- Memoria GPU cuando sea posible.
- Latencia de interacción.
- Tiempo de ejecución de simulaciones.
- Coste de trazas.
- Tamaño de recursos.

No presentes objetivos como resultados medidos.

Define presupuestos de rendimiento por subsistema y documenta cómo se comprueban.

---

18. SEGURIDAD Y ROBUSTEZ

El entorno permitirá ejecutar código y sistemas operativos emulados.

Por tanto, la seguridad es obligatoria.

Estudia:

- Aislamiento de ejecución.
- Validación de archivos.
- Límites de memoria.
- Límites de tamaño.
- Gestión de dependencias.
- Protección frente a rutas maliciosas.
- Importación segura.
- Persistencia versionada.
- Control de imágenes de sistemas.
- Procedencia y licencias.
- Gestión de errores.
- Recuperación de sesiones.
- Protección frente a ejecución involuntaria.

No permitas que importar un proyecto ejecute código automáticamente.

No permitas que un programa educativo bloquee la interfaz principal.

No permitas que una máquina virtual consuma recursos ilimitados.

No utilices servicios externos obligatorios para que las funciones esenciales funcionen localmente.

---

19. COMPATIBILIDAD

El objetivo inicial es navegador de escritorio.

Prioriza:

1. Chrome.
2. Edge.
3. Firefox.

Comprueba las diferencias reales de compatibilidad.

No declares Safari o dispositivos móviles compatibles hasta probarlos.

Mantén la capacidad de funcionar offline en las partes que ya la soportan.

No introduzcas dependencias externas obligatorias para el funcionamiento básico.

El funcionamiento de Linux emulado, la disponibilidad de imágenes y las capacidades de cada navegador deben documentarse por separado.

---

20. ORGANIZACIÓN DEL DESARROLLO

No hagas una reescritura completa.

Primero audita el estado actual.

Utiliza el repositorio, los documentos y las PoC existentes como fuente de verdad.

Revisa especialmente:

- "docs/ARQUITECTURA_INTEGRAL.md"
- "docs/ROADMAP_INTEGRAL.md"
- "docs/project/DECISIONS.md"
- "docs/audit/CHECKPOINT_ENTREGABLE_01.md"
- "docs/audit/BASELINE_RENDIMIENTO.md"
- "docs/project/PROGRESS.md"
- "docs/POC_RESULTADOS.md"
- "docs/project/REVISION_ADR_012_018.md"

Revisa también el código real de:

- Aplicación principal.
- Núcleo Rust/WASM.
- Visualización 3D.
- PoC de PC.
- PoC de Linux.
- PoC del editor.
- Persistencia.
- Pruebas.

No supongas que algo está integrado porque existe una PoC.

Fase A — Auditoría de integración

Identifica:

- Qué existe.
- Qué funciona.
- Qué está probado.
- Qué está aislado.
- Qué puede reutilizarse.
- Qué debe adaptarse.
- Qué falta.
- Qué presenta riesgos.

Entrega una matriz de funcionalidades con estos estados:

- Implementado e integrado.
- Implementado en PoC.
- Parcial.
- No implementado.
- No viable con la arquitectura actual.
- Pendiente de investigación.

Fase B — Arquitectura objetivo

Diseña la arquitectura completa.

Incluye:

- Diagrama de subsistemas.
- Contratos entre módulos.
- Flujo de datos.
- Flujo de eventos.
- Integración del editor.
- Integración de terminal.
- Integración Linux.
- Persistencia.
- Gestión de proyectos.
- Modelo educativo.
- Modelo de seguridad.

Explica qué componentes se conservan y cuáles deben evolucionar.

Fase C — Priorización

Divide la implementación en entregables incrementales.

Prioriza:

1. Arquitectura e integración.
2. Contrato de eventos.
3. Editor integrado.
4. Gestión de proyectos y archivos.
5. Terminal.
6. Integración del simulador RISC-V.
7. Integración Linux.
8. Observabilidad de sistemas operativos.
9. Experiencia 3D profesional.
10. Explicaciones contextualizadas.
11. Laboratorios universitarios.
12. Evaluación y seguimiento.
13. Comparadores y funcionalidades avanzadas.

Puedes ajustar el orden si existe una dependencia técnica demostrable.

No retrases la integración del editor innecesariamente: es una pieza central del producto.

El bloque visual B no se cierra sin aprobación visual expresa del usuario.

El bloque educativo E no se considera terminado hasta que el contrato de eventos esté demostrado.

El desarrollo de nuevas capacidades de Linux debe respetar las limitaciones reales del motor.

Fase D — Implementación

Implementa de forma incremental, reutilizando lo que ya existe.

No crees duplicados de funcionalidades.

No sustituyas un componente funcional por otro sin justificarlo.

Cada entrega debe dejar la aplicación en un estado ejecutable y coherente.

Si una fase depende de una decisión arquitectónica todavía no resuelta, detente en ese punto y presenta las alternativas.

No conviertas una limitación técnica en una simulación engañosa.

Fase E — Verificación

Cada entrega debe incluir:

- Pruebas unitarias.
- Pruebas de integración.
- Pruebas de navegador.
- Pruebas de regresión.
- Comprobación de rendimiento.
- Comprobación de errores.
- Capturas de pantalla.
- Evidencia reproducible.

Cuando se modifiquen pruebas existentes, explica por qué y demuestra que no se han debilitado artificialmente.

Las pruebas deben cubrir también los fallos.

No basta con que la aplicación compile.

---

21. AGENTES Y USO DE RECURSOS

Si Claude Code dispone de agentes especializados, distribuye el trabajo de forma controlada.

Roles posibles:

- Arquitecto y coordinador.
- Especialista Rust/WASM.
- Especialista en arquitectura de computadores.
- Especialista en sistemas operativos y emulación.
- Especialista en editor y herramientas de desarrollo.
- Especialista en Three.js y gráficos 3D.
- Especialista UX/UI.
- Especialista QA y rendimiento.
- Revisor independiente.

El coordinador debe mantener la visión global.

No permitas que agentes distintos modifiquen simultáneamente los mismos archivos.

Utiliza el modelo más económico que pueda realizar correctamente cada tarea y reserva modelos de mayor capacidad para decisiones arquitectónicas, revisiones complejas y auditorías.

No lances agentes por costumbre.

No dupliques investigaciones.

---

22. DOCUMENTACIÓN OBLIGATORIA

Mantén actualizados:

- Arquitectura integral.
- Roadmap.
- Decisiones arquitectónicas.
- Estado de funcionalidades.
- Registro de pruebas.
- Mediciones.
- Limitaciones.
- Licencias.
- Guías de desarrollo.
- Guías de laboratorio.
- Manual del estudiante.

Cada decisión importante debe quedar documentada.

No borres las propuestas originales de los ADR.

Las resoluciones del usuario deben prevalecer sobre las propuestas técnicas originales.

No modifiques horas estimadas sin una base suficiente.

---

23. CRITERIOS DE ACEPTACIÓN DEL PRODUCTO

No declares terminado el proyecto por tener muchos módulos.

El resultado debe cumplir estos criterios.

Integración

- El editor funciona dentro de la aplicación.
- Los proyectos se gestionan desde un entorno unificado.
- El simulador RISC-V recibe programas reales compatibles.
- La terminal está conectada al entorno correspondiente.
- Linux funciona dentro del espacio integrado.
- Los sistemas de archivos tienen límites y adaptadores claros.
- Los paneles se actualizan sin tener que salir y volver a entrar.
- El estado se conserva de forma coherente.

Rigor técnico

- Las trazas reflejan eventos reales.
- Las conexiones visuales no son inventadas.
- Los datos tienen procedencia.
- Las limitaciones están documentadas.
- La emulación y la simulación están separadas.
- Las explicaciones se basan en hechos observables.

Calidad visual

- El ordenador tiene un nivel de detalle profesional.
- Los componentes son coherentes.
- Los materiales e iluminación están cuidados.
- Las animaciones aportan información.
- Los paneles no ocultan la experiencia 3D.
- El diseño es consistente en toda la aplicación.

Valor educativo

- El estudiante puede aprender desde conceptos básicos hasta contenidos universitarios avanzados.
- Las prácticas son reproducibles.
- Los experimentos permiten cambiar parámetros.
- Los resultados se explican.
- El estudiante puede relacionar teoría, código, hardware y sistema operativo.
- Las evaluaciones comprueban comprensión, no solo memorización.

Calidad de ingeniería

- Código mantenible.
- Arquitectura modular.
- Pruebas suficientes.
- Rendimiento medido.
- Seguridad.
- Compatibilidad documentada.
- Sin regresiones conocidas sin justificar.

---

24. PRIMERA TAREA: EMPIEZA AHORA

No empieces implementando todo de golpe.

Quiero que primero realices una auditoría exhaustiva y prepares el plan de integración.

Tu primera respuesta debe contener:

1. Estado real del proyecto.
2. Matriz de funcionalidades solicitadas frente a las existentes.
3. Qué PoC se pueden integrar directamente.
4. Qué PoC requieren adaptación.
5. Qué funcionalidades deben construirse desde cero.
6. Problemas arquitectónicos.
7. Riesgos técnicos.
8. Propuesta de arquitectura final.
9. Roadmap ordenado por dependencias.
10. Estimación de complejidad por entregable, sin inventar horas.
11. Mejoras adicionales que consideres importantes.
12. Criterios de aceptación verificables.

Después de esa auditoría, empieza la implementación local por entregables, respetando las dependencias y las decisiones expresas del usuario.

No te quedes en un documento teórico: el objetivo final es construir el producto.

Sin embargo, no avances a ciegas ni sacrifiques la calidad por velocidad.

Quiero que pienses como si estuvieras construyendo una herramienta educativa universitaria de referencia, no una demostración técnica.

El objetivo final es que un estudiante pueda entrar en AsturIA Silicon, seleccionar una práctica de Ingeniería de Computadores o Sistemas Operativos, escribir código, ejecutarlo, observar el funcionamiento interno del ordenador, estudiar el sistema operativo, experimentar con parámetros, provocar situaciones controladas, analizar resultados y comprender de verdad qué está sucediendo.

Quiero que todo esté conectado, sea visualmente espectacular, técnicamente honesto, interactivo y extremadamente didáctico.

De cero a nivel profesional. Sin atajos engañosos, sin funcionalidades decorativas y sin renunciar a la profundidad técnica.
