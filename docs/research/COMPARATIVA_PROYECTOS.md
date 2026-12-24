# Comparativa de proyectos

Investigación de la fase 1, consultada el 2026-12-24. Las licencias se tratan en [[LICENCIAS]] y lo que se ha ejecutado de verdad, en [[POC_RESULTADOS]].

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

**Cómo leer las fichas.** «NO COMPROBADO» es Pendiente de investigación; «est.», Inferencia técnica. Licencia, versión y actividad proceden de la API de GitHub, npm o el archivo `LICENSE`: Confirmado mediante fuente. Solo v86, CodeMirror, Monaco, fflate y Three.js se han ejecutado aquí; los demás, no. Ninguno ha pasado una auditoría de seguridad de su código.

## Decisiones

Cuatro decisiones posibles. **Adoptar:** entra como dependencia. **Adaptar:** se toma una parte, con su aviso. **Inspirarse:** solo ideas; no se copia código. **Descartar:** no se usa. Las fichas usan términos anteriores: «Integrar» equivale a Adoptar y «Referencia», a Inspirarse. «Investigar posteriormente» significa Descartar en este entregable, con posible revisión.

### Lo que entra

| Proyecto | Versión evaluada | Licencia | Compatible con MIT | Mantenimiento | Qué se aprovecha | Dependencias | Coste | Riesgo principal | Alternativa | Decisión |
|---|---|---|---|---|---|---|---|---|---|---|
| Three.js | 0.188.0 (r188, 2026-12-21) | MIT | Sí | Activo | Escena, materiales, controles | Ninguna | Ya integrado | Cambios de API entre versiones | Babylon.js | **Adoptar** |
| CodeMirror 6 | view 6.44.5, state 6.7.6, language 6.13.1 | MIT | Sí | Activo; se mudó de GitHub a [code.haverbeke.berlin](https://code.haverbeke.berlin/codemirror/dev) | Editor, búsqueda, diagnósticos | Lezer | Ya integrado | Depende sobre todo de un autor | Monaco | **Adoptar** |
| `@codemirror/lang-cpp`, `lang-rust` | 6.0.3 y 6.0.2 | MIT | Sí | Última publicación, 2026-04-13 | Gramáticas de C y Rust | Lezer | Bajo | Su GitHub puede quedar archivado como el resto | Gramática propia | **Adoptar** (probado) |
| fflate | 0.8.x | MIT | Sí | Ver ficha | ZIP de los proyectos | Ninguna | Bajo | Archivos hostiles: hay límites y pruebas | `DecompressionStream` | **Adoptar** (probado) |
| v86 | npm 0.5.494, commit `3d290f2` | BSD-2 | Sí, con avisos | Último push 2026-11-27 | Máquina x86 de 32 bits | Firmware LGPL-3.0 aparte | Medio | Ejecuta código invitado; API interna inestable | qemu-wasm | **Adoptar** (probado) |
| Buildroot | Por fijar | GPL-2.0 (herramienta) | Solo como herramienta | Ver ficha | Imagen propia y sus fuentes | Cadena de compilación | Alto | Obligaciones GPL de la imagen | Alpine | **Adoptar** en el bloque F |
| glTF Transform, Meshoptimizer | Ver fichas | MIT | Sí | Activos | Modelos propios, si algún día los hay | — | Bajo | Ninguno mientras no haya GLB | gltfpack | **Adoptar** solo si aparece un GLB |
| PC Anatomy | Ver ficha | MIT | Sí | Activo | Técnicas de desmontaje y presupuesto | — | Medio | Reproduce marcas: esas partes no | Propio | **Inspirarse** |
| Konata | 1.2.0 (2026-09-26) | BSD-3 | Sí | Activo | Formato de traza y dibujo del pipeline | — | Medio | Mucho más de lo que se necesita | Vista «Etapas» propia | **Adaptar** el formato, para exportar |
| Alpine Linux | 3.25.1 | Por paquete | Obra separada | Activo | Sistema de la prueba | — | Hecho | Publicarla obliga a servir sus fuentes | Buildroot | **Adaptar**, solo en local |
| mini-rv32ima | Ver ficha | MIT | Sí | Poco movimiento | Linux en RISC-V, más adelante | — | Alto | Proyecto pequeño | semu | **Adaptar** después de v86 |

### Lo que no entra

| Proyecto | Decisión | Motivo |
|---|---|---|
| QEMU, Renode, gem5, Ripes, NAND2Tetris, Wokwi, Tiny Tapeout, TinyEMU, rvemu | **Inspirarse** | Contraste de semántica y didáctica |
| Digital, Logisim-evolution, GTKWave | **Inspirarse** | GPL: sin copiar código |
| Prism Forge, strata-pc-simulator, pc-xray, tscircuit 3d-viewer, Three.js Editor, LightningFS | **Inspirarse** | Interacción o diseño, sin ventaja como dependencia |
| Perfetto, WaveDrom, Surfer, xterm.js | Ver la sección siguiente | |
| BoardUI de midub | **Descartar** | AGPL-3.0; ni enlazar ni copiar |
| Monaco | **Descartar** | 7 veces más descarga, sin soporte móvil y un aviso de seguridad alto en 0.58.0 |
| ZenFS | **Descartar** | LGPL-3.0 dentro de nuestro paquete |
| BrowserFS, Draco, container2wasm, Verilator en WASM, libriscv, chibicc, Debian, BoardUI homónimo, simuladores sin licencia, «PC Digital Twin» | **Descartar** | Motivo en su ficha |
| OPFS, File System Access, isomorphic-git, KTX2, tscircuit, KiCad, semu, qemu-wasm, forks x86-64 de v86, DigitalJS, YoWASP, FreeDOS, ReactOS, Tiny Core | **Descartar** por ahora | No los necesita este entregable |

## Motores 3D, terminales, compilación y trazas

Consulta del 2026-12-24 en la API de GitHub o GitLab, npm y el README de cada proyecto. Ninguno de esta sección, salvo Three.js y v86, se ha ejecutado.

### Motores de dibujo

| Proyecto | Versión | Licencia | Actividad | npm descomprimido | A favor | En contra | Decisión |
|---|---|---|---|---|---|---|---|
| [Three.js](https://github.com/mrdoob/three.js) | 0.188.0 | MIT | Push 2026-12-24 | 19,2 MB | Ya sostiene toda la escena; control de bajo nivel | El acabado de estudio es propio | **Adoptar** |
| [Babylon.js](https://github.com/BabylonJS/Babylon.js) | 9.40.0 | Apache-2.0 | Push 2026-12-24 | 75,7 MB (`core`) | Motor completo, con inspector | Reescribir unas 4.600 líneas sin una carencia que lo pida | **Descartar** |
| [PlayCanvas](https://github.com/playcanvas/engine) | 2.25.0 | MIT | Push 2026-12-24 | 54,6 MB | Motor completo | Orientado a juegos y a su editor; mismo coste de migración | **Descartar** |
| [Filament](https://github.com/google/filament) | 1.82.0 | Apache-2.0 | Push 2026-12-23 | — | Materiales físicos de referencia | C++; materiales compilados aparte | **Inspirarse** |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) | Sin versión anotada | MIT | Push 2026-12-08 | — | Escena como componentes | Aquí la escena no debe depender del ciclo de React | **Descartar** |
| WebGPU (`WebGPURenderer` de Three.js) | 0.188.0 | MIT | — | — | Más trabajo en la tarjeta gráfica | Los sombreadores propios son GLSL; sin necesidad medida: 11 ms por imagen completa | **Descartar** por ahora |

El tamaño descomprimido de npm no es lo que descarga el usuario; solo orienta.

### Visores de placas y modelos electrónicos

tscircuit, su visor 3D, BoardUI y KiCad tienen ficha más abajo. Se añade [tracespace](https://github.com/tracespace/tracespace) (MIT, último push 2025-01-20): dibuja archivos Gerber en el navegador. **Inspirarse:** exige una placa diseñada de verdad, que no existe.

### Terminales

| Proyecto | Versión | Licencia | Actividad | Dependencias | A favor | En contra | Decisión |
|---|---|---|---|---|---|---|---|
| Terminal propia de `poc/v86` | — | MIT | — | Ninguna | 1,5 KB; basta para el intérprete | Sin posición de cursor: no sirven `vi` ni `top` | Se conserva para la prueba |
| [xterm.js](https://github.com/xtermjs/xterm.js) | 6.0.0 (2025-12-22) | MIT | Push 2026-12-07 | Ninguna | Terminal completa, modo para lector de pantalla | Peso sin medir aquí | **Adoptar** en el bloque F, tras medirla |

Riesgo común: el texto del invitado es entrada no fiable. Debe pintarse como texto, y las secuencias que abren enlaces o cambian el portapapeles, quedar desactivadas.

### Compilación en el navegador

| Proyecto | Licencia | Actividad | Resultado | Decisión |
|---|---|---|---|---|
| `silicon-asm`, propio | MIT | — | Ensambla V1 y RV32I en la página | **Adoptar** (en uso) |
| [wasm-clang](https://github.com/binji/wasm-clang) | Apache-2.0 | Push 2023-12-07 | Demuestra clang en el navegador, para WebAssembly | **Inspirarse** |
| [TinyCC](https://github.com/TinyCC/tinycc) | LGPL-2.1 | Push 2026-12-24 | Compilador pequeño; sin RV32 en su README | **Inspirarse** |
| [Compiler Explorer](https://github.com/compiler-explorer/compiler-explorer) | BSD-2 | Push 2026-12-24 | Compila en un servidor: aquí no lo hay | **Inspirarse** en cómo une código y ensamblador |
| clang con destino RISC-V en WASM | Apache-2.0 con excepción LLVM | — | Habría que compilarlo; decenas de MB | **Descartar** por ahora |

**C y Rust se pueden editar, no compilar.** Compilar C para el motor educativo está Pendiente de investigación; la vía figura en «¿Se puede compilar C a RISC-V en el navegador?».

### Otros emuladores x86

| Proyecto | Licencia | Actividad | Motivo | Decisión |
|---|---|---|---|---|
| [WebVM y CheerpX](https://github.com/leaningtech/webvm) | WebVM, Apache-2.0; **CheerpX, propietario** | Push 2026-12-22 | Su README exige licencia para alojar CheerpX o usarlo en organizaciones, también académicas | **Descartar** |
| [Blink](https://github.com/jart/blink) | ISC | Push 2026-12-19 | Ejecuta programas x86-64 de Linux, no un sistema completo. Su visor de ejecución es buena referencia didáctica | **Inspirarse** |

### Observabilidad y trazas

| Proyecto | Versión | Licencia | Qué hace | Encaje | Decisión |
|---|---|---|---|---|---|
| [Konata](https://github.com/shioyadan/Konata) | 1.2.0 | BSD-3 | Dibuja el pipeline desde trazas Kanata o gem5, ya en el navegador | Exportar nuestra traza a su formato permitiría contrastar la vista «Etapas» | **Adaptar** el formato |
| [Perfetto](https://github.com/google/perfetto) | 60.0 | Apache-2.0 | Graba y consulta trazas de sistemas | Útil para analizar la propia página; excesivo dentro del producto | **Inspirarse**; herramienta de desarrollo |
| [WaveDrom](https://github.com/wavedrom/wavedrom) | npm 3.11.1 | MIT | Dibuja cronogramas desde texto | Los laboratorios ya dibujan ondas desde datos del motor | **Inspirarse** |
| [Surfer](https://gitlab.com/surfer-project/surfer) | Activo, 2026-12-21 | EUPL-1.2 | Visor de ondas VCD y FST | Copyleft: solo como programa externo si se exporta VCD | **Inspirarse** |
| [GTKWave](https://github.com/gtkwave/gtkwave) | Push 2026-11-12 | GPL-2.0 | Visor de ondas de escritorio | Igual | **Inspirarse** |
| OpenTelemetry y similares | No consultado | — | Telemetría de servicios | Aquí no hay servidor ni se envían datos | **Descartar** |

Conclusión: el motor ya produce su traza. Falta ampliarla (ADR-014) y poder exportarla en un formato conocido, no incorporar un sistema de observabilidad.

---

## Gráficos y hardware 3D

Consulta de todas las URL: **2026-12-24**. "Push" = `pushed_at` de la API pública de GitHub. "Tamaño" = campo `size` del repositorio (KB, con historial) o `unpackedSize` de npm. Todo rendimiento es **estimación** salvo que se diga otra cosa: no se ha instalado ni ejecutado ningún proyecto. No se ha construido ninguna PoC (SPEC 1.3, pasos 8-9, pendientes). Las lecturas de licencia son técnicas, no asesoramiento jurídico.

### Resumen

| Nombre | URL | Licencia | Último push | Estado | Tamaño (repo / npm) | Decisión |
|---|---|---|---|---|---|---|
| Prism Forge (three-pc-builder-simulator) | https://github.com/carlomigueldy/three-pc-builder-simulator | MIT | 2026-07-08 | 2 estrellas, demo | 33 KB | Utilizar como referencia |
| PC Anatomy (añadido) | https://github.com/Yoosseph/pc-anatomy | MIT | 2026-12-23 | Activo, 117 estrellas | 42 689 KB | **Adaptar** (ideas y técnicas) |
| strata-pc-simulator (añadido) | https://github.com/PiccataPro/strata-pc-simulator | MIT | 2026-11-06 | 4 estrellas | 18 012 KB | Utilizar como referencia |
| pc-xray (añadido; "gemelo digital") | https://github.com/kerwin2046/pc-xray | MIT | 2026-09-30 | 7 estrellas | 6 891 KB | Utilizar como referencia |
| "PC Digital Twin" | ningún proyecto identificable | — | — | Nombre genérico | — | Descartar |
| tscircuit | https://github.com/tscircuit/tscircuit | MIT | 2026-12-23 | Muy activo, 3 239 estrellas | 12 391 KB / 96,3 MB (0.0.3388) | Investigar posteriormente |
| tscircuit 3d-viewer | https://github.com/tscircuit/3d-viewer | MIT (LICENSE; npm no declara) | 2026-12-12 | Activo, 0.0.x | 19 768 KB / 1,5 MB | Utilizar como referencia |
| BoardUI (midub) | https://github.com/midub/boardui | **AGPL-3.0-only** o comercial | 2026-10-27 | Activo, 28 estrellas | 5 408 KB | Utilizar como referencia (no enlazar) |
| BoardUI (BoardUI/boardui) | https://github.com/BoardUI/boardui | MIT | 2026-12-15 | Homónimo: UI de agentes | 35 409 KB | Descartar |
| Three.js (motor) y examples | https://github.com/mrdoob/three.js | MIT | 2026-12-24 | Muy activo | 1 719 302 KB / 19,2 MB (0.188.0) | **Integrar** (ya es dependencia) |
| Three.js Editor | https://github.com/mrdoob/three.js/tree/dev/editor | MIT | (mismo repo) | Activo | — | Utilizar como referencia |
| glTF 2.0 | https://github.com/KhronosGroup/glTF | README: CC-BY-4.0 (SPDX) | 2026-12-22 | Estándar | 259 101 KB | Integrar (formato de modelos propios) |
| glTF Transform | https://github.com/donmccurdy/glTF-Transform | MIT | 2026-12-18 | Activo | 25 286 KB / core 1,8 MB, cli 0,4 MB | Integrar (solo desarrollo, cuando haya GLB) |
| Meshoptimizer | https://github.com/zeux/meshoptimizer | MIT | 2026-12-23 | Activo | 6 275 KB / 313 KB (1.3.0) | Integrar (cuando haya GLB) |
| Draco | https://github.com/google/draco | Apache-2.0 | 2026-12-02 | Mantenido | 233 532 KB / 847 KB | Descartar |
| Basis Universal | https://github.com/BinomialLLC/basis_universal | Apache-2.0 | 2026-12-22 | Activo | 437 264 KB | Investigar posteriormente |
| KTX-Software (KTX2) | https://github.com/KhronosGroup/KTX-Software | Apache-2.0 y otras; una parte no libre | 2026-12-23 | Activo | 333 618 KB | Investigar posteriormente |

Datos de repositorio: `https://api.github.com/repos/OWNER/REPO`. Licencias: `https://raw.githubusercontent.com/OWNER/REPO/HEAD/LICENSE[.md]`. npm: `https://registry.npmjs.org/PAQUETE/latest`.

### Fichas

#### Prism Forge / Three.js PC Building Simulator
Fuente: README y package.json del repositorio (el README se titula "Prism Forge"). Existe.
- Lenguaje/tecnologías: JavaScript, Three.js y Vite (`latest`, sin fijar). Todo procedural, texturas canvas.
- Compatibilidad: navegador con WebGL; ES modules, no React. Rendimiento (est.): suficiente en escritorio; usa bloom y transmisión, caros en móvil.
- Seguridad: no auditado; versiones `latest` no reproducibles. Dependencias: three, vite.
- Ventajas: montaje por ranuras, vista explosionada, POST, compatibilidad. Inconvenientes: demostrador pequeño, sin rigor educativo comprobado.
- Integración: ideas de interacción. Coste: alto si se portara (JS sin tipos), nulo como referencia. Alternativa: PC Anatomy. **Referencia.**

#### PC Anatomy (hallazgo principal)
Fuentes: README, package.json, ARCHITECTURE.md, docs/performance.md del repositorio.
- Lenguaje/tecnologías: TypeScript, React 19, three ^0.186, three-mesh-bvh 0.9.15, Vite. "Every polygon is generated in TypeScript": sin modelos ni texturas importadas. Torre ATX completa, GPU, fuente, refrigeración, más de 590 componentes seleccionables (cifra del autor).
- Compatibilidad: muy alta con nuestra pila (three 0.188). Rendimiento medido **por el autor, no por nosotros**: raycast del PC de sobremesa de 8,85 a 2,73 ms con cajas locales; BVH en mallas grandes; presupuesto de 220 KB gzip de JS inicial sin Three.js.
- Seguridad: no auditado; incluye analítica de Vercel y un formulario con función de servidor que no queremos. Dependencias: React, base-ui, tailwind, three-mesh-bvh.
- Ventajas: demuestra que un PC entero procedural de buena calidad es viable en el navegador; caché de poses, instancing, fusión, disposición de recursos, desmontaje.
- Inconvenientes: proyecto joven de un autor; reproduce productos y marcas reales (RTX 5090, ASUS TUF, MacBook, Lenovo) con aviso de no afiliación: **no copiar esas partes**.
- Integración: adaptar técnicas (caché de poses, BVH diferido, presupuesto de bundle) y, si se copia código, conservar el aviso MIT y la atribución. Coste: medio. Alternativa: seguir solo con lo propio. **Adaptar.**

#### strata-pc-simulator
- JavaScript + Three.js, sin dependencias de ejecución (según README), un HTML. Orientado a predecir tokens/s de LLM. Compatibilidad: WebGL. Rendimiento (est.): ligero. Seguridad: no auditado.
- Ventajas: ranuras PCIe por ancho eléctrico, reglas de POST. Inconvenientes: otro dominio. Integración: reglas de compatibilidad como inspiración. Coste: bajo como referencia. **Referencia.**

#### "PC Digital Twin" y pc-xray
- La búsqueda en GitHub (46 resultados para "pc digital twin") devuelve homónimos pequeños, varios sin licencia, y ninguno de referencia. **El nombre no corresponde a un proyecto identificable.**
- Lo más cercano, pc-xray: TypeScript/Next.js; lee el hardware real desde un servidor local (sysfs, hwmon) y lo pinta en 3D. Compatibilidad baja: exige proceso local, contrario a "sin backend". Seguridad: lee datos del equipo; según README solo escucha en loopback (no comprobado en código). Ventaja: paso de datos a geometría (n núcleos, n módulos). Coste: alto. **Referencia** (pc-xray); **Descartar** el nombre genérico.

#### Otros simuladores encontrados (no usar código)
Ciel-441/pc-building-simulator, ky1rie1/SiliconWiki y spazmanian-devil/PC-Builder-Simulator-Prototype: **sin LICENSE en la raíz** (todos los derechos reservados por defecto) → Descartar. CoolZero21/pc-configurator (MIT, React + R3F, 2026-01-13): añadiría R3F y drei sin ventaja → Descartar.

#### tscircuit
- TypeScript/React: electrónica descrita en código → Circuit JSON, esquema, PCB, 3D. 57 o más dependencias directas en npm, 96 MB desempaquetado.
- Compatibilidad: peer typescript; pensado para diseñar placas reales, no para una escena didáctica. Rendimiento (est.): autorouter y eval demasiado pesados para el navegador de un alumno.
- Seguridad: superficie amplia, evalúa código de usuario; no auditado. Ventajas: trazado y huellas reales. Inconvenientes: peso, versiones 0.0.x.
- Integración: como mucho, herramienta **fuera de línea** para generar un trazado plausible que luego se importa como datos. Coste: medio-alto. Alternativas: KiCad. **Investigar posteriormente.**

#### tscircuit 3d-viewer
- React + Three + JSCAD (jscad-electronics, MIT, 8,0 MB en npm 0.0.246: modelos paramétricos de SMD y circuitos integrados).
- Compatibilidad: **mala**: fija three ^0.165 y peers react 19.1.0; usamos 0.188 y 19.3. Hay una versión en Three puro en la rama `v01` (aviso del README; no revisada).
- Rendimiento (est.): pensado para placas pequeñas; CSG en ejecución es caro. Seguridad: admite URL de modelos externos (su README cita un "ModelCDN"); procedencia de esos modelos NO COMPROBADA.
- Dependencias: 10 directas y 5 peers. Ventajas: medidas normalizadas de encapsulados. Integración: consultar jscad-electronics como tabla de dimensiones. Coste: alto si se integra. **Referencia.**

#### BoardUI (midub)
- El nombre es ambiguo. El pertinente es midub/boardui: conversor Rust IPC-2581 → GLB (CLI y WASM) y visor web `<board-viewer>` con Three.js, con metadatos por componente, pista y red.
- **Licencia cambiada**: hasta v1.1.1 MIT; las versiones posteriores y `master`, AGPL-3.0-only o comercial (LICENSING.md). Servir su JS/WASM al navegador cuenta como distribución: obligaría a publicar la obra combinada bajo AGPL. Incompatible con mantener nuestro conjunto solo bajo MIT. Resultados de buscador que lo dan como MIT están desfasados.
- Compatibilidad: glTF estándar. Rendimiento: NO COMPROBADO. Seguridad: parser en WASM en cliente; no auditado. Dependencias: crates/npm permisivas; occt-import-js (LGPL-2.1) para STEP.
- Ventajas: justo el flujo placa→glTF con selección de redes. Inconvenientes: licencia; necesita un diseño IPC-2581 real.
- Integración: no enlazar. Usar su CLI fuera de línea: efecto de la AGPL sobre los GLB resultantes NO COMPROBADO. Coste: bajo como referencia. Alternativas: kicad-cli (export GLB, NO COMPROBADO aquí). **Referencia.**
- BoardUI/boardui (MIT) es un sistema de diseño React para interfaces de agentes: **Descartar.**

#### Three.js y examples
- JavaScript, WebGL/WebGPU. Ya en el proyecto (^0.188.0). Incluye GLTFLoader, KTX2Loader, DRACOLoader, meshopt_decoder.
- Rendimiento: depende de la escena; el chunk `stage` actual ocupa 637 KB sin comprimir (medido en `apps/web/dist/assets`, build local existente). Seguridad: cargar solo recursos propios. Dependencias: ninguna.
- Ventajas: instancing, BatchedMesh, LOD y materiales PBR disponibles. Inconvenientes: cambios de API entre versiones. Coste: nulo. Alternativas: Babylon.js (no evaluado). **Integrar.**

#### Three.js Editor
- Aplicación web para componer y exportar escenas; no es una biblioteca. Carga el codificador Draco 1.5.7 desde jsdelivr (editor/index.html): no replicar en nuestra web.
- Útil para inspeccionar GLB. Compatibilidad: navegador. Rendimiento y seguridad: irrelevantes para producción. Integración: ninguna en el producto. Coste: nulo. Alternativa: Blender. **Referencia.**

#### glTF 2.0
- Formato JSON/binario de Khronos; texto bajo CC-BY-4.0 (README). Compatibilidad: nativa en Three.js y Blender (Blender no comprobado aquí).
- Rendimiento (est.): carga directa a GPU, mucho mejor que OBJ/STEP. Seguridad: datos, no código; validar y no aceptar URI remotas. Dependencias: ninguna.
- Ventajas: PBR estándar, `extras` para identificadores y anclajes. Inconvenientes: sin parametrización. Coste: bajo. Alternativas: USD (excesivo). **Integrar** como único formato de modelos.

#### glTF Transform
- TypeScript, SDK y CLI (dedup, prune, instancing, meshopt, Draco, KTX2). core depende de property-graph; el CLI arrastra sharp y draco3dgltf. KTX2 requiere herramienta externa KTX-Software (NO COMPROBADO en su documentación).
- Compatibilidad: Node ≥22 del proyecto (mínimo exigido no comprobado). Seguridad: solo en desarrollo. Coste: bajo. Alternativa: gltfpack. **Integrar** como devDependency en el momento en que exista el primer GLB.

#### Meshoptimizer
- C++ con npm y decodificador JS/WASM; `gltfpack` comprime con EXT_meshopt_compression, soportado por three.js r122+ (gltf/README.md).
- Rendimiento (est.): decodificación muy rápida; decodificador de 29 KB ya incluido en three. Seguridad: sin incidencias revisadas (NO COMPROBADO). Dependencias: ninguna.
- Ventajas: pequeño y sin dependencias. Inconvenientes: comprime algo menos que Draco sin gzip. `gltfpack` fusiona nodos por defecto: rompería la selección por pieza si no se configura. Coste: bajo. **Integrar** (con GLB).

#### Draco
- C++; compresión de geometría. Decodificador glTF en three: 192 KB wasm + 58 KB wrapper (medido en node_modules).
- Compatibilidad: DRACOLoader. Rendimiento (est.): ficheros menores, decodificación más lenta. Seguridad: decodificador nativo en WASM; no auditado. Dependencias: ninguna.
- Con pocos MB de modelos el decodificador no se amortiza y Meshopt cubre el caso. Alternativa: Meshoptimizer. **Descartar.**

#### KTX2 / Basis Universal
- C++; texturas que siguen comprimidas en GPU. Transcodificador en three: 527 KB wasm + 58 KB js (medido).
- KTX-Software es Apache-2.0 en lo propio, con otras licencias; `external/etcdec/etcdec.cxx` **no es código abierto** (Ericsson), omitible al compilar (LICENSE.md).
- Rendimiento (est.): menos memoria de vídeo. Seguridad: no auditado. Compatibilidad: KTX2Loader.
- Hoy las texturas se pintan en canvas, así que no hay nada que comprimir. **Investigar posteriormente**, si aparecen mapas horneados grandes. Alternativa: WebP/PNG.

### Fuentes de modelos 3D

| Fuente | Licencia comprobada | Sirve para | Decisión |
|---|---|---|---|
| KiCad packages3D https://gitlab.com/kicad/libraries/kicad-packages3D | CC-BY-SA 4.0 + excepción | Conectores, encapsulados, pasivos | Investigar posteriormente (selectivo) |
| Poly Haven https://polyhaven.com/license | CC0 | HDRI y materiales; hardware de PC NO COMPROBADO | Referencia / integrar texturas puntuales |
| ambientCG https://docs.ambientcg.com/license/ | CC0 | Materiales PBR | Referencia / integrar puntual |
| OpenGameArt, paquete de electrónica (visto solo en buscador) | CC0 según buscador: NO COMPROBADO | Chips genéricos; no GPU ni fuente | Descartar |
| Sketchfab https://sketchfab.com/licenses | La página describe Standard/Editorial, no CC | Variable por modelo | Descartar como fuente sistemática |
| NASA https://www.nasa.gov/nasa-brand-center/images-and-media/ | Generalmente sin copyright en EE. UU.; insignias protegidas | No aporta hardware de PC | Descartar |
| Fabricantes (p. ej. Noctua https://www.noctua.at/en/3d-cad-models) | Página no abierta (HTTP 429) | Ventiladores | Descartar (ver abajo) |
| Open Compute Project https://www.opencompute.org/participate/legal-documents/ | Visto solo en buscador | Servidores, no PC de sobremesa | Descartar |

- **Sketchfab**: según resultados de búsqueda (no la fuente primaria) hay modelos CC0, CC-BY, CC-BY-SA, CC-BY-ND y la descarga exige cuenta. Un documento no oficial habla del cierre y migración a Fab: NO COMPROBADO. Riesgos: autoría dudosa, marcas y diseños de fabricante, ND impide adaptar.
- **Noctua**: la prensa (vía buscador) dice que ofrece STEP con restricciones de uso y geometría alterada. Condiciones NO COMPROBADAS; no redistribuir.
- **Marcas**: una licencia de modelo (incluso CC0) no concede derechos de marca ni de diseño. Usar piezas genéricas, sin logotipos ni nombres comerciales en la geometría.
- **"Free for personal use" / editorial / NC**: incompatibles con un repositorio público MIT redistribuible. Excluir.

#### KiCad: qué permite la excepción
Fuentes: https://gitlab.com/kicad/libraries/kicad-packages3D/-/raw/master/LICENSE.md y https://www.kicad.org/libraries/license/ . Texto:

> "To the extent that the creation of electronic designs that use 'Licensed Material' can be considered to be 'Adapted Material', then the copyright holder waives article 3 of the license with respect to these designs and any generated files which use data provided as part of the 'Licensed Material'."

La explicación oficial añade: usar los datos en un proyecto no obliga a licenciar el diseño ni sus ficheros generados bajo CC-BY-SA ni a atribuir; **pero** si se redistribuyen las bibliotecas "o partes de ellas (incluso modificadas) como colección", la excepción no aplica, deben mantenerse bajo la misma licencia y conservar atribución y documentos de licencia.

Interpretación nuestra (no jurídica):
- Una carpeta de GLB convertidos desde KiCad en nuestro repositorio o web es, con alta probabilidad, redistribuir partes modificadas como colección → **esos ficheros siguen en CC-BY-SA 4.0**, con atribución, licencia y nota de cambios.
- La excepción está escrita para diseños electrónicos; que un simulador educativo sea un "diseño" es muy dudoso. No contar con ella.
- El código MIT no tendría que cambiar si los modelos se mantienen como ficheros separados (agregación): conviene confirmarlo antes de publicar y declarar la excepción en `LICENSE`/`README`.
- El repositorio ofrece STEP (README; admite dos formatos, el segundo no verificado): habría que convertir fuera de línea (opciones: FreeCAD, kicad-cli, occt-import-js LGPL-2.1; ninguna probada). Tamaño del repositorio NO COMPROBADO. No cubre chasis, GPU, fuente ni disipadores de CPU como producto.

### Recomendación: procedural como base, Blender para excepciones

> Recomendación original. El usuario la cambió el 2026-12-24 a una arquitectura híbrida, con el realismo como criterio propio: ADR-015 en [[DECISIONS]].

1. **Seguir con geometría procedural** para chasis, GPU, fuente, disipador, cables, M.2 y placa. Son formas mayoritariamente prismáticas, repetitivas (aletas, contactos, pasivos: instancing) o barridos (cables y heatpipes: `TubeGeometry`). Ya hay unas 4 600 líneas en `apps/web/src/rendering`; se conserva la selección por pieza, el desmontaje, la animación desde eventos del motor, el peso mínimo y cero deudas de licencia. PC Anatomy demuestra que un PC completo así es posible.
2. La calidad que falta se gana antes en **iluminación y materiales** (entorno HDR de estudio, biseles, variación de rugosidad, sombras de contacto) que cambiando de tecnología (juicio, no medido).
3. **Blender propio → GLB** solo para piezas donde lo procedural falle de forma demostrada (candidatas: carcasa esculpida de GPU, aspas, latiguillos). Autoría nuestra, publicable como MIT o CC0; anclajes y nombres en `extras`; procesar con glTF Transform + Meshopt. No se comprobó si Blender está instalado, y su instalación requiere autorización.
4. **KiCad**: no de entrada. Solo si conectores concretos no quedan bien, en carpeta aparte CC-BY-SA.
5. **glTF de terceros**: no como norma (licencias heterogéneas, marcas, estilos y escalas dispares, sin jerarquía seleccionable). Excepción: CC0 revisado uno a uno, con ficha de procedencia.

**PoC propuesta antes de decidir** (criterio de SPEC 1.3): la GPU en procedural y en Blender/GLB; medir KB descargados, triángulos, draw calls, tiempo de primer fotograma y FPS en móvil, con comparación visual. Pasar a Blender solo si la mejora es clara.

### No comprobado
- Ninguna demo ni proyecto ejecutado; ningún rendimiento medido por nosotros salvo tamaños de ficheros locales.
- Seguridad: no hubo auditoría de código ni consulta de avisos (CVE/GHSA) de ningún proyecto.
- Licencia de Blender sobre las obras creadas (https://www.blender.org/about/license/ respondió 403).
- Condiciones de Noctua y otros fabricantes; licencias CC y estado actual de Sketchfab; licencias concretas de OCP.
- Catálogo de modelos de Poly Haven; tamaño de KiCad packages3D; export GLB de kicad-cli.

---

## Simulación de computadores y sistemas operativos

Consulta: **2026-12-24**. «API» = `https://api.github.com/repos/OWNER/REPO` (licencia detectada, último push, archivado, lenguaje, tamaño del repositorio). «Est.» = estimación propia, sin medir. Nada de esto se ha ejecutado ni probado. «NO COMPROBADO» = no se abrió la fuente. No se descargó ninguna imagen de disco (solo cabeceras HTTP); el único archivo descargado fue el código fuente de TinyEMU (250 826 bytes), en el directorio temporal.

### Respuestas de fondo

#### 1. ¿v86, un emulador RISC-V, o ambos?
**Ambos, con papeles distintos y fuera del núcleo** (adaptadores aislados, carga bajo demanda, sin afirmar que comparten estado con el motor educativo).
- **RISC-V (misma familia de ISA que el motor):** permite enlazar lo que se enseña con Linux. Linux no arranca con RV32I solo: hace falta al menos M, A, Zicsr, modos privilegiados y temporizador ([mini-rv32ima](https://raw.githubusercontent.com/cnlohr/mini-rv32ima/master/README.md) implementa rv32ima+Zicsr, su parcial, CLINT y MMIO, sin MMU, en ~400 líneas de C). Candidato para la primera prueba: mini-rv32ima (adaptar o portar a Rust; MIT). semu como segundo paso si se quiere MMU ([README](https://raw.githubusercontent.com/sysprog21/semu/master/README.md): RV32IMA, Sv32, virtio).
- **v86 (x86 de 32 bits):** la especificación (15.3) lo pide y es lo más maduro en navegador (pantalla, teclado, disco, red, FreeDOS, ReactOS). No sirve para x86-64 ([README](https://raw.githubusercontent.com/copy/v86/master/Readme.md): sin extensiones de 64 bits ni multinúcleo).
- Coste (est.): v86 bajo para integrar, poco inspeccionable (traduce a WASM en ejecución); RV32 más trabajo, pero permite paso a paso, registros y determinismo.

#### 2. ¿Qué imagen primero y cómo cumplir la licencia?
**Una imagen Buildroot propia y mínima** (kernel Linux + BusyBox), generada por nosotros: i686 para v86; la variante rv32 nommu para mini-rv32ima. Motivos: tamaño controlable, se conoce exactamente qué contiene y Buildroot genera el material legal.
Si se publica la imagen (GPLv2 §3, [texto](https://www.gnu.org/licenses/old-licenses/gpl-2.0.txt)):
1. Acompañarla del **código fuente completo correspondiente** (vía §3a; ofrecer descarga desde el mismo lugar cuenta como distribuirlo). La alternativa §3b es una oferta escrita válida 3 años; §3c solo vale para distribución no comercial de quien recibió a su vez una oferta.
2. Ejecutar `make legal-info` ([manual, cap. 13](https://buildroot.org/downloads/manual/manual.html)) y publicar fuentes, parches, `.config`, configuración del kernel, scripts de construcción y textos de licencia. El manual advierte de que no recoge todo: hay que revisar sus avisos.
3. Fijar versiones y guardar las fuentes junto a cada versión publicada (no depender de enlaces de terceros).
4. Incluir lo mismo para el firmware de v86 (ver abajo).
El código MIT del proyecto puede convivir con la imagen como obras separadas (criterio habitual de «mera agregación»; no es asesoramiento jurídico).

#### 3. ¿Se puede compilar C a RISC-V en el navegador?
**Es viable, pero no he encontrado ninguna pieza lista para RV32I.**
- `@yowasp/clang` compila LLVM **solo con el backend WebAssembly** ([build.sh](https://raw.githubusercontent.com/YoWASP/clang/develop/build.sh): `-DLLVM_TARGETS_TO_BUILD=WebAssembly`): no genera RISC-V.
- [xcc](https://github.com/tyfkda/xcc) tiene backends x64, aarch64 y **riscv64** (`src/cc/arch`, API), no rv32. [chibicc](https://github.com/rui314/chibicc): x86-64. [TinyCC](https://repo.or.cz/tinycc.git): su README cita riscv64, no riscv32.
- Camino A: compilar clang+LLD a WASM con `LLVM_TARGETS_TO_BUILD=RISCV` (receta de YoWASP como punto de partida). Tamaño est.: similar al de YoWASP (`llvm.core.wasm` 74,5 MB + recursos 29,6 MB sin comprimir, [listado jsDelivr](https://data.jsdelivr.com/v1/packages/npm/@yowasp/clang@22.0.0-git20695-13?structure=flat)). Exige una compilación pesada en CI. Licencia LLVM: Apache-2.0 con excepción LLVM.
- Camino B: añadir backend rv32 a xcc (MIT, pequeño). Coste est. medio; subconjunto de C y sin optimizador.
- **Recomendación:** primero el ensamblador propio; C como fase posterior, con prueba del camino A midiendo descarga, memoria y tiempo.

### Tabla resumen

| Nombre | URL | Licencia | Último push | Estado | Tamaño | Decisión |
|---|---|---|---|---|---|---|
| v86 | github.com/copy/v86 | BSD-2 | 2026-11-27 | activo | `v86.wasm` 1,99 MB + JS 0,36 MB | **Integrar** (adaptador) |
| Forks x86-64 de v86 | github.com/portlandhodl/v86_64 | BSD-2 | 2026-10-15 | experimentales | repo 32,6 MB | Investigar posteriormente |
| QEMU | github.com/qemu/qemu | GPLv2 (conjunto) | 2026-12-24 | activo | repo 724 MB | Referencia |
| qemu-wasm | github.com/ktock/qemu-wasm | GPLv2 (QEMU) | 2026-02-06 | experimental | NO COMPROBADO | Investigar posteriormente |
| container2wasm | github.com/container2wasm/container2wasm | Apache-2.0 (la herramienta) | 2026-12-16 | experimental, activo | NO COMPROBADO | Descartar de momento |
| Renode | github.com/renode/renode | MIT | 2026-12-23 | activo | repo 19 MB | Referencia |
| gem5 | github.com/gem5/gem5 | BSD-3 | 2026-12-24 | activo | repo 234 MB | Referencia |
| Ripes | github.com/mortbopet/Ripes | MIT | 2026-11-30 | activo | repo 46 MB | Referencia |
| Digital | github.com/hneemann/Digital | GPL-3.0 | 2026-11-20 | activo | repo 41 MB | Referencia (sin copiar código) |
| Logisim-evolution | github.com/logisim-evolution/logisim-evolution | GPL-3.0 | 2026-12-24 | activo | repo 126 MB | Referencia (sin copiar código) |
| NAND2Tetris Web IDE | github.com/nand2tetris/web-ide | MIT (LICENSE) | 2026-11-23 | activo | repo 58 MB | Referencia |
| Wokwi / avr8js | github.com/wokwi/avr8js | MIT (avr8js) | 2026-08-31 | activo | 0,4 MB (npm) | Referencia |
| Tiny Tapeout | github.com/TinyTapeout/tt-support-tools | Apache-2.0 | 2026-12-23 | activo | repo 7 MB | Referencia |
| DigitalJS | github.com/tilk/digitaljs | BSD-2 | 2026-12-07 | activo | 14,6 MB (npm, descomprimido) | Investigar posteriormente |
| YoWASP Yosys | github.com/YoWASP/yosys | ISC | 2026-03-10 | repo archivado; npm publica | 79,8 MB (npm) | Investigar posteriormente |
| Verilator (WASM) | verilator.org | LGPL-3.0 o Artistic-2.0 | NO COMPROBADO | versión WASM NO COMPROBADA | NO COMPROBADO | Descartar de momento |
| mini-rv32ima | github.com/cnlohr/mini-rv32ima | MIT | 2025-12-21 | poco movimiento | repo 0,3 MB | **Adaptar** |
| semu | github.com/sysprog21/semu | MIT | 2026-11-04 | activo | repo 0,6 MB | Investigar posteriormente |
| TinyEMU | bellard.org/tinyemu | MIT | versión 2019-12-21 | sin versiones desde 2019 | fuente 251 KB | Referencia |
| rvemu | github.com/d0iasm/rvemu | MIT | 2024-05-29 | parado | repo 56 MB | Referencia |
| libriscv | github.com/libriscv/libriscv | BSD-3 | 2026-12-23 | activo | repo 15 MB | Descartar (es sandbox de programas) |

El tamaño «repo» es el del repositorio según la API, no lo que descargaría el usuario.

### Fichas

Salvo que se diga: fuente = API y README del repositorio; rendimiento = est.; seguridad = no auditada.

#### v86
- **URL/licencia:** https://github.com/copy/v86 · BSD-2 ([LICENSE](https://raw.githubusercontent.com/copy/v86/master/LICENSE)); incluye SoftFloat, zstd y partes de QEMU (MIT) con sus licencias ([README](https://raw.githubusercontent.com/copy/v86/master/Readme.md)).
- **Mantenimiento/lenguaje:** activo; JavaScript y Rust (GitHub lo clasifica como JavaScript); JIT x86→WASM. npm `v86` 0.5.494 ([registro](https://registry.npmjs.org/v86/latest)), 19,5 MB descomprimido (incluye builds de depuración); sin dependencias declaradas: NO COMPROBADO.
- **Tamaño:** `libv86.js` 360 207 B, `v86.wasm` 1 994 187 B, sin comprimir ([listado](https://data.jsdelivr.com/v1/packages/npm/v86@0.5.494?structure=flat)), más firmware.
- **Compatibilidad:** x86 nivel Pentium 4 con SSE3; sin 64 bits ni multinúcleo. Linux, FreeDOS y ReactOS funcionan según el README. **Rendimiento (est.):** suficiente para Linux en consola; decenas de segundos como mucho al arrancar.
- **Seguridad:** ejecuta código invitado dentro del sandbox del navegador; red desactivada si no se configura (verificar en la prueba).
- **A favor:** maduro, completo, BSD. **En contra:** poco observable desde fuera; determinismo no garantizado (NO COMPROBADO).
- **Integración/coste:** adaptador en Web Worker; bajo (est.). **Alternativas:** qemu-wasm, JSLinux. **Decisión:** Integrar.

#### Firmware que necesita v86
- [`bios/`](https://github.com/copy/v86/tree/master/bios) trae `seabios.bin` (131 KB), `vgabios.bin` (36 KB), `bochs-bios.bin`, `bochs-vgabios.bin` y `COPYING.LESSER` (LGPL v3).
- `seabios.bin` y `vgabios.bin` se compilan de SeaBIOS `rel-1.16.2` ([script](https://raw.githubusercontent.com/copy/v86/master/bios/fetch-and-build-seabios.sh)): el VGABIOS es el de SeaBIOS. SeaBIOS: [COPYING](https://raw.githubusercontent.com/coreboot/seabios/master/COPYING) (GPL v3) y [COPYING.LESSER](https://raw.githubusercontent.com/coreboot/seabios/master/COPYING.LESSER) (LGPL v3).
- **El paquete npm no lista `bios/`**: hay que añadir el firmware aparte.
- **Obligaciones al publicarlo (LGPLv3):** texto de licencias, aviso, y el código fuente exacto (SeaBIOS 1.16.2 + `seabios.config`) disponible junto al binario; permitir sustituirlo (se carga como archivo aparte, así que se cumple). Origen y versión de los `bochs-*.bin`: NO COMPROBADO; no distribuirlos si no se usan.

#### Forks x86-64 de v86
- [portlandhodl/v86_64](https://github.com/portlandhodl/v86_64), fork de copy/v86, BSD-2, 5 estrellas; hay varios forks de ese fork ([búsqueda](https://api.github.com/search/repositories?q=v86+x86-64+fork:true+in:name,description)). Lenguaje y JIT como v86. Arranca ISOs de 64 bits según su descripción (no probado). Madurez y seguridad dudosas; no hay versión en el v86 oficial. **Investigar posteriormente.** Alternativa: qemu-wasm.

#### QEMU y qemu-wasm
- QEMU: GPLv2 como conjunto, partes con otras licencias, firmware aparte ([LICENSE](https://raw.githubusercontent.com/qemu/qemu/master/LICENSE)); C. Distribuir un binario WASM obliga a ofrecer sus fuentes. Soporte Emscripten en QEMU oficial: la documentación abierta no lo confirmó; NO COMPROBADO.
- [qemu-wasm](https://github.com/ktock/qemu-wasm): parche experimental con TCG multihilo para invitados x86_64, aarch64 y riscv64 ([README](https://raw.githubusercontent.com/ktock/qemu-wasm/master/README.md)). Usa pthreads (exige aislamiento COOP/COEP) y el ejemplo reserva 2300 MB. Dependencias: glib y otras, vía Docker. Coste alto (est.). **Investigar posteriormente** solo si se necesita 64 bits.

#### container2wasm
- Convierte contenedores a WASM emulando con Bochs, TinyEMU o QEMU; experimental; Go; Apache-2.0 ([README](https://raw.githubusercontent.com/container2wasm/container2wasm/main/README.md)). La imagen resultante arrastra las licencias del emulador, kernel y contenedor. Orientado a contenedores, no a explicar hardware. **Descartar de momento.** Alternativa: v86.

#### Renode, gem5
- Renode: simulador de sistemas embebidos (Antmicro), MIT ([LICENSE](https://raw.githubusercontent.com/renode/renode/master/LICENSE)), sobre .NET; uso en navegador NO COMPROBADO. Útil como modelo de descripción de plataformas. **Referencia.**
- gem5: simulador microarquitectónico, C++/Python, BSD-3 (API). No apto para navegador (est.: demasiado pesado). Útil para contrastar modelos de caché y pipeline. **Referencia.**

#### Ripes
- MIT, C++/Qt; simulador visual RISC-V de pipeline; tiene despliegue WebAssembly **experimental** en https://ripes.dk/ ([README](https://raw.githubusercontent.com/mortbopet/Ripes/master/README.md)). No ejecuta Linux. Integrarlo en React es poco práctico (est.). **Referencia** de visualización de pipeline y caché.

#### Digital, Logisim-evolution
- Java, escritorio, GPL-3.0 (API). Excelentes para puertas y circuitos; no corren en navegador. Copiar código obligaría a licenciar la obra derivada como GPL, incompatible con mantener todo en MIT. **Referencia** (ideas y circuitos de comprobación propios).

#### NAND2Tetris Web IDE
- TypeScript, MIT según [LICENSE](https://raw.githubusercontent.com/nand2tetris/web-ide/main/LICENSE) (la API no la reconoce), basado en otros dos proyectos cuyas licencias no se abrieron (NO COMPROBADO). ISA Hack, no RISC-V. **Referencia** de interfaz didáctica.

#### Wokwi, Tiny Tapeout
- Wokwi: el simulador web es un servicio; licencia de la plataforma NO COMPROBADA (la página de términos no dio texto legible). [avr8js](https://github.com/wokwi/avr8js) (núcleo AVR en TypeScript) es MIT. **Referencia.**
- Tiny Tapeout: programa para fabricar diseños en silicio, con plantillas Wokwi/HDL (https://tinytapeout.com/); herramientas Apache-2.0 (API). Licencia de su material docente: NO COMPROBADA. **Referencia** para el nivel físico.

#### HDL en navegador: DigitalJS, YoWASP Yosys, Verilator
- [DigitalJS](https://github.com/tilk/digitaljs): simulador de circuitos en JavaScript pensado para docencia, BSD-2; consume salida de Yosys ([README](https://raw.githubusercontent.com/tilk/digitaljs/master/README.md)). npm 0.14.2; dependencias de la interfaz (jQuery y grafos) por revisar. Candidato para una vista de puertas, pero tendría su propio motor, frente a «toda animación procede de un evento del motor». **Investigar posteriormente.**
- [YoWASP Yosys](https://www.npmjs.com/package/@yowasp/yosys): síntesis Verilog en WASM, ISC, 79,8 MB; el repositorio de GitHub está archivado aunque el paquete tiene versiones nuevas (dónde se mantiene ahora: NO COMPROBADO). **Investigar posteriormente.**
- Verilator: LGPL-3.0 o Artistic-2.0 ([copyright](https://verilator.org/guide/latest/copyright.html)); genera C++ que habría que compilar, así que en navegador exigiría un compilador C++ completo (est.). **Descartar de momento.**

#### Emuladores RISC-V
- **mini-rv32ima** (C, cabecera única, sin dependencias, MIT): arranca Linux nommu; el autor declara ~450 CoreMark en su portátil, cerca de la mitad de QEMU (dato del autor, no medido por nosotros; en WASM sería menor, est.). Sin MMU, implementación incompleta a propósito y A/Zifencei simplificadas. Seguridad: revisar límites de memoria. **Adaptar** (portar a Rust o compilar a WASM; coste bajo, est.).
- **semu** (C, MIT): RV32IMA, S/U, MMU, SBI, virtio. Dependencias de anfitrión (SDL, PortAudio, TAP, dtc); versión navegador NO COMPROBADA. Coste medio (est.). **Investigar posteriormente.**
- **TinyEMU** (C, MIT, [fuente](https://bellard.org/tinyemu/tinyemu-2019-12-21.tar.gz) con `MIT-LICENSE.txt`; SLIRP BSD-2): RV32/64/128, virtio, compilable con Emscripten; el x86 nativo depende de KVM ([readme](https://bellard.org/tinyemu/readme.txt)). Imagen RISC-V de ejemplo: 7,97 MB (HEAD; licencias internas sin revisar, no redistribuir). Base de JSLinux. **Referencia**; alternativa válida a mini-rv32ima si se quiere MMU y disco.
- **rvemu** (Rust, MIT): RV64GC, navegador, demo xv6. RV64, no RV32, y sin push desde 2024. **Referencia** de Rust+WASM.
- **libriscv** (C++, BSD-3): sandbox de programas con llamadas al sistema emuladas, no emulador de máquina completa según su README. **Descartar** para Linux.

#### Compiladores C
| Proyecto | Licencia | Destino RISC-V | Estado | Tamaño | Decisión |
|---|---|---|---|---|---|
| [@yowasp/clang](https://registry.npmjs.org/@yowasp/clang/latest) | paquete ISC; LLVM Apache-2.0 con excepción | no (solo WebAssembly) | repo GitHub archivado, npm activo | 104 MB | Referencia (receta) |
| [@live-codes/clang-wasm](https://registry.npmjs.org/@live-codes/clang-wasm) | MIT + LLVM | NO COMPROBADO | 0.3.0, muy nuevo | ~29 MB de descarga, ~84 MB desempaquetado | Investigar posteriormente |
| [binji/wasm-clang](https://github.com/binji/wasm-clang) | Apache-2.0 | NO COMPROBADO | «alpha demoware», 2023 | repo 51 MB | Descartar |
| [xcc](https://github.com/tyfkda/xcc) | MIT | riscv64 | activo (2026-12-24) | repo 6,5 MB | Investigar posteriormente |
| [chibicc](https://github.com/rui314/chibicc) | MIT | no (x86-64) | sin push desde 2023 | repo 0,9 MB | Descartar |
| TinyCC | LGPL (relicencia MIT parcial, [RELICENSING](https://repo.or.cz/tinycc.git/blob_plain/HEAD:RELICENSING); estado NO COMPROBADO) | riscv64 | NO COMPROBADO | NO COMPROBADO | Descartar |

### Sistemas operativos (4.4)

| Sistema | Licencia | Al redistribuir una imagen | Imagen x86 32 bits oficial más pequeña (HEAD o índice) | ¿Sigue habiendo 32 bits? | Decisión |
|---|---|---|---|---|---|
| Buildroot | Buildroot GPL-2.0+ (manual, NO COMPROBADA la versión exacta); la imagen, la de cada paquete | Fuentes, parches, config y licencias (`legal-info`) | No publica imágenes: se generan | Sí como generador (est.; no verificada la lista de arquitecturas) | **Integrar** |
| Alpine | por paquete (kernel y BusyBox GPL-2.0, musl MIT: NO COMPROBADO paquete a paquete) | Fuentes de todo lo GPL y avisos del resto, de las versiones exactas | `virt` ISO 51 MB; minirootfs 3 MB (sin kernel) ([índice](https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/x86/)) | Sí, 3.25.1 (2026-12-15) | Adaptar (segunda) |
| Debian | por paquete (DFSG) | Igual, con muchos más paquetes | 12 bookworm `mini.iso` 51,4 MB; netinst 12.14.0 687 MB | **Trixie (13) ya no tiene kernel ni instalador i386** ([notas](https://www.debian.org/releases/trixie/release-notes/issues.html)); bookworm con LTS hasta 2028-06-30 ([LTS](https://wiki.debian.org/LTS)) | Descartar |
| Tiny Core | GPL v2 ([FAQ](http://tinycorelinux.net/faq.html)) | Fuentes correspondientes; localizarlas y republicarlas (dónde están: NO COMPROBADO) | `Core` 20,7 MB; `TinyCore` 27,3 MB (v17) ([descargas](http://tinycorelinux.net/downloads.html)) | Sí | Investigar posteriormente |
| FreeDOS 1.4 | kernel GPL-2.0 ([COPYING](https://raw.githubusercontent.com/FDOS/kernel/master/COPYING)); paquetes con licencias variadas (NO COMPROBADO) | Fuentes de lo GPL y revisar paquete a paquete | ZIP LiteUSB 17,7 MB; disquetes 23,6 MB; LiveCD 294 MB ([ibiblio](https://www.ibiblio.org/pub/micro/pc-stuff/freedos/files/distributions/1.4/FD14-LiteUSB.zip)) | Sí (DOS) ([descargas](https://www.freedos.org/download/)) | Investigar posteriormente; mejor imagen propia solo con kernel y shell |
| ReactOS 0.4.16 | GPL-2.0 ([README](https://github.com/reactos/reactos/raw/master/README.md)); componentes con otras (NO COMPROBADO) | Fuentes (hay `ReactOS-0.4.16-src.zip`) y avisos | ZIP i386 198 MB ([SourceForge](https://sourceforge.net/projects/reactos/files/ReactOS/0.4.16/)) | Sí | Investigar posteriormente (pesado, estado alfa: NO COMPROBADO) |
| KolibriOS / ELKS | NO COMPROBADA | NO COMPROBADO | NO COMPROBADO (muy pequeños, est.) | Sí (demos de v86) | Investigar posteriormente |

Imagen Buildroot de demostración de v86: `https://i.copy.sh/buildroot-bzimage68.bin`, 10,1 MB (HEAD). **No reutilizarla**: no comprobé que se publiquen sus fuentes exactas. Imagen Alpine para v86: hay [Dockerfile](https://raw.githubusercontent.com/copy/v86/master/tools/docker/alpine/Dockerfile) oficial sobre `i386/alpine:3.21.0`.

**Windows y firmware propietario:** son software con derechos reservados; no tenemos permiso para redistribuirlos, y que v86 los tenga en sus demos no lo concede. Los términos concretos de Microsoft y de BIOS de fabricantes no se abrieron (NO COMPROBADO). Como mucho, permitir que el usuario cargue localmente una imagen propia.

### Qué falta por comprobar
- Arranque, rendimiento, memoria y tamaño comprimido de todo (no se ejecutó nada).
- Persistencia, snapshots, determinismo y red de v86.
- Licencia de cada paquete de las imágenes; licencias de Wokwi, KolibriOS y ELKS; origen de los `bochs-*.bin`.
- Si algún clang en WASM publicado incluye el backend RISC-V.

---

## Editores, archivos y terminal

Consulta: 24-12-2026. Versiones, licencias, fechas y tamaños salen de `https://registry.npmjs.org/PAQUETE/latest`
(fecha de publicación: `https://registry.npmjs.org/PAQUETE`). El tamaño es el `unpackedSize` de npm, **no** lo
que descarga el navegador, salvo donde se dice «medido». La actividad de los repositorios (commits, incidencias)
está NO COMPROBADA: la última publicación es el único indicador. No se usó la API de GitHub.

### Resumen

| Proyecto | Versión (publicada) | Licencia | Tamaño npm | Decisión |
| --- | --- | --- | --- | --- |
| CodeMirror 6 | view 6.44.5 (24-12-2026) | MIT | view 1,3 MB; 110 kB gzip medido | **Integrar** (ya en la aplicación) |
| Monaco Editor | 0.58.0 (23-11-2026) | MIT | 80 MB; 813 kB gzip medido | Descartar |
| IndexedDB | API web | n/a | 0 | **Integrar** |
| OPFS | API web | n/a | 0 | Investigar posteriormente |
| File System Access API | API web | n/a | 0 | Investigar posteriormente |
| LightningFS | 4.10.5 (31-10-2026) | MIT | 117 kB | Utilizar como referencia |
| BrowserFS | 1.4.3 (07-08-2017) | MIT (según npm) | NO COMPROBADO | Descartar |
| ZenFS (core) | 3.0.0 (10-12-2026) | **LGPL-3.0-or-later** | 771 kB | Descartar |
| isomorphic-git | 1.45.16 (21-12-2026) | MIT | 4,9 MB | Investigar posteriormente |
| xterm.js | 6.0.0 (22-12-2025) | MIT | 5,9 MB | Investigar posteriormente |
| fflate | 0.8.4 (07-12-2026) | MIT | 836 kB | **Integrar** |

### Fichas

Prueba de concepto y medidas: `poc/editor/README.md`.

#### CodeMirror 6
- URL: https://codemirror.net/ · https://registry.npmjs.org/@codemirror/view/latest
- Licencia: MIT, https://raw.githubusercontent.com/codemirror/view/main/LICENSE
- Mantenimiento: publicaciones de sep.-dic. 2026 en sus paquetes. El repositorio declarado en npm es `code.haverbeke.berlin/codemirror/*`.
- Lenguaje y tecnologías: TypeScript según los tipos publicados; módulos ES, gramáticas Lezer o `StreamLanguage`.
- Compatibilidad: su web declara lectores de pantalla, teclado y móvil (https://codemirror.net/). Aquí solo Chrome de escritorio.
- Rendimiento (medido): 110,3 kB gzip; editable en 70 ms (417 ms limitado).
- Seguridad: `npm audit --omit=dev` de la prueba: 0 avisos.
- Dependencias: `@codemirror/*`, `@lezer/*`, `crelt`, `style-mod`, `w3c-keyname`.
- Ventajas: modular, pequeño, ya integrado. Inconvenientes: hay que ensamblar cada función; no trae servicios de lenguaje.
- Integración: extender `apps/web/src/editor`. Coste: bajo (añadir `search` y pestañas). Alternativa: Monaco.

#### Monaco Editor
- URL: https://github.com/microsoft/monaco-editor · https://registry.npmjs.org/monaco-editor/latest
- Licencia: MIT, https://raw.githubusercontent.com/microsoft/monaco-editor/main/LICENSE.txt
- Mantenimiento: Microsoft; última publicación 23-11-2026.
- Lenguaje y tecnologías: generado desde VS Code (README); web workers para servicios de lenguaje; módulos ES (AMD obsoleto).
- Compatibilidad: el README dice que **no** admite navegadores móviles (https://raw.githubusercontent.com/microsoft/monaco-editor/main/README.md). Tiene guía de accesibilidad, no abierta: NO COMPROBADO.
- Rendimiento (medido): 813 kB gzip mínimo, 1140 kB la importación completa; editable en 299 ms (1724 ms limitado).
- Seguridad: `npm audit` avisa (gravedad alta) por `dompurify <=3.4.18` en monaco >=0.54.0-dev; https://github.com/advisories/GHSA-qm7q-q8h9-jg8q (enlace dado por npm, no abierto).
- Dependencias: `marked`, `dompurify`, `@vscode/diff`.
- Ventajas: comparación de cambios, IntelliSense para TS/JSON/CSS/HTML. Inconvenientes: peso, Tab capturado, sin móvil.
- Integración: posible con carga diferida. Coste: medio (workers, sustituir el editor actual y sus breakpoints). Alternativa: CodeMirror.

#### IndexedDB
- URL: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API (modificada 03-04-2025)
- Licencia y dependencias: API del navegador; sin dependencias.
- Tecnologías: base de datos transaccional, asíncrona, mismo origen.
- Límites (https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria, modificada 05-01-2026): por defecto el almacenamiento es «best-effort» y puede desalojarse; Chromium permite hasta el 60 % del disco por origen; Firefox en ese modo, 10 GiB por sitio.
- Seguridad: aislado por origen; sin cifrado propio (NO COMPROBADO en la documentación).
- Rendimiento: NO MEDIDO.
- Ventajas: atomicidad. Inconvenientes: API basada en eventos. Coste: bajo (unas 60 líneas, sin `idb`). Alternativas: OPFS, LightningFS.

#### OPFS
- URL: https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system (modificada 14-07-2025)
- Compatibilidad: Baseline desde marzo de 2023, contexto seguro, disponible en workers. `createWritable`: Baseline desde septiembre de 2025 (https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable, 04-07-2025).
- Tecnologías: sistema de archivos privado del origen, con acceso byte a byte.
- Seguridad: invisible para el usuario y aislado por origen; sujeto a cuota.
- Rendimiento: NO MEDIDO.
- Ventajas: adecuado para discos virtuales grandes. Inconvenientes: sin transacciones sobre varios archivos.
- Coste: medio. Decisión: evaluarlo para el disco de la máquina virtual, no para el proyecto.

#### File System Access API
- URL: https://developer.mozilla.org/en-US/docs/Web/API/File_System_API (21-12-2026) · https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker (11-09-2026)
- Compatibilidad: los selectores (`showOpenFilePicker`) tienen disponibilidad limitada, no son Baseline, son experimentales, exigen contexto seguro y gesto del usuario.
- Seguridad: accede a archivos reales tras permiso; la especificación del proyecto prohíbe el acceso automático.
- Rendimiento y dependencias: NO MEDIDO; ninguna.
- Ventaja: guardar en disco. Inconveniente: no universal. Coste: bajo como mejora opcional. Alternativa (usada en la prueba): `<input type="file">` y descarga.

#### LightningFS
- URL: https://github.com/isomorphic-git/lightning-fs · https://registry.npmjs.org/@isomorphic-git/lightning-fs/latest
- Licencia: MIT, https://raw.githubusercontent.com/isomorphic-git/lightning-fs/main/LICENSE
- Mantenimiento: 31-10-2026. Lenguaje: JavaScript; npm no declara tipos.
- Tecnologías: API tipo `fs` sobre IndexedDB, con caché y mutex entre pestañas (https://raw.githubusercontent.com/isomorphic-git/lightning-fs/main/README.md).
- Compatibilidad: objetivo declarado, navegadores modernos. Rendimiento: NO MEDIDO.
- Seguridad: NO COMPROBADO. Dependencias: `just-once`, `just-debounce-it`, `isomorphic-textencoder`, `@isomorphic-git/idb-keyval`.
- Ventajas: compatible con isomorphic-git. Inconvenientes: interfaz `fs` más amplia de lo necesario; el README no promete transacciones para operaciones compuestas como importar.
- Integración: como implementación adicional de `VirtualFileSystem` si se añade git. Coste: bajo. Alternativa: implementación propia (elegida).

#### BrowserFS
- URL: https://github.com/jvilk/BrowserFS
- Licencia: MIT según https://registry.npmjs.org/browserfs/latest; `LICENSE` en la rama master devolvió 404: texto NO COMPROBADO.
- Estado: **obsoleto**; el README remite a ZenFS (https://raw.githubusercontent.com/jvilk/BrowserFS/master/README.md). Última publicación 2017.
- Tecnologías: TypeScript según tipos; emula `fs` con varios almacenamientos. Dependencias: `pako`, `async`.
- Rendimiento, seguridad, compatibilidad actual: NO COMPROBADO. Coste: no procede. Alternativa: ZenFS.

#### ZenFS
- URL: https://github.com/zen-fs/core · https://zenfs.dev/core (no abierta) · https://registry.npmjs.org/@zenfs/core/latest
- Licencia: LGPL-3.0-or-later (https://raw.githubusercontent.com/zen-fs/core/main/LICENSE.md), con excepción para aplicaciones web en https://raw.githubusercontent.com/zen-fs/core/main/COPYING.md: permite empaquetar si se ofrece el código de la biblioteca. Era MIT antes de la 2.4.0.
- Mantenimiento: 10-12-2026 (`@zenfs/dom` 1.4.0, misma fecha y licencia).
- Tecnologías: emula `fs` de Node; almacenamientos en memoria, IndexedDB y OPFS (`@zenfs/dom`).
- Compatibilidad, rendimiento, seguridad: NO COMPROBADO. Dependencias: `buffer`, `kerium`, `memium`, `utilium`, `eventemitter3`, `@zenfs/streams`, `@types/node`.
- Ventajas: completo. Inconvenientes: copyleft en un proyecto MIT y más superficie. Coste: medio. Alternativa: implementación propia.

#### isomorphic-git
- URL: https://isomorphic-git.org/ (no abierta) · https://registry.npmjs.org/isomorphic-git/latest
- Licencia: MIT, https://raw.githubusercontent.com/isomorphic-git/isomorphic-git/main/LICENSE.md
- Mantenimiento: 21-12-2026; el README dice que lo mantienen dos voluntarios (https://raw.githubusercontent.com/isomorphic-git/isomorphic-git/main/README.md).
- Tecnologías: git en JavaScript puro; necesita un `fs`. Compatibilidad declarada: Chrome 79, Firefox 72, Safari 13, Edge 79.
- Rendimiento y seguridad: NO COMPROBADO. Dependencias: `pako`, `diff3`, `crc-32`, `ignore`, `simple-get` y otras 4.
- Ventajas: historial real. Inconvenientes: clonar desde GitHub exige proxy CORS (un servidor, contrario a «sin backend»).
- Integración: solo historial local. Coste: medio. Alternativa: instantáneas propias.

#### xterm.js
- URL: https://github.com/xtermjs/xterm.js · https://registry.npmjs.org/@xterm/xterm/latest
- Licencia: MIT, https://raw.githubusercontent.com/xtermjs/xterm.js/master/LICENSE
- Mantenimiento: 6.0.0 del 22-12-2025. Lenguaje: TypeScript según tipos. Sin dependencias.
- Compatibilidad: últimas versiones de Chrome, Edge, Firefox y Safari; tiene modo para lector de pantalla (https://raw.githubusercontent.com/xtermjs/xterm.js/master/README.md).
- Rendimiento y seguridad: NO COMPROBADO.
- Ventajas: estándar de terminal web. Inconvenientes: no es un intérprete; necesita una máquina detrás.
- Integración: consola serie de la máquina virtual. Coste: bajo. Alternativa: NO COMPROBADA. No forma parte de esta prueba.

#### fflate
- URL: https://github.com/101arrowz/fflate · https://registry.npmjs.org/fflate/latest
- Licencia: MIT, https://raw.githubusercontent.com/101arrowz/fflate/master/LICENSE
- Mantenimiento: 07-12-2026. Lenguaje: TypeScript según tipos. Sin dependencias.
- Seguridad: no impone límites por sí mismo; los pone `poc/editor/src/project-zip.ts`, con pruebas.
- Ventajas: pequeño, descompresión por fragmentos. Inconvenientes: el lector por fragmentos ignora el directorio central del ZIP.
- Alternativas (MIT o BSD): `jszip` 3.10.2 (MIT o GPL-3.0), `@zip.js/zip.js` 2.28.1 (BSD-3-Clause), no probadas. Coste: bajo.
