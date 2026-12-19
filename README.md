# ObraPulse — equipo Root

Repositorio del equipo **Root** en el Hack 2026 CChC (18 al 20 de diciembre de 2026). **Track:** Agentes para la obra.

Agente que sigue los despachos críticos como restricciones del programa: lee la posición del camión desde la API de flota del proveedor, calcula la hora de llegada, detecta choques con la ventana, la grúa y la cuadrilla, propone un plan que el jefe de obra aprueba por correo y libera la restricción cuando el camión pasa por el portón (RFID).

## Estructura

| Carpeta | Contenido |
|---|---|
| `firmware/` | Portón conectado: LILYGO T-SIM7670G-S3 (4G) + RC522 |
| `api/` | Hono en Cloudflare Workers + D1: API, agente, cron (único Worker) |
| `web/` | SvelteKit estático servido por el mismo Worker: panel, aprobación, página del camionero |
| `agent/` | Clientes Claude y Gmail (en rama `feat/agente`, por integrar a `api/`) |
| `data/` | Datos sintéticos (obra, ventanas, OC, proveedores, cuadrillas, rutas GPS) |
| `scripts/` | Replay de rutas grabadas y utilidades |
| `docs/` | Documentación del proyecto |

## Cómo correrlo

```bash
npm install            # workspaces api/ y web/
npm run dev            # TODO: definir scripts al crear el esqueleto
cd firmware && pio run -t upload
```

TODO: variables de entorno, migración D1, despliegue y modo replay.

## Documentación

- [Resumen](docs/00-resumen.md) · [Cómo funciona](docs/01-arquitectura.md) · [Hardware](docs/02-hardware.md) · [Agente](docs/03-agente.md) · [API y esquema D1](docs/04-api.md)
- [Datos sintéticos](docs/05-datos-sinteticos.md) · [Demo](docs/06-demo.md) · [Pitch](docs/07-pitch.md) · [Mentorías](docs/08-mentorias.md) · [Declaración](docs/09-declaracion.md)
- [Estructura y migración](docs/10-estructura.md) · [Decisiones](docs/decisiones.md) · [TODO](docs/TODO.md)
