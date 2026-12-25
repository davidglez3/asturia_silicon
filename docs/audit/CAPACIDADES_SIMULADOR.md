---
title: Mapa de capacidades reales
fecha: 2026-12-25
tags: [auditoria, motor]
---

# Mapa de capacidades reales

Sobre el commit `f5e8f66`. Lo levantó un subagente leyendo el código; las afirmaciones sobre la caché y la configuración se han vuelto a comprobar. Sirve de base a [[CONFIGURADOR_HARDWARE]].

**Clases:** **E** ejecutado por el motor · **P** parcial · **D** derivado de datos del motor · **V** solo visual · **N** no existe.

## Procesador

| Elemento | Clase | Detalle |
|---|---|---|
| Multiciclo, 5 etapas de 3 microfases | E | |
| Pipeline de 5 etapas, con y sin forwarding | E | Paradas por dato, memoria y bus, y descartes |
| Saltos | P | Se resuelven en Execute; siempre supone «no se toma» |
| Unidades funcionales | P | Una ALU de 1 ciclo |
| Monociclo, varios núcleos, frecuencia | N | «Velocidad» solo es el ritmo de la animación |
| ISA V1 | E | Sin pila, llamadas, accesos de 8 y 16 bits ni multiplicación |
| RV32I y `mret` | E | Sin extensiones, CSR ni privilegios |
| `ECALL`, `EBREAK` | P | Detienen la máquina |
| `FENCE` | P | No hace nada; con un solo procesador basta |
| Registros | E | 8 o 32, de 32 bits. Flags solo en V1 |

## Memoria y bus

| Elemento | Clase | Detalle |
|---|---|---|
| RAM | E | El motor admite hasta 1 MiB; la web ofrece tres tamaños |
| Espera | E | De 0 a 255 ciclos, común a RAM y periféricos |
| Mapa de memoria | P | Fijo |
| Regiones, permisos, ROM, memoria dispersa | N | |
| Módulos y canales de RAM | V | Dos módulos dibujados. Su actividad es real, su número no |
| Bus | E | 32 bits, uno, sin ráfagas. Memory tiene prioridad sobre Fetch |
| Caché de instrucciones y de datos | E | Cada una: 8 líneas de 16 bytes, directa, escritura directa sin traer la línea |
| Geometría configurable, vías, reemplazo, L2, L3 | N | |

## Periféricos y eventos

| Elemento | Clase | Detalle |
|---|---|---|
| Consola, temporizador, pantalla, interrupciones | E | Se conectan todos o ninguno; la web los conecta siempre |
| DMA, GPIO, almacenamiento, red | N | |
| Eventos | E | Ninguno dice de qué máquina o ejecución es. Los de caché solo llevan la dirección |

## Métricas

| Métrica | Clase | Detalle |
|---|---|---|
| Ciclos, instrucciones, aciertos y fallos | E | Medidas |
| Paradas y descartes | E | Solo en el pipeline. Dos causas pueden coincidir en un ciclo: no se deben sumar |
| CPI | D | Solo en la vista de etapas |
| IPC | N | Se puede derivar |
| Accesos terminados, latencia acumulada, ocupación del bus | N | Hoy solo se cuentan peticiones, que se repiten |
| Fallos obligatorios, de capacidad y de conflicto | N | Exigen estado adicional |

## Solo visual
Reguladores, chipset, PCIe, M.2, SATA, USB, batería y ventiladores están marcados como decorativos. El interior del chip es una ilustración sin datos.

## Hallazgos

**Resueltos el 2026-12-25** con [[CONFIGURADOR_HARDWARE]]: C-1 a C-6 y C-8. La caché ya es configurable en tamaño, línea y vías, con reemplazo LRU. Sigue abierto C-7.

| # | Gravedad | Hallazgo |
|---|---|---|
| C-1 | Media | **Cualquier escritura en la RAM reinicia el relleno de una línea en curso**, aunque sea de otra (`cache.rs`, `update`). El resultado es correcto, pero en el pipeline los fallos cuestan de más. `HARDWARE.md` no lo decía |
| C-2 | Media | D-07 confirmado: si el motor rechaza una configuración, la web la muestra y la guarda igual, y borra el error. Hoy ningún control lo provoca; con más opciones sería alcanzable |
| C-3 | Media | La web no puede comprobar la configuración aplicada: el motor no la devuelve |
| C-4 | Media | El tamaño de la caché está escrito a mano en la web y no se comprueba. Otro tamaño se leería mal, sin aviso |
| C-5 | Media | **Alcanzable hoy.** Un proyecto con espera 3 es válido, pero el menú no tiene esa opción y muestra «0 ciclos». Comprobado en la web publicada: el ejemplo 1 tarda 27 ciclos en lugar de 15 |
| C-6 | Baja | Un proyecto con configuración incompleta hereda la actual sin decirlo |
| C-7 | Baja | Los dos módulos de RAM no están rotulados como representación |
| C-8 | Baja | La huella del estado no incluye la geometría ni la ISA: no identifica por sí sola una ejecución |
