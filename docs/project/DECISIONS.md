# Decisiones

ADR-001 a ADR-011 están **aceptadas** por el usuario (2026-12-24). El usuario resolvió ADR-012 a ADR-018 una por una el mismo día:

| ADR | Resolución |
|---|---|
| 012, 013, 014, 016 | Aceptadas con condiciones |
| 015 | Modificada: arquitectura híbrida |
| 017 | Implementación aplazada; el objetivo sigue |
| 018 | Aceptada |

En cada una se conserva la propuesta original y, debajo, la **resolución** con las condiciones del usuario. **Si difieren, manda la resolución.** Dentro de ella, las líneas «Condición», «Condiciones», «Decisión» y «Criterio de aceptación» recogen lo decidido por el usuario; las demás son su desarrollo técnico, que se puede corregir sin cambiar la decisión. El detalle técnico está en [[ARQUITECTURA_INTEGRAL]]. **Nada de esto está implementado.**

## ADR-001 — Aislamiento y despliegue independiente
- **Alternativas:** `sim.asturi.es` independiente; `asturi.es/silicon`; integración en el portfolio.
- **Decisión:** repositorio y proyecto Vercel propios; el portfolio solo enlazará al simulador.
- **Consecuencias:** sin código compartido. La identidad visual se replica por diseño, no por dependencia.

## ADR-002 — Tres crates en lugar de ocho
- **Alternativas:** ocho crates de `SPEC.md`; uno solo.
- **Decisión:** `silicon-core`, `silicon-asm` y `silicon-wasm`.
- **Justificación:** separa lo que cambia por motivos distintos sin crear API internas prematuras.
- **Consecuencias:** los límites internos dependen de la visibilidad de módulos y de la revisión.

## ADR-003 — ISA propia de formato único y CPU multiciclo
- **Alternativas:** empezar con RV32I; ISA propia de longitud variable.
- **Decisión:** `ISA_V1.md`.
- **Justificación:** un solo formato se decodifica y se explica con facilidad, y las etapas preparan el pipeline.
- **Consecuencias:** no hay compiladores externos hasta la fase 11. RV32I será otro decodificador, no una ampliación de esta ISA.

## ADR-004 — React, TypeScript y Vite, con Three.js directo
- **Alternativas:** Svelte o Preact; TypeScript sin framework; React Three Fiber.
- **Decisión:** React para los paneles y Three.js imperativo en un módulo aislado.
- **Justificación:** la interfaz tiene muchos paneles con estado, y React facilita el mantenimiento. Un Three.js directo evita que React participe en cada fotograma.
- **Consecuencias:** más descarga que Svelte o Preact. Se medirá frente al objetivo de 10 MB.

## ADR-005 — `wasm-bindgen` con `wasm-pack` como dependencia local
- **Alternativas:** `wasm-bindgen-cli` global; interfaz WASM manual.
- **Decisión:** `wasm-pack` en `devDependencies`, sin instalación global.
- **Consecuencias:** el target `wasm32-unknown-unknown` sí modifica la instalación de `rustup` y necesita autorización en la fase 3.

## ADR-006 — Deltas transferidos, sin `SharedArrayBuffer`
- **Decisión:** mensajes por lotes con buffers transferibles.
- **Justificación:** evita cabeceras COOP/COEP y basta con una actualización por fotograma.
- **Consecuencias:** se revisará solo si las mediciones muestran un cuello de botella.

## ADR-007 — Esquema 2D dentro del MVP
- **Decisión:** vista 2D accesible en la fase 4, antes de la escena 3D.
- **Justificación:** cubre accesibilidad y falta de WebGL, y permite validar los datos antes de invertir en 3D.

## ADR-008 — Estado compacto completo en lugar de deltas
- **Contexto:** `SPEC.md` propone deltas para no serializar todo el estado en cada fotograma.
- **Alternativas:** deltas incrementales; registro de páginas de memoria modificadas.
- **Decisión:** cada actualización lleva el estado sin memoria (152 bytes, y hasta 1.472 más del historial del pipeline), la ventana de memoria visible y los últimos 256 eventos (8 KiB como máximo).
- **Justificación:** el estado es tan pequeño que un delta no ahorra nada, y un mensaje perdido no puede desincronizar la interfaz.
- **Consecuencias:** a alta velocidad se descartan eventos; los saltos en `sequence` lo revelan. Matiza ADR-006, que hablaba de deltas.

## ADR-009 — El pipeline comparte bus y RAM con la CPU multiciclo
- **Alternativas:** memorias separadas de instrucciones y datos (Harvard).
- **Decisión:** un solo bus, con prioridad para Memory.
- **Justificación:** el conflicto estructural es real y visible, y las vistas existentes siguen mostrando la verdad.
- **Consecuencias:** cada `LOAD` o `STORE` cuesta al menos un ciclo de lectura. Las cachés de la fase 8 lo reducirán.

## ADR-010 — Hardware de la fase 8
- **Decisión:** dos cachés pequeñas de correspondencia directa y periféricos en memoria al final del espacio de direcciones. Sin DMA ni otros buses.
- **Alternativas:** caché única; instrucciones propias de entrada y salida; DMA con arbitraje.
- **Justificación:** dos cachés enseñan por qué se separan, ocho líneas caben en pantalla y las direcciones altas se alcanzan con el inmediato de `LOAD` y `STORE`. `SPEC.md` pide aplazar el DMA hasta que haga falta.
- **Consecuencias:** la ISA gana `RTI`, que solo existe durante una interrupción. Los programas de la ISA v1 no cambian.

## ADR-011 — RV32I en los mismos procesadores
- **Decisión:** los dos procesadores trabajan con `Operation`, una descripción común de las instrucciones. RV32I aporta su decodificador, su ejecución y su ensamblador.
- **Alternativas:** otro par de procesadores; traducir RV32I a la ISA v1; un `trait` genérico.
- **Justificación:** una sola implementación de etapas, riesgos, cachés e interrupciones, probada con las dos arquitecturas. Traducir ocultaría lo que se quiere enseñar.
- **Consecuencias:** el bus gana cuatro líneas de habilitación de bytes, que solo se activan en RV32I. Las huellas de estado de la ISA v1 no cambian. `mret` se admite sin CSR para volver de una interrupción (`RV32I.md`).

## ADR-012 — El motor educativo y la máquina virtual son dos motores
- **Alternativas:** ampliar `silicon-core` hasta arrancar Linux; sustituirlo por un emulador.
- **Decisión:** dos motores en workers distintos, sin estado compartido.
- **Justificación:** el motor avanza por microfases y sus fallos son terminales. Linux necesita privilegios, traducción de direcciones, traps recuperables y mucha más velocidad (`AUDITORIA_INTEGRAL.md`, sección 11). Unirlos empeoraría los dos.
- **Consecuencias:** la relación entre un programa de Linux y el hardware dibujado se explica, no se simula, y la interfaz debe decirlo.

### Resolución del usuario, 2026-12-24: aceptada con condiciones
- **Condición:** la separación no debe convertir Linux en una caja negra. Hay que poder instrumentar y explicar, cuando sea técnicamente posible, procesos, memoria, archivos, llamadas al sistema, interrupciones y comunicaciones, y documentar posibilidades y límites reales.
- **Qué cambia:** la máquina virtual entrega también **observaciones**, con su propio tipo y origen. Siguen sin mezclarse con los eventos del motor.
- **Comprobado:** el Linux de `poc/v86`, sin modificar, publica sus procesos, memoria, llamadas al sistema, cambios de proceso e interrupciones a quien sea administrador dentro de él (`docs/audit/datos/linux-observabilidad.txt`). Es información **de Linux, no de v86**. Falta el programa que la recoja y la envíe.
- **Matiza la propuesta:** «se explica, no se simula» vale para el hardware dibujado. Lo que hace Linux por dentro sí se podrá observar.
- **Límite:** no habrá microfases, cachés ni cables de esa CPU. v86 no los simula. Sus registros existen, pero solo se leen por una vía privada.

## ADR-013 — v86 primero; RISC-V con Linux, después
- **Alternativas:** mini-rv32ima, semu, qemu-wasm, container2wasm.
- **Decisión:** v86 tras una interfaz `VirtualMachine`. Un emulador RISC-V sería otra implementación de la misma interfaz.
- **Justificación:** licencia BSD-2, madurez, pantalla, teclado y disco. RISC-V encaja mejor con lo que se enseña, pero exige más trabajo propio.
- **Comprobado:** `poc/v86` arranca Linux en Chrome y Firefox, también con el servidor apagado.
- **Consecuencias:** x86 de 32 bits; sin Windows moderno. Publicar una imagen obliga a publicar sus fuentes (`LICENCIAS.md`).

### Resolución del usuario, 2026-12-24: aceptada con condiciones
- **Condiciones:** poder sustituir v86 o añadir otros motores sin reescribir la aplicación; no cerrar la puerta a x86-64 ni a Linux sobre RISC-V; no distribuir imágenes ni firmware sin verificar antes licencias y obligaciones de redistribución y de publicación de fuentes.
- **Qué cambia:** la interfaz deja de suponer v86. Cada motor declara arquitectura, memoria, pantalla, discos y qué deja observar, y todos pasan la misma batería de pruebas.
- **Abierto, no prometido:** x86-64 y RISC-V tienen candidatos, pero ninguno se ha ejecutado aquí.
- **Distribución:** nada se publica sin superar la lista de control de [[ARQUITECTURA_INTEGRAL]] y sin autorización expresa.

## ADR-014 — Evento v2 con instrucción, origen y destino
- **Alternativas:** seguir deduciéndolos en TypeScript; un segundo canal de eventos educativos.
- **Decisión:** ampliar el evento actual y subir el protocolo a la versión 5, con las constantes de TypeScript generadas desde Rust.
- **Justificación:** hoy la página deduce cables a partir del texto desensamblado. Esa deducción ya ha producido un dato falso: conexiones equivocadas en un `STORE` con forwarding, corregidas el 2026-12-24. Explicaciones y animaciones necesitan datos del motor.
- **Consecuencias:** cambia el tamaño del evento y hay que medir su coste. Las huellas de estado no cambian.

### Resolución del usuario, 2026-12-24: aceptada con condiciones
- **Condiciones:** presupuestos de rendimiento, instrumentación configurable y ninguna optimización que genere explicaciones o conexiones visuales incorrectas.
- **Dato de partida:** guardar eventos cuesta hoy en torno a un 20 % de velocidad en el multiciclo y entre un 11 y un 15 % en el pipeline. Es un bucle de prueba, en Node y en un equipo: **orienta, no garantiza** ([[BASELINE_RENDIMIENTO]]). El 22 % que figuraba antes salía de una medición con orden fijo.
- **Qué cambia:** límites de coste por nivel de traza y una regla: **optimizar puede quitar información, nunca cambiarla**. Lo que falta se muestra como desconocido.
- **Si no se cumple el presupuesto:** se simplifica el evento o se baja el nivel por defecto. No se deduce lo que falte.

## ADR-015 — Geometría por código; GLB solo por excepción
- **Alternativas:** modelos de Blender, bibliotecas CAD, KiCad.
- **Decisión:** mantener la geometría generada. Un GLB entra solo si una pieza no se puede generar con calidad, con Meshopt y licencia registrada.
- **Justificación:** medido con el ordenador completo: 5,4 KB gzip de código frente a 232 KB de GLB comprimido más unos 66 KB de cargadores, y sin ganar tiempo de carga.
- **Consecuencias:** cada pieza cuesta trabajo de modelado en código; a cambio es paramétrica y no arrastra licencias.

### Resolución del usuario, 2026-12-24: modificada
La propuesta original queda **sustituida** por esta:

- **Decisión:** arquitectura híbrida.
  - Geometría procedural para lo repetitivo y paramétrico.
  - Modelos 3D externos para los componentes que necesiten más fidelidad.
  - Materiales e iluminación de calidad.
  - Cambiar un modelo no toca la lógica electrónica.
  - Niveles de detalle, instanciación y carga bajo demanda cuando proceda.
- **Criterio de aceptación:** el realismo visual se aprueba por separado. El menor tamaño del código no se impone sobre la calidad gráfica.
- **Corrección a la justificación original:** la comparación entre código y GLB exportó **la misma geometría**. Midió peso y tiempo, no fidelidad, y no servía para descartar modelos mejores.
- **Consecuencias:** entran modelos con ficha de licencia y procedencia, más descarga bajo demanda y dos fuentes de geometría que deben parecer una sola.
- **Cómo se decide:** una prueba piloto con criterios de fidelidad, en [[ARQUITECTURA_INTEGRAL]]. Peso y número de triángulos se anotan, pero no puntúan como fidelidad.
- **Pendiente:** no se ha probado ningún modelo externo. La aprobación personal de la placa por el usuario **también está pendiente**.

## ADR-016 — CodeMirror 6, IndexedDB y proyectos `.astur-silicon`
- **Alternativas:** Monaco; OPFS; ZenFS o LightningFS.
- **Decisión:** conservar CodeMirror, guardar en IndexedDB y exportar un ZIP con manifiesto, leído y escrito con `fflate`.
- **Justificación:** 110 KB frente a 813 KB de descarga y 70 ms frente a 299 ms hasta poder escribir, medidos en `poc/editor`. Monaco no admite móviles y atrapa el tabulador. IndexedDB da transacciones; ZenFS es LGPL.
- **Comprobado:** varios archivos, recarga, exportación y edición de RISC-V, C y Rust, en Chrome y Firefox.
- **Consecuencias:** una dependencia nueva (`fflate`, MIT). OPFS se revisará para discos virtuales.

### Resolución del usuario, 2026-12-24: aceptada con condiciones
- **Condiciones:** antes de la importación definitiva, definir seguridad, validación, límites de tamaño, protección contra rutas maliciosas y versionado del formato. Nunca ejecutar automáticamente código de proyectos importados.
- **Qué cambia:** la especificación de importación de [[ARQUITECTURA_INTEGRAL]] es requisito previo del código. Recoge lo que `poc/editor` ya hace y las carencias encontradas.
- **Margen:** la versión 1 aún no se ha publicado, así que puede cambiar sin migración hasta entonces.

## ADR-017 — Las explicaciones son datos validados contra los eventos
- **Alternativas:** textos dentro de los componentes; texto generado por un modelo de lenguaje.
- **Decisión:** plantillas en `content/`, comprobadas al compilar.
- **Justificación:** es lo que impide explicar algo que el motor no hizo.
- **Consecuencias:** depende de ADR-014; no se empieza antes.

### Resolución del usuario, 2026-12-24: implementación aplazada
- **Condiciones:** el objetivo sigue vigente. Primero se define el contrato de eventos que permitirá explicar la ejecución real. Ninguna explicación puede contradecir el estado del procesador o de la simulación.
- **Qué cambia:** el contrato pasa al bloque C, junto a ADR-014. Las plantillas y los textos esperan en el bloque E.
- **Se reabre cuando:** el evento v2 supere sus pruebas y un ejemplo completo demuestre el contrato.

## ADR-018 — No se reorganiza el repositorio
- **Alternativas:** crear las carpetas de la especificación; un paquete por subsistema.
- **Decisión:** los subsistemas entran en la estructura actual, con reglas de dependencia. `tests/unit/architecture.test.ts` comprueba las que tienen código hoy: escena, motor e interfaz.
- **Justificación:** la especificación pide no mover archivos sin necesidad, y la separación importante ya existe.
- **Consecuencias:** si un subsistema gana un segundo consumidor, se extraerá entonces.

### Resolución del usuario, 2026-12-24: aceptada
- **Condiciones:** establecer límites de responsabilidad entre módulos y criterios objetivos para reorganizar en el futuro. Sin refactorización general preventiva.
- **Qué cambia:** ambos quedan escritos en [[ARQUITECTURA_INTEGRAL]].

## ADR-023 — Alojamiento sin proveedor

- **Decisión:** la web se compila con rutas relativas y sirve igual en local, en una carpeta y en la raíz de un dominio. Las cabeceras de seguridad están en `apps/web/security-headers.json`; la política de contenidos va también dentro de la página. Vercel deja de usarse, lo que sustituye la parte de alojamiento de ADR-001.
- **Motivo:** ninguna función necesitaba Vercel. GitHub Pages, provisional, no admite cabeceras propias.
- **Alternativas:** una base distinta para cada destino: obliga a compilar y probar cada uno por separado.
- **Consecuencias:** en Pages no hay `frame-ancestors`, `nosniff`, `Permissions-Policy` ni caché larga, y los workers no heredan la política. Otro alojamiento puede enviar las cabeceras del archivo.
- **Límite:** si la web llegara a tener rutas propias, la base relativa dejaría de servir.

## ADR-019 — Modelo declarativo de máquina

**Propuesta, 2026-12-25.** Diseño, ya revisado: [[CONFIGURADOR_HARDWARE]].

**Aceptada por el usuario el 2026-12-25**, con la corrección de C-1. Propuesta original a continuación.

- **Contexto:** la configuración son cinco valores sin versión, con sus límites repetidos en tres sitios de la web, y la web puede mostrar una que el motor ha rechazado.
- **Alternativas:** esquema JSON validado en la web, que separa los límites del motor que los cumple; un documento genérico de componentes y conexiones, que permitiría describir máquinas que el motor no sabe ejecutar.
- **Decisión propuesta:** catálogo y validador únicos en el motor; documento versionado y cerrado; la web muestra la configuración aplicada que devuelve el motor.
- **Consecuencias:** cada capacidad nueva empieza por el motor. Conexiones y placa libres quedan fuera hasta que el motor las modele. El protocolo pasa a la versión 7 y el proyecto, a la 2.

## ADR-024 — Laboratorio de máquinas

**Propuesta, 2026-12-25. Pendiente del usuario.** Diseño: [[LABORATORIO_MAQUINAS]].

**Autorizada por el usuario el 2026-12-25** como base de L1a y, el mismo día, de las fases siguientes. Al implementar L1a, la biblioteca se guarda en un único documento en vez de tres almacenes: [[LABORATORIO_MAQUINAS]], sección 10.

- **Contexto:** el proyecto guarda una sola máquina, y comparar dos obliga a ejecutarlas a mano y apuntar las cifras.
- **Alternativas:** usar el worker de la sesión, que reiniciaría el programa abierto; un worker por máquina, que añade memoria y ruido sin necesidad con dos; subir de versión la base de datos actual, que impediría volver a una versión anterior de la aplicación.
- **Decisión propuesta:** biblioteca de máquinas y experimentos en una base de datos aparte; un worker propio que ejecuta las máquinas de una en una con el mismo motor; proyecto en versión 3, que lee las anteriores y se exporta en la 2 cuando basta.
- **Consecuencias:** el primer incremento no cambia el motor. Las métricas que este no cuenta quedan fuera, sin estimarlas. La primera divergencia espera a un cambio del motor.

## ADR-025 — Historial de archivos en el navegador

**Propuesta, 2026-12-25. Implementada. Apta en la segunda auditoría; pendiente del usuario.** El usuario la fijó como requisito prioritario.

- **Contexto:** deshacer desaparecía al recargar y un archivo borrado no se podía recuperar.
- **Alternativas:** guardar el historial en la base de los archivos, que obliga a subir su versión e impide volver a una aplicación anterior; usar Git en el navegador, una dependencia grande para lo que se necesita.
- **Decisión propuesta:** una base aparte, con un índice y cada contenido una sola vez, identificado por su SHA-256. Lo que se va a perder se guarda antes de cambiar los archivos.
- **Consecuencias:** cada borrado o sustitución espera a una escritura más. Límites: 500 entradas, 64 MiB y 7 copias diarias. Si falta espacio, el historial cede el suyo a los archivos, incluso lo que acaba de guardar: entonces se puede deshacer hasta recargar, pero no después. Borrar los datos del navegador borra también el historial.
