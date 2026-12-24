# Informe del primer entregable

2026-12-24. Escrito antes del commit local que lo guarda, sobre `b9975f0` ([[CHECKPOINT_ENTREGABLE_01]]). No se ha publicado ni desplegado nada.

## 1. Resumen ejecutivo

**El entregable cumple los criterios de aceptación, con límites declarados.** No queda ningún hallazgo crítico ni alto abierto.

- La placa es una micro-ATX de 24,4 cm y supera la revisión gráfica independiente.
- Linux arranca en el navegador, en una prueba aparte de la aplicación.
- El editor con archivos supera sus pruebas con RISC-V, C y Rust.
- La auditoría técnica fue primero **no apta**, con 4 hallazgos altos. Se corrigieron y el mismo revisor los volvió a atacar: apto.

Los 7 defectos medios de esa segunda pasada están corregidos y comprobados por la sesión principal, **no por los revisores**.

## 2. Funcionalidades verificadas

| Funcionalidad | Cómo |
|---|---|
| Aplicación: motor, laboratorios, cinco escalas | 166 pruebas unitarias y 74 en Chrome, sin errores de consola |
| Placa navegable, giro, aislar, móvil y tableta | Pruebas y capturas |
| Linux: arranque, órdenes, archivos, reinicio, guardar y restaurar | Chrome y Firefox |
| Linux con el servidor apagado | Chrome y Firefox |
| Editor: árbol, crear, renombrar, borrar, recargar, exportar e importar | Chrome y Firefox |
| Ordenador completo en 3D | Una prueba en Chrome. Ilustrativo |

Linux, el editor con archivos y el ordenador completo **son pruebas de concepto: no están en la aplicación**.

## 3. Archivos

Unos 26 modificados y el resto nuevos; `crates/` no ha cambiado y el WASM recompilado es idéntico byte a byte.

| Zona | Contenido |
|---|---|
| `apps/web/src/rendering/` | `hardware.ts`, `pcb.ts`, `materials.ts`, `stage.ts`, `view.ts`, `labels.ts` y otros |
| `apps/web/src/components/`, `lab/` | `Boundary.tsx` nuevo, vista 3D, transistores |
| `apps/web/src/simulator/activity.ts` | Origen de los datos adelantados |
| `apps/web/tests/`, `bench/` | Pruebas nuevas, mediciones y capturas |
| `poc/v86`, `poc/editor`, `poc/graphics` | Pruebas de concepto |
| `docs/` | Arquitectura, investigación, auditoría, línea base y capturas |
| `.claude/agents/` | Contratos de los agentes del proyecto |

La lista exacta la da `git status`.

## 4. Decisiones de arquitectura

ADR-012 a ADR-018, en `docs/project/DECISIONS.md`. **Siguen propuestas: falta tu aceptación.**

| ADR | Decisión |
|---|---|
| 012 | Motor educativo y máquina virtual, separados y sin estado común |
| 013 | v86 primero; Linux en RISC-V, después |
| 014 | Eventos del motor con origen y destino |
| 015 | Geometría por código |
| 016 | CodeMirror, IndexedDB y `.astur-silicon` |
| 017 | Explicaciones validadas contra los eventos |
| 018 | No reorganizar el repositorio |

ADR-014 gana urgencia: deducir conexiones a partir del texto ya produjo un dato falso.

## 5. Proyectos externos

- **Adoptar:** Three.js, CodeMirror con sus gramáticas de C y Rust, fflate y v86. Más adelante, Buildroot; glTF Transform, solo si aparece un GLB.
- **Adaptar:** formato de Konata, Alpine en local y mini-rv32ima.
- **Inspirarse:** PC Anatomy, Ripes, QEMU, Digital y otros.
- **Descartar:** Monaco, ZenFS, BoardUI de midub (AGPL), Draco y container2wasm, entre otros.

Versiones, licencias, riesgos y alternativas: [[COMPARATIVA_PROYECTOS]] y [[LICENCIAS]].

## 6. Capturas definitivas

En `docs/visual/capturas/iteracion-3/`: 01 cenital, 02 isométrica, 03 CPU y VRM, 04 RAM, 05 chipset y PCIe, 06 nivel de placa, 07 conectores, 08 pistas y soldaduras, 09 chip, 10 arquitectura, 11 escritorio, 12 móvil, 13 tableta, 14 MOSFET y 15 FinFET.

En `docs/visual/capturas/comparativas/`: `placa-tres-iteraciones.jpg` (original e iteraciones 1, 2 y 3) e `iteracion-3-resumen.jpg`.

## 7. Resultado de las pruebas

Última pasada completa, tras el último cambio de código:

| Batería | Resultado |
|---|---|
| Rust: formato y Clippy | Sin avisos |
| Rust: pruebas | 113 de 113 |
| WASM | Compila |
| Web: tipos y oxlint | Sin errores |
| Web: unitarias | 166 de 166 |
| Web: navegador, Chrome | 74 de 74 |
| Editor: unitarias | 33 de 33 |
| Editor: navegador | 24 de 24 (12 en Chrome y 12 en Firefox) |
| v86 | 7 superadas y 1 omitida |
| Ordenador completo | 1 de 1 |

La omitida es quedarse sin espacio en Firefox, que no deja provocarlo desde la prueba. En Chrome pasa.

**Fallos por el camino y su causa.** Cuatro pruebas existentes cambiaron:

| Prueba | Causa | Cambio |
|---|---|---|
| Conexiones en el pipeline | Exigía el dato falso del `STORE` | Exige el correcto |
| La luz no tiembla | Diferencia de 1 nivel de 255 al acabar un fundido | Admite 1 nivel. Con el temblor provocado falla 3 de 3 |
| Movimiento reducido | El contador pasó a incluir las imágenes que solo afinan | Cuenta las que cambian, con el mismo límite |
| Reglas de dependencia | No veía algunas formas de importar | Más estricta |

`npm audit`: 1 aviso alto en la web (`tar`, por `wasm-pack`) y 2 en el editor (alto y moderado, `dompurify`, por el Monaco de la comparativa). Los tres están en herramientas que no se distribuyen.

## 8. Rendimiento

Ryzen 7 5800H, Chrome 158, servidor local, sin tiempo de red. Método y detalle: [[BASELINE_RENDIMIENTO]].

| Simulador | Mediana | p95 |
|---|---|---|
| Interactivo | 203 ms | 209 ms |
| Editor listo | 160 ms | 166 ms |
| Placa visible | 559 ms | 575 ms |
| Coste de una imagen | 10,9 ms | 11,5 ms |
| Imágenes por segundo, moviendo la cámara | 102,6 | — |
| Multiciclo, millones de ciclos/s, con 3D | 7,17 | — |
| Pipeline, millones de ciclos/s, con 3D | 3,26 | — |

Peso inicial de 500 KB con gzip y 17,3 KB bajo demanda. Memoria: 13,4 MB de JavaScript y 1,19 MB de WASM.

| Máquina virtual, 128 MiB | |
|---|---|
| Arranque en Chrome | 4,47 s |
| Arranque en Firefox | 3,64 a 3,67 s |
| Memoria del proceso, Chrome | 413 MiB |
| Descarga al encender | 12,5 MB |

## 9. Hallazgos de las auditorías

Dos agentes Opus que no escribieron el código, con dos pasadas cada uno.

| Auditoría | Primera pasada | Segunda pasada |
|---|---|---|
| Gráfica | Apta con reservas: 0 altos, 6 medios, 9 bajos | Apta: 0 altos, 3 medios |
| Técnica | **No apta:** 4 altos, 4 medios, 6 bajos, 1 mejora | Apta: 0 altos, 4 medios |

### Altos, resueltos y verificados por el revisor

| Id | Hallazgo | Estado |
|---|---|---|
| T1 | Página en blanco si fallaba la descarga de un laboratorio | Resuelto; prueba nueva |
| T2 | Conexiones falsas en `STORE` con forwarding | Resuelto; el revisor lo atacó con 720 ejecuciones aleatorias y 0 errores |
| T3 | Editor: el texto acababa en otro archivo | Resuelto en la segunda corrección; prueba nueva |
| T4 | Editor: se perdía lo escrito al renombrar | Resuelto; el cursor, en la segunda corrección |

### Medios de la segunda pasada, corregidos después

Vista equivocada al pedir una escala desde el esquema; aviso falso de «guardada» al actualizar v86; cambio de pestaña mientras se escribe; cursor al renombrar; etiquetas a 900–1.000 px; leyenda cortada en tableta y buses marrones en la placa.

Todos tienen prueba o captura, salvo el aviso de v86 al actualizar de versión: está corregido, **sin una prueba que lo repita**.

### Bajos abiertos

- 103 pistas pasan bajo varios contactos; casi todo queda oculto.
- El nombre de un condensador (EC16) queda medio tapado por la ranura x16, y EC22 no se imprime.
- El aviso temporal de escala tapa unos segundos la tabla inferior.
- En móvil, la leyenda de la arquitectura obliga a desplazarse, y el número de «Resultado» cae junto a su bloque.
- «Qué estoy viendo» tapa parte del reloj a 1.366 × 768.
- En RV32I, el inspector habla de seis líneas de control y se dibujan dos.

### Mejora futura

La pantalla y las ranuras x1 quedarían bajo una tarjeta gráfica de doble ranura.

## 10. Limitaciones

- **Edge, Safari y móviles reales, sin probar.** La aplicación principal solo se ha probado en Chrome.
- Sin lector de pantalla.
- v86 es x86 de 32 bits. **Ningún Windows se ha probado ni se distribuye.**
- C y Rust se editan, no se compilan.
- Dos pestañas sobre el mismo proyecto del editor: gana la última que guarda.
- La placa es ilustrativa: sus pistas no forman un circuito real.

## 11. Riesgos

| Riesgo | Nivel | Respuesta |
|---|---|---|
| Todo el trabajo está sin commit, en un solo equipo | Alto | Autorizar un commit en una rama |
| Publicar la imagen de Linux obliga a ofrecer sus fuentes | Medio | Imagen propia con Buildroot antes de distribuir |
| Faltan los avisos de licencia en la compilación | Medio | Añadirlos antes de publicar |
| Conexiones deducidas del texto | Medio | ADR-014 |
| El importador recibe archivos ajenos | Medio | Revisión de seguridad antes de integrarlo |

El primero es un riesgo del proyecto, no un hallazgo de auditoría.

## 12. Próxima fase recomendada

1. Tu validación visual y la aceptación de ADR-012 a ADR-018.
2. Commit en una rama, si lo autorizas.
3. Eventos del motor con origen y destino (ADR-014), porque de ellos dependen las explicaciones.
4. Integrar el editor con archivos, tras revisar la seguridad del importador.
5. Linux en la aplicación, con imagen propia.
