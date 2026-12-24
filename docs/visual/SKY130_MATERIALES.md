# Materiales de SKY130: qué está verificado

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

Consulta del 2026-12-24. Todos los documentos se han descargado y leído; ninguna fila procede de un resumen de buscador.

## Fuentes

| Clave | Documento | Autor u organismo | Parte consultada |
|---|---|---|---|
| E | [Introduction to the SkyWater PDK](https://isn.ucsd.edu/courses/beng207/lectures/Tim_Edwards_2021_slides.pdf), 8 de octubre de 2021 | Tim Edwards, efabless / Open Circuit Design; alojado por la UC San Diego | Diapositivas 46, 47, 50 y 55 |
| M | [metal_stack.svg](https://github.com/google/skywater-pdk/blob/main/docs/_static/metal_stack.svg) del PDK | Google y SkyWater | Figura completa: alturas y aislantes; avisa de que no está a escala |
| W | [Mixed-Signal CMOS](https://www.skywatertechnology.com/technology/mixed-signal-cmos/) | SkyWater, el fabricante | Tabla que compara RH90, S90 y S130 |
| L | [Layers Reference](https://skywater-pdk.readthedocs.io/en/main/rules/layers.html) del PDK | Google y SkyWater | Tabla de capas: `licon1`, `li1`, `mcon`, `areaid.cup` |

## Material de cada capa

| Capa | Material | Fuente | Alcance |
|---|---|---|---|
| `met1` a `met5` | Aluminio | W, «Metal and Composition», S130: «5: Al»; E, diapositiva 46: «5 layers of aluminum metal» | Las cinco capas de metal. No dice la aleación ni las capas de barrera |
| `li1`, conexión local | Nitruro de titanio (TiN) | E, diapositiva 47: «Titanium Nitride (TiN) aka "Local interconnect"» | Solo la conexión local: no es aluminio |
| Capa de redistribución (RDL) | Cobre | E, diapositiva 55: «RDL (copper)» | Opcional, por encima de `met5` |
| Pilares sobre los contactos externos | Cobre | L, `areaid.cup` | Encapsulado, no cableado del chip |
| `licon`, `mcon`, `via1` a `via4` | **Sin verificar** | E y M las dibujan sin nombrar el material | El wolframio es lo habitual en procesos de aluminio de esa época, pero ninguna fuente oficial consultada lo confirma para SKY130 |
| Puerta | Polisilicio, sin siliciuro | W, fila «Gate»: «Poly» en S130, frente a «Co-silicide Poly» en RH90 y «W-clad Poly» en S90 | Fuente y drenador no figuran en esa tabla: que tampoco lleven siliciuro es una Inferencia técnica |

El texto del PDK no nombra el aluminio, pero sí lo hace el fabricante en W. Las dos fuentes, independientes, coinciden: Confirmado mediante fuente.

## Qué se ha hecho en la aplicación

- El metal del corte del MOSFET se llama «aluminio» porque representa `met1`.
- El MOSFET no dibuja siliciuro.
- La muestra de capas usa un gris distinto para la conexión local, que no es del mismo material que los metales.
- El rótulo del contacto dice «wolframio, habitual» y la nota aclara que no está confirmado para SKY130.
