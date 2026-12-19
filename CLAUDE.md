# CLAUDE.md — ObraPulse (equipo Root, Hack CChC 2026)

Contexto para agentes de IA que trabajan en este repo. Responder en español y de forma breve.

## Evento
- Hack CChC 2026 (Cámara Chilena de la Construcción), Track 2 "Agentes para la obra". Apoquindo 6750, piso -1, Las Condes.
- Vie 18 dic 16:00 → dom 20 dic 14:00. Control de avance obligatorio el sábado. Ficha se cierra dom 09:00; demo el domingo.
- Rúbrica preselección: pertinencia 25%, avance construido en el evento 30%, decisiones técnicas 25%, valor de uso 20%. Final: demo funcional 30%, pertinencia/impacto 25%, decisiones técnicas 25%, claridad del pitch 20%. **Primero end-to-end, después features.**
- Ejemplos oficiales del Track 2 con los que calza: "agente que toma las restricciones de la reunión semanal y les hace seguimiento hasta liberarlas" y "agente que anticipa faltantes de materiales".

## Proyecto
**ObraPulse**: agente que trata cada material crítico de la semana como una **restricción** del programa (Last Planner). Sigue el camión del proveedor por GPS, calcula la hora estimada de llegada (ETA), la cruza con la ventana horaria, la grúa y la cuadrilla y, si hay riesgo, propone un plan. El jefe de obra aprueba por Gmail; recién entonces el agente avisa al proveedor y al capataz. Al llegar, el RFID del portón registra la hora real, libera la restricción y actualiza la puntualidad del proveedor.

Pitch: "La orden de compra ya es digital, pero el despacho muere en WhatsApp: el atraso se descubre cuando la cuadrilla y la grúa ya están esperando. ObraPulse avisa antes y propone qué hacer."

Respaldo (estudio Gemines/CChC 2026, 43 mandantes): 79% pone los plazos entre sus dos principales problemas con proveedores; 67% no logra coordinar despachos con el avance real; solo 5% tiene trazabilidad en tiempo real y 84% ha tenido problemas por no saber dónde venía su pedido; 15% de la jornada semanal se va en problemas con proveedores. Detalle en `docs/00-resumen.md`. **No usar la cifra del "13% de HH"**: no tiene respaldo.

## Historia (no repetir)
- StockSense (balanzas en bodega): descartada; recepción e inventario ya están cubiertos.
- Testigo (hormigón): descartada; detección no validada, defecto poco frecuente, ya hay soluciones en Chile.
- **Sin HX711 ni pesaje.** Ignorar cualquier handoff o rama de Testigo/StockSense.

## Hardware (disponible)
- LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) + 18650 + SIM con datos + antena GPS → "camión del proveedor".
- RC522 ×2 + 10 tarjetas Mifare S50 → portón de obra (una tarjeta por camión).
- Celular para mostrar el correo de aprobación. Power bank, cables USB, camión de juguete.
- Riesgo: el GPS no funciona en el piso -1 → grabar ruta real afuera el sábado temprano y usar **replay**.

## Stack
- Firmware: PlatformIO, TinyGSM (módem + GNSS) y MFRC522 → `firmware/`. Confirmar pines libres en el pinout oficial antes de cablear.
- App: SvelteKit (TypeScript) en Cloudflare Workers + D1, sin Hono → `backend/` (API, panel, página de aprobación). Contratos en `docs/04-api.md`.
- Agente: API de Claude con tool use, dentro de la app. Clientes Claude y Gmail ya hechos en rama `feat/agente` (`agent/claude.ts`, `agent/gmail.ts`): reutilizar.
- Correo: Gmail API (OAuth) con enlaces Aprobar/Rechazar; respaldo SMTP con contraseña de aplicación.
- Datos sintéticos → `data/`. Replay y utilidades → `scripts/`.

## Flujo (7 pasos)
1. OC y ventanas del día cargadas; cada material crítico = restricción ligada a una partida.
2. Camión en ruta: la LILYGO envía GPS por 4G (demo: replay de ruta grabada).
3. El agente calcula ETA y detecta choque con ventana, grúa o partida.
4. Propone un plan y lo envía por correo con Aprobar/Rechazar.
5. Si el jefe de obra aprueba: aviso al proveedor (nueva ventana) y al capataz (cambio de tarea).
6. Llegada: tarjeta RFID en el portón registra la hora real; restricción liberada.
7. Se actualiza el puntaje de puntualidad del proveedor.
Alternativos: sin choque → solo panel; rechazo → no se envía nada y se ajusta el margen; sin GPS → ETA desde aviso del chofer/proveedor.

## Herramientas del agente
`calcular_eta`, `detectar_conflicto`, `buscar_ventana_libre`, `proponer_plan`, `enviar_correo_aprobacion`, `notificar_proveedor`, `notificar_capataz`, `liberar_restriccion`, `registrar_cumplimiento`, `actualizar_puntaje_proveedor`. Los números (ETA, choques, puntaje) se calculan en código; Claude decide, propone y redacta.

## Las 5 preguntas del jurado
- Dueño: jefe de obra / oficina técnica (el bodeguero opera el portón).
- Cuándo actúa: con cada posición GPS, a una hora fija antes de cada ventana y con cada llegada al portón.
- Hasta dónde llega solo: sigue, calcula, alerta y redacta. **Nunca** cambia ventanas, avisa a terceros ni reasigna cuadrillas sin aprobación.
- Cómo se corrige: cada aprobación/rechazo queda registrado; los rechazos ajustan los márgenes de alerta por proveedor.
- Qué necesita en empresa real: OC (iConstruye/ERP), programa o lookahead, GPS de flota del proveedor o enlace de seguimiento, correo corporativo y una política de qué requiere aprobación.

## Reglas
- Sin datos personales reales: trabajadores, empresas, obras y proveedores ficticios.
- Declarar toda API, servicio o material nuevo en `docs/09-declaracion.md`.
- Registrar decisiones en `docs/decisiones.md`.
- Código y nombres de archivo en inglés; documentación en español.

## Mentoría
Cristóbal López, gerente general de Glasstech (cristal, aluminio y PVC). Valida las dos caras: proveedor que despacha y obra que recibe. Objetivo: piloto en enero. Preguntas en `docs/08-mentorias.md`.
