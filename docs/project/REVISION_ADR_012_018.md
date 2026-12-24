# Revisión de ADR-012 a ADR-018

> **Resuelta el 2026-12-24.** Lo que sigue a la primera tabla es la presentación original, sin cambios. Las decisiones vigentes están en [[DECISIONS]].

| ADR | Se recomendó | El usuario decidió |
|---|---|---|
| 012 | Aceptar | Aceptar con condiciones: Linux no será una caja negra |
| 013 | Aceptar, sin publicar aún la imagen | Aceptar con condiciones: motor sustituible, x86-64 y RISC-V abiertos, licencias verificadas |
| 014 | Aceptar, con límite de coste medido | Aceptar con condiciones: presupuestos, traza configurable y ninguna conexión falsa |
| 015 | Aceptar | **Modificar:** arquitectura híbrida y realismo como criterio propio |
| 016 | Aceptar, con revisión de seguridad | Aceptar con condiciones: especificar la importación antes de implementarla |
| 017 | Aplazar hasta tener ADR-014 | Aplazar la implementación; definir antes el contrato |
| 018 | Aceptar | Aceptar, con límites entre módulos y criterios de reorganización |

## Presentación original

Para la aprobación individual del usuario. **Ninguna está aceptada.** «Recomendado» es la opinión de quien las propone. Texto original: [[DECISIONS]].

| ADR | Decisión | Coste de revertir | Recomendado |
|---|---|---|---|
| 012 | Dos motores separados | Muy alto | Aceptar |
| 013 | v86 primero | Medio | Aceptar, sin publicar aún la imagen |
| 014 | Eventos con origen y destino | Medio | Aceptar, con límite de coste medido |
| 015 | Geometría por código | Bajo | Aceptar |
| 016 | CodeMirror, IndexedDB y `.astur-silicon` | Medio; alto tras publicar el formato | Aceptar, con revisión de seguridad |
| 017 | Explicaciones validadas | Medio | Aplazar hasta tener ADR-014 |
| 018 | No reorganizar el repositorio | Bajo | Aceptar |

Los costes de revertir son una estimación, no una medida.

## ADR-012 — El motor educativo y la máquina virtual son dos motores

- **Problema:** se quiere enseñar una CPU por dentro y también arrancar Linux. Son necesidades opuestas.
- **Decisión:** dos motores en workers distintos, sin estado compartido.
- **Descartado:** ampliar `silicon-core` hasta arrancar Linux; sustituirlo por un emulador.
- **Justificación:** el motor avanza por microfases. Linux necesita privilegios, traducción de direcciones y mucha más velocidad.
- **Ventajas:** el motor sigue siendo exacto y pequeño; un fallo de la máquina virtual no lo afecta.
- **Inconvenientes:** dos sistemas que mantener y una frontera que hay que explicar.
- **Dependencias:** ninguna. ADR-013 y ADR-014 parten de ella.
- **Riesgos:** que alguien crea que la placa dibuja lo que hace Linux. La interfaz debe decir que no.
- **A largo plazo:** Linux nunca se verá por dentro, salvo con un motor nuevo.
- **Coste de revertir:** muy alto; exigiría rehacer el motor.
- **Estado recomendado:** aceptar.

## ADR-013 — v86 primero; RISC-V con Linux, después

- **Problema:** elegir con qué se ejecuta un sistema operativo en el navegador.
- **Decisión:** v86 detrás de una interfaz `VirtualMachine`, que otro emulador podría cumplir.
- **Descartado por ahora:** mini-rv32ima, semu, qemu-wasm y container2wasm.
- **Justificación:** licencia BSD-2, madurez, y pantalla, teclado y disco. Linux ya arranca en Chrome y Firefox.
- **Ventajas:** funciona hoy y sin servidor.
- **Inconvenientes:** x86 de 32 bits, distinto del RISC-V que se enseña. Descarga de 12,5 MB al encender.
- **Dependencias:** ADR-012, firmware LGPL-3.0 y una imagen de Linux.
- **Riesgos:** parte de su API es interna y puede cambiar; publicar la imagen obliga a ofrecer sus fuentes.
- **A largo plazo:** sin Windows moderno ni Linux de 64 bits.
- **Coste de revertir:** medio; la interfaz aísla el cambio, pero habría que rehacer imagen y pruebas.
- **Estado recomendado:** aceptar, sin publicar ninguna imagen hasta tener una propia con sus fuentes.

## ADR-014 — Evento v2 con instrucción, origen y destino

- **Problema:** la página deduce las conexiones leyendo el texto de la instrucción. Eso ya dibujó un dato falso en un `STORE`.
- **Decisión:** que el motor diga instrucción, origen y destino. El protocolo pasa a la versión 5 y las constantes de TypeScript se generan desde Rust.
- **Descartado:** seguir deduciendo; un segundo canal de eventos.
- **Justificación:** solo el motor sabe lo que ha ocurrido.
- **Ventajas:** elimina esa clase de error y permite explicaciones fiables.
- **Inconvenientes:** toca motor, WASM, worker y pruebas; eventos más grandes.
- **Dependencias:** ninguna. ADR-017 depende de ella.
- **Riesgos:** perder velocidad. **No se ha hecho prueba de concepto ni medido su coste.**
- **A largo plazo:** el evento pasa a ser el contrato central del simulador.
- **Coste de revertir:** medio; alto cuando las explicaciones lo usen.
- **Estado recomendado:** aceptar, midiendo la velocidad antes y después y acordando un límite.

## ADR-015 — Geometría por código; GLB solo por excepción

- **Problema:** cómo crear las piezas 3D sin descargas grandes ni licencias dudosas.
- **Decisión:** generarlas por código. Un archivo de modelo (GLB) entra solo si una pieza no se puede generar con calidad.
- **Descartado:** Blender, bibliotecas CAD y KiCad como origen habitual.
- **Justificación:** el ordenador completo ocupa 5,4 KB en código, frente a 232 KB de GLB más unos 66 KB de cargadores.
- **Ventajas:** ligera, ajustable y sin licencias ajenas.
- **Inconvenientes:** modelar en código es lento, y las formas orgánicas cuestan más.
- **Dependencias:** Three.js.
- **Riesgos:** un techo de realismo inferior al de un modelo profesional.
- **A largo plazo:** el aspecto depende de código propio que hay que mantener.
- **Coste de revertir:** bajo; se puede cambiar pieza a pieza.
- **Estado recomendado:** aceptar, si la placa te convence visualmente.

## ADR-016 — CodeMirror 6, IndexedDB y proyectos `.astur-silicon`

- **Problema:** editar proyectos de varios archivos, guardarlos y compartirlos sin servidor.
- **Decisión:** CodeMirror 6, guardado en IndexedDB y exportación como ZIP con manifiesto, mediante `fflate`.
- **Descartado:** Monaco, OPFS, ZenFS y LightningFS.
- **Justificación:** 110,3 KB y 70 ms, frente a 813 KB y 299 ms de Monaco, que además no admite móviles. ZenFS es LGPL.
- **Ventajas:** ligero, accesible con teclado y con guardado por transacciones.
- **Inconvenientes:** hay que componer funciones que Monaco trae hechas.
- **Dependencias:** `fflate` (MIT) y las gramáticas de C y Rust (MIT).
- **Riesgos:** archivos importados hostiles; dos pestañas pueden pisarse; CodeMirror depende sobre todo de un autor.
- **A largo plazo:** publicado el formato, habrá que seguir leyendo sus versiones antiguas.
- **Coste de revertir:** medio; alto cuando haya usuarios con proyectos guardados.
- **Estado recomendado:** aceptar, con revisión de seguridad del importador antes de integrarlo.

## ADR-017 — Las explicaciones son datos validados contra los eventos

- **Problema:** evitar textos que expliquen algo que el motor no hizo.
- **Decisión:** plantillas en `content/`, comprobadas al compilar.
- **Descartado:** textos dentro de los componentes; textos de un modelo de lenguaje.
- **Justificación:** solo se explica lo que respalda un evento real.
- **Ventajas:** rigor, textos revisables y traducción más fácil.
- **Inconvenientes:** textos menos flexibles y más trabajo inicial.
- **Dependencias:** ADR-014.
- **Riesgos:** diseñar plantillas antes de conocer el evento definitivo. **Sin prueba de concepto.**
- **A largo plazo:** el contenido educativo queda separado del código.
- **Coste de revertir:** medio; habría que mover los textos.
- **Estado recomendado:** aplazar la aceptación hasta tener ADR-014 y un ejemplo que funcione.

## ADR-018 — No se reorganiza el repositorio

- **Problema:** la especificación propone muchas carpetas nuevas. Crearlas ahora movería código sin beneficio.
- **Decisión:** los subsistemas entran en la estructura actual, con reglas de dependencia.
- **Descartado:** crear todas las carpetas; un paquete por subsistema.
- **Justificación:** la separación importante ya existe.
- **Ventajas:** historial claro y menos riesgo.
- **Inconvenientes:** los límites dependen de pruebas y de revisión, no de paquetes separados.
- **Dependencias:** `tests/unit/architecture.test.ts`, que hoy vigila escena, motor e interfaz.
- **Riesgos:** que `apps/web` crezca demasiado al integrar editor y máquina virtual.
- **A largo plazo:** un subsistema se extraerá cuando tenga un segundo consumidor.
- **Coste de revertir:** bajo ahora; crece con el código.
- **Estado recomendado:** aceptar y revisarla tras integrar el editor.
