# Cachés, periféricos e interrupciones

Complementa `ISA_V1.md` y sirve para los dos procesadores. Categoría: lógica exacta en los resultados; modelo temporal digital en los ciclos.

## Cachés

Son opcionales. Hay una para las instrucciones y otra para los datos, así que Fetch y Memory pueden trabajar a la vez. Cada una se instala y se configura por separado.

| Característica | Valor |
|---|---|
| Tamaño | De 16 a 1.024 bytes; 128 al instalarla |
| Línea | De 4 a 64 bytes; 16 al instalarla |
| Vías | 1, 2, 4 u 8; 1 al instalarla |
| Conjuntos | `tamaño / (línea × vías)`. Los bits de la dirección que siguen al desplazamiento en la línea eligen el conjunto |
| Reemplazo | Una vía vacía o, si no hay, la usada hace más tiempo (LRU exacto). Cuentan como uso guardar una línea y terminar una lectura; una escritura, no |
| Escritura | Directa a la RAM; actualiza la copia si existe y no trae líneas nuevas |
| Acierto | 1 ciclo y no usa el bus |
| Fallo | Una lectura de la RAM por palabra de la línea, `palabras × (1 + W)` ciclos, y después el acierto |

- La RAM siempre está al día. Un `STORE` también actualiza la caché de instrucciones, de modo que el código que se modifica a sí mismo da el mismo resultado.
- El recuento de aciertos y fallos incluye las lecturas terminadas. En el pipeline, también las de instrucciones que un salto descarta después, así que la suma puede superar a las instrucciones completadas.
- Una escritura mientras se trae una línea actualiza la palabra si ya había llegado. Hasta la versión temporal 1, obligaba a empezar la línea de nuevo (C-1 en [[CAPACIDADES_SIMULADOR]]).
- La RAM debe ser múltiplo del tamaño de la línea.
- **Simplificación:** un acierto tarda lo mismo con cualquier tamaño y número de vías.
- Sin espera de la RAM, la caché puede costar ciclos: traer una línea entera no compensa si solo se usa una palabra.

## Periféricos

Se manejan con `LOAD` y `STORE`. Con `R0 = 0`, todos se alcanzan con el inmediato de la instrucción. No pasan por la caché y tienen la misma espera que la RAM.

| Dirección | Desde `R0` | Registro | Lectura | Escritura |
|---|---|---|---|---|
| `0xFFFFFF00` | −256 | Consola: dato | Siguiente carácter recibido, o 0 | Empieza a enviar el byte bajo |
| `0xFFFFFF04` | −252 | Consola: estado | Bit 0: hay algo por leer. Bit 1: libre para enviar | — |
| `0xFFFFFF10` | −240 | Temporizador: periodo | Periodo, en ciclos; 0 es parado | Cambia el periodo y empieza de cero |
| `0xFFFFFF14` | −236 | Temporizador: cuenta | Ciclos desde la última vez | — |
| `0xFFFFFF20` | −224 | Interrupciones permitidas | Bit 0: temporizador. Bit 1: consola | Igual |
| `0xFFFFFF24` | −220 | Interrupciones pendientes | Mismos bits | Un 1 borra esa petición |
| `0xFFFFFF28` | −216 | Dirección de la rutina | Valor | Valor |
| `0xFFFFF800` a `0xFFFFFBFC` | −2048 | Pantalla, 16 × 16 | Color | Color `0xRRGGBB` |

- Enviar un carácter tarda 10 ciclos. Lo que se escriba mientras tanto se pierde.
- Escribir en un registro de solo lectura no tiene efecto.
- Cualquier otra dirección fuera de la RAM produce `DataOutOfRange`, y no se pueden ejecutar instrucciones desde los periféricos.
- Los periféricos trabajan al final de cada ciclo y se detienen con la CPU. Antes de `HALT` hay que esperar a que la consola quede libre.

## Interrupciones

Una petición permitida se atiende cuando termina una instrucción, si no se está atendiendo otra:

1. Se guardan la dirección de la instrucción siguiente y los flags.
2. `PC` toma la dirección de la rutina. No cuesta ciclos en la CPU multiciclo; en el pipeline se descarta lo que hubiera detrás.
3. `RTI` (`0xA4000000`) restaura el PC y los flags. Fuera de una rutina es una instrucción ilegal.

La rutina debe borrar la petición; si no, se repite al volver. No hay pila ni registros propios: el programa y la rutina tienen que repartirse los registros. `HALT` detiene la máquina aunque haya peticiones.

Son precisas: cada instrucción se ejecuta exactamente una vez. En el pipeline, un `STORE` en Memory que todavía no ha terminado se descarta y se repite después.

## Determinismo

El resultado depende solo de la configuración, el programa y la microfase en que llega cada carácter. Un programa que consulta el temporizador o la consola puede ejecutar distinto número de instrucciones en cada procesador, porque sus ciclos son distintos.

## Fuera de alcance

DMA, otros buses, más niveles de caché, otras políticas de reemplazo y escritura diferida. `SPEC.md` pide no hacer DMA ni coherencia hasta que haga falta, y con un solo procesador no hace falta.
