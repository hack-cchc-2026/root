# API y contratos

Propósito: contratos entre firmware, backend, agente y panel para avanzar en paralelo. Cambiar algo aquí = avisar al equipo.

App única SvelteKit en Cloudflare Workers (`@sveltejs/adapter-cloudflare`) con D1 (`platform.env.DB`). Tiempos en segundos Unix (UTC). Respuestas JSON.

---

## 1. Firmware → backend

Headers: `Authorization: Bearer <DEVICE_TOKEN>`, `Content-Type: application/json`

### `POST /api/temperature`
Lote de lecturas (sirve también para vaciar el buffer offline).
```json
{ "device": "sonda-1", "readings": [ { "ts": 1734550000, "temp_c": 21.4 }, { "ts": 1734550060, "temp_c": 21.6 } ] }
```
- El backend asocia `device` → elemento activo (`devices.element_id`).
- `ts` del módem; si es `null`, usa la hora de llegada.
- Lecturas duplicadas (`device`, `ts`) se ignoran (reintentos idempotentes).

Respuesta `200`: `{ "ok": true, "stored": 2, "element_id": "losa-p6-cd", "status": "normal" }` · `400` inválido · `401` token.

### `POST /api/rfid`
```json
{ "device": "lector-1", "uid": "04A1B2C3", "ts": 1734550000 }
```
UID en hex mayúsculas sin separadores. Respuesta: `{ "ok": true, "specimen": { "uid": "04A1B2C3", "element_id": null } }` (crea la probeta si no existe; queda pendiente de asignar).

---

## 2. Recepción y laboratorio (panel → backend)

| Método | Ruta | Cuerpo | Qué hace |
|---|---|---|---|
| POST | `/api/deliveries` | multipart `photo` | `leer_guia` → crea `deliveries` y devuelve los campos extraídos para confirmar |
| POST | `/api/specimens/assign` | `{ uids: string[], delivery_id, element_id?, audio? }` | `asignar_probetas` |
| POST | `/api/lab-reports` | multipart `pdf` (o desde Gmail) | `leer_informe_lab` + `evaluar_cumplimiento` |
| POST | `/api/review` | `{ element_id? }` | Evaluación periódica (botón, cron o `curl`) |
| POST | `/api/replay` | `{ series: "normal" \| "bajo_banda", element_id, speed }` | Inyecta una serie de `data/` a tiempo acelerado |

## 3. Backend ↔ agente

El agente vive en la app (`src/lib/server/agent/`) y llama funciones, no HTTP. Reutiliza `agent/claude.ts` y `agent/gmail.ts` (rama `feat/agente`).

```ts
type AgentEvent =
  | { trigger: 'delivery'; delivery_id: string }
  | { trigger: 'temperature'; element_id: string }
  | { trigger: 'formwork_due'; element_id: string }
  | { trigger: 'lab_report'; lab_report_id: number }

export async function runAgent(env: Env, event: AgentEvent): Promise<{ actions: string[] }>
```

Salida de `calcular_madurez` / `evaluar_vs_banda`:
```json
{ "element_id": "losa-p6-cd", "age_h": 52, "maturity_ch": 1180,
  "est_mpa": 11.2, "band_low": 12.8, "band_high": 17.4, "below_band_count": 4, "verdict": "bajo_banda" }
```
`verdict`: `en_banda` | `bajo_banda` | `sobre_banda` | `sin_datos`.

## 4. Aprobación (correo → backend)

Los enlaces **no aprueban con GET** (Gmail y antivirus abren enlaces solos). El GET muestra la propuesta y el botón hace POST.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/proposals/:id?token=` | Página con evidencia y botones Aprobar / Rechazar |
| POST | `/api/proposals/:id` | `{ token, decision: "approve" \| "reject", comment? }` |

Aprobar un `reclamo` → envía el reclamo y ejecuta `actualizar_nota_proveedor`. Rechazar una alerta de banda → ajusta `tol` de la mezcla.

## 5. Panel

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/elements/:id` | Estado, curva de temperatura, madurez vs banda, probetas, entrega, resultados |
| GET | `/api/proposals` | Bandeja de propuestas y su estado |
| GET | `/api/suppliers` | Ranking de hormigoneras |

---

## 6. Esquema D1 (propuesta)

```sql
CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT, email TEXT, score REAL DEFAULT 5.0);
CREATE TABLE mixes (id TEXT PRIMARY KEY, grade TEXT, fc_mpa REAL,        -- ej. G25, 25
  t0_c REAL DEFAULT 0, curve_a REAL, curve_b REAL,                       -- f(M) = a + b·log10(M), ilustrativa
  tol REAL DEFAULT 0.15, k7 REAL DEFAULT 0.65);                          -- k7: regla simplificada, no NCh1998
CREATE TABLE elements (id TEXT PRIMARY KEY, kind TEXT, floor INTEGER, axis TEXT, mix_id TEXT REFERENCES mixes(id),
  poured_at INTEGER, formwork_due_at INTEGER,
  status TEXT CHECK (status IN ('normal','en_observacion','liberado','bloqueado')) DEFAULT 'normal');
CREATE TABLE deliveries (id TEXT PRIMARY KEY, guide_no TEXT, supplier_id TEXT REFERENCES suppliers(id),
  mix_id TEXT REFERENCES mixes(id), element_id TEXT REFERENCES elements(id),
  loaded_at INTEGER, arrived_at INTEGER, m3 REAL, grade TEXT, water_added_l REAL, photo_key TEXT, raw_json TEXT);
CREATE TABLE devices (id TEXT PRIMARY KEY, element_id TEXT REFERENCES elements(id));
CREATE TABLE specimens (uid TEXT PRIMARY KEY, delivery_id TEXT REFERENCES deliveries(id),
  element_id TEXT REFERENCES elements(id), test_age_days INTEGER, created_at INTEGER);
CREATE TABLE temperature_readings (device_id TEXT, element_id TEXT, ts INTEGER, temp_c REAL,
  PRIMARY KEY (device_id, ts));
CREATE TABLE lab_results (id INTEGER PRIMARY KEY, specimen_uid TEXT REFERENCES specimens(uid),
  age_days INTEGER, mpa REAL, pdf_key TEXT, complies INTEGER, created_at INTEGER);
CREATE TABLE proposals (id INTEGER PRIMARY KEY, created_at INTEGER, element_id TEXT, delivery_id TEXT,
  type TEXT CHECK (type IN ('bloquear_descimbre','ensayo_temprano','liberar_descimbre','reclamo')),
  status TEXT CHECK (status IN ('pending','approved','rejected')) DEFAULT 'pending',
  token TEXT, subject TEXT, body TEXT, decided_at INTEGER, comment TEXT);
CREATE TABLE events (id INTEGER PRIMARY KEY, ts INTEGER, actor TEXT, -- 'agent' | 'user' | 'device'
  type TEXT, entity TEXT, entity_id TEXT, detail TEXT);
```
- Alertas = `proposals` + `events` (sin tabla `alerts` aparte).
- Fotos y PDFs: guardar clave (`photo_key`, `pdf_key`); almacenamiento TODO (R2 o base64 en D1 para la demo).
