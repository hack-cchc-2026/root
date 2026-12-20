# CLAUDE.md — SiteHush: agentes que previenen la paralización de la obra (equipo Root, Hack CChC 2026)

Contexto para agentes de IA que trabajan en este repo. Responder en español y de forma breve.

## Evento
- Hack CChC 2026 (Cámara Chilena de la Construcción), Track 2 "Agentes para la obra". Apoquindo 6750, piso -1, Las Condes.
- Vie 18 dic 16:00 → dom 20 dic 14:00. Ficha se cierra dom 09:00; demo el domingo.
- Rúbrica preselección: pertinencia 25%, avance construido en el evento 30%, decisiones técnicas 25%, valor de uso 20%. Final: demo funcional 30%, pertinencia/impacto 25%, decisiones técnicas 25%, claridad del pitch 20%. **Primero end-to-end, después features.**

## Proyecto
Agente que lee la carta Gantt de la obra, marca las faenas ruidosas y: (1) redacta los avisos a vecinos antes de que venza el plazo de la ordenanza; (2) con un sensor (celular o ESP32) detecta excedencias, identifica faena y capataz y le manda una medida, escalando al jefe de obra a los 15 min; (3) ante un reclamo arma el expediente (dB, faena, aviso previo, medidas) y propone la respuesta. Todo lo que sale a vecinos o al municipio lo aprueba el jefe de obra.

Pitch: "Hoy la obra se entera del problema de ruido cuando llega el fiscalizador; con nuestro agente, el vecino ya fue avisado, el capataz corrigió en el minuto y la defensa está lista."

Docs clave: `docs/00-resumen.md`, `docs/03-agente.md` (triggers, herramientas, 5 preguntas), `docs/06-demo.md`, `docs/fuentes.md` (toda cifra o norma debe estar ahí), `docs/TODO.md`.

## Reglas de dominio
- El sensor es **indicativo y preventivo**, calibrado; nunca decir que es medición legal (eso es SMA/ETFA bajo DS 38).
- Plazo de aviso (10 días hábiles), horarios de faena y umbrales (60 dB(A) diurno, 55 fuera de horario, 45 de 21 a 07 h) son **configuración**: la norma está por verificar ([fuentes.md](docs/fuentes.md)).
- Números (dB, Leq, fechas, días hábiles, duraciones) se calculan en código; Claude decide, propone y redacta (máx 5 líneas, español de obra).
- `notificar_vecinos` y `notificar_municipio` bloqueados en código sin propuesta aprobada. El capataz y el jefe de obra se avisan sin aprobación (interno).
- Demo: reloj simulado en el jue 25-mar-2027 (pilas de socalzado en curso; la excavación masiva parte a 10 dh).
- No afirmar que grabamos una ruta real con la LILYGO (no ocurrió).

## Historia (no repetir)
- StockSense (balanzas en bodega) y Testigo (hormigón): descartadas.
- ObraPulse (despachos de materiales): mentores dijeron que no es dolor. Su código se **eliminó** del repo; no reintroducir el nombre.
- Planner diario desde la Gantt: abandonado por el ruido; de ahí vienen `api/src/lib/schedule.ts` (calendario hábil + CPM, reproduce el Excel) y `scripts/import_gantt.py`.
- Sin HX711 ni pesaje.

## Datos
- Obra A del paquete de documentación tipo de la CChC (ficticio): `data/obra-tipo/` (en `.gitignore`, se extrae del zip del evento). Derivado en el repo: `data/gantt_a.json`.
- Personas, vecinos y receptores inventados. Correos de demo en variables de entorno (`DEMO_EMAIL_JEFE_OBRA`, `DEMO_EMAIL_CAPATAZ`, `DEMO_EMAIL_VECINOS`, `DEMO_EMAIL_MUNICIPIO`), nunca en el código ni en el seed.

## Stack
- App: monorepo con un solo Worker de Cloudflare. `api/` = Hono (API, agente, D1). Worker y D1 se llaman `root-ruido` y `web/` = SvelteKit estático servido por el mismo Worker.
- Agente: API de Claude con tool use (SDK oficial), en `api/src/agent/`. Gmail en `api/src/mail/`.
- Sensor plan B: página `/sensor/[token]` con Web Audio. Plan A (P1): LILYGO T-SIM7670G-S3 + micrófono I2S INMP441, firmware en `firmware/` (Arduino CLI; 4G con TinyGSM o WiFi). DevKit + MAX9814 solo de referencia.
- Tests con `node --test` (no vitest). `npm test` y `tsc --noEmit` en verde antes de cada commit.

## Repo público: nada sensible en git
El repo `hack-cchc-2026/root` es **público**.
- **Nunca** subir API keys, credenciales OAuth de Gmail, tokens (`NOISE_TOKEN`, `ADMIN_TOKEN`, de sensor o vecino), contraseñas ni archivos `.env`/`.dev.vars`.
- Secretos locales en `api/.dev.vars` (ignorado); en producción con `wrangler secret put`. En el repo solo `api/.dev.vars.example` con nombres sin valores.
- Correos en seed y docs: solo direcciones ficticias.
- Antes de proponer un commit, revisar el diff buscando secretos y datos personales. Si algo se filtró, hay que **rotar** la credencial.

## Reglas
- Sin datos personales reales.
- Declarar toda API, servicio o material nuevo en `docs/09-declaracion.md`.
- Registrar decisiones en `docs/decisiones.md`.
- Código y nombres de archivo en inglés; documentación en español.
