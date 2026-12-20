# Arquitectura

Propósito: qué piezas hay y cómo se conectan.

```
Excel Gantt ──import_gantt.py──> seed_ruido.sql ──POST /api/reset──> D1
                                                     │ clasificación (noise_classify.ts) + avisos (workdays.ts)
Sensor (celular /sensor o ESP32) ──POST /api/noise──> Worker ──> noise_rules.ts: Leq 1 min, excedencia, escalamiento
Vecino /vecino/<token> ──reclamo──> Worker ──> expediente (noise.ts)
                                       │
                                       └─ waitUntil ──> agente (Claude + herramientas) ──> Gmail
                                                           │
                                       jefe de obra (pestaña Aprobaciones) ──> notificar_vecinos / notificar_municipio
                                       capataz <── WhatsApp (Meta) · jefe de terreno <── reporte diario (Gmail)
```

## Piezas
- **Un Worker de Cloudflare** (`api/`): Hono para `/api/*`; el resto lo sirve como estático desde `web/build` (SvelteKit con adapter-static).
- **D1**: Gantt (actividades, dependencias, feriados), equipo, receptores, avisos, muestras de ruido, alertas, reclamos, propuestas y bitácora (`events`). Esquema en [04-api.md](04-api.md).
- **Código, no modelo**: días hábiles y plazos (`schedule.ts`, `workdays.ts`), nivel de ruido por faena (`noise_classify.ts`), Leq y reglas de excedencia (`noise_rules.ts`), expediente (`noise.ts`).
- **Agente** (`api/src/agent/`): un loop manual de tool use por evento, con la lista de herramientas filtrada por trigger y revisada otra vez en código. Detalle en [03-agente.md](03-agente.md).
- **Correo**: Gmail API con OAuth (`api/src/mail/`). Sin credenciales, queda `mail_dry_run` en la bitácora.

## Reglas que viven en código
- `notificar_vecinos` y `notificar_municipio` exigen una propuesta `approved` del tipo correcto.
- El capataz y el jefe de obra se avisan sin aprobación (interno), pero solo con una alerta real.
- Tokens: `NOISE_TOKEN` para sensores y `ADMIN_TOKEN` para operar la demo; si faltan, el endpoint responde 503 (fail closed). Los enlaces de vecino y de aprobación usan tokens aleatorios por registro.

## Reloj de la demo
`demo_state.today` fija el día de la obra (jue 25-mar-2027); la hora del día es la real (America/Santiago). `POST /api/admin/day/advance` avanza un día hábil.
