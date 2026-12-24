# ISA v1

Arquitectura educativa propia de 32 bits. No es RISC-V, que tiene su propio documento (`RV32I.md`). Categoría: simulación lógica exacta respecto a este documento; el recuento de ciclos es un modelo temporal digital.

## 1. Estado visible

| Elemento | Definición |
|---|---|
| `R0`–`R7` | 8 registros generales de 32 bits. `R0` no es constante |
| `PC` | 32 bits, dirección en bytes |
| `Z N C V` | Flags: cero, negativo, acarreo, desbordamiento con signo |
| Estado | `Running`, `Halted` o `Faulted(causa)` |
| Memoria | Direccionable por byte, little-endian; en v1 solo hay accesos de 32 bits alineados a 4 |

**Reset:** registros, flags y PC a 0; RAM a 0 y programa cargado desde la dirección 0. También se ponen a 0 los contadores de ciclos e instrucciones. Los breakpoints no forman parte del estado y se conservan. RAM por defecto: 64 KiB; mínimo 4 bytes y máximo 1 MiB en el MVP; tamaño múltiplo de 4.

Toda la aritmética, incluido el cálculo de direcciones, es módulo 2³².

## 2. Codificación

Un único formato de 32 bits:

```text
31      26 25   23 22   20 19   17  16  15              0
+---------+-------+-------+-------+----+-----------------+
| opcode  |  rd   |  ra   |  rb   | M  |      imm16      |
+---------+-------+-------+-------+----+-----------------+
```

- `M=0`: el operando `src` es `rb`, e `imm16` debe ser 0.
- `M=1`: el operando `src` es `imm16`, y `rb` debe ser 0.
- Todo campo no utilizado por la instrucción debe ser 0. Si no lo es, o si el opcode o el modo no están definidos, se produce `IllegalInstruction`.
- La palabra `0x00000000` es ilegal a propósito: detecta la ejecución de memoria vacía.

## 3. Instrucciones

`sx` = extensión de signo; `zx` = extensión con ceros.

| Opcode | Sintaxis | M | Semántica | Flags |
|---|---|---|---|---|
| `0x01` | `NOP` | 0 | Sin efecto | — |
| `0x02` | `HALT` | 0 | Estado `Halted` | — |
| `0x03` | `MOV rd, src` | 0/1 | `rd = src` (`sx`) | — |
| `0x04` | `MOVHI rd, #imm` | 1 | `rd = (imm << 16) \| (rd & 0xFFFF)` | — |
| `0x08` | `LOAD rd, [ra + #imm]` | 1 | `rd = mem32[ra + sx(imm)]` | — |
| `0x09` | `STORE rs, [ra + #imm]` | 1 | `mem32[ra + sx(imm)] = rs`; `rs` ocupa el campo `rd` | — |
| `0x10` | `ADD rd, ra, src` | 0/1 | `rd = ra + src` (`sx`) | ZNCV |
| `0x11` | `SUB rd, ra, src` | 0/1 | `rd = ra - src` (`sx`) | ZNCV |
| `0x12` | `AND rd, ra, src` | 0/1 | `rd = ra & src` (`zx`) | ZN, C=V=0 |
| `0x13` | `OR rd, ra, src` | 0/1 | `rd = ra \| src` (`zx`) | ZN, C=V=0 |
| `0x14` | `XOR rd, ra, src` | 0/1 | `rd = ra ^ src` (`zx`) | ZN, C=V=0 |
| `0x15` | `NOT rd, ra` | 0 | `rd = ~ra` | ZN, C=V=0 |
| `0x16` | `SHL rd, ra, src` | 0/1 | Desplazamiento lógico a la izquierda | ZNC, V=0 |
| `0x17` | `SHR rd, ra, src` | 0/1 | Desplazamiento lógico a la derecha | ZNC, V=0 |
| `0x18` | `SAR rd, ra, src` | 0/1 | Desplazamiento aritmético a la derecha | ZNC, V=0 |
| `0x19` | `CMP ra, src` | 0/1 | Calcula `ra - src` (`sx`) sin guardar el resultado | ZNCV |
| `0x20` | `JMP destino` | 0/1 | M=1: relativo; M=0: `PC = rb` | — |
| `0x21` | `JEQ destino` | 1 | Salta si `Z=1` | — |
| `0x22` | `JNE destino` | 1 | Salta si `Z=0` | — |
| `0x23` | `JLT destino` | 1 | Salta si `N≠V` (con signo) | — |
| `0x24` | `JGE destino` | 1 | Salta si `N=V` (con signo) | — |
| `0x25` | `JLTU destino` | 1 | Salta si `C=0` (sin signo) | — |
| `0x26` | `JGEU destino` | 1 | Salta si `C=1` (sin signo) | — |
| `0x27` | `JVS destino` | 1 | Salta si `V=1` | — |
| `0x28` | `JVC destino` | 1 | Salta si `V=0` | — |
| `0x29` | `RTI` | 0 | Vuelve de una interrupción; fuera de ella es ilegal (`HARDWARE.md`) | ZNCV |

**Instrucciones añadidas al mínimo pedido:** `MOVHI` permite construir constantes de 32 bits, y `JVS`/`JVC` permiten el ejemplo de desbordamiento. Se aplazan `CALL`/`RET`, la pila y los accesos de 8 y 16 bits.

### Flags
- `Z` = resultado igual a 0; `N` = bit 31 del resultado.
- `ADD`: `C` = acarreo de salida; `V=1` si los operandos tienen el mismo signo y el resultado, el contrario.
- `SUB`/`CMP`: `C=1` si **no** hay préstamo (`ra ≥ src` sin signo); `V=1` si los operandos tienen signos distintos y el del resultado difiere del de `ra`.
- El desbordamiento no detiene la ejecución.

### Desplazamientos
- Por registro se usan los 5 bits bajos. Un inmediato mayor que 31 es una instrucción ilegal, y el ensamblador lo rechaza.
- `C` = último bit expulsado. Con cantidad 0, el valor no cambia y `C=0`.

### Saltos relativos
`PC = dirección_de_la_instrucción + 4 + sx(imm16) × 4`. Alcance: −32768 a +32767 instrucciones respecto a la siguiente.

## 4. Temporización

CPU multiciclo sin pipeline. Un **ciclo** es un periodo de reloj y se divide en tres **microfases**: `Drive` (se activan señales), `Settle` (se resuelve la lógica) y `Latch` (se actualizan registros o memoria).

`W` = wait states de memoria por acceso, de 0 a 255; 0 por defecto.

| Instrucciones | Etapas | Ciclos |
|---|---|---|
| `NOP`, `HALT`, `CMP`, `RTI`, saltos | Fetch, Decode, Execute | `3 + W` |
| `MOV`, `MOVHI`, ALU, desplazamientos | + Writeback | `4 + W` |
| `STORE` | Fetch, Decode, Execute, Memory | `4 + 2W` |
| `LOAD` | + Writeback | `5 + 2W` |

Con caché, cada lectura cuesta lo que indica `HARDWARE.md`.

El coste de un salto no depende de si se toma. `PC` se actualiza en el último `Latch` de la instrucción.

## 5. Fallos

Son precisos: la instrucción que falla no modifica registros, flags ni memoria; `PC` conserva su dirección y la máquina pasa a `Faulted`. Solo se sale con un reset.

Orden de comprobación:

1. `FetchMisaligned`
2. `FetchOutOfRange`
3. `IllegalInstruction`
4. `DataMisaligned`
5. `DataOutOfRange`

- Un fallo se produce en el `Latch` de su etapa: Fetch, Decode o Memory. Un acceso inválido se rechaza en el primer ciclo de la etapa, sin wait states. Durante todo ese ciclo la CPU activa dirección y control, pero las líneas de datos quedan en `Z`, también en un `STORE`.
- Un acceso es válido si sus 4 bytes están dentro de la memoria o, en `LOAD` y `STORE`, en un periférico (`HARDWARE.md`); la comprobación se hace sin desbordamiento.
- Un salto a una dirección inválida termina con normalidad; falla el fetch siguiente, con `PC` en el destino.
- Avanzar una máquina `Halted` o `Faulted` no tiene efecto ni incrementa contadores.
- `HALT` cuenta como instrucción completada y deja `PC` en su propia dirección. Una instrucción fallida no cuenta como completada, pero sí sus ciclos ya consumidos, incluido el del fallo.

## 6. Ensamblador

- Una instrucción o directiva por línea, precedida opcionalmente de una o varias etiquetas `nombre:`. Comentarios con `;`.
- Mnemónicos, directivas y registros no distinguen mayúsculas; las etiquetas sí.
- Una etiqueta empieza por letra o `_` y sigue con letras, cifras o `_`, siempre ASCII. No puede llamarse como un registro o un mnemónico.
- Los espacios son libres entre elementos, pero no dentro de un nombre o un número, ni entre el signo y las cifras.
- Números en decimal, `0x` o `0b`, con signo opcional. En las instrucciones llevan `#`; en las directivas, no.
- Rango: −32768 a 32767 con `sx`; 0 a 65535 con `zx` y `MOVHI`; 0 a 31 en desplazamientos. Fuera de rango es un error; nunca se trunca.
- `[ra]` equivale a `[ra + #0]`; también se admite `[ra - #n]`, donde `n` no lleva signo.
- Saltos: `JMP R1` (absoluto), `JMP etiqueta` o `JMP #n`, donde `n` es el desplazamiento codificado, en instrucciones. Los condicionales admiten etiqueta o `#n`.
- `.org dirección`: solo hacia delante, alineada y como máximo 1 MiB. El hueco se rellena con ceros.
- `.word valor`: de −2³¹ a 2³²−1, o una etiqueta (su dirección).
- `LI rd, #valor` o `LI rd, etiqueta`: mismo rango que `.word`; genera siempre `MOV` + `MOVHI` (8 bytes).
- El programa ocupa como máximo 1 MiB.
- Los errores indican línea y columna, ambas desde 1, y se muestran todos los que se encuentren. La columna cuenta unidades UTF-16, como los editores web. Una etiqueta duplicada o no definida es un error.
- **Desensamblado:** el texto que genera el núcleo para una instrucción válida vuelve a producir la misma palabra al ensamblarlo.

## 7. Codificaciones de referencia

| Ensamblador | Palabra |
|---|---|
| `HALT` | `0x08000000` |
| `MOV R1, #5` | `0x0C810005` |
| `ADD R1, R2, R3` | `0x40A60000` |
| `STORE R1, [R2 + #8]` | `0x24A10008` |
| `JMP` a sí misma | `0x8001FFFF` |
