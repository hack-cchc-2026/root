# CLAUDE.md — StockSense (equipo Root, Hack CChC 2026)

Contexto para agentes de IA que trabajan en este repo. Responder en español y de forma breve.

## Evento
- Hack CChC 2026 (Cámara Chilena de la Construcción), Track 2 "Agentes para la obra".
- Presencial: vie 18 dic 16:00 → dom 20 dic 14:00. Ficha se cierra dom 09:00; demo el domingo.
- Rúbrica: avance construido en el evento 30%, demo en vivo 30% (final), decisiones técnicas justificadas 25%, claridad de uso. **Primero end-to-end, después features.**

## Proyecto
StockSense (nombre tentativo): agente de abastecimiento para la bodega de obra. Mide stock con sensores, anticipa quiebres y prepara la solicitud de compra para que una persona la apruebe.

Problema: la bodega se controla con planillas y conteos manuales; el quiebre se descubre cuando la cuadrilla no encuentra material. Según CChC/CDT, ~13% de las horas-hombre se pierde por falta de materiales.

## Hardware (comprado, sin integrar)
- LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G) + batería 18650 → HTTPS/JSON.
- 3 balanzas: celda de carga barra 5 kg + HX711 (1 de repuesto). Bandejas: tornillos, tarugos, discos de corte.
- RC522 (+1 repuesto) + 10 tarjetas Mifare S50: trabajadores y herramientas ficticios.
- Cámara de celular/notebook para guías de despacho (opcional).
- Maqueta MDF, pernos M4/M5, golillas (celda en voladizo), potes como bandejas.

## Stack
- Firmware: Arduino/PlatformIO, librerías HX711 y MFRC522 → `firmware/`.
- Backend: SvelteKit (TypeScript) en Cloudflare Workers + D1, sin Hono → `backend/`. Contratos en `docs/04-api.md`.
- Agente: API de Claude con herramientas; visión para guías → `agent/`.
- Correo: API de Gmail (o SMTP con contraseña de aplicación) con enlaces Aprobar/Rechazar.
- Panel web simple → `dashboard/`. Datos sintéticos → `data/`. Replay y utilidades → `scripts/`.
- Todo el software se construye desde cero en el evento. Se permiten librerías open source y agentes de IA.

## Qué hace el agente
1. Stock real: entradas (guía) – salidas (variación de peso → unidades, asociada a RFID).
2. Proyección: consumo real × programa de obra (sintético) × lead time → fecha de quiebre, prioridad.
3. Acción: redacta solicitud de compra y la envía por correo al administrador; **nunca compra solo**.
4. Anomalías: retiros fuera de horario, consumo inusual, herramientas no devueltas al cierre.
5. Aprendizaje: rechazos/correcciones ajustan umbrales.
Herramientas: `consultar_stock`, `proyectar_quiebre`, `redactar_solicitud`, `enviar_correo`, `registrar_hallazgo`.

## Las 5 preguntas del jurado
- Dueño: bodeguero (operación) y administrador de obra (aprueba compras).
- Cuándo actúa: con cada retiro y en revisión periódica antes del cierre diario.
- Hasta dónde llega solo: mide, proyecta, alerta y redacta; la compra la aprueba una persona.
- Cómo se corrige: aprobar/rechazar/corregir → ajuste de umbrales; recuento manual recalibra.
- Qué necesita en empresa real: maestro de materiales y proveedores, programa de obra, conectividad, integración con compras (iConstruye/ERP).

## Reglas
- Sin datos personales reales: trabajadores y empresas ficticios.
- Declarar toda API o servicio externo nuevo en `docs/09-declaracion.md`.
- Registrar decisiones en `docs/decisiones.md`.
- Código y nombres de archivo en inglés; documentación en español.

## Mentoría
Cristóbal López, gerente general de Glasstech (cristal, aluminio y PVC; fachadas). Objetivo: validar el problema y conversar un piloto post-Hack.
