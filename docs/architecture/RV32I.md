# RV32I

Segunda arquitectura del simulador: el juego base de enteros de 32 bits de RISC-V, completo. Categoría: lógica exacta en los resultados; modelo temporal digital en los ciclos. La especificación de RISC-V manda en lo que hace cada instrucción; este documento recoge lo que ella deja abierto y cómo se integra.

## Integración

`Config::isa` elige la arquitectura. Los dos procesadores, las cachés, el bus y los periféricos son los mismos: trabajan con `Operation`, que dice qué registros lee y escribe una instrucción, si accede a memoria y qué calcula. Cada arquitectura aporta su decodificador y su ejecución (`cpu/isa.rs` y `cpu/rv32.rs`).

| | ISA v1 | RV32I |
|---|---|---|
| Registros | 8 | 32, con `x0` siempre a 0 |
| Condiciones | Flags | El salto compara dos registros |
| Accesos | 32 bits | 8, 16 y 32 bits |
| Parada | `HALT` | `ebreak` o `ecall` |
| Vuelta de interrupción | `RTI` | `mret` |

## Decisiones donde la especificación deja libertad

- **`ecall` y `ebreak`** detienen la máquina: no hay sistema operativo que los atienda.
- **`fence`** no hace nada: solo hay un procesador y todos los accesos ocurren en orden.
- **Accesos no alineados:** producen `DataMisaligned`.
- **Salto a una dirección que no es múltiplo de 4:** falla el propio salto y no escribe su registro. En la ISA v1 falla la lectura siguiente.
- **Estado inicial:** todos los registros a 0, incluido `sp`. El programa empieza en `_start` o, si no existe, en la dirección 0.
- **`mret`** no pertenece a RV32I. Se admite, solo dentro de una interrupción, porque los periféricos necesitan una forma de volver. No hay CSR ni niveles de privilegio: la dirección de la rutina se escribe en el controlador (`HARDWARE.md`).

## Bus

Cuatro líneas de habilitación (`BE`) indican qué bytes de la palabra intervienen. La dirección del bus es siempre la de la palabra. En un `sb` o `sh` la CPU solo activa las líneas de sus bytes; el resto queda en `Z`. Al escribir en un periférico, los bytes no activados cuentan como 0. La consola solo envía o entrega un carácter si interviene su primer byte.

## Ciclos

Los de `ISA_V1.md` y `PIPELINE.md`. Escribir en `x0` no tiene efecto, así que esas instrucciones se saltan Writeback en la CPU multiciclo. Los saltos se resuelven en Execute.

## Ensamblador

Acepta la sintaxis de GNU, incluida la salida de un compilador con `-march=rv32i -mabi=ilp32`.

- **Registros:** `x0` a `x31` o sus nombres (`a0`, `sp`, `fp`…).
- **Comentarios:** `#`, `//` y `/* */`. El `;` separa instrucciones.
- **Pseudoinstrucciones:** las habituales, entre ellas `li`, `la`, `mv`, `call`, `tail`, `ret`, `beqz` y `lw rd, símbolo`.
- **Operandos:** sumas de números y símbolos, `.`, etiquetas numéricas (`1b`, `1f`), `%hi`, `%lo`, `%pcrel_hi` y `%pcrel_lo`.
- **Secciones:** `.text`, `.rodata`, `.data` y `.bss`, colocadas en ese orden desde la dirección 0 y alineadas a 16 bytes. Las de otro nombre se unen a una de ellas según sus atributos (`"ax"`, `"a"`, `"aw"`). Las que no se cargan en memoria, como las de depuración, se descartan.
- **Datos:** `.byte`, `.half`, `.word`, `.ascii`, `.asciz`, `.string`, `.zero`, `.align`, `.balign`, `.comm`, `.set`.
- Las directivas que solo informan a otras herramientas se ignoran.
- Un número, o la diferencia de dos etiquetas, en un salto es la distancia en bytes, como en LLVM.

Las expresiones solo admiten `+`, `-` y paréntesis. Un símbolo de `.set` usado antes de definirse toma su último valor.

No enlaza varios archivos, no tiene macros ni condicionales y no acorta secuencias (relajación).

## Ejecutables ELF

Se admiten ejecutables ELF32 de RISC-V, sin instrucciones comprimidas ni coma flotante, que quepan en 1 MiB. La web los convierte en texto ensamblador que da exactamente los mismos bytes, de modo que se pueden leer, editar y depurar. Los enlazadores suelen colocar el programa a partir de `0x10000`: hace falta 1 MiB de RAM o enlazarlo desde 0 (`-Ttext=0`).

## Comprobación

- Un intérprete escrito aparte coincide con los dos procesadores, con y sin caché, en 4.000 programas aleatorios, instrucción a instrucción.
- `tests/fixtures/rv32.s`, con todas las instrucciones y casi todas las pseudoinstrucciones, da los mismos bytes que LLVM. `scripts/rv32-fixture.sh` regenera el resultado de LLVM.
- Diferencias conocidas: LLVM traduce algunos `li` a otra secuencia equivalente (aquí se usa siempre `lui` y `addi`) y convierte en dos instrucciones los saltos condicionales a una diferencia de etiquetas.
- No se ha ejecutado la batería oficial `riscv-tests`, que necesita CSR.
