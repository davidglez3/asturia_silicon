# Protocolo WASM v7

Implementado en `crates/silicon-wasm/src/encode.rs`, `apps/web/src/workers/` y `apps/web/src/simulator/decode.ts`. Cambiar un formato exige subir la versión, que se comprueba al arrancar.

Las constantes de TypeScript (`apps/web/src/simulator/protocol.generated.ts`) y el catálogo de parámetros (`catalog.generated.ts`) salen de Rust: `UPDATE_PROTOCOL=1 cargo test -p silicon-wasm`. Sin esa variable, la prueba falla si no coinciden.

## Mensajes

Cada petición lleva `version`, `id` y un comando; recibe un `reply` o un `error` con el mismo `id`.

| Comando | Efecto |
|---|---|
| `initialize {isa, ramSize, waitStates, cpu, caches}` | Crea la máquina, vacía y sin breakpoints. Devuelve en `applied` la configuración que tiene el motor. Si la rechaza, la máquina anterior sigue como estaba |
| `checkMachine {config, programBytes}` | Devuelve los errores y avisos de una configuración, sin crearla |
| `assemble {source, isa?}` | Devuelve punto de entrada, palabras, líneas y diagnósticos, según la arquitectura de la máquina o la indicada. No la modifica |
| `listExecutable {file}` | Convierte un ELF de RV32I en texto ensamblador |
| `load {words, entry}` | Sustituye el programa y reinicia |
| `reset`, `run`, `pause` | Control de ejecución |
| `step {unit}` | Avanza una microfase, un ciclo o una instrucción |
| `setSpeed {speed}` | Ciclos por segundo, o `max` |
| `setTrace {level}` | `off`, `summary` o `full`. Se conserva al cambiar de máquina |
| `setBreakpoints {addresses}` | Sustituye todos los breakpoints |
| `watchMemory {window}` | Rango de memoria incluido en cada estado, hasta 4 KiB |
| `type {text}` | Caracteres para la consola, hasta 256 |
| `openLab {lab, circuit}` | Abre un circuito de puertas o de transistores. Devuelve su descripción y su estado |
| `setLabInput {lab, input, high}` | Cambia una entrada y devuelve todo lo que ocurre después. Se conserva un circuito abierto de cada clase |
| `fingerprint` | Devuelve `{cycles, phase, hash}` del estado actual |
| `replay {point}` | Reinicia y repite hasta ese punto, sin parar en breakpoints. Devuelve si el hash coincide; si no, deja el programa al principio. Hasta 10 millones de ciclos |

El worker envía por iniciativa propia `ready` y `state`. Un `error` sin `id` es irrecuperable.

Hasta 10 ciclos por segundo se publica cada microfase. Por encima, se agrupan ciclos en cada actualización.

## Estado: 65 palabras `u32`

| Índice | Contenido |
|---|---|
| 0–7 | R0–R7, o x0–x7 |
| 8 | PC |
| 9 | Flags: Z=8, N=4, C=2, V=1 |
| 10, 11 | Situación y detalle: 0 en marcha, 1 detenida, 2–6 fallo en el orden de la ISA |
| 12, 13 | Etapa (sin significado en el pipeline) y microfase siguientes, en el orden de la ISA |
| 14, 15 | Registro de instrucción; 1 si ya está decodificado |
| 16–17, 18–19 | Ciclos e instrucciones completadas, parte baja y alta |
| 20–27 | Máscaras `low` y `high` de dirección, control, datos de la CPU y datos de la RAM o de un periférico |
| 28 | Procesador: 0 multiciclo, 1 pipeline |
| 29 | Dirección de la instrucción más antigua sin terminar |
| 30–37 | Pipeline, en pares: ciclos esperando datos, ciclos esperando a la RAM, ciclos con el bus ocupado, instrucciones descartadas |
| 38–39 | Máscaras de las cuatro líneas de habilitación de bytes; sin activar en la ISA v1 |
| 40 | Número de registros: 8 o 32 |
| 41–64 | x8–x31, o ceros |

En las máscaras, un bit en ninguna es `Z` y en ambas es `X`. Control: línea 0, lectura; línea 1, escritura.

## Evento: 13 palabras `u32`

Significado, recorridos y garantías: [[EVENTS]].

| Palabras | Contenido |
|---|---|
| 0–1, 2–3 | `sequence` y `cycle`, parte baja y alta |
| 4 | tipo, etapa << 8, microfase << 16 |
| 5, 6 | número de instrucción (4294967295 si ninguna) y su dirección |
| 7 | origen, destino << 8, origen de la entrada A << 16, origen de la B << 24 |
| 8–12 | valores |

Componentes: 0 ninguno, 1 PC, 2 IR, 3 control, 4 registros, 5 flags, 6 ALU, 7 caché, 8 registro intermedio, 9 RAM, 10 periféricos, 11 bus, 12 copia de una interrupción.

| Tipo | Valores |
|---|---|
| 0 etapa iniciada | etapa |
| 1 bus liberado, 12 fin del programa | — |
| 2 lectura, 3 escritura solicitada | dirección |
| 4 datos activados | driver (0 CPU, 1 RAM, 2 periférico), dato |
| 5 leída, 6 decodificada | palabra |
| 7 resultado de la ALU | resultado, entrada A, entrada B |
| 8 registro | número, anterior, nuevo |
| 9 flags | 1 si los restaura una interrupción, anteriores, nuevos |
| 10 memoria | dirección, anterior, nuevo |
| 11 PC | 0, anterior, nuevo |
| 13 fallo | código, detalle |
| 14 etapa detenida | causa (0 dato, 1 RAM, 2 bus), instrucción que produce el dato, registro (255: flags) |
| 15 instrucciones descartadas | cantidad, la más antigua |
| 16 forwarding | operando (0 primero, 1 segundo, 2 flags), etapa de origen, valor, instrucción que lo produjo |
| 17 flags calculados | flags, entrada A, entrada B |
| 18 periférico escrito | dirección, valor |
| 19 acierto | dirección, conjunto, vía |
| 20 fallo | dirección, conjunto |
| 21 línea guardada | dirección, conjunto, vía, línea expulsada (`0xffffffff` si ninguna) |
| 22 petición de interrupción | 0 temporizador, 1 consola |
| 23 interrupción | PC guardado, dirección de la rutina |
| 24 fin de la interrupción | PC al que se vuelve |
| 25 carácter enviado | código |
| 26 registro leído | operando, número, valor |
| 27 salto resuelto | 1 si se toma, entrada A, entrada B, dirección siguiente. En la ISA V1, la entrada A son los flags |
| 28 lectura terminada | dirección, valor, bytes |
| 29 carácter recibido | código, 1 si se acepta o 0 si se pierde |

Cada estado incluye además `counts`, cuántos eventos de cada tipo desde el reinicio, y `countsEverything`, falso si la traza estuvo apagada mientras ocurría algo.

## Ciclo del pipeline: 23 palabras `u32`

Con el pipeline, cada estado incluye los últimos 16 ciclos: número de ciclo (2), etapa que adelantó cada operando (4 bits por operando, 0 si ninguna) y, para cada etapa, número de instrucción, dirección, palabra y actividad: 0 vacía, 1 trabaja, 2–4 detenida según la causa, 5 retenida, 6 descartada.

## Hardware

Cada estado incluye `hardware`:

- `caches`: vacío sin cachés. Primero la de instrucciones y luego la de datos: conjuntos (0 si no está instalada, y no sigue nada más), vías, palabras por línea, aciertos (2 palabras), fallos (2) y, por cada línea, válida, dirección, antigüedad y contenido.
- `devices`: estado de la consola, caracteres por leer, periodo, cuenta, permitidas, pendientes, rutina, si se atiende una interrupción, PC y flags guardados, y caracteres enviados (2).
- `screen`: 256 colores. `console`: últimos 1.024 caracteres enviados.

## Laboratorios

Formatos de `crates/silicon-wasm/src/lab.rs`, sin relación con el estado de la máquina.

- **Descripción:** texto JSON, solo al abrir.
- **Puertas:** al abrir, el valor de cada línea (0, 1, 2 `Z`, 3 `X`). Al cambiar una entrada, 1 si se estabilizó y, por cada cambio, tiempo, línea y valor.
- **Transistores:** muestras de tiempo (ps), tensiones (µV), corrientes (nA) y máscara de los que conducen. `charge` es la carga tomada de la alimentación, en aC.
