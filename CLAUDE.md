# CLAUDE.md — Testigo (equipo Root, Hack CChC 2026)

Contexto para agentes de IA que trabajan en este repo. Responder en español y de forma breve.

## Evento
- Hack CChC 2026 (Cámara Chilena de la Construcción), Track 2 "Agentes para la obra". Apoquindo 6750, piso -1, Las Condes.
- Vie 18 dic 16:00 → dom 20 dic 14:00. Control de avance obligatorio el sábado. La ficha se cierra el dom 09:00; demo el domingo.
- Rúbrica (1 a 7). Preselección: pertinencia 25%, avance construido en el evento 30%, decisiones técnicas 25%, valor de uso 20%. Final: demo funcional 30%, pertinencia/impacto 25%, decisiones técnicas 25%, claridad del pitch 20%.
- **Primero end-to-end, después features.** El agente ejecuta parte de un trabajo real; no es un chatbot.

## Proyecto
**Testigo**: agente que sigue cada m³ de hormigón desde la recepción hasta el resultado de laboratorio.

Pitch: "Hoy una losa con hormigón defectuoso se descubre el día 28, con 3 o 4 pisos encima; con Testigo, el día 3."

Problema: en edificación en altura (~1 losa por semana) la probeta a 28 días llega tarde. Si no cumple vienen testigos, peritajes, refuerzos y disputa con la hormigonera. La trazabilidad está rota: probetas rotuladas con plumón, nadie sabe qué camión fue a qué elemento, el informe llega en PDF suelto y el reclamo se hace por teléfono. Estudio Gemines/CChC 2026: solo 5% tiene trazabilidad en tiempo real, 47% resuelve problemas en terreno sin notificación formal y solo 28% tiene política formal de resolución.

Tres evidencias cruzadas en el tiempo:
1. **Recepción (día 0)**: foto de la guía → visión extrae n° de guía, hora de carga, m³, grado, agua agregada. Probetas con tag RFID en la tapa (RC522). Audio del capataz indica el elemento.
2. **Monitoreo (días 0–3)**: sonda de temperatura en la losa → ESP32 por 4G (buffer offline) → madurez Nurse-Saul (T₀ = 0 °C, ajustable) → resistencia estimada con curva de ejemplo → comparación contra la banda de la mezcla. Bajo la banda → elemento "en observación".
3. **Cierre (día 7)**: PDF del laboratorio por correo → el agente lo parsea, evalúa con una regla **simplificada** inspirada en NCh1998 (declarada como tal; no inventar criterios normativos) y, si no cumple, arma el reclamo con la cadena de evidencia y baja la nota de la hormigonera.

**Advertencias obligatorias** (producto y pitch): la curva de madurez se calibra por mezcla y la entrega la hormigonera; Testigo es alerta temprana de riesgo, nunca certificación estructural.

## Las 5 preguntas del jurado
- **Dueño**: jefe de obra / oficina técnica. Laboratorio y calculista intervienen en decisiones estructurales.
- **Cuándo actúa**: en cada recepción, con cada lectura de temperatura, al acercarse una fecha de descimbre y al llegar un informe de laboratorio.
- **Hasta dónde llega solo**: registra, asocia, calcula, alerta y redacta. NO autoriza ni bloquea descimbres, NO certifica resistencia y NO envía reclamos sin aprobación humana.
- **Cómo se corrige**: el jefe de obra aprueba o rechaza cada propuesta; rechazos y resultados de laboratorio que contradicen una alerta ajustan la banda por mezcla.
- **Qué necesita en empresa real**: curva de madurez calibrada por mezcla, sensores en losa, informes de laboratorio por correo o API, OC/proveedores (iConstruye/ERP) y un profesional que firme.

## Hardware
- LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) + batería 18650.
- RC522 ×2 + 10 tarjetas Mifare S50: tags en tapas de probetas.
- Por comprar: sonda DS18B20 sumergible (2–3) + pull-up 4,7 kΩ (alternativa NTC 10 kΩ en ADC). Confirmar pines libres en el pinout oficial antes de cablear.
- Yeso + vasos para la demo de calor de hidratación.
- HX711/celdas de carga: **fuera del MVP**.

## Stack
- Firmware: PlatformIO, TinyGSM, OneWire + DallasTemperature, MFRC522 → `firmware/`.
- Backend: SvelteKit (TypeScript) en Cloudflare Workers + D1, sin Hono → `backend/`. Contratos y esquema en `docs/04-api.md`.
- Agente: API de Claude con tool use, visión (guía) y PDF → `agent/`. Reutilizar `agent/claude.ts` y `agent/gmail.ts` de la rama `feat/agente`.
- Correo: Gmail API (OAuth) con enlaces Aprobar/Rechazar y recepción del PDF. Fallback SMTP.
- Datos sintéticos → `data/`. Replay → `scripts/`.
- Cálculos (madurez, banda, cumplimiento) en código, no en el LLM.

## Herramientas del agente
`leer_guia`, `asignar_probetas`, `calcular_madurez`, `evaluar_vs_banda`, `marcar_en_observacion`, `proponer_accion` (bloquear_descimbre | ensayo_temprano | liberar_descimbre), `enviar_correo_aprobacion`, `leer_informe_lab`, `evaluar_cumplimiento`, `abrir_reclamo`, `actualizar_nota_proveedor`.

## Reglas
- Sin datos personales reales: trabajadores, empresas, hormigoneras y obras ficticias.
- No usar la cifra "13% de horas-hombre perdidas": no tiene respaldo.
- Declarar toda API, librería o material nuevo en `docs/09-declaracion.md`.
- Registrar decisiones en `docs/decisiones.md`.
- Código y nombres de archivo en inglés; documentación en español.

## Mentoría
Cristóbal López, gerente general de Glasstech (cristal, aluminio y PVC; fachadas). Objetivo: validar trazabilidad de proveedores y reclamos, y conversar un piloto post-Hack.
