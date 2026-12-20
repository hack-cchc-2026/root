# API y esquema D1

Propósito: contratos del Worker (`api/src/index.ts`). Todas las respuestas son JSON con `ok`.

## Endpoints
| Método y ruta | Auth | Qué hace |
|---|---|---|
| `GET /api/health` | — | Cuenta tablas (prueba de vida) |
| `GET /api/ruido` | — | Panel: config, medidor en vivo, serie de la última hora, faena activa, avisos, alertas, reclamos, mapa, propuestas pendientes, bitácora |
| `POST /api/noise` | `NOISE_TOKEN` | Muestra del sensor `{sensor_id, ts, leq_10s, lmax?}` (leq_10s 0–140 dB, ts a ±1 h). Devuelve `{minute_leq, over, action, alert_id}`; al abrir o escalar una alerta dispara al agente |
| `GET /api/vecino/:token` | token del enlace | Calendario de faenas ruidosas y avisos del receptor |
| `POST /api/vecino/:token/reclamo` | token del enlace | `{texto?, minutos_atras?}`. Crea el reclamo y dispara al agente |
| `GET /api/admin/agents` | sesión o `ADMIN_TOKEN` | Pestaña Agentes: catálogo (agente → eventos → herramientas, desde `NOISE_TOOLS_BY_TRIGGER`), últimas 30 ejecuciones con sus pasos (agrupadas por `run` en `events`) y los insights |
| `GET /api/comunidad` | público | Página del QR: fase, avance según programa, término, horario, medidas de hoy y avisos enviados. Sin datos personales ni tokens |
| `POST /api/comunidad/reclamo` | público | `{categoria: ruido\|polvo\|camiones\|horario\|seguridad\|otro, texto (5–500), contacto?}` → `{folio}`; dispara `complaint`. 429 sobre 20 reportes en 10 min |
| `GET /api/proposals/:token` | token del enlace | Vista de la propuesta (aviso, respuesta con expediente, o reclasificación) |
| `POST /api/proposals/:token` | token del enlace | `{decision: approve\|reject, comment?}`. 409 si ya se decidió. Al aprobar un aviso o una respuesta, el agente la envía |
| `POST /api/reset` | `ADMIN_TOKEN` | Recarga la Gantt (seed), clasifica y planifica los avisos |
| `POST /api/admin/run/:job` | `ADMIN_TOKEN` | `weekly` (avisos que vencen), `daily` (medidas del día a cada capataz) `trends` (tendencias de ruido → insights) `clima` (pronóstico × faenas → insights) o `reporte` (reporte del día al jefe de terreno) |
| `POST /api/admin/day/advance` | `ADMIN_TOKEN` | Avanza un día hábil el reloj de la demo |
| `POST /api/admin/config` | `ADMIN_TOKEN` | Ajusta umbrales, offset de calibración y tiempos |
| `POST /api/admin/alerts/:id/false` | `ADMIN_TOKEN` | Marca una alerta como falsa alarma |
| `GET /api/admin/links` | `ADMIN_TOKEN` | Enlaces de vecinos y del sensor |
| `GET /api/admin/proposals` | sesión o `ADMIN_TOKEN` | Pendientes del jefe de obra con todo para decidir (texto, fechas, expediente) |
| `POST /api/admin/proposals/:id` | sesión o `ADMIN_TOKEN` | `{decision: approve\|reject, comment?}`. Aprobado → el agente envía (`noise_decision`). 409 si ya se decidió |
| `POST /api/admin/gantt` | sesión o `ADMIN_TOKEN` | Importar Gantt: `{texto, inicio}`. `texto` = filas pegadas desde Excel (TSV) o CSV con encabezado ID, EDT, Actividad, Duración, Predecesoras (`12FC-3`). Recalcula fechas por CPM, reclasifica ruido, rehace avisos pendientes y tareas de la Gantt; conserva configuración, contactos, mediciones y reclamos. 400 con mensaje legible si hay ciclos, IDs repetidos o predecesoras desconocidas |
| `POST /api/admin/simulate/noise` | sesión o `ADMIN_TOKEN` | Simulación de demo: muestras de los últimos minutos a 82 dB en el sensor por las mismas reglas; si abre alerta despierta al agente. Queda en la bitácora como simulado |
| `GET /api/admin/contacts` | sesión o `ADMIN_TOKEN` | Contactos por rol (correo o WhatsApp) y si hay respaldo en variables de entorno (sin mostrar su valor) |
| `POST /api/admin/contacts` | sesión o `ADMIN_TOKEN` | `{rol, email?}` o `{rol, whatsapp?}` (capataces, solo dígitos con código de país). Vacío = vuelve al respaldo. En la bitácora queda el rol, no el valor |
| `GET /api/admin/tasks?fecha=` | sesión o `ADMIN_TOKEN` | Tareas del día (por defecto, el día de la obra) |
| `POST /api/admin/tasks/:id` | sesión o `ADMIN_TOKEN` | `{estado: pendiente\|cumplida\|no_cumplida, nota?}` |
| `GET /api/admin/reports` | sesión o `ADMIN_TOKEN` | Reportes diarios con resumen y datos |

Si falta el secreto de un endpoint con token, responde 503 (fail closed).

## Reglas de ruido (código, `noise_rules.ts`)
- Leq de 1 minuto = promedio energético de las muestras de 10 s más el offset de calibración.
- En horario de faena: alerta si el Leq de 1 min supera 60 dB durante 3 min seguidos. Fuera de horario: basta un minuto sobre 55.
- Escala al jefe de obra una vez, a los 15 min de alerta abierta. Cierra en el primer minuto bajo el límite.
- Todo es configurable (`noise_config`); la norma está por verificar ([fuentes.md](fuentes.md)).

## Esquema
Una sola migración: [`api/migrations/0001_init.sql`](../api/migrations/0001_init.sql).
- `events`: bitácora (agente, humano, sensor, sistema).
- `proposals`: `kind` = `neighbor_notice` | `complaint_reply` | `reclassify`, `plan_json`, `token`, `status`.
- Gantt: `gantt_activities`, `gantt_deps`, `holidays`. Equipo: `people` (correos desde `DEMO_EMAIL_*`, nunca en la base).
- Ruido: `noise_profiles`, `activity_noise`, `sensors`, `noise_samples`, `noise_alerts`, `noise_config`.
- Vecinos: `receptors` (token del enlace), `notices` (un aviso por faena ruidosa), `complaints` (con `expediente_json`).
- `demo_state`: el "hoy" de la obra.
