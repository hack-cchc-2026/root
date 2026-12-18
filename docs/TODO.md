# Pendientes

Propósito: tareas por persona, en orden. Primero end-to-end, después features. Contratos en [04-api.md](04-api.md); si cambias uno, avisa.

Prioridad: **P1** imprescindible · **P2** si va bien · **P3** si sobra tiempo

## Hitos de sincronización
- **Sáb 12:00**: la LILYGO envía lecturas reales al backend desplegado (Firmware + Datos).
- **Sáb 16:00**: end-to-end: retiro → proyección → correo → aprobación (todos).
- **Sáb 20:00**: grabar datos para replay y congelar alcance (todos).
- **Dom 02:00**: congelar código; solo demo, video y ficha.

---

## Firmware
| # | P | Tarea | Hecho cuando | Para |
|---|---|---|---|---|
| F1 | P1 | Pinout real LILYGO ↔ 3 HX711 ↔ RC522 (evitar pines del módem/SD) | Tabla completa en `02-hardware.md` | Vie 22:00 |
| F2 | P1 | Montar 1 balanza en voladizo y leerla por serial | Lectura estable ±1 g con bandeja vacía | Vie 24:00 |
| F3 | P1 | Leer UID con RC522 | UID en hex mayúsculas por serial | Vie 24:00 |
| F4 | P1 | Montar y calibrar las 3 balanzas (tara + factor con masa conocida) | Factores anotados en `02-hardware.md`; error < 2 g | Sáb 10:00 |
| F5 | P1 | Detección de cambio estable (≥ 2 g, 1 s) + latido 60 s | Serial muestra solo eventos, sin ruido | Sáb 11:00 |
| F6 | P1 | `POST /api/readings` y `/api/rfid` por 4G con `DEVICE_TOKEN` | Respuesta `200` del backend desplegado (fallback: hotspot WiFi) | **Sáb 12:00** |
| F7 | P1 | Pesar 20 unidades de cada material | Pesos unitarios entregados a Datos | Sáb 12:00 |
| F8 | P2 | Cola de reintentos en RAM sin conexión | Corte de red de 1 min sin perder lecturas | Sáb 20:00 |
| F9 | P2 | Maqueta final (bandejas rotuladas, lector visible) | Lista para demo | Sáb 20:00 |

## Agente
| # | P | Tarea | Hecho cuando | Para |
|---|---|---|---|---|
| A1 | P1 | Cuenta Anthropic y Gmail ficticia del "administrador"; probar envío (API o SMTP) | Llega un correo de prueba | Vie 24:00 |
| A2 | P1 | `runAgent` con loop de herramientas de Claude, usando mocks JSON de `consultar_stock` y `proyectar_quiebre` | Con un mock en prioridad `alta`, el agente decide pedir | Sáb 10:00 |
| A3 | P1 | Prompt del sistema: rol, reglas de autonomía (nunca compra), formato de la solicitud | Revisado por el equipo | Sáb 10:00 |
| A4 | P1 | `redactar_solicitud`: inserta en `purchase_requests` (`pending` + token) | Fila en D1 con asunto y cuerpo | Sáb 13:00 |
| A5 | P1 | `enviar_correo`: correo con enlace a `/requests/:id?token=` | Correo llega con enlace funcional | Sáb 14:00 |
| A6 | P1 | Cambiar mocks por las funciones reales de Datos | `runAgent` funciona con datos de D1 | **Sáb 16:00** |
| A7 | P2 | Anomalías + `registrar_hallazgo` (fuera de horario, consumo inusual, herramienta no devuelta) | Un retiro a las 23:00 crea un hallazgo | Sáb 20:00 |
| A8 | P2 | Guía de despacho con visión → movimiento `dispatch_guide` | Foto de guía ficticia suma stock | Sáb 23:00 |
| A9 | P3 | Límite de correos por día | No envía dos veces lo mismo | — |

## Datos y backend
| # | P | Tarea | Hecho cuando | Para |
|---|---|---|---|---|
| D1 | P1 | Contratos (`04-api.md`) | Firmware y Agente pueden partir | ✅ |
| D2 | P1 | App SvelteKit + adapter-cloudflare + D1 desplegada | URL pública responde | Vie 24:00 |
| D3 | P1 | Schema SQL + migración | Tablas creadas en D1 remoto | Vie 24:00 |
| D4 | P1 | Datos sintéticos en `data/` + seed: materiales, proveedores, programa semanal, 10 tarjetas | `05-datos-sinteticos.md` sin TODO | Sáb 10:00 |
| D5 | P1 | `POST /api/readings` y `/api/rfid`: peso → unidades → movimientos → stock | `curl` con lecturas simuladas cambia el stock | Sáb 11:00 |
| D6 | P1 | `consultar_stock` y `proyectar_quiebre` + test de la proyección | Test pasa con casos de prioridad alta/media/baja | Sáb 13:00 |
| D7 | P1 | Llamar `runAgent` tras cada retiro y en `POST /api/review` | Retiro simulado dispara el agente | Sáb 15:00 |
| D8 | P1 | Página `/requests/:id` + `POST /api/requests/:id` | Aprobar desde el correo cambia el estado | **Sáb 16:00** |
| D9 | P2 | Panel: stock, alertas, solicitudes, botón revisión diaria | Se ve en el proyector | Sáb 20:00 |
| D10 | P2 | Préstamo/devolución de herramientas | Herramienta no devuelta visible al cierre | Sáb 20:00 |
| D11 | P2 | Ajuste de `min_units` al rechazar/corregir | Rechazo cambia el umbral | Sáb 22:00 |
| D12 | P2 | `POST /api/counts` (recuento manual) | Recuento recalibra stock | Sáb 22:00 |
| D13 | P3 | Grabar lecturas reales + script de replay en `scripts/` | Demo corre sin hardware | Sáb 23:00 |

## Todos
| # | P | Tarea | Para |
|---|---|---|---|
| T1 | P1 | Mentoría con Cristóbal López (preguntas en `08-mentorias.md`) | Sáb |
| T2 | P1 | Guion de demo y ensayo (`06-demo.md`) | Dom 01:00 |
| T3 | P1 | Video de respaldo | Dom 03:00 |
| T4 | P1 | Ficha del proyecto + `decisiones.md` + `09-declaracion.md` al día | **Dom 09:00** |
