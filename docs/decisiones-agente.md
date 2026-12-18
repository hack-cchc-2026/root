# Decisiones Técnicas — Módulo Agente (StockSense)

Registro de decisiones y comparativas técnicas del módulo **Agente** (tareas `A1`–`A9` en [TODO.md](TODO.md)), elaborado para trazabilidad y defensa ante el jurado técnico de la **Hack CChC 2026** (25% de la rúbrica).

Contexto alineado con [CLAUDE.md](../CLAUDE.md), [01-arquitectura.md](01-arquitectura.md), [03-agente.md](03-agente.md), [04-api.md](04-api.md) y las decisiones generales del equipo en [decisiones.md](decisiones.md).

---

## A1.1 — Protocolo y cliente de envío de correo en Cloudflare Workers

**Decisión:** **Gmail REST API v1 (OAuth2 Refresh Token + `fetch` nativo, sin SDK externo)** implementado en [`agent/gmail.ts`](../agent/gmail.ts).

### Por qué
1. **Compatibilidad total con Cloudflare Workers (V8 isolate):** el runtime Edge no expone sockets TCP salientes arbitrarios sin adaptadores especiales ni librerías Node (`net`, `tls`, `dns`). `fetch` contra HTTPS (`oauth2.googleapis.com` y `gmail.googleapis.com`) funciona de forma nativa, idéntica en desarrollo (`node scripts/test-a1.ts`) y en producción (Cloudflare Workers).
2. **Sin dominio propio requerido para la hackathon:** con una cuenta `@gmail.com` ficticia de administrador de obra, servicios como Resend restringen el envío desde dominios no verificados (generalmente solo al dueño de la cuenta). Gmail REST API envía directamente desde la cuenta configurada hacia cualquier destinatario de prueba y deja copia real en la bandeja de *Enviados*.
3. **Costo \$0 y entregabilidad alta:** aprovecha la cuota gratuita de Gmail API (~500 correos/día en cuentas estándar), devuelve `message_id` real (requerido por el contrato de `enviar_correo` en `docs/04-api.md`) y cae en inbox sin configurar registros SPF/DKIM/DMARC.
4. **Cero dependencias pesadas:** evita incorporar `googleapis` (~decenas de MB y módulos Node incompatibles con Workers). El cliente propio en TypeScript usa solo APIs Web estándar (`fetch`, `TextEncoder`, `btoa`, `crypto.randomUUID`).
5. **Nota operativa de OAuth2:** mientras la pantalla de consentimiento en Google Cloud esté en modo *Testing*, el *refresh token* expira a los 7 días — suficiente para la hackathon (48 horas). En un piloto productivo se publica la app OAuth2 o se migra a Google Workspace / dominio corporativo con Resend/SES.

### Tabla comparativa

| Criterio | Gmail REST API (OAuth2 + `fetch` nativo) ✅ | SMTP tradicional (Nodemailer) | Resend / proveedor externo | SDK `googleapis` (Node) |
|---|---|---|---|---|
| **Compatibilidad Cloudflare Workers / Edge** | **Alta** — 100% Web Standard (`fetch`, HTTPS). Sin `nodejs_compat` adicional. | **Baja** — requiere sockets TCP (`net`/`tls`) y polyfills; propenso a fallas en isolates V8. | **Alta** — REST sobre HTTPS con `fetch`. | **Baja** — diseñado para Node.js; bundle excesivo e incompatibilidades en Edge. |
| **Latencia** | **Baja** (~350–700 ms: refresh OAuth2 + POST `/send`; cacheable en memoria). | **Media–Alta** (~800–1500 ms por handshake TCP/TLS + diálogo SMTP). | **Muy baja** (~150–300 ms, 1 solo HTTP POST). | **Media** (overhead de inicialización y dependencias). |
| **Confiabilidad en demo** | **Alta** — entrega real desde/hacia `@gmail.com` ficticio, sin DNS propio y con `message_id`. | **Media** — posibles bloqueos de puerto 465/587, *app passwords* y errores TLS en vivo. | **Media en demo sin dominio** — plan gratuito restringe destinatarios si no hay dominio DNS verificado. | **Baja** — riesgo de error de build/bundle en despliegue Cloudflare. |
| **Costo** | **\$0** (cuota gratuita Gmail API). | **\$0** (cuenta Gmail). | **\$0** en free tier (requiere dominio propio para uso real). | **\$0** (open source). |
| **Mantenibilidad** | **Alta** — ~150 líneas TS puras sin dependencias, auditables y tipadas. | **Media** — requiere mantener polyfills y credenciales SMTP en Edge. | **Alta** — API muy simple una vez verificado el dominio. | **Baja** — acoplamiento innecesario a Node y actualizaciones pesadas. |

---

## A1.2 — Consumo de Claude API y elección de modelo

### A1.2a — Cliente HTTP: `fetch` nativo vs `@anthropic-ai/sdk`

**Decisión:** **`fetch` nativo contra `POST https://api.anthropic.com/v1/messages` con wrapper TypeScript tipado** en [`agent/claude.ts`](../agent/claude.ts).

#### Por qué
1. **Un solo endpoint, control total:** StockSense solo necesita Messages API (`/v1/messages`) con `tools`, `tool_result` y bloques `image` (base64 para A8). No requiere helpers de streaming complejos ni sub-APIs.
2. **Peso mínimo en Worker y portabilidad directa:** cero dependencias en `package.json`, funciona sin instalación en Node 24 y agrega <3 KB al bundle de Cloudflare Workers (arranque en frío mínimo).
3. **Resiliencia explícita para la demo:** el wrapper incluye `AbortSignal.timeout` y reintentos acotados con *exponential backoff* ante códigos transitorios (`429`, `500`, `502`, `503`, `529`), garantizando estabilidad si la API tiene un pico momentáneo durante la presentación.
4. **Seguridad y auditoría:** tipos estrictos alineados con el contrato JSON de `docs/04-api.md` y manejo de errores que nunca expone `ANTHROPIC_API_KEY`.

#### Tabla comparativa

| Criterio | `fetch` nativo + wrapper TS propio ✅ | `@anthropic-ai/sdk` |
|---|---|---|
| **Compatibilidad Cloudflare Workers / Edge** | **Óptima** — solo `fetch` y `AbortSignal.timeout`. Cero polyfills. | **Alta** — soporta Edge, pero suma árbol de dependencias y tamaño de bundle. |
| **Latencia** | **Mínima** — sin capa adicional ni cold-start por parseo del SDK. | **Mínima** (overhead despreciable en runtime, leve en cold-start). |
| **Confiabilidad en demo** | **Alta** — reintentos (`429/5xx/529`) y timeout explícitos bajo nuestro control. | **Alta** — reintentos integrados, pero menos transparente al depurar payloads exactos. |
| **Costo** | **\$0** (misma tarifa de Anthropic API). | **\$0** (misma tarifa de Anthropic API). |
| **Mantenibilidad** | **Alta** — ~170 líneas claras, sin riesgo de *breaking changes* de SDK durante la hack. | **Media** — facilita tipos automáticos si se usan muchas APIs (Files, Batches, etc.), innecesario aquí. |

### A1.2b — Elección de modelo: Claude Sonnet vs Haiku vs Opus

**Decisión:** **Claude Sonnet (`claude-sonnet-5-5`, configurable vía `ANTHROPIC_MODEL`)** tanto para el **loop de Tool Use** (A2–A7) como para **Visión de guías de despacho** (A8).

#### Por qué
1. **Mejor equilibrio velocidad / precisión en Tool Use multi-paso:** el agente debe decidir cuándo llamar `consultar_stock`, `proyectar_quiebre`, `redactar_solicitud`, `enviar_correo` y `registrar_hallazgo`, respetando estrictamente la regla de *nunca comprar sin aprobación humana*. Sonnet sigue esquemas JSON y reglas de autonomía con mucha mayor consistencia que Haiku, evitando falsas alertas o parámetros inválidos.
2. **Excelente precisión en Visión (tarea A8 — guías de despacho):** leer guías chilenas fotografiadas con celular (tablas, SKU, cantidades, posibles reflejos o caligrafía/sellos) exige capacidad visual superior a Haiku, sin pagar la latencia ni el costo de Opus.
3. **Latencia apta para demo en vivo:** responde en ~1–3 s por turno de herramienta, permitiendo mostrar el flujo completo (retiro → análisis → correo) en pocos segundos frente al jurado.
4. **Configurabilidad sin cambios de código:** `ANTHROPIC_MODEL` permite cambiar a `claude-haiku-5-5` para pruebas de bajo costo/volumen o a `claude-opus-5-5` si una guía compleja lo amerita.
5. **Verificación de ID vigente:** `claude-sonnet-5-5` es la versión vigente de la familia Sonnet (confirmable en cualquier momento vía `GET /v1/models`).

#### Tabla comparativa

| Criterio | Claude Sonnet (`claude-sonnet-5-5`) ✅ | Claude Haiku (`claude-haiku-5-5`) | Claude Opus (`claude-opus-5-5`) |
|---|---|---|---|
| **Compatibilidad Cloudflare Workers / Edge** | **Alta** — mismo endpoint `/v1/messages`. | **Alta** — mismo endpoint `/v1/messages`. | **Alta** — mismo endpoint `/v1/messages`. |
| **Latencia** | **Media–Baja** (~1–3 s/turno; fluida en demo en vivo). | **Muy baja** (~0.4–1 s/turno). | **Alta** (~3–8 s/turno; riesgo de espera incómoda en vivo). |
| **Confiabilidad en demo (Tool Use + Visión A8)** | **Alta** — alta adherencia a esquemas JSON, reglas de autonomía y lectura de guías de despacho. | **Media** — ideal para clasificación simple, mayor riesgo de error en tool-calling multi-paso y OCR difícil de guías. | **Muy alta** — excelente razonamiento, pero sobre-dimensionado para la lógica (los cálculos ya van en código determinista). |
| **Costo** | **Medio** — óptimo para volumen de una bodega y presupuesto de hackathon. | **Bajo** — más barato para tareas rutinarias de alto volumen. | **Alto** — innecesario dado que la proyección de quiebre se calcula en SQL/TS. |
| **Mantenibilidad** | **Alta** — un solo modelo cubre texto, tools y visión (configurable vía `ANTHROPIC_MODEL`). | **Media** — obligaría a mantener un segundo modelo para visión A8. | **Alta** — mismo esquema, mayor costo operativo. |

---

## A1.3 — Arquitectura del Agente

**Decisión:** **Loop nativo de Tool Use en TypeScript dentro del mismo Cloudflare Worker (SvelteKit)** usando `platform.context.waitUntil()` para ejecución asíncrona tras el ACK HTTP al ESP32-S3.

### Por qué
1. **Alineación directa con el contrato del equipo (`docs/04-api.md`):** el documento establece que `runAgent(env, event)` vive dentro de la app (`src/lib/server/agent/`) y llama funciones directas sobre D1, no llamadas HTTP entre microservicios.
2. **Ahorro de batería y resiliencia 4G en terreno:** la placa LILYGO T-SIM7670G-S3 solo necesita recibir `200 OK` tras guardar la lectura en D1 (~30–80 ms). El agente se dispara en segundo plano con `waitUntil()`, sin bloquear el módem 4G ni provocar timeouts si Claude tarda varios segundos.
3. **Un solo despliegue, un solo dominio y cero cold-starts cruzados:** coherente con la decisión previa del equipo ("Solo SvelteKit en Cloudflare Workers + D1"). No hay CORS, ni autenticación entre servicios, ni dos pipelines que fallen en plena demo.
4. **Transparencia y control total ante el jurado:** un loop explícito (`while` acotado por `MAX_STEPS`, p. ej. 6 iteraciones) con `switch` sobre las 5 herramientas permite loguear cada paso, acotar costos, evitar bucles infinitos y explicar en vivo exactamente cómo razona el agente (sin "cajas negras" de frameworks).

### Tabla comparativa

| Criterio | Loop nativo TS en Cloudflare Worker (`ctx.waitUntil`) ✅ | Frameworks JS (LangChain.js / Mastra) | Servidor Python separado (CrewAI / LangGraph) |
|---|---|---|---|
| **Compatibilidad Cloudflare Workers / Edge** | **Óptima** — TypeScript puro, integración directa con binding D1 y `waitUntil()`. | **Media** — dependencias pesadas, posibles incompatibilidades con V8 isolates y bundling complejo. | **Nula en Workers** — requiere host externo adicional (Railway/Fly/Render/VPS). |
| **Latencia** | **Mínima** — ACK al ESP32 en <80 ms; acceso local al binding D1 sin saltos HTTP extra. | **Media** — mayor bundle y overhead de abstracciones en cada paso. | **Alta** — saltos de red extra Worker ↔ Python ↔ DB/API y posibles cold-starts en free tiers. |
| **Confiabilidad en demo** | **Alta** — un único servicio desplegado, flujo determinista y trazable línea por línea. | **Media** — bugs en capas de abstracción y versiones cambiantes difíciles de depurar bajo presión. | **Media–Baja** — segundo punto de falla, tokens/URLs adicionales y riesgo de *sleep* del contenedor. |
| **Costo** | **\$0** (free tier de Cloudflare Workers + D1). | **\$0** (solo consumo de tokens). | **\$0–\$10/mes** (infraestructura separada + mantenimiento). |
| **Mantenibilidad** | **Alta** — ~150 líneas comprensibles por todo el equipo; encaja directo con `docs/04-api.md`. | **Media–Baja** — curva de aprendizaje y rigidez frente a contratos simples del proyecto. | **Baja** — dos lenguajes, dos deploys y contratos HTTP duplicados durante un fin de semana. |

---

## A1.4 — Seguridad y gestión de secretos en repositorio público

**Decisión:** Separación estricta entre plantilla versionada (`.env.example`), archivo local ignorado (`.env` / `.dev.vars`) y secretos en nube (`wrangler secret put`), más endurecimiento de `.gitignore`.

### Por qué
- El repositorio `hack-cchc-2026/root` es **público**: cualquier secreto commiteado queda comprometido de inmediato.
- Se agregaron al `.gitignore` los patrones `dist/`, `.env.local`, `.env.*.local`, `*.pem`, `*.key`, `credentials.json`, `token.json` y `.DS_Store`, preservando todos los patrones previos del equipo.
- Tanto `agent/claude.ts` como `agent/gmail.ts` y `scripts/test-a1.ts` nunca imprimen API keys, client secrets ni refresh tokens en consola ni en mensajes de error.
- Como refuerza `docs/04-api.md`, los enlaces de aprobación de compras que enviará el agente en `A5` usarán una página de confirmación con `POST` (nunca aprobación directa por `GET`) para evitar aprobaciones accidentales disparadas por escáneres de seguridad de correo.
