# Decisiones Técnicas y Respaldo Empírico — ObraPulse: Portero Digital JIT (Opción 1B)

Documentación ejecutiva y técnica del proyecto **ObraPulse** para el **Hack 2026 CChC** — **Track 02: "Agentes para la Obra"** (Edificio Apoquindo Norte, Las Condes, Santiago).

---

## 1. Respaldo Empírico — Estudio CChC–Gemines (octubre 2026)

Cada componente del agente y de la interfaz responde directamente a una brecha cuantificada por el estudio **CChC–Gemines (octubre 2026)** sobre abastecimiento y logística de última milla en obras chilenas:

| Hallazgo CChC–Gemines (oct 2026) | Dato | Cómo lo resuelve ObraPulse |
|---|---|---|
| Cumplimiento de plazos críticos | **79%** | Priorización automática de despachos en **ruta crítica** (`OC-4410`, losa Piso 6) y uso coordinado de **Grúa Torre #1**. |
| Entregas bajo metodología JIT | **67%** | Torre de Control JIT con línea de tiempo `09:00–13:00` y respeto estricto del **corte municipal 13:00 hrs** en Las Condes. |
| Uso de ventanas horarias asignadas | **65%** | Permuta inteligente de ventanas ante atrasos GPS/audio, desplazando cargas con holgura (`OC-4415`) sin detener cuadrillas. |
| Obras sin visibilidad en tiempo real | **84%** | Telemetría en vivo desde **LILYGO ESP32-S3 4G (GPS + RFID RC522)** + dashboard con polling cada 2 segundos. |
| Trazabilidad real de extremo a extremo | **5%** | Registro auditable de cada lectura, foto DTE 52, llamada a herramientas Gemini, aprobación humana y ajuste OTIF en `agent_logs`. |
| Pérdida de jornada laboral en espera/búsqueda | **15%–17,5%** | KPI en vivo de **Horas-Hombre Protegidas** cuantificando el impacto sobre cuadrillas de enfierradores, carpinteros e instaladores. |
| Errores en despachos recibidos | **30%** | Conciliación automática **Gemini Vision (DTE 52)** vs. Orden de Compra, detectando faltantes (ej. `105/120`, `-12,5%`) y patentes distintas. |
| Informalidad en reportes y coordinaciones | **47%** | Estructuración automática de audios/mensajes del chofer en español chileno hacia propuestas formales con token único. |
| Llamado directo al vendedor comercial ante fallas | **67%** | **Regla CChC–Gemines:** omite al vendedor comercial y abre ticket directo a **Operaciones / Post-venta** del proveedor (SLA 24 hrs). |
| Expectativa de reposición rápida ante incidencias | **98%** | Aprobación 1-clic por Gmail que autoriza el envío inmediato del reclamo con evidencia DTE 52 y detalle exacto del faltante. |

---

## 2. Marco Regulatorio — Resolución Exenta SII Nº 144 (octubre 2026)

La **Res. Ex. SII Nº 144** (emitida en **octubre 2026**, con vigencia inicial en **noviembre 2026** y exigencia plena en **mayo 2027**) estandariza los datos de transporte obligatorios en la **Guía de Despacho Electrónica (DTE 52)** para traslado de bienes.

ObraPulse aprovecha esta estandarización mediante **Gemini Vision** para extraer de forma automática desde la fotografía tomada en portón:

- `folio_dte` (folio tributario electrónico)
- `patente` (vehículo transportista)
- `chofer_nombre` y `chofer_rut`
- `rut_transportista`
- `fecha_emision`
- `items[]` (`descripcion`, `cantidad`, `unidad`)

### Reglas de conciliación en portón (`conciliar_dte_contra_oc` / `registrar_recepcion_porton`)

| Desviación vs. Orden de Compra | Estado registrado | Acción del agente |
|---|---|---|
| `<= 2%` y material/patente correctos | `ACEPTADO` | Cierra recepción sin incidencia y suma al scorecard OTIF. |
| `> 2%` y `<= 20%` | `ACEPTADO_CON_REPARO` | **No rechaza el camión solo.** Abre ticket formal a Operaciones (SLA 24h), crea aprobación 1-clic por Gmail y recalcula OTIF. |
| `> 20%` o material equivocado | `ESCALADO` | Bloquea cierre automático, exige intervención del Administrador de Obra y genera alerta prioritaria. |

---

## 3. Decisiones Técnicas

| Decisión | Elección adoptada | Alternativas descartadas | Justificación técnica |
|---|---|---|---|
| **Modelo LLM & resiliencia** | `gemini-3.5-flash-lite` vía `fetch` nativo (`x-goog-api-key`) + *circuit breaker* (5 min) + fallback a `gemini-flash-latest` + preservación de `thoughtSignature` | SDKs pesados, `/v1beta/openai`, `gemini-3.5-flash` sin fallback | `gemini-3.5-flash-lite` responde en ~0,5–1,5 s por turno con alta precisión en *Function Calling* encadenado, Visión DTE 52 y Audio multimodal. `gemini-3.5-flash` sufrió HTTP 429 (cuota free tier) y picos 503 durante pruebas. Conservar `parts` íntegros (incluyendo `thoughtSignature`) garantiza compatibilidad multi-turno. |
| **Sensórica en portón** | **Exclusión deliberada de balanzas / celdas de carga HX711** | Balanzas de bandeja para tornillos/tarugos | En obra gruesa (acero A630-420H, paneles de moldaje, pallets de porcelanato) no es viable pesar camiones ni bultos pesados en celdas de carga de mesa. La entrada de valor está en el **portón y la Grúa Torre #1**, no en una bandeja menor. |
| **Hardware IoT de terreno** | **LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G, GPS + lector RFID RC522)** + cámara de celular/PC | Solo WiFi de obra o sensores cableados | Las faenas y portones rara vez cuentan con WiFi estable. La conectividad 4G envía webhooks HTTPS livianos (`POST /api/iot/gps` y `POST /api/iot/rfid`) mientras el celular captura la foto del DTE 52. |
| **Aprobaciones humanas** | **Gmail REST API (OAuth2 + `fetch` nativo)** con botones 1-clic idempotentes + respaldo en UI | SMTP/Nodemailer, bots de Telegram, aprobación automática por LLM | El Administrador de Obra opera sobre su correo formal; el endpoint es idempotente (evita doble aplicación), devuelve una página HTML ejecutiva de confirmación y registra errores en `agent_logs` sin caer el servidor. |
| **Persistencia local** | Store JSON (`obrapulse/data/db.json`) en Node.js + Hono | `better-sqlite3` (`node-gyp` / C++) | 100% compatible con Windows sin compiladores nativos ni fricción de instalación; permite `Resetear Demo` instantáneo y auditoría legible del estado. |
| **Frontend Control Tower** | React + Vite + Tailwind CSS (1 pantalla, polling 2 s, `MediaRecorder` real) | Dashboards multipágina complejos | Tema oscuro industrial de alto contraste legible en 5 segundos frente al jurado/mentor. |

---

## 4. Respuestas a las 5 Preguntas del Track 02

1. **¿Quién es el dueño del agente?**
   - Operación diaria: **Bodeguero / Portero de Obra**.
   - Aprobación de excepciones (permuta de ventanas, reparos y reclamos formales): **Administrador / Jefe de Obra**.
2. **¿Cuándo actúa?**
   - De forma **proactiva por evento** ante: (a) atrasos GPS reportados por el camión/ESP32-S3, (b) mensajes de texto o audios del chofer, (c) escaneo de tag RFID en portón y (d) fotografía de la Guía de Despacho Electrónica DTE 52.
3. **¿Hasta dónde llega solo?**
   - **Puede autónomamente:** consultar agenda y Grúa Torre #1, validar la ordenanza municipal 13:00, evaluar ruta crítica, extraer campos SII Nº 144 por visión, conciliar cantidades, redactar propuestas/reclamos, enviar correos de aprobación y recalcular el Scorecard OTIF.
   - **Nunca hace solo:** reprogramar ventanas horarias definitivas, rechazar físicamente un camión ni enviar reclamos vinculantes sin aprobación humana explícita.
4. **¿Cómo se corrige y mejora?**
   - Mediante **aprobación / rechazo humano en 1 clic** (vía Gmail o panel web), registro completo de trazabilidad en `agent_logs`, y **Scorecard OTIF autoaprendido** que actualiza `On-Time`, `In-Full` y `OTIF` tras cada recepción, activando una **alerta preventiva** cuando un proveedor cae bajo el **85%**.
5. **¿Qué necesita en una empresa real (producción)?**
   - Integración con ERP/compras (ej. iConstruye, SAP, Softland) para sincronizar Órdenes de Compra reales, maestros de proveedores/contactos de Operaciones, calendario oficial de grúas y permisos municipales, persistencia SQL administrada (Cloudflare D1 / PostgreSQL) y tokens OAuth2 publicados en Google Workspace / correo corporativo.

---

## 5. Contrato API IoT (ESP32-S3 4G)

Ambos endpoints aceptan `Content-Type: application/json`. Para dispositivos físicos se valida el header `x-device-token: <DEVICE_TOKEN>` (para simulación desde el frontend se acepta `source: "demo"`).

### `POST /api/iot/gps` — Alerta de atraso en ruta (dispara Agente JIT)

**Payload JSON:**
```json
{
  "oc_id": "OC-4410",
  "delay_minutes": 50,
  "lat": -33.4148,
  "lng": -70.5941,
  "message": "ESP32-S3 4G GPS: detención detectada en Autopista Central (+50 min)."
}
```

**Ejemplo `curl`:**
```bash
curl -X POST http://localhost:3001/api/iot/gps \
  -H "Content-Type: application/json" \
  -H "x-device-token: TU_DEVICE_TOKEN" \
  -d '{"oc_id":"OC-4410","delay_minutes":50,"lat":-33.4148,"lng":-70.5941,"message":"Detención en Autopista Central (+50 min)."}'
```

### `POST /api/iot/rfid` — Llegada física a portón (lector RC522)

**Payload JSON:**
```json
{
  "tag_uid": "TAG-OC-4410",
  "timestamp": "2026-12-19T10:20:00.000Z",
  "minutos_atraso": 50
}
```

**Ejemplo `curl`:**
```bash
curl -X POST http://localhost:3001/api/iot/rfid \
  -H "Content-Type: application/json" \
  -H "x-device-token: TU_DEVICE_TOKEN" \
  -d '{"tag_uid":"TAG-OC-4410","timestamp":"2026-12-19T10:20:00.000Z","minutos_atraso":50}'
```

### Simulador incluido
```powershell
cd obrapulse
npm run simulate:esp32           # envía GPS + RFID
npx tsx scripts/simulate-esp32.ts gps
npx tsx scripts/simulate-esp32.ts rfid
```
