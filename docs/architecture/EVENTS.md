# Contrato de eventos v2

Norma de lo que el motor educativo dice que ha ocurrido (ADR-014). Revisión: [[REVISION_EVENTOS_V2]]. Implementado en `crates/silicon-core/src/trace.rs`; su codificación está en [[WASM_PROTOCOL]].

**Regla principal:** quien muestra un evento no deduce nada. Si un dato no está en el evento ni en el estado, no se conoce y así se dice.

## Campos comunes

| Campo | Contenido |
|---|---|
| `sequence` | Número consecutivo desde el reinicio. Un salto significa eventos perdidos o no guardados |
| `cycle`, `phase` | Ciclo desde 0 y microfase. Es tiempo lógico, no real |
| `stage` | Etapa en la que está la instrucción que lo causa. Sin instrucción no significa nada |
| `instruction` | Número de la instrucción, en orden de lectura. Ausente si no lo causa ninguna, como en un periférico |
| `pc` | Dirección de esa instrucción |
| `source`, `target` | Componentes entre los que va el dato. Ausentes si no hay un recorrido que contar |

**Procedencia.** Todos son del motor educativo: `origin: 'educational'`. **Confianza.** El motor solo emite hechos, nunca estimaciones, así que no hay un grado por evento: hay evento o no lo hay.

**Relaciones.** Se siguen por `instruction` (lo que hizo una instrucción), por `sequence` (el orden) y por los campos que nombran a otra instrucción: `on` en una espera, `producer` en un adelantamiento y `oldest` en un descarte.

En el pipeline, los números de instrucción pueden saltar: las que se descartan también consumen el suyo. No son comparables entre procesadores.

## Componentes

`Pc`, `Ir`, `Control`, `Registers`, `Flags`, `Alu`, `Cache`, `Latch`, `Ram`, `Devices`, `Bus` y `Saved` (lo que guardó una interrupción).

`Latch` es el registro intermedio donde un valor espera entre dos etapas.

## Tipos

Los 26 de la versión 1 conservan número y significado. **Novedades en negrita.**

| Tipo | Datos | Recorrido |
|---|---|---|
| 0 etapa iniciada | etapa. Pertenece a la instrucción que entra | — |
| 1 bus liberado | — | — |
| 2 lectura pedida, 3 escritura pedida | dirección | `Pc` o `Latch` → `Bus` |
| 4 dato en el bus | quién, dato y **de dónde salió el valor** | `Registers` o `Latch` → `Bus`; `Ram` → `Cache`, `Ir` o `Latch`; `Devices` → `Latch` |
| 5 instrucción leída | palabra | `Ram` o `Cache` → `Ir` |
| 6 decodificada | palabra | `Ir` → `Control` |
| 7 resultado de la ALU | resultado y **las dos entradas, cada una con su origen** | `Alu` → `Latch` |
| 8 registro escrito | número, anterior y nuevo | `Latch` → `Registers` |
| 9 flags escritos | anteriores, nuevos y **si los restaura una interrupción** | `Alu`, `Latch` o `Saved` → `Flags` |
| 10 memoria escrita | dirección, anterior y nuevo | `Bus` → `Ram` |
| 11 PC escrito | anterior y nuevo. **Pertenece a la instrucción que lo cambia** | — |
| 12 fin, 13 fallo | código y detalle | — |
| 14 etapa detenida | causa. **Si espera un dato: de qué instrucción y qué registro, o los flags** | — |
| 15 descarte | cantidad y **la más antigua descartada**. Pertenece a la instrucción que lo provoca. Si los números no son seguidos, hay un evento por cada grupo | — |
| 16 forwarding | operando, etapa de origen, **valor e instrucción que lo produjo** | `Latch` → `Alu` |
| 17 flags calculados | flags y **entradas**. Ahora también en el multiciclo | `Alu` → `Latch` |
| 18 periférico escrito | dirección y valor | `Bus` → `Devices` |
| 19 acierto de caché | dirección, conjunto y vía | — |
| 20 fallo de caché | dirección y conjunto | — |
| 21 línea guardada | dirección, conjunto, vía y línea expulsada | `Ram` → `Cache` |
| 22 petición de interrupción, 23 interrupción, 24 fin, 25 carácter enviado | como en la versión 1 | — |
| **26 registro leído** | operando, número y valor. En el pipeline puede quedar anticuado: si se adelanta otro, un evento 16 lo dice | `Registers` → `Alu`, `Latch` o `Bus` |
| **27 salto resuelto** | si se toma, dirección siguiente y las entradas de la condición | — |
| **28 lectura terminada** | dirección, valor ya extendido, bytes y quién respondió | `Ram`, `Cache` o `Devices` → `Latch` |
| **29 carácter recibido** | código y si se acepta. Es lo único que viene de fuera del motor | → `Devices` |

Una **entrada** es un valor y su origen: `Registers`, `Latch` (forwarding), `Ir` (inmediato), `Pc`, `Flags` o `Control` (una constante). Sin origen, no se usa.

No hay un tipo aparte para leer un periférico: es el 28 con origen `Devices`.

## Niveles

Se cambian en caliente. **Ninguno altera la ejecución**: la huella de estado es idéntica.

| Nivel | Guarda | Se puede mostrar |
|---|---|---|
| `off` | Nada, ni se calcula. Al salir, `sequence` salta un número si ocurrió algo, sin decir cuánto | El estado |
| `summary` | Un contador por tipo | Totales, rotulados como resumen. Ni conexiones ni explicaciones |
| `full` | Lo anterior y los últimos eventos, hasta 65.536 | Todo |

Al dejar `full` se borran los eventos guardados, para no juntarlos con un estado posterior. Los contadores van desde el último reinicio; si se estuvo en `off`, faltan esos eventos y `countsEverything` lo dice.

## Garantías y cómo se comprueban

`crates/silicon-core/tests/common/mod.rs`, usado por `differential.rs` (ISA V1), `rv32.rs` y `hardware.rs` (interrupciones), con programas aleatorios en los dos procesadores, con y sin caché, esperas y forwarding:

1. Repetir los eventos desde el estado inicial reconstruye registros, flags, memoria y PC.
2. Cada instrucción terminada coincide con un intérprete independiente en operandos, resultado, dirección, dato y salto.
3. El origen de cada operando es el que dicta la distancia a la instrucción que lo produjo.
4. Los contadores de `summary` y `full` son iguales, y la huella de estado es la misma en los tres niveles.

De doce errores introducidos a propósito en copias temporales, las pruebas detectaron diez. Se reforzaron para los otros dos y ahora detectan los doce.

## Coste

Millones de ciclos por segundo (`docs/audit/datos/eventos-v2.txt` y `eventos-app.txt`):

| | Antes, guardando | `full` | `summary` | `off` |
|---|---|---|---|---|
| Motor, multiciclo V1 | 14,7 | 12,1 | 14,1 | 16,2 |
| Motor, pipeline V1 | 5,4 | 4,0 | 4,5 | 5,1 |
| Aplicación, multiciclo V1 | — | 6,2 | 7,1 | 8,1 |
| Aplicación, pipeline V1 | — | 2,45 | 2,8 | 3,6 |

`full` es entre un 18 y un 26 % más lento que la versión 1: hay más eventos y son mayores. **No cumple** el objetivo propuesto (10 %), ni el de la aplicación por poco (6,5 y 2,6). Se deja como nivel inicial porque pausar sin saber qué acaba de ocurrir sería peor; quien necesite velocidad puede elegir otro.

## Límites

- `JMP Rn` de la ISA V1 dice que Execute usó el registro, y el esquema ilumina el cable hasta la ALU aunque no opere con él.

- Un evento no dice **por qué** existe una política: eso es texto educativo.
- **Solo se puede ir hacia atrás** en registros, flags, PC y memoria. No en periféricos, cachés ni bus: sus eventos no llevan el valor anterior.
- Un `STORE` también actualiza las copias de las cachés, y no hay evento que lo diga.
- Escribir en la consola mientras envía pierde el carácter; se ve la escritura (18), pero no la pérdida.
- En el pipeline no hay evento de «instrucción terminada»: las que no cambian nada, como `NOP`, terminan en silencio.
- Una lectura que esperaba el bus cuando un salto la abandona consume número, sin evento de descarte.
- El evento 20 cuenta los fallos que empiezan; el panel de caché, los que terminan.
- `instruction` tiene 32 bits. A velocidad máxima da la vuelta tras una media hora en el pipeline y una hora en el multiciclo (calculado, no probado). `sequence` no.
- En el pipeline, escribir los flags ilumina el cable ALU → flags, aunque el valor salga del registro intermedio.
- Traer una línea de caché emite un evento por palabra en el bus y otro al completarla.
- Las puertas y los transistores tienen su propia simulación y no emiten estos eventos.
