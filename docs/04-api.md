# API y contratos

Propósito: contratos entre firmware, backend y agente para que cada frente avance en paralelo. Cambiar algo aquí = avisar al equipo.

App única SvelteKit en Cloudflare Workers (`@sveltejs/adapter-cloudflare`) con D1 (`platform.env.DB`). Tiempos en segundos Unix (UTC). Todas las respuestas son JSON.

---

## 1. Firmware → backend

### `POST /api/readings`
Lectura de una balanza.

Headers: `Authorization: Bearer <DEVICE_TOKEN>`, `Content-Type: application/json`

```json
{ "device": "bodega-1", "tray": 1, "grams": 812.4, "uid": "04A1B2C3", "ts": 1734550000 }
```
| Campo | Tipo | Regla |
|---|---|---|
| `device` | string | Identificador fijo de la placa |
| `tray` | int | 1 = tornillos, 2 = tarugos, 3 = discos |
| `grams` | number | Peso **neto** (tara y factor de escala aplicados en el firmware) |
| `uid` | string \| null | Última tarjeta leída en los **30 s** previos; si no, `null`. Hex mayúsculas sin separadores |
| `ts` | int \| null | Hora de red del módem; `null` → el backend usa la hora de llegada |

Cuándo enviar: cuando el peso cambia ≥ 2 g y se mantiene estable 1 s, más un latido cada 60 s por bandeja.

Respuestas:
- `200` `{ "ok": true, "material": "tornillos", "units": 325, "delta": -12 }`
- `400` cuerpo inválido · `401` token incorrecto

### `POST /api/rfid`
Lectura de tarjeta (sirve para préstamo/devolución de herramientas).

```json
{ "device": "bodega-1", "uid": "04A1B2C3", "ts": 1734550000 }
```
Respuesta `200`: `{ "ok": true, "kind": "worker" | "tool" | "unknown", "name": "Pedro Soto (ficticio)" }`

Regla de préstamo (backend): tarjeta de herramienta leída ≤ 30 s después de una de trabajador = préstamo; herramienta sola = devolución.

Si no hay conexión: el firmware reintenta y guarda en RAM las últimas lecturas. TODO: tamaño de la cola.

---

## 2. Backend ↔ agente

El agente vive dentro de la app (`src/lib/server/agent/`) y llama funciones, no HTTP.

### Punto de entrada (lo implementa Agente, lo llama Backend)
```ts
type AgentEvent =
  | { trigger: 'withdrawal'; material_id: string; movement_id: number }
  | { trigger: 'daily_review' }

export async function runAgent(env: Env, event: AgentEvent): Promise<{ actions: string[] }>
```
- `withdrawal`: el backend lo llama tras cada movimiento con `delta < 0`.
- `daily_review`: lo llama `POST /api/review` (botón en el panel, cron o `curl`).

### Herramientas
Entradas y salidas en JSON (son el `input_schema` de las herramientas de Claude).

| Herramienta | Responsable | Entrada | Salida |
|---|---|---|---|
| `consultar_stock` | Backend | `{ material_id?: string }` | `{ items: [{ material_id, name, unit, units, min_units, last_movement_at }] }` |
| `proyectar_quiebre` | Backend | `{ material_id?: string, horizon_days?: number /* 14 */ }` | ver abajo |
| `redactar_solicitud` | Agente | `{ material_id, quantity, reason }` | `{ request_id, subject, body }` |
| `enviar_correo` | Agente | `{ request_id }` | `{ ok, message_id }` |
| `registrar_hallazgo` | Agente | `{ type, detail, material_id?, uid? }` | `{ finding_id }` |

Salida de `proyectar_quiebre`:
```json
{ "items": [{
  "material_id": "tornillos", "name": "Tornillo volcanita 6x1\"", "units": 325,
  "daily_real": 80.5, "daily_planned": 95,
  "days_left": 3.4, "stockout_date": "2026-12-22",
  "lead_time_days": 2, "order_by_date": "2026-12-20",
  "priority": "alta"
}] }
```
- Consumo diario usado = máximo entre real (últimos 3 días) y programado.
- `order_by_date = stockout_date − lead_time_days`.
- `priority`: `alta` si `order_by_date` ≤ hoy · `media` si ≤ hoy + 2 días · `baja` si no.

`registrar_hallazgo.type`: `fuera_de_horario` | `consumo_inusual` | `herramienta_no_devuelta` | `otro`.

`redactar_solicitud` inserta en `purchase_requests` con estado `pending` y genera el `token`. `enviar_correo` arma los enlaces con `PUBLIC_URL`.

---

## 3. Aprobación (correo → backend)

Los enlaces del correo **no aprueban con un GET**, porque Gmail y los antivirus abren los enlaces por su cuenta. El GET muestra una página de confirmación y el botón hace POST.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/requests/:id?token=` | Página con la solicitud y los botones Aprobar / Rechazar / Corregir |
| POST | `/api/requests/:id` | `{ token, decision: "approve" \| "reject" \| "correct", quantity?, comment? }` |

Rechazar o corregir → el backend ajusta `min_units` del material (regla en [03-agente.md](03-agente.md)).

## 4. Panel y operación

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/stock` | Igual que `consultar_stock` |
| POST | `/api/counts` | Recuento manual `{ material_id, units }` → movimiento `count` |
| POST | `/api/review` | Dispara `runAgent({ trigger: 'daily_review' })` |

---

## 5. Esquema D1 (borrador)

```sql
CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT, email TEXT, lead_time_days INTEGER);
CREATE TABLE materials (id TEXT PRIMARY KEY, name TEXT, unit TEXT, tray INTEGER UNIQUE,
  unit_weight_g REAL, units INTEGER, min_units INTEGER, supplier_id TEXT REFERENCES suppliers(id));
CREATE TABLE tags (uid TEXT PRIMARY KEY, name TEXT, kind TEXT CHECK (kind IN ('worker','tool')));
CREATE TABLE readings (id INTEGER PRIMARY KEY, ts INTEGER, device TEXT, tray INTEGER, grams REAL, uid TEXT);
CREATE TABLE movements (id INTEGER PRIMARY KEY, ts INTEGER, material_id TEXT, delta INTEGER,
  source TEXT CHECK (source IN ('scale','dispatch_guide','count')), uid TEXT);
CREATE TABLE schedule (date TEXT, material_id TEXT, planned_units INTEGER, PRIMARY KEY (date, material_id));
CREATE TABLE purchase_requests (id INTEGER PRIMARY KEY, created_at INTEGER, material_id TEXT, quantity INTEGER,
  status TEXT CHECK (status IN ('pending','approved','rejected','corrected')), token TEXT,
  subject TEXT, body TEXT, decided_at INTEGER, comment TEXT);
CREATE TABLE findings (id INTEGER PRIMARY KEY, ts INTEGER, type TEXT, detail TEXT, material_id TEXT, uid TEXT,
  status TEXT CHECK (status IN ('open','confirmed','dismissed')));
CREATE TABLE tool_loans (id INTEGER PRIMARY KEY, tool_uid TEXT, worker_uid TEXT, out_at INTEGER, returned_at INTEGER);
```
