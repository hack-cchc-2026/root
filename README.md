# Testigo — equipo Root

Repositorio del equipo **Root** en el Hack CChC 2026 (18 al 20 de diciembre de 2026). **Track 2:** Agentes para la obra.

> "Hoy una losa con hormigón defectuoso se descubre el día 28, con 3 o 4 pisos encima. Con Testigo, el día 3."

Testigo es un agente que sigue cada m³ de hormigón desde que llega el mixer hasta que sale el resultado del laboratorio. Cruza tres evidencias: la guía de despacho (foto), las probetas con tag RFID asociadas a un elemento y la temperatura de la losa (madurez). Si la losa queda bajo la banda esperada, la marca **en observación** y propone una acción al jefe de obra por correo. Cuando llega el informe de laboratorio, arma el reclamo con toda la evidencia y ajusta la nota de la hormigonera.

**Testigo es una alerta temprana de riesgo, no una certificación estructural.** La curva de madurez se calibra por mezcla y la entrega la hormigonera (ASTM C1074); la de este repo es ilustrativa.

## Estructura

| Carpeta | Contenido |
|---|---|
| `firmware/` | PlatformIO para LILYGO T-SIM7670G-S3: sonda DS18B20 + RC522, envío por 4G con buffer offline |
| `backend/` | App SvelteKit en Cloudflare Workers + D1: API, panel y página de aprobación |
| `agent/` | Agente Claude (tool use, visión para guías, lectura de PDF) y cliente Gmail |
| `dashboard/` | Panel: curvas de temperatura y madurez, trazabilidad, propuestas, ranking de hormigoneras |
| `data/` | Datos sintéticos: obra, mezcla G25, guías, series de temperatura, PDFs de laboratorio, hormigoneras |
| `scripts/` | Modo replay (series grabadas a tiempo acelerado) y utilidades |
| `docs/` | Documentación del proyecto |

## Cómo correrlo

```bash
cp .env.example .env          # completar variables
cd backend && npm install && npm run dev
cd firmware && pio run -t upload
```

TODO: migración D1, despliegue y modo replay.

## Documentación

- [Resumen](docs/00-resumen.md) · [Arquitectura](docs/01-arquitectura.md) · [Hardware](docs/02-hardware.md) · [Agente](docs/03-agente.md) · [API y esquema D1](docs/04-api.md)
- [Datos sintéticos](docs/05-datos-sinteticos.md) · [Demo](docs/06-demo.md) · [Pitch](docs/07-pitch.md) · [Mentorías](docs/08-mentorias.md) · [Declaración](docs/09-declaracion.md)
- [Decisiones](docs/decisiones.md) · [TODO](docs/TODO.md)
