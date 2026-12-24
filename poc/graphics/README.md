# Prueba de concepto: ordenador completo en 3D

Torre micro-ATX generada por código. Reutiliza la escena, los materiales y la placa de `apps/web`, sin modificarlos. Aislada: tiene su propio `package.json` y la aplicación no la importa.

## Ejecutar

```bash
npm ci
npm run dev
npm run typecheck
npm run build && npx playwright test
node make-glb.mjs   # genera public/pc.glb para la comparación; no se guarda en git
```

## Qué demuestra

- Caja, cristal, placa, disipador de torre, gráfica, fuente, cuatro ventiladores, SSD y cables, con las medidas del formato micro-ATX.
- Desmontaje, cinco vistas, selección, aislamiento y ficha por pieza.
- La placa es la misma de la aplicación: sirve también como prueba de placa base.

## Código o GLB

Medido con Chrome y perfil nuevo, el 2026-12-24, con otros procesos en marcha: los tiempos orientan, los tamaños son exactos.

| | Por código | GLB |
|---|---|---|
| Descarga (gzip) | 5,4 KB | 1.870 KB; 232 KB con Meshopt, más unos 66 KB de cargadores |
| Montar las piezas | 176 ms | 278 ms |

Total de la escena: 728.322 triángulos con la placa micro-ATX (353.288 con la anterior). La placa tarda entre 406 y 471 ms y los sombreadores, entre 1,1 y 1,3 s.

**Conclusión de entonces:** geometría por código. El usuario la cambió a una arquitectura híbrida (ADR-015): el GLB era esta misma geometría, así que la tabla compara peso y tiempo, no fidelidad.

## Límites

- Los sombreadores se compilan de una vez: al integrarlo hay que usar la construcción por etapas de la placa.
- Sin niveles de detalle ni pruebas en móvil, Firefox o Safari.
- Las piezas son genéricas e ilustrativas. Nada en esta prueba está conectado al motor.
