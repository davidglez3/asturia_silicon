# Arquitectura

## Visión general

```mermaid
flowchart LR
  subgraph W["Web Worker"]
    ASM[silicon-asm] --> CORE[silicon-core]
    CORE --> BIND[silicon-wasm]
  end
  subgraph M["Hilo principal"]
    CLIENT[Cliente del simulador] --> STORE[Estado de solo lectura]
    STORE --> UI[Interfaz React]
    STORE --> R3D[Escena Three.js]
    STORE --> R2D[Esquema 2D]
  end
  UI -- comandos --> CLIENT
  CLIENT -- comandos --> BIND
  BIND -- "snapshots y deltas" --> CLIENT
```

Los comandos solo fluyen hacia el núcleo y el estado solo sale de él. Las escenas 2D y 3D consumen los mismos datos.

## Módulos iniciales

| Módulo | Contenido | Dependencias |
|---|---|---|
| `crates/silicon-core` | Máquina, CPU, memoria, bus, señales y traza, como módulos internos | Ninguna externa en ejecución |
| `crates/silicon-asm` | Ensamblador y diagnósticos | `silicon-core` (codificación) |
| `crates/silicon-wasm` | Frontera con JavaScript | `wasm-bindgen` |
| `apps/web` | Worker, interfaz y escena | React, Three.js, CodeMirror |

La especificación sugería ocho crates. Con tres hay la misma separación hacia el exterior y menos API interna que mantener. Se dividirá `silicon-core` si un módulo necesita dependencias o consumidores propios.

## Núcleo

- **Entrada:** configuración, programa y número de pasos. **Salida:** estado y eventos. No hay más entradas.
- **Avance:** por microfase, ciclo, instrucción o ráfaga. Todos usan la misma función de microfase; no hay una ruta rápida con otra semántica.
- **Determinismo:** colecciones con orden fijo, sin coma flotante, reloj ni hilos.
- **Historial:** desactivado por defecto o circular con capacidad fija.
- **Verificación:** hash canónico del estado, comparable entre nativo y WASM.

## Bus y señales

En el MVP hay un maestro (CPU) y un esclavo (RAM), con líneas de datos, dirección y control. Cada línea vale `0`, `1`, `Z` o `X`.

| Drivers activos | Resultado |
|---|---|
| Ninguno | `Z` (falta de driver si alguien lee) |
| Todos `0`, o todos `1` | Ese valor |
| `0` y `1` a la vez | `X` (contención) |
| Alguno `X` | `X` |

`Z` no aporta valor. El arbitraje entre maestros se añadirá cuando exista un segundo maestro.

## Contrato de componentes

Cada componente registrado en compilación declara: identificador estable, tipo, versión de contrato, puertos (nombre, anchura, dirección) y, si procede, rango de direcciones. Antes de arrancar se validan anchuras, solapamientos, puertos sin conectar e identificadores duplicados.

Los identificadores son textos jerárquicos (`cpu.regs.r3`, `bus.data`) en la configuración e índices numéricos en los mensajes. La escena 3D se vincula mediante el mismo identificador; un objeto sin él se marca como decorativo.

## Protocolo con el worker

| Comando | Respuesta |
|---|---|
| `initialize(config)`, `reset`, `loadProgram` | Snapshot completo o error |
| `step(unidad, n)` | Delta y eventos |
| `run(velocidad)`, `pause` | Deltas periódicos; motivo de parada |
| `readMemory(dir, long)`, `inspect(id)` | Datos solicitados |
| `setBreakpoint`, `removeBreakpoint` | Confirmación |

- Cada mensaje lleva versión de protocolo e identificador de petición; cada estado, ciclo y microfase.
- El worker ejecuta ráfagas acotadas y cede el control entre ellas para atender `pause`.
- Las actualizaciones se limitan a una por fotograma. La memoria no viaja entera: solo la ventana visible y los cambios.
- Los buffers se transfieren. Sin `SharedArrayBuffer`, que exigiría cabeceras de aislamiento.
- Si el WASM falla, el worker se reinicia y la interfaz informa del error.

## Presentación

- **3D:** geometría procedimental estilizada, renderizado bajo demanda, sin sombras ni postprocesado por defecto y carga diferida.
- **2D:** esquema accesible disponible desde el MVP; también es la alternativa cuando no hay WebGL2.
- **Velocidad:** a baja velocidad se anima cada evento; a alta, se muestra actividad agregada, identificada como tal.

## Clasificación de rigor en el MVP

| Elemento | Categoría |
|---|---|
| Registros, ALU, memoria, flags | Lógica exacta respecto a la ISA |
| Ciclos, microfases, wait states | Modelo temporal digital |
| Resolución `0/1/X/Z` | Lógica exacta respecto a la tabla |
| Disposición de la placa y tamaños | Representación conceptual |
| Pulsos que recorren los buses | Animación explicativa: datos lógicos, no electrones |

## Despliegue

Archivos estáticos en un proyecto Vercel propio. Sin backend, SSR, funciones ni base de datos.
