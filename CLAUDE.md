# CLAUDE.md — ObraPulse (equipo Root, Hack CChC 2026)

Contexto para agentes de IA que trabajan en este repo. Responder en español y de forma breve.

## Evento
- Hack CChC 2026 (Cámara Chilena de la Construcción), Track 2 "Agentes para la obra". Apoquindo 6750, piso -1, Las Condes.
- Vie 18 dic 16:00 → dom 20 dic 14:00. Control de avance obligatorio el sábado. Ficha se cierra dom 09:00; demo el domingo.
- Rúbrica preselección: pertinencia 25%, avance construido en el evento 30%, decisiones técnicas 25%, valor de uso 20%. Final: demo funcional 30%, pertinencia/impacto 25%, decisiones técnicas 25%, claridad del pitch 20%. **Primero end-to-end, después features.**
- Ejemplos oficiales del Track 2 con los que calza: "agente que toma las restricciones de la reunión semanal y les hace seguimiento hasta liberarlas" y "agente que anticipa faltantes de materiales".

## Proyecto
**ObraPulse**: agente que trata cada material crítico de la semana como una **restricción** del programa (Last Planner). Sigue el camión del proveedor por GPS, calcula la hora estimada de llegada (ETA), la cruza con la ventana horaria, la grúa y la cuadrilla y, si hay riesgo, propone un plan. El jefe de obra aprueba por Gmail; recién entonces el agente avisa al proveedor y al capataz. Al llegar, el bodeguero escanea el QR del chofer: se registra la hora real, se libera la restricción y se actualiza la puntualidad del proveedor (contra la ventana comprometida).

Pitch: "La orden de compra ya es digital, pero el despacho muere en WhatsApp: el atraso se descubre cuando la cuadrilla y la grúa ya están esperando. ObraPulse avisa antes y propone qué hacer."

Respaldo (estudio Gemines/CChC 2026, 43 mandantes): 79% pone los plazos entre sus dos principales problemas con proveedores; 67% no logra coordinar despachos con el avance real; solo 5% tiene trazabilidad en tiempo real y 84% ha tenido problemas por no saber dónde venía su pedido; 15% de la jornada semanal se va en problemas con proveedores. Detalle en `docs/00-resumen.md`. **No usar la cifra del "13% de HH"**: no tiene respaldo.

## Historia (no repetir)
- StockSense (balanzas en bodega): descartada; recepción e inventario ya están cubiertos.
- Testigo (hormigón): descartada; detección no validada, defecto poco frecuente, ya hay soluciones en Chile.
- **Sin HX711 ni pesaje.** Ignorar cualquier handoff o rama de Testigo/StockSense.

## Posición del camión
El camión es del proveedor: **no instalamos nada en él**. La posición viene de la **API de flota GPS del proveedor** (adaptador por plataforma, consulta cada 1 min o webhook). Respaldo: enlace de seguimiento para el chofer o aviso manual. En la demo, "flota simulada" = replay de una ruta sintética ajustada a calles reales (`scripts/snap_route.py`); no se pudo grabar una ruta real.

## Llegada y hardware
- **Llegada por QR (la demo)**: el chofer abre `/d/<token>` y muestra el QR; el bodeguero lo escanea y confirma en `/arrive/<token>` con `GATE_TOKEN` guardado en su celular.
- **Portón RFID (opcional)**: LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G) + RC522 + tarjetas Mifare S50, misma entrada `POST /api/arrivals` con `uid`. Firmware en `firmware/`.
- RC522 de repuesto, 18650, SIM con datos, antena GPS, celular para el correo, power bank, camión de juguete.

## Stack
- Firmware del portón (opcional): PlatformIO, TinyGSM y MFRC522 → `firmware/`.
- App: monorepo con un solo Worker de Cloudflare. `api/` = Hono (API, agente, D1, cron) y `web/` = SvelteKit estático (panel, aprobación, página del camionero) servido por el mismo Worker. Contratos en `docs/04-api.md`; flujo y estado en `docs/11-flujo-estado.md`.
- Agente: API de Claude con tool use (SDK oficial), en `api/src/agent/`. Gmail en `api/src/mail/`.
- Correo: Gmail API (OAuth) con enlaces Aprobar/Rechazar; respaldo SMTP con contraseña de aplicación.
- Datos sintéticos y ruta de demo → `data/`. Utilidades → `scripts/`.

## Flujo (7 pasos)
1. OC y ventanas del día cargadas; cada material crítico = restricción ligada a una partida.
2. Camión en ruta: posición desde la API de flota del proveedor (demo: flota simulada con replay).
3. El agente calcula ETA y detecta choque con ventana, grúa o partida.
4. Propone un plan y lo envía por correo con Aprobar/Rechazar.
5. Si el jefe de obra aprueba: aviso al proveedor (nueva ventana) y al capataz (cambio de tarea).
6. Llegada: el bodeguero escanea el QR del chofer y registra la hora real; restricción liberada.
7. Se actualiza el puntaje de puntualidad del proveedor.
Alternativos: sin choque → solo panel; rechazo → no se envía nada y se ajusta el margen; sin GPS → ETA desde aviso del chofer/proveedor.

## Herramientas del agente
`calcular_eta`, `detectar_conflicto`, `buscar_ventana_libre`, `proponer_plan`, `enviar_correo_aprobacion`, `notificar_proveedor`, `notificar_capataz`, `liberar_restriccion`, `registrar_cumplimiento`, `actualizar_puntaje_proveedor`. Los números (ETA, choques, puntaje) se calculan en código; Claude decide, propone y redacta.

## Las 5 preguntas del jurado
- Dueño: jefe de obra / oficina técnica (el bodeguero confirma las llegadas con el QR).
- Cuándo actúa: con cada posición de la flota, a una hora fija antes de cada ventana y con cada llegada confirmada.
- Hasta dónde llega solo: sigue, calcula, alerta y redacta. **Nunca** cambia ventanas, avisa a terceros ni reasigna cuadrillas sin aprobación.
- Cómo se corrige: cada aprobación/rechazo queda registrado; los rechazos ajustan los márgenes de alerta por proveedor.
- Qué necesita en empresa real: OC (iConstruye/ERP), programa o lookahead, API de flota GPS del proveedor o enlace de seguimiento, celular del bodeguero con el token de la obra, correo corporativo y una política de qué requiere aprobación.

## Repo público: nada sensible en git
El repo `hack-cchc-2026/root` es **público**. Todo lo que entra a git (código, docs, seed, commits, PR) lo puede leer cualquiera.
- **Nunca** subir API keys (Anthropic), credenciales OAuth de Gmail (client secret, refresh token), tokens de dispositivo/portón/fuentes, contraseñas ni archivos `.env`/`.dev.vars`.
- Secretos locales en `api/.dev.vars` (ignorado); en producción con `wrangler secret put`. En el repo solo `api/.dev.vars.example` con nombres sin valores.
- Sí se pueden subir: ids no secretos (`database_id` de D1, nombre del Worker, URL pública).
- Correos en seed y docs: solo direcciones de prueba ficticias, nunca correos reales de integrantes, mentores ni empresas.
- Antes de proponer un commit, revisar el diff buscando secretos y datos personales. Si algo se filtró, avisar de inmediato: hay que **rotar** la credencial (borrarla del historial no basta, el repo ya es público).

## Reglas
- Sin datos personales reales: trabajadores, empresas, obras y proveedores ficticios.
- Declarar toda API, servicio o material nuevo en `docs/09-declaracion.md`.
- Registrar decisiones en `docs/decisiones.md`.
- Código y nombres de archivo en inglés; documentación en español.

## Mentoría
Cristóbal López, gerente general de Glasstech (cristal, aluminio y PVC). Valida las dos caras: proveedor que despacha y obra que recibe. Objetivo: piloto en enero. Preguntas en `docs/08-mentorias.md`.
