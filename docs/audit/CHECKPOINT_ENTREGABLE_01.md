# Punto de control del primer entregable

| | |
|---|---|
| Fecha | 2026-12-24 |
| Commit base | `b9975f0`, igual que `origin/main` |
| Rama | `checkpoint/entregable-01-integral`, solo local |
| Commit | El que contiene este archivo: `git log -1 -- docs/audit/CHECKPOINT_ENTREGABLE_01.md` |

Guarda el trabajo; no publica nada. Informe completo: [[INFORME_ENTREGABLE_1]].

## Alcance

Rediseño gráfico de la aplicación, tres pruebas de concepto, investigación de proyectos externos, arquitectura propuesta y auditorías. El motor en Rust (`crates/`) **no cambia**.

## Integrado en la aplicación (`apps/web`)

- Placa micro-ATX navegable, chip, arquitectura funcional y transistores MOSFET y FinFET en 3D.
- Aislar piezas, giro, cambio entre esquema y 3D, y versión para móvil y tableta.
- Conexiones de datos adelantados correctas en el pipeline.
- Aviso con reintento si no se puede descargar un laboratorio.

## Solo prueba de concepto (`poc/`)

La aplicación no importa nada de `poc/`.

| Prueba | Qué demuestra | Qué falta para integrarla |
|---|---|---|
| `poc/v86` | Linux x86 de 32 bits en el navegador, también sin servidor | Imagen propia con sus fuentes, cabecera de seguridad y terminal completa |
| `poc/editor` | Varios archivos, IndexedDB, exportar e importar; edita RISC-V, C y Rust | Revisión de seguridad del importador. No compila C ni Rust |
| `poc/graphics` | Torre completa en 3D, ilustrativa | Construcción por etapas y niveles de detalle |

## Pruebas

Repetidas sobre este código el 2026-12-24, justo antes del commit:

| Comprobación | Resultado |
|---|---|
| `git diff --check` | Sin avisos |
| `cargo fmt --check`, Clippy con `-D warnings` | Sin avisos |
| `cargo test --workspace` | 113 superadas, 0 fallidas |
| WASM recompilado | Idéntico, SHA-1 `ff8e39dace9baa7d4f86f611b74418d673411b29` |
| Aplicación: tipos y oxlint | Sin errores |
| Aplicación: unitarias | 166 superadas de 166 |
| Aplicación: navegador | 74 superadas de 74 |
| Editor: tipos y unitarias | Sin errores; 33 superadas de 33 |
| Editor: navegador | 24 superadas de 24: 12 en Chrome y 12 en Firefox |
| Máquina virtual | 7 superadas y 1 omitida, de 8 |
| Ordenador completo | 1 superada de 1 |
| Compilación de producción | Correcta en las cuatro páginas |

**Omitida:** «sin sitio para guardar, la máquina arranca igual», en Firefox, que no deja provocar la falta de espacio desde la prueba. En Chrome pasa.

**Sin prueba propia:** el aviso de «guardada» de la máquina virtual tras cambiar de versión.

Las correcciones de los últimos 7 defectos medios las comprobó la sesión principal, no los revisores independientes.

## Navegadores

| Navegador | Aplicación | Editor | Linux | Ordenador 3D |
|---|---|---|---|---|
| Chrome 158.0.8127.108 | Probado | Probado | Probado | Probado |
| Firefox 162.0.1 | No | Probado | Probado | No |
| Edge, Safari, móviles reales | No | No | No | No |

## Rendimiento

No se ha vuelto a medir para este punto de control. Cifras, método y condiciones: [[BASELINE_RENDIMIENTO]]; salida original: `docs/audit/datos/`.

| | |
|---|---|
| Aplicación interactiva, mediana | 203 ms |
| Placa visible, mediana | 559 ms |
| Cámara en movimiento | 102,6 imágenes por segundo |
| Linux en Chrome, 128 MiB, mediana | 4,47 s |
| Primera visita, con gzip | 500 KB |

Servidor local, sin red. Las medidas de Linux en Chrome son anteriores a los últimos arreglos de su funcionamiento sin conexión.

## Limitaciones

- Ningún Windows se ha ejecutado. v86 no admite sistemas de 64 bits.
- Sin lector de pantalla ni medición de contraste.
- Dos pestañas con el mismo proyecto del editor: gana la última que guarda.
- La placa es ilustrativa: sus pistas no forman un circuito real.

## Defectos bajos pendientes

- 103 pistas pasan bajo varios contactos; casi todo queda oculto.
- EC16 queda medio tapado por la ranura x16 y EC22 no se imprime.
- El aviso temporal de escala tapa unos segundos la tabla inferior.
- En móvil, la leyenda de la arquitectura obliga a desplazarse y un número cae sobre un cable.
- En tableta, «Ejecutar» queda más abajo al mostrar la leyenda.
- «Qué estoy viendo» tapa parte del reloj a 1.366 × 768.
- En RV32I, el inspector habla de seis líneas de control y se dibujan dos.
- En un acierto de caché no se muestra de dónde sale la dirección.

## Decisiones propuestas

ADR-012 a ADR-018, **sin aceptar** en el momento del commit: [[REVISION_ADR_012_018]]. Su resolución posterior está al final.

## Dependencias externas y licencias

`apps/web` no gana dependencias. Las de `poc/` están fijadas en sus `package-lock.json`; las principales:

| Dependencia | Licencia | Dónde |
|---|---|---|
| v86 0.5.494 | BSD-2 | `poc/v86` |
| CodeMirror 6 y gramáticas de C y Rust, fflate | MIT | `poc/editor` |
| Monaco 0.58.0, solo para comparar | MIT | `poc/editor/bench` |
| glTF Transform y Meshoptimizer, solo para comparar | MIT | `poc/graphics` |

`npm audit`, medido antes en el mismo día: 1 aviso alto en la aplicación (`tar`, por `wasm-pack`) y 1 alto y 1 moderado en el editor (`dompurify`, por Monaco). Son herramientas que no se distribuyen.

El commit no contiene firmware, núcleos, imágenes de sistemas ni modelos 3D: la geometría se genera por código. Detalle: [[LICENCIAS]] y `poc/v86/LICENCIAS.md`. Falta el archivo de avisos de las dependencias antes de publicar.

## Fuera del commit

| Qué | Cómo recuperarlo |
|---|---|
| `target/`, `node_modules/`, `dist/`, `apps/web/src/wasm/` | Se generan al compilar |
| `poc/v86/images/`, `poc/v86/public/vm/` | `npm run assets`; Alpine puede retirar esa versión |
| `poc/v86/.browsers/` | `npx playwright install firefox` |
| `poc/graphics/public/pc.glb` | `node make-glb.mjs` |
| `poc/v86/results/`, `test-results/` | Se generan al medir o probar |

## Reproducir

Hace falta Rust con `wasm32-unknown-unknown`, Node.js y Chrome. `apps/web` va primero: `poc/graphics` usa sus herramientas.

```bash
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

cd apps/web && npm ci && npm run wasm
npm run typecheck && npm run lint && npm test && npm run build && npm run e2e

cd ../../poc/v86 && npm ci && npm run assets && npm run build
export PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers
npx playwright install firefox
npm test

cd ../editor && npm ci && npm run typecheck && npm test && npm run e2e
cd ../graphics && npm ci && npm run build && npx playwright test
```

Las mediciones se repiten con las órdenes de [[BASELINE_RENDIMIENTO]].

## Después del punto de control

Añadido el 2026-12-24, tras el commit `0b03242`. Lo anterior describe ese commit y no se ha modificado, salvo la remisión a esta sección.

| ADR | Resolución del usuario |
|---|---|
| 012, 013, 014, 016 | Aceptadas con condiciones |
| 015 | Modificada: geometría procedural y modelos externos |
| 017 | Implementación aplazada; contrato de eventos primero |
| 018 | Aceptada |

- **Aprobación visual de la placa por el usuario: pendiente.** El «apto» de la auditoría gráfica no la sustituye.
- Los cambios son solo de documentos y datos de medición. No se ha implementado nada. Después se guardaron en un segundo commit local, `2ae0f34`.
- Mediciones añadidas en `docs/audit/datos/`: `motor-traza` y `linux-observabilidad`, cada una con su salida (`.txt`) y el script que la repite (`.mjs`).
- Condiciones y texto completo: [[DECISIONS]]. Efecto en el plan: [[ROADMAP_INTEGRAL]].
