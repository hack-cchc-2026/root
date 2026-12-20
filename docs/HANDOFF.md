# Handoff para agentes

Propósito: que otro agente de IA retome el proyecto sin leer la conversación anterior. Estado al sábado 19-dic-2026, noche. Las reglas permanentes están en [CLAUDE.md](../CLAUDE.md); esto es el estado y el mapa.

## 1. Contexto en 30 segundos
- **Evento**: Hack CChC 2026, Track 2 "Agentes para la obra". **La ficha se cierra el dom 20-dic a las 09:00; la demo es el domingo** (máximo 5 min).
- **Rúbrica final**: demo funcional 30%, pertinencia e impacto 25%, decisiones técnicas 25%, claridad del pitch 20%.
- **Producto: SiteHush**, agentes que previenen la paralización de la obra con datos reales.
  - El ruido es la causa principal: 70% de las denuncias ante la SMA vinculadas a construcción.
  - Los agentes leen la Gantt, el sensor del cierro, los reclamos y el clima, y actúan antes de que llegue el fiscalizador.
  - El nombre se aplica en el panel, el login, los títulos y los correos. Los nombres técnicos no cambian: Worker y D1 `root-ruido`, la URL y los identificadores del código.
- **Pitch**: "Hoy la obra se entera del problema cuando llega el fiscalizador; con nuestro agente, el vecino ya fue avisado, el capataz corrigió en el minuto y la defensa está lista."
- **Roles**:
  - jefe de obra: aprueba en la app todo lo que sale a vecinos y municipio;
  - capataz: recibe instrucciones al celular;
  - jefa de terreno: recibe el reporte diario por correo;
  - vecino: reclama por un QR.

## 2. Qué funciona hoy (en producción)
URL: https://root-ruido.mmoraga-m3.workers.dev. Login con usuario y contraseña de admin, que están en secretos.

| Pieza | Estado |
|---|---|
| Gantt de la obra tipo CChC (113 actividades), calendario hábil, faenas ruidosas | ✅ |
| Agente (Claude, tool use manual) con 17 herramientas y 8 triggers | ✅ |
| ESP32 con micrófono enviando a `POST /api/noise` cada ~20 s (sensor `cierro-norte`) | ✅ visto en vivo el 19-dic a las 23:15 |
| Alerta → atribución a faena y capataz → instrucción al capataz → escalamiento | ✅ |
| Aprobaciones en la app (sin correo), contador en el menú | ✅ |
| Tareas del día (cada instrucción al capataz crea una tarea), Reportes, pestaña Agentes, Bitácora | ✅ |
| QR público `/comunidad` (ruido, polvo, camiones…), con folio y expediente | ✅ |
| Agentes de tendencias (historia sintética de 3 días) y de clima (escenario sintético) | ✅ |
| Correo por Gmail API; `MAIL_TO_OVERRIDE` redirige todo | ✅ |
| Capataz por **Telegram** (modo de prueba activo por secretos) | ✅ probado |
| Capataz por **WhatsApp Cloud API** | ⚠️ integrado; el token cargado es inválido ("Cannot parse access token") |
| Contactos editables en Bitácora y config (correo por rol, WhatsApp por capataz) | ✅ |
| Modo automático (cron), apagado por defecto | ✅ |
| Botón **Simular demo**: corre el guion completo con aprobación humana | ✅ desplegado; no probado de punta a punta en producción |
| Menú separado: "Jefe de obra" y "Administración" (solo visual, una sola sesión) | ✅ |

**Estado actual de producción:**
- El reloj de la demo está en el **lun 29-mar-2027**, porque se avanzó el día durante las pruebas, y tiene alertas y mensajes de prueba.
- **Antes del ensayo hay que reiniciar**: menú ⋮ → Reiniciar demo, o el botón Simular demo, que también reinicia.

## 3. Arquitectura y mapa del repo
Monorepo, un solo Worker de Cloudflare (`root-ruido`) con D1 (`root-ruido`). El Worker sirve la API Hono y el SvelteKit estático.

```
api/
  src/index.ts              rutas Hono + handler scheduled (cron)
  src/cron.ts               qué agente corre a qué hora (un solo cron cada 30 min)
  src/agent/run.ts          loop del agente (claude-opus-5-5; ruido con claude-sonnet-5-5; MAX_TURNS 8, run id por ejecución)
  src/agent/noise-tools.ts  herramientas, NOISE_TOOLS_BY_TRIGGER, prompt, catálogo de agentes
  src/lib/noise.ts          núcleo: ingesta y reglas de ruido, avisos, propuestas, expediente, dashboard, simulateNoise
  src/lib/noise_rules.ts    configuración (umbrales, horario, auto_mode) y evaluación de alertas
  src/lib/schedule.ts       calendario hábil + CPM (reproduce el Excel)
  src/lib/contacts.ts       contactos en D1 con respaldo en variables de entorno
  src/lib/ops.ts            tareas del día y reporte diario
  src/lib/community.ts      QR público
  src/lib/climate.ts        escenario de clima y riesgos
  src/lib/trends.ts         patrones horarios sobre el límite
  src/mail/                 Gmail (send.ts), WhatsApp y Telegram (whatsapp.ts)
  migrations/0001..0005     esquema D1 (0004 tareas/reportes, 0005 contactos)
web/src/
  routes/(app)/             panel con login: resumen, aprobaciones, tareas, avisos, alertas, agentes, reportes, bitacora
  routes/comunidad/         página pública del QR
  routes/approve/[token]/   aprobación por enlace (legado)
  lib/components/           app-sidebar, demo-simulation, proposal-view, ui/ (shadcn-svelte)
  lib/admin.ts              fetch admin + describeEvent (textos de la bitácora)
scripts/import_gantt.py     Gantt Excel → data/gantt_a.json y data/seed_ruido.sql
docs/                       documentación en español (ver índice abajo)
```

**Triggers y herramientas** (detalle en [03-agente.md](03-agente.md)):
- Triggers: weekly_lookahead, daily_plan, noise_exceedance, complaint, noise_decision, trend_review, climate_review, daily_report.
- Cada trigger solo ve sus herramientas, y el código lo vuelve a verificar.
- `notificar_vecinos` y `notificar_municipio` fallan sin propuesta aprobada.

## 4. Comandos
Desde la raíz `/home/mmoraga/Documents/hackathon/root` salvo que se indique otra carpeta.

| Qué | Comando |
|---|---|
| Tests (node --test, 42 en verde) | `npm test -w api` (o `cd api && npm test`) |
| Tipos | `cd api && npx tsc --noEmit` |
| Svelte | `npx svelte-check --workspace web --threshold error` |
| Build web | `npm run build -w web` |
| Deploy (build + wrangler) | `npm run deploy` |
| Migraciones remotas | `cd api && npm run db:migrate:remote` |
| Migraciones locales | `cd api && npx wrangler d1 migrations apply root-ruido --local` |
| Dev local | `cd api && npx wrangler dev --port 8799 --var ADMIN_TOKEN:tok-local-test --var NOISE_TOKEN:noise-local --var GMAIL_REFRESH_TOKEN: --var TELEGRAM_BOT_TOKEN: --var WHATSAPP_TOKEN:` |
| Llamadas admin a producción sin imprimir el token | `cd api && (set -a; . ./.dev.vars; curl -s URL -H "Authorization: Bearer $ADMIN_TOKEN")` |

Notas:
- `wrangler dev` carga `.dev.vars`, que tiene la key real de Anthropic, así que en local el agente corre de verdad.
- Los `--var` vacíos apagan el envío real de correo y mensajes; quedan como `*_dry_run` en la bitácora.

## 5. Secretos (solo nombres; valores en `api/.dev.vars` o `wrangler secret`)
- `ANTHROPIC_API_KEY`
- `ADMIN_TOKEN`, `ADMIN_USER`, `ADMIN_PASSWORD`, `NOISE_TOKEN`
- Gmail: `GMAIL_*`, `MAIL_TO_OVERRIDE`
- `DEMO_EMAIL_*`: respaldo de Contactos
- WhatsApp: `WHATSAPP_TOKEN` (inválido hoy), `WHATSAPP_PHONE_NUMBER_ID`, `DEMO_WHATSAPP_CAPATAZ`
- Telegram: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`. **Si existen, todo lo del capataz va a Telegram.** Para volver a WhatsApp, `wrangler secret delete` de ambos.
- Lista completa en `api/.dev.vars.example`.

## 6. Reglas que no se negocian
- **Repo público**:
  - nunca commitear secretos, tokens, `.dev.vars` ni datos personales;
  - en seed y docs, solo correos `example.com`;
  - revisar el diff antes de proponer un commit.
- **No leer `api/.dev.vars`**: solo cargarlo con `source` en un subshell sin imprimir valores.
- **El agente no hace commit ni push** (un hook lo bloquea). Darle al usuario los comandos desde la raíz, **sin línea Co-Authored-By**.
- **Svelte**:
  - Svelte 5 con runes y shadcn-svelte;
  - revisar cada cambio con el MCP de Svelte (`svelte-autofixer`, versión 5.61.1);
  - sin el MCP cargado, no escribir Svelte.
- **Dominio**:
  - el sensor es **indicativo y preventivo**, nunca una medición legal (eso es SMA/ETFA, DS 38);
  - los números se calculan en código y Claude redacta (máximo 5 líneas, español de obra);
  - umbrales, horarios y plazo de aviso son configuración y la norma está por verificar;
  - toda cifra va en [fuentes.md](fuentes.md);
  - no afirmar que se grabó una ruta real con la LILYGO.
- **Al cerrar o bloquear una tarea**:
  - actualizar [TODO.md](TODO.md);
  - registrar las decisiones en [decisiones.md](decisiones.md);
  - declarar las APIs nuevas en [09-declaracion.md](09-declaracion.md).
- Código en inglés, docs en español, respuestas al usuario en español y breves.
- No reintroducir ObraPulse, StockSense ni Testigo (descartados).

## 7. Trampas conocidas
- **Cuenta gratis de Cloudflare: máximo 5 cron por cuenta.** Por eso hay un solo cron (`0,30 10-21 * * 1-6`) y `src/cron.ts` decide según la hora UTC (Santiago, UTC-3).
- **La hora del reloj de la demo es real y la fecha es simulada.** De noche todo cuenta como fuera de horario (límite 55 dB hasta las 21 h y 45 dB de 21 a 07 h), así que el ESP32 abre alertas y cada una gasta una ejecución de Claude y manda un mensaje.
- **`ts` de `noise_samples` está en segundos**, no en milisegundos.
- **WhatsApp**: el texto libre solo funciona dentro de las 24 h desde que el destinatario le escribió al número. El token temporal de Meta dura 24 h.
- **El panel local y producción tienen bases D1 distintas.** El ESP32 manda a producción.
- **Importar `src/index.ts` en tests falla** (importa un `.sql`). Poner la lógica testeable en módulos aparte, como `cron.ts`.

## 8. Pendientes, por prioridad para el domingo
1. **Ficha del proyecto** (cierra a las 09:00): textos listos con el nombre SiteHush y el enfoque anti-paralización; los pega el usuario.
2. **Reiniciar producción** y ensayar con **Simular demo** de punta a punta. Revisar que llegue el Telegram y que aparezcan las aprobaciones.
3. **Revocar el token del bot de Telegram**, que quedó expuesto en un chat: `/revoke` en BotFather y `wrangler secret put TELEGRAM_BOT_TOKEN`.
4. **Pitch con enfoque anti-paralización**: actualizar [00-resumen.md](00-resumen.md), [07-pitch.md](07-pitch.md) y el guion de [06-demo.md](06-demo.md).
5. Calibrar el sensor contra una referencia y ajustar "Calibración (dB)" en Bitácora y config.
6. WhatsApp real (token válido o System User permanente), o mantener Telegram para la demo.
7. Opcionales:
   - unidades en la tarjeta de clima;
   - roles reales (login separado para jefe de obra y admin);
   - verificar la Ordenanza 45 de Ñuñoa;
   - `ADMIN_PASSWORD` más larga;
   - avisar a gabmarinh del choque de la migración 0003 con su rama.

## 9. Índice de docs
| Doc | Para qué |
|---|---|
| [00-resumen.md](00-resumen.md) | Problema, solución, usuarios y cifras |
| [01-arquitectura.md](01-arquitectura.md) | Diagrama de componentes |
| [02-hardware.md](02-hardware.md) | ESP32 / LILYGO y micrófono |
| [03-agente.md](03-agente.md) | Triggers, herramientas, roles, automáticos y programados |
| [04-api.md](04-api.md) | Endpoints |
| [05-datos-sinteticos.md](05-datos-sinteticos.md) | Qué es sintético y por qué |
| [06-demo.md](06-demo.md) | Guion de 5 min, preparación, checklist, simulación |
| [07-pitch.md](07-pitch.md) / [08-mentorias.md](08-mentorias.md) | Pitch y feedback de mentores |
| [09-declaracion.md](09-declaracion.md) | APIs y materiales declarados |
| [10-flujo.md](10-flujo.md) | Flujo de los agentes con diagramas |
| [decisiones.md](decisiones.md) / [fuentes.md](fuentes.md) / [TODO.md](TODO.md) | Decisiones, fuentes de cifras, estado |
