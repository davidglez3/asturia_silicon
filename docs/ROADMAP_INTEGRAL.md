# Roadmap del simulador integral

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

Orden de los bloques A a H de [[SPEC_INTEGRAL]]. Las once fases anteriores están en [[ROADMAP]]. Arquitectura: [[ARQUITECTURA_INTEGRAL]].

## Estado

| Bloque | Fases | Estado |
|---|---|---|
| A. Fundamentos | 0, 1, 2 | Hecho. ADR-012 a ADR-018 resueltos el 2026-12-24 |
| B. Calidad visual | 3, 4 | Empezado. **Falta la aprobación visual de la placa por el usuario** |
| C a H | 5 a 21 | Sin empezar. Ninguno está autorizado |

## Efecto de las decisiones del usuario

| Decisión | Qué cambia en el plan | Trabajo |
|---|---|---|
| ADR-012: Linux no será una caja negra | F gana un panel de observación; la imagen propia debe conservar las trazas del núcleo | F sube |
| ADR-013: motor sustituible | F empieza por el contrato y su batería. x86-64 y RISC-V dejan de estar solo aplazados: F incluye probar uno de los dos, sin compromiso de integrarlo | F sube algo |
| ADR-014: presupuestos | C no se cierra sin superar los límites de coste y las pruebas de fidelidad | C sube |
| ADR-015: híbrida | B empieza por una prueba piloto con modelos y tiene una puerta visual propia | **B sube, el que más** |
| ADR-016: importación segura | D implementa la especificación antes de la interfaz de importar | D sube algo |
| ADR-017: aplazada | El contrato de explicaciones pasa a C. E no empieza hasta que se demuestre | C sube, E espera |
| ADR-018: sin reorganizar | Nada que mover | Igual |

**El orden de los bloques no cambia.** Las novedades son dos esperas: B no se cierra sin la aprobación visual del usuario y E no se abre sin el contrato de C. C no depende de B: técnicamente puede ir en paralelo, si el usuario lo autoriza.

## Dependencias reales

```mermaid
flowchart LR
  A[A Fundamentos] --> B[B Visual]
  A --> C[C Eventos]
  A --> D[D Editor y archivos]
  C -- contrato demostrado --> E[E Educación]
  B --> E
  D --> F[F Linux observable]
  A --> F
  C --> G[G Integración]
  E --> G
  F --> G
  G --> H[H Consolidación]
  B --> H
  E -. solo las explicaciones de Linux .-> F
```

- **C no depende de B.** Los eventos son lo que más desbloquea: sin ellos no hay explicaciones ni animaciones honestas.
- **F depende poco de C.** La máquina virtual es otro motor; necesita la persistencia de D para sus discos.
- El orden pedido (B antes que C) se respeta. Si la aprobación visual de B se alarga, C puede empezar en paralelo, **si el usuario lo autoriza**.

## Entrada y salida de cada bloque

Un bloque empieza cuando se cumple **toda** su entrada, incluida la autorización del usuario, y termina cuando se cumple **toda** su salida. Los límites numéricos son propuestas y se fijan al empezar el bloque.

| Bloque | Entrada | Salida |
|---|---|---|
| **B. Visual** | Criterios y umbrales del piloto aceptados por el usuario; fotos y planos de las tres piezas, con su licencia anotada | Piloto resuelto pieza a pieza según [[ARQUITECTURA_INTEGRAL]]; prueba de sustitución superada; presupuestos cumplidos; revisión independiente sin hallazgos altos; **placa y piezas aprobadas expresamente por el usuario** |
| **C. Eventos** | Contrato del evento v2 escrito campo a campo; medición A/B que distinga un 10 % en los dos procesadores; línea base repetida | Huellas idénticas en todos los niveles; repetir los eventos reconstruye el estado; origen y destino iguales a los de un intérprete independiente; presupuestos de traza cumplidos; contrato de explicaciones demostrado |
| **D. Editor** | Especificación de importación aceptada; carencias de `poc/editor` convertidas en pruebas que hoy fallan | Un archivo hostil rechazado por cada requisito; entradas aleatorias sin bloqueos; ninguna ejecución al importar, comprobado; programas actuales migrados; revisión de seguridad independiente sin hallazgos altos |
| **E. Educación** | Salida de C completa; piezas de B aprobadas para las fichas; ADR-017 reabierto por el usuario | Cada valor explicado procede de un evento o del estado; con programas aleatorios, ninguna explicación contradice al intérprete; con datos incompletos, no se explica |
| **F. Linux** | `VirtualFileSystem` de D para el disco; canal de salida del invitado probado; coste de observar medido en la prueba de concepto | La batería común pasa con v86 y con un motor falso; lo observado coincide con un programa de actividad conocida; coste dentro del límite; otro motor probado y documentado. Para distribuir: lista de control completa y autorización |

G empieza con las salidas de C, E y F; H, con las de B y G.

## Estimaciones

Tiempo de trabajo del agente, con pruebas y revisiones, sin contar las esperas de aprobación. Se apoyan en lo medido en esta sesión (una prueba de concepto completa de editor ocupó 9 minutos; una revisión independiente, entre 3 y 11), y son poco fiables a partir del bloque D.

**Son anteriores a las condiciones del usuario y no se han recalculado:** aún no hay ningún modelo externo integrado ni un evento v2 en que basarse. La última columna indica hacia dónde se mueven.

| Bloque | Tamaño | Estimación original | Incertidumbre principal | Con las condiciones |
|---|---|---|---|---|
| B | Grande | 3 a 6 h | Cuántas rondas visuales pide el usuario; origen de los modelos | Más |
| C | Medio | 2 a 4 h | Coste del evento v2 en el pipeline | Más |
| D | Grande | 3 a 5 h | Migrar el almacenamiento actual sin perder programas | Algo más |
| E | Grande | 3 a 6 h | Volumen y revisión didáctica de los textos | Igual, empieza más tarde |
| F | Grande | 3 a 6 h | Compilar la imagen propia y sus fuentes; coste de observar | Más |
| G | Medio | 2 a 4 h | Depende de lo anterior | Igual |
| H | Medio | 2 a 4 h | Navegadores y móviles reales, que aquí no hay | Igual |

## Bloque B — Calidad visual

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| **Aprobación visual de la placa** | A | El usuario la aprueba sobre las capturas. **Pendiente** |
| Piloto híbrido: ventilador, conector y disipador, en código y como modelo | A | Se aplican los siete criterios y la regla de decisión de [[ARQUITECTURA_INTEGRAL]], a ciegas y frente a fotos reales |
| Descripción declarativa con aspecto separado (D-11, D-12) | Piloto | Cambiar una pieza por una caja no rompe selección, etiquetas ni datos; una prueba detecta solapes |
| Ordenador completo en la aplicación | Anterior; `poc/graphics` | Se abre, desmonta y selecciona; carga solo al abrirlo |
| Luz, materiales, niveles de detalle e instanciación | Anterior | Reposo sin imágenes y 60 imágenes por segundo al mover la cámara |
| Navegación de diez niveles | Anterior | Ida y vuelta entre todos, con teclado y con movimiento reducido |

**Puerta visual:** cada entrega con 3D necesita además revisión independiente y aprobación del usuario. Superar pruebas o presupuestos no la sustituye.

**Riesgos:** encontrar modelos con licencia válida y sin marcas; crear modelos propios exige una herramienta como Blender, cuya instalación necesita autorización; que se note la mezcla de estilos; más piezas empeoran el arranque. Nivel «puerta lógica»: los laboratorios no están unidos a la CPU, así que el salto será conceptual y se rotulará así.

## Bloque C — Núcleo observable

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Protocolo con fuente única (D-03) y errores de validación no fatales (D-01) | A | Prueba de ida y vuelta por cada tipo de evento |
| Medición A/B repetible del coste de la traza | A | Distingue una diferencia del 10 % en los dos procesadores |
| Evento v2 en los dos procesadores | Las dos anteriores | Huellas de estado idénticas; origen y destino iguales a los de un intérprete independiente |
| Niveles de traza, filtro, reproducción y exportación | Anterior | Presupuesto de ADR-014 cumplido; repetir los eventos reconstruye el estado |
| La interfaz deja de deducir (D-04) | Anterior | Sin expresiones regulares sobre el texto desensamblado; con eventos perdidos no dibuja conexiones |
| Contrato de explicaciones (ADR-017), sin textos | Anterior | Programas aleatorios: los datos coinciden con el intérprete; con datos incompletos, no explica |
| ROM, `SP`, excepciones recuperables y extensión M: solo lo que pidan programas completos | Anterior | Especificación en `RV32I.md` antes del código |

**Riesgos:** aumento del coste por ciclo. Si supera el presupuesto, se simplifica el evento; no se vuelve a deducir en la página.

## Bloque D — Entorno editable

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Archivos del proyecto en IndexedDB | A; `poc/editor` | La batería común pasa en memoria y en Chrome; los programas guardados hoy se migran |
| Explorador, pestañas, búsqueda y autoguardado | Anterior | Uso completo con teclado y axe sin faltas |
| Núcleo de importación según su especificación | A | Un archivo hostil por cada requisito; entradas aleatorias sin bloqueos; revisión de seguridad independiente sin hallazgos altos |
| Importar y exportar en la interfaz | Anterior; explorador | Importar no ejecuta nada y se puede deshacer |
| Ensamblar varios archivos | Anterior; `silicon-asm` | Errores con archivo, línea y columna |
| Instantáneas y recuperación | Anterior | Recuperar tras cerrar a la fuerza |

**Riesgos:** desalojo de datos por el navegador; dos pestañas con el mismo proyecto.

## Bloque E — Educación

**Aplazado (ADR-017).** No empieza hasta que el contrato de explicaciones de C supere sus pruebas y el usuario lo autorice.

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Motor de plantillas validado | C | Una plantilla incompatible rompe la compilación |
| Fichas de componentes en cuatro niveles | Anterior; B | Todas las piezas simuladas tienen ficha |
| Tutorial, experimento y reto | Anterior | Cinco lecciones completas revisadas por `electronics-reviewer` |
| Arranque educativo | Anterior | Cada paso indica si es simulado, real o conceptual |

## Bloque F — Sistema operativo real y observable

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Contrato `MachineEngine` y batería común | A | La misma batería pasa con v86 y con un motor falso; solo `machine` nombra a v86 |
| Adaptador de v86 en la aplicación | Anterior; `poc/v86` | Arranca, pausa, guarda, restaura y se detiene sin fugas |
| Imagen Buildroot propia, con trazas del núcleo y sus fuentes | Anterior | Lista de control completa; **autorización expresa para distribuirla** |
| Terminal, pantalla y disco persistente | Anterior; D | Un archivo creado en Linux sigue tras recargar |
| Observación: procesos, memoria y llamadas al sistema | Imagen propia | Coste medido y dentro del límite; coincide con un programa de prueba cuya actividad se conoce de antemano |
| Observación: archivos, interrupciones y comunicaciones | Anterior | Igual; lo que no se pueda ver se dice en pantalla |
| Explicaciones del sistema | Anterior; E | Solo con observaciones reales, separadas de las del motor |
| Prueba de otro motor: RISC-V o x86-64 | Adaptador | Arranca o se documenta por qué no. No compromete a integrarlo |

**Riesgos:** política de seguridad de la página, memoria en móviles, tamaño de la descarga y coste de observar, sin medir. Buildroot necesita Linux o WSL para compilar.

## Bloque G — Integración

Diez recorridos de software a hardware, interfaz completa y proyectos con estado guardado. Se acepta cuando los recorridos 1 a 8 usan eventos del motor y los 9 y 10 (archivo y programa en Linux) señalan que el hardware dibujado es una explicación.

## Bloque H — Consolidación

Optimización, pruebas en Firefox y Safari, auditoría de dependencias y avisos de licencia, revisión independiente, documentación y preparación del despliegue ([[INFRAESTRUCTURA]]). **Publicar requiere autorización expresa.**

## Aplazado

| Función | Motivo | Se revisa en |
|---|---|---|
| C a RISC-V en el navegador | No hay compilador listo; Clang ocuparía del orden de 100 MB (estimado) | Tras D |
| Linux en RISC-V, integrado | Después de v86; su prueba está en F | Tras F |
| FreeDOS y ReactOS | Licencias por paquete sin comprobar | Tras F |
| x86 de 64 bits, integrado | Candidatos experimentales; su prueba está en F | Tras F |
| Windows | Propietario | Solo investigación |
| Git en el navegador | Útil, no necesario | Tras D |
| Red en la máquina virtual | Seguridad | Sin fecha |
| Texturas KTX2 | Sin necesidad actual | Si los modelos externos las piden |
| DMA y varios maestros de bus | ADR-010 | Tras C |

## Riesgos generales

| Riesgo | Impacto | Respuesta |
|---|---|---|
| Alcance | Alto | Un bloque cada vez, con cierre explícito |
| El trabajo solo existe en este equipo: commit local `0b03242`, sin subir | Alto | Autorización para subir la rama, o una copia en otro disco |
| Mostrar algo que el motor no hizo | Alto | Evento v2 y revisión técnica independiente |
| Peso y arranque de la página | Medio | Presupuestos medidos en cada entrega; modelos bajo demanda |
| Modelos externos sin licencia clara | Medio | Ficha obligatoria; sin ella no entran |
| Confundir lo observado en Linux con el motor educativo | Alto | Tipos y paneles separados |
| Obligaciones de la GPL | Medio | No distribuir imágenes sin sus fuentes |
| Sin móviles, Edge ni Safari en este equipo; Firefox, solo en las pruebas de concepto | Medio | Declararlo; no afirmar compatibilidad |
