# Progreso

**Fase actual:** transformación en laboratorio integral ([[PLAN_INTEGRACION]]). La dirección visual sigue pendiente de validar por el usuario y el despliegue, aplazado.

## 2026-12-24
- Hecho: auditoría, 14 agentes, configuración local, propuesta de arquitectura, borrador de ISA, decisiones y roadmap.

### Fase 1: núcleo Rust
- Implementado `silicon-core`, sin dependencias externas.
- La revisión independiente encontró un incumplimiento de la ISA (datos activos en un `STORE` inválido) y breakpoints que `run` podía omitir. Corregidos y cubiertos con pruebas.
- Doce errores introducidos a propósito en copias temporales; la suite los detecta todos.
- El usuario autoriza continuar hasta completar la fase 5.

**Pendiente de fases posteriores**
- `state_hash` no incluye el programa que restaura `reset` (documentado).
- El contrato de componentes con puertos y validación de topologías se aplaza hasta que exista más de una topología (fase 8). En la fase 3 solo se fijan los identificadores.

### Fases 2 a 5: ensamblador, WASM, interfaz y 3D
- Ensamblador, desensamblador y diez ejemplos comprobados en nativo y en WASM.
- Worker con protocolo versionado, interfaz accesible, esquema 2D y placa 3D.
- La revisión independiente no encontró hallazgos bloqueantes ni críticos, pero declaró no aptas las fases 4 y 5. Se corrigieron sus 17 hallazgos; los más graves tienen prueba propia. No se ha hecho una segunda revisión independiente.
- Las revisiones usaron un agente general Opus con el contrato de `silicon-reviewer`, porque la sesión no se abrió en este directorio. El resto lo hizo la sesión principal, sin delegar.

**Pendiente**
- Probar en móviles reales, Firefox, Safari y con lectores de pantalla.

### Fase 6: en curso
- Repositorio público: `github.com/davidglez3/asturia_silicon`, con guion bajo. La carpeta local conserva el guion.
- GitHub Actions comprueba Rust y la web en cada push y pull request. No despliega.
- `npm audit` avisa de `tar`, que solo usa el instalador de `wasm-pack` para descargar su versión oficial. No llega a la web. No debe forzarse `tar` 8: rompe esa instalación.
- Licencia MIT y configuración de Vercel preparadas. Aún no hay ningún despliegue.

### Fase 7: pipeline
- `silicon-core` tiene dos procesadores con una interfaz común (`Computer`) y una sola definición de lo que hace cada instrucción.
- El pipeline coincide con la CPU multiciclo en 6.000 programas aleatorios, incluidos los que modifican su propio código, y en los diez ejemplos.
- De nueve errores introducidos a propósito, las pruebas detectaron seis. Se añadieron comprobaciones para otros dos; el noveno es inalcanzable mientras no haya cachés.
- Vista «Etapas» con el diagrama de instrucciones por ciclos.
- Revisión independiente: apta con correcciones, 0 hallazgos críticos. Los 11 defectos (6 medios y 5 bajos) están corregidos con pruebas.
- El riesgo de cada etapa se decide ahora al empezar el ciclo, así que la vista no anticipa estados falsos.

### Fases 9 y 10: puertas y transistores
- Adelantadas a la fase 8 porque son módulos independientes, mientras se revisaba la fase 7.
- Nueve circuitos de puertas y cuatro celdas de transistores, con reproducción en el tiempo.
- Las pruebas comprueban también que ningún cable del dibujo cruce una puerta y que el esquema de transistores coincida con las conexiones simuladas.
- Revisión independiente: aptas con correcciones, 0 hallazgos críticos. Los 12 (4 medios y 8 bajos) están corregidos; los de comportamiento, con pruebas.

### Fase 8: cachés, periféricos e interrupciones
- Los dos procesadores comparten el mismo acceso a memoria, con caché opcional, bus, RAM y periféricos.
- 400 programas aleatorios con interrupciones dan el mismo resultado que sin ellas en los tres modelos, con y sin caché.
- Cuatro ejemplos nuevos: consola, interrupciones, pantalla y caché.
- Aplazado: DMA y otros buses (ADR-010).
- Revisión independiente (junto con la fase 11): apta con correcciones, 0 hallazgos críticos. Los 12 (6 medios y 6 bajos) están corregidos o documentados; los de comportamiento, con pruebas.

### Fase 11: RV32I
- Juego RV32I completo en los dos procesadores, con caché, periféricos e interrupciones.
- Ensamblador con sintaxis de GNU que produce los mismos bytes que LLVM en el programa de prueba, y lectura de ejecutables ELF.
- Coincide con un intérprete independiente en 4.000 programas aleatorios.
- Seis ejemplos nuevos. La web guarda un programa por arquitectura.
- No se ha ejecutado la batería oficial `riscv-tests`, que necesita CSR.
- Revisión independiente (junto con la fase 8): apta con correcciones, 0 hallazgos críticos. Los 12 (6 medios y 6 bajos) están corregidos o documentados; los de comportamiento, con pruebas.

### Rediseño visual: fases A y B
- Auditoría, referencias, moodboard, arquitectura gráfica y plan en `docs/visual/`. Ocho agentes nuevos.
- Primera iteración de los prototipos, rechazada por el usuario. Segunda iteración: placa, chip, arquitectura, MOSFET planar, FinFET e interfaz. Falta su validación.
- El motor no ha cambiado. Pruebas web: 156 unitarias y 65 de navegador, todas superadas.
- Revisión independiente: gráfica apta con correcciones y técnica no apta. Lo corregido y lo pendiente está en `docs/visual/ROADMAP_VISUAL.md`. Sin segunda revisión.
- Tercera iteración: placa micro-ATX con pistas, serigrafía y piezas revisadas frente a fotos de placas reales.

### Cierre del primer entregable integral
- Pruebas de concepto de Linux en v86, editor con archivos y ordenador completo en 3D (`docs/POC_RESULTADOS.md`). Ninguna está en la aplicación.
- Dos auditorías independientes, con una segunda pasada tras corregir. Hallazgos y resultado final en `docs/audit/INFORME_ENTREGABLE_1.md`.
- Línea base de rendimiento con datos en bruto (`docs/audit/BASELINE_RENDIMIENTO.md`).
- Punto de control en un commit local, `0b03242`, en la rama `checkpoint/entregable-01-integral`. Sin push ni despliegue.
- El usuario resolvió ADR-012 a ADR-018 (`DECISIONS.md`). Condiciones incorporadas a la arquitectura y al roadmap; nada implementado.
- **Falta la aprobación visual personal de la placa.**
- Corregido un error anterior: reabrir un ejemplo mientras se cargaba podía dejarlo como modificado. Tiene prueba.

## 2026-12-25: laboratorio integral
- Auditoría y plan: [[PLAN_INTEGRACION]].
- **Contrato de eventos v2** y protocolo 5 ([[EVENTS]]). La interfaz ya no deduce conexiones. Tres niveles de traza.
- La traza completa es entre un 18 y un 26 % más lenta que antes: no cumple el objetivo propuesto.
- **Editor de proyectos** en la aplicación ([[EDITOR]]), a partir de `poc/editor`, que se conserva.
- Las pruebas encontraron un defecto propio, ya corregido: deshacer una importación no devolvía el nombre ni los breakpoints.
- La revisión previa al commit encontró por lectura cuatro casos en que el editor podía perder o pisar archivos del usuario: deshacer un borrado revertía todo el proyecto, deshacer no tenía vuelta atrás, renombrar o borrar seguían adelante tras un guardado fallido, y escribir durante un cambio de nombre dejaba un archivo duplicado. Reproducidos con pruebas y corregidos.
- Falta la revisión de seguridad independiente de la importación.
- **Seis espacios de trabajo** ([[ESPACIOS]]), con su propio estado, tamaños, cámara y recuperación al volver a abrir.
- La primera medición de los cambios de espacio daba 6 ms porque no esperaba a la imagen. Bien medida eran 1.250 ms. La vista 3D ahora se reutiliza y son 22 ms (`docs/audit/datos/espacios.txt`).
- **Placa 3D sin tarjeta gráfica:** bloqueaba la página varios segundos seguidos. Ahora usa imágenes más pequeñas y pocas, y espera a que termine cada una. Con tarjeta no cambia nada. Se prueba con `SOFTWARE_3D=1 npm run e2e`.
- **Revisión del contrato de eventos** ([[REVISION_EVENTOS_V2]]): cuatro defectos corregidos. Protocolo 6.
- Prompt maestro definitivo guardado y clasificado en [[ROADMAP_MAESTRO]]. Nada de él implementado todavía.

### Modelo de máquina y caché configurable (M1a y M1b)
- Diseño y ADR-019 aprobados por el usuario. Resultado, mediciones y cambios respecto al diseño: [[CONFIGURADOR_HARDWARE]], sección 14.
- Cada caché elige tamaño, línea y vías, con reemplazo LRU. Límites y avisos salen de un solo catálogo, en el motor.
- La web muestra y guarda la máquina que el motor confirma; si la rechaza, no cambia nada y se explica. Resuelve D-07 y C-1 a C-6 y C-8.
- El proyecto pasa a la versión 2 y lleva la máquina entera. La versión 1 se sigue leyendo; la prueba usa un archivo generado con el código anterior.
- Las primeras pruebas dejaban pasar tres errores introducidos a propósito en la caché. Se añadieron pruebas y ahora se detectan los seis.
- La primera versión de la caché era entre un 5 y un 50 % más lenta. Corregida antes de integrarla.
- Revisión independiente: motor sin fallos; en la web, 1 hallazgo alto, 2 medios y 5 bajos, todos corregidos. Sin segunda revisión.

### Segunda auditoría de la caché
- `e5b3ccd` publicado y comprobado en la web. El intento anterior, `10d85fa`, no se publicó: una fila del diálogo no cabía con las letras de Linux.
- Segunda auditoría de la caché: motor sin fallos; en la web, tres pérdidas de trabajo graves, anteriores a este cambio, y nueve hallazgos medios. Corregidos con pruebas: [[CONFIGURADOR_HARDWARE]], sección 15.
- `6030295` no llegó a publicarse: una prueba de accesibilidad medía un aviso a medio aparecer. Corregida la prueba, `4d31522` se publicó el 2026-12-25 y se comprobó en la web que sustituir ya no vacía el editor. Versión anterior, para volver atrás: `e5b3ccd`.

### Biblioteca de máquinas (L1a)
- [[LABORATORIO_MAQUINAS]], sección 10. Segunda auditoría: apta, con cinco defectos leves corregidos después.

### Historial de archivos (T0)
- ADR-025: versiones, borrados, copias diarias, y deshacer y rehacer tras recargar.
- **Primera auditoría: rechazado**, sin pérdidas de archivos en 126 cierres y fallos provocados ni en 305 secuencias aleatorias. Corregido. **Segunda revisión: apto.**
  - Renombrar un archivo podía dejar sin restaurar las copias diarias.
  - Con el navegador lleno, el historial hacía fallar cambios que sin él cabían. Ahora cede todo su espacio.
  - Comparar 200.000 líneas distintas dejaba la página en blanco.
  - Abrir la página con cuatro importaciones de 20 MiB deshacibles tardaba 4,6 s; ahora, 1,2.
  - Leves: avisos repetidos, índice dañado, versión tras una sustitución, recuperar con el sitio ocupado e importación cortada.
- La prueba en el navegador encontró que recargar justo después de borrar perdía el paso de deshacer. Corregido: el paso se guarda antes de borrar.

### Comparación de máquinas (L1b)
- [[LABORATORIO_MAQUINAS]], sección 11.
- **Primera auditoría: rechazada.** Las cifras coinciden con las de la sesión en 320 ejecuciones al azar, pero los experimentos podían impedir exportar el proyecto. **Segunda: apta.** Dos defectos medios corregidos después; una tercera revisión la dio por apta para publicar y pidió otros dos arreglos pequeños, ya hechos.
- La captura descubrió que la segunda máquina quedaba fuera de la vista, y una prueba nueva, que un proyecto de 1.000 archivos con experimentos no se podía exportar. Corregidos.
- Una prueba del historial fallaba a veces: el botón «Deshacer» ensanchaba la página en el móvil. Corregido.

## Pendiente del usuario
1. ~~Importar el repositorio en Vercel.~~ Sustituido por GitHub Pages: [[INFRAESTRUCTURA]].
2. Resolver el dominio `asturi.es` y crear `sim.asturi.es`.
