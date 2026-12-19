# ObraPulse — equipo Root

Repositorio del equipo **Root** en el Hack 2026 CChC (18 al 20 de diciembre de 2026). **Track:** Agentes para la obra.

Agente que trata cada material crítico de la semana como una **restricción** del programa (Last Planner). Sigue el camión del proveedor por GPS, calcula la hora de llegada, detecta choques con la ventana, la grúa y la cuadrilla, y propone un plan: mover la descarga y reasignar a la cuadrilla que quedaría esperando. El jefe de obra aprueba desde el celular, y solo entonces el agente avisa al proveedor y al capataz. Al llegar, el bodeguero escanea el QR del chofer: la restricción se libera y se actualiza la puntualidad del proveedor.

**Demo en vivo:** https://obrapulse.mmoraga-m3.workers.dev

## Flujo
1. OC y ventanas del día cargadas; cada material crítico es una restricción ligada a una partida.
2. Posición del camión desde la API de flota del proveedor (en la demo, flota simulada sobre calles reales).
3. ETA y choques calculados en código; si hay riesgo, el agente (Claude con herramientas) arma un plan.
4. Correo al jefe de obra con Aprobar / Rechazar.
5. Si aprueba: correo al proveedor (nueva ventana) y al capataz (cambio de tarea). Si rechaza: no se avisa a nadie y sube el margen de alerta de ese proveedor.
6. Llegada: el chofer muestra el QR de su enlace, el bodeguero lo escanea y confirma. La restricción se libera.
7. Puntualidad del proveedor, medida contra la ventana que comprometió.

El agente **nunca** avisa a terceros ni cambia ventanas o cuadrillas sin aprobación: el código lo bloquea aunque el modelo lo intente. Detalle y estado en [docs/11-flujo-estado.md](docs/11-flujo-estado.md).

## Páginas
| Ruta | Quién | Para qué |
|---|---|---|
| `/` | Oficina técnica (proyector) | Agenda de grúa y portón, mapa, camión, propuestas, restricciones, puntualidad, bitácora |
| `/approve/<token>` | Jefe de obra (celular, desde el correo) | Aprobar o rechazar el plan |
| `/d/<token>` | Chofer (enlace del proveedor) | Muestra el QR del despacho |
| `/arrive/<token>` | Bodeguero (cámara del celular) | Confirmar la llegada; requiere `GATE_TOKEN` |

## Estructura
| Carpeta | Contenido |
|---|---|
| `api/` | Hono en Cloudflare Workers + D1: API, agente (Claude con tool use), correo (Gmail), cron |
| `web/` | SvelteKit estático (shadcn-svelte, Leaflet) servido por el mismo Worker |
| `data/` | Seed sintético (obra, ventanas, OC, proveedores, cuadrillas) y ruta de demo |
| `scripts/` | `snap_route.py`: ajusta la ruta de demo a calles reales sin cambiar sus tiempos |
| `firmware/` | Portón RFID opcional: LILYGO T-SIM7670G-S3 + RC522 (la demo usa QR) |
| `docs/` | Documentación del proyecto |

## Cómo correrlo
```bash
npm install                          # workspaces api/ y web/
cp api/.dev.vars.example api/.dev.vars   # completar; nunca subirlo a git
npm run db:migrate:local -w api
npm run db:seed:local -w api
npm run dev                          # API en :8787 y panel en Vite
```
Sin `ANTHROPIC_API_KEY` el agente no corre (queda `agent_skipped` en la bitácora). Sin credenciales de Gmail, los correos quedan como `mail_dry_run`. Con `MAIL_TO_OVERRIDE`, todos los correos van a una sola bandeja de prueba.

Producción:
```bash
npx wrangler secret put NOMBRE        # desde api/, uno por cada variable de .dev.vars.example
npm run db:migrate:remote -w api
npm run deploy
```
En el panel, **Reiniciar** recarga el seed y **Iniciar demo** arranca la flota simulada (30x). Los dos piden `ADMIN_TOKEN`.

## Documentación
- [Resumen](docs/00-resumen.md) · [Cómo funciona](docs/01-arquitectura.md) · [Flujo y estado](docs/11-flujo-estado.md) · [Agente](docs/03-agente.md) · [API y esquema D1](docs/04-api.md)
- [Datos sintéticos](docs/05-datos-sinteticos.md) · [Demo](docs/06-demo.md) · [Pitch](docs/07-pitch.md) · [Mentorías](docs/08-mentorias.md) · [Declaración](docs/09-declaracion.md)
- [Hardware](docs/02-hardware.md) · [Estructura](docs/10-estructura.md) · [Decisiones](docs/decisiones.md) · [TODO](docs/TODO.md)
