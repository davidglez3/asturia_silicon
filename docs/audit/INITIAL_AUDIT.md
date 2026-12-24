# Auditoría inicial

Fecha: 2026-12-24. Solo lectura. Por aislamiento, no se han leído el código del portfolio, otros proyectos ni la cuenta de Vercel.

## Hechos comprobados

### Proyecto y Git
| Comprobación | Resultado |
|---|---|
| `C:\Proyectos\asturia-silicon` | No existía; creada durante esta fase |
| `C:\Proyectos` | Existe y no es un repositorio Git |
| Git local | Inicializado en `main`, sin commits ni remoto |
| `github.com/davidglez3/asturia-silicon` | `Repository not found` sin iniciar sesión |

### Herramientas
| Herramienta | Estado |
|---|---|
| Rust / Cargo | 1.100.1, `x86_64-pc-windows-msvc`; compila y enlaza |
| `clippy`, `rustfmt` | Instalados |
| Target `wasm32-unknown-unknown` | **No instalado** |
| `wasm-pack`, `wasm-bindgen`, `wasm-opt` | No instalados |
| Node.js / npm | 24.22.0 / 12.2.0 |
| pnpm, GitHub CLI, Vercel CLI | No instalados |
| Git / Claude Code | 2.56.0 / 2.1.358 |

Versiones publicadas consultadas: three 0.188.0, react 19.3.1, vite 8.4.6, typescript 7.1.2, vitest 5.1.2, @playwright/test 1.66.1, codemirror 6.0.2, wasm-pack 0.15.2, wasm-bindgen 0.2.130.

### `asturi.es`
- `asturi.es` y `www` resuelven a `217.160.230.55`; los servidores DNS son `ui-dns`.
- **HTTPS falla:** el servidor cierra la negociación TLS con `internal error` (alerta 80), tanto con `curl` como con Node. Otros sitios HTTPS responden bien desde este equipo.
- **HTTP responde 200**, pero con una página de 229 bytes, fechada en 2013, que redirige a `defaultsite`. La sirve Apache; no hay cabeceras de Vercel.
- `sim.asturi.es` no existe en DNS.

### Vercel Hobby
- La documentación indica 100 GB incluidos de Fast Data Transfer, y que Vercel puede pausar un equipo Hobby que supere sus límites.
- Un sitio estático no consume funciones.

## Hipótesis
- `asturi.es` está aparcado en el proveedor del dominio y nunca se ha apuntado al portfolio, o ha dejado de estarlo.
- El repositorio de GitHub no existe todavía. También podría ser privado: GitHub responde igual en ambos casos.

## Pendiente de validar
- Dónde está publicado el portfolio y cuál es su identidad visual; no se ha podido observar.
- Si el plan Hobby admite el uso previsto: no se ha confirmado su cláusula sobre uso comercial. Importa si el portfolio capta clientes.

## Integración

| Alternativa | Complejidad | Mantenimiento | Aislamiento | Resultado |
|---|---|---|---|---|
| `sim.asturi.es`, proyecto propio | Baja | Bajo | Completo | **Recomendada** |
| `asturi.es/silicon` | Media | Medio | Parcial: exige reglas en el portfolio | Descartada |
| Dentro del frontend existente | Alta | Alto | Ninguno | Descartada por `ISOLATION.md` |

## Capacidades de Claude Code
- Admite subagentes por proyecto en `.claude/agents/`, con modelo y herramientas propios, y aislamiento en worktrees.
- Alias de modelo utilizados: `haiku`, `sonnet` y `opus`.
- Hay siete agentes globales de otros proyectos; no colisionan con el prefijo `silicon-`.
- No se crea un equipo persistente: la sesión principal coordina a los agentes.

## Conclusión
La fase 1 puede empezar sin instalar nada. La fase 3 requiere autorizar el target WASM. El estado del dominio no bloquea el desarrollo, pero sí la publicación en `sim.asturi.es`.
