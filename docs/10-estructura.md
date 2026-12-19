# Estructura del proyecto y migración desde `feat/obrapulse-1b`

Propósito: mostrar la estructura objetivo del repo, compararla con lo construido en la rama `feat/obrapulse-1b` y definir qué se reutiliza, qué se mejora y cómo se pasa a nuestro stack (Hono + SvelteKit estático en un Worker de Cloudflare, D1 y Claude).

---

## 1. Estado de las ramas

| Rama | Qué tiene | Stack | Uso |
|---|---|---|---|
| `dev/obra` / `main` | Docs de ObraPulse, esqueleto vacío (`firmware/`, carpetas) | — | Base |
| `feat/agente` | `agent/claude.ts`, `agent/gmail.ts` (fetch, sin SDK), script de prueba | TS sin dependencias | **Reutilizar tal cual** |
| `feat/obrapulse-1b` | App completa (~9.000 líneas): agente JIT + portero DTE, aprobación Gmail, panel, simulador ESP32, test e2e | Node + Hono + React/Vite + JSON en disco + Gemini | **Fuente de lógica y UI a migrar** |

## 2. Estructura actual de `feat/obrapulse-1b`

```
obrapulse/
├── server/                      Node + Hono (puerto 3001)
│   ├── index.ts                 Rutas: /api/state, /api/reset, /api/iot/gps, /api/iot/rfid,
│   │                            /api/agent/driver-message|driver-audio|inspect-dte, /api/approvals/:token/*
│   ├── db.ts                    Store JSON en data/db.json + seed (deliveries, providers, approvals, claims, agent_logs)
│   ├── env.ts                   Variables de entorno
│   ├── approvals.ts             Aplica la decisión (permuta de ventanas, reclamo) + página HTML
│   ├── agent/orchestrator.ts    Dos agentes: JIT (atrasos) y Portero DTE 52; prompts
│   ├── agent/tools.ts           9 herramientas (declaraciones Gemini + handlers)
│   ├── clients/gemini.ts        Cliente Gemini (texto, visión, audio) con fallback
│   ├── clients/gmail.ts         Cliente Gmail OAuth
│   └── utils/sample-dte.ts      Guía de despacho de ejemplo (imagen generada)
├── src/                         React + Vite + Tailwind (una pantalla, polling 2 s)
│   ├── App.tsx, api.ts, types.ts
│   └── components/              TopBar, ActionStrip, AgentDrawer, PortonView, DteView, ProveedoresView, Icons
├── scripts/                     simulate-esp32.ts, test-clients.ts, test-agent-flow.ts, test-obrapulse.ts
└── docs/decisiones-obrapulse.md
```

## 3. Estructura objetivo (nuestro stack)

Monorepo con dos carpetas y **un solo Worker desplegado**: Hono sirve la API en `/api/*` y entrega el build estático de SvelteKit para todo lo demás. Un despliegue, un dominio, sin CORS.

```
root/
├── package.json                     npm workspaces: ["api", "web"]
├── api/                             Hono en Cloudflare Workers (el único Worker)
│   ├── package.json
│   ├── wrangler.toml                D1 "DB", cron, assets → ../web/build (SPA), /api/* va al Worker
│   ├── migrations/0001_init.sql     Esquema de docs/04-api.md §5
│   └── src/
│       ├── index.ts                 App Hono; export default { fetch, scheduled }; export type AppType
│       ├── routes/                  positions, arrivals, proposals, dashboard, replay, reset, track (P3)
│       ├── lib/
│       │   ├── db.ts                Consultas D1 (una función por consulta)
│       │   ├── eta.ts               Haversine, ETA, conflictos, ventanas libres (código puro)
│       │   ├── eta.test.ts          Test con la ruta late-rebar (~40 min de atraso)
│       │   ├── positions.ts         ingestPosition(): entrada única (flota, replay, chofer)
│       │   └── replay.ts            Inyecta data/routes/*.json acelerado
│       ├── agent/
│       │   ├── claude.ts            ← feat/agente
│       │   ├── prompt.ts            ← prompts de orchestrator.ts, adaptados
│       │   ├── tools.ts             10 herramientas (docs/03-agente.md) con input_schema de Claude
│       │   └── run.ts               runAgent(env, event): loop de tool use
│       ├── mail/
│       │   ├── gmail.ts             ← feat/agente
│       │   └── templates.ts         Correo de propuesta, aviso proveedor, aviso capataz
│       └── vision/dte.ts            (P3) Lectura de guía con visión de Claude
├── web/                             SvelteKit con adapter-static (SPA, sin servidor propio)
│   ├── vite.config.ts               SvelteKit 3: adapter-static (fallback index.html) y proxy /api en el plugin
│   ├── package.json                 "imports": { "#lib/*": "./src/lib/*" } (SvelteKit 3 usa #lib, no $lib; importar con extensión: #lib/api.ts)
│   └── src/
│       ├── lib/api.ts               Cliente tipado hc<AppType> (RPC de Hono)
│       ├── lib/components/          TopBar, Timeline, AgentLog, Porton, Suppliers, Map
│       └── routes/
│           ├── +layout.ts           ssr = false (todo en el navegador)
│           ├── +page.svelte         Panel (polling a /api/dashboard)
│           ├── approve/[token]/     Muestra el plan; botones hacen POST a /api/proposals/:token
│           └── track/[token]/       (P3) Página del camionero: envía la ubicación del navegador
├── firmware/                        Portón conectado: LILYGO 4G + RC522
├── data/
│   ├── seed.sql                     Obra, ventanas, OC, proveedores, cuadrillas, camiones
│   └── routes/                      real.json (grabada con la LILYGO), late-rebar.json
├── scripts/
│   ├── simulate-gate.ts             ← simulate-esp32.ts (solo llegada RFID)
│   └── e2e.ts                       ← test-obrapulse.ts (replay → propuesta → aprobar → llegada)
└── docs/
```

```mermaid
flowchart LR
  subgraph web[web/ · SvelteKit estático]
    UI[Panel]
    AP[approve/token]
    TR[track/token · P3]
  end
  subgraph api[api/ · Hono en el Worker]
    P[/api/positions/]
    A[/api/arrivals/]
    PR[/api/proposals/]
    D[/api/dashboard/]
    R[/api/replay/start/]
    CR[scheduled · cron]
    IN[positions.ts]
    ETA[eta.ts]
    RUN[agent/run.ts]
    TL[agent/tools.ts]
    GM[mail/gmail.ts]
    DB[db.ts]
  end
  FL[API de flota] --> P
  PT[Portón LILYGO] --> A
  UI --> D
  AP --> PR
  TR --> P
  P --> IN
  R --> IN
  IN --> ETA
  ETA -- en riesgo --> RUN
  CR --> RUN
  RUN --> TL
  TL --> ETA
  TL --> GM
  TL --> DB
  A --> DB
  A --> RUN
  PR --> DB
  PR --> RUN
  D --> DB
  DB --> D1[(D1)]
```

Por qué este esquema (ver [decisiones.md](decisiones.md)):
- **Cron nativo**: la revisión antes de cada ventana es el handler `scheduled` del mismo Worker.
- **API independiente del panel**: la consumen fuentes externas (flota, portón, chofer); se prueba sola con `curl`.
- **Trabajo en paralelo**: BE en `api/`, UI en `web/`; los tipos se comparten con el cliente RPC de Hono, sin paquete aparte.
- **Un solo despliegue**: el Worker sirve los archivos de `web/build`; no hay CORS ni dos URLs.
- Se renuncia al render en servidor y a las form actions de SvelteKit: no hacen falta para la demo.

### Configuración del Worker (confirmada en la documentación de Cloudflare)

```toml
# api/wrangler.toml
name = "obrapulse"
main = "src/index.ts"            # app Hono: export default { fetch: app.fetch, scheduled }
compatibility_date = "2026-12-19"

[assets]
directory = "../web/build"       # salida de SvelteKit con adapter-static
binding = "ASSETS"
not_found_handling = "single-page-application"   # /approve/abc → index.html
run_worker_first = ["/api/*"]    # solo /api/* pasa por Hono

[[d1_databases]]
binding = "DB"
database_name = "obrapulse"
database_id = "TODO"

[triggers]
crons = ["*/5 * * * *"]          # revisión antes de cada ventana
```

- Requiere Wrangler 4.20 o superior (`run_worker_first` con lista de rutas).
- Despliegue: `npm run build -w web` y luego `wrangler deploy` desde `api/` (dejarlo en un solo script).
- Desarrollo local: `vite dev` en `web/` con proxy de `/api` a `wrangler dev`, o `wrangler dev` sirviendo el build (sin recarga en vivo).

## 4. Equivalencias de stack

| `feat/obrapulse-1b` | Nuestro stack | Nota |
|---|---|---|
| Hono en Node (`@hono/node-server`) | Hono en Workers | Mismo framework; cambia el punto de entrada (`export default`) y `c.env` en vez de `process.env` |
| JSON en `data/db.json` | D1 (SQLite) | Workers no tiene disco; D1 aguanta escrituras concurrentes |
| Gemini function calling | Claude tool use | Mismo patrón (declaración → llamada → resultado). Cambia el formato de mensajes |
| Gemini visión (DTE) | Claude visión | Soportado (bloques `image`) |
| Gemini audio (mensaje del chofer) | — | Claude no recibe audio. Descartar o transcribir aparte (P3, otro servicio a declarar) |
| React + Vite + Tailwind | SvelteKit estático + Tailwind | Las clases y la estructura visual se copian casi igual |
| `GET /api/approvals/:token/approve` aplica la decisión | Vista `approve/[token]` + `POST /api/proposals/:token` | GET solo muestra; el botón hace POST |
| `x-device-token` | `Authorization: Bearer` por fuente/portón | Contrato en 04-api.md |
| Horas `"HH:MM"` en texto | Segundos Unix | Comparaciones correctas y sin ambigüedad de zona |

## 5. Mapa de migración, archivo por archivo

Acciones: **Reutilizar** (copiar casi igual) · **Adaptar** (misma lógica, otra forma) · **Reescribir** (cambia la lógica) · **Descartar**.

| Origen (`obrapulse/`) | Destino | Acción | Qué cambia |
|---|---|---|---|
| `server/clients/gmail.ts` | `api/src/mail/gmail.ts` | Reutilizar (usar el de `feat/agente`) | Ya es fetch puro; elegir uno de los dos |
| `server/clients/gemini.ts` | `api/src/agent/claude.ts` | Descartar → `feat/agente` | Cliente Claude ya hecho |
| `server/agent/orchestrator.ts` | `api/src/agent/run.ts` + `prompt.ts` | Adaptar | Loop de tool use de Claude; los prompts se conservan casi enteros |
| `server/agent/tools.ts` | `api/src/agent/tools.ts` + `lib/eta.ts` | Adaptar / reescribir | Handlers a D1; ETA y validación de ventanas pasan a código (ver §6) |
| `server/approvals.ts` | `api/src/routes/proposals.ts` + `web/src/routes/approve/[token]/` | Adaptar | GET muestra, POST decide; al aprobar, enviar avisos de verdad |
| `server/db.ts` (seed) | `api/migrations/0001_init.sql` + `data/seed.sql` | Reescribir | Tablas en vez de un objeto; los datos de ejemplo se reutilizan |
| `server/index.ts` | `api/src/index.ts` + `api/src/routes/*` | Reutilizar / adaptar | Mismas rutas Hono; handlers contra D1 |
| `server/env.ts` | Tipo `Bindings` de Hono + `wrangler.toml` | Adaptar | `c.env` en vez de `process.env`; secretos con `wrangler secret put` |
| `server/utils/sample-dte.ts` | `api/src/vision/` (P3) | Reutilizar si hay tiempo | — |
| `src/components/*.tsx` | `web/src/lib/components/*.svelte` | Adaptar | JSX → Svelte; clases Tailwind iguales |
| `src/App.tsx`, `api.ts`, `types.ts` | `web/src/routes/+page.svelte` + `web/src/lib/api.ts` | Adaptar | Polling a `/api/dashboard` con cliente `hc<AppType>`; los tipos salen de la API |
| `scripts/simulate-esp32.ts` | `scripts/simulate-gate.ts` | Adaptar | Solo llegada; el GPS lo cubre el replay |
| `scripts/test-obrapulse.ts` | `scripts/e2e.ts` | Adaptar | Contra la URL desplegada |
| `scripts/test-clients.ts`, `test-agent-flow.ts` | `scripts/test-a1.ts` de `feat/agente` | Descartar | Ya existe |
| `docs/decisiones-obrapulse.md` | `docs/decisiones.md` | Adaptar | Traer las decisiones que sigan vigentes |

## 6. Qué mejorar al migrar

Revisado en el código de la rama (rutas, herramientas y aprobaciones):

| # | Hoy en `feat/obrapulse-1b` | Riesgo | Mejora |
|---|---|---|---|
| 1 | El GPS envía `delay_minutes` ya calculado (50 por defecto); la posición no se usa para nada | El jurado pregunta "¿y qué aporta el GPS?" | ETA calculada en `eta.ts` desde las posiciones |
| 2 | `GET /api/approvals/:token/approve` aplica la decisión | Gmail o un antivirus abre el enlace y aprueba solo | Página que muestra el plan + botón POST |
| 3 | Las nuevas ventanas de la permuta las escribe el LLM como texto (`"10:00-11:30"`) y no se validan contra la grúa ni el corte de las 13:00 | Plan aprobado que choca con otra ventana | `buscar_ventana_libre` entrega solo opciones válidas y `proponer_plan` rechaza en código una ventana ocupada |
| 4 | Al aprobar la permuta no se avisa al proveedor ni al capataz; el reclamo aprobado se marca `SENT` sin enviar correo | El flujo se corta justo en la parte que se muestra | `notificar_proveedor` y `notificar_capataz` envían Gmail tras la aprobación |
| 5 | No hay restricciones: solo un estado por entrega | Se pierde el calce con el ejemplo oficial (Last Planner) | Tabla `restrictions` (abierta, en riesgo, liberada) ligada a la partida |
| 6 | Persistencia en un archivo JSON | No funciona en Workers; escrituras concurrentes se pisan | D1 |
| 7 | Horas como texto `"HH:MM"` | Errores al comparar y al cruzar medianoche | Segundos Unix |
| 8 | Cuadrilla, contacto y proveedor como texto dentro de la entrega | No se puede reasignar una cuadrilla ni medir por proveedor | Tablas `crews`, `suppliers`, `activities` |
| 9 | Las reglas "nunca hagas X" están en el prompt | El modelo puede saltarlas | Bloqueo en código: los avisos fallan si la propuesta no está aprobada |

Ideas de la rama que **se conservan** (buenas para la demo y el pitch):
- Corte municipal de descargas (13:00) como restricción de la ventana → columna `sites.unload_cutoff`.
- Horas-hombre en riesgo por hora de la cuadrilla, como KPI del panel → columna `activities.hh_at_risk_per_hour`.
- Grúa como recurso crítico y ruta crítica → `orders.needs_crane`, `orders.critical`.
- Puntaje OTIF (a tiempo + completo) con alerta bajo 85%. En el MVP solo "a tiempo"; "completo" llega con la lectura de la guía (P3).
- Reclamo directo a operaciones del proveedor con SLA, pasando por aprobación (P3).
- Diseño del panel: una pantalla, tema oscuro de alto contraste, bitácora del agente desplegable.

## 7. Plan de migración

Orden pensado para tener el end-to-end primero. Cada paso deja algo que funciona.

| # | Paso | Rol | Listo cuando |
|---|---|---|---|
| 1 | Esqueleto: workspaces, `api/` (Hono + D1) y `web/` (SvelteKit estático) servidos por un Worker; desplegar | BE + UI | `/` muestra el panel vacío y `/api/health` responde en la URL pública |
| 2 | `migrations/0001_init.sql` + `data/seed.sql` (datos de la rama, adaptados) | BE + PD | Tablas y datos en D1 remoto |
| 3 | Copiar `claude.ts` y `gmail.ts` de `feat/agente` a `api/src/` | UI | Correo de prueba sale desde el Worker |
| 4 | `eta.ts` + test con `late-rebar` | BE | Test da ~40 min de atraso y choque con la grúa |
| 5 | `positions.ts` + rutas `/api/positions`, `/api/replay/start`, `/api/reset` | BE | El replay mueve el camión y cambia la ETA |
| 6 | `agent/tools.ts` + `prompt.ts` + `run.ts` (portar desde la rama) | BE | Con el choque se crea una propuesta válida |
| 7 | `/api/proposals/:token` + vista `approve/[token]` + avisos al proveedor y capataz | UI | Aprobar desde el celular envía los dos correos |
| 8 | Panel: portar TopBar, ActionStrip (ventanas), AgentDrawer (bitácora) a Svelte | UI | Se ve en el proyector |
| 9 | `/api/arrivals` + firmware del portón + `simulate-gate.ts` | HW + BE | Tarjeta libera la restricción y baja el puntaje |
| 10 | `scripts/e2e.ts` | BE | Corre el flujo completo contra la URL desplegada |
| 11 | (P3) Página del camionero `track/[token]`, lectura de la guía con visión, OTIF completo, reclamo a operaciones | BE + UI | — |

Los pasos 1–8 son el imprescindible del sábado a mediodía ([TODO.md](TODO.md)).

## 8. Riesgos de migrar

- **Página del camionero**: la geolocalización del navegador se corta cuando el chofer bloquea la pantalla o cambia de app; sirve de respaldo o demo, no como fuente principal.
- **Tiempo**: la rama ya funciona en local. Si a la hora del control de avance la migración no corre end-to-end, mostrar la rama tal cual y seguir migrando.
- **Equipo**: la rama es de otro integrante; acordar la decisión con esa persona antes de reemplazarla y declarar en `decisiones.md` por qué se migra.
- **Audio del chofer**: se pierde con Claude. Si se quiere mantener, hay que sumar un servicio de transcripción y declararlo.
- **OAuth de Gmail en Workers**: el refresh token va como secreto (`wrangler secret put`), nunca en el repo.
