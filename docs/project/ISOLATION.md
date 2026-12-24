# AISLAMIENTO ABSOLUTO DEL PROYECTO

AsturIA Silicon es un proyecto independiente del portfolio AsturIA (asturi.es) y de cualquier otro proyecto existente.

## Directorio de trabajo

El único directorio autorizado es:

`C:\Proyectos\asturia-silicon`

El repositorio será:

`davidglez3/asturia-silicon`

## Restricciones obligatorias

- No leer, modificar, copiar, mover ni eliminar archivos de `asturia.es`, `tracer_manager`, `AsturIAPDF` ni otros proyectos.
- No utilizar el directorio padre `C:\Proyectos` como raíz del workspace.
- No compartir dependencias de proyecto mediante rutas relativas externas.
- No crear submódulos ni workspaces compartidos.
- No modificar configuraciones globales de Git, Rust, Node.js, npm, pnpm o Claude Code sin autorización expresa.
- No reutilizar archivos de otros proyectos sin autorización.
- No modificar el portfolio ni sus configuraciones de Vercel.
- No realizar commits, push, publicaciones ni despliegues sin autorización expresa.

## Configuración de Claude Code

Crear toda la configuración específica del proyecto dentro de:

- `.claude/agents/`
- `.claude/commands/`
- `.claude/skills/`
- `.claude/settings.json`
- `CLAUDE.md`

Los subagentes serán locales al proyecto, no globales.

## Inicialización

Antes de realizar cualquier modificación:

1. Verificar el directorio de trabajo actual.
2. Verificar el repositorio Git y su remote.
3. Verificar que no se está trabajando dentro de otro repositorio.
4. Informar del estado inicial del proyecto.
5. Crear los subagentes especializados utilizando el modelo de menor coste que permita realizar correctamente cada tarea.
6. Realizar la auditoría inicial y la propuesta de arquitectura.
7. Esperar mi aprobación antes de implementar funcionalidades.

Si el directorio actual no es el autorizado, detenerse inmediatamente y solicitar que abra Claude Code desde el directorio correcto.

El único punto de integración futuro con AsturIA será un enlace público desde el portfolio hacia el simulador desplegado, sin dependencias de código entre ambos proyectos.
