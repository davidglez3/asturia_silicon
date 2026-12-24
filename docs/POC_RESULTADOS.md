# Resultados de las pruebas de concepto

Ejecutadas el 2026-12-24 en `poc/`, aisladas de la aplicación. Lo que figura como comprobado lo ha repetido la sesión principal, no solo el agente que lo construyó.

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

## Linux en v86 (`poc/v86`)

**Resultado: arranca.** `uname -a` responde `Linux asturia 7.3.9-0-virt … i686 Linux`.

| Requisito | Resultado | Certeza |
|---|---|---|
| Arranque real de Linux | Núcleo y herramientas de Alpine 3.25.1, sin modificar | Confirmado mediante prueba |
| Entrada y salida, órdenes | `uname`, aritmética, bucles, Ctrl+C | Confirmado mediante prueba |
| Crear y leer archivos | Sí; viven en la RAM de la máquina | Confirmado mediante prueba |
| Reinicio | Arranque en frío; los archivos se pierden, como debe ser | Confirmado mediante prueba |
| Pausa, guardar y restaurar | Sí; el estado solo vive en la pestaña | Confirmado mediante prueba |
| Consola dentro de la interfaz | En la página de la prueba. **No está en la aplicación** | Confirmado mediante prueba |
| Carga diferida | Nada de la máquina se descarga antes de «Encender» | Confirmado mediante prueba |
| Sin conexión | Arranca con el servidor apagado, tras haberla encendido una vez | Confirmado mediante prueba |
| Sin red | Sin tarjeta de red; la página bloquea otros orígenes | Confirmado mediante prueba |

| Navegador | Resultado |
|---|---|
| Chrome 158 | 4 de 4 pruebas |
| Firefox 162 | 3 pruebas superadas. La cuarta, sin espacio para guardar, se omite: Firefox no deja provocarlo desde la prueba |
| Edge | **Sin probar:** no está instalado en este equipo. Comparte motor con Chrome, así que se espera que funcione: Inferencia técnica |
| Safari y móviles | Sin probar |

Tiempos, memoria y peso: [[BASELINE_RENDIMIENTO]]. Licencias: `poc/v86/LICENCIAS.md` y [[LICENCIAS]].

### Límites

- **Solo x86 de 32 bits y un procesador.** Confirmado mediante fuente (README de v86).
- Con 64 MiB no arranca; el mínimo ofrecido es 128. Confirmado mediante prueba.
- La terminal no sitúa el cursor: `vi` y `top` no se ven bien. Prevista xterm.js.
- Sin pantalla gráfica ni disco persistente.
- El servidor debe enviar la política de seguridad; en Vercel habrá que configurarla.
- Sin paso a paso ni puntos de interrupción en la API pública: **no sirve para enseñar el interior de la CPU**.

### Windows y otros sistemas

| Sistema | Situación |
|---|---|
| Windows 10 de 64 bits, Windows 11 | Imposible: v86 no emula x86-64. Confirmado mediante fuente |
| Windows antiguos de 32 bits | El README de v86 cita varios. **No probados aquí**, y no se pueden distribuir: son propietarios. Como mucho, el usuario cargaría su propia copia legal |
| FreeDOS, ReactOS | El README de v86 los cita. No probados: Pendiente de investigación |
| Linux de 64 bits | Imposible con v86 |
| Linux en RISC-V | Exige otro emulador, por ejemplo mini-rv32ima. Pendiente de investigación |

### Distribución

Hoy no se distribuye ninguna imagen: están fuera de git. Publicarla obliga a ofrecer las fuentes exactas del núcleo, de BusyBox y del firmware. La vía prevista es una imagen propia hecha con Buildroot, y requiere autorización expresa.

### Emular, virtualizar y simular

La máquina de esta prueba **emula**: un programa imita un PC. No **virtualiza**, porque el procesador real no ejecuta al invitado directamente. Y no es la **simulación educativa** de AsturIA, que recorre un computador microfase a microfase. Las tres se definen en [[ARQUITECTURA_INTEGRAL]].

## Editor y archivos (`poc/editor`)

| Requisito | Resultado | Certeza |
|---|---|---|
| Varios archivos, árbol y pestañas | Sí, con deshacer independiente | Confirmado mediante prueba |
| Crear, renombrar y borrar | Sí, también carpetas | Confirmado mediante prueba |
| Guardar y recuperar tras recargar | IndexedDB, con guardado automático opcional | Confirmado mediante prueba |
| Resaltado de RISC-V, C y Rust | Sí; C y Rust se descargan la primera vez que se abren | Confirmado mediante prueba |
| Exportar e importar | `.astur-silicon`, con límites contra archivos hostiles | Confirmado mediante prueba |
| Terminal y compilación | Contrato `Toolchain` definido. **No hay ninguna implementación: C y Rust no se compilan** | Pendiente de investigación |

33 pruebas unitarias; 12 de navegador, superadas en Chrome 158 y en Firefox 162.

### CodeMirror 6 frente a Monaco

`npm run bench`: nueve cargas por caso, Chrome 158, última pasada; salida en `docs/audit/datos/editor-bench.txt`.

| | CodeMirror 6 | Monaco mínimo | Monaco completo |
|---|---|---|---|
| Descarga, KB con gzip | **110,3** | 813 | 1.140,3 |
| Listo para escribir, ms, mediana | **70** | 299 | 320 |
| Ídem con CPU y red limitadas, ms | **417** | 1.724 | 2.007 |
| Gramáticas de C y Rust | Unos 130 KB más, solo al abrirlas | No incluidas | Incluidas |

| Criterio | CodeMirror 6 | Monaco | Certeza |
|---|---|---|---|
| Accesibilidad | Tabulador sale del editor; todo por teclado | Tabulador atrapado hasta pulsar Ctrl+M | Confirmado mediante prueba. Sin lector de pantalla en ambos |
| Extensibilidad | Todo son extensiones pequeñas; gramática propia en unas 50 líneas | API amplia y más cerrada; lenguajes con Monarch o TextMate aparte | Confirmado mediante fuente; en CodeMirror, también mediante prueba |
| Mantenimiento | Activo, en servidor propio desde 2026; sobre todo de un autor | Activo, de Microsoft; ligado a VS Code | Confirmado mediante fuente |
| Seguridad | Sin avisos de `npm audit` | Aviso alto en `dompurify` con 0.58.0 | Confirmado mediante prueba |
| Móvil | Compatible | Su README dice que no | Confirmado mediante fuente |
| Desarrollo | Hay que componer cada función | Autocompletado, minimapa y formato de serie | Juicio propio |

**Decisión: CodeMirror 6.** Monaco gana en funciones listas para usar, pero ninguna compensa siete veces más descarga y perder el móvil.

### Límites

- Dos pestañas sobre el mismo proyecto: gana la última que guarda.
- Cerrar de golpe puede perder lo último, según el retardo de guardado.
- La descompresión ocurre en el hilo principal.
- Sin historial de versiones ni navegación con flechas en el árbol.
- El importador necesita una revisión de seguridad propia antes de integrarse.

## Ordenador completo en 3D (`poc/graphics`)

Torre con la placa de la aplicación, disipador, gráfica, fuente, ventiladores y SSD. Todo es **Representación ilustrativa**: solo la placa procede de la aplicación y aquí no muestra datos. 728.322 triángulos. Una prueba de navegador, superada en Chrome.

Sirvió para proponer la geometría por código (ADR-015, que el usuario cambió después a una **arquitectura híbrida**: la comparación usó la misma geometría en los dos formatos, así que midió peso y no fidelidad) y para descubrir un fallo que también afectaba a la aplicación: a distancia, el laminado asomaba bajo la máscara de la placa.
