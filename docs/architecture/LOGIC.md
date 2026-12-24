# Lógica digital

Simulador de puertas de `silicon-core::logic`. Categoría: lógica exacta en los valores; modelo temporal digital en los retardos.

No está conectado al ordenador simulado. Enseña con qué se construye una CPU, no el diseño de la nuestra: la ALU del núcleo calcula con enteros de Rust.

## Señales

Las del bus: `0`, `1`, `Z` (nadie activa la línea) y `X` (desconocido o en conflicto). Una entrada en `Z` se lee como desconocida. Una puerta da un resultado conocido si las entradas conocidas bastan: `0 AND X = 0`.

## Retardos

| Puerta | Unidades |
|---|---|
| NOT, NAND, NOR, triestado | 1 |
| AND, OR | 2 |
| XOR | 3 |

Son unidades arbitrarias. AND y OR cuestan más porque son una NAND o una NOR con un inversor. Cada cambio llega a la salida pasado el retardo, por breve que sea, así que los pulsos espurios se ven.

Un circuito que sigue cambiando tras 200 unidades se declara inestable. Al empezar, todas las entradas valen 0, y lo que no dependa de ellas queda en `X`.

## Circuitos

Puertas básicas, multiplexor, decodificador 2 a 4, sumador de un bit, sumador de 4 bits con acarreo en cadena, latch SR, latch D, biestable D y línea compartida.

La celda SRAM está en `CMOS.md`: escribirla consiste en imponerse a otro transistor, y eso no se puede expresar con puertas.

## Limitaciones

- Sin tiempos de establecimiento ni de mantenimiento, ni metaestabilidad.
- Solo cambia una entrada cada vez, y el circuito se estabiliza antes de la siguiente.
