# Roadmap del simulador integral

**Grado de certeza.** Cada afirmación importante lleva uno de estos cinco: **Confirmado mediante fuente** (documento original abierto), **Confirmado mediante prueba** (ejecutado aquí), **Inferencia técnica** (deducido, sin comprobar), **Representación ilustrativa** (dibujo sin dato detrás) y **Pendiente de investigación**.

Orden de los bloques A a H de [[SPEC_INTEGRAL]]. Las once fases anteriores están en [[ROADMAP]]. Arquitectura: [[ARQUITECTURA_INTEGRAL]].

## Estado

| Bloque | Fases | Estado |
|---|---|---|
| A. Fundamentos | 0, 1, 2 | Hecho, pendiente de la aceptación del usuario |
| B. Calidad visual | 3, 4 | Empezado: placa, chip, MOSFET, FinFET y prueba del ordenador completo |
| C a H | 5 a 21 | Sin empezar |

## Dependencias reales

```mermaid
flowchart LR
  A[A Fundamentos] --> B[B Visual]
  A --> C[C Eventos]
  A --> D[D Editor y archivos]
  C --> E[E Educación]
  B --> E
  D --> F[F Linux]
  A --> F
  C --> G[G Integración]
  E --> G
  F --> G
  G --> H[H Consolidación]
  B --> H
```

- **C no depende de B.** Los eventos son lo que más desbloquea: sin ellos no hay explicaciones ni animaciones honestas.
- **F depende poco de C.** La máquina virtual es otro motor; necesita la persistencia de D para sus discos.
- El orden pedido (B antes que C) se respeta. Si B se alarga por gusto visual, conviene cerrar su mínimo y pasar a C.

## Estimaciones

Tiempo de trabajo del agente, con pruebas y revisiones, sin contar las esperas de aprobación. Se apoyan en lo medido en esta sesión (una prueba de concepto completa de editor ocupó 9 minutos; una revisión independiente, entre 3 y 11), y son poco fiables a partir del bloque D.

| Bloque | Tamaño | Estimación | Incertidumbre principal |
|---|---|---|---|
| B | Grande | 3 a 6 h | Cuántas rondas visuales pide el usuario |
| C | Medio | 2 a 4 h | Coste del evento v2 en el pipeline |
| D | Grande | 3 a 5 h | Migrar el almacenamiento actual sin perder programas |
| E | Grande | 3 a 6 h | Volumen y revisión didáctica de los textos |
| F | Grande | 3 a 6 h | Compilar la imagen propia y sus fuentes |
| G | Medio | 2 a 4 h | Depende de lo anterior |
| H | Medio | 2 a 4 h | Navegadores y móviles reales, que aquí no hay |

## Bloque B — Calidad visual

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Descripción declarativa de placa y ordenador (D-11, D-12) | A | La placa actual sale de los datos y una prueba detecta solapes |
| Ordenador completo en la aplicación | Anterior; `poc/graphics` | Se abre, desmonta y selecciona; carga solo al abrirlo |
| Luz, materiales y niveles de detalle | Anterior | Reposo sin imágenes; presupuesto de descarga cumplido |
| Navegación de diez niveles | Anterior | Ida y vuelta entre todos, con teclado y con movimiento reducido |

**Riesgos:** más piezas empeoran el arranque (medir en cada entrega). Nivel «puerta lógica»: los laboratorios no están unidos a la CPU, así que el salto será conceptual y se rotulará así.

## Bloque C — Núcleo observable

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Protocolo con fuente única (D-03) y errores de validación no fatales (D-01) | A | Prueba de ida y vuelta por cada tipo de evento |
| Evento v2 en los dos procesadores | Anterior | Pruebas diferenciales superadas y huellas de estado idénticas |
| Niveles de traza, filtro, reproducción y exportación | Anterior | Velocidad máxima no peor que la línea base |
| La interfaz deja de deducir (D-04) | Anterior | Sin expresiones regulares sobre el texto desensamblado |
| ROM, `SP`, excepciones recuperables y extensión M: solo lo que pidan programas completos | Anterior | Especificación en `RV32I.md` antes del código |

**Riesgos:** aumento del coste por ciclo; se mide antes de seguir.

## Bloque D — Entorno editable

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Archivos del proyecto en IndexedDB | A; `poc/editor` | La batería común pasa en memoria y en Chrome; los programas guardados hoy se migran |
| Explorador, pestañas, búsqueda y autoguardado | Anterior | Uso completo con teclado y axe sin faltas |
| Importar y exportar `.astur-silicon` | Anterior | Revisión de `security-engineer` superada |
| Ensamblar varios archivos | Anterior; `silicon-asm` | Errores con archivo, línea y columna |
| Instantáneas y recuperación | Anterior | Recuperar tras cerrar a la fuerza |

**Riesgos:** desalojo de datos por el navegador; dos pestañas con el mismo proyecto.

## Bloque E — Educación

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Motor de plantillas validado | C | Una plantilla incompatible rompe la compilación |
| Fichas de componentes en cuatro niveles | Anterior; B | Todas las piezas simuladas tienen ficha |
| Tutorial, experimento y reto | Anterior | Cinco lecciones completas revisadas por `electronics-reviewer` |
| Arranque educativo | Anterior | Cada paso indica si es simulado, real o conceptual |

## Bloque F — Sistema operativo real

| Entrega | Depende de | Se acepta cuando |
|---|---|---|
| Adaptador `VirtualMachine` con v86 | A; `poc/v86` | Arranca, pausa, guarda, restaura y se detiene sin fugas |
| Imagen Buildroot propia con sus fuentes | Anterior | `legal-info` revisado; autorización expresa para distribuirla |
| Terminal, pantalla y disco persistente | Anterior; D | Un archivo creado en Linux sigue tras recargar |
| Explicaciones del sistema | Anterior; E | Solo con observaciones reales |

**Riesgos:** política de seguridad de la página, memoria en móviles y tamaño de la descarga. Buildroot necesita Linux o WSL para compilar.

## Bloque G — Integración

Diez recorridos de software a hardware, interfaz completa y proyectos con estado guardado. Se acepta cuando los recorridos 1 a 8 usan eventos del motor y los 9 y 10 (archivo y programa en Linux) señalan que el hardware dibujado es una explicación.

## Bloque H — Consolidación

Optimización, pruebas en Firefox y Safari, auditoría de dependencias y avisos de licencia, revisión independiente, documentación y preparación para Vercel. **Publicar requiere autorización expresa.**

## Aplazado

| Función | Motivo | Se revisa en |
|---|---|---|
| C a RISC-V en el navegador | No hay compilador listo; Clang ocuparía del orden de 100 MB (estimado) | Tras D |
| Linux en RISC-V | Después de v86 | Tras F |
| FreeDOS y ReactOS | Licencias por paquete sin comprobar | Tras F |
| x86 de 64 bits | Solo existen variantes experimentales de v86 | Sin fecha |
| Windows | Propietario | Solo investigación |
| Git en el navegador | Útil, no necesario | Tras D |
| Red en la máquina virtual | Seguridad | Sin fecha |
| Modelos KiCad y KTX2 | Sin necesidad actual | Si aparece |
| DMA y varios maestros de bus | ADR-010 | Tras C |

## Riesgos generales

| Riesgo | Impacto | Respuesta |
|---|---|---|
| Alcance | Alto | Un bloque cada vez, con cierre explícito |
| Todo el rediseño está sin commit | Alto | Pedir autorización para un commit en una rama |
| Mostrar algo que el motor no hizo | Alto | Evento v2 y revisión técnica independiente |
| Peso y arranque de la página | Medio | Presupuestos medidos en cada entrega |
| Obligaciones de la GPL | Medio | No distribuir imágenes sin sus fuentes |
| Sin móviles, Edge ni Safari en este equipo; Firefox, solo en las pruebas de concepto | Medio | Declararlo; no afirmar compatibilidad |
