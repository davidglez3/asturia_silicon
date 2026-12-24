# Línea base de rendimiento

Medida el 2026-12-24 sobre la compilación de producción sin publicar. Todo lo de esta página es **Confirmado mediante prueba**, salvo donde se indique. Salida original de cada medición: `docs/audit/datos/` (`v86-chrome.json` es la copia de `poc/v86/results/medidas.json`, que git ignora).

## Condiciones

| | |
|---|---|
| Equipo | AMD Ryzen 7 5800H, gráficos integrados Radeon, 15,4 GiB, Windows 11 (10.0.26300) |
| Navegador | Chrome 158.0.8127.108, sin ventana, con la tarjeta gráfica real (Direct3D 11). La fila de Firefox usa la versión 162.0.1 |
| Página | 1440 × 900, densidad 1, perfil nuevo en cada carga |
| Servidor | Local: **no incluye el tiempo de red** |
| Otros procesos | Ninguna otra prueba a la vez; el escritorio seguía en uso normal |

Una medición solo es comparable con otra hecha con el mismo método, equipo y navegador. Las cifras de `BENCHMARKS.md` usaban una ventana visible y otra forma de contar: **no se comparan con estas**.

## Simulador

```bash
cd apps/web && npx vite build
node bench/baseline.mjs startup    # peso y arranque, 9 cargas
node bench/baseline.mjs speed      # motor, 5 tramos de 0,9 s por caso
node bench/baseline.mjs drawing    # escena y memoria
```

### Peso, con gzip de nivel 9

| | KB |
|---|---|
| Primera visita, con la placa 3D | 500 |
| — de ellos, WASM del motor | 109,2 |
| Bajo demanda: puertas y transistores | 17,3 |

### Arranque

| Desde el inicio de la navegación, ms | Mediana | p95 | Mín.–máx. |
|---|---|---|---|
| Editor listo para escribir | 160 | 166 | 157–166 |
| Interactivo: «Listo para ejecutar» | 203 | 209 | 200–209 |
| Placa visible y utilizable | 559 | 575 | 543–575 |
| Placa con todos los detalles | 1.456 | 1.539 | 1.372–1.539 |
| Todo preparado, incluido el chip | 1.841 | 1.983 | 1.745–1.983 |
| Tarea más larga del hilo principal | 90 | 105 | 89–105 |

Con nueve muestras, el p95 es el máximo.

### Dibujo de la placa

| | Media | p95 | Muestras |
|---|---|---|---|
| Cámara en movimiento: imágenes por segundo | 102,6 | — | 357 |
| Cámara en movimiento: ms entre imágenes | 9,7 | 11,4 | 357 |
| Coste de una imagen, código y tarjeta gráfica, ms | 10,9 | 11,5 | 213 |
| — solo el código, ms | 1,5 | 1,8 | 213 |
| Programa a velocidad máxima: imágenes por segundo | 30,8 | — | 107 |
| Programa a velocidad máxima: ms entre imágenes | 32,4 | 34,7 | 107 |
| En pausa: imágenes dibujadas en 2 s | 0 | — | — |

- **Solo se cuentan imágenes de verdad**, no los avisos del navegador, que en este equipo llegan 300 veces por segundo aunque no se dibuje nada.
- El coste con la tarjeta gráfica se mide leyendo un píxel tras cada imagen. Esa espera frena la página, así que se hace en una pasada aparte.
- Las 30 imágenes por segundo con el programa en marcha son **un límite elegido**, para no quitar procesador al motor.

### Motor, a velocidad máxima

| Millones de ciclos por segundo | Con el esquema | Con la placa 3D |
|---|---|---|
| Multiciclo, V1 | 7,34 (7,26–7,40) | 7,17 (7,05–7,20) |
| Multiciclo, RV32I | 7,92 (7,62–7,96) | 7,66 (7,46–7,69) |
| Pipeline, V1 | 3,54 (3,34–3,62) | 3,26 (2,99–3,37) |

Mediana y extremos. Programa: bucle de suma, escritura en memoria y salto, sin esperas de memoria. La vista 3D resta entre un 2 y un 8 %. **El pipeline varía entre pasadas:** en el mismo día, con el mismo WASM byte a byte, ha dado medianas entre 2,6 y 3,5. No se deben leer mejoras ni regresiones menores que eso.

### Coste de guardar eventos

Motor solo, en Node y sin navegador: **no se compara con la tabla anterior**. Cinco procesos, seis tramos de 200 ms por caso, en orden aleatorio.

```bash
node docs/audit/datos/motor-traza.mjs    # salida guardada en motor-traza.txt
```

| Millones de ciclos por segundo | Sin guardar | Guardando 256, como la aplicación | Coste, mediana | Entre procesos |
|---|---|---|---|---|
| Multiciclo, V1 | 18,00 | 14,55 | 19,5 % | 19,0–20,1 % |
| Multiciclo, RV32I | 19,22 | 15,09 | 20,9 % | 20,4–22,3 % |
| Pipeline, V1 | 5,98 | 5,25 | 12,0 % | 10,7–13,6 % |
| Pipeline, RV32I | 6,55 | 5,68 | 13,7 % | 11,7–14,5 % |

**Qué mide:** la diferencia entre guardar cada evento en un anillo de 256 y no guardarlo. Los dos casos usan el mismo motor, programa, memoria y periféricos.

**Qué no incluye:** «sin guardar» no es «sin instrumentar». El motor sigue llamando al registro y numerando eventos, así que el coste total de tener eventos no se conoce. Tampoco incluye leerlos ni enviarlos.

| Otras medidas | |
|---|---|
| Leer 256 eventos desde JavaScript, sin descodificarlos | 6,9 µs |
| Memoria WASM: 65.536 eventos llenos | De 1,25 a 6,38 MiB, contando la propia máquina |

**Sin medir:** efecto en las imágenes por segundo, latencia de una orden en la aplicación, cachés activadas, otros programas y otros equipos. Es un solo bucle de tres instrucciones: **no es una garantía de rendimiento**.

### Memoria

| | MB |
|---|---|
| JavaScript del hilo principal, tras recolectar | 13,4 |
| Memoria WASM del motor, con 64 KiB de RAM simulada | 1,19 |

## Máquina virtual

Otra página, otro motor y otra memoria: **no se suma ni se compara con lo anterior**.

```bash
cd poc/v86 && npx vite build
REPEATS=3 npm run measure          # Chrome; la memoria solo se mide en Windows
PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node scripts/firefox.mjs
```

| Chrome, mediana de 3 (mín.–máx.) | 128 MiB | 256 MiB | 512 MiB |
|---|---|---|---|
| Arranque de Linux hasta el intérprete, s | 4,47 (4,44–4,68) | 4,50 (4,41–4,65) | 4,57 (4,50–4,66) |
| Memoria del proceso de la pestaña, MiB | 413 | 542 | 795 |
| — antes de encender, MiB | 75 | 75 | 77 |
| Guardar el estado, ms | 43 | 64 | 114 |
| Restaurarlo, ms | 74 | 60 | 69 |
| Tareas largas en el hilo principal | 0 | 0 | 0 |

Firefox, 128 MiB, tres arranques: 3,64, 3,67 y 3,67 s. Su memoria no se ha medido.

| Descarga de la máquina | KB, gzip |
|---|---|
| Emulador v86, código y WASM | 462 |
| Firmware SeaBIOS y VGABIOS | 82 |
| Núcleo de Linux | 8.398 |
| Sistema de archivos inicial | 3.571 |
| **Total, solo al pulsar «Encender»** | **12.513** |

## Sin medir

Red real, móviles, Edge, Safari, equipos sin tarjeta gráfica moderna, consumo de energía y memoria de la tarjeta gráfica.
