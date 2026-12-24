# Despliegue en Vercel

La web es estática: no usa funciones, SSR ni base de datos. `vercel.json` contiene toda la configuración, así que no hay que rellenar nada en el panel.

## Primera publicación

1. En [vercel.com/new](https://vercel.com/new), importa `davidglez3/asturia_silicon` como **proyecto nuevo**. No lo añadas al del portfolio.
2. Deja la carpeta raíz del repositorio como directorio raíz y no cambies los comandos.
3. Pulsa «Deploy».

Desde entonces, cada push a `main` se publica, y cada pull request genera una vista previa.

## Qué hace

- `scripts/vercel-install.sh` instala Rust, el target de WebAssembly y las dependencias. `scripts/vercel-build.sh` compila el motor y la web.
- Las cabeceras impiden cargar recursos de otros sitios y mostrar la web dentro de otra. `vite preview` y las pruebas de navegador usan las mismas.
- GitHub Actions repite esta compilación en Amazon Linux 2023, el sistema de Vercel.

Vercel no espera a que pasen las pruebas de GitHub antes de publicar.

## Dominio `sim.asturi.es`

1. En el proyecto de Vercel, «Settings» → «Domains», añade `sim.asturi.es`.
2. Crea en el proveedor del dominio el registro que indique Vercel.

Solo afecta al subdominio, no a `asturi.es`.

## Límites

- El plan Hobby es solo para uso personal o no comercial, según las [condiciones de Vercel](https://vercel.com/legal/terms).
- Incluye 100 GB de transferencia. Con 374 KB por primera visita, equivalen a unas 270.000.

## Volver atrás

En «Deployments», elige una versión anterior y usa «Instant Rollback».
