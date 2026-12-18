# StockSense — equipo Root

Repositorio del equipo **Root** en el Hack 2026 CChC (18 al 20 de diciembre de 2026). **Track:** Agentes para la obra.

Agente de abastecimiento para la bodega de obra: mide el stock con balanzas y RFID, anticipa quiebres y prepara la solicitud de compra para que el administrador la apruebe por correo.

## Estructura

| Carpeta | Contenido |
|---|---|
| `firmware/` | PlatformIO para LILYGO T-SIM7670G-S3 (3× HX711 + RC522) |
| `backend/` | App SvelteKit en Cloudflare Workers + D1 (API, panel, aprobación) |
| `agent/` | Agente Claude y sus herramientas |
| `dashboard/` | Panel web de bodega |
| `data/` | Datos sintéticos (materiales, proveedores, programa de obra) |
| `scripts/` | Replay de datos grabados y utilidades |
| `docs/` | Documentación del proyecto |

## Cómo correrlo

```bash
cp .env.example .env          # completar variables
cd backend && npm install && npm run dev
cd firmware && pio run -t upload
```

TODO: pasos de migración D1, despliegue y modo replay.

## Documentación

- [Resumen](docs/00-resumen.md) · [Arquitectura](docs/01-arquitectura.md) · [Hardware](docs/02-hardware.md) · [Agente](docs/03-agente.md) · [API](docs/04-api.md)
- [Datos sintéticos](docs/05-datos-sinteticos.md) · [Demo](docs/06-demo.md) · [Pitch](docs/07-pitch.md) · [Mentorías](docs/08-mentorias.md) · [Declaración](docs/09-declaracion.md)
- [Decisiones](docs/decisiones.md) · [TODO](docs/TODO.md)
