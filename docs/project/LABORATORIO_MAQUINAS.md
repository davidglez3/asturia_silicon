---
title: Laboratorio de máquinas
fecha: 2026-12-25
tags: [diseño, arquitectura, propuesta]
---

# Laboratorio de máquinas

**L1a y L1b implementadas (secciones 10 y 11); el resto, sin implementar.** Decisión: ADR-024 en [[DECISIONS]]. Desarrolla las fases M2 y M3 de [[CONFIGURADOR_HARDWARE]]. Medidas: `docs/audit/datos/laboratorio-*`.

## 1. Idea

Un **experimento** ejecuta el mismo programa, desde el mismo estado, en varias máquinas y compara lo que mide el motor. Cada ejecución guarda una copia de su máquina: cambiarla o borrarla después no altera resultados antiguos.

```mermaid
flowchart LR
  PRO[Programa y entradas] --> PLAN[Plan del experimento]
  LIB[Máquinas del proyecto] --> PLAN
  PLAN --> W[Worker propio, una máquina tras otra]
  ENG[Mismo motor WASM] --> W
  W --> RES[Medidas y estado final]
  RES --> LAB[(Base de datos del laboratorio)]
  LAB --> UI[Panel Comparación]
  LAB --> ZIP[Proyecto v3, CSV y JSON]
```

## 2. Decisiones

| Decisión | Por qué | Descartado |
|---|---|---|
| Un worker propio que ejecuta **las máquinas de una en una** | Crear una máquina cuesta 0,04 ms o menos y el motor hace de 4 a 14 millones de ciclos por segundo: dos ejecuciones de 10 millones de ciclos tardan entre 1,5 y 5 s. No hay nada que ganar que compense la memoria y el ruido de varios workers | Un worker por máquina. Se reconsidera a partir de 4 máquinas, con 2 workers como máximo |
| No usar el worker de la sesión | El programa abierto no se reinicia ni se bloquea, y cancelar es terminar el worker: no puede quedarse a medias | Añadir órdenes al motor de la sesión |
| **Ningún cambio en el motor** en el primer incremento | Un prototipo con 21 ejemplos y 4 máquinas repitió las 84 huellas, y el estado visible coincidió en las 63 comparaciones | Añadir antes los contadores que faltan |
| El programa decide la arquitectura | Ya es así. El experimento aplica la del programa a cada máquina y guarda la configuración usada | Máquinas atadas a una arquitectura: habría que duplicarlas todas |
| Base de datos aparte, `asturia-silicon-lab` | Subir de versión la actual haría que una página antigua, en la caché del navegador o tras volver a una versión anterior, no pudiera abrir los proyectos | Nuevos almacenes en `asturia-silicon-project` |
| Un panel más, no otro espacio ni otra aplicación | Los espacios ya eligen paneles. Aparece de inicio en Memoria y se puede añadir a los demás | Séptimo espacio |

## 3. Formato

### Guardado en el navegador

| Almacén | Clave | Contenido |
|---|---|---|
| `machines` | proyecto, `id` | Documento de máquina v1, orden y fecha de borrado o `null` |
| `experiments` | proyecto, `id` | Documento de experimento v1 |
| `projects` | proyecto | Máquina activa y versión del esquema |

- **La máquina activa** sigue siendo la de la sesión. «Aplicar» en el diálogo «Máquina» la modifica en la biblioteca.
- **Conversión:** la primera vez, la máquina actual pasa a ser la única de la biblioteca. La clave antigua se sigue escribiendo, así que volver a una versión anterior no pierde nada.
- **Borrar** pide confirmación, solo marca la fecha y ofrece «Deshacer». Las borradas se conservan en «Recuperar» hasta vaciarlas. No se puede borrar la única máquina; si se borra la activa, pasa a serlo la siguiente.
- **Importar un proyecto** escribe primero su laboratorio con otra clave de proyecto, después los archivos y al final cambia la clave en uso. Si se corta a mitad, no se pierde nada de lo anterior. «Deshacer» vuelve a la clave de antes.
- **Dos ventanas:** la de solo lectura tampoco escribe aquí. Usa el mismo bloqueo que el proyecto.

### Proyecto `.astur-silicon` v3

```json
{
  "format": "astur-silicon", "version": 3,
  "machines": [ { "…": "documento de máquina v1" } ],
  "activeMachine": "5c0b…",
  "…": "el resto, como en la versión 2"
}
```

- Los experimentos van en una entrada nueva, `experiments.json`, con su propio límite de 1 MiB: el del manifiesto (2 MiB) no se toca.
- Las versiones 1 y 2 se siguen leyendo: su máquina es la única.
- **Con una sola máquina y sin experimentos se exporta en la versión 2**, para que lo abra también una aplicación anterior.
- Esquema cerrado: `id` repetidos, máquina activa inexistente o campos desconocidos se rechazan. Límites: 32 máquinas y 50 experimentos.

### Documento de experimento, versión 1

```json
{
  "format": "asturia-silicon-experiment", "version": 1,
  "id": "…", "name": "Vías", "created": "2026-12-25T…",
  "program": { "path": "15-vias.asm", "isa": "v1", "source": "…", "sha256": "…" },
  "inputs": { "console": "" },
  "limits": { "cycles": 10000000 },
  "engine": { "timingVersion": 2, "protocol": 7 },
  "runs": [ {
    "key": "…",
    "machine": { "…": "copia del documento" },
    "stop": "halted",
    "metrics": { "cycles": 353, "instructions": 66, "dataMisses": 20, "instructionMisses": null },
    "final": { "sha256": "…", "registers": [], "flags": 0, "pc": 0, "console": "" },
    "cost": { "milliseconds": 0.4 }
  } ]
}
```

- `program.sha256` se calcula sobre las palabras ensambladas, la dirección de entrada y la arquitectura: identifica el código, no sus comentarios. El texto se guarda para poder repetir aunque el archivo cambie.
- `key` es la huella de programa, entradas, límite, máquina y versión temporal. **Dos ejecuciones con la misma clave deben dar lo mismo**; «Repetir» compara las medidas y el estado final. No basta la huella del motor: no incluye aciertos, fallos ni paradas.
- `null` es «no se puede medir», nunca cero. La interfaz explica por qué.
- Un resultado importado se rotula «importado, sin comprobar» hasta que se repite: el archivo podría traer cifras inventadas.

## 4. Modelo de ejecución

1. Ensamblar una sola vez. Con errores no se ejecuta nada.
2. Validar **todas** las máquinas con el tamaño del programa antes de empezar.
3. Por cada máquina: crear, cargar las mismas palabras, escribir las entradas de consola, ejecutar por ráfagas, leer medidas y estado, liberar.
4. Comprobar y guardar en una sola transacción.

| Garantía | Cómo |
|---|---|
| Mismo código y estado inicial | Las mismas palabras. RAM y registros a cero, cachés vacías y periféricos en su estado inicial, porque la máquina es nueva |
| Mismas entradas | La consola recibe todo antes del ciclo 0. Una tecla «en el ciclo 500» no significa lo mismo en dos máquinas |
| Aislamiento | Un objeto por ejecución, que se libera al acabar. La memoria de la sesión no se toca |
| Cancelación | Se termina el worker. No se guarda nada a medias |
| Errores | Un fallo del programa es un resultado y se muestra. Un fallo del motor detiene el experimento y lo explica |
| Presupuesto | 10 millones de ciclos por máquina y 60 s en total. Al llegar al límite de ciclos se dice «sin terminar» y no se compara el estado final |
| Determinismo | Clave y repetición. Los periféricos también son deterministas |

**Límite del modelo.** Un programa que consulta el temporizador o la consola puede ejecutar otras instrucciones según la máquina (ejemplos 11, 12 y `rv-06`). Es correcto; se avisa si las instrucciones completadas no coinciden, porque entonces el IPC no compara el mismo trabajo.

**Estado final comparable.** Registros, flags, PC, situación, RAM, consola y pantalla. La huella del motor no sirve entre máquinas distintas: incluye ciclos y configuración.

## 5. Métricas

**Medida:** la cuenta el motor. **Derivada:** se calcula con medidas, y se muestra la fórmula. **Coste:** depende de este ordenador; no es reproducible ni describe la máquina simulada. No hay ninguna estimada.

| Métrica | Tipo | Hoy | Nota |
|---|---|---|---|
| Ciclos e instrucciones completadas | Medida | **Sí** | |
| IPC y CPI | Derivada | **Sí** | |
| Aciertos y fallos de cada caché | Medida | **Sí** | Lecturas terminadas. En el pipeline, la de instrucciones incluye las que un salto descarta después: 87 lecturas para 68 instrucciones en un bucle de prueba. **El porcentaje no es comparable entre multiciclo y pipeline**, y se avisa |
| Porcentaje de aciertos | Derivada | **Sí** | `null` sin lecturas |
| Ciclos parados por dato, RAM y bus; instrucciones descartadas | Medida | **Solo pipeline** | Varias causas coinciden en un ciclo: no se suman. En el multiciclo es `null` |
| Estado final | Medida | **Sí** | |
| Tiempo de simulación y memoria WASM | Coste | **Sí** | La memoria WASM es de todo el módulo y nunca baja: no es de una máquina |
| Lecturas y escrituras de datos | Medida | Con traza `summary` | Eventos 28, 10 y 18. Exactos en los dos procesadores |
| Expulsiones | Medida | Parcial | Se deducen en la caché de datos sin interrupciones. En la de instrucciones del pipeline falta un contador |
| Accesos a RAM y latencia acumulada | Medida | **No** | Falta contador |
| Riesgos de datos y de control | Medida | **No** | Hay ciclos perdidos, no número de riesgos. Las descartadas mezclan saltos, fin del programa, interrupciones y código modificado |
| Predicciones de salto | — | **No existe** | No hay predictor: siempre supone «no se toma» |
| Escrituras diferidas | — | **No existe** | La caché es de escritura directa |

Lo que no existe **no se muestra**, ni como cero.

## 6. Interfaz

Panel «Comparación»:
1. **Máquinas:** lista con la activa marcada; crear, duplicar, renombrar, borrar y recuperar. Editar abre el diálogo «Máquina», que ya existe.
2. **Experimento:** programa, máquinas elegidas, «Ejecutar» y «Cancelar».
3. **Resultados:** arriba, qué parámetros difieren. Después, una tabla con una columna por máquina; cada métrica con su tipo y la diferencia frente a la primera.
4. **Estado final:** «iguales», o qué registros, bytes de RAM o salida cambian.
5. **Experimentos anteriores:** abrir, repetir, borrar y exportar en CSV o JSON.

En el móvil, cada métrica es un bloque con las dos cifras, en vez de una tabla que hay que desplazar. Las gráficas llegan después y siempre con su tabla.

**Primera divergencia y comparación de trazas:** no en el primer incremento. Dos máquinas solo se pueden alinear por instrucción completada, y el pipeline no emite ese evento. Propuesta para M3: el motor resume cada instrucción que termina (dirección, registro y memoria que escribe) en una huella acumulada, y se busca por bisección la primera que cambia.

## 7. Primer incremento (L1)

| Entra | No entra |
|---|---|
| Biblioteca de máquinas: crear, duplicar, renombrar, borrar, recuperar, elegir | Más de dos máquinas por experimento |
| Un experimento: dos máquinas, el programa abierto | Gráficas, trazas y primera divergencia |
| Ciclos, instrucciones, IPC, cachés, paradas del pipeline y estado final | Contadores nuevos en el motor |
| Guardar, repetir, borrar y volver a abrir | Entradas de consola desde la interfaz |
| Proyecto v3 y exportación CSV y JSON | Barridos de parámetros |

Orden: **L1a** biblioteca y formato; **L1b** motor de experimentos y panel. Cada parte deja la aplicación completa y se revisa por separado.

Después: **L2** hasta 8 máquinas, gráficas y entradas. **L3** contadores del motor, siempre activos (palabras de RAM por puerto, expulsiones, accesos de datos, esperas por etapa, saltos y descartes por causa), y primera divergencia. **L4** rendimiento de la traza (sección 9).

## 8. Riesgos y criterios de aceptación

| Riesgo | Respuesta |
|---|---|
| Perder máquinas o proyectos al convertir | Base aparte, clave antigua intacta y pruebas con archivos reales de las versiones 1 y 2 |
| Dos fuentes para la máquina activa | Solo la sesión la cambia; la biblioteca la sigue. Una prueba compara ambas tras cada acción |
| Cifras importadas falsas | Rótulo «sin comprobar» y repetición |
| CSV que ejecuta fórmulas en una hoja de cálculo | Los textos que empiezan por `=`, `+`, `-` o `@` se neutralizan |
| Un programa sin fin | Límite de ciclos y de tiempo, y cancelación |
| Lectura errónea: menos ciclos no es siempre más rápido | Se dice que un acierto cuesta 1 ciclo con cualquier tamaño y que no hay frecuencia |

**L1 se acepta cuando:**

| Criterio | Prueba |
|---|---|
| Iguales a la sesión | Los 21 ejemplos dan las mismas cifras en el experimento que ejecutados a mano |
| Correcto | `15-vias` con espera 0: 353 y 281 ciclos, 20 y 2 fallos. La diferencia, 72, son 18 fallos × 4 palabras |
| Aislado | La sesión conserva huella, programa y máquina durante y después; el orden de las máquinas no cambia los resultados |
| Reproducible | Repetir da las mismas medidas; cambiar programa, límite o máquina cambia la clave |
| Cancelable | Un bucle infinito se cancela, no guarda nada y la página responde |
| Compatible | Archivos reales v1 y v2 se abren; uno v3 vuelve idéntico; un archivo hostil por cada regla nueva |
| No pierde datos | Fallo de escritura, cierre a mitad de importar, borrar y recuperar, dos ventanas |
| Honesto | Toda cifra tiene tipo; ninguna métrica ausente aparece como cero |
| Accesible | Teclado, axe, 320 px y escritorio |
| Revisado | Revisión independiente, y segunda revisión de las correcciones |

## 9. Traza completa: primer diagnóstico

Objetivos originales: motor, no más de un 10 % más lento que antes; aplicación, 6,5 y 2,6 millones de ciclos por segundo. Medido: entre 18 y 26 % en el motor, y 6,18 y 2,45 en la aplicación. **No se cumplen.**

| Sospecha | Medida de hoy | Conclusión |
|---|---|---|
| Serializar y copiar | De 17 a 36 µs por actualización, más unos 15 µs de copia, cada 16 ms | Alrededor del 0,3 %: **no es la causa** |
| Reparto del tiempo | El worker trabaja 8 ms de cada 16 (`engine.ts`, `BURST_MS` y `UPDATE_MS`) | Explica que la aplicación vaya a la mitad que el motor **con cualquier traza** |
| Construir y guardar eventos | Multiciclo: 14,3 sin capacidad de traza y 11,5 completa. Pipeline: 4,8 y 4,1. Un solo proceso y con otros trabajos en marcha: orientativo | Aquí está el coste propio de la traza |

Ampliar el turno de trabajo es la mejora más barata, pero retrasa la respuesta a «Pausa». Se probará en L4, midiendo las dos cosas. El experimento de comparación no paga nada de esto: ejecuta sin traza y sin publicar estados.

## 10. L1a: qué hay

**Implementada el 2026-12-25. Sin aceptar.** Código: `project/library.ts`, `project/library-db.ts`, `components/MachinesPanel.tsx`.

Biblioteca de hasta 32 máquinas: crear, duplicar, renombrar, usar, borrar y recuperar. Panel «Máquinas», de inicio en Memoria y a un clic del diálogo «Máquina». Proyecto en versión 3.

| Cambio respecto al diseño | Por qué |
|---|---|
| Un documento por proyecto, no tres almacenes | Se escribe entero en una transacción: nunca queda a medias. Son pocos KiB |
| Al importar, las máquinas sustituidas pasan a «Recuperar», en vez de guardarse con otra clave de proyecto | Siguen ahí incluso después de recargar, cuando «Deshacer» ya no existe |
| La papelera guarda 100. Al pasar de ahí quita las más antiguas y avisa | Un límite explícito |
| El archivo admite hasta 64 máquinas | Por encima del límite de la biblioteca, para que todo lo exportado se pueda importar |

- **Quién manda:** la máquina en uso es la de la sesión y la biblioteca la sigue. El nombre y los valores cambian a la vez; antes se publicaban en dos pasos.
- **Si no coinciden al abrir** (otra ventana, una versión anterior), vale la de la sesión y la de la biblioteca queda en «Recuperar».
- **Si la biblioteca no se puede leer**, no se toca, la máquina en uso funciona y la exportación avisa de que va incompleta.
- **Límites:** solo se configura la que está en uso. Las borradas no se exportan. Un proyecto con varias máquinas no lo abre una versión anterior de la aplicación, que lo dice.

**Primera auditoría independiente: rechazada.** La biblioteca resistió 262 secuencias aleatorias con cierres y fallos, pero no su encaje con el resto:

| Hallazgo | Ahora |
|---|---|
| **Grave:** si se ponía en uso otra máquina con el diálogo abierto, «Aplicar» escribía sobre ella y se perdía | El diálogo solo aplica a la máquina que se abrió; si ya no está en uso, no cambia nada y lo explica |
| Una segunda ventana, con solo cambiar la velocidad, hacía volver una máquina antigua en la primera | La segunda ventana no guarda la máquina |
| Exportar mientras se borraba una máquina podía llevar la equivocada | Se leen todas en el mismo instante |
| Mantener Intro en «Vaciar» borraba para siempre | El foco empieza en «Cancelar» |
| Menores: avisos que faltaban, nombres engañosos, foco perdido y proyectos sin archivos que no se podían exportar | Corregidos |

**Segunda auditoría: apta**, con cinco defectos leves, corregidos y comprobados después.

**Sigue así:** la papelera quita por antigüedad, sin distinguir las máquinas propias de las importadas; el aviso dice cuáles.

## 11. L1b: qué hay

**Implementada el 2026-12-25. Sin aceptar.** Código: carpeta `experiments/` y `components/ComparisonPanel.tsx`.

El panel «Comparación» ejecuta el programa abierto en 2 a 8 máquinas de la biblioteca. Guarda cada resultado con copias del programa y de las máquinas, lo repite para comprobarlo y lo descarga en CSV o JSON.

- **Aislado:** cada experimento usa su propio worker, que se cierra al acabar. Límites: 10 millones de ciclos por máquina y 60 segundos en total.
- **Cifras:** 10 medidas del motor y 3 derivadas, con su fórmula. Lo que una máquina no puede contar aparece como «No hay», con el motivo, nunca como cero.
- **Comparable o no:** avisa si las instrucciones completadas difieren, si alguna no terminó y de lo que el simulador no modela (frecuencia y lentitud de una caché mayor).
- **Estado final:** compara registros, flags, PC, RAM, consola y pantalla con la primera máquina.
- **Cifras importadas:** se rotulan sin comprobar. Repetir dice si coinciden y nunca cambia las guardadas.
- **Diferencias con el diseño:** hasta 8 máquinas ya aquí, porque se ejecutan de una en una. Caben 50 experimentos, entre todos los proyectos.
- **Límites:** sin entradas de consola, gráficas ni barridos (L2). Las cifras del motor no incluyen aún los contadores de L3.

**Primera auditoría independiente: rechazada.** Corregido:

| Hallazgo | Ahora |
|---|---|
| **Alta:** un archivo con un tiempo infinito impedía volver a exportar | Se rechaza al importarlo |
| **Alta:** borrar, comparar y deshacer dejaba 51 experimentos, y exportar fallaba | Nunca hay más de 50 |
| **Media-alta:** muchos experimentos grandes no dejaban exportar los archivos | El proyecto se exporta sin ellos y se dice |
| Exportar sin los experimentos ilegibles no avisaba | Avisa al abrir y al exportar |
| Unas cifras falsas con versión antigua recibían una explicación inocente | Se dice que no se puede saber si eran ciertas |
| Leves: foco, nombres engañosos, frases inexactas y origen en el CSV | Corregidos |

**Segunda auditoría: apta.** Después se corrigieron dos defectos medios: un experimento borrado podía quedar sin recuperar, y al perder los ajustes del navegador se podían mezclar los de dos proyectos. Una tercera revisión las dio por buenas y encontró que unas cifras importadas podían pasar por comprobadas; corregido.

**Sigue así:** los experimentos de una importación deshecha quedan en «De otros proyectos», donde se pueden borrar. Si la página se cierra a mitad de importar, pueden faltar los de ese archivo o verse los del proyecto anterior: hay que importarlo otra vez. Lo segundo ocurre también si el navegador no deja guardar los ajustes. Con dos ventanas, si la primera deshace una importación, la segunda puede exportar los archivos con los experimentos del otro proyecto hasta recargarla.
