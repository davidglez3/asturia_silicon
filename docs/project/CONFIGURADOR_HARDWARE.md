---
title: Modelo de máquina y configurador
fecha: 2026-12-25
tags: [diseño, arquitectura, propuesta]
---

# Modelo de máquina y configurador

**M1a y M1b implementados el 2026-12-25** (sección 14); el resto es propuesta. Decisión: ADR-019, aceptada, en [[DECISIONS]]. Punto de partida: [[CAPACIDADES_SIMULADOR]].

## 1. Idea

Una **máquina** es un documento con valores. Un **catálogo**, escrito en el motor, dice qué parámetros existen y qué efecto tienen. Si el motor no sabe hacer algo, no está en el catálogo y no se puede elegir.

```mermaid
flowchart LR
  CAT[Catálogo y validador en Rust] -- generado --> TS[Tipos y límites en la web]
  DOC[Documento de máquina] --> VAL{Validador}
  CAT --> VAL
  VAL -- avisos --> UI[Configurador]
  VAL -- válida --> ENG[Motor]
  ENG -- configuración aplicada --> SES[Sesión]
  SES --> UI
  SES --> VIEW[Esquema, 3D, paneles]
  SES --> RUN[Registro de ejecución]
```

**Regla central:** la web muestra la configuración que devuelve el motor, no la que pidió.

## 2. Documento de máquina, versión 1

```json
{
  "format": "asturia-silicon-machine",
  "version": 1,
  "id": "5c0b6c1e-…",
  "name": "Pipeline con caché de 2 vías",
  "description": "",
  "processor": { "isa": "rv32i", "model": "pipeline" },
  "memory": { "ramBytes": 65536, "waitStates": 4 },
  "caches": {
    "instruction": { "bytes": 128, "lineBytes": 16, "ways": 1 },
    "data": { "bytes": 128, "lineBytes": 16, "ways": 2 }
  }
}
```

- Una caché ausente vale `null`. Un campo que falta es un error: nada se hereda en silencio.
- El esquema es cerrado: un campo desconocido se rechaza.
- La ISA forma parte de la máquina. Abrir un archivo de otra ISA la cambia, como hoy, pero por el mismo camino validado y con un aviso visible.
- Lo derivado, como el número de conjuntos, no se guarda.
- Velocidad, traza y breakpoints son preferencias, no máquina.

## 3. Catálogo de parámetros

Cada entrada lleva lo que muestra la tabla, más su explicación y la versión del esquema en que aparece (1 en todas). Una prueba exige que no falte ninguno de esos datos.

| Identificador | Tipo, límites y unidad | Inicial | Depende de | Fidelidad | Efecto real |
|---|---|---|---|---|---|
| `processor.isa` | V1, RV32I | V1 | — | Exacta | Instrucciones, registros y flags |
| `processor.model` | multiciclo, pipeline, pipeline sin forwarding | multiciclo | — | Temporal | Ciclos y paradas |
| `memory.ramBytes` | 4.096, 65.536, 1.048.576 bytes | 65.536 | — | Exacta | Direcciones válidas |
| `memory.waitStates` | 0 a 255 ciclos | 0 | — | Temporal | Ciclos de cada acceso a RAM y periféricos |
| `caches.instruction.bytes` | ausente, o potencia de 2 de 16 a 1.024 bytes | ausente | — | Temporal | Fallos y ciclos de Fetch |
| `caches.instruction.lineBytes` | 4, 8, 16, 32, 64 bytes | 16 | caché presente | Temporal | Fallos y ciclos de cada uno |
| `caches.instruction.ways` | 1, 2, 4, 8 vías | 1 | caché presente; línea × vías ≤ tamaño | Temporal | Fallos por conflicto |
| `caches.data.*` | los tres mismos | igual | igual | Temporal | Lo mismo, en las lecturas de Memory |

ISA, modelo, RAM, espera y tener o no caché ya funcionan. **Son nuevos el tamaño, la línea, las vías y elegir cada caché por separado.** El límite de 1.024 bytes es provisional: lo fijará la medición de enviar el contenido a la pantalla.

El forwarding no es un parámetro aparte: en el multiciclo no haría nada, y sería una opción ignorada en silencio.

**Fidelidad**, una por parámetro:
- *Exacta:* resultado y ciclos según la especificación del simulador.
- *Temporal:* resultado exacto; los ciclos siguen un modelo simplificado y escrito.
- *Representación:* solo se dibuja. **Nunca aparece como parámetro**, solo como rótulo de la pieza.

**Propiedades fijas.** Se muestran, pero no se eligen: periféricos conectados, escritura directa sin traer la línea, un solo bus de 32 bits, saltos supuestos «no tomados» y ALU de 1 ciclo. Reemplazo: el menos usado (LRU). Con una sola política implementada no hay nada que elegir.

**Lo que no existe** (núcleos, frecuencia, L2 y L3, predictor, canales, extensiones) no aparece en el configurador. Está en la sección 9.

## 4. Validador

Hay uno solo, en Rust, junto al catálogo. La web lo consulta para avisar mientras se edita, y el motor lo aplica otra vez al crear la máquina. En la web solo queda comprobar la forma del JSON.

Cada aviso lleva parámetro, código, gravedad, explicación y corrección propuesta.

| Gravedad | Impide usarla | Ejemplo |
|---|---|---|
| Error bloqueante | Sí | Línea de 64 bytes en una caché de 32; el programa no cabe en la RAM |
| Advertencia | No | Una caché de una sola línea falla casi siempre |
| Limitación funcional | No | Las escrituras no usan la caché |
| Limitación de rendimiento | No | Sin espera de RAM, la caché puede costar ciclos |
| Simplificación educativa | No | Un acierto siempre tarda 1 ciclo, sea cual sea el tamaño |

**Frontera con WebAssembly.** Los valores viajan como lista numérica en el orden del catálogo, generado desde Rust como ya se hace con el protocolo. Añadir un parámetro no cambia la firma, y no hace falta una biblioteca de JSON en el motor. Una caché ausente viaja como tres ceros; una lista de otra longitud se rechaza. El validador recibe también el tamaño del programa, para poder avisar de que no cabe.

## 5. Guardar, comparar y reproducir

| Operación | Cómo |
|---|---|
| Aplicar | Validar, crear, leer lo aplicado de la máquina creada, no de la petición, y solo entonces mostrar y guardar. Si falla, sigue la máquina anterior y se explica. Resuelve D-07 |
| Guardar en el proyecto | El manifiesto pasa a la versión 2 y lleva la máquina entera. La versión 1 se sigue leyendo; lo que no traiga toma el valor inicial y se avisa |
| Preferencias actuales | Se convierten una vez. Si algo no vale, se dice |
| Exportar e importar | Mismo documento, mismos límites que un proyecto. Nunca ejecuta nada. La máquina se valida **antes** de sustituir los archivos |
| Deshacer | Devuelve los archivos **y** la máquina que había |
| Recuperar tras cerrar | El punto guarda la máquina entera y la versión temporal. Si no coinciden, no se ofrece repetir |
| Duplicar | Otro `id`, mismos valores |
| Comparar máquinas | Diferencias por identificador del catálogo |
| Reproducir | Misma máquina, programa, entradas y versión temporal dan la misma huella. La huella pasa a incluir la geometría y la ISA |

**Versión temporal:** un número que sube cuando el motor cambia cuántos ciclos tarda algo. Sin él, dos resultados de versiones distintas parecerían comparables.

## 6. Eventos

No se añade la máquina a cada evento: encarecería una traza que ya supera su presupuesto. Va una vez por ejecución.

Los de caché (19, 20 y 21) dicen además conjunto y vía; el 21, también si expulsa una línea y cuál: la dirección 0 es válida y no sirve para decir «ninguna». Caben en palabras hoy vacías. El protocolo pasa a la versión 7.

## 7. Primer incremento: caché configurable

**Por qué este.** Es el parámetro con efecto más claro en ciclos y fallos, el motor ya simula cachés de verdad, y obliga a construir el modelo completo de punta a punta.

| Alternativa | Por qué no primero |
|---|---|
| Solo el modelo, con lo que ya existe | No enseña nada nuevo ni prueba que ampliar el catálogo funcione |
| Predicción de saltos | Toca la especulación del pipeline: más riesgo |
| L2 | Necesita antes una caché de geometría variable |
| Varios núcleos | Exige coherencia y arbitraje: otro motor |

Se entrega en dos partes, cada una con su aceptación:

**M1a, motor y modelo**
1. Tamaño, línea y vías para cada caché, con LRU determinista.
2. Catálogo, validador y configuración aplicada.
3. Sesión, proyecto, preferencias, recuperación y deshacer con el documento nuevo. Resuelve D-07, C-3, C-4, C-5 y C-6.
4. La interfaz actual sigue funcionando y muestra bien cualquier valor válido.

**M1b, interfaz**
1. Configurador en el espacio Memoria, con la explicación fija de cada parámetro.
2. Caché dibujada por conjuntos y vías, con la línea que entra y la que sale. Esquema y 3D leen el tamaño real.
3. Un programa de ejemplo en el que dos direcciones chocan con 1 vía y no con 2.
4. Aciertos, fallos y ciclos (medidos); porcentaje de aciertos e IPC (derivados).

**No incluye:** biblioteca de máquinas, comparador, FIFO, aleatorio, escritura diferida ni L2.

**Reglas que se fijan antes de programar:**
- Guardar una línea cuenta como uso, aunque un salto abandone la lectura que la pidió. El acierto final la renueva.
- Una lectura que se abandona antes de completar la línea no cambia nada.
- Si hay una vía vacía se usa la de número más bajo; si no, la menos usada.
- Una escritura actualiza la copia, pero no cuenta como uso.
- La huella incluye el orden de uso, no instantes.
- C-1, si se corrige: se guarda qué línea se está trayendo. Una escritura en ella actualiza la palabra ya recibida; en otra, no hace nada. Sin lo primero se ejecutaría una instrucción antigua.

**Se acepta cuando:**

| Criterio | Prueba |
|---|---|
| Correcta | Aciertos, fallos y líneas iguales a los de un modelo escrito aparte, con programas y geometrías al azar. Ciclos calculados a mano para varias líneas y esperas |
| No altera resultados | Mismos registros y memoria con cualquier geometría, **sin periféricos**. Con interrupciones, solo si el periodo supera a la rutina más lenta |
| Compatible | Con la geometría actual no cambia ningún valor esperado de ciclos, aciertos ni estado, salvo una lista cerrada por C-1. Sí se adaptan constructores, formato y huellas |
| Sin opciones decorativas | Cada parámetro produce un efecto medible en el motor. Desde la interfaz, dos cachés distintas llegan cada una a su sitio |
| Sin rechazos ocultos | Un rechazo conserva máquina y archivos anteriores, se ve y no se guarda |
| Determinista | Repetir da la misma huella con cualquier nivel de traza |
| Eficiente | Con la geometría actual, no más de un 5 % más lenta, midiendo las dos versiones alternadas y publicando el intervalo |
| Segura | Un archivo hostil por cada regla del esquema |
| Accesible | Teclado y axe, en escritorio y móvil |
| Revisada | Revisión independiente de cada parte, sin hallazgos altos |

## 8. Experimentos: solo el contrato

Una ejecución se guarda con la máquina entera, huella del programa, entradas con su instante, versión temporal, motivo de parada y métricas. Se ejecutan de una en una, en un worker aparte, sin traza y con límite de ciclos.

| Métrica | Tipo | Hoy |
|---|---|---|
| Ciclos, instrucciones, aciertos, fallos | Medida | Sí |
| Paradas y descartes | Medida | Solo pipeline |
| IPC, porcentaje de aciertos | Derivada | Con datos actuales |
| Accesos terminados, ciclos de espera | Medida | Faltan contadores |
| Resultado final | Medida | Falta una huella de registros y memoria, sin cachés |
| Coste de simular | Medida en este equipo | No reproducible: se rotula así |

No hay ninguna métrica estimada. Si se añade alguna, por ejemplo segundos a cierta frecuencia, llevará ese rótulo.

## 9. Fases

| Fase | Contenido | Depende de |
|---|---|---|
| M1a | Caché configurable en el motor y modelo de máquina (sección 7) | Aprobación de este diseño |
| M1b | Configurador y visualización | M1a |
| M2 | Biblioteca, plantillas, comparación de máquinas | M1b |
| M3 | Contadores que faltan y experimentos | M1a |
| M4 | FIFO, aleatorio con semilla, escritura diferida | M3 |
| M5 | Mapa de memoria, regiones y periféricos por separado | M2, ADR-021 |
| M6 | Predicción de saltos, multiplicación, latencias | M3 |
| M7 | L2 | M4 |
| Sin fecha | Varios núcleos, canales, frecuencia | ADR propio |

## 10. Interfaz

Va en los espacios actuales, sin otra aplicación:
- **Barra superior:** nombre de la máquina, y sustituye al menú «Máquina».
- **Básico:** plantillas y los parámetros de la sección 3 que cambian más el resultado.
- **Avanzado:** todos, por componente.
- Cada parámetro muestra unidad, efecto, fidelidad y aviso en el sitio donde se edita.
- Nada cambia hasta pulsar «Aplicar», porque reinicia el programa.

## 11. Riesgos

| Riesgo | Respuesta |
|---|---|
| La caché variable frena el motor | Medición en cada paso; límite del 5 % |
| Alterar los ciclos actuales | Las pruebas de hoy no se tocan |
| Catálogo y web se separan | Generado desde Rust; una prueba lo compara |
| Proyectos antiguos ilegibles | Pruebas con archivos reales de la versión 1 |
| Demasiadas opciones en el móvil | Básico primero; avanzado plegado |
| Confundir explicación fija con ADR-017 | Las fijas describen el parámetro; no afirman nada de una ejecución |

## 12. Decisiones pendientes

Resueltas las dos por el usuario el 2026-12-25: aprobadas.

1. **C-1:** corregir el reinicio del relleno cambia los ciclos de programas con caché en el pipeline. Recomendación: corregirlo en M1a, porque con líneas grandes el error crece.
2. Aprobar el primer incremento.

## 13. Revisión independiente del diseño

La hizo un subagente que no participó en el diseño, leyendo el código. Veredicto: **apto con cambios**. Halló 2 problemas altos, 8 medios y 4 bajos. Los 14 están incorporados arriba. Los altos: LRU no decía qué pasa con una línea traída y nunca leída, y la ISA la cambia el archivo abierto.

Queda una sospecha por comprobar en M1a: la secuencia de lecturas del modelo de referencia no debe salir de los eventos del motor, o no sería independiente.

## 14. Resultado del primer incremento

**Cambios respecto al diseño**
- El configurador es un diálogo del botón «Máquina», accesible desde todos los espacios, y no una parte del espacio Memoria: evita tener los controles dos veces y funciona en el móvil.
- La arquitectura se muestra, pero no se elige ahí: la decide el programa abierto.
- El evento de fallo dice el conjunto, no la vía: se elige al completar la línea.

**Compatibilidad.** 600 combinaciones (20 ejemplos, 3 procesadores, 5 esperas, con y sin caché) frente al motor anterior: 598 iguales en ciclos, aciertos, fallos, registros y memoria. Las otras 2 son `rv-05-ordenar` con caché y sin espera, un ciclo más rápido por C-1: 229 → 228 en el pipeline y 290 → 289 sin forwarding.

**Velocidad en WebAssembly**, versiones alternadas, mediana de la diferencia frente al motor anterior (negativo: más rápido). Todas dentro del 5 %.

| Procesador | Sin traza | Traza completa |
|---|---|---|
| Multiciclo | −1,3 % (−1,8 a −0,5) | −0,9 % (−1,7 a 0,4) |
| Multiciclo con caché | +3,2 % (2,6 a 3,9) | +4,3 % (3,8 a 4,7) |
| Pipeline | −3,7 % (−4,3 a −3,5) | −1,9 % (−2,2 a −1,5) |
| Pipeline con caché | +2,7 % (2,2 a 3,0) | +2,6 % (1,7 a 2,9) |

Entre paréntesis, los cuartiles. Una medición anterior del mismo día dio entre −2,5 y +2,9 %: hay un par de puntos de variación entre sesiones, y el caso peor queda cerca del límite. Datos y guion en `docs/audit/datos/cache-configurable.*`.

**Panel de caché.** Con dos cachés de 1.024 bytes y líneas de 4 (512 líneas), a velocidad máxima y con la CPU del navegador frenada 4 veces, la página bajaba a 6 imágenes por segundo. Ahora, con más de 64 líneas y en marcha rápida, el panel se redibuja cada medio segundo: 20 imágenes por segundo, frente a 25 con las cachés iniciales y 37 sin ellas. Son medidas en un solo ordenador, no en un móvil real.

**Revisión independiente.** Un subagente que no participó en el desarrollo. Motor: sin fallos en 19.958 programas al azar propios. Web: 1 hallazgo alto, 2 medios y 5 bajos, los ocho corregidos.
- **Alto:** si el simulador fallaba justo al cambiar de arquitectura, el programa nuevo podía guardarse encima del de la otra. Con prueba.
- **Medios:** un proyecto válido se rechazaba por el tamaño del programa que había antes; el aviso de arquitectura podía ser falso. Con prueba.
- También vio que ninguna prueba exigía el orden de uso en la huella. Añadida, y comprobado que falla si se quita.
- Las correcciones no han tenido una segunda revisión independiente.

**Sin probar:** móviles reales, Firefox, Safari y lectores de pantalla.

## 15. Segunda revisión independiente

Dos revisores nuevos, sobre `e5b3ccd`, sin participar en el desarrollo.

**Motor: ningún fallo de resultado, ciclos, reemplazo ni contadores.**
- Modelo escrito aparte (RV32I, caché LRU y pipeline ciclo a ciclo): 10.800 ejecuciones, 13,9 millones de ciclos y 714.812 expulsiones, **0 diferencias**. Cubre las 106 geometrías de cada caché.
- Cinco casos calculados a mano antes de ejecutar: 48, 27, 42, 18 y 30 ciclos, todos iguales.
- 68.694 máquinas (todas las combinaciones de geometría, procesador y arquitectura): misma huella con cualquier traza y forma de avanzar. Ninguna opción aceptada se ignora.
- C-1 correcta en los tres casos: otra línea, palabra ya recibida y palabra aún no recibida.
- Dos textos eran inexactos y se han corregido: el recuento en el pipeline incluye instrucciones descartadas, y un bucle que cabe puede fallar más de una vuelta.
- De 18 errores introducidos a propósito, 4 no los detectaba ninguna prueba. Ahora sí, los 4.

**Web: las ocho correcciones funcionan, pero había pérdidas de trabajo anteriores a ellas.** Corregidas, con prueba:

| Hallazgo | Ahora |
|---|---|
| Editar un ejemplo o abrir un archivo borraba el programa propio | Va a «Programas anteriores» y se conserva al cerrar. Hasta veinte propios y, aparte, diez ejemplos con cambios |
| Solo se podía deshacer un paso | Deshacer y rehacer hasta 100 pasos o 64 MiB, mientras no se recargue. Avisa al olvidar los más antiguos |
| Importar 900 archivos bloqueaba el proyecto 65,7 s | La prueba completa tarda 3,5 s |
| Se perdía lo escrito durante una importación | Vuelve al deshacer |
| Almacenamiento lleno, sin aviso | Avisa y conserva el texto mientras la página siga abierta |
| Una máquina guardada por una versión más nueva se sobrescribía | Se conserva hasta elegir otra |
| Se aceptaban proyectos que luego no se podían exportar | Límites iguales al editar, exportar e importar, y un proyecto que ya los pasa se puede seguir guardando y reduciendo |
| Un archivo que no se podía guardar impedía guardar los demás | Se guardan los demás |
| El foco quedaba bajo el pie del diálogo, o se perdía | Corregido a 320, 390 y 844 px |
| Deshacer se bloqueaba si algo ocupaba ya el nombre | Lo que vuelve toma otro nombre, y se dice |
| Deshacer se llevaba lo escrito después | Queda al lado como «(más reciente)», y se dice |

**Las primeras correcciones no se aceptaron.** El mismo revisor web las comprobó y rechazó: editar seis ejemplos aún expulsaba el programa propio, había dos avisos falsos y siete correcciones sin prueba. Se rehicieron. Una tercera revisión no halló fallos graves, pero sí otra pérdida: deshacer se llevaba lo escrito después de la acción. También se corrigió. En sus 200 secuencias aleatorias se perdían 39 textos del usuario; ahora, ninguno. Cada corrección de las dos últimas rondas se deshizo en una copia y alguna prueba lo detecta.

**Auditoría previa a publicar.** Otro revisor, sin participación en el desarrollo, revisó las correcciones en cinco rondas. Rechazó las dos primeras, señaló un residuo muy improbable en las dos siguientes y aceptó la quinta, sin pérdidas conocidas. Sus hallazgos, salvo los marcados como nuevos, ya estaban en `e5b3ccd`:

| Hallazgo | Ahora |
|---|---|
| **Grave:** tras sustituir o deshacer, el editor de un texto quedaba en blanco y una tecla borraba el archivo | El editor nunca cambia antes de conocer el texto, y sin texto conocido es de solo lectura |
| Crear un archivo podía vaciar otro que la lista no mostraba, si había fallado una lectura | Crear nunca sobrescribe: se comprueba al escribir |
| Se perdía lo tecleado al cerrar una pestaña | Se guarda |
| Nuevo: lo tecleado al deshacer solo quedaba en «Rehacer», que la siguiente acción vacía | Pasa a ser otro archivo |
| Nuevo: con el almacenamiento lleno y dos ventanas se perdía un programa de la otra | Se unen las dos listas |
| Exportar daba una versión antigua si no se había podido guardar | Exporta lo último y avisa |
| Nuevo: un nombre admitido antes impedía deshacer | Se conserva |

También se añadieron pruebas a las correcciones de la primera revisión que no tenían.

**Abierto:** la copia para deshacer no sobrevive a una recarga (3b en [[PLAN_INTEGRACION]]); Escape cierra el diálogo sin guardar el borrador; con el texto del navegador ampliado al 200 %, el diálogo se desplaza en horizontal.
