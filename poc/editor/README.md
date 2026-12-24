# Prueba de concepto: editor y sistema de archivos

Aislada: tiene su propio `package.json` y no toca `apps/` ni `crates/`. Fecha de las medidas: 24-12-2026.

## Ejecutar

```bash
npm ci
npm run dev        # http://localhost:4702
npm run typecheck
npm test           # Vitest (Node; IndexedDB simulado con fake-indexeddb)
npm run e2e        # compila y prueba con Chrome y Firefox (puerto 4700; Firefox, como en poc/v86)
npm run bench      # compara CodeMirror y Monaco (puerto 4701)
```

## Qué contiene

| Archivo | Contenido |
| --- | --- |
| `src/vfs.ts` | Interfaz `VirtualFileSystem` y reglas comunes |
| `src/vfs-memory.ts`, `src/vfs-idb.ts` | Almacenamiento en memoria y en IndexedDB |
| `src/vfs-contract.ts` | Batería única, ejecutada en Vitest y en Chrome (`contract.html`) |
| `src/project-zip.ts` | Exportación e importación `.astur-silicon` |
| `src/paths.ts` | Validación de rutas |
| `src/asm.ts` | Diagnósticos **de ejemplo** (no es el ensamblador del simulador) |
| `src/languages.ts` | RISC-V, C y Rust; los dos últimos se cargan al abrirlos |
| `src/toolchain.ts` | Contrato para terminal y compilación, sin implementaciones |
| `src/editor.ts`, `src/main.ts` | Editor CodeMirror, árbol, pestañas, búsqueda |
| `bench/` | Comparación de editores |

## Formato `.astur-silicon` (versión 1)

ZIP con `manifest.json` (`format`, `version`, `name`, `architecture`, `dependencies`, `configuration`,
`resources`, `metadata`, `directories`, `files` con tamaño y SHA-256) y el contenido en `files/`.

Se rechaza: `..`, `.`, rutas absolutas o con `\`, nombres reservados de Windows, duplicados (sin
distinguir mayúsculas), más de 10 MiB comprimidos, 5 MiB por archivo, 20 MiB en total o 1000
entradas, expansión mayor de 100:1 (a partir de 1 MiB), versiones desconocidas, contenido que no
coincide con el manifiesto y archivos no declarados. Los límites se aplican sobre los bytes
realmente descomprimidos, no sobre los declarados. La importación sustituye el proyecto en una sola
transacción: si falla, no cambia nada. El SHA-256 detecta daños, no autentica el origen.

## Editor: medidas

`npm run bench`, Chrome 158.0.8127.108, compilación de producción servida en local con gzip, 9 cargas
en contexto nuevo por variante y modo, intercaladas. «Listo» = editor con foco y dos fotogramas
pintados, desde el inicio de la navegación. «Limitado» = CPU 4x, 10 Mbps y 40 ms (emulado por CDP).

| | CodeMirror 6 | Monaco mínimo | Monaco completo (`import 'monaco-editor'`) |
| --- | --- | --- | --- |
| Descargado al cargar (gzip nivel 9) | **110,3 kB** | 813 kB | 1140,3 kB |
| Listo, sin límite: mediana (mín.-máx.) ms | **70** (66-300) | 299 (295-305) | 320 (305-327) |
| Listo, limitado: mediana (mín.-máx.) ms | **417** (409-425) | 1724 (1707-1742) | 2007 (1990-2018) |
| Escribir, Ctrl+Z, Ctrl+F, Esc, F8 | sí | sí | sí |
| Tab sale del editor | sí, por defecto | solo tras Ctrl+M | solo tras Ctrl+M |

«Monaco mínimo» es la API con búsqueda, marcadores, hover y modo de foco por tabulador. «kB» = 1024 bytes.
La compilación de las tres páginas emite 103 archivos (3508 kB gzip), casi todos de Monaco completo.

**Decisión: CodeMirror 6.** Unas 7 veces menos descarga, 4 veces antes editable, no atrapa el
tabulador y la aplicación ya lo usa. Monaco declara no admitir navegadores móviles (su README) y su
0.58.0 arrastra un aviso de `npm audit` en `dompurify` (aquí solo es dependencia del banco de pruebas).

## Almacenamiento

**IndexedDB.** Transacciones atómicas (renombrar o importar no puede quedar a medias), disponible en
el hilo principal y en workers. OPFS se descarta por ahora: habría que implementar la atomicidad a mano
y su escritura desde el hilo principal (`createWritable`) es Baseline solo desde septiembre de 2025.

## Dependencias

| Paquete | Uso | Licencia |
| --- | --- | --- |
| `@codemirror/{state,view,commands,search,lint,language}` | Editor | MIT |
| `@codemirror/lang-cpp`, `@codemirror/lang-rust` | Gramáticas | MIT |
| `fflate` | ZIP y descompresión por fragmentos, sin dependencias | MIT |
| `vite`, `vitest` | Compilar y probar (como la aplicación) | MIT |
| `typescript`, `@playwright/test` | Tipos y navegador | Apache-2.0 |
| `fake-indexeddb` | IndexedDB en Node | Apache-2.0 |
| `@types/node` | Tipos | MIT |
| `monaco-editor` | Solo comparación | MIT |

## Límites

- Probado en Chrome y Firefox de escritorio en Windows. Ni Safari, ni móvil, ni lector de pantalla.
- Dos pestañas del navegador sobre el mismo proyecto no se coordinan: gana la última escritura.
- Con autoguardado, una recarga dentro del retardo muestra el aviso del navegador; si se acepta, se pierde
  lo último escrito. Un cierre forzoso también.
- No se pide `navigator.storage.persist()`: el navegador puede desalojar los datos.
- Sin instantáneas, papelera ni historial; borrar es definitivo.
- Renombrar un archivo abierto reinicia su historial de deshacer. Cerrar una pestaña guarda.
- Cada operación lee todo el árbol (contenido incluido): vale para proyectos pequeños, no para discos virtuales.
- El sistema de archivos no limita tamaños: un proyecto que supere los límites no se puede exportar.
- La descompresión corre en el hilo principal; un archivo hostil de hasta 10 MiB puede bloquearlo un momento.
- Solo admite texto UTF-8 en el editor. Diagnósticos de ejemplo solo para `.asm`. C y Rust se editan, no se compilan.
- Crear, renombrar y confirmar usan los diálogos del navegador; el árbol no tiene navegación con flechas.
