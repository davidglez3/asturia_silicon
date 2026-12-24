# Arquitectura del simulador integral

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

Fase 2 de [[SPEC_INTEGRAL]]. Parte del código que existe ([[AUDITORIA_INTEGRAL]]) y amplía [[ARCHITECTURE]], que sigue vigente para el motor. Las decisiones están en [[DECISIONS]], ADR-012 a ADR-018, **propuestas** hasta que el usuario las acepte.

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
| Qué se ve | Cada microfase, cable y registro | Lo que el emulador publica: pantalla, consola, disco y contadores |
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
| 4. Escribir un programa | Editor | Un programa por arquitectura; el proyecto con varios archivos está en `poc/editor` | Parcial |
| 5. Compilarlo | `silicon-asm` | Ensamblador V1 y RV32I. **C y Rust no se compilan** | En la aplicación |
| 6. Ejecutarlo | Motor educativo | Simulación por microfases, con huella comprobable | En la aplicación |
| 7. Arrancar una máquina independiente | `poc/v86` | Linux real sobre un x86 emulado | Prueba de concepto |
| 8. Entender qué es cada cosa | Rótulo permanente en cada vista | «Simulado por AsturIA», «Ilustración» o «Máquina emulada (x86)» | Notas hoy; rótulo común, bloque E |

El paso 6 no lleva al 7: un programa RV32I no se ejecuta en la máquina x86. La interfaz los presenta como dos caminos, nunca como dos etapas de uno.

### Tres palabras que no son sinónimas

- **Simulación educativa** (motor propio): reproduce el comportamiento de un computador inventado o de RV32I, paso a paso y para explicarlo. No arranca sistemas operativos.
- **Emulación** (v86): software que imita un PC x86 de 32 bits con fidelidad suficiente para que Linux arranque sin modificar. No enseña su interior.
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
6. Un módulo pesado (Three.js, máquina virtual, contenidos) se carga cuando se abre.

`tests/unit/architecture.test.ts` recorre todos los `import` y comprueba las que ya tienen código: la escena no da órdenes al motor, y el motor y su sesión no conocen la interfaz. Las de la máquina virtual, el editor de archivos y las explicaciones **aún no se comprueban**: sus módulos no existen en la aplicación.

## Contratos

Nueve módulos y una frontera por módulo. «Existe» indica dónde está hoy el contrato.

| Módulo | Recibe | Entrega | No puede | Existe |
|---|---|---|---|---|
| Motor RISC-V y V1 | Imagen ensamblada, órdenes de avance | Estado y eventos, por el protocolo v4 | Conocer navegador, escena o textos | `crates/silicon-wasm`, `WASM_PROTOCOL.md` |
| Simulación electrónica | Circuito y entradas | Niveles por nodo e instante | Leer o alterar el estado de la CPU | `silicon-core/src/logic`, `apps/web/src/lab` |
| 3D | `Snapshot` inmutable y selección | Selecciones del usuario | Enviar órdenes ni calcular valores | `BoardView` en `rendering/view.ts` |
| Máquina x86 | Memoria, órdenes, texto | Estado, texto serie, instantáneas | Importar el motor ni usar la red | `VirtualMachine` en `poc/v86` |
| Editor | Texto, lenguaje, diagnósticos | Cambios de texto | Guardar o ejecutar por su cuenta | `createState` en `poc/editor` |
| Archivos | Rutas y bytes | Rutas y bytes; sustitución atómica | Leer el disco real sin que el usuario lo elija | `VirtualFileSystem` en `poc/editor` |
| Terminal | Texto de **un** origen con nombre | Teclas | Mezclar la consola del motor con la de Linux | `Terminal` en `poc/v86` |
| Persistencia | Proyecto | Proyecto, igual al guardado | Conocer el motor | IndexedDB en `poc/editor`; `localStorage` en la aplicación |
| Traza y explicación | Eventos del motor educativo | Texto con valores de esos eventos | Explicar lo que ocurre dentro de Linux como si fuera el motor | Eventos v1; explicaciones, bloque E |

**Origen obligatorio.** Todo dato que llegue a la interfaz llevará `origin: 'educational' | 'virtual-machine' | 'illustration'`. Es un tipo, no una convención: la escena de la placa solo aceptará `educational`, así que mezclar motores no compilará.

### Compilación

`Toolchain`, definido en `poc/editor/src/toolchain.ts` sin implementaciones: recibe archivos de solo lectura, un punto de entrada, una señal de cancelación y una función de salida para la terminal; devuelve diagnósticos y un resultado con `target: 'rv32i' | 'x86'`. Ese destino decide a qué motor puede ir. `silicon-asm` será la primera implementación.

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

Nivel de traza, elegible en caliente: `off`, `summary` (contadores por tipo) y `full` (anillo acotado). La ejecución máxima usa `summary`. La huella de estado no puede depender del nivel; será una prueba.

### Motor de sistema

```ts
interface VirtualMachine {
  start(): Promise<void>; pause(): void; resume(): void; reset(): void; stop(): Promise<void>;
  save(): Promise<ArrayBuffer>; restore(state: ArrayBuffer): Promise<void>;
  type(text: string): void;
  readonly on: (listener: (change: MachineChange) => void) => () => void;
}
```

Configuración cerrada: memoria con máximo, imágenes de una lista propia o elegidas por el usuario, red ausente. `poc/v86` implementa todas las operaciones; allí se llaman `powerOff` y usan un objeto de eventos.

### Archivos del proyecto

`VirtualFileSystem`, probado en `poc/editor`: leer, escribir, crear carpeta, renombrar, borrar, listar y sustituir todo en una transacción. Una misma batería de pruebas valida la implementación en memoria y la de IndexedDB. Los cuatro almacenes que distingue la especificación quedan separados:

| Almacén | Dueño | Se mezcla con otros |
|---|---|---|
| Archivos del proyecto | `project` | No |
| Archivos del sistema invitado | La máquina virtual | Solo por importación o exportación explícita |
| Persistencia del navegador | IndexedDB | Es el soporte, no una vista |
| Disco virtual | `machine`, por bloques | No |

### Explicaciones

Archivos de `content/` con `id`, `event`, `level`, `title`, `template` y `variables`. Al compilar se comprueba que el evento existe y que cada variable es un campo suyo. Una plantilla incompatible rompe la compilación, no la clase. Las plantillas solo sustituyen valores: sin expresiones ni HTML.

### Placa y ordenador

Una descripción declarativa (pieza, posición, cara, identificador, si es simulada o decorativa) sustituye a las constantes repartidas por `hardware.ts` (D-12). De ella salen la geometría, la serigrafía, la selección, la ficha educativa y la comprobación de solapes.

## Seguridad

| Entrada | Riesgo | Defensa |
|---|---|---|
| Proyecto importado | Rutas maliciosas, bomba ZIP | Validación y límites de `poc/editor`; revisión de seguridad antes de integrar |
| Imagen de disco del usuario | Código arbitrario invitado | Corre dentro del WASM del worker, sin red ni archivos reales |
| Contenido educativo | Inyección | Texto plano y Markdown propio, sin HTML |
| ELF | Entrada malformada | Ya validado en `silicon-asm` |

La política de seguridad actual prohíbe `eval`. Lo que v86 necesite para compilar WASM en ejecución se anota en [[POC_RESULTADOS]] y no se relaja para toda la página sin medirlo.

## Presupuestos

Son objetivos, no mediciones. Las cifras de hoy están en [[BASELINE_RENDIMIENTO]].

| Recurso | Límite propuesto |
|---|---|
| JavaScript inicial, sin 3D | 220 KB gzip |
| Escena 3D completa del ordenador | 250 KB gzip de código, sin modelos |
| Tarea más larga al cargar | 100 ms en el equipo de referencia |
| Trabajo en reposo | Ninguna imagen |
| Máquina virtual | 0 bytes hasta abrirla |
| Traza `full` | 65.536 eventos |
