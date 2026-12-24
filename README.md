# AsturIA Silicon

Simulador interactivo de arquitectura de computadores para el navegador. Escribe un programa en ensamblador y observa registros, memoria y buses en cada microfase, en un esquema 2D o en una placa 3D.

El motor es determinista, está escrito en Rust y se ejecuta como WebAssembly en un Web Worker. No necesita servidor.

**Estado:** completas las fases 1 a 10 del [plan](docs/project/ROADMAP.md): simulador, vista 3D, pipeline, cachés, periféricos, interrupciones, puertas lógicas y transistores. Queda RV32I (11).

## Requisitos

- Rust estable con el target `wasm32-unknown-unknown` (`rustup target add wasm32-unknown-unknown`)
- Node.js 22 o posterior
- Google Chrome, solo para las pruebas de navegador

## Puesta en marcha

```sh
cd apps/web
npm install
npm run wasm     # compila el motor; repetir si cambia el código Rust
npm run dev      # http://localhost:5173
```

`npm run build` genera la web estática en `apps/web/dist`.

## Comprobaciones

```sh
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

cd apps/web
npm run typecheck
npm run lint
npm test
npm run build && npm run e2e
```

## Estructura

| Carpeta | Contenido |
|---|---|
| `crates/silicon-core` | Máquina: CPU, memoria, bus, señales y eventos |
| `crates/silicon-asm` | Ensamblador |
| `crates/silicon-wasm` | Frontera con JavaScript |
| `apps/web` | Worker, interfaz, esquema 2D y escena 3D |
| `examples` | Programas de ejemplo con su resultado esperado |

## Documentación

- [Arquitectura](docs/architecture/ARCHITECTURE.md), [ISA v1](docs/architecture/ISA_V1.md), [pipeline](docs/architecture/PIPELINE.md), [puertas](docs/architecture/LOGIC.md), [transistores](docs/architecture/CMOS.md), [cachés y periféricos](docs/architecture/HARDWARE.md), [protocolo WASM](docs/architecture/WASM_PROTOCOL.md) y [modelo visual](docs/architecture/RENDERING_MODEL.md)
- [Pruebas](docs/testing/TEST_STRATEGY.md) y [mediciones](docs/performance/BENCHMARKS.md)
- [Decisiones](docs/project/DECISIONS.md), [roadmap](docs/project/ROADMAP.md) y [progreso](docs/project/PROGRESS.md)
- [Despliegue en Vercel](docs/deployment/VERCEL.md)

## Limitaciones

- La arquitectura es educativa y propia: no ejecuta código de procesadores reales.
- Los ciclos ordenan lo que ocurre, pero no predicen tiempos físicos.
- No hay cachés, periféricos ni interrupciones.
- La forma y el tamaño de las piezas son conceptuales. No se simula electricidad.

## Licencia

[MIT](LICENSE)
