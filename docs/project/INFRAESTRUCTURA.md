---
title: Infraestructura y despliegue
fecha: 2026-12-25
tags: [infraestructura, despliegue]
---

# Infraestructura y despliegue

Decisión: ADR-023 en [[DECISIONS]]. La web es estática: sin servidor, funciones ni base de datos.

## Vista previa en GitHub Pages

Provisional, para probar en móviles reales. Se publica solo al subir algo a la rama `deploy/mobile-preview`, con `.github/workflows/deploy-pages.yml`:

1. Repite todas las pruebas.
2. Compila con el aviso de vista previa y prueba esos mismos archivos en una carpeta y sin cabeceras.
3. Publica. Solo este paso tiene permiso para hacerlo, y no usa tokens personales.

Dirección: <https://davidglez3.github.io/asturia_silicon/>.

**Configuración de GitHub, ya hecha:**
1. Settings → Pages → Source: **GitHub Actions**.
2. Settings → Environments → `github-pages` → Deployment branches: añadir `deploy/mobile-preview`.

**Comprobar una web publicada:** en `apps/web`, `SITE_URL=<dirección> npx playwright test site.spec.ts`.

## Límites de Pages

| Límite | Efecto |
|---|---|
| Sin cabeceras propias | La política de contenidos va en la página. Otra web podría mostrar el simulador en un marco |
| Los workers no heredan esa política | Solo ejecutan código de la propia web |
| Mismo origen que otras páginas de la cuenta | Podrían leer los proyectos guardados. No guardar nada importante |
| Un repositorio privado exige un plan de pago | Retirar Pages antes de cambiar la visibilidad |
| Sin COOP ni COEP | Ninguno hoy: no se usa `SharedArrayBuffer` (ADR-006) |

## Retirar la vista previa
Settings → Pages → Unpublish site.

## Producción, más adelante
Destino previsto: `https://silicon.asturia.es`. No hay nada creado.

1. Publicar el contenido de `apps/web/dist` en la raíz del dominio, sin cambiar el código.
2. Enviar las cabeceras de `apps/web/security-headers.json` en todas las respuestas, y `Cache-Control: public, max-age=31536000, immutable` en `/assets/`.
3. Servir `.wasm` como `application/wasm`.
4. Avisar de que los proyectos guardados no pasan de un dominio a otro: hay que exportarlos.

## Qué queda de Vercel
Solo referencias históricas en auditorías, decisiones y especificaciones. No se ha tocado nada en la cuenta de Vercel.
