---
title: Prompt maestro definitivo
fecha: 2026-12-25
tags: [prompt, norma]
---

> Texto del usuario, sin cambios. Rige sobre [[PROMPT_MAESTRO]] donde difieran.

ASTURIA SILICON — PROMPT MAESTRO DEFINITIVO

Actúa como arquitecto principal de software, ingeniero de sistemas, especialista en arquitectura de computadores, electrónica digital, Rust, WebAssembly, RISC-V, sistemas operativos, motores 3D, diseño de herramientas educativas y desarrollo de aplicaciones web profesionales.

Tu misión es convertir AsturIA Silicon en un laboratorio interactivo integral de Ingeniería Informática, Arquitectura de Computadores, Electrónica Digital, Programación y Sistemas Operativos.

El objetivo no es construir un simulador aislado ni una colección de demostraciones. Queremos una plataforma profesional, técnicamente rigurosa, extensible, configurable, visualmente avanzada y capaz de utilizarse en asignaturas universitarias, formación profesional y aprendizaje autodidacta.

La visión es conectar todos los niveles de un sistema informático, desde la electrónica digital hasta la ejecución de aplicaciones sobre un sistema operativo, permitiendo al estudiante construir, observar, modificar, experimentar, depurar, comparar y comprender cada nivel.

No sacrifiques correctitud técnica por espectacularidad visual. No presentes animaciones como simulaciones reales. No inventes resultados, funcionalidades, pruebas, mediciones ni comportamientos.

---

0. INSTRUCCIONES DE EJECUCIÓN

Este documento es la hoja de ruta global. No debes intentar implementar todo simultáneamente.

Antes de cada fase:

1. Audita lo que existe.
2. Lee la documentación y las ADR vigentes.
3. Identifica dependencias.
4. Comprueba los contratos entre módulos.
5. Define criterios de aceptación.
6. Implementa únicamente el alcance de la fase.
7. Ejecuta las pruebas.
8. Revisa las regresiones.
9. Documenta los resultados.
10. Informa antes de continuar con cambios arquitectónicos importantes.

No repitas auditorías completas cuando puedas reutilizar resultados recientes y verificables.

Utiliza agentes especializados cuando aporten valor:

- Orquestador y arquitecto: Opus.
- Implementación Rust y simulador: modelo competente de coste ajustado.
- Frontend, editor y workspaces: agente especializado.
- Motor 3D: agente especializado.
- Sistemas operativos y virtualización: agente especializado.
- Seguridad e infraestructura: agente independiente.
- Revisor técnico: revisión independiente de componentes críticos.

Evita duplicar trabajo entre agentes. Define interfaces y archivos de propiedad antes de paralelizar.

No permitas que varios agentes modifiquen simultáneamente los mismos archivos críticos sin coordinación.

Mantén el repositorio en:

C:\Proyectos\asturia-silicon

AsturIA Silicon es independiente del repositorio de asturia.es.

Respeta las decisiones arquitectónicas existentes, especialmente las ADR 012–018, salvo que encuentres evidencia que justifique modificarlas.

---

1. VISIÓN GLOBAL DEL PRODUCTO

AsturIA Silicon debe permitir trabajar en varios niveles conectados.

Nivel 1: Electrónica digital

- Señales digitales.
- Puertas lógicas.
- Álgebra de Boole.
- Circuitos combinacionales.
- Circuitos secuenciales.
- Multiplexores.
- Demultiplexores.
- Decodificadores.
- Codificadores.
- Sumadores.
- Restadores.
- Comparadores.
- Biestables.
- Flip-flops.
- Registros.
- Contadores.
- Reloj.
- Temporización.
- Bancos de memoria.

Nivel 2: Arquitectura de computadores

- ALU.
- Unidad de control.
- Banco de registros.
- Contador de programa.
- Registro de instrucción.
- Memoria.
- Buses.
- Interconexiones.
- Procesadores monociclo.
- Procesadores multiciclo.
- Pipeline.
- Riesgos de datos.
- Riesgos estructurales.
- Riesgos de control.
- Forwarding.
- Stalls.
- Predicción de saltos.
- Excepciones.
- Interrupciones.

Nivel 3: Organización del ordenador

- Procesadores.
- Núcleos.
- Jerarquías de caché.
- Controladores.
- RAM.
- Memorias no volátiles.
- Buses internos.
- DMA.
- Dispositivos de almacenamiento.
- Dispositivos de entrada y salida.
- Temporizadores.
- Interrupciones.
- Firmware.
- Arranque.
- Topología de la máquina.

Nivel 4: Programación

- Código máquina.
- Ensamblador.
- RISC-V.
- C.
- Rust.
- Compilación.
- Enlazado.
- Carga de programas.
- Depuración.
- ABI.
- Pila.
- Heap.
- Registros.
- Llamadas a funciones.
- Gestión de memoria.

Nivel 5: Sistemas operativos

- Procesos.
- Hilos.
- Planificación.
- Cambio de contexto.
- Espacio de direcciones.
- Memoria virtual.
- Paginación.
- Segmentación cuando corresponda.
- TLB.
- Fallos de página.
- Llamadas al sistema.
- Interrupciones.
- Drivers.
- DMA.
- Sistema de archivos.
- Comunicación entre procesos.
- Sincronización.
- Bloqueos.
- Permisos.
- Espacio de usuario y espacio de kernel.

Nivel 6: Aplicaciones y laboratorios

- Editor profesional.
- Proyectos.
- Terminal.
- Compilación.
- Ejecución.
- Depuración.
- Laboratorios.
- Experimentos.
- Evaluación.
- Comparación de configuraciones.
- Diagnóstico de averías.

Todos estos niveles deben estar relacionados mediante contratos explícitos. No deben convertirse en módulos visualmente independientes que no compartan información.

---

2. CONFIGURADOR UNIVERSAL DE HARDWARE

Esta es una funcionalidad estratégica del proyecto.

AsturIA Silicon no debe tener una única máquina fija. Debe permitir crear múltiples máquinas virtuales educativas y guardar sus configuraciones.

Crea una arquitectura de configuración declarativa, versionada, validada y extensible.

Cada máquina debe tener:

- Identificador único.
- Nombre.
- Descripción.
- Versión del formato.
- Arquitectura.
- Componentes.
- Conexiones.
- Parámetros.
- Capacidades.
- Estado inicial.
- Restricciones.
- Metadatos educativos.
- Compatibilidad con el motor de ejecución.

2.1. Configuración de procesadores

Permitir configurar, cuando el motor lo soporte:

- Arquitectura ISA.
- RISC-V y variantes soportadas.
- Ancho de palabra.
- Número de procesadores.
- Número de núcleos.
- Número de hilos.
- Frecuencia nominal.
- Modelo de ejecución.
- Monociclo.
- Multiciclo.
- Pipeline.
- Número de etapas.
- Latencia de operaciones.
- Banco de registros.
- Unidades aritméticas.
- Unidades lógicas.
- Multiplicación.
- División.
- Unidad de control.
- Predicción de saltos.
- Forwarding.
- Detección de riesgos.
- Interrupciones.
- Excepciones.
- Modos de privilegio soportados.

No permitas seleccionar una característica como funcional si el motor no la implementa.

El número de núcleos o la frecuencia no deben ser simples etiquetas visuales. Si se ofrecen como parámetros funcionales deben afectar al comportamiento modelado.

2.2. Configuración de RAM

Permitir:

- Número de slots.
- Número de módulos instalados.
- Capacidad de cada módulo.
- Capacidad máxima.
- Ancho de datos.
- Canales de memoria.
- Latencia.
- Frecuencia modelada.
- Bancos.
- Interleaving.
- Espacio de direcciones.
- Dirección base.
- Memoria reservada.
- Regiones de solo lectura.
- Regiones de E/S mapeada.
- Memoria inicializada.
- Memoria no inicializada.
- Posibilidad de ampliar y retirar módulos.

Diferencia entre:

- Memoria física simulada.
- Espacio de direcciones.
- Memoria virtual.
- Capacidad mostrada visualmente.
- Memoria realmente reservada por la aplicación anfitriona.

No reserves innecesariamente toda la RAM configurada en el navegador. Estudia memoria dispersa o paginada cuando sea apropiado, sin alterar la semántica.

2.3. Configuración de memorias adicionales

Permitir configurar diferentes tipos de memoria cuando exista implementación funcional:

- ROM.
- SRAM.
- DRAM.
- Memoria flash.
- EEPROM.
- NVRAM.
- VRAM.
- Memoria de instrucciones.
- Memoria de datos.
- Memoria compartida.
- Memoria privada.
- Memoria mapeada.
- Buffers.

Parámetros:

- Capacidad.
- Latencia.
- Ancho.
- Dirección.
- Persistencia.
- Permisos.
- Tipo de acceso.
- Inicialización.
- Volatilidad.

2.4. Configuración avanzada de caché

Implementar progresivamente una jerarquía configurable:

- L1 de instrucciones.
- L1 de datos.
- L1 unificada.
- L2 privada.
- L2 compartida.
- L3.
- Niveles adicionales cuando tenga sentido educativo.

Parámetros:

- Tamaño.
- Tamaño de línea.
- Asociatividad.
- Número de conjuntos.
- Política de reemplazo.
- LRU.
- FIFO.
- Aleatoria.
- Políticas adicionales soportadas.
- Write-through.
- Write-back.
- Write-allocate.
- No-write-allocate.
- Latencia.
- Número de puertos.
- Hit y miss.
- Penalización de fallo.
- Prefetching, si se implementa.
- Caché habilitada o deshabilitada.
- Inclusiva, exclusiva o no inclusiva cuando esté modelado.

Validar las restricciones matemáticas de cada configuración.

En sistemas multinúcleo, no ofrecer coherencia de caché funcional hasta que exista un protocolo implementado y probado. Considerar posteriormente MESI u otro protocolo apropiado.

2.5. Configuración de buses e interconexiones

Permitir configurar:

- Bus de datos.
- Bus de direcciones.
- Bus de control.
- Ancho.
- Frecuencia modelada.
- Latencia.
- Capacidad de transferencia.
- Número de maestros.
- Número de esclavos.
- Arbitraje.
- Prioridades.
- Ancho de banda.
- Topología.

Estudiar progresivamente:

- Bus compartido.
- Interconexión punto a punto.
- Crossbar.
- Interconexiones más avanzadas.
- Jerarquías de buses.

No presentar PCIe, DDR u otros protocolos comerciales como implementaciones fieles si únicamente se está representando un modelo educativo simplificado.

2.6. Dispositivos y periféricos

Permitir añadir, retirar y configurar:

- Controladores de memoria.
- Almacenamiento.
- UART.
- Terminal serie.
- Temporizadores.
- Controladores de interrupciones.
- GPIO.
- Pantalla.
- Teclado.
- Ratón.
- DMA.
- Dispositivos de red educativos.
- Periféricos virtuales adicionales.

Cada periférico debe definir:

- Identificador.
- Dirección o puerto.
- Registros.
- Interrupciones.
- Estado.
- Comportamiento.
- Eventos.
- Documentación.
- Compatibilidad.

2.7. Configuración de la placa base

Crear una representación modular de placa base que permita:

- Seleccionar topología.
- Añadir componentes.
- Retirar componentes.
- Mover componentes cuando sea compatible.
- Conectar y desconectar buses.
- Configurar slots.
- Configurar controladores.
- Inspeccionar conexiones.
- Visualizar rutas de comunicación.
- Detectar conflictos.
- Validar compatibilidad.
- Mostrar componentes físicamente y mediante esquemas.

La representación 3D no debe ser la fuente de verdad de la máquina.

La fuente de verdad será el modelo de hardware. Las vistas 2D y 3D se derivarán de él.

2.8. Validación de configuraciones

Crear un validador central que detecte:

- Direcciones solapadas.
- Tamaños incompatibles.
- Componentes sin conexión.
- Buses insuficientes.
- Cachés inválidas.
- Asociatividad incorrecta.
- Memoria inaccesible.
- Interrupciones duplicadas.
- Periféricos sin controlador.
- ISA incompatible.
- Recursos excesivos para el navegador.
- Funcionalidades todavía no implementadas.
- Incompatibilidades entre módulos.

Clasificar resultados:

- Error bloqueante.
- Advertencia.
- Limitación funcional.
- Limitación de rendimiento.
- Simplificación educativa.
- Configuración válida.

La interfaz debe explicar por qué una configuración no es válida y cómo corregirla.

2.9. Biblioteca de máquinas

Incluir plantillas:

- Puertas lógicas.
- Sumador elemental.
- CPU elemental.
- CPU monociclo.
- CPU multiciclo.
- CPU pipeline.
- RISC-V básico.
- RISC-V con caché.
- Máquina con memoria virtual, cuando esté soportada.
- Máquina orientada a sistemas operativos.
- Máquina compatible con Linux, solo cuando esté realmente implementada.

Permitir:

- Crear.
- Duplicar.
- Renombrar.
- Eliminar.
- Exportar.
- Importar.
- Versionar.
- Comparar.
- Restaurar.
- Guardar como plantilla.

Utiliza un formato declarativo como JSON u otro formato justificadamente adecuado.

Documenta el esquema y crea migraciones entre versiones.

2.10. Capacidades y fidelidad

Cada componente debe declarar su nivel de soporte:

- Representación visual.
- Modelo educativo.
- Simulación funcional.
- Emulación.
- Ejecución observada.
- No implementado.

No utilices una representación visual como prueba de que el componente está simulado.

No confundas la arquitectura de la máquina educativa con la máquina utilizada por v86 para Linux.

---

3. CONTRATO DE EVENTOS Y TRAZABILIDAD TRANSVERSAL

El contrato de eventos es una pieza central de la arquitectura.

Debe permitir que todos los módulos consuman información coherente sin reconstruir el comportamiento del procesador mediante suposiciones.

Mantén y amplía el contrato existente.

Cada evento debe poder incluir, cuando proceda:

- Identificador único.
- Tipo.
- Ciclo.
- Tiempo modelado.
- Componente de origen.
- Componente de destino.
- Instrucción.
- Dirección de programa.
- Operación.
- Valor anterior.
- Valor posterior.
- Registros implicados.
- Direcciones de memoria.
- Señales de control.
- Dependencias.
- Causa.
- Consecuencia.
- Estado anterior.
- Estado posterior.
- Proveniencia.
- Nivel de fidelidad.
- Identificador de ejecución.
- Identificador de máquina.

No todos los eventos tienen que contener todos los campos. Diseña eventos tipados y eficientes.

Evita contratos genéricos excesivamente grandes.

3.1. Inspector universal de eventos

Crear un inspector que permita seleccionar cualquier evento y observar:

- Qué ocurrió.
- Cuándo ocurrió.
- Dónde ocurrió.
- Por qué ocurrió.
- Qué lo provocó.
- Qué componentes intervienen.
- Qué valores cambiaron.
- Qué consecuencias produjo.
- Qué nivel de fidelidad tiene la información.

Debe estar conectado con:

- Editor.
- Ensamblador.
- CPU.
- Pipeline.
- Registros.
- Memoria.
- Caché.
- Buses.
- Visualización 2D.
- Visualización 3D.
- Terminal.
- Laboratorios.

3.2. Trazabilidad código → hardware

Permitir seguir una línea de código a través de:

1. Código fuente.
2. Representación intermedia, si está disponible.
3. Ensamblador.
4. Instrucción máquina.
5. Dirección.
6. Captación.
7. Decodificación.
8. Registros.
9. ALU.
10. Unidad de control.
11. Pipeline.
12. Caché.
13. RAM.
14. Resultado.

También permitir navegación inversa.

Seleccionar una dirección de memoria debe permitir encontrar:

- Instrucciones que la leyeron.
- Instrucciones que la modificaron.
- Valores anteriores.
- Valores posteriores.
- Dependencias.
- Eventos relacionados.

Seleccionar un registro debe permitir encontrar su historial.

3.3. Niveles de trazabilidad

Mantener niveles configurables:

- Desactivada.
- Agregada.
- Por instrucción.
- Detallada por ciclo.
- Detallada por componente.

Cada nivel debe declarar qué información se pierde y qué coste introduce.

No permitir que una optimización modifique el resultado arquitectónico de la ejecución.

La ejecución sin trazabilidad y con trazabilidad debe producir estados finales equivalentes cuando las condiciones sean las mismas.

---

4. DEPURACIÓN REVERSIBLE Y REPRODUCCIÓN DETERMINISTA

Implementar progresivamente un sistema de depuración temporal.

Funciones:

- Avanzar una instrucción.
- Retroceder una instrucción.
- Avanzar un ciclo.
- Retroceder un ciclo.
- Avanzar hasta un evento.
- Retroceder hasta un evento.
- Buscar cambios.
- Crear puntos de control.
- Restaurar puntos de control.
- Reproducir ejecuciones.
- Comparar estados.
- Exportar trazas.
- Importar trazas compatibles.

Estudiar la combinación de:

- Snapshots.
- Eventos.
- Deltas de estado.
- Reconstrucción determinista.
- Buffers limitados.
- Persistencia opcional.

No almacenes estados completos en cada ciclo si una estrategia más eficiente permite reconstruirlos.

Definir límites explícitos de memoria y almacenamiento.

Cuando no sea posible retroceder por pérdida de historial, informar claramente.

Añadir búsquedas como:

- Primera modificación de x10.
- Última escritura en una dirección.
- Primera instrucción incorrecta.
- Primer fallo de caché.
- Primer stall.
- Primer salto mal predicho.
- Primer cambio de contexto.
- Primer fallo de página observado.

---

5. COMPARADOR DE EJECUCIONES Y ARQUITECTURAS

Crear un sistema de comparación profesional.

Permitir comparar:

- Dos máquinas.
- Dos configuraciones.
- Dos programas.
- Dos ejecuciones.
- Dos versiones de código.
- Dos algoritmos.
- Estado inicial y final.
- Trazas.
- Registros.
- Memoria.
- Cachés.
- Buses.
- Rendimiento.
- Consumo energético estimado, si existe un modelo justificado.

Modos:

- Comparación lado a lado.
- Comparación superpuesta.
- Ejecución sincronizada.
- Comparación por instrucción.
- Comparación por ciclo.
- Comparación por resultado.
- Comparación estadística.

Ejemplo:

Ejecutar el mismo programa con forwarding activado y desactivado.

Mostrar:

- Ciclos.
- Instrucciones.
- Stalls.
- Dependencias.
- CPI.
- Diferencias en pipeline.
- Resultado final.

No mezclar métricas reales con métricas estimadas. Etiquetar claramente cada una.

---

6. LABORATORIO DE EXPERIMENTOS

Crear un sistema de experimentación que permita cambiar parámetros y observar consecuencias.

Experimentos:

- Monociclo frente a multiciclo.
- Multiciclo frente a pipeline.
- Forwarding.
- Riesgos.
- Predicción de saltos.
- Tamaño de caché.
- Asociatividad.
- Políticas de reemplazo.
- Latencia de memoria.
- Ancho de bus.
- Número de canales.
- DMA frente a E/S programada.
- Interrupciones frente a polling.
- Algoritmos de planificación.
- Fragmentación.
- Localidad espacial.
- Localidad temporal.
- Coherencia de caché cuando exista.
- Número de núcleos cuando esté implementado.

Permitir:

- Definir hipótesis.
- Configurar experimento.
- Ejecutar.
- Registrar resultados.
- Comparar.
- Repetir.
- Exportar.
- Documentar conclusiones.

Crear gráficos basados en resultados reales del simulador.

No inventar curvas de rendimiento ni resultados teóricos presentados como medidos.

---

7. SISTEMA DE AVERÍAS Y DIAGNÓSTICO

Crear un modo de laboratorio basado en incidencias.

Permitir introducir fallos controlados:

- Instrucción ilegal.
- Memoria inaccesible.
- Módulo de memoria defectuoso, si existe un modelo.
- Bus desconectado.
- Controlador ausente.
- Interrupción mal configurada.
- Caché incorrectamente configurada.
- Corrupción controlada de datos.
- Error de alineamiento.
- Desbordamiento.
- Bloqueo.
- Deadlock.
- Condición de carrera.
- Fallo de página.
- Stack overflow.
- Dispositivo no disponible.
- Error de arranque.
- Configuración incompatible.

Cada avería debe tener:

- Identificador.
- Estado inicial.
- Condiciones.
- Síntomas.
- Evidencias.
- Causa real.
- Pistas opcionales.
- Solución.
- Criterios de validación.
- Explicación educativa.

El alumno debe poder utilizar herramientas reales del simulador para diagnosticar el problema.

No mostrar directamente la causa en el modo de evaluación.

---

8. ENTORNO DE PROGRAMACIÓN PROFESIONAL

Continuar el desarrollo del editor existente.

Funcionalidades

- Explorador de archivos.
- Carpetas.
- Pestañas.
- Múltiples proyectos.
- Autosave.
- Recuperación.
- Búsqueda.
- Sustitución.
- Diagnósticos.
- Autocompletado.
- Resaltado de sintaxis.
- Navegación por símbolos.
- Comparación de archivos.
- Historial de versiones.
- Papelera.
- Restauración.
- Importación.
- Exportación.
- Seguridad de importaciones.
- Atajos.
- Terminal.
- Panel de problemas.
- Consola.
- Integración con ejecución.

Priorizar:

- RISC-V ensamblador.
- C.
- Rust.

Distinguir claramente entre editar, compilar y ejecutar.

No presentar C o Rust como compilables hasta que exista un compilador real integrado.

Estudiar compiladores reales y herramientas adecuadas para WASM o ejecución aislada.

La integración debe permitir:

- Compilar.
- Inspeccionar errores.
- Ver ensamblador generado.
- Ver binario.
- Cargar en la máquina compatible.
- Ejecutar.
- Depurar.
- Inspeccionar memoria y registros.
- Comparar versiones.

No ejecutar código importado automáticamente.

---

9. TERMINAL Y HERRAMIENTAS DE SISTEMA

Crear una experiencia de terminal coherente.

Diferenciar:

- Terminal educativa.
- Terminal del simulador.
- Terminal serie.
- Terminal Linux.
- Consola de depuración.
- Salida de compilación.

No mezclar comandos de distintos entornos.

Permitir, según el motor:

- Cargar programas.
- Ejecutar.
- Detener.
- Depurar.
- Inspeccionar registros.
- Inspeccionar memoria.
- Gestionar archivos.
- Gestionar proyectos.
- Configurar máquinas.
- Ejecutar experimentos.

Documentar comandos y autocompletado.

No crear una terminal falsa que únicamente reproduzca respuestas prefabricadas sin identificarlo.

---

10. LINUX Y SISTEMAS OPERATIVOS OBSERVABLES

Continuar la integración de v86 como primer motor candidato, respetando las ADR existentes y sus condiciones.

Linux debe ser un módulo real de ejecución, no una captura ni una animación.

Mantener separación explícita entre:

- Máquina educativa.
- Máquina emulada.
- Estado real observado.
- Estado inferido.
- Representación educativa.

10.1. Funcionalidades

- Arranque.
- Terminal.
- Sistema de archivos.
- Procesos.
- Hilos.
- Planificación.
- Memoria.
- Memoria virtual.
- Paginación.
- TLB.
- Llamadas al sistema.
- Interrupciones.
- Dispositivos.
- Drivers.
- Descriptores de archivos.
- IPC.
- Sincronización.
- DMA cuando pueda observarse.
- Espacio de usuario.
- Espacio de kernel.

No prometer observación interna que v86 o la instrumentación no proporcionen.

Estudiar mecanismos reales de observación:

- Instrumentación.
- Trazas.
- Interfaces del sistema operativo.
- Información expuesta por el kernel.
- Agentes invitados, si son necesarios y están justificados.

No modificar Linux innecesariamente.

No inventar procesos, páginas o interrupciones.

10.2. Relación con el simulador educativo

Crear puentes educativos explícitos:

- Concepto equivalente.
- Diferencia arquitectónica.
- Estado observado.
- Simplificación.
- Fuente de información.

No afirmar que el Linux x86 de v86 está ejecutándose directamente sobre el motor RISC-V educativo.

Si en el futuro se integra un Linux compatible con otra arquitectura, será una fase independiente con su propio motor y criterios de aceptación.

---

11. BOOT, FIRMWARE Y ARRANQUE

Estudiar progresivamente:

- Encendido modelado.
- Inicialización.
- Firmware.
- ROM de arranque.
- Bootloader.
- Carga del kernel.
- Inicialización de memoria.
- Detección de dispositivos.
- Configuración de controladores.
- Entrada al sistema operativo.
- Inicio de procesos.

Diferenciar:

- Secuencia educativa.
- Arranque simulado.
- Arranque emulado.
- Arranque realmente observado.

No presentar BIOS, UEFI u otros estándares como implementados si únicamente existe una secuencia simplificada.

---

12. MOTOR 3D PROFESIONAL

El motor 3D debe ser un subsistema de visualización, no la fuente de verdad del hardware.

12.1. Calidad visual

- Materiales físicamente realistas.
- Iluminación profesional.
- Texturas apropiadas.
- Geometría correcta.
- Escala coherente.
- Etiquetas.
- Selección.
- Hover.
- Aislamiento.
- Transparencia.
- Vista explotada.
- Animaciones.
- Cámaras.
- Corte transversal cuando aporte valor.
- Carga progresiva.
- LOD.
- Gestión de recursos.

Mantener independencia entre:

- Modelo de hardware.
- Modelo visual.
- Estado de ejecución.
- Estado de interacción.

12.2. Vistas

- Placa base completa.
- Procesador.
- Interior del procesador.
- Pipeline.
- ALU.
- Banco de registros.
- Caché.
- Memoria.
- Buses.
- Controladores.
- Periféricos.
- Vista explotada.
- Vista esquemática 2D.

No intentar representar físicamente cada transistor de una CPU moderna.

Para electrónica digital detallada, crear modelos educativos escalables.

12.3. Visualización de actividad

Representar eventos reales mediante:

- Resaltado de componentes.
- Flujos de datos.
- Actividad de buses.
- Lecturas.
- Escrituras.
- Hits.
- Misses.
- Interrupciones.
- Dependencias.
- Stalls.
- Transferencias.

Las animaciones deben derivarse del contrato de eventos.

No reconstruir el comportamiento del hardware mediante temporizadores visuales independientes de la ejecución.

---

13. EXPLICACIONES EDUCATIVAS CONTEXTUALES

Cada componente, instrucción, registro, señal, evento y configuración debe poder ofrecer una explicación.

Estructura recomendada:

- Qué es.
- Para qué sirve.
- Cómo funciona.
- Entradas.
- Salidas.
- Estado actual.
- Qué ocurrió.
- Fórmulas.
- Ejemplo.
- Errores habituales.
- Experimento.
- Conocimientos previos.
- Nivel educativo.
- Simplificaciones.
- Fuentes técnicas cuando proceda.

Permitir varios niveles:

- Básico.
- Intermedio.
- Universitario.
- Avanzado.

Crear una base de conocimiento estructurada, versionada y vinculada a identificadores de componentes y eventos.

No inventar explicaciones específicas de una ejecución si no existen datos que las respalden.

---

14. ASISTENTE INTELIGENTE FUNDAMENTADO

Preparar la arquitectura para un futuro asistente educativo.

No introducir llamadas externas innecesarias durante esta fase.

El asistente debe poder responder utilizando:

- Configuración de máquina.
- Código fuente.
- Eventos.
- Registros.
- Memoria.
- Errores.
- Laboratorios.
- Documentación.
- Estado de ejecución.

Ejemplos:

- ¿Por qué se ha producido este stall?
- ¿Qué instrucción modificó esta dirección?
- ¿Por qué falla este programa?
- ¿Qué diferencia hay entre estas dos ejecuciones?
- ¿Cómo afecta esta configuración de caché?
- ¿Por qué no arranca esta máquina?

Las respuestas deben diferenciar:

- Hechos observados.
- Deducciones.
- Hipótesis.
- Información no disponible.

No permitir que la IA modifique automáticamente proyectos, máquinas o código sin autorización del usuario.

Mantener el simulador completamente utilizable sin IA.

---

15. SISTEMA DE WORKSPACES PROFESIONALES

Consolidar el trabajo actual de workspaces.

Cada workspace debe permitir:

- Distribución independiente.
- Paneles redimensionables.
- Paneles desacoplables cuando sea viable.
- Pestañas.
- Posición de archivos.
- Estado del editor.
- Estado del simulador.
- Cámara 3D.
- Terminal.
- Inspectores.
- Persistencia.
- Restauración.
- Recuperación.
- Navegación sin recargas.
- Atajos.

Crear configuraciones:

- Electrónica.
- Arquitectura.
- Programación.
- Depuración.
- Sistemas operativos.
- Laboratorio.
- Comparación.
- Presentación.
- Personalizado.

No perder el estado al cambiar de workspace.

No reiniciar el simulador al abrir un panel.

No renderizar continuamente escenas ocultas.

Toda modificación debe actualizar inmediatamente las vistas afectadas.

---

16. SISTEMA DE LABORATORIOS REPRODUCIBLES

Crear un formato de laboratorio propio y versionado.

Cada laboratorio podrá incluir:

- Metadatos.
- Máquina inicial.
- Configuración.
- Código.
- Archivos.
- Objetivos.
- Instrucciones.
- Explicaciones.
- Experimentos.
- Averías.
- Preguntas.
- Pruebas.
- Resultados esperados.
- Criterios de evaluación.
- Restricciones.
- Versión mínima del simulador.
- Dependencias.

Permitir:

- Crear.
- Editar.
- Guardar.
- Duplicar.
- Importar.
- Exportar.
- Ejecutar.
- Restaurar.
- Compartir.
- Evaluar.

Validar importaciones y proteger contra archivos maliciosos.

No ejecutar código automáticamente al importar un laboratorio.

---

17. MODO PROFESOR

Crear una arquitectura que permita posteriormente:

- Crear asignaturas.
- Crear prácticas.
- Crear laboratorios.
- Crear exámenes.
- Definir máquinas iniciales.
- Definir objetivos.
- Bloquear configuraciones.
- Introducir averías.
- Definir resultados esperados.
- Evaluar registros.
- Evaluar memoria.
- Evaluar salida.
- Evaluar número de ciclos.
- Evaluar restricciones.
- Reproducir ejecuciones.
- Revisar trazas.
- Exportar resultados.

No es obligatorio crear inicialmente una plataforma multiusuario.

Primero permitir prácticas y evaluación local mediante archivos.

Una futura infraestructura de cuentas, clases y persistencia remota será independiente del simulador.

---

18. EVALUACIÓN AUTOMÁTICA

Crear un motor de evaluación declarativo.

Debe permitir definir condiciones como:

- El programa termina correctamente.
- El registro x10 contiene un valor.
- Una región de memoria contiene determinados datos.
- No se ha modificado una región.
- El número de ciclos es inferior a un límite.
- El programa respeta determinadas restricciones.
- La salida coincide con lo esperado.
- No existen excepciones.
- Se ha utilizado una configuración concreta.

El evaluador debe ser determinista y reproducible.

No utilizar únicamente la salida de consola como criterio.

Generar informes:

- Pruebas superadas.
- Pruebas fallidas.
- Estado esperado.
- Estado observado.
- Diferencias.
- Evidencias.
- Restricciones incumplidas.

---

19. BIBLIOTECA DE CONTENIDO UNIVERSITARIO

Crear una biblioteca inicial progresiva.

Electrónica digital

- Puertas lógicas.
- Tablas de verdad.
- Álgebra de Boole.
- Sumadores.
- Circuitos secuenciales.
- Registros.

Arquitectura

- Ciclo de instrucción.
- ALU.
- Registros.
- Datapath.
- Control.
- Pipeline.
- Riesgos.
- Caché.
- Memoria.

Programación

- Ensamblador.
- Pila.
- Funciones.
- ABI.
- Memoria.
- Algoritmos.
- Optimización.

Sistemas operativos

- Procesos.
- Hilos.
- Planificación.
- Memoria virtual.
- Paginación.
- Sincronización.
- Interrupciones.
- Sistema de archivos.

Cada práctica debe ser ejecutable y tener criterios de aceptación.

No generar cientos de prácticas superficiales. Priorizar calidad, rigor y reproducibilidad.

---

20. INTERFAZ PROFESIONAL

La interfaz debe tener calidad de herramienta profesional.

Referencias conceptuales:

- IDE modernos.
- Software CAD.
- Simuladores electrónicos.
- Herramientas de depuración.
- Software de ingeniería.

No copiar interfaces protegidas. Diseñar una identidad propia.

Funcionalidades

- Tema oscuro.
- Tema claro.
- Paneles.
- Docking.
- Distribuciones.
- Paleta de comandos.
- Atajos.
- Menús.
- Navegación por teclado.
- Accesibilidad.
- Buscador global.
- Pantalla completa.
- Modo presentación.
- Modo laboratorio.
- Modo profesor.
- Modo estudiante.

La interfaz debe ser coherente en todos los módulos.

No crear estilos aislados ni componentes visualmente inconsistentes.

---

21. COMPATIBILIDAD MÓVIL Y TABLET

AsturIA Silicon debe poder utilizarse desde Android, tablet y escritorio.

No desarrollar una segunda aplicación independiente.

Adaptar:

- Paneles.
- Pestañas.
- Editor.
- Terminal.
- 3D.
- Registros.
- Memoria.
- Inspectores.
- Timeline.
- Laboratorios.
- Controles de ejecución.
- Configurador de hardware.

Comprobar:

- WebGL.
- WebAssembly.
- Workers.
- IndexedDB.
- SharedArrayBuffer.
- Teclado virtual.
- Eventos táctiles.
- Pointer Events.
- Descargas.
- Persistencia.
- Memoria.
- Batería.
- Suspensión.
- Pérdida de contexto gráfico.

No considerar DevTools equivalente a una prueba real de Android.

---

22. RENDIMIENTO Y GESTIÓN DE RECURSOS

Establecer presupuestos diferenciados para escritorio y móvil.

Medir:

- Tiempo de arranque.
- Peso de JavaScript.
- Peso de WASM.
- Tiempo de inicialización.
- FPS.
- Memoria.
- Coste de trazabilidad.
- Coste de eventos.
- Coste del editor.
- Coste del 3D.
- Coste de Linux.
- Cambio entre workspaces.
- Restauración de proyectos.
- Persistencia.

Priorizar:

- Lazy loading.
- Code splitting.
- Workers.
- Carga progresiva.
- LOD.
- Texturas optimizadas.
- Memoria dispersa.
- Liberación de recursos.
- Suspensión de vistas ocultas.
- Eventos tipados.
- Buffers limitados.
- Cálculos incrementales.
- Virtualización de listas.
- Renderizado bajo demanda.

No reducir la fidelidad sin medir y documentar el impacto.

---

23. SEGURIDAD Y AISLAMIENTO

La aplicación permitirá importar proyectos y ejecutar código.

Esto exige especial cuidado.

Auditar:

- Importación de archivos.
- Descompresión.
- Path traversal.
- Zip bombs.
- Tamaños máximos.
- Archivos maliciosos.
- XSS.
- Inyección.
- Recursos externos.
- WASM.
- Workers.
- Código de estudiantes.
- Persistencia.
- Exportación.
- Secretos.
- Credenciales.
- Dependencias.
- Licencias.

No ejecutar código importado automáticamente.

No permitir acceso a servicios internos del ordenador.

No exponer credenciales en frontend.

La futura ejecución de código en servidor deberá estar aislada y tratarse como una arquitectura independiente de alto riesgo.

---

24. ELIMINACIÓN DEFINITIVA DE VERCEL

Eliminar Vercel como dependencia de AsturIA Silicon.

Auditoría

Buscar:

- vercel.json.
- Configuraciones.
- Scripts.
- Variables.
- Dependencias.
- SDK.
- Serverless Functions.
- Edge Functions.
- Rewrites.
- Redirects.
- Cabeceras.
- GitHub Actions.
- URLs.
- Documentación.
- Configuración de build.
- Dependencias indirectas.

Clasificar cada hallazgo.

Eliminación

- Retirar configuraciones innecesarias.
- Retirar dependencias.
- Actualizar scripts.
- Actualizar documentación.
- Mantener referencias históricas justificadas.
- Sustituir configuraciones necesarias por soluciones neutrales.

No eliminar funcionalidades.

No modificar ni eliminar recursos remotos de Vercel.

---

25. DESPLIEGUE TEMPORAL MEDIANTE GITHUB PAGES

Quiero probar AsturIA Silicon desde el móvil sin estar conectado a la misma red que el ordenador.

Utilizar GitHub Actions y GitHub Pages.

Auditar primero la compatibilidad con alojamiento estático.

Comprobar:

- Framework.
- Bundler.
- Build.
- Backend.
- WASM.
- Workers.
- Modelos 3D.
- Texturas.
- Imágenes Linux.
- Variables.
- Cabeceras.
- Rutas.
- Persistencia.
- APIs externas.

Configurar una base parametrizable que permita:

- Localhost.
- GitHub Pages bajo subruta.
- Futuro silicon.asturia.es bajo raíz.

No hardcodear la URL pública.

Workflow

Crear:

.github/workflows/deploy-pages.yml

Debe:

- Instalar herramientas reproduciblemente.
- Configurar Node y Rust.
- Construir WASM.
- Ejecutar validaciones.
- Construir frontend.
- Verificar artefactos.
- Publicar mediante GitHub Pages.
- Fallar ante errores.

Utilizar permisos mínimos:

- contents: read.
- pages: write.
- id-token: write.

Configurar concurrencia.

No utilizar tokens personales si no son necesarios.

Ramas

Comprobar las ramas existentes antes de crear nuevas.

Estrategia propuesta:

- main: estable.
- develop: integración.
- deploy/mobile-preview: publicación temporal.
- checkpoint/*: recuperación.

No eliminar ni renombrar ramas existentes sin autorización.

Desplegar únicamente desde la rama autorizada o mediante ejecución manual controlada.

No publicar cambios experimentales incompletos.

Validación real

Comprobar mediante HTTPS:

- HTTP.
- JavaScript.
- CSS.
- WASM.
- MIME.
- Workers.
- Modelos.
- Texturas.
- Navegación.
- Persistencia.
- Editor.
- Simulador.
- Eventos.
- Errores de consola.
- Recursos 404.

No declarar el despliegue correcto únicamente porque el workflow termine correctamente.

---

26. LIMITACIONES DE GITHUB PAGES

GitHub Pages es temporal.

Auditar:

- COOP.
- COEP.
- CSP.
- CORP.
- SharedArrayBuffer.
- WASM multihilo.
- v86.
- Cabeceras personalizadas.
- Rutas SPA.
- Tamaño de artefactos.
- Recursos pesados.

Si una funcionalidad no puede funcionar correctamente, documentar:

- Causa.
- Impacto.
- Alternativa.
- Solución temporal.
- Necesidad de otra infraestructura.

No utilizar soluciones inseguras para forzar compatibilidad.

No modificar la arquitectura del simulador únicamente para adaptarla a las limitaciones de GitHub Pages.

---

27. REPOSITORIO PRIVADO Y FUTURO ASTURIA.ES

Posteriormente convertiré el repositorio en privado.

No cambiar todavía su visibilidad.

Preparar la transición a:

https://silicon.asturia.es

Mantener:

- Repositorio independiente.
- Build independiente.
- Versionado independiente.
- Despliegue independiente.
- Dependencias independientes.
- Posibilidad de backend independiente.

Auditar:

- DNS.
- HTTPS.
- Nginx.
- Caddy.
- Docker.
- Cloudflare.
- Brotli.
- gzip.
- MIME WASM.
- Cabeceras.
- Cache-Control.
- CORS.
- Autenticación.
- Persistencia.
- Aislamiento.

No crear todavía infraestructura en asturia.es.

Documentar cómo retirar la publicación temporal de GitHub Pages cuando llegue el momento.

---

28. AUTORIZACIONES DE GIT Y DESPLIEGUE

Para la fase concreta de migración de infraestructura autorizo:

- Crear el workflow.
- Crear la rama deploy/mobile-preview.
- Configurar GitHub Pages.
- Realizar los commits necesarios.
- Realizar push de la rama de despliegue.
- Ejecutar el workflow.
- Publicar la versión temporal.
- Validar la URL pública.

No autoriza:

- Mezclar ramas experimentales indiscriminadamente.
- Publicar funcionalidades incompletas sin advertirlo.
- Eliminar ramas.
- Eliminar repositorios.
- Cambiar visibilidad.
- Modificar asturia.es.
- Modificar DNS.
- Eliminar recursos de Vercel.
- Publicar secretos.
- Desplegar futuras versiones sin autorización.

Antes del push revisar el diff completo y el artefacto publicado.

Si la rama actual contiene cambios funcionales no autorizados previamente, separarlos de la migración o solicitar autorización antes de incluirlos.

---

29. DOCUMENTACIÓN MAESTRA

Crear o actualizar, evitando duplicidades:

- docs/project/ROADMAP_MAESTRO.md
- docs/project/PLAN_INTEGRACION.md
- docs/project/CONFIGURADOR_HARDWARE.md
- docs/project/CONTRATO_EVENTOS.md
- docs/project/INFRAESTRUCTURA.md
- docs/project/COMPATIBILIDAD_MOVIL.md
- docs/project/DESPLIEGUE_FUTURO.md
- docs/project/LABORATORIOS.md
- docs/project/SEGURIDAD.md

No sustituir documentación válida sin motivo.

Mantener las ADR.

Crear nuevas ADR para decisiones importantes:

- Modelo declarativo de hardware.
- Motor de caché.
- Memoria dispersa.
- Reversibilidad.
- Comparador.
- Laboratorios.
- Observación de Linux.
- Despliegue.

---

30. PLAN DE IMPLEMENTACIÓN POR FASES

Fase 0 — Auditoría integral

- Estado real del repositorio.
- Arquitectura.
- Dependencias.
- Capacidades.
- Pruebas.
- Limitaciones.
- Contratos.
- Configuraciones actuales.
- Infraestructura.

Fase 1 — Consolidación

- Contrato de eventos.
- Editor.
- Workspaces.
- Persistencia.
- Reactividad.
- Recuperación.
- Corrección de defectos existentes.

Fase 2 — Modelo declarativo de máquina

- Esquema.
- Validación.
- Capacidades.
- Componentes.
- Conexiones.
- Serialización.
- Migraciones.
- Plantillas.

Fase 3 — Configurador de hardware

- CPU.
- RAM.
- Memorias.
- Cachés.
- Buses.
- Periféricos.
- Validación.
- Biblioteca de máquinas.

Fase 4 — Inspector y trazabilidad

- Inspector universal.
- Navegación código-hardware.
- Historial de registros.
- Historial de memoria.
- Proveniencia.
- Visualización.

Fase 5 — Depuración reversible

- Snapshots.
- Deltas.
- Navegación temporal.
- Reproducción.
- Búsqueda de cambios.

Fase 6 — Comparador y experimentos

- Máquinas paralelas.
- Comparación.
- Estadísticas.
- Experimentos.
- Exportación.

Fase 7 — Linux observable

- Integración.
- Instrumentación.
- Procesos.
- Memoria.
- Sistema operativo.
- Separación de fidelidad.

Fase 8 — Averías y diagnóstico

- Incidencias.
- Fallos.
- Evidencias.
- Soluciones.
- Evaluación.

Fase 9 — Laboratorios y modo profesor

- Formato.
- Editor de prácticas.
- Evaluación.
- Reproducción.
- Exportación.

Fase 10 — Calidad profesional

- 3D.
- UI.
- Accesibilidad.
- Móvil.
- Rendimiento.
- Seguridad.

Fase 11 — Infraestructura

- Eliminar Vercel.
- GitHub Pages temporal.
- Pruebas móviles.
- Preparación de producción.

Las fases pueden solaparse únicamente cuando sus dependencias estén controladas.

No se considera aceptada una fase solo porque compile o pase pruebas superficiales.

---

31. CRITERIOS GENERALES DE ACEPTACIÓN

Toda funcionalidad nueva debe cumplir:

- Implementación real.
- Contrato definido.
- Pruebas unitarias.
- Pruebas de integración.
- Pruebas de regresión.
- Persistencia cuando corresponda.
- Manejo de errores.
- Documentación.
- Accesibilidad básica.
- Impacto de rendimiento medido.
- Compatibilidad declarada.
- Fidelidad declarada.
- Sin regresiones.
- Sin funcionalidades decorativas engañosas.

Toda configuración debe tener una consecuencia real o estar explícitamente marcada como visual, educativa o todavía no implementada.

---

32. PRIMERA TAREA OBLIGATORIA

No comiences implementando todas estas funcionalidades.

Primero:

1. Lee la documentación.
2. Inspecciona el estado actual.
3. Revisa los cambios en curso.
4. Identifica qué funcionalidades ya existen.
5. Clasifica cada requisito de este prompt:
   - Implementado.
   - Parcialmente implementado.
   - Planificado.
   - No implementado.
   - Requiere investigación.
   - Requiere una decisión arquitectónica.
6. Identifica dependencias.
7. Detecta contradicciones.
8. Estima complejidad por fase, sin inventar plazos.
9. Actualiza la hoja de ruta.
10. Propón el siguiente entregable concreto.

No rehagas trabajo existente.

No declares ninguna fase aceptada sin evidencia.

No realices una reorganización masiva del repositorio.

No hagas commits funcionales adicionales sin autorización expresa.

La autorización de publicación descrita anteriormente se limita a la migración de infraestructura.

---

33. INFORME FINAL DE CADA FASE

Entregar siempre:

- Objetivo.
- Estado inicial.
- Decisiones.
- Implementación.
- Archivos modificados.
- Diffstat.
- Tests.
- Resultados.
- Mediciones.
- Limitaciones.
- Riesgos.
- Regresiones.
- Funcionalidades reales.
- Funcionalidades simuladas.
- Funcionalidades pendientes.
- ADR creadas.
- Compatibilidad.
- Siguiente fase.

No ocultar fallos.

No presentar capturas como prueba de correctitud.

No presentar animaciones como simulaciones.

No presentar emulaciones como hardware real.

No presentar pruebas locales como validación de producción.

La prioridad absoluta de AsturIA Silicon es convertirse en una herramienta de ingeniería y aprendizaje técnicamente fiable, extensible, reproducible y profesional.
