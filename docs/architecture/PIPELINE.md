# Pipeline de cinco etapas

Ejecuta la misma ISA (`ISA_V1.md`) con la misma RAM y el mismo bus que la CPU multiciclo. Categoría: lógica exacta en los resultados; modelo temporal digital en los ciclos.

**Garantía:** termina con los mismos registros, flags, memoria, PC, fallo e instrucciones completadas que la CPU multiciclo. Solo cambia el número de ciclos. La excepción son los programas que consultan la consola o el temporizador, porque lo que leen depende del ciclo (`HARDWARE.md`).

## Etapas

| Etapa | Trabajo |
|---|---|
| Fetch (IF) | Lee la instrucción en `PC` |
| Decode (ID) | Decodifica, lee registros y flags, detecta riesgos |
| Execute (EX) | Opera, calcula direcciones y resuelve los saltos |
| Memory (MEM) | Lee o escribe la RAM |
| Writeback (WB) | Escribe registros y flags; los fallos y `HALT` surten efecto |

Todas las instrucciones pasan por las cinco. Cada ciclo conserva las microfases Drive, Settle y Latch.

## Riesgos

| Riesgo | Con forwarding | Sin forwarding |
|---|---|---|
| Dato de una operación | Sin coste: EX lo recibe de MEM o de WB | ID espera a que el productor llegue a WB: hasta 2 ciclos |
| Dato de un `LOAD` | ID espera 1 ciclo y EX lo recibe de WB | Hasta 2 ciclos |
| Flags para un salto condicional | Sin coste | Hasta 2 ciclos |
| Salto tomado | Se descartan las 2 instrucciones siguientes | Igual |
| Bus compartido | IF no lee mientras MEM usa el bus; con caché, un acierto no lo usa | Igual |

- WB escribe antes de que ID lea, en el mismo ciclo.
- La predicción es fija: el salto no se toma.
- MEM tiene prioridad sobre IF. Si interrumpe una lectura con wait states, la lectura empieza de nuevo.
- Si ID está ocupada, IF repite su lectura: no hay un registro intermedio donde guardarla.
- Un `STORE` sobre una instrucción ya leída descarta las posteriores y las vuelve a leer. Así el código que se modifica a sí mismo da el mismo resultado.

## Fallos

Son precisos. Un fallo viaja con su instrucción hasta WB, y desde que se detecta no se lee nada más. Si la instrucción se descarta antes, el fallo no existe. Un `STORE` escribe en MEM, cuando ya se sabe que las anteriores no han fallado.

## Interrupciones

Se atienden cuando una instrucción termina en WB. Todo lo que hay detrás se descarta y se ejecuta de nuevo al volver, también el acceso de MEM si no ha terminado. Ver `HARDWARE.md`.

## PC y breakpoints

`PC` es la dirección de la próxima lectura y va por delante de lo que se ejecuta. La interfaz marca en el programa la instrucción más antigua sin terminar. Un breakpoint se detiene cuando han terminado todas las anteriores; la instrucción marcada puede estar ya en el pipeline, y un `STORE` puede haber escrito ya en la RAM.

«Instrucción» avanza hasta que termina la más antigua. Al detenerse la máquina, `PC` queda en la instrucción que la detuvo, como en la CPU multiciclo.

## Recuento

`n` instrucciones sin riesgos ni wait states tardan `n + 4` ciclos. «Instrucciones descartadas» incluye la lectura en curso, aunque no hubiera terminado, y la que se está leyendo cuando ID reconoce `HALT`. No incluye la que solo esperaba el bus: cuenta como conflicto de bus.

Las esperas y el forwarding se deciden en Drive, porque solo dependen de lo que contiene cada etapa. Los descartes se conocen en Latch, cuando EX resuelve el salto.

## Limitaciones

- Los flags pasan por los registros entre etapas, que no se dibujan: el esquema ilumina el cable de la ALU a los flags cuando WB los escribe.
- Sin predicción dinámica, ejecución fuera de orden ni emisión múltiple.
- La escena 3D muestra en la unidad de control qué etapas están ocupadas, pero no dibuja los registros entre etapas. El detalle está en la vista «Etapas».
