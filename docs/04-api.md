# API, contratos y esquema D1

Propósito: contratos entre firmware, backend, agente y panel para avanzar en paralelo. Cambiar algo aquí = avisar al equipo.

Un solo Worker de Cloudflare: Hono (`api/`) atiende `/api/*` con D1 (`c.env.DB`) y sirve el build estático de SvelteKit (`web/`) para el resto de las rutas. Tiempos en segundos Unix (UTC). Respuestas JSON.


### `GET /api/arrivals/:token` (sin token de acceso)
Vista del despacho para `/d/<token>` y `/arrive/<token>`; no cambia nada.
- `200` `{ "ok": true, "pass": { "truck_id", "order_id", "material", "quantity", "unit", "supplier", "eta_ts", "window_start", "window_end", "resource", "arrived_ts", "delay_min", "on_time" } }` (`arrived_ts` null si aún no llega) · `404` token desconocido

---

## 1. Entradas: posición y llegada

### Posición del camión
Todas las fuentes terminan en la misma función `ingestPosition` y en el mismo endpoint:

| Fuente | Cómo entra |
|---|---|
| API de flota del proveedor (principal) | Adaptador por plataforma: cron de Workers cada 1 min consulta la API, o la flota llama a `POST /api/positions` (webhook) |
| Enlace del chofer (P3) | Página `/track/:token` que envía la ubicación del navegador |
| Replay / flota simulada (demo) | `POST /api/replay/start` inyecta la ruta grabada acelerada |

### `POST /api/positions`
Headers: `Authorization: Bearer <POSITIONS_TOKEN>` (MVP: un token para todas las fuentes; uno por proveedor al conectar una flota real), `Content-Type: application/json`
```json
{ "vehicle_id": "PROV-ACE-07", "ts": 1766150000, "lat": -33.4085, "lon": -70.5677, "speed_kmh": 32.5 }
```
- `vehicle_id` es el identificador del camión en la flota del proveedor; se asocia a una OC en `trucks`.
- `ts` `null` → el backend usa la hora de llegada.
- `200` `{ "ok": true, "truck_id", "order_id", "eta_ts", "delay_min", "status": "on_time" | "at_risk" | "arrived", "restriction": "open" | "at_risk" | "released", "became_at_risk": bool }` · `400` cuerpo inválido · `401` token incorrecto · `404` vehicle_id desconocido · `503` token no configurado
- La ETA se calcula respecto al `ts` de la posición (el replay puede usar un reloj simulado). Dentro de la geocerca el estado de la restricción no cambia: solo la libera el portón.

### `POST /api/arrivals` (QR escaneado por el bodeguero, o tarjeta en el portón RFID)
Headers: `Authorization: Bearer <GATE_TOKEN>`
```json
{ "gate": "qr", "token": "qr-oc1001-k7m2x9" }
{ "gate": "gate-1", "uid": "04A1B2C3", "ts": 1766152700 }
```
- Va **uno solo** de `token` (QR del chofer, U8) o `uid` (tarjeta RFID, opcional). `token`: 8–64 caracteres `[A-Za-z0-9-]`.
- Llegada por QR: el chofer abre `/d/<token>` y muestra el QR, que lleva a `/arrive/<token>`. El bodeguero lo escanea con su celular y presiona **Confirmar llegada**: la página manda este POST con el `GATE_TOKEN` guardado en ese celular. Sin ese token nadie puede confirmar, ni siquiera el chofer con su propio enlace.
- `uid`: 4–10 bytes en hex; se normaliza a mayúsculas sin separadores (`04:a1:b2:c3` → `04A1B2C3`). `ts` opcional (por defecto, la hora del servidor).
- Con el replay activo para ese camión, la llegada se mide con la **hora simulada** (la ventana vive en ese reloj); el `ts` del equipo se ignora.
- A tiempo = llega antes del inicio de la **ventana comprometida** (`delay_min` redondeado = 0). Si una propuesta aprobada movió la OC a otra ventana, se mide contra la ventana anterior a esa propuesta: el atraso fue del proveedor y la obra solo se adaptó. En una transacción: inserta en `arrivals`, suma `on_time` o `late` al proveedor, libera la restricción y registra eventos (`arrival` y `restriction_status`).
- `200` `{ "ok": true, "truck_id": "truck-1", "order_id": "OC-1001", "ts": 1766152700, "delay_min": 37, "on_time": false, "duplicate": false }` · `400` cuerpo inválido · `401` token incorrecto · `404` token o tarjeta desconocidos · `503` `GATE_TOKEN` no configurado
- Escanear o pasar la tarjeta otra vez devuelve la primera llegada con `"duplicate": true` y no cambia nada.

---

## 2. Aprobación (correo → backend)

Los enlaces **no deciden con un GET**: Gmail y los antivirus abren los enlaces solos. El GET muestra la propuesta y los botones hacen POST.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/approve/:token` | Vista de `web/` con el plan y botones Aprobar / Rechazar (+ comentario) |
| GET | `/api/proposals/:token` | Datos de la propuesta para esa vista (no cambia nada) |
| POST | `/api/proposals/:token` | `{ "decision": "approve" \| "reject", "comment"?: string }` |

| GET | `/api/admin/proposals` | **ADMIN_TOKEN.** Enlaces de aprobación de las propuestas pendientes (demo sin Gmail) |

- `GET /api/proposals/:token` → `{ ok, proposal: { id, order_id, kind, status, material, supplier, eta_ts, delay_min, old_start, old_end, new_start, new_end, resource, summary, crew_changes: [{ crew_id, crew, foreman, activity_id, activity }], created_at, decided_at, comment } }` · `404`.
- Aprobar → en una transacción libera la ventana vieja, ocupa la nueva, mueve la OC y reasigna las cuadrillas del plan; después el agente (`decision`) envía los avisos. Rechazar → no avisa a nadie y sube `alert_margin_min` del proveedor en 5 min (tope 30).
- `200` `{ ok, status: "approved" | "rejected", proposal_id }` · `400` cuerpo inválido · `404` token desconocido · `409` ya decidida (también con dos clics simultáneos).
- El token (UUID aleatorio) es la credencial: nunca sale en `/api/dashboard` ni en `events`. `comment` hasta 500 caracteres.

## 3. Panel y demo

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/dashboard` | Sin token (solo lectura, datos ficticios). Todo lo que muestra el panel en un viaje a D1; ver abajo |
| POST | `/api/replay/start` | **ADMIN_TOKEN.** `{ "route": "late-rebar", "speed": 30 }` (speed 1–600, por defecto 30× ≈ 2,4 min reales). Borra las posiciones previas del camión y arranca en la hora local de la ruta (`start_local`) |
| POST | `/api/replay/tick` | Sin token. Ingiere los puntos que ya tocan según el reloj y devuelve `{ active, sim_now, progress, total, done, ingested: n, result }` (`result` = estado tras el lote, igual que `/api/positions`). El panel lo llama en cada polling; si nadie llama, el replay se pausa |
| POST | `/api/reset` | **ADMIN_TOKEN.** Vuelve al estado de `data/seed.sql` en una transacción y detiene el replay |

`GET /api/dashboard` devuelve (horas en Unix s):
```json
{
  "now": 1797657716,
  "replay": { "active": true, "route": "late-rebar", "sim_now": 1797680400, "progress": 31, "total": 145, "done": false },
  "trucks": [{ "truck_id": "truck-1", "vehicle_id": "PROV-ACE-07", "order_id": "OC-1001", "supplier": "…", "material": "…",
               "window_start": 0, "window_end": 0, "eta_ts": 0, "delay_min": 9,
               "status": "pending | on_time | at_risk | at_gate | arrived",
               "position": { "ts": 0, "lat": 0, "lon": 0, "speed_kmh": 5, "distance_km": 16.0 } }],
  "windows": [{ "id": 1, "resource": "crane | gate", "start_at": 0, "end_at": 0, "status": "free | booked",
                "order_id": "OC-1001", "material": "…", "restriction": "open | at_risk | released" }],
  "restrictions": [{ "id": 1, "order_id": "OC-1001", "status": "open | at_risk | released", "updated_at": 0,
                     "material": "…", "activity": "Losa piso 8 (enfierradura)", "activity_start": 0 }],
  "suppliers": [{ "id": "sup-ace", "name": "…", "on_time": 6, "late": 4, "alert_margin_min": 10 }],
  "site": { "name": "…", "lat": -33.41, "lon": -70.568, "geofence_m": 150 },
  "events": [{ "id": 1, "ts": 0, "actor": "system", "type": "restriction_status", "detail": { "order_id": "OC-1001", "from": "open", "to": "at_risk" } }]
}
```
- `replay` = `{ "active": false }` si no hay replay. `sim_now` es la hora simulada sin ingerir nada (el avance lo hace `/api/replay/tick`).
- `trucks.status`: `pending` sin posición; `at_gate` dentro de la geocerca esperando que el bodeguero confirme (QR); `arrived` con llegada registrada o restricción liberada. `position` = última posición (`null` si no hay) con distancia por camino estimada a la obra.
- `windows`: solo las del día local de `now`; `order_id`/`material`/`restriction` son `null` en ventanas libres.
- `events`: los 20 más recientes, del más nuevo al más viejo.
- `proposals`: las 10 últimas `{ id, order_id, kind, status, created_at, decided_at, comment, summary, new_start, new_end, crew_text }`, sin token. `crew_text`: cambios de cuadrilla como `"Enfierradores A pasa a Losa piso 7 (moldaje)"` separados por `; ` (null si no hay).

Replay "perezoso": los Workers no mantienen un loop vivo minutos, así que no hay nada corriendo en segundo plano; cada tick avanza lo que corresponde. Un `UPDATE` con guarda evita que dos paneles ingieran los mismos puntos. Cada tick ingiere su lote en dos viajes a D1 (`ingestPositions`): por punto, la latencia de la D1 remota hacía que el replay se atrasara y avanzara a saltos. Las posiciones del replay entran por `ingestPosition`, igual que una flota real.

---

## 4. Backend ↔ agente

El agente vive en el Worker (`api/src/agent/`) y llama funciones, no HTTP. El cron (`scheduled`) dispara `window_check`.

```ts
type AgentEvent =
  | { trigger: 'eta_changed'; truck_id: string }
  | { trigger: 'window_check'; window_id: number }
  | { trigger: 'arrival'; truck_id: string }
  | { trigger: 'decision'; proposal_id: number }

export async function runAgent(env: AgentEnv, event: AgentEvent, now: number): Promise<{ actions: string[] }>
```

Herramientas (entradas = `input_schema` de Claude):

| Herramienta | Entrada | Salida |
|---|---|---|
| `calcular_eta` | `{ truck_id }` | `{ eta_ts, distance_km, speed_kmh, window_start, delay_min }` |
| `detectar_conflicto` | `{ order_id }` | `{ eta, window, conflicts: [{ type: 'window'\|'crane'\|'activity', … }], crew_alternatives: [{ activity_id, activity }] }` — `crew_alternatives` solo si la cuadrilla queda esperando: tareas del día sin restricción abierta |
| `buscar_ventana_libre` | `{ order_id }` | `{ resource, after, windows: [{ id, start, end }] }` (mismo recurso, después de la ETA, que quepa la descarga y antes del corte) |
| `proponer_plan` | `{ order_id, new_window_id: number \| null, crew_changes: [{ crew_id, activity_id }], summary }` | `{ ok, proposal_id }` (sin token) · error si la ventana no está libre, es de otro recurso o ya hay una propuesta pendiente |
| `enviar_correo_aprobacion` | `{ proposal_id }` | `{ ok, message_id }` |
| `notificar_proveedor` | `{ proposal_id, message }` | `{ ok, message_id }` · `{ ok: false, error }` si la propuesta no está `approved` o no mueve la ventana |
| `notificar_capataz` | `{ proposal_id, crew_id, message }` | ídem; además falla si la cuadrilla no está en `crew_changes` del plan |

Implementación (`api/src/agent/run.ts`): loop manual con el SDK oficial (`@anthropic-ai/sdk`), modelo `claude-opus-5-5`, esfuerzo `medium`, máximo 8 turnos, herramientas con `strict: true` y respaldo del servidor ante rechazos (`fallbacks: "default"`). Cada disparador tiene su set de herramientas: `eta_changed` y `window_check` solo pueden analizar y proponer; `decision` solo puede avisar. Corre en `waitUntil` con el reloj de la demo, y cada paso queda en `events` (`agent_tool`, `agent_done`, `agent_error`; `agent_skipped` sin `ANTHROPIC_API_KEY`). La llegada al portón no llama al agente: liberar la restricción y actualizar el puntaje es código (B8).

Disparadores: `became_at_risk` en `/api/positions` y `/api/replay/tick` → `eta_changed`; aprobación → `decision`; cron cada 5 min → `window_check` (B10: ventana en < 60 min, restricción abierta y camión sin posición hace > 15 min; una vez por ventana; no corre con un replay cargado).

Correo (`api/src/mail/`): Gmail de `feat/agente`. Sin las credenciales de Gmail, cada correo queda como `mail_dry_run` en `events` y la demo sigue. `MAIL_TO_OVERRIDE` manda todo a un correo de prueba (el seed solo tiene direcciones `@example.com`). Secretos: `ANTHROPIC_API_KEY`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM`, `MAIL_TO_OVERRIDE` (ver `api/.dev.vars.example`). `APP_URL` (pública) va en `wrangler.toml`.

Avisos a terceros (`api/src/agent/notify.ts`, B7): la regla vive en código. Las herramientas reciben `proposal_id` y toman la ventana y la cuadrilla **del plan aprobado** (`plan_json`: `{ new_window_id?, crew_changes?: [{ crew_id, activity_id }], summary }`), no de la entrada del modelo; Claude solo redacta `message`. Un intento bloqueado no envía nada y queda en `events` (`notification_blocked`); un aviso enviado queda como `notify_supplier` / `notify_foreman`. El envío se inyecta (`SendMail`, misma forma que `sendGmailMessage`).

Reglas de cálculo:
- ETA = ahora + distancia restante (línea recta × 1,3 como aproximación de ruta) ÷ velocidad media de las últimas 5 posiciones (mínimo 15 km/h para no dividir por ~0). Dentro de la geocerca = llegó. Implementado en `api/src/lib/eta.ts`.
- Conflictos (`detectConflicts`): solo si está en riesgo; la descarga dura lo mismo que su ventana comprometida. Choque de grúa = traslape con otra ventana de grúa ocupada. Partida = la descarga termina después de su inicio; HH en riesgo = minutos × `hh_at_risk_per_hour`. El impacto en la cuadrilla va dentro del conflicto de partida.
- En riesgo si `eta_ts > window.start_at + alert_margin_min·60`.
- A tiempo si llega antes de `window.start_at` (atraso redondeado al minuto = 0). Con `end_at`, el fierro que llega 09:37 a la ventana 09:00–10:00 contaría como a tiempo.
- Puntaje = `on_time / (on_time + late)`.

---

## 5. Esquema D1 (propuesta)

```sql
CREATE TABLE sites (id TEXT PRIMARY KEY, name TEXT, address TEXT,
  lat REAL, lon REAL, geofence_m INTEGER DEFAULT 150, unload_cutoff INTEGER /* corte municipal de descargas */);
CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT, email TEXT,
  on_time INTEGER DEFAULT 0, late INTEGER DEFAULT 0, alert_margin_min INTEGER DEFAULT 10);
CREATE TABLE crews (id TEXT PRIMARY KEY, name TEXT, foreman TEXT, email TEXT);
CREATE TABLE activities (id TEXT PRIMARY KEY, site_id TEXT REFERENCES sites(id), name TEXT,
  start_at INTEGER, crew_id TEXT REFERENCES crews(id), hh_at_risk_per_hour REAL);
CREATE TABLE windows (id INTEGER PRIMARY KEY, site_id TEXT REFERENCES sites(id),
  resource TEXT CHECK (resource IN ('crane','gate')), start_at INTEGER, end_at INTEGER,
  status TEXT CHECK (status IN ('free','booked')) DEFAULT 'free');
CREATE TABLE orders (id TEXT PRIMARY KEY, supplier_id TEXT REFERENCES suppliers(id),
  material TEXT, quantity REAL, unit TEXT,
  window_id INTEGER REFERENCES windows(id), activity_id TEXT REFERENCES activities(id),
  critical INTEGER DEFAULT 0, needs_crane INTEGER DEFAULT 0);
CREATE TABLE restrictions (id INTEGER PRIMARY KEY, order_id TEXT REFERENCES orders(id),
  activity_id TEXT REFERENCES activities(id),
  status TEXT CHECK (status IN ('open','at_risk','released')) DEFAULT 'open', updated_at INTEGER);
CREATE TABLE trucks (id TEXT PRIMARY KEY, vehicle_id TEXT UNIQUE, rfid_uid TEXT UNIQUE,
  order_id TEXT REFERENCES orders(id), supplier_id TEXT REFERENCES suppliers(id),
  eta_ts INTEGER);
-- 0004: ALTER TABLE trucks ADD COLUMN arrival_token TEXT (índice único): QR del chofer (U8)
CREATE TABLE positions (id INTEGER PRIMARY KEY, vehicle_id TEXT, ts INTEGER,
  lat REAL, lon REAL, speed_kmh REAL);
CREATE INDEX positions_vehicle_ts ON positions(vehicle_id, ts);
CREATE TABLE proposals (id INTEGER PRIMARY KEY, order_id TEXT REFERENCES orders(id),
  kind TEXT, plan_json TEXT, subject TEXT, body TEXT, token TEXT UNIQUE,
  status TEXT CHECK (status IN ('pending','approved','rejected')) DEFAULT 'pending',
  created_at INTEGER, decided_at INTEGER, comment TEXT);
CREATE TABLE arrivals (id INTEGER PRIMARY KEY, truck_id TEXT REFERENCES trucks(id),
  ts INTEGER, on_time INTEGER, delay_min INTEGER);
CREATE TABLE events (id INTEGER PRIMARY KEY, ts INTEGER,
  actor TEXT CHECK (actor IN ('agent','human','device','system')), type TEXT, detail_json TEXT);
```

Notas:
- La ventana comprometida está en `orders.window_id`; mover la ventana = cambiar ese campo y el `status` de las ventanas.
- El margen de alerta es por proveedor (no por proveedor×material) para el MVP; separar si hay tiempo.
- `trucks.eta_ts` evita recalcular en cada lectura del panel.
