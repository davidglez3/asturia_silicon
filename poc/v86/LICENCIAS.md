# Licencias de la prueba de concepto v86

Comprobadas el 24-12-2026 en las fuentes primarias. No es asesoramiento legal.

## Componentes que se sirven al navegador

| Componente | Versión / origen | Licencia | Dónde se ha leído |
|---|---|---|---|
| v86 (JS y `v86.wasm`) | npm `v86@0.5.494`, versión interna `+g3d290f2` | BSD-2-Clause | `node_modules/v86/LICENSE` y `package.json` |
| SoftFloat 3e (dentro de v86) | `lib/softfloat/softfloat.c` del commit `3d290f2` | BSD de 3 cláusulas | cabecera del archivo |
| zstd (dentro de v86) | `lib/zstd/zstddeclib.c` | BSD (o GPL-2.0) según el proyecto zstd; la cabecera copiada no lo detalla | Readme de v86; confirmar en github.com/facebook/zstd antes de publicar |
| `seabios.bin` | `bios/` de copy/v86 en `3d290f2`; SeaBIOS `rel-1.16.2` | LGPL-3.0 | `bios/COPYING.LESSER`, `bios/fetch-and-build-seabios.sh` |
| `vgabios.bin` (SeaVGABIOS) | igual | LGPL-3.0 | igual |
| Núcleo `vmlinuz-virt` 7.3.9-0-virt | ISO oficial `alpine-virt-3.25.1-x86.iso` | GPL-2.0-only | `APKINDEX` de v3.25/main/x86, paquete `linux-virt` (hoy en 7.3.11, mismo paquete) |
| BusyBox 1.38.0-r9 y resto del sistema | `alpine-minirootfs-3.25.1-x86.tar.gz` | por paquete, abajo | `lib/apk/db/installed` del propio archivo |

Paquetes del minirootfs: GPL-2.0-only (`alpine-baselayout`, `alpine-baselayout-data`, `apk-tools`, `libapk`, `busybox`,
`busybox-binsh`, `scanelf`, `ssl_client`); MIT (`alpine-keys`, `alpine-release`, `musl`); `musl-utils` MIT, BSD-2-Clause y
GPL-2.0-or-later; Apache-2.0 (`libcrypto3`, `libssl3`); `ca-certificates-bundle` MPL-2.0 y MIT; `zlib` Zlib.

## Sumas verificadas (`scripts/assets.mjs` las exige)

- `alpine-minirootfs-3.25.1-x86.tar.gz`: `791a9ba30055c227a16aa05a0a21fc8c5c25c148861b0ce238c6082ca892d17e` (coincide con el `.sha256` y `latest-releases.yaml` oficiales)
- `alpine-virt-3.25.1-x86.iso`: `267606022be1de0c214b9414b787292cf1e5101952c621071a3fb735657c20af` (ídem)
- `seabios.bin`: `73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98`
- `vgabios.bin`: `a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880`

Las sumas de la BIOS se calcularon aquí; los archivos coinciden con el identificador de blob Git del repositorio oficial.
No se ha verificado firma GPG: las sumas de Alpine vienen del mismo servidor que los archivos.

## Obligaciones si se publica (hoy no se distribuye nada: `images/`, `public/vm/` y `dist/` están fuera de git)

- **BSD (v86, SoftFloat):** reproducir aviso de copyright, condiciones y descargo junto a la distribución.
- **LGPL-3.0 (SeaBIOS/VGABIOS):** incluir los textos LGPL-3.0 **y GPL-3.0** (aquí solo está el primero), ofrecer el fuente
  correspondiente (`rel-1.16.2` más `seabios.config`) y mantener la BIOS como archivo sustituible.
- **GPL-2.0 (núcleo, BusyBox, apk, etc.):** acompañar el texto de la licencia y el **fuente correspondiente exacto** de cada
  binario (núcleo y parches/configuración de Alpine, recetas `aports` de esas versiones) o una oferta escrita válida.
  Enlazar a la web de Alpine puede no bastar: conviene alojar o archivar los fuentes.
- **Apache-2.0 / MPL-2.0 / MIT / Zlib:** incluir textos y avisos.
- El código MIT del proyecto no se ve afectado: el invitado es una agregación de programas separados, que se cargan como datos.

Alternativa para simplificar: un Buildroot propio con solo núcleo y BusyBox, que genera el inventario de fuentes (`make legal-info`).
