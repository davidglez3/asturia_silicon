# Licencias

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

Consulta del 2026-12-24. Es una lectura técnica, no asesoramiento jurídico. El proyecto se publica con licencia MIT. Fuentes y fichas: [[COMPARATIVA_PROYECTOS]].

## Regla

| Licencia | ¿Se puede incorporar? | Condición |
|---|---|---|
| MIT, BSD, ISC, Apache-2.0, CC0 | Sí | Conservar el aviso; en Apache-2.0, también `NOTICE` |
| MPL-2.0 | Solo como herramienta | Hoy `@axe-core/playwright` y `lightningcss` (a través de Vite). No se distribuyen |
| LGPL | Solo como archivo aparte y sustituible | Publicar licencia y fuentes. Casos: firmware SeaBIOS y, solo como herramienta en `poc/graphics`, `sharp-libvips` (LGPL-3.0) |
| GPL | Nunca dentro del código | Solo como obra separada (imagen de Linux) con sus fuentes completas |
| AGPL | No | Ni enlazar ni copiar (BoardUI de midub) |
| CC-BY-SA, CC-BY | Caso por caso | Atribución visible; con SA, la pieza derivada queda bajo SA |
| NC, ND, «uso personal», editorial, sin licencia | No | Incompatibles con un repositorio público MIT |

Una licencia de modelo no concede derechos de marca: ninguna pieza lleva nombres ni logotipos comerciales.

## Lo que ya se distribuye

| Componente | Licencia |
|---|---|
| React, React DOM, Three.js, CodeMirror, Lezer | MIT |
| `wasm-bindgen` y sus dependencias | MIT o Apache-2.0 |
| Modelos, texturas e icono | Propios, generados por código |

**Pendiente:** la compilación no incluye un archivo con los avisos de las dependencias. Hay que añadirlo antes de publicar (bloque H). Las dependencias transitivas de npm no se han revisado una a una.

## Lo que se propone añadir

| Componente | Licencia | Obligación | Estado |
|---|---|---|---|
| `fflate` | MIT | Aviso | En la aplicación |
| `@codemirror/autocomplete`, `@codemirror/search` | MIT | Aviso | En la aplicación |
| `fake-indexeddb` | Apache-2.0 | No se distribuye | Solo pruebas |
| `@codemirror/lang-cpp`, `@codemirror/lang-rust`, `@lezer/cpp`, `@lezer/rust` | MIT (archivo `LICENSE` de cada paquete) | Aviso | En la aplicación, se descargan al abrir C o Rust |
| xterm.js | MIT | Aviso | Sin probar; prevista en el bloque F |
| v86 | BSD-2; incluye SoftFloat, zstd y partes de QEMU con sus licencias | Avisos de todas | Probado en `poc/v86`. La licencia de su copia de zstd debe confirmarse antes de publicar |
| `seabios.bin`, `vgabios.bin` (SeaBIOS 1.16.2) | LGPL-3.0 | Texto de la licencia, fuentes exactas con su configuración y posibilidad de sustituirlos | Solo local; sin distribuir |
| `bochs-bios.bin`, `bochs-vgabios.bin` | Sin comprobar | — | **No distribuir ni usar** |
| Núcleo Linux y BusyBox | GPL-2.0 | Fuentes completas de las versiones exactas, parches, `.config` y scripts, desde el mismo lugar que la imagen | Solo local; sin distribuir |
| Alpine Linux | Una por paquete | Igual, paquete a paquete | Solo local; sin distribuir |

`poc/v86/images/` está excluido de git: ni las imágenes ni el firmware entran en el repositorio.

## Antes de publicar una imagen de sistema

1. Generarla con Buildroot, con versiones fijas.
2. Ejecutar `make legal-info` y revisar sus avisos: su manual advierte de que no lo recoge todo.
3. Publicar junto a la imagen las fuentes, los parches, las configuraciones y los textos de licencia.
4. Hacer lo mismo con el firmware.
5. Pedir autorización expresa al usuario.

## Herramientas que no se distribuyen

Firefox (MPL-2.0) se descarga con Playwright en `poc/v86/.browsers/`, fuera de git, solo para probar. Monaco (MIT) es dependencia de desarrollo del banco de `poc/editor`.

## Excluido

- **CheerpX (WebVM):** motor propietario; alojarlo exige licencia.
- **Surfer (EUPL-1.2) y GTKWave (GPL-2.0):** solo como programas externos.
- **Windows y firmware de fabricantes:** software propietario. Que otros proyectos lo muestren en sus demos no nos da permiso. Como mucho, el usuario podrá cargar una imagen propia desde su equipo.
- **Imagen Linux de demostración de v86:** no se ha comprobado que se publiquen sus fuentes exactas.
- **Modelos de fabricantes y Sketchfab:** condiciones variables o sin comprobar.
- **KiCad:** CC-BY-SA 4.0. Su excepción cubre diseños electrónicos, no una biblioteca de modelos para un simulador; usar sus modelos obligaría a tratarlos como CC-BY-SA.
