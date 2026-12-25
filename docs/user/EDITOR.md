# Editor y proyectos

Abre **Archivos del proyecto**, en el panel «Programa».

| Quiero | Hago |
|---|---|
| Crear un programa | «Archivo nuevo», con un nombre acabado en `.asm` (AsturIA v1) o en `.s` (RISC-V) |
| Meterlo en una carpeta | Crea la carpeta y escribe `carpeta/nombre.asm` |
| Ejecutarlo | Ábrelo y pulsa «Ejecutar». Abrir un archivo solo lo carga |
| Volver a los ejemplos | Pestaña «Programa suelto» |
| Buscar en un archivo, o en todos | `Ctrl + F`, o «Buscar en el proyecto» |
| Ir a una etiqueta | `F12` sobre su nombre |
| Ver sugerencias | `Ctrl + Espacio`; `Tab` acepta |
| Encontrar errores en todos los programas | «Problemas del proyecto» |
| Llevármelo a otro ordenador | «Exportar» y, allí, «Importar» |

- **Se guarda solo** en este navegador, un momento después de escribir. Borrar los datos del navegador lo borra: exporta lo importante.
- **Importar sustituye** el proyecto actual. Puedes deshacerlo hasta que recargues la página.
- **Deshacer** un borrado, una sustitución o una importación solo revierte lo que esa acción cambió. Lo que escribiste después se queda: si era en el mismo archivo, al lado, como «(más reciente)», y «Rehacer» repite lo deshecho. Hasta 100 pasos; si las copias pasan de 64 MiB, avisa y olvida las más antiguas.
- **Programas anteriores:** si editas un ejemplo o abres un archivo teniendo un programa propio, el tuyo pasa a esa lista. Se conserva al cerrar la página. Guarda los veinte últimos propios y, aparte, los diez últimos ejemplos con cambios.
- **Nada importado se ejecuta** hasta que pulses «Ejecutar».
- Si abres dos ventanas, solo la primera puede escribir.
- C y Rust se pueden editar, pero **aquí no hay compilador** para ellos.
