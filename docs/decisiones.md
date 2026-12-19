# Registro de decisiones

Propósito: trazabilidad de cada decisión técnica y su motivo (25% de la rúbrica).

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-12-18 | Correo (Gmail) en vez de Telegram para alertas y aprobación | El jefe de obra ya vive en el correo; deja registro formal y permite enlaces Aprobar/Rechazar |
| 2026-12-18 | Software desde cero en el evento | Regla de avance construido (30% de la rúbrica); se usan librerías open source y agentes de IA |
| 2026-12-18 | LILYGO T-SIM7670G-S3 con 4G | La losa en obra no tiene WiFi; 4G hace la solución realista |
| 2026-12-18 | Solo SvelteKit (sin Hono) en Cloudflare Workers + D1 | Una app para API, panel y aprobación: un despliegue y un dominio. Se descarta el esqueleto `worker/` de la rama `feat/stocksense-base` |
| 2026-12-18 | Aprobación por página con POST, no por enlace GET | Gmail y los antivirus abren enlaces solos y aprobarían sin que nadie mire |
| 2026-12-18 | Gmail REST API y Claude con `fetch` nativo (rama `feat/agente`) | Compatibles con Workers, sin dependencias pesadas. Detalle en `docs/decisiones-agente.md` de esa rama |
| 2026-12-18 | **Pivote a Testigo** (trazabilidad del hormigón) | StockSense (bodega con balanzas) descartado en mentoría: el inventario de bodega ya está cubierto. ObraPulse (despachos JIT) evaluado y descartado por menor diferenciación |
| 2026-12-18 | HX711 y celdas de carga fuera del MVP | No aportan a Testigo; foco en temperatura y RFID |
| 2026-12-18 | Eliminada la cifra "13% de horas-hombre perdidas por falta de materiales" | No tiene respaldo verificable. Se usan cifras del estudio Gemines/CChC 2026 |
| 2026-12-18 | Madurez Nurse-Saul con T₀ = 0 °C ajustable | Método estándar y simple (ASTM C1074); T₀ por mezcla queda configurable |
| 2026-12-18 | Madurez, banda y cumplimiento calculados en código; Claude extrae, orquesta y redacta | Resultado auditable y repetible; el LLM no inventa números |
| 2026-12-18 | Regla de cumplimiento simplificada (`k7·f'c` a 7 días), declarada como tal | No inventar criterios normativos; la aceptación real la define un profesional con NCh1998 |
| 2026-12-18 | El agente nunca autoriza descimbres, certifica ni reclama solo | Decisiones estructurales y contractuales requieren a una persona responsable |
| 2026-12-18 | DS18B20 (OneWire) como sonda; NTC 10 kΩ de respaldo | Digital, sumergible, barata y fácil de conseguir; no requiere calibrar ADC |
| 2026-12-18 | Lecturas por lotes con buffer offline e inserción idempotente (`device_id`, `ts`) | En obra se corta la red; reintentos no duplican datos |
| 2026-12-18 | Modo replay con series grabadas a tiempo acelerado | Una losa tarda 3 días; la demo dura 3 minutos. También es respaldo si falla el hardware |
| 2026-12-18 | Tags RFID en la tapa de la probeta | Reemplaza el plumón; se lee sin línea de vista y resiste suciedad |
