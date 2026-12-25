---
title: Revisión del contrato de eventos v2
fecha: 2026-12-25
tags: [auditoria, eventos]
---

# Revisión del contrato de eventos v2

Contrato: [[EVENTS]].

**Independencia.** La hizo el mismo autor del contrato, así que no equivale a la de otra persona. Lo independiente es el método: `crates/silicon-core/tests/events_review.rs` no usa nada de las comprobaciones anteriores. Compara cada evento con lo que el motor hace por otro camino: líneas del bus, etapas, contadores y estados.

**Alcance.** 400 programas aleatorios con interrupciones, periféricos, código que se modifica, fallos y texto tecleado, en V1 y RV32I, en tres procesadores, con y sin caché. Unos 2 millones de eventos, microfase a microfase.

## Defectos encontrados y corregidos

| # | Gravedad | Defecto | Corrección |
|---|---|---|---|
| 1 | Alta | `Flushed` decía que las descartadas son consecutivas. Con una interrupción justo después de un salto no lo son: acusaba a una ya descartada y callaba otra | Un evento por cada grupo seguido |
| 2 | Media | `Flushed` y `PcWritten` tras un salto daban la etapa de la descartada, no la de la instrucción que lo causa | Etapa de la causante. Cambian dos líneas de `tests/pipeline.rs`, que fijaban el valor equivocado |
| 3 | Media | Un carácter tecleado podía no dejar evento, o perderse sin decirlo. Es la única entrada externa: sin él no se puede repetir una ejecución a partir de sus eventos | Evento 29. El protocolo pasa a la versión 6 |
| 4 | Baja | Apagar y encender la traza sin ejecutar nada dejaba un hueco falso, y los totales incompletos se mostraban como completos | Solo hay hueco si faltó algo; la interfaz avisa |

## Resultado por aspecto

| Aspecto | Resultado |
|---|---|
| Fidelidad | Correcta tras corregir 1 y 2. Toda petición y todo dato del bus tienen su evento, y al revés |
| Determinismo | Correcto. Mismos eventos con cualquier nivel; el orden y el tiempo nunca retroceden |
| Procedencia | Origen de los operandos, comprobado antes con un intérprete independiente. Aquí se añade que la instrucción estaba en la etapa que se dice |
| Pérdida de eventos | Correcta tras corregir 3 y 4. Quedan sin evento las omisiones de la lista siguiente |
| Estado con y sin traza | Idéntico en cada microfase, cambiando de nivel al azar |
| Reversibilidad | **Parcial.** Registros, flags, PC y memoria vuelven a cada estado anterior. Periféricos, cachés y bus, no |
| Coste | Las correcciones no se notan (±1,2 %, `datos/eventos-revision.txt`). `full` **sigue sin cumplir** el objetivo del 10 % |
| Visualización | Por lectura y con las pruebas existentes. Un límite: en el pipeline, el cable ALU → flags |
| Casos límite | Interrupciones tras saltos, fallos, código modificado y consola llena. No se ha probado la vuelta del contador de 32 bits |

## Omisiones que quedan
- El valor anterior de los periféricos y el contenido de las cachés.
- La actualización de las cachés al escribir en memoria.
- El carácter que se pierde al escribir en una consola ocupada.
- El fin de una instrucción en el pipeline.

La primera condiciona la depuración reversible: solo con eventos no se puede retroceder toda la máquina. Hace falta combinar copias del estado con repetición.

## Comprobación de las pruebas
Once errores introducidos a propósito en copias del motor: once detectados. Un duodécimo caso, sin cambio real, pasó, como debía.

## Recomendación
Apto para que otros módulos lo lean. **La aceptación es del usuario**, que debe decidir también si admite el coste de `full` o fija otro presupuesto.
