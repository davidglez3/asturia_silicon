# Transistores CMOS

Simulador de `silicon-core::cmos`. Categoría: **modelo eléctrico aproximado**. Sirve para comparar circuitos entre sí, no para medir un chip.

## Modelo

- Un transistor es un interruptor con resistencia fija: conduce si la tensión entre puerta y surtidor supera el umbral. El surtidor es el extremo de menor tensión en un N y el de mayor en un P.
- Cada nudo es un condensador. Las entradas son fuentes ideales que cambian en 20 ps.
- Se integra con pasos de 1 ps y aritmética entera (µV, kΩ, fF, ps), así que el resultado es idéntico en todas partes.

| Parámetro | Valor |
|---|---|
| Alimentación | 1,8 V |
| Umbral | 0,45 V |
| Resistencia N / P | 10 / 20 kΩ |
| Carga de la salida / nudo interno | 10 / 2 fF |
| SRAM: P / N / acceso | 40 / 5 / 10 kΩ |

Son valores redondos elegidos para enseñar, no los de un proceso de fabricación.

## Comprobaciones

- La descarga del inversor coincide con la exponencial RC teórica con un error menor del 1 % de la alimentación.
- Cargar la salida toma de la alimentación `C·V`, con menos de un 10 % de diferencia por el instante en que conducen los dos transistores.
- La SRAM conserva el bit con `WL=0` y se escribe con `WL=1`.

## Qué se muestra

- Tensión de cada nudo y su lectura lógica: `0` por debajo del 30 % de la alimentación, `1` por encima del 70 % e intermedio en el resto.
- Corriente convencional de cada transistor.
- Carga y energía tomadas de la alimentación en el último cambio.

## Limitaciones

- Sin zona de saturación, efecto cuerpo, fugas, ruido ni capacidad de los cables. No es SPICE.
- Las entradas son ideales: no se cuenta la carga de las puertas que mueven. En la SRAM, las líneas de bit también aportan carga a la celda, y la cifra mostrada solo incluye la de la alimentación.
- La SRAM solo muestra la escritura. Empieza guardando un 0 por decisión del modelo; con sus dos nudos iguales, nada determinaría su valor.
