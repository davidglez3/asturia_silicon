# Arquitectura del simulador integral

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

Fase 2 de [[SPEC_INTEGRAL]]. Parte del código que existe ([[AUDITORIA_INTEGRAL]]) y amplía [[ARCHITECTURE]], que sigue vigente para el motor. Las decisiones están en [[DECISIONS]], ADR-012 a ADR-018, **resueltas por el usuario el 2026-12-24**: cuatro aceptadas con condiciones, una modificada (015), una aplazada (017) y una aceptada.

**Los contratos de este documento son diseño, no código.** Donde algo ya existe, se dice.

## Idea central: dos máquinas que no se confunden

```mermaid
flowchart LR
  subgraph E["Motor educativo · worker 1"]
    CORE["silicon-core (Rust)"] --> EV["eventos v2"]
  end
  subgraph V["Máquina virtual · worker 2, solo si se abre"]
    VM["v86 + Linux"] --> OBS["observaciones"]
  end
  subgraph M["Hilo principal"]
    CLIENT["clientes de worker"] --> STORE["estado de solo lectura"]
    STORE --> SCENE["escenas 3D y 2D"]
    STORE --> EDU["explicaciones"]
    STORE --> UI["interfaz"]
    VFS["archivos del proyecto"] --> UI
  end
  EV --> CLIENT
  OBS --> CLIENT
  UI -- órdenes --> CLIENT
  VFS <--> IDB[("IndexedDB")]
```

| | Motor educativo | Máquina virtual |
|---|---|---|
| Qué ejecuta | Programas V1 y RV32I sin sistema operativo | Linux de verdad, x86 de 32 bits |
| Qué se ve | Cada microfase, cable y registro | Consola y contador de instrucciones. Previsto: pantalla y lo que Linux observa de sí mismo |
| Determinista | Sí, con huella comprobable | No se promete |
| Cuándo se descarga | Al abrir la página | Cuando el usuario la abre |

Son arquitecturas distintas y **no comparten estado**. La interfaz nunca dibuja en la placa educativa una actividad que proceda de la máquina virtual como si fuera del motor, ni al revés.

## Recorrido del usuario

Los ocho pasos y qué hay detrás de cada uno hoy.

| Paso | Dónde | Qué es | Estado |
|---|---|---|---|
| 1. Observar un componente físico | Vista «Placa» | Representación ilustrativa; CPU, RAM, reloj, buses y pantalla muestran datos del motor | En la aplicación |
| 2. Inspeccionar su electrónica | «Chip», «Transistores» | MOSFET, FinFET y capas: Representación ilustrativa. Celdas CMOS: simuladas como interruptores | En la aplicación |
| 3. Modificar un circuito educativo | «Puertas» y «Transistores» | Se cambian entradas de circuitos fijos, simulados por el núcleo. Dibujar uno propio no existe | Parcial |
| 4. Escribir un programa | Editor | Proyecto con archivos y carpetas (`apps/web/src/project`), y un programa suelto por arquitectura | En la aplicación |
| 5. Compilarlo | `silicon-asm` | Ensamblador V1 y RV32I. **C y Rust no se compilan** | En la aplicación |
| 6. Ejecutarlo | Motor educativo | Simulación por microfases, con huella comprobable | En la aplicación |
| 7. Arrancar una máquina independiente | `poc/v86` | Linux real sobre un x86 emulado | Prueba de concepto |
| 8. Entender qué es cada cosa | Rótulo permanente en cada vista | «Simulado por AsturIA», «Ilustración» o «Máquina emulada (x86)» | Notas hoy; rótulo común, bloque E |

El paso 6 no lleva al 7: un programa RV32I no se ejecuta en la máquina x86. La interfaz los presenta como dos caminos, nunca como dos etapas de uno.

### Tres palabras que no son sinónimas

- **Simulación educativa** (motor propio): reproduce el comportamiento de un computador inventado o de RV32I, paso a paso y para explicarlo. No arranca sistemas operativos.
- **Emulación** (v86): software que imita un PC x86 de 32 bits con fidelidad suficiente para que Linux arranque sin modificar. No enseña el interior de esa CPU, pero sí deja observar qué hace Linux.
- **Virtualización** (VirtualBox, KVM, Hyper-V): el procesador real ejecuta al invitado con ayuda del hardware. Una página web no tiene acceso a ella: **aquí no se virtualiza nada**.

## Dónde vive cada subsistema

No se mueven carpetas para imitar el árbol de la especificación. Cada pieza nueva entra donde ya está lo parecido.

| Subsistema pedido | Hoy | Destino |
|---|---|---|
| `simulation-core/{cpu,isa,memory,cache,bus,peripherals,circuits,electronics}` | `crates/silicon-core/src/{cpu,memory,bus,logic,…}` | Igual |
| `simulation-core/events` | `crates/silicon-core/src/trace.rs` | Igual, evento v2 |
| `editor/compilation` | `crates/silicon-asm` | Igual |
| Frontera y protocolo | `crates/silicon-wasm`, `apps/web/src/simulator/decode.ts` | Igual; las constantes de TypeScript se generan desde Rust |
| `workers` | `apps/web/src/workers` | Igual, más `vm.worker.ts` |
| `graphics/{hardware,motherboard,components,cpu,transistors,materials,lighting,lod}` | `apps/web/src/rendering/*.ts` | Igual. Subcarpeta `computer/` para la torre |
| `editor/{code,files,projects}` | `apps/web/src/editor` | Igual, más `apps/web/src/project` |
| `persistence/*` | `localStorage` en `session.ts` | `apps/web/src/project` |
| `education/*` | No existe | `apps/web/src/education` (código) y `content/` (textos) |
| `emulation/{v86-adapter,virtual-machine}` | No existe | `apps/web/src/machine` |
| `emulation/disk-images` | No existe | Fuera de git: receta en `images/`, binarios como descarga aparte |
| `emulation/qemu-research` | [[COMPARATIVA_PROYECTOS]] | Solo documentación |

## Reglas de dependencia

1. `silicon-core` no conoce WASM, navegador, escena ni textos. Funciona y se prueba sin interfaz.
2. `rendering` lee `Snapshot` y eventos. No importa `workers` ni envía órdenes: la escena no puede alterar un resultado.
3. `education` lee eventos y estado. No calcula valores; si falta un dato, la explicación no se muestra.
4. `project` no conoce el motor: guarda y devuelve archivos.
5. `machine` no importa `simulator`, ni al contrario. Se unen solo en la interfaz.
6. Un módulo pesado (Three.js, máquina virtual, modelos 3D, contenidos) se carga cuando se abre.
7. Ningún módulo salvo `machine` nombra a v86 ni a otro emulador.
8. Un modelo 3D no contiene lógica: `simulator` y `silicon-core` no saben qué aspecto tiene una pieza.

`tests/unit/architecture.test.ts` recorre todos los `import` y comprueba las que ya tienen código: la escena no da órdenes al motor, y el motor y su sesión no conocen la interfaz. Las de la máquina virtual, el editor de archivos y las explicaciones **aún no se comprueban**: sus módulos no existen en la aplicación.

## Contratos

Nueve módulos y una frontera por módulo. «Existe» indica dónde está hoy el contrato.

| Módulo | Recibe | Entrega | No puede | Existe |
|---|---|---|---|---|
| Motor RISC-V y V1 | Imagen ensamblada, órdenes de avance | Estado y eventos, por el protocolo v4 | Conocer navegador, escena o textos | `crates/silicon-wasm`, `WASM_PROTOCOL.md` |
| Simulación electrónica | Circuito y entradas | Niveles por nodo e instante | Leer o alterar el estado de la CPU | `silicon-core/src/logic`, `apps/web/src/lab` |
| 3D | `Snapshot` inmutable y selección | Selecciones del usuario | Enviar órdenes ni calcular valores | `BoardView` en `rendering/view.ts` |
| Máquina virtual | Memoria, órdenes, texto | Estado, texto serie, instantáneas, observaciones | Importar el motor ni usar la red | `VirtualMachine` en `poc/v86` |
| Editor | Texto, lenguaje, diagnósticos | Cambios de texto | Guardar o ejecutar por su cuenta | `createState` en `poc/editor` |
| Archivos | Rutas y bytes | Rutas y bytes; sustitución atómica | Leer el disco real sin que el usuario lo elija | `VirtualFileSystem` en `poc/editor` |
| Terminal | Texto de **un** origen con nombre | Teclas | Mezclar la consola del motor con la de Linux | `Terminal` en `poc/v86` |
| Persistencia | Proyecto | Proyecto, igual al guardado | Conocer el motor | IndexedDB en `poc/editor`; `localStorage` en la aplicación |
| Traza y explicación | Eventos del motor educativo | Texto con valores de esos eventos | Explicar lo que ocurre dentro de Linux como si fuera el motor | Eventos v1; contrato en el bloque C y textos en el E |

**Origen obligatorio.** Todo dato que llegue a la interfaz llevará `origin: 'educational' | 'virtual-machine' | 'illustration'`. Es un tipo, no una convención: la escena de la placa solo aceptará `educational`, así que mezclar motores no compilará.

### Compilación

`Toolchain`, definido en `poc/editor/src/toolchain.ts` sin implementaciones: recibe archivos de solo lectura, un punto de entrada, una señal de cancelación y una función de salida para la terminal; devuelve diagnósticos y un resultado con `target: 'rv32i' | 'x86'`. Ese destino decide a qué motor puede ir; al integrarlo, `'x86'` se cambiará por las arquitecturas de `MachineEngine`. `silicon-asm` será la primera implementación.

### Evento v2 (bloque C)

Hoy un evento son 8 palabras: secuencia, ciclo, etapa, fase, tipo y tres valores. Falta poder decir **qué instrucción** lo causó. Se añade:

| Campo | Contenido | Por qué |
|---|---|---|
| `instruction` | Número de orden de la instrucción, asignado al buscarla | En el pipeline hay cinco a la vez |
| `pc` | Dirección de esa instrucción | Enlaza con la línea del programa |
| `source`, `target` | Componentes, por índice | La interfaz deja de deducir cables del texto desensamblado (D-04) |
| `values` | Hasta cinco | Operación, operandos y resultado de la ALU caben juntos |

Tipos nuevos: `RegisterRead`, `AluOperation`, `BranchResolved` (condición, destino y si se toma), `MemoryRead` completada y `PeripheralRead`. Los 26 actuales se conservan.

El texto y los metadatos educativos **no** viajan en el evento: se asocian por tipo en la página, para no encarecer el motor.

**Niveles de traza, elegibles en caliente:**

| Nivel | Qué guarda | Qué puede mostrar la interfaz |
|---|---|---|
| `off` | Nada | Solo el estado |
| `summary` | Contadores por tipo de evento | Actividad por componente, rotulada como resumen. **Ninguna conexión ni explicación** |
| `full` | Últimos eventos, hasta 65.536 | Conexiones, animaciones y explicaciones |

Además, un filtro por tipo de evento. Por defecto, `full` paso a paso y `summary` a velocidad máxima.

**Presupuesto.** Tres cosas distintas:

*Medido* ([[BASELINE_RENDIMIENTO]]): guardar eventos cuesta hoy en torno a un 20 % en el multiciclo y entre un 11 y un 15 % en el pipeline, frente al mismo motor sin guardarlos. Un bucle, en Node y en un equipo.

*Límites propuestos*, sin comprobar que se puedan cumplir. Se comparan con el motor actual, en el mismo equipo y sesión:

| Medida | Límite |
|---|---|
| `off` | No más de un 5 % más lento que hoy sin guardar |
| `summary` | No más lento que hoy guardando, dentro del ruido de la medición |
| `full` | No más de un 10 % más lento que hoy guardando |
| En la aplicación, con la placa 3D | Además de lo anterior, multiciclo ≥ 6,5 y pipeline ≥ 2,6 millones de ciclos/s |
| Envío a la página, 256 eventos | 16 KB por actualización. Con unas 13 palabras por evento serían 13 KB: Inferencia técnica |

El suelo de 6,5 está un 9 % por debajo de lo medido hoy (7,17). El de 2,6 es la mediana más baja ya vista en el pipeline: solo detecta desastres. La regresión se decide con los porcentajes.

*Sin medir:* coste del evento v2 y de `summary`, que no existen; efecto en imágenes por segundo y en latencia; cachés y otros programas.

Se mide en orden aleatorio y con varios procesos. Entre procesos, el coste en el pipeline ya varía unos 3 puntos, así que diferencias menores no se interpretan.

**Optimizar puede quitar información, nunca cambiarla:**

1. El nivel de traza y los filtros no alteran la ejecución: huella de estado idéntica en todos.
2. La interfaz no deduce origen ni destino. Si el evento no los trae, no hay conexión.
3. Los saltos en `sequence` marcan pérdida. Lo afectado pasa a «no se conoce»; no se rellena con lo más probable.
4. Lo agregado y lo exacto son tipos distintos: un resumen no sirve para dibujar un cable.
5. Eventos y estado de una misma imagen pertenecen al mismo instante. Se pueden saltar imágenes, no mezclar dos.

**Pruebas que lo garantizan**, con programas aleatorios en los dos procesadores: repetir los eventos `full` desde el estado inicial reconstruye registros, memoria y PC; los contadores de `summary` coinciden con los de `full`; y cada origen y destino coincide con los de un intérprete independiente.

### Motor de sistema

```ts
type Arch = 'i386' | 'x86_64' | 'riscv32' | 'riscv64';

/** Lo que un emulador declara antes de descargarse. */
interface MachineEngine {
  id: string; version: string; arch: Arch;
  ramMiB: { min: number; max: number };
  display: boolean; disks: boolean; snapshots: boolean;
  needsIsolation: boolean;               // cabeceras COOP/COEP
  observes: readonly ObservationKind[];
  create(config: MachineConfig): VirtualMachine;
}

interface VirtualMachine {
  start(): Promise<void>; pause(): void; resume(): void; reset(): void; stop(): Promise<void>;
  save(): Promise<Snapshot>; restore(state: Snapshot): Promise<void>;
  type(text: string): void;
  readonly on: (listener: (change: MachineChange) => void) => () => void;
}
```

- La interfaz se adapta a lo declarado: sin `display` no hay pantalla, sin `observes` no hay panel.
- Una instantánea lleva motor, versión, arquitectura e imagen. Solo la restaura ese mismo motor.
- Todos los motores pasan una batería común, que también se ejecuta con un motor falso. Es la prueba de que v86 se puede sustituir.
- Configuración cerrada: memoria con máximo, imágenes de una lista propia o elegidas por el usuario, red ausente.

`poc/v86` implementa las operaciones, no la declaración: tiene sus límites de memoria y sus imágenes escritos en el código.

| Vía | Candidatos | Qué se sabe | Obstáculo principal |
|---|---|---|---|
| x86 de 32 bits | v86 | Arranca Linux aquí. Confirmado mediante prueba | — |
| x86-64 | Bifurcación `v86_64`; qemu-wasm | Experimentales. Confirmado mediante fuente; **sin ejecutar** | Madurez y seguridad de la primera. La segunda pide COOP/COEP y su ejemplo reserva 2.300 MB |
| RISC-V de 32 bits | mini-rv32ima, semu | El primero, Linux sin MMU; el segundo, con MMU. Confirmado mediante fuente; **sin ejecutar** | Compilarlos a WASM, disco e imagen propia |
| RISC-V de 64 bits | TinyEMU, qemu-wasm | Confirmado mediante fuente; **sin ejecutar** | TinyEMU no publica versiones desde 2019 |

COOP/COEP afecta a toda la página y ADR-006 las evitó. Un motor que las exija irá en una página aparte, no cambiará la aplicación.

#### Observar Linux

Lo que se observa **no es** el motor educativo ni pasa por la placa. Se muestra en su propio panel, con origen `virtual-machine`.

| Vía | Cómo | Estabilidad |
|---|---|---|
| A. API de v86 | Serie y contador de instrucciones, probados. Disco, 9p y memoria física: documentados, **sin probar** | Pública |
| B. Linux colaborador | Un programa pequeño del invitado lee `/proc` y `tracefs` y envía los datos por un segundo puerto serie | Interfaces del núcleo. Serviría en otro motor si arranca un Linux con esas opciones y tiene un canal de salida: Inferencia técnica |
| C. Interior de v86 | Registros, CR3 y puertos de E/S, leídos en Node con la máquina detenida | Privada: puede romperse en cada versión |
| D. v86 modificado | Paso a paso, puntos de interrupción, cada excepción: Inferencia técnica, **sin probar** | Obliga a mantener una bifurcación |

**Se elige B, con A de apoyo.** C solo con la versión fijada y como mejora opcional. D, descartada salvo decisión expresa.

**Lo que Linux cuenta de sí mismo.** Leído como administrador en la consola de `poc/v86`. Ninguna fila es una capacidad de v86.

| Tema | Qué se puede enseñar | Certeza | Límite |
|---|---|---|---|
| Procesos | Lista, estado, padre y cada cambio de proceso, con `sched_switch` | Confirmado mediante prueba | Un solo procesador |
| Memoria | Uso total y mapa de direcciones de un proceso | Confirmado mediante prueba | `pagemap` se puede leer; traducir con él a direcciones físicas, sin probar |
| Archivos | Abrir, leer, escribir y cerrar, a través de sus llamadas | Confirmado mediante prueba | La traza da un puntero, no el nombre del archivo |
| Llamadas al sistema | Número, argumentos, resultado y proceso | Confirmado mediante prueba | Hay que traducir números a nombres con la tabla de la arquitectura |
| Interrupciones | Contadores por línea y cada entrada | Confirmado mediante prueba | Son las del PC emulado, no las de RISC-V |
| Comunicaciones | Puerto serie, tuberías y sockets locales | Actividad del puerto serie: Confirmado mediante prueba. Resto: Pendiente de investigación, aunque el núcleo ofrece eventos `sock` | Sin red, por seguridad |

**Lo que no está disponible de la CPU emulada:**

| Dato | Situación |
|---|---|
| Registros y modo de la CPU | Existen, solo por la vía privada C. No hay historial: es una foto con la máquina detenida |
| Instrucción a instrucción | No hay paso a paso ni puntos de interrupción en la API. Confirmado mediante fuente |
| Cachés | No existen. Su código lo dice: «no cache emulation» (`src/rust/cpu/cpu.rs:2982` de v86, commit `3d290f2`). Confirmado mediante fuente |
| Pipeline, microfases, cables | No existen: traduce x86 a WASM por bloques (`docs/how-it-works.md` del repositorio de v86). Inferencia técnica a partir de esa fuente |

**Lo que podría dar otro motor.** Nada de esto se ha ejecutado aquí:

| Motor | Qué añadiría | Certeza |
|---|---|---|
| mini-rv32ima, semu | Al ser intérpretes pequeños, registros y traza por instrucción modificando su código | Inferencia técnica |
| QEMU, qemu-wasm | QEMU de escritorio tiene depuración remota y trazas; en la versión web, sin comprobar | Pendiente de investigación |
| gem5 | Cachés y pipeline, porque es un simulador de microarquitectura. No es apto para el navegador: estimado | Confirmado mediante fuente lo primero |

Salida original: `docs/audit/datos/linux-observabilidad.txt`; se repite con el `.mjs` del mismo nombre.

```ts
interface Observation {
  origin: 'virtual-machine';
  via: 'guest' | 'emulator';
  kind: ObservationKind;      // process, memory, file, syscall, interrupt, channel
  guestTime: number;          // reloj del invitado, no el de la página
  pid?: number;
  fields: Readonly<Record<string, string | number>>;
  lost: number;               // cuántas faltan antes de esta
}
```

- **Observar altera lo observado:** el recolector es un proceso más. Se filtra por su PID y se dice que existe.
- **No es fiable como entrada:** quien manda en el invitado puede falsificar los datos. Se validan, se limitan y se muestran como texto.
- **Apagado por defecto.** Su coste **no se ha medido**. Límite propuesto: apagado, 0; encendido, menos de un 10 % de velocidad y 200 observaciones por segundo en pantalla.
- El segundo puerto serie existe en Linux y v86 lo ofrece, pero **no se ha probado** como canal.
- La imagen propia debe conservar `FTRACE_SYSCALLS`, `EVENT_TRACING` y `PROC_PAGE_MONITOR`: una imagen mínima podría perderlos.

#### Lista de control para distribuir imágenes o firmware

Se exige completa, por cada archivo, antes de publicar:

1. Inventario de componentes con versión y suma SHA-256.
2. Licencia leída en su fuente original, no en un resumen.
3. Textos de licencia y avisos junto a la descarga. Para SeaBIOS, LGPL-3.0 **y** GPL-3.0.
4. Fuentes exactas, con parches, configuración y receta, archivadas por nosotros.
5. Comprobado que la imagen se puede volver a construir desde esas fuentes.
6. Firmware como archivo aparte y sustituible.
7. Sin componentes sin licencia comprobada ni propietarios.
8. Autorización expresa del usuario.

Hoy faltan los pasos 3, 4, 5 y 8, así que **no se distribuye nada**. Situación por componente: [[LICENCIAS]].

### Archivos del proyecto

`VirtualFileSystem`, probado en `poc/editor`: leer, escribir, crear carpeta, renombrar, borrar, listar y sustituir todo en una transacción. Una misma batería de pruebas valida la implementación en memoria y la de IndexedDB. Los cuatro almacenes que distingue la especificación quedan separados:

| Almacén | Dueño | Se mezcla con otros |
|---|---|---|
| Archivos del proyecto | `project` | No |
| Archivos del sistema invitado | La máquina virtual | Solo por importación o exportación explícita |
| Persistencia del navegador | IndexedDB | Es el soporte, no una vista |
| Disco virtual | `machine`, por bloques | No |

#### Formato `.astur-silicon`: requisitos de la importación

Requisito previo del código definitivo (ADR-016). Todo archivo importado se trata como hostil.

| Medida | En `poc/editor` | Definitivo |
|---|---|---|
| Archivo comprimido | 10 MiB, **comprobado después de leerlo entero** | 10 MiB, comprobado antes de leerlo |
| Un archivo / total / entradas | 5 MiB / 20 MiB / 1.000, sobre bytes reales | Igual |
| Expansión | 100:1 a partir de 1 MiB | Igual |
| Manifiesto | Hasta 5 MiB, como cualquier archivo | 256 KiB |
| Rutas | Rechaza `..`, absolutas, `\`, caracteres de control y nombres reservados; 240 caracteres, 16 niveles | Igual, y también caracteres invisibles y de dirección de texto (U+202E y similares) |
| Duplicados | Sin distinguir mayúsculas ni forma Unicode | Igual |
| Contenido no declarado o alterado | Rechazado, con SHA-256 | Igual. Detecta daños, **no autentica al autor** |
| Campos del manifiesto | Solo se comprueba el tipo | Esquema cerrado: arquitectura de una lista, configuración con valores permitidos, recursos que existan; `dependencies` vacío en la versión 1 |
| Dónde se descomprime | Hilo principal | Worker, con límite de 10 s y cancelable |
| Sustitución | En una transacción, con confirmación | Igual, y copia del proyecto anterior para deshacer |

**Situación, 2026-12-25:** la columna «Definitivo» está implementada en `apps/web/src/project` y cada fila tiene prueba con un archivo hostil. Falta la revisión de seguridad independiente. No hay migraciones porque solo existe la versión 1.

**Nunca se ejecuta nada al importar.** Abrir un proyecto solo muestra texto. Resaltar y ensamblar para dar avisos es análisis, no ejecución. Además:

- El motor queda detenido y la máquina virtual, apagada. Ningún campo puede pedir lo contrario.
- El proyecto se marca como importado hasta que el usuario pulse «Ejecutar» por primera vez.
- El formato no admite JavaScript, HTML, direcciones de red, imágenes de disco ni estados de máquina virtual.

**Versiones.** Un entero, `version`:

- Igual: se lee. Campos desconocidos: se rechaza.
- Anterior: se migra paso a paso (1 → 2 → 3), en memoria, y se valida el resultado. El archivo original no se toca.
- Posterior: se rechaza y se explica que hace falta una versión más nueva de la aplicación.
- De cada versión publicada se guardan archivos de ejemplo en las pruebas, para siempre.

**Se acepta cuando** cada fila tiene una prueba con un archivo hostil, una batería de entradas aleatorias no rompe ni bloquea la página, y una revisión de seguridad independiente termina sin hallazgos altos.

### Explicaciones

Implementación **aplazada** (ADR-017). Lo que se define ahora, en el bloque C, es el contrato que las hará posibles:

```ts
/** Todo lo que una explicación puede usar. */
interface Explainable {
  origin: 'educational';
  instruction: number; pc: number;
  events: readonly EventV2[];   // los de esa instrucción, en orden
  complete: boolean;            // sin saltos de secuencia ni eventos filtrados
  state: Snapshot;              // del mismo instante que el último evento
}
```

1. Solo se explica con traza `full` y `complete`. Si no, se dice que faltan datos.
2. Cada valor del texto es un campo de un evento o del estado. Nada se calcula en la explicación.
3. Si un evento y el estado no coinciden, no se muestra la explicación y se registra como fallo.
4. Una instrucción descartada o detenida se explica como tal, nunca como completada.
5. Lo observado en Linux usa `Observation`, otro tipo. Una explicación no puede mezclar los dos.

**El contrato se da por bueno** cuando, con programas aleatorios en los dos procesadores, los datos de cada `Explainable` coinciden con los de un intérprete independiente.

Las plantillas esperan al bloque E: archivos de `content/` con `id`, `event`, `level`, `title`, `template` y `variables`. Al compilar se comprueba que el evento existe y que cada variable es un campo suyo. Solo sustituyen valores: sin expresiones ni HTML.

### Placa y ordenador

Una descripción declarativa (pieza, posición, cara, identificador, si es simulada o decorativa) sustituye a las constantes repartidas por `hardware.ts` (D-12). De ella salen la serigrafía, la selección, la ficha educativa y la comprobación de solapes. **El aspecto va aparte:**

```ts
interface PartVisual {
  kind: 'procedural' | 'model';
  size: Vec3;                           // en cm; debe caber en la pieza declarada
  anchors: Record<string, Vec3>;        // puntos con nombre: patillas, etiqueta, conector
  load(detail: 0 | 1 | 2): Promise<Object3D>;
}
```

Pasar de `procedural` a `model` cambia una línea del catálogo. La lógica electrónica, la selección y las etiquetas usan el identificador y los anclajes. Una prueba lo comprueba sustituyendo una pieza por una caja: todo debe seguir funcionando.

#### Qué se hace de cada forma

| Procedural | Candidatas a modelo externo |
|---|---|
| Pistas, vías, contactos, zócalo, ranuras, pasivos, aletas, cables | Carcasa y aspas de la gráfica y los ventiladores, disipadores con forma, conectores traseros, bobinas |
| **Todo lo que muestra datos:** celdas, buses, pantalla | Nunca |

Una pieza pasa a modelo cuando no supera la revisión de realismo tras una ronda de mejora, o cuando se ve de entrada que su forma no es repetitiva ni paramétrica. El peso no es motivo para rechazar un modelo mejor; obliga a optimizarlo y a cargarlo bajo demanda.

**Origen de los modelos**, por orden: propios; CC0 revisados uno a uno; KiCad, en carpeta aparte por ser CC-BY-SA. Cada uno lleva ficha con autor, dirección, licencia, fecha, suma y cambios. Sin ficha no entra. Sin marcas ni logotipos.

**Cómo se integra bien:** misma escala y mismos materiales de `materials.ts` que las piezas procedurales, para que no se note la mezcla; tres niveles de detalle por tamaño en pantalla; instanciación si se repite; compresión Meshopt. Mientras un modelo carga, o si falla, se ve la versión procedural o una simplificada.

#### Realismo: criterio de aceptación propio

Se aprueba aparte de las pruebas y del rendimiento. Un buen resultado en estos no compensa uno malo en realismo.

1. Comparación con fotos de piezas reales, en las mismas vistas: general, media y de detalle.
2. Los criterios de fidelidad de la tabla siguiente.
3. Revisión de un agente que no hizo el trabajo, sin hallazgos altos.
4. **Aprobación personal del usuario** sobre las capturas. Sin ella, la entrega no está aceptada.

**La placa actual no se ha evaluado con estos criterios, que son posteriores.** Pasó una revisión gráfica independiente con los anteriores, y no hay guardada una comparación con fotos vista a vista. **Su aprobación depende de la revisión expresa del usuario y está pendiente.**

#### Prueba piloto: código frente a modelo externo

Compara **fidelidad**. Peso, triángulos y líneas de código se anotan, pero no puntúan: un modelo más pesado o más complejo no es por eso más fiel, ni al revés.

**Condiciones, iguales para las dos versiones:**

- La misma pieza real: mismo tipo, formato, medidas y conexiones, y mismo identificador y anclajes en la escena.
- Tres piezas: un ventilador (forma curva), un conector trasero (metal y plástico) y un disipador de aletas (repetitivo). Así ninguna técnica parte con ventaja en todas.
- Al menos tres fotos reales por pieza, de frente, a tres cuartos y de cerca, más un plano o ficha con medidas. Se anotan dirección, fecha y licencia. Se usan para comparar; no entran en el repositorio si su licencia no lo permite.
- Misma cámara que cada foto, misma luz, fondo, tamaño y calidad de imagen.
- La lista de detalles visibles se escribe a partir de las fotos **antes** de modelar.
- Las capturas se juzgan como A y B, sin decir cuál es cuál, por el usuario y por un revisor que no las hizo.

| Criterio | Cómo se comprueba | Pasa si (propuesto) |
|---|---|---|
| Silueta y proporciones | Medidas principales frente al plano; contorno superpuesto a la foto | Error máximo del 3 % en las medidas; ninguna parte falta ni sobra en el contorno |
| Geometría y detalles | Lista previa, a tres distancias: presente, incorrecto, ausente o inventado | Todos los principales y el 80 % de los menores; ninguno inventado |
| Materiales y texturas | Cada material junto a su foto: color, brillo, rugosidad y escala del grano | Nota de 3 o más sobre 4 en cada uno |
| Luz y sombras | Misma escena: sombra de contacto, reflejos coherentes, bordes que recogen luz | Ningún fallo visible en las tres vistas |
| Fidelidad de conjunto | Nota a ciegas de 0 a 4 frente a la foto, con el motivo escrito | 3 o más de los dos evaluadores |
| Rendimiento | Misma escena y equipo: ms por imagen, tiempo de carga y memoria de GPU pedida | Dentro de los presupuestos. No suma ni resta fidelidad |
| Sustitución y mantenimiento | Cambiar una versión por otra sin tocar otro archivo que el catálogo; fuente editable; ficha de licencia completa | Las tres cosas |

Escala: 0, irreconocible; 1, maqueta; 2, correcta pero artificial; 3, creíble; 4, se confunde con la foto.

**Cómo se decide, pieza a pieza:**

1. Queda fuera la versión que no pase los cinco primeros criterios o no tenga licencia válida.
2. De las que queden, gana la de mayor fidelidad de conjunto. En caso de empate, deciden rendimiento y mantenimiento.
3. Si la ganadora excede el presupuesto, se optimiza y **se vuelve a juzgar su fidelidad**. No se cambia por la otra solo por peso.
4. Si ninguna pasa, se mejora; no se acepta la menos mala.

Dos evaluadores y tres piezas orientan la decisión: no son una muestra estadística. Los umbrales son propuestas, a corregir por el usuario antes de empezar.

## Seguridad

| Entrada | Riesgo | Defensa |
|---|---|---|
| Proyecto importado | Rutas maliciosas, bomba ZIP, ejecución no pedida | Requisitos de la importación, más arriba; revisión de seguridad antes de integrar |
| Observaciones de Linux | Datos falsificados, avalancha | Validación, límite por segundo, texto plano |
| Modelo 3D | Archivo malformado, licencia dudosa | Solo del propio sitio, con suma y ficha; nunca elegido por un proyecto importado |
| Imagen de disco del usuario | Código arbitrario invitado | Corre dentro del WASM del worker, sin red ni archivos reales |
| Contenido educativo | Inyección | Texto plano y Markdown propio, sin HTML |
| ELF | Entrada malformada | Ya validado en `silicon-asm` |

La política de seguridad actual prohíbe `eval`. Lo que v86 necesite para compilar WASM en ejecución se anota en [[POC_RESULTADOS]] y no se relaja para toda la página sin medirlo.

## Presupuestos

Son objetivos, no mediciones. Las cifras de hoy están en [[BASELINE_RENDIMIENTO]].

| Recurso | Límite propuesto |
|---|---|
| JavaScript inicial, sin 3D | 220 KB gzip |
| Escena 3D completa del ordenador | 250 KB gzip de código. Los modelos se cuentan aparte y se declaran; su peso no decide la calidad |
| Modelos 3D en la primera visita | 0 bytes antes de que el simulador esté listo |
| Cámara en movimiento | 60 imágenes por segundo en el equipo de referencia, con modelos |
| Tarea más larga al cargar | 100 ms en el equipo de referencia |
| Trabajo en reposo | Ninguna imagen |
| Máquina virtual | 0 bytes hasta abrirla |
| Traza `full` | 65.536 eventos |

## Límites entre módulos

Quién responde de cada cosa. Complementa las reglas de dependencia (ADR-018).

| Módulo | Responde de | No es asunto suyo |
|---|---|---|
| `silicon-core` | Qué ocurre y en qué orden | Cómo se muestra o se explica |
| `silicon-asm` | De texto o ELF a palabras, con avisos | Ejecutar |
| `silicon-wasm`, `workers` | Transportar estado y eventos sin interpretarlos | Decidir qué significan |
| `simulator` | Estado de la sesión y órdenes | Geometría y textos |
| `rendering` | Aspecto y cámara | Calcular o corregir valores |
| `lab` | Puertas y transistores | El estado de la CPU |
| `editor`, `project` | Texto y archivos | Ejecutar lo que guardan |
| `machine` | Emuladores y sus observaciones | El motor educativo |
| `education` | Contar lo que dicen los datos | Producirlos |
| `components`, `app` | Unir lo anterior | Reglas de negocio |

### Cuándo reorganizar

Solo si se cumple **al menos uno**, con datos:

1. Un segundo consumidor **del producto** necesita el módulo fuera de `apps/web`. Una prueba de concepto no cuenta: `poc/graphics` ya reutiliza `rendering`.
2. Necesita publicarse o versionarse por separado.
3. Aparece una dependencia circular, o hacen falta dos excepciones a las reglas.
4. En tres entregas seguidas, cambiar el módulo obliga a tocar otro que no debería.
5. Su compilación o sus pruebas frenan al resto y separarlo lo mejora, medido antes y después.

El tamaño de un archivo no es motivo para mover carpetas. Los de más de 1.000 líneas se dividen cuando haya que cambiarlos; hoy `hardware.ts` tiene 947 y `stage.ts`, 752.

Una reorganización exige un ADR, un commit sin cambios de comportamiento y las mismas pruebas superadas antes y después. **Nunca es preventiva.**
