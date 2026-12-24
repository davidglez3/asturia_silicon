# Referencias visuales

Consultadas el 2026-12-24. Son solo para estudio: **no se ha copiado ninguna imagen, modelo ni textura**. Por eso la última columna indica qué licencia tendría cada recurso si se incorporase.

«Abierta» significa que la página se cargó en Chrome y se miró. «Búsqueda» significa que solo se leyó el resultado del buscador.

## Placa, encapsulados y fotografía

| Referencia | Consulta | Qué interesa | Qué no debe copiarse | Cómo se traslada | Licencia si se incorpora |
|---|---|---|---|---|---|
| [Wikimedia Commons](https://commons.wikimedia.org/): fotos de placas mini-ITX, módulos DDR4 y condensadores | Abierta | Proporciones y reparto de los componentes | Las fotos y las marcas | Medidas en centímetros en `hardware.ts` | La de cada foto |
| Wikimedia Commons, búsqueda «LGA 1700 socket», fotos de Jacek Halicki | Abierta | Marco de acero cepillado, palanca, tornillos y ventana del zócalo | El diseño exacto de Intel | `buildPackage`: marco, bisagras, palanca y tornillos propios | CC BY-SA: obliga a atribuir y compartir igual |
| Wikimedia Commons, búsqueda «SMD components» | Abierta | Terminales de estaño, juntas de soldadura y serigrafía | Las fotos | Pads, terminales y serigrafía en `pcb.ts` | La de cada foto |
| Wikimedia Commons, «Gigabyte B550 UD AC-Y1 Front» | Abierta, a tamaño completo | Máscara negra mate, serigrafía densa, disipadores macizos con cortes en diagonal, condensadores plateados entre bobinas y zócalo, taladros con vías en estrella | Marca, logotipos y trazado | Placa micro-ATX de `hardware.ts` y `pcb.ts` | CC0 |
| Wikimedia Commons, «Gigabyte GA-H87M-D3H» | Abierta, a tamaño completo | Reparto de una micro-ATX: ranuras, SATA y conectores del borde | Igual | Igual | Free Art License |
| Wikimedia Commons, «ASRock A320M-DVS» | Abierta, a tamaño completo | Placa sencilla: qué lleva como mínimo | Igual | Igual | CC BY-SA 4.0 |
| Fichas técnicas de Gigabyte [B650M S2H](https://www.gigabyte.com/Motherboard/B650M-S2H-rev-10/sp), [B650M C V3](https://www.gigabyte.com/bn/Motherboard/B650M-C-V3-rev-10/sp) y MSI [PRO B650M-X](https://www.msi.com/Motherboard/PRO-B650M-X/Specification) | Búsqueda | Tamaño, 24,4 cm de lado, y conectores | Marca y diseño | Formato de la placa | No incorporable |
| [Gigabyte B760 GAMING X](https://www.gigabyte.com/Motherboard/B760-GAMING-X-DDR4-rev-10/sp) | Búsqueda | Medidas de una placa comercial | Marca y diseño | Solo proporciones | No incorporable |
| [KeyShot](https://www.keyshot.com/) | Abierta; un aviso tapó parte | Producto sobre fondo claro con luz lateral suave | Las imágenes | Luz principal amplia y fondo degradado en `stage.ts` | No incorporable |
| [NVIDIA Omniverse](https://www.nvidia.com/en-us/omniverse/) | Abierta; un aviso tapó parte | Luz de estudio neutra | Las imágenes | Entorno generado por código | No incorporable |

## Silicio e interconexiones

| Referencia | Consulta | Qué interesa | Qué no debe copiarse | Cómo se traslada | Licencia si se incorpora |
|---|---|---|---|---|---|
| [ZeptoBars](https://zeptobars.com/en/) | Abierta | Matrices regulares, metal granulado, pads claros en el borde y colores por interferencia | Las fotos y los trazados reales | `die.ts`: regiones propias y material con irisación | Con derechos |
| [Molecular Expressions, Intel 486DX2](https://micro.magnet.fsu.edu/chipshots/intel/486dx2large.html) | Abierta | Estructura en bloques. Sus colores vivos salen de geles en la iluminación, no del chip | Esa saturación artificial | Colores más contenidos | Con derechos |
| [IOActive, interpretar imágenes de silicio](https://www.ioactive.com/inside-the-ioactive-silicon-lab-interpreting-images/) | Búsqueda | El color depende del grosor de las capas transparentes | — | Mapa de grosor de la película | No incorporable |
| Wikimedia Commons, búsqueda «die shot», fotos de Fritzchens Fritz | Abierta | Organización de un chip actual | Las fotos | Reparto entre memoria y lógica | La de cada foto |
| [SKY130, Criteria & Assumptions](https://skywater-pdk.readthedocs.io/en/main/rules/assumptions.html) | Abierta | Alturas y grosores de cada capa | El dibujo | Muestra de capas y corte del MOSFET | Proyecto de código abierto; revisar antes de usar |
| [Diapositivas de Tim Edwards sobre SKY130](https://isn.ucsd.edu/courses/beng207/lectures/Tim_Edwards_2021_slides.pdf) | Abierta; ver [SKY130_MATERIALES.md](SKY130_MATERIALES.md) | Cinco metales de aluminio y conexión local de nitruro de titanio | Los diagramas | Color y nombre de los metales | No incorporable |
| [Wikipedia, Back end of line](https://en.wikipedia.org/wiki/Back_end_of_line) | Abierta | Orden de contactos, vías y metales | El diagrama | Muestra escalonada | CC BY-SA |
| [Tiny Tapeout, visor GDS](https://gds-viewer.tinytapeout.com/) | Abierta; solo la interfaz vacía | Panel para mostrar capas y cortes | El código | Idea para la fase C | Revisar |
| [Visual6502](http://visual6502.org/JSSim/index.html) | Abierta | Trazado real que cambia con el estado simulado | El trazado | Confirma que los datos deben salir del motor | Revisar |

## Transistores

| Referencia | Consulta | Qué interesa | Qué no debe copiarse | Cómo se traslada | Licencia si se incorpora |
|---|---|---|---|---|---|
| «LDD-MOS transistor - CMOS with STI», de Cepheiden, en Wikimedia Commons | Abierta | Orden de las capas de un CMOS con aislamiento en zanja | El dibujo | Orden de `transistor.ts`; el modelo es propio | CC BY-SA 3.0 |
| [Silvaco TCAD](https://www.silvaco.com/tcad/) | Abierta | Lenguaje científico: concentración como campo de color con curvas de nivel | Sus imágenes | Shader del silicio | No incorporable |
| [Wikipedia, FinFET](https://en.wikipedia.org/wiki/Fin_field-effect_transistor) | Abierta | Puerta que rodea la aleta por tres lados | Los diagramas | `finfet.ts` | CC BY-SA |
| [Patente US 10.163.898](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10163898) | Búsqueda | Aleta sobre el aislante, espaciadores y fuente y drenador epitaxiales | Las figuras | Orden y forma de las piezas | No incorporable |
| [SKY130, reglas](https://foss-eda-tools.googlesource.com/skywater-pdk/+/refs/heads/main/docs/rules/assumptions.rst) | Búsqueda | Profundidad de uniones y pozos | — | Profundidad de la fuente y el drenador | Revisar |
| [DoITPoMS, MOSFET](https://doitpoms.ac.uk/tlplib/semiconductors/mosfet.php) | Búsqueda | El canal se forma bajo el óxido | — | El canal solo aparece si el motor dice que conduce | Revisar |

## Interfaces y render en tiempo real

| Referencia | Consulta | Qué interesa | Qué no debe copiarse | Cómo se traslada | Licencia si se incorpora |
|---|---|---|---|---|---|
| [Onshape](https://www.onshape.com/) | Abierta; solo la portada, no la aplicación | El modelo ocupa la pantalla | La interfaz | Controles sobre los bordes de la escena | No incorporable |
| [Three.js, barniz](https://threejs.org/examples/#webgl_materials_physical_clearcoat) e [irisación](https://threejs.org/examples/webgl_loader_gltf_iridescence.html) | Abiertas | El reflejo del entorno define el material; película fina | Los modelos | `MeshPhysicalMaterial` | Código MIT; modelos aparte |
| [Three.js, PMREMGenerator](https://threejs.org/docs/pages/PMREMGenerator.html) | Abierta | El entorno se genera una vez | — | `stage.ts` | MIT |
| [Wokwi](https://wokwi.com/), [Falstad](https://www.falstad.com/circuit/) y [CircuitVerse](https://circuitverse.org/) | Abiertas | Corriente ligada al cálculo; placas reconocibles | La estética de líneas sobre negro | Flechas con la corriente calculada | No se incorpora nada |

## No consultadas
Rechazaron la conexión TSMC, siliconpr0n y blender.org. No existían las direcciones probadas de Intel, el visor 3D de KiCad, `three-gpu-pathtracer` y el ejemplo de sombras progresivas de Three.js. En la página de tecnología de ASML, un aviso tapaba el contenido.

Las búsquedas de fotos macro de PCB, BGA y capas al microscopio electrónico no dieron resultados útiles en Commons.

## Recursos con licencia compatible
[Poly Haven](https://polyhaven.com/license) y [ambientCG](https://docs.ambientcg.com/license/) publican con CC0. No se usan: geometría, texturas y luz se generan con código propio.
