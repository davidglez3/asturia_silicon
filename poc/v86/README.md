# Prueba de concepto: Linux en v86 dentro del navegador

Aislada del resto del proyecto. Es un PC **x86 de 32 bits emulado**, no el motor educativo RISC-V.

## Ejecutar

```bash
cd poc/v86
npm ci
npm run assets    # obtiene las imágenes oficiales, verifica SHA-256 y genera public/vm/
npm run build
npm run serve     # http://localhost:4730
npm test          # Playwright con el Chrome instalado
npm run measure   # escribe results/ (usa PowerShell para medir memoria: solo Windows)
```

## La imagen

`scripts/assets.mjs` descarga de `dl-cdn.alpinelinux.org` (v3.25, x86) la ISO `alpine-virt-3.25.1` y el `minirootfs`
(57 MB) en `images/alpine/`, y la BIOS del repositorio de v86 en `images/v86-bios/`. De la ISO extrae solo el núcleo;
convierte el minirootfs en un initramfs añadiendo `guest/init`. Nada de la imagen se ejecuta fuera del emulador.
Alpine retira versiones antiguas del CDN: si la descarga falla, habrá que actualizar versión y sumas.
Licencias y obligaciones: [LICENCIAS.md](LICENCIAS.md).

## Diseño

- `src/VirtualMachine.ts`: arrancar, pausar, reanudar, reiniciar, apagar, guardar, restaurar, teclado y salida serie;
  RAM de 128, 256 o 512 MiB (límites comprobados).
- `src/vm.worker.ts`: v86 corre en un **Web Worker** (ejecuta la CPU en el hilo que lo crea). Nada del emulador se
  descarga hasta pulsar «Encender». Apagar termina el worker; reiniciar crea una máquina nueva (arranque en frío).
- Red: sin tarjeta (`net_device: { type: 'none' }`; por defecto v86 crea una NE2000) y sin adaptador de red. Además,
  `vite preview` envía una CSP que impide peticiones a otros orígenes; **al publicar habrá que configurar esa cabecera**.
- Salida y teclado por puerto serie (`ttyS0`). No se muestra la pantalla VGA.

## Sin conexión

`public/sw.js` guarda lo que la página descarga. Los archivos de la máquina solo se guardan al encenderla por primera vez.
`tests/offline.spec.ts` apaga el servidor de verdad, recarga y vuelve a arrancar Linux.

## Navegadores

`npm test` usa el Chrome instalado y Firefox. Para tener Firefox sin instalarlo en el sistema:

```bash
export PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers
npx playwright install firefox
```

## Comprobado (tests/vm.spec.ts)

Arranque hasta `asturia#`; `uname -a` → `Linux asturia 7.3.9-0-virt #1-Alpine SMP PREEMPT_DYNAMIC … i686 Linux`;
`suma=5555`; crear y leer un archivo; en `/sys/class/net` solo `lo`; en pausa no cambian ni la salida ni el contador
de instrucciones; tras restaurar vuelve el archivo borrado; tras reiniciar desaparece; ninguna petición a otro origen
ni error de consola; `fetch` a otro origen bloqueado.

## Medidas

En `docs/audit/BASELINE_RENDIMIENTO.md`, con el método y las condiciones.

## Límites

- **64 MiB no arranca** (sin ninguna salida en 90 s): v86 coloca el initramfs en la marca de 64 MiB (`src/kernel.js:48-51`).
- Con 128 MiB, el invitado ve 91 MiB.
- Solo x86 de 32 bits, una CPU; no hay x86-64.
- Sin disco: los archivos viven en RAM y se pierden al apagar o reiniciar. El estado guardado vive solo en la pestaña
  (sin IndexedDB ni exportación) y solo vale para la misma RAM, imágenes y versión de v86.
- Terminal mínima: sin posicionamiento de cursor (no sirve para `vi` o `top`), sin ratón. Pegar y teclado móvil sin probar.
- La RAM del estado incluye todo lo que se haya escrito en la máquina: tratarlo como dato sensible si se exporta.
- Un estado importado de terceros sería entrada no fiable para el analizador de v86: no se ha evaluado.
- Probado en Chrome 158 y Firefox 162 de escritorio. Edge, Safari y móviles, no.

## Instrumentación para explicaciones (v86 `3d290f2`)

API pública (`v86.d.ts`): `read_memory`/`write_memory` (memoria física), `get_instruction_counter` (32 bits, da la vuelta),
`save_state`, `stop`/`run`, eventos de serie, pantalla, IDE y red.

Interna, sin garantías (`emulator.v86.cpu`, nombres sin minificar en el paquete publicado):

- Registros: `reg32`, `instruction_pointer`, `flags`, `cr`, `cpl`, `sreg` (`src/cpu.js:82-204`). **Probado en Node** con la
  máquina detenida: se leyeron EIP, los 8 registros, CR0 = `0x80050033`, CR3 y CPL. `flags` en crudo puede estar incompleto
  porque v86 calcula indicadores de forma diferida.
- E/S: envolver `cpu.io.ports[p].write8` (`src/io.js:135`, `:312`). Probado: 30 escrituras en `0x3F8` con `echo hola`.
- `cpu-event-halt` (`src/browser/starter.js:68`) solo se emite en una parada definitiva (`src/rust/cpu/instructions.rs:2210`).
- Interrupciones y excepciones: `cpu_exception_hook` solo en la compilación de depuración (`src/rust/cpu/cpu.rs:2447-2448`);
  no hay eventos de interrupciones en la versión normal.
- **No hay puntos de interrupción ni ejecución paso a paso** en la API, y el JIT ejecuta bloques. Harían falta cambios en
  v86 (Rust) y compilarlo nosotros. `get_instruction_stats` necesita la compilación con `profiler` (`Makefile:229-236`).
