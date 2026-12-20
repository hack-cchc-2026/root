# SiteHush — equipo Root

Agentes que previenen la paralización de la obra con datos reales: ruido, vecinos y clima.

Repositorio del equipo **Root** en el Hack 2026 CChC (18 al 20 de diciembre de 2026). **Track:** Agentes para la obra.

El agente lee la carta Gantt de la obra, marca las faenas ruidosas y:
1. **Avisa a tiempo**: redacta el aviso a los vecinos antes de que venza el plazo de aviso (10 días hábiles, configurable).
2. **Corrige en el minuto**: un sensor (un celular o un ESP32) mide el ruido. Si se pasa del umbral, el agente identifica la faena y el capataz, le manda una medida y, si sigue a los 15 min, escala al jefe de obra.
3. **Arma la defensa**: cuando un vecino reclama, junta la medición, la faena, el aviso previo y las medidas tomadas, y propone la respuesta.

Todo lo que sale a vecinos o al municipio lo aprueba el jefe de obra: el código lo bloquea aunque el modelo lo intente. El sensor es **indicativo y preventivo**, no es una medición legal.

**Demo:** https://root-ruido.mmoraga-m3.workers.dev

## Páginas
| Ruta | Quién | Para qué |
|---|---|---|
| `/` | Oficina técnica (proyector) | Medidor en vivo, faena activa, avisos con plazo, alertas, reclamos, mapa, bitácora |
| `/sensor/<id>` | Celular en el cierro | Mide con el micrófono y envía el Leq cada 10 s (pide `NOISE_TOKEN`) |
| `/vecino/<token>` | Vecino, colegio, junta | Calendario de faenas ruidosas y botón "Reportar ruido" |
| `/approve/<token>` | Jefe de obra (desde el correo) | Aprobar o rechazar avisos y respuestas |

## Estructura
| Carpeta | Contenido |
|---|---|
| `api/` | Hono en Cloudflare Workers + D1: API, agente (Claude con tool use), correo (Gmail) |
| `web/` | SvelteKit estático (shadcn-svelte, Leaflet) servido por el mismo Worker |
| `data/` | Gantt de la obra A importada (`gantt_a.json`), seed (`seed_ruido.sql`) y configuración de la demo |
| `scripts/` | `import_gantt.py`: Carta Gantt (Excel del paquete CChC) → seed |
| `docs/` | Documentación del proyecto |

## Cómo correrlo
```bash
npm install                              # workspaces api/ y web/
cp api/.dev.vars.example api/.dev.vars   # completar; nunca subirlo a git
npm run db:migrate:local -w api
npm run dev                              # API en :8787 y panel en Vite
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" localhost:8787/api/reset   # carga la Gantt y clasifica
```
Sin `ANTHROPIC_API_KEY` el agente no corre (queda `agent_skipped` en la bitácora). Sin credenciales de Gmail, los correos quedan como `mail_dry_run`. Con `MAIL_TO_OVERRIDE`, todos los correos van a una sola bandeja de prueba.

Producción:
```bash
npx wrangler secret put NOMBRE        # desde api/, uno por cada variable de .dev.vars.example
npm run db:migrate:remote -w api
npm run deploy
```

Para regenerar el seed desde el Excel (el paquete CChC va en `data/obra-tipo/`, ignorado por git):
```bash
uv run --with openpyxl python scripts/import_gantt.py
```

## Documentación
- [Resumen](docs/00-resumen.md) · [Flujo completo](docs/10-flujo.md) · [Arquitectura](docs/01-arquitectura.md) · [Agente](docs/03-agente.md) · [API y esquema D1](docs/04-api.md)
- [Datos](docs/05-datos-sinteticos.md) · [Demo](docs/06-demo.md) · [Pitch](docs/07-pitch.md) · [Mentorías](docs/08-mentorias.md) · [Declaración](docs/09-declaracion.md)
- [Hardware (sensor ESP32, P1)](docs/02-hardware.md) · [Fuentes](docs/fuentes.md) · [Decisiones](docs/decisiones.md) · [TODO](docs/TODO.md)
